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
  DailyUniform,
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
  SchoolSchedule,
  ToastItem,
  UnitQrTokenItem,
  User,
  UserRole,
} from '../types/absenku.js';
import { getWibTimeParts } from '../utils/attendanceLogic.js';
import {
  getSynchronizedNowMs,
  getSynchronizedWibTime,
  syncClockWithServer,
  applyServerTimePing,
  getClockOffset,
  isClockSynced,
  type SynchronizedWibTime,
} from '../utils/clockSync.js';
import type { RealtimeAppEvent } from '../lib/realtime.js';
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
  schoolSchedules: SchoolSchedule[];
  dailyUniforms: DailyUniform[];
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
  schoolSchedules: SchoolSchedule[];
  dailyUniforms: DailyUniform[];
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

  // Realtime Clock Synchronization (down to milliseconds)
  synchronizedClock: SynchronizedWibTime;
  clockOffsetMs: number;
  isClockSynchronized: boolean;
  resyncClock: () => Promise<void>;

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

  saveSchoolSchedule: (input: Omit<SchoolSchedule, 'id'> & { id?: string }) => Promise<void>;
  deleteSchoolSchedule: (scheduleId: string) => Promise<void>;
  updateDailyUniforms: (
    items: Array<Omit<DailyUniform, 'id'> & { id?: string }>
  ) => Promise<void>;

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
  const [schoolSchedules, setSchoolSchedules] = useState<SchoolSchedule[]>([]);
  const [dailyUniforms, setDailyUniforms] = useState<DailyUniform[]>([]);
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

  const showToast = useCallback((message: string, type: ToastItem['type'] = 'success') => {
    const id = Math.random().toString(36).slice(2, 9);
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);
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

  // Authoritative server clock synchronized down to milliseconds
  const [synchronizedClock, setSynchronizedClock] = useState<SynchronizedWibTime>(() =>
    getSynchronizedWibTime()
  );
  const [clockOffsetMs, setClockOffsetMs] = useState(() => getClockOffset());
  const [isClockSynchronized, setIsClockSynchronized] = useState(() => isClockSynced());

  const resyncClock = useCallback(async () => {
    try {
      const res = await syncClockWithServer();
      setClockOffsetMs(res.offsetMs);
      setIsClockSynchronized(true);
    } catch {
      // Clock sync fallback
    }
  }, []);

  useEffect(() => {
    void resyncClock();
  }, [resyncClock]);

  // High-precision clock tick (updates every 50ms for smooth millisecond display)
  useEffect(() => {
    const timer = window.setInterval(() => {
      const nowWib = getSynchronizedWibTime();
      setSynchronizedClock(nowWib);
      setTodayIso(nowWib.dateIso);
    }, 50);
    return () => window.clearInterval(timer);
  }, []);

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
      setSchoolSchedules(Array.isArray(data.schoolSchedules) ? data.schoolSchedules : []);
      setDailyUniforms(Array.isArray(data.dailyUniforms) ? data.dailyUniforms : []);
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
    async (_action: string, _target: string, _detail: string) => {
      // Audit logging is strictly performed server-side.
    },
    []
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
        void resyncClock();
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Email/NIM atau kata sandi tidak sesuai.',
        };
      }
    },
    [apiFetch, applyBootstrap, resyncClock]
  );

  const logout = useCallback(() => {
    const activeToken = tokenRef.current;
    if (activeToken) {
      void fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${activeToken}` },
      }).catch(() => {});
    }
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

  const resolvePasswordReset: AppContextValue['resolvePasswordReset'] = useCallback(
    async (requestId, action) => {
      try {
        const res = await apiFetch<{ ok: boolean; oneTimeCode?: string }>(
          `/api/admin/password-resets/${encodeURIComponent(requestId)}/resolve`,
          {
            method: 'POST',
            body: JSON.stringify({ action }),
          }
        );
        await refreshBootstrap();
        if (action === 'approve') {
          showToast('Permintaan reset disetujui. Kode sekali pakai telah dihasilkan.');
        } else {
          showToast('Permintaan reset ditolak.', 'info');
        }
        return { ok: true, oneTimeCode: res.oneTimeCode };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal memproses reset kata sandi.';
        showToast(msg, 'error');
        return { ok: false, error: msg };
      }
    },
    [apiFetch, refreshBootstrap, showToast]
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

  const saveSchoolSchedule: AppContextValue['saveSchoolSchedule'] = useCallback(
    async (input) => {
      try {
        await apiFetch('/api/admin/school-schedules', {
          method: 'POST',
          body: JSON.stringify(input),
        });
        await refreshBootstrap();
        showToast(
          input.id
            ? `Jadwal PKL ${input.schoolName} berhasil diperbarui.`
            : `Jadwal PKL ${input.schoolName} berhasil ditambahkan.`
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal menyimpan jadwal PKL.', 'error');
      }
    },
    [apiFetch, refreshBootstrap, showToast]
  );

  const deleteSchoolSchedule = useCallback(
    async (scheduleId: string) => {
      try {
        const target = schoolSchedules.find((s) => s.id === scheduleId);
        await apiFetch(`/api/admin/school-schedules/${encodeURIComponent(scheduleId)}`, {
          method: 'DELETE',
        });
        await refreshBootstrap();
        if (target) showToast(`Jadwal PKL ${target.schoolName} dihapus.`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal menghapus jadwal PKL.', 'error');
      }
    },
    [apiFetch, schoolSchedules, refreshBootstrap, showToast]
  );

  const updateDailyUniforms: AppContextValue['updateDailyUniforms'] = useCallback(
    async (items) => {
      try {
        await apiFetch('/api/admin/daily-uniforms', {
          method: 'PUT',
          body: JSON.stringify({ items }),
        });
        await refreshBootstrap();
        showToast('Ketentuan seragam harian berhasil disimpan.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal menyimpan seragam harian.', 'error');
      }
    },
    [apiFetch, refreshBootstrap, showToast]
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

  // Universal Real-Time SSE EventSource listener (auto updates journals, leaves, attendance, etc. in split-second)
  useEffect(() => {
    if (!tokenRef.current || !currentUser) return;

    let isCancelled = false;
    let es: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connectSSE = async () => {
      if (isCancelled || !tokenRef.current) return;
      let ticket = '';
      try {
        const ticketRes = await fetch('/api/realtime/ticket', {
          method: 'POST',
          headers: { Authorization: `Bearer ${tokenRef.current}` },
        });
        if (!ticketRes.ok) {
          throw new Error('Failed to obtain SSE ticket');
        }
        const ticketJson = (await ticketRes.json()) as { ticket?: string };
        ticket = typeof ticketJson.ticket === 'string' ? ticketJson.ticket : '';
      } catch {
        if (!isCancelled) {
          reconnectTimer = setTimeout(() => void connectSSE(), 4000);
        }
        return;
      }
      if (isCancelled || !ticket) return;

      const url = `/api/realtime/events?ticket=${encodeURIComponent(ticket)}`;
      es = new EventSource(url);

      es.addEventListener('journal_updated', (e) => {
        try {
          const data = JSON.parse((e as MessageEvent).data) as Extract<RealtimeAppEvent, { type: 'journal_updated' }>;
          if (data.journal) {
            setJournals((prev) =>
              prev.map((j) => (j.id === data.journal.id ? { ...j, ...data.journal } : j))
            );
          }
          if (currentUser.id === data.studentId) {
            showToast(
              data.decision === 'disetujui'
                ? `Jurnal Anda ("${data.journal.activity}") telah disetujui pembimbing!`
                : `Jurnal Anda ("${data.journal.activity}") memerlukan revisi: ${data.journal.supervisorNote ?? ''}`,
              data.decision === 'disetujui' ? 'success' : 'info'
            );
          }
          void refreshBootstrap();
        } catch (err) {
          console.error('Error handling journal_updated SSE:', err);
        }
      });

      es.addEventListener('journal_created', (e) => {
        try {
          const data = JSON.parse((e as MessageEvent).data) as Extract<RealtimeAppEvent, { type: 'journal_created' }>;
          if (data.journal) {
            setJournals((prev) => [
              data.journal,
              ...prev.filter((j) => j.id !== data.journal.id),
            ]);
          }
          if (currentUser.id === data.pembimbingId) {
            showToast(
              `Mahasiswa bimbingan mengirim jurnal baru: "${data.journal.activity}".`,
              'info'
            );
          }
          void refreshBootstrap();
        } catch (err) {
          console.error('Error handling journal_created SSE:', err);
        }
      });

      es.addEventListener('leave_updated', (e) => {
        try {
          const data = JSON.parse((e as MessageEvent).data) as Extract<RealtimeAppEvent, { type: 'leave_updated' }>;
          if (data.leave) {
            setLeaves((prev) =>
              prev.map((l) => (l.id === data.leave.id ? { ...l, ...data.leave } : l))
            );
          }
          if (currentUser.id === data.studentId) {
            showToast(
              data.decision === 'disetujui'
                ? `Pengajuan ${data.leave.type} Anda disetujui pembimbing!`
                : `Pengajuan ${data.leave.type} Anda ditolak: ${data.leave.supervisorNote ?? ''}`,
              data.decision === 'disetujui' ? 'success' : 'info'
            );
          }
          void refreshBootstrap();
        } catch (err) {
          console.error('Error handling leave_updated SSE:', err);
        }
      });

      es.addEventListener('leave_created', (e) => {
        try {
          const data = JSON.parse((e as MessageEvent).data) as Extract<RealtimeAppEvent, { type: 'leave_created' }>;
          if (data.leave) {
            setLeaves((prev) => [
              data.leave,
              ...prev.filter((l) => l.id !== data.leave.id),
            ]);
          }
          if (currentUser.id === data.pembimbingId) {
            showToast(
              `Pengajuan izin baru diajukan oleh mahasiswa bimbingan.`,
              'info'
            );
          }
          void refreshBootstrap();
        } catch (err) {
          console.error('Error handling leave_created SSE:', err);
        }
      });

      es.addEventListener('attendance_updated', (e) => {
        try {
          const data = JSON.parse((e as MessageEvent).data) as Extract<RealtimeAppEvent, { type: 'attendance_updated' }>;
          if (data.record) {
            setAttendance((prev) => [
              data.record,
              ...prev.filter((a) => a.id !== data.record.id),
            ]);
          }
          void refreshBootstrap();
        } catch (err) {
          console.error('Error handling attendance_updated SSE:', err);
        }
      });

      es.addEventListener('evaluation_updated', (e) => {
        try {
          const data = JSON.parse((e as MessageEvent).data) as Extract<RealtimeAppEvent, { type: 'evaluation_updated' }>;
          if (data.evaluation) {
            setEvaluations((prev) => [
              data.evaluation,
              ...prev.filter((ev) => ev.studentId !== data.evaluation.studentId),
            ]);
          }
          if (currentUser.id === data.studentId) {
            showToast('Nilai akhir PKL Anda telah dipublikasikan oleh pembimbing.', 'success');
          }
          void refreshBootstrap();
        } catch (err) {
          console.error('Error handling evaluation_updated SSE:', err);
        }
      });

      es.addEventListener('password_reset_new', (e) => {
        try {
          const data = JSON.parse((e as MessageEvent).data) as Extract<RealtimeAppEvent, { type: 'password_reset_new' }>;
          if (data.request) {
            setPasswordResetRequests((prev) => [
              data.request,
              ...prev.filter((r) => r.id !== data.request.id),
            ]);
            triggerRealtimeResetAlert([data.request]);
          }
        } catch (err) {
          console.error('Error handling password_reset_new SSE:', err);
        }
      });

      es.addEventListener('password_reset_updated', (e) => {
        try {
          const data = JSON.parse((e as MessageEvent).data) as Extract<RealtimeAppEvent, { type: 'password_reset_updated' }>;
          setPasswordResetRequests((prev) =>
            prev.map((r) => (r.id === data.requestId ? { ...r, status: data.status } : r))
          );
        } catch (err) {
          console.error('Error handling password_reset_updated SSE:', err);
        }
      });

      es.addEventListener('time_sync', (e) => {
        try {
          const data = JSON.parse((e as MessageEvent).data) as { serverTimeMs?: number };
          if (typeof data.serverTimeMs === 'number' && Number.isFinite(data.serverTimeMs)) {
            applyServerTimePing(data.serverTimeMs);
            setClockOffsetMs(getClockOffset());
            setIsClockSynchronized(true);
          }
        } catch {
          // Ignore time sync ping error
        }
      });

      es.addEventListener('data_invalidated', () => {
        void refreshBootstrap();
      });

      es.onerror = () => {
        if (es) {
          es.close();
          es = null;
        }
        if (!isCancelled) {
          reconnectTimer = setTimeout(() => void connectSSE(), 4000);
        }
      };
    };

    void connectSSE();

    return () => {
      isCancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (es) {
        es.close();
        es = null;
      }
    };
  }, [currentUser, refreshBootstrap, showToast, triggerRealtimeResetAlert]);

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
        schoolSchedules,
        dailyUniforms,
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
        synchronizedClock,
        clockOffsetMs,
        isClockSynchronized,
        resyncClock,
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
        saveSchoolSchedule,
        deleteSchoolSchedule,
        updateDailyUniforms,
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
