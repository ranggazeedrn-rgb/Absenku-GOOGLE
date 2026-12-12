import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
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
  PasswordResetRequestItem,
  PermissionKey,
  PermissionOverrides,
  PklEvaluation,
  Placement,
  PklLocation,
  QrDurationMode,
  ToastItem,
  UnitQrTokenItem,
  User,
  UserRole,
} from '../types/absenku.js';
import { getWibTimeParts } from '../utils/attendanceLogic.js';
import { INITIAL_ROLES, resolveEffectivePermissions } from '../utils/rbac.js';
import { findNewlyArrivedPendingResets } from '../utils/passwordResetTimer.js';
import {
  attachResetAudioUnlock,
  getResetSoundEnabled,
  playResetAlertChime,
  setResetSoundEnabled,
} from '../utils/resetSound.js';

export interface KioskQrData {
  unit: PklLocation;
  qr: {
    payload: string;
    barcodeCode: string;
    windowIndex: number;
    expiresAtMs: number;
    remainingSeconds: number;
    windowSeconds: number;
  };
  todayIso: string;
  recentCheckIns: Array<{
    id: string;
    studentName: string;
    nis: string;
    checkInTime: string;
    checkOutTime?: string;
    status: string;
    verificationMethod?: string;
  }>;
}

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
  evaluations?: PklEvaluation[];
  passwordResetRequests?: PasswordResetRequestItem[];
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
  evaluations: PklEvaluation[];
  passwordResetRequests: PasswordResetRequestItem[];
  notifications: AppNotification[];
  auditLogs: AuditLogEntry[];
  settings: AppSettings;
  toasts: ToastItem[];
  isSimulatingLoad: boolean;
  isSyncing: boolean;
  simulatedError: string | null;
  latestRealtimeReset: PasswordResetRequestItem | null;
  recentResetIds: string[];
  resetSoundEnabled: boolean;
  openResetTabSignal: number;

  // Toast & UI helpers
  showToast: (message: string, type?: ToastItem['type']) => void;
  dismissToast: (id: string) => void;
  dismissRealtimeReset: () => void;
  toggleResetSound: () => void;
  testResetSound: () => Promise<boolean>;
  triggerOpenResetTab: () => void;
  triggerSkeletonDemo: () => void;
  refreshData: () => Promise<void>;
  getAuthToken: () => string | null;
  clearSimulatedError: () => void;
  setSimulatedError: (msg: string | null) => void;

  // Auth
  login: (identifier: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => void;
  changePassword: (
    oldPassword: string,
    newPassword: string
  ) => Promise<{ ok: boolean; error?: string }>;

  // Uploads & Kiosk
  uploadAttachment: (input: {
    category: 'journal' | 'leave';
    fileName: string;
    mimeType: string;
    dataUrl: string;
  }) => Promise<{ id: string; url: string; fileName: string; mimeType: string; sizeBytes: number }>;
  fetchKioskQr: (locationId: string) => Promise<KioskQrData>;
  fetchUnitQrData: () => Promise<{ units: PklLocation[]; tokens: UnitQrTokenItem[] }>;
  generateUnitQr: (input: {
    workUnitId: string;
    label?: string;
    durationMode: QrDurationMode;
    deactivatePrevious: boolean;
  }) => Promise<UnitQrTokenItem>;
  revokeUnitQr: (tokenId: string) => Promise<UnitQrTokenItem>;

  // Mahasiswa actions
  checkIn: (params: {
    scannedBarcode?: string;
    isManual?: boolean;
    manualReason?: string;
    lat?: number;
    lng?: number;
  }) => Promise<{ ok: boolean; message: string }>;
  checkOut: (params: {
    scannedBarcode?: string;
    isManual?: boolean;
    manualReason?: string;
    lat?: number;
    lng?: number;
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
  sendAttendanceReminders: (options?: {
    studentIds?: string[];
    message?: string;
    type?: 'check_in' | 'check_out';
  }) => Promise<{ ok: boolean; count: number; error?: string }>;

  // Pembimbing actions
  reviewJournal: (
    journalId: string,
    decision: 'disetujui' | 'revisi',
    note?: string
  ) => Promise<void>;
  bulkReviewJournals: (
    journalIds: string[],
    decision: 'disetujui' | 'revisi',
    note?: string
  ) => Promise<boolean>;
  reviewLeave: (
    leaveId: string,
    decision: 'disetujui' | 'ditolak',
    note?: string
  ) => Promise<void>;
  saveEvaluation: (input: {
    studentId: string;
    disciplineScore: number;
    attitudeScore: number;
    performanceScore: number;
    reportScore: number;
    notes?: string;
    status: 'draft' | 'final';
  }) => Promise<{ ok: boolean; evaluation?: PklEvaluation; error?: string }>;

  // Admin actions
  saveUser: (user: Omit<User, 'id' | 'avatarInitials'> & { id?: string; password?: string }) => Promise<{ ok: boolean; error?: string }>;
  resolvePasswordReset: (
    requestId: string,
    action: 'approve' | 'reject'
  ) => Promise<{ ok: boolean; oneTimeCode?: string; error?: string }>;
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
  const [evaluations, setEvaluations] = useState<PklEvaluation[]>([]);
  const [passwordResetRequests, setPasswordResetRequests] = useState<PasswordResetRequestItem[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [settings, setSettings] = useState<AppSettings>(INITIAL_SETTINGS);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [isSimulatingLoad, setIsSimulatingLoad] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [simulatedError, setSimulatedError] = useState<string | null>(null);
  const [latestRealtimeReset, setLatestRealtimeReset] =
    useState<PasswordResetRequestItem | null>(null);
  const [recentResetIds, setRecentResetIds] = useState<string[]>([]);
  const [resetSoundEnabled, setResetSoundEnabledState] = useState<boolean>(() =>
    getResetSoundEnabled()
  );
  const [openResetTabSignal, setOpenResetTabSignal] = useState(0);

  const knownPendingResetIdsRef = useRef<Set<string>>(new Set());
  const hasHydratedResetsRef = useRef(false);

  const effectivePermissions = useMemo(
    () => resolveEffectivePermissions(currentUser, roles),
    [currentUser, roles]
  );

  const hasPermission = useCallback(
    (permission: PermissionKey) => effectivePermissions.has(permission),
    [effectivePermissions]
  );

  const getAuthToken = useCallback(() => tokenRef.current, []);

  const triggerRealtimeResetAlert = useCallback((incoming: PasswordResetRequestItem[]) => {
    if (incoming.length === 0) return;
    const newest = incoming[0];
    setLatestRealtimeReset(newest);
    setRecentResetIds((prev) => {
      const merged = new Set(prev);
      for (const item of incoming) merged.add(item.id);
      return Array.from(merged);
    });
    void playResetAlertChime();
  }, []);

  const applyBootstrap = useCallback(
    (data: BootstrapPayload) => {
      const nextResets = Array.isArray(data.passwordResetRequests)
        ? data.passwordResetRequests
        : [];
      const canManageResets =
        data.currentUser.role === 'admin' ||
        resolveEffectivePermissions(
          data.currentUser,
          Array.isArray(data.roles) && data.roles.length > 0 ? data.roles : INITIAL_ROLES
        ).has('admin-pengguna');

      if (canManageResets) {
        if (hasHydratedResetsRef.current) {
          const arrived = findNewlyArrivedPendingResets(
            knownPendingResetIdsRef.current,
            nextResets
          );
          if (arrived.length > 0) {
            triggerRealtimeResetAlert(arrived);
          }
        }
        knownPendingResetIdsRef.current = new Set(
          nextResets.filter((r) => r.status === 'pending').map((r) => r.id)
        );
        hasHydratedResetsRef.current = true;
      }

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
      setEvaluations(Array.isArray(data.evaluations) ? data.evaluations : []);
      setPasswordResetRequests(nextResets);
      setNotifications(data.notifications);
      setAuditLogs(data.auditLogs);
      setSettings(data.settings);
    },
    [triggerRealtimeResetAlert]
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const dismissRealtimeReset = useCallback(() => {
    setLatestRealtimeReset(null);
  }, []);

  const toggleResetSound = useCallback(() => {
    setResetSoundEnabledState((prev) => {
      const next = !prev;
      setResetSoundEnabled(next);
      if (next) {
        void playResetAlertChime(true);
      }
      return next;
    });
  }, []);

  const testResetSound = useCallback(async () => {
    return playResetAlertChime(true);
  }, []);

  const triggerOpenResetTab = useCallback(() => {
    setOpenResetTabSignal((s) => s + 1);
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

  const clearSessionState = useCallback(() => {
    tokenRef.current = null;
    hasHydratedResetsRef.current = false;
    knownPendingResetIdsRef.current = new Set();
    setLatestRealtimeReset(null);
    setRecentResetIds([]);
    setCurrentUser(null);
    setRoles(INITIAL_ROLES);
    setUsers([]);
    setAttendance([]);
    setJournals([]);
    setLeaves([]);
    setEvaluations([]);
    setPasswordResetRequests([]);
    setNotifications([]);
    setAuditLogs([]);
    setPlacements([]);
    void logOutFirebase().catch(() => {});
  }, []);

  const apiFetch = useCallback(
    async <T,>(url: string, init: RequestInit = {}): Promise<T> => {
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
        if (response.status === 401 && !url.startsWith('/api/auth/login')) {
          const hadSession = Boolean(tokenRef.current);
          clearSessionState();
          if (hadSession) {
            showToast('Sesi berakhir. Silakan masuk ulang.', 'info');
          }
        }
        throw new Error(msg);
      }
      return parsed as T;
    },
    [clearSessionState, showToast]
  );

  const refreshBootstrap = useCallback(async () => {
    if (!tokenRef.current) return;
    setIsSyncing(true);
    try {
      const data = await apiFetch<BootstrapPayload>('/api/bootstrap');
      applyBootstrap(data);
    } catch (err) {
      if (tokenRef.current) {
        showToast(
          err instanceof Error ? err.message : 'Gagal menyegarkan data dari server.',
          'error'
        );
      }
    } finally {
      setIsSyncing(false);
    }
  }, [apiFetch, applyBootstrap, showToast]);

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
    clearSessionState();
  }, [clearSessionState]);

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

  const sendAttendanceReminders = useCallback(
    async (options?: {
      studentIds?: string[];
      message?: string;
      type?: 'check_in' | 'check_out';
    }) => {
      try {
        const res = await apiFetch<{ ok: boolean; count: number; recipients: string[] }>(
          '/api/attendance/remind',
          {
            method: 'POST',
            body: JSON.stringify(options ?? {}),
          }
        );
        await refreshBootstrap();
        const count = res.count ?? 0;
        if (count > 0) {
          showToast(`Pengingat presensi berhasil dikirim ke ${count} mahasiswa.`, 'success');
        } else {
          showToast('Semua mahasiswa sudah melakukan presensi hari ini.', 'info');
        }
        return { ok: true, count };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal mengirim pengingat presensi.';
        showToast(msg, 'error');
        return { ok: false, count: 0, error: msg };
      }
    },
    [apiFetch, refreshBootstrap, showToast]
  );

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

  const uploadAttachment: AppContextValue['uploadAttachment'] = useCallback(
    async (input) => {
      return apiFetch<{
        id: string;
        url: string;
        fileName: string;
        mimeType: string;
        sizeBytes: number;
      }>('/api/uploads', {
        method: 'POST',
        body: JSON.stringify(input),
      });
    },
    [apiFetch]
  );

  const fetchKioskQr: AppContextValue['fetchKioskQr'] = useCallback(
    async (locationId) => {
      return apiFetch<KioskQrData>(`/api/kiosk/qr/${encodeURIComponent(locationId)}`);
    },
    [apiFetch]
  );

  const fetchUnitQrData: AppContextValue['fetchUnitQrData'] = useCallback(async () => {
    return apiFetch<{ units: PklLocation[]; tokens: UnitQrTokenItem[] }>('/api/qr-units');
  }, [apiFetch]);

  const generateUnitQr: AppContextValue['generateUnitQr'] = useCallback(
    async (input) => {
      const res = await apiFetch<{ token: UnitQrTokenItem }>('/api/qr-units/generate', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      showToast(`QR Code "${res.token.label}" berhasil dibuat.`);
      return res.token;
    },
    [apiFetch, showToast]
  );

  const revokeUnitQr: AppContextValue['revokeUnitQr'] = useCallback(
    async (tokenId) => {
      const res = await apiFetch<{ token: UnitQrTokenItem }>(
        `/api/qr-units/${encodeURIComponent(tokenId)}/revoke`,
        { method: 'POST' }
      );
      showToast(`QR Code "${res.token.label}" telah dicabut.`, 'info');
      return res.token;
    },
    [apiFetch, showToast]
  );

  const bulkReviewJournals: AppContextValue['bulkReviewJournals'] = useCallback(
    async (journalIds, decision, note) => {
      try {
        const res = await apiFetch<{ ok: boolean; journals: JournalEntry[] }>(
          '/api/journals/bulk-review',
          {
            method: 'POST',
            body: JSON.stringify({ journalIds, decision, note }),
          }
        );
        const updatedMap = new Map(res.journals.map((j) => [j.id, j]));
        setJournals((prev) => prev.map((j) => updatedMap.get(j.id) ?? j));
        showToast(
          decision === 'disetujui'
            ? `${res.journals.length} jurnal berhasil disetujui sekaligus.`
            : `${res.journals.length} jurnal diminta revisi.`,
          decision === 'disetujui' ? 'success' : 'info'
        );
        return true;
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Gagal memproses verifikasi massal.',
          'error'
        );
        return false;
      }
    },
    [apiFetch, showToast]
  );

  const saveEvaluation: AppContextValue['saveEvaluation'] = useCallback(
    async (input) => {
      try {
        const res = await apiFetch<{ evaluation: PklEvaluation }>('/api/evaluations', {
          method: 'POST',
          body: JSON.stringify(input),
        });
        setEvaluations((prev) => [
          res.evaluation,
          ...prev.filter((ev) => ev.studentId !== res.evaluation.studentId),
        ]);
        showToast(
          input.status === 'final'
            ? 'Nilai akhir PKL berhasil dipublikasikan ke mahasiswa.'
            : 'Draf penilaian PKL disimpan.'
        );
        return { ok: true, evaluation: res.evaluation };
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Gagal menyimpan penilaian akhir PKL.';
        showToast(message, 'error');
        return { ok: false, error: message };
      }
    },
    [apiFetch, showToast]
  );

  const resolvePasswordReset: AppContextValue['resolvePasswordReset'] = useCallback(
    async (requestId, action) => {
      try {
        const res = await apiFetch<{
          request: PasswordResetRequestItem;
          oneTimeCode?: string;
        }>(`/api/admin/password-resets/${encodeURIComponent(requestId)}/resolve`, {
          method: 'POST',
          body: JSON.stringify({ action }),
        });
        setPasswordResetRequests((prev) =>
          prev.map((r) => (r.id === res.request.id ? res.request : r))
        );
        if (res.request.status !== 'pending') {
          knownPendingResetIdsRef.current.delete(res.request.id);
          setLatestRealtimeReset((cur) => (cur?.id === res.request.id ? null : cur));
        }
        showToast(
          action === 'approve'
            ? 'Kode reset kata sandi berhasil diterbitkan (berlaku 30 menit).'
            : 'Permintaan reset kata sandi ditolak.',
          action === 'approve' ? 'success' : 'info'
        );
        return { ok: true, oneTimeCode: res.oneTimeCode };
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Gagal memproses permintaan reset kata sandi.';
        showToast(message, 'error');
        return { ok: false, error: message };
      }
    },
    [apiFetch, showToast]
  );

  const canMonitorResets = Boolean(
    currentUser &&
      (effectivePermissions.has('admin-pengguna') ||
        effectivePermissions.has('action.manage_users'))
  );

  useEffect(() => {
    if (!canMonitorResets) return;
    return attachResetAudioUnlock();
  }, [canMonitorResets]);

  // Realtime SSE stream + quiet background fallback for admin password reset requests
  useEffect(() => {
    if (!canMonitorResets || !tokenRef.current) return;

    let cancelled = false;
    let controller: AbortController | null = null;
    let reconnectTimer: number | null = null;
    let sseConnected = false;

    const silentSync = async () => {
      if (cancelled || !tokenRef.current) return;
      try {
        const data = await apiFetch<BootstrapPayload>('/api/bootstrap');
        if (!cancelled) {
          applyBootstrap(data);
        }
      } catch {
        // Ignore transient background sync errors
      }
    };

    const handleSsePayload = (eventType: string, rawData: string) => {
      try {
        const parsed = JSON.parse(rawData) as
          | { type: 'password_reset_new'; request: PasswordResetRequestItem }
          | { type: 'password_reset_updated'; requestId: string; status: PasswordResetRequestItem['status'] };

        if (eventType === 'password_reset_new' && parsed.type === 'password_reset_new') {
          const reqItem = parsed.request;
          const isNew = !knownPendingResetIdsRef.current.has(reqItem.id);
          knownPendingResetIdsRef.current.add(reqItem.id);

          setPasswordResetRequests((prev) => {
            const updatedPrev = prev.map((r) => {
              if (
                r.userId === reqItem.userId &&
                (r.status === 'pending' || r.status === 'approved') &&
                r.id !== reqItem.id
              ) {
                knownPendingResetIdsRef.current.delete(r.id);
                return { ...r, status: 'rejected' as const, resolvedAt: reqItem.createdAt };
              }
              return r;
            });
            return [reqItem, ...updatedPrev.filter((r) => r.id !== reqItem.id)];
          });

          if (isNew) {
            triggerRealtimeResetAlert([reqItem]);
          }
          void silentSync();
        } else if (
          eventType === 'password_reset_updated' &&
          parsed.type === 'password_reset_updated'
        ) {
          if (parsed.status !== 'pending') {
            knownPendingResetIdsRef.current.delete(parsed.requestId);
            setLatestRealtimeReset((cur) => (cur?.id === parsed.requestId ? null : cur));
          }
          void silentSync();
        }
      } catch {
        // Ignore malformed SSE event payload
      }
    };

    const connectSse = async () => {
      if (cancelled || !tokenRef.current) return;
      controller = new AbortController();
      try {
        const response = await fetch('/api/admin/events', {
          headers: { Authorization: `Bearer ${tokenRef.current}` },
          signal: controller.signal,
        });
        if (!response.ok || !response.body) {
          throw new Error(`SSE HTTP ${response.status}`);
        }
        sseConnected = true;
        void silentSync();
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!cancelled) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() ?? '';

          for (const frame of frames) {
            if (!frame.trim() || frame.startsWith(':')) continue;
            let evName = 'message';
            const dataLines: string[] = [];
            for (const line of frame.split('\n')) {
              if (line.startsWith('event:')) {
                evName = line.slice('event:'.length).trim();
              } else if (line.startsWith('data:')) {
                dataLines.push(line.slice('data:'.length).trim());
              }
            }
            if (dataLines.length > 0 && evName !== 'ready') {
              handleSsePayload(evName, dataLines.join('\n'));
            }
          }
        }
      } catch {
        // Reconnect below if still active
      } finally {
        sseConnected = false;
        if (!cancelled && tokenRef.current) {
          reconnectTimer = window.setTimeout(() => {
            void connectSse();
          }, 3000);
        }
      }
    };

    void connectSse();

    // Fallback poll when SSE is disconnected, plus gentle 15s safety sync
    let tickCount = 0;
    const fallbackTimer = window.setInterval(() => {
      tickCount += 1;
      if (!sseConnected || tickCount % 3 === 0) {
        void silentSync();
      }
    }, 5000);

    return () => {
      cancelled = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      window.clearInterval(fallbackTimer);
      controller?.abort();
    };
  }, [canMonitorResets, currentUser?.id, apiFetch, applyBootstrap, triggerRealtimeResetAlert]);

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
        evaluations,
        passwordResetRequests,
        notifications,
        auditLogs,
        settings,
        toasts,
        isSimulatingLoad,
        isSyncing,
        simulatedError,
        latestRealtimeReset,
        recentResetIds,
        resetSoundEnabled,
        openResetTabSignal,
        showToast,
        dismissToast,
        dismissRealtimeReset,
        toggleResetSound,
        testResetSound,
        triggerOpenResetTab,
        triggerSkeletonDemo,
        refreshData: refreshBootstrap,
        getAuthToken,
        clearSimulatedError,
        setSimulatedError,
        login,
        logout,
        changePassword,
        uploadAttachment,
        fetchKioskQr,
        fetchUnitQrData,
        generateUnitQr,
        revokeUnitQr,
        checkIn,
        checkOut,
        submitJournal,
        submitLeave,
        cancelLeave,
        markNotificationRead,
        markAllNotificationsRead,
        sendAttendanceReminders,
        reviewJournal,
        bulkReviewJournals,
        reviewLeave,
        saveEvaluation,
        saveUser,
        resolvePasswordReset,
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
