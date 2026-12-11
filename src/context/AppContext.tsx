import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { INITIAL_SETTINGS } from '../data/mockData.js';
import { logOutFirebase } from '../lib/firebase.js';
import type {
  AppNotification,
  AppSettings,
  AttendanceRecord,
  AuditLogEntry,
  Cohort,
  CustomRole,
  Holiday,
  JournalEntry,
  LeaveRequest,
  PermissionKey,
  PermissionOverrides,
  Placement,
  PklLocation,
  ToastItem,
  User,
  UserRole,
} from '../types/absenku.js';
import { getWibTimeParts } from '../utils/attendanceLogic.js';
import { INITIAL_ROLES, resolveEffectivePermissions } from '../utils/rbac.js';

interface BootstrapPayload {
  todayIso: string;
  currentUser: User;
  roles?: CustomRole[];
  users: User[];
  locations: PklLocation[];
  cohorts: Cohort[];
  placements: Placement[];
  holidays: Holiday[];
  attendance: AttendanceRecord[];
  journals: JournalEntry[];
  leaves: LeaveRequest[];
  notifications: AppNotification[];
  auditLogs: AuditLogEntry[];
  settings: AppSettings;
}

interface AppContextValue {
  todayIso: string;
  currentUser: User | null;
  roles: CustomRole[];
  effectivePermissions: Set<PermissionKey>;
  hasPermission: (permission: PermissionKey) => boolean;
  users: User[];
  locations: PklLocation[];
  cohorts: Cohort[];
  placements: Placement[];
  holidays: Holiday[];
  attendance: AttendanceRecord[];
  journals: JournalEntry[];
  leaves: LeaveRequest[];
  notifications: AppNotification[];
  auditLogs: AuditLogEntry[];
  settings: AppSettings;
  toasts: ToastItem[];
  isSimulatingLoad: boolean;
  simulatedError: string | null;

  // Toast & UI helpers
  showToast: (message: string, type?: ToastItem['type']) => void;
  dismissToast: (id: string) => void;
  triggerSkeletonDemo: () => void;
  clearSimulatedError: () => void;
  setSimulatedError: (msg: string | null) => void;

  // Auth
  login: (identifier: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => void;
  changePassword: (
    oldPassword: string,
    newPassword: string
  ) => Promise<{ ok: boolean; error?: string }>;

  // Mahasiswa actions
  checkIn: (params: {
    scannedBarcode?: string;
    isManual?: boolean;
    manualReason?: string;
  }) => Promise<{ ok: boolean; message: string }>;
  checkOut: (params: {
    scannedBarcode?: string;
    isManual?: boolean;
    manualReason?: string;
  }) => Promise<{ ok: boolean; message: string }>;
  submitJournal: (input: {
    id?: string;
    date: string;
    activity: string;
    description: string;
    durationMinutes: number;
    photoDataUrl?: string;
    photoName?: string;
  }) => Promise<void>;
  submitLeave: (input: {
    type: 'izin' | 'sakit';
    startDate: string;
    endDate: string;
    reason: string;
    attachmentName?: string;
    attachmentSizeBytes?: number;
    attachmentPreviewUrl?: string;
  }) => Promise<void>;
  cancelLeave: (leaveId: string) => Promise<void>;
  markNotificationRead: (notifId: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;

  // Pembimbing actions
  reviewJournal: (
    journalId: string,
    decision: 'disetujui' | 'revisi',
    note?: string
  ) => Promise<void>;
  reviewLeave: (
    leaveId: string,
    decision: 'disetujui' | 'ditolak',
    note?: string
  ) => Promise<void>;

  // Admin actions
  saveUser: (user: Omit<User, 'id' | 'avatarInitials'> & { id?: string; password?: string }) => Promise<{ ok: boolean; error?: string }>;
  importUsersBatch: (
    rows: Array<{
      name: string;
      email: string;
      role: 'siswa' | 'pembimbing' | 'admin';
      nis?: string;
      kelas?: string;
      phone: string;
      schoolOrigin?: string;
      studentInfo?: string;
    }>
  ) => Promise<void>;
  toggleUserActive: (userId: string) => Promise<void>;
  deleteUser: (userId: string) => Promise<void>;

  saveLocation: (loc: Omit<PklLocation, 'id'> & { id?: string }) => Promise<void>;
  toggleLocationActive: (locId: string) => Promise<void>;
  deleteLocation: (locId: string) => Promise<void>;

  savePlacement: (plc: Omit<Placement, 'id'> & { id?: string }) => Promise<void>;
  togglePlacementActive: (plcId: string) => Promise<void>;
  deletePlacement: (plcId: string) => Promise<void>;

  saveCohort: (coh: Omit<Cohort, 'id'> & { id?: string }) => Promise<void>;
  toggleCohortStatus: (cohId: string) => Promise<void>;
  deleteCohort: (cohId: string) => Promise<void>;

  saveHoliday: (hol: Omit<Holiday, 'id'> & { id?: string }) => Promise<void>;
  deleteHoliday: (holId: string) => Promise<void>;

  updateSettings: (next: AppSettings) => Promise<void>;
  recordAuditLog: (action: string, target: string, detail: string) => Promise<void>;

  // Role & access management actions
  saveRole: (role: {
    id?: string;
    name: string;
    description: string;
    baseRole: UserRole;
    permissions: PermissionKey[];
    active?: boolean;
  }) => Promise<boolean>;
  toggleRoleActive: (roleId: string) => Promise<void>;
  deleteRole: (roleId: string) => Promise<void>;
  updateUserAccess: (
    userId: string,
    input: { customRoleId?: string; permissionOverrides?: PermissionOverrides }
  ) => Promise<boolean>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const tokenRef = useRef<string | null>(null);

  const [todayIso, setTodayIso] = useState(() => getWibTimeParts().dateIso);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [roles, setRoles] = useState<CustomRole[]>(INITIAL_ROLES);
  const [users, setUsers] = useState<User[]>([]);
  const [locations, setLocations] = useState<PklLocation[]>([]);
  const [cohorts, setCohorts] = useState<Cohort[]>([]);
  const [placements, setPlacements] = useState<Placement[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [journals, setJournals] = useState<JournalEntry[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [settings, setSettings] = useState<AppSettings>(INITIAL_SETTINGS);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [isSimulatingLoad, setIsSimulatingLoad] = useState(false);
  const [simulatedError, setSimulatedError] = useState<string | null>(null);

  const effectivePermissions = useMemo(
    () => resolveEffectivePermissions(currentUser, roles),
    [currentUser, roles]
  );

  const hasPermission = useCallback(
    (permission: PermissionKey) => effectivePermissions.has(permission),
    [effectivePermissions]
  );

  const applyBootstrap = useCallback((data: BootstrapPayload) => {
    setTodayIso(data.todayIso);
    setCurrentUser(data.currentUser);
    if (Array.isArray(data.roles) && data.roles.length > 0) {
      setRoles(data.roles);
    }
    setUsers(data.users);
    setLocations(data.locations);
    setCohorts(data.cohorts);
    setPlacements(data.placements);
    setHolidays(data.holidays);
    setAttendance(data.attendance);
    setJournals(data.journals);
    setLeaves(data.leaves);
    setNotifications(data.notifications);
    setAuditLogs(data.auditLogs);
    setSettings(data.settings);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, type: ToastItem['type'] = 'success') => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, message, type }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    []
  );

  const apiFetch = useCallback(async <T,>(url: string, init: RequestInit = {}): Promise<T> => {
    const headers = new Headers(init.headers);
    if (tokenRef.current) {
      headers.set('Authorization', `Bearer ${tokenRef.current}`);
    }
    if (typeof init.body === 'string' && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    const response = await fetch(url, { ...init, headers });
    const text = await response.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      parsed = {};
    }
    if (!response.ok) {
      const msg =
        (typeof parsed['error'] === 'string' && parsed['error']) ||
        (typeof parsed['message'] === 'string' && parsed['message']) ||
        'Terjadi kesalahan pada server.';
      throw new Error(msg);
    }
    return parsed as T;
  }, []);

  const refreshBootstrap = useCallback(async () => {
    if (!tokenRef.current) return;
    const data = await apiFetch<BootstrapPayload>('/api/bootstrap');
    applyBootstrap(data);
  }, [apiFetch, applyBootstrap]);

  const triggerSkeletonDemo = useCallback(() => {
    setIsSimulatingLoad(true);
    void refreshBootstrap().finally(() => {
      setTimeout(() => setIsSimulatingLoad(false), 350);
    });
  }, [refreshBootstrap]);

  const clearSimulatedError = useCallback(() => {
    setSimulatedError(null);
  }, []);

  const recordAuditLog = useCallback(
    async (action: string, target: string, detail: string) => {
      try {
        const res = await apiFetch<{ log: AuditLogEntry }>('/api/audit-logs', {
          method: 'POST',
          body: JSON.stringify({ action, target, detail }),
        });
        setAuditLogs((prev) => [res.log, ...prev]);
      } catch {
        // Silently ignore audit log failure on UI-only exports
      }
    },
    [apiFetch]
  );

  const login = useCallback(
    async (identifier: string, password: string) => {
      try {
        const res = await apiFetch<{ token: string; bootstrap: BootstrapPayload }>(
          '/api/auth/login',
          {
            method: 'POST',
            body: JSON.stringify({ identifier, password }),
          }
        );
        tokenRef.current = res.token;
        applyBootstrap(res.bootstrap);
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Email/NIM atau kata sandi tidak sesuai.',
        };
      }
    },
    [apiFetch, applyBootstrap]
  );

  const logout = useCallback(() => {
    tokenRef.current = null;
    setCurrentUser(null);
    setRoles(INITIAL_ROLES);
    setUsers([]);
    setAttendance([]);
    setJournals([]);
    setLeaves([]);
    setNotifications([]);
    setAuditLogs([]);
    setPlacements([]);
    void logOutFirebase().catch(() => {});
  }, []);

  const changePassword = useCallback(
    async (oldPassword: string, newPassword: string) => {
      try {
        await apiFetch('/api/auth/change-password', {
          method: 'POST',
          body: JSON.stringify({ oldPassword, newPassword }),
        });
        showToast('Kata sandi berhasil diperbarui.');
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Gagal memperbarui kata sandi.',
        };
      }
    },
    [apiFetch, showToast]
  );

  const checkIn: AppContextValue['checkIn'] = useCallback(
    async (params) => {
      try {
        const res = await apiFetch<{ ok: boolean; message: string; record?: AttendanceRecord }>(
          '/api/attendance/check-in',
          {
            method: 'POST',
            body: JSON.stringify(params),
          }
        );
        if (res.record) {
          setAttendance((prev) => [
            res.record!,
            ...prev.filter((a) => a.id !== res.record!.id),
          ]);
        }
        showToast(res.message, 'success');
        return { ok: true, message: res.message };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal mencatat absen masuk.';
        showToast(msg, 'error');
        return { ok: false, message: msg };
      }
    },
    [apiFetch, showToast]
  );

  const checkOut: AppContextValue['checkOut'] = useCallback(
    async (params) => {
      try {
        const res = await apiFetch<{ ok: boolean; message: string; record?: AttendanceRecord }>(
          '/api/attendance/check-out',
          {
            method: 'POST',
            body: JSON.stringify(params),
          }
        );
        if (res.record) {
          setAttendance((prev) =>
            prev.map((a) => (a.id === res.record!.id ? res.record! : a))
          );
        }
        showToast(res.message, 'success');
        return { ok: true, message: res.message };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal mencatat absen pulang.';
        showToast(msg, 'error');
        return { ok: false, message: msg };
      }
    },
    [apiFetch, showToast]
  );

  const submitJournal: AppContextValue['submitJournal'] = useCallback(
    async (input) => {
      try {
        const res = await apiFetch<{ journal: JournalEntry; isEdit: boolean }>('/api/journals', {
          method: 'POST',
          body: JSON.stringify(input),
        });
        if (res.isEdit) {
          setJournals((prev) => prev.map((j) => (j.id === res.journal.id ? res.journal : j)));
          showToast('Jurnal berhasil diperbarui dan dikirim ulang untuk verifikasi.');
        } else {
          setJournals((prev) => [res.journal, ...prev]);
          showToast('Jurnal kegiatan berhasil ditambahkan.');
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal menyimpan jurnal.', 'error');
      }
    },
    [apiFetch, showToast]
  );

  const submitLeave: AppContextValue['submitLeave'] = useCallback(
    async (input) => {
      try {
        const res = await apiFetch<{ leave: LeaveRequest }>('/api/leaves', {
          method: 'POST',
          body: JSON.stringify(input),
        });
        setLeaves((prev) => [res.leave, ...prev]);
        showToast('Pengajuan izin berhasil dikirim ke pembimbing.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal mengirim pengajuan izin.', 'error');
      }
    },
    [apiFetch, showToast]
  );

  const cancelLeave = useCallback(
    async (leaveId: string) => {
      try {
        await apiFetch(`/api/leaves/${encodeURIComponent(leaveId)}/cancel`, {
          method: 'POST',
        });
        setLeaves((prev) =>
          prev.map((l) => (l.id === leaveId ? { ...l, status: 'dibatalkan' } : l))
        );
        showToast('Pengajuan izin dibatalkan.', 'info');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal membatalkan izin.', 'error');
      }
    },
    [apiFetch, showToast]
  );

  const markNotificationRead = useCallback(
    async (notifId: string) => {
      setNotifications((prev) =>
        prev.map((n) => (n.id === notifId ? { ...n, read: true } : n))
      );
      try {
        await apiFetch(`/api/notifications/${encodeURIComponent(notifId)}/read`, {
          method: 'POST',
        });
      } catch {
        // Ignore transient failure
      }
    },
    [apiFetch]
  );

  const markAllNotificationsRead = useCallback(async () => {
    if (!currentUser) return;
    setNotifications((prev) =>
      prev.map((n) => (n.userId === currentUser.id ? { ...n, read: true } : n))
    );
    try {
      await apiFetch('/api/notifications/read-all', { method: 'POST' });
      showToast('Semua notifikasi ditandai sudah dibaca.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui notifikasi.', 'error');
    }
  }, [apiFetch, currentUser, showToast]);

  const reviewJournal = useCallback(
    async (journalId: string, decision: 'disetujui' | 'revisi', note?: string) => {
      try {
        await apiFetch(`/api/journals/${encodeURIComponent(journalId)}/review`, {
          method: 'POST',
          body: JSON.stringify({ decision, note }),
        });
        await refreshBootstrap();
        showToast(
          decision === 'disetujui'
            ? 'Jurnal mahasiswa berhasil disetujui.'
            : 'Permintaan revisi jurnal telah dikirim.'
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal memverifikasi jurnal.', 'error');
      }
    },
    [apiFetch, refreshBootstrap, showToast]
  );

  const reviewLeave = useCallback(
    async (leaveId: string, decision: 'disetujui' | 'ditolak', note?: string) => {
      try {
        await apiFetch(`/api/leaves/${encodeURIComponent(leaveId)}/review`, {
          method: 'POST',
          body: JSON.stringify({ decision, note }),
        });
        await refreshBootstrap();
        showToast(
          decision === 'disetujui'
            ? 'Pengajuan izin disetujui.'
            : 'Pengajuan izin ditolak dengan catatan.'
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal memverifikasi izin.', 'error');
      }
    },
    [apiFetch, refreshBootstrap, showToast]
  );

  const saveUser: AppContextValue['saveUser'] = useCallback(
    async (input) => {
      try {
        await apiFetch('/api/admin/users', {
          method: 'POST',
          body: JSON.stringify(input),
        });
        await refreshBootstrap();
        showToast(
          input.id ? 'Data pengguna berhasil diperbarui.' : 'Pengguna baru berhasil ditambahkan.'
        );
        return { ok: true };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Gagal menyimpan pengguna.';
        showToast(message, 'error');
        return { ok: false, error: message };
      }
    },
    [apiFetch, refreshBootstrap, showToast]
  );

  const importUsersBatch: AppContextValue['importUsersBatch'] = useCallback(
    async (rows) => {
      try {
        const res = await apiFetch<{ users: User[] }>('/api/admin/users/import', {
          method: 'POST',
          body: JSON.stringify({ rows }),
        });
        await refreshBootstrap();
        showToast(`${res.users.length} pengguna berhasil diimpor.`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal mengimpor pengguna.', 'error');
      }
    },
    [apiFetch, refreshBootstrap, showToast]
  );

  const toggleUserActive = useCallback(
    async (userId: string) => {
      try {
        const target = users.find((u) => u.id === userId);
        await apiFetch(`/api/admin/users/${encodeURIComponent(userId)}/toggle`, {
          method: 'POST',
        });
        await refreshBootstrap();
        if (target) {
          showToast(
            `${target.name} ${target.active ? 'dinonaktifkan' : 'diaktifkan'}.`,
            'info'
          );
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal mengubah status.', 'error');
      }
    },
    [apiFetch, refreshBootstrap, showToast, users]
  );

  const deleteUser = useCallback(
    async (userId: string) => {
      try {
        const target = users.find((u) => u.id === userId);
        await apiFetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
          method: 'DELETE',
        });
        await refreshBootstrap();
        if (target) showToast(`Pengguna ${target.name} dihapus.`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal menghapus pengguna.', 'error');
      }
    },
    [apiFetch, refreshBootstrap, showToast, users]
  );

  const saveLocation: AppContextValue['saveLocation'] = useCallback(
    async (input) => {
      try {
        await apiFetch('/api/admin/locations', {
          method: 'POST',
          body: JSON.stringify(input),
        });
        await refreshBootstrap();
        showToast(
          input.id
            ? 'Unit kerja kampus berhasil diperbarui.'
            : 'Unit kerja baru berhasil ditambahkan.'
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal menyimpan unit kerja.', 'error');
      }
    },
    [apiFetch, refreshBootstrap, showToast]
  );

  const toggleLocationActive = useCallback(
    async (locId: string) => {
      try {
        const target = locations.find((l) => l.id === locId);
        await apiFetch(`/api/admin/locations/${encodeURIComponent(locId)}/toggle`, {
          method: 'POST',
        });
        await refreshBootstrap();
        if (target) showToast(`Unit kerja ${target.name} diperbarui.`, 'info');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal mengubah status unit kerja.', 'error');
      }
    },
    [apiFetch, locations, refreshBootstrap, showToast]
  );

  const deleteLocation = useCallback(
    async (locId: string) => {
      try {
        const target = locations.find((l) => l.id === locId);
        await apiFetch(`/api/admin/locations/${encodeURIComponent(locId)}`, {
          method: 'DELETE',
        });
        await refreshBootstrap();
        if (target) showToast(`Unit kerja ${target.name} dihapus.`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal menghapus unit kerja.', 'error');
      }
    },
    [apiFetch, locations, refreshBootstrap, showToast]
  );

  const savePlacement: AppContextValue['savePlacement'] = useCallback(
    async (input) => {
      try {
        await apiFetch('/api/admin/placements', {
          method: 'POST',
          body: JSON.stringify(input),
        });
        await refreshBootstrap();
        showToast('Data penempatan unit kerja berhasil disimpan.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal menyimpan penempatan.', 'error');
      }
    },
    [apiFetch, refreshBootstrap, showToast]
  );

  const togglePlacementActive = useCallback(
    async (plcId: string) => {
      try {
        await apiFetch(`/api/admin/placements/${encodeURIComponent(plcId)}/toggle`, {
          method: 'POST',
        });
        await refreshBootstrap();
        showToast('Status penempatan diperbarui.', 'info');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal memperbarui penempatan.', 'error');
      }
    },
    [apiFetch, refreshBootstrap, showToast]
  );

  const deletePlacement = useCallback(
    async (plcId: string) => {
      try {
        await apiFetch(`/api/admin/placements/${encodeURIComponent(plcId)}`, {
          method: 'DELETE',
        });
        await refreshBootstrap();
        showToast('Penempatan dihapus.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal menghapus penempatan.', 'error');
      }
    },
    [apiFetch, refreshBootstrap, showToast]
  );

  const saveCohort: AppContextValue['saveCohort'] = useCallback(
    async (input) => {
      try {
        await apiFetch('/api/admin/cohorts', {
          method: 'POST',
          body: JSON.stringify(input),
        });
        await refreshBootstrap();
        showToast(
          input.id ? 'Angkatan berhasil diperbarui.' : 'Angkatan baru berhasil ditambahkan.'
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal menyimpan angkatan.', 'error');
      }
    },
    [apiFetch, refreshBootstrap, showToast]
  );

  const toggleCohortStatus = useCallback(
    async (cohId: string) => {
      try {
        await apiFetch(`/api/admin/cohorts/${encodeURIComponent(cohId)}/toggle`, {
          method: 'POST',
        });
        await refreshBootstrap();
        showToast('Status angkatan diperbarui.', 'info');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal mengubah status angkatan.', 'error');
      }
    },
    [apiFetch, refreshBootstrap, showToast]
  );

  const deleteCohort = useCallback(
    async (cohId: string) => {
      try {
        const target = cohorts.find((c) => c.id === cohId);
        await apiFetch(`/api/admin/cohorts/${encodeURIComponent(cohId)}`, {
          method: 'DELETE',
        });
        await refreshBootstrap();
        if (target) showToast(`Angkatan ${target.name} dihapus.`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal menghapus angkatan.', 'error');
      }
    },
    [apiFetch, cohorts, refreshBootstrap, showToast]
  );

  const saveHoliday: AppContextValue['saveHoliday'] = useCallback(
    async (input) => {
      try {
        await apiFetch('/api/admin/holidays', {
          method: 'POST',
          body: JSON.stringify(input),
        });
        await refreshBootstrap();
        showToast(
          input.id ? 'Hari libur berhasil diperbarui.' : 'Hari libur berhasil ditambahkan.'
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal menyimpan hari libur.', 'error');
      }
    },
    [apiFetch, refreshBootstrap, showToast]
  );

  const deleteHoliday = useCallback(
    async (holId: string) => {
      try {
        await apiFetch(`/api/admin/holidays/${encodeURIComponent(holId)}`, {
          method: 'DELETE',
        });
        await refreshBootstrap();
        showToast('Hari libur dihapus.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal menghapus hari libur.', 'error');
      }
    },
    [apiFetch, refreshBootstrap, showToast]
  );

  const updateSettings = useCallback(
    async (next: AppSettings) => {
      try {
        await apiFetch('/api/admin/settings', {
          method: 'PUT',
          body: JSON.stringify(next),
        });
        await refreshBootstrap();
        showToast('Pengaturan sistem berhasil disimpan.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.', 'error');
      }
    },
    [apiFetch, refreshBootstrap, showToast]
  );

  const saveRole: AppContextValue['saveRole'] = useCallback(
    async (input) => {
      try {
        await apiFetch('/api/admin/roles', {
          method: 'POST',
          body: JSON.stringify(input),
        });
        await refreshBootstrap();
        showToast(
          input.id
            ? `Peran "${input.name}" berhasil diperbarui.`
            : `Peran baru "${input.name}" berhasil dibuat.`
        );
        return true;
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal menyimpan peran.', 'error');
        return false;
      }
    },
    [apiFetch, refreshBootstrap, showToast]
  );

  const toggleRoleActive = useCallback(
    async (roleId: string) => {
      try {
        const target = roles.find((r) => r.id === roleId);
        await apiFetch(`/api/admin/roles/${encodeURIComponent(roleId)}/toggle`, {
          method: 'POST',
        });
        await refreshBootstrap();
        if (target) {
          showToast(
            `Peran ${target.name} ${target.active ? 'dinonaktifkan' : 'diaktifkan'}.`,
            'info'
          );
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal mengubah status peran.', 'error');
      }
    },
    [apiFetch, refreshBootstrap, roles, showToast]
  );

  const deleteRole = useCallback(
    async (roleId: string) => {
      try {
        const target = roles.find((r) => r.id === roleId);
        await apiFetch(`/api/admin/roles/${encodeURIComponent(roleId)}`, {
          method: 'DELETE',
        });
        await refreshBootstrap();
        if (target) showToast(`Peran "${target.name}" dihapus.`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal menghapus peran.', 'error');
      }
    },
    [apiFetch, refreshBootstrap, roles, showToast]
  );

  const updateUserAccess: AppContextValue['updateUserAccess'] = useCallback(
    async (userId, input) => {
      try {
        await apiFetch(`/api/admin/users/${encodeURIComponent(userId)}/access`, {
          method: 'PUT',
          body: JSON.stringify(input),
        });
        await refreshBootstrap();
        showToast('Hak akses pengguna berhasil diperbarui.');
        return true;
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Gagal memperbarui hak akses pengguna.',
          'error'
        );
        return false;
      }
    },
    [apiFetch, refreshBootstrap, showToast]
  );

  return (
    <AppContext.Provider
      value={{
        todayIso,
        currentUser,
        roles,
        effectivePermissions,
        hasPermission,
        users,
        locations,
        cohorts,
        placements,
        holidays,
        attendance,
        journals,
        leaves,
        notifications,
        auditLogs,
        settings,
        toasts,
        isSimulatingLoad,
        simulatedError,
        showToast,
        dismissToast,
        triggerSkeletonDemo,
        clearSimulatedError,
        setSimulatedError,
        login,
        logout,
        changePassword,
        checkIn,
        checkOut,
        submitJournal,
        submitLeave,
        cancelLeave,
        markNotificationRead,
        markAllNotificationsRead,
        reviewJournal,
        reviewLeave,
        saveUser,
        importUsersBatch,
        toggleUserActive,
        deleteUser,
        saveLocation,
        toggleLocationActive,
        deleteLocation,
        savePlacement,
        togglePlacementActive,
        deletePlacement,
        saveCohort,
        toggleCohortStatus,
        deleteCohort,
        saveHoliday,
        deleteHoliday,
        updateSettings,
        recordAuditLog,
        saveRole,
        toggleRoleActive,
        deleteRole,
        updateUserAccess,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp harus digunakan di dalam AppProvider');
  return ctx;
}
