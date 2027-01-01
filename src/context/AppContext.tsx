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
import { INITIAL_ROLES, getDefaultRoleIdForBase, resolveEffectivePermissions } from '../utils/rbac.js';
import { findNewlyArrivedPendingResets } from '../utils/passwordResetTimer.js';
import {
  attachResetAudioUnlock,
  getResetSoundEnabled,
  playResetAlertChime,
  setResetSoundEnabled,
} from '../utils/resetSound.js';

const AUTH_TOKEN_STORAGE_KEY = 'absenku.auth.token';

function readStoredToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const stored = window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
    return stored && stored.trim() ? stored : null;
  } catch {
    return null;
  }
}

function persistAuthToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (token) {
      window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Storage may be unavailable in private/locked-down browsing contexts.
  }
}

function upsertRecord<T extends { id: string }>(items: T[], record: T): T[] {
  let found = false;
  const next = items.map((item) => {
    if (item.id === record.id) {
      found = true;
      return record;
    }
    return item;
  });
  return found ? next : [record, ...next];
}

function enumerateIsoDates(startDate: string, endDate: string): string[] {
  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [ey, em, ed] = endDate.split('-').map(Number);
  const startMs = Date.UTC(sy, sm - 1, sd);
  const endMs = Date.UTC(ey, em - 1, ed);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) return [];
  const count = Math.min(367, Math.floor((endMs - startMs) / 86_400_000) + 1);
  const dates: string[] = [];
  for (let i = 0; i < count; i += 1) {
    dates.push(new Date(startMs + i * 86_400_000).toISOString().slice(0, 10));
  }
  return dates;
}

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

export interface UnitQrPayloadData {
  payload: string;
  windowIndex: number;
  expiresAtMs: number;
  remainingSeconds: number;
  windowSeconds: number;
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

type BootstrapDomain = 'journals' | 'leaves' | 'attendance' | 'users' | 'all';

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
  isSyncing: boolean;
  isBootstrapping: boolean;
  bootstrapError: string | null;
  retryBootstrap: () => Promise<void>;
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
  refreshData: () => Promise<void>;
  getAuthToken: () => string | null;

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
  fetchUnitQrPayload: (tokenId: string) => Promise<UnitQrPayloadData>;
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

  saveHoliday: (
    hol: Omit<Holiday, 'id'> & { id?: string; endDate?: string }
  ) => Promise<boolean>;
  deleteHoliday: (holId: string | string[]) => Promise<void>;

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
  const tokenRef = useRef<string | null>(readStoredToken());
  const currentUserRef = useRef<User | null>(null);
  const usersRef = useRef<User[]>([]);
  const bootstrapInFlightRef = useRef<Promise<void> | null>(null);
  const bootstrapAbortRef = useRef<AbortController | null>(null);

  const [todayIso, setTodayIso] = useState(() => getWibTimeParts().dateIso);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isBootstrapping, setIsBootstrapping] = useState<boolean>(() =>
    Boolean(tokenRef.current)
  );
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);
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
  const [isSyncing, setIsSyncing] = useState(false);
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

  useEffect(() => {
    currentUserRef.current = currentUser;
    usersRef.current = users;
  }, [currentUser, users]);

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

  const getAuthToken = useCallback(() => {
    if (!tokenRef.current) {
      tokenRef.current = readStoredToken();
    }
    return tokenRef.current;
  }, []);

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

      setBootstrapError(null);
      setIsBootstrapping(false);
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

  const applyBootstrapSlices = useCallback(
    (data: BootstrapPayload, domains: Set<BootstrapDomain>) => {
      if (domains.has('all')) {
        applyBootstrap(data);
        return;
      }
      if (domains.has('users')) {
        if (data.currentUser) setCurrentUser(data.currentUser);
        if (Array.isArray(data.users)) setUsers(data.users);
        if (Array.isArray(data.roles) && data.roles.length > 0) setRoles(data.roles);
      }
      if (domains.has('attendance') && Array.isArray(data.attendance)) {
        setAttendance(data.attendance);
      }
      if (domains.has('journals') && Array.isArray(data.journals)) {
        setJournals(data.journals);
      }
      if (domains.has('leaves') && Array.isArray(data.leaves)) {
        setLeaves(data.leaves);
      }
    },
    [applyBootstrap]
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
    persistAuthToken(null);
    bootstrapAbortRef.current?.abort();
    bootstrapAbortRef.current = null;
    bootstrapInFlightRef.current = null;
    setIsBootstrapping(false);
    setBootstrapError(null);
    setIsSyncing(false);
    hasHydratedResetsRef.current = false;
    knownPendingResetIdsRef.current = new Set();
    setLatestRealtimeReset(null);
    setRecentResetIds([]);
    setCurrentUser(null);
    setRoles(INITIAL_ROLES);
    setUsers([]);
    setLocations([]);
    setCohorts([]);
    setSchoolSchedules([]);
    setDailyUniforms([]);
    setPlacements([]);
    setHolidays([]);
    setSettings(INITIAL_SETTINGS);
    setAttendance([]);
    setJournals([]);
    setLeaves([]);
    setEvaluations([]);
    setPasswordResetRequests([]);
    setNotifications([]);
    setAuditLogs([]);
    void logOutFirebase().catch(() => {});
  }, []);

  const apiFetch = useCallback(
    async <T,>(url: string, init: RequestInit = {}): Promise<T> => {
      if (!tokenRef.current) {
        tokenRef.current = readStoredToken();
      }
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
        const isAuthAttempt =
          url.startsWith('/api/auth/login') ||
          url.startsWith('/api/auth/password-reset/');
        if (response.status === 401 && !isAuthAttempt) {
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

  const runBootstrap = useCallback(
    async (mode: 'startup' | 'refresh' = 'refresh') => {
      const activeToken = tokenRef.current ?? readStoredToken();
      if (!activeToken) {
        if (mode === 'startup') {
          setIsBootstrapping(false);
          setBootstrapError(null);
        }
        return;
      }
      tokenRef.current = activeToken;
      if (bootstrapInFlightRef.current) {
        return bootstrapInFlightRef.current;
      }
      if (mode === 'startup') {
        setIsBootstrapping(true);
        setBootstrapError(null);
      } else {
        setIsSyncing(true);
      }
      const controller = new AbortController();
      bootstrapAbortRef.current = controller;
      let timedOut = false;
      const timeoutId = window.setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, 15000);
      const task = (async () => {
        try {
          const data = await apiFetch<BootstrapPayload>('/api/bootstrap', {
            signal: controller.signal,
          });
          if (tokenRef.current !== activeToken) return;
          applyBootstrap(data);
          setBootstrapError(null);
        } catch (err) {
          if (tokenRef.current !== activeToken) return;
          const isAbort =
            (err instanceof DOMException || err instanceof Error) && err.name === 'AbortError';
          if (isAbort && !timedOut) return;
          const message = timedOut
            ? 'Waktu koneksi habis saat memuat data aplikasi. Periksa koneksi lalu coba lagi.'
            : err instanceof Error
            ? err.message
            : 'Gagal memuat data aplikasi dari server.';
          if (mode === 'startup') {
            setBootstrapError(message);
          } else {
            showToast(message, 'error');
          }
        } finally {
          window.clearTimeout(timeoutId);
          if (bootstrapAbortRef.current === controller) {
            bootstrapAbortRef.current = null;
            bootstrapInFlightRef.current = null;
          }
          if (tokenRef.current === activeToken) {
            setIsBootstrapping(false);
            setIsSyncing(false);
          }
        }
      })();
      bootstrapInFlightRef.current = task;
      return task;
    },
    [apiFetch, applyBootstrap, showToast]
  );

  const refreshBootstrap = useCallback(async () => {
    await runBootstrap('refresh');
  }, [runBootstrap]);

  const retryBootstrap = useCallback(async () => {
    await runBootstrap('startup');
  }, [runBootstrap]);

  useEffect(() => {
    if (tokenRef.current) {
      void runBootstrap('startup');
    } else {
      setIsBootstrapping(false);
    }
  }, [runBootstrap]);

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
        bootstrapAbortRef.current?.abort();
        bootstrapAbortRef.current = null;
        bootstrapInFlightRef.current = null;
        tokenRef.current = res.token;
        persistAuthToken(res.token);
        applyBootstrap(res.bootstrap);
        setBootstrapError(null);
        setIsBootstrapping(false);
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

  const applyApprovedLeaveAttendance = useCallback((leave: LeaveRequest) => {
    if (leave.status !== 'disetujui') return;
    const student = usersRef.current.find((u) => u.id === leave.studentId);
    const locationId =
      student?.locationId ??
      (currentUserRef.current?.id === leave.studentId
        ? currentUserRef.current.locationId
        : undefined);
    if (!locationId) return;
    const dates = enumerateIsoDates(leave.startDate, leave.endDate);
    if (dates.length === 0) return;
    setAttendance((prev) => {
      const existingDates = new Set(
        prev
          .filter(
            (a) =>
              a.studentId === leave.studentId &&
              a.date >= leave.startDate &&
              a.date <= leave.endDate
          )
          .map((a) => a.date)
      );
      const additions: AttendanceRecord[] = dates
        .filter((date) => !existingDates.has(date))
        .map((date) => ({
          id: `att-leave-${leave.id}-${date}`,
          studentId: leave.studentId,
          locationId,
          date,
          status: leave.type,
        }));
      return additions.length > 0 ? [...prev, ...additions] : prev;
    });
  }, []);

  const cancelLeave = useCallback(
    async (leaveId: string) => {
      try {
        const res = await apiFetch<{ ok: boolean; leave?: LeaveRequest }>(
          `/api/leaves/${encodeURIComponent(leaveId)}/cancel`,
          { method: 'POST' }
        );
        setLeaves((prev) =>
          res.leave
            ? upsertRecord(prev, res.leave)
            : prev.map((l) => (l.id === leaveId ? { ...l, status: 'dibatalkan' } : l))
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
    [apiFetch, showToast]
  );

  const reviewJournal = useCallback(
    async (journalId: string, decision: 'disetujui' | 'revisi', note?: string) => {
      try {
        const res = await apiFetch<{ ok: boolean; journal: JournalEntry }>(
          `/api/journals/${encodeURIComponent(journalId)}/review`,
          {
            method: 'POST',
            body: JSON.stringify({ decision, note }),
          }
        );
        setJournals((prev) =>
          res.journal ? upsertRecord(prev, res.journal) : prev
        );
        showToast(
          decision === 'disetujui'
            ? 'Jurnal mahasiswa berhasil disetujui.'
            : 'Permintaan revisi jurnal telah dikirim.'
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal memverifikasi jurnal.', 'error');
      }
    },
    [apiFetch, showToast]
  );

  const reviewLeave = useCallback(
    async (leaveId: string, decision: 'disetujui' | 'ditolak', note?: string) => {
      try {
        const res = await apiFetch<{ ok: boolean; leave: LeaveRequest }>(
          `/api/leaves/${encodeURIComponent(leaveId)}/review`,
          {
            method: 'POST',
            body: JSON.stringify({ decision, note }),
          }
        );
        if (res.leave) {
          setLeaves((prev) => upsertRecord(prev, res.leave));
          applyApprovedLeaveAttendance(res.leave);
        }
        showToast(
          decision === 'disetujui'
            ? 'Pengajuan izin disetujui.'
            : 'Pengajuan izin ditolak dengan catatan.'
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal memverifikasi izin.', 'error');
      }
    },
    [apiFetch, applyApprovedLeaveAttendance, showToast]
  );

  const saveUser: AppContextValue['saveUser'] = useCallback(
    async (input) => {
      try {
        const res = await apiFetch<{ user: User }>('/api/admin/users', {
          method: 'POST',
          body: JSON.stringify(input),
        });
        if (res.user) {
          setUsers((prev) => upsertRecord(prev, res.user));
          setCurrentUser((prev) => (prev && prev.id === res.user.id ? res.user : prev));
        }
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
    [apiFetch, showToast]
  );

  const importUsersBatch: AppContextValue['importUsersBatch'] = useCallback(
    async (rows) => {
      try {
        const res = await apiFetch<{ users: User[] }>('/api/admin/users/import', {
          method: 'POST',
          body: JSON.stringify({ rows }),
        });
        setUsers((prev) =>
          res.users.reduce((acc, user) => upsertRecord(acc, user), prev)
        );
        showToast(`${res.users.length} pengguna berhasil diimpor.`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal mengimpor pengguna.', 'error');
      }
    },
    [apiFetch, showToast]
  );

  const toggleUserActive = useCallback(
    async (userId: string) => {
      try {
        const target = users.find((u) => u.id === userId);
        const res = await apiFetch<{ ok: boolean; user: User | null }>(
          `/api/admin/users/${encodeURIComponent(userId)}/toggle`,
          { method: 'POST' }
        );
        if (res.user) {
          setUsers((prev) => upsertRecord(prev, res.user!));
          setCurrentUser((prev) => (prev && prev.id === res.user!.id ? res.user! : prev));
        }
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
    [apiFetch, showToast, users]
  );

  const deleteUser = useCallback(
    async (userId: string) => {
      try {
        const target = users.find((u) => u.id === userId);
        const res = await apiFetch<{ ok: boolean; id?: string }>(
          `/api/admin/users/${encodeURIComponent(userId)}`,
          { method: 'DELETE' }
        );
        const removedId = res.id ?? userId;
        setUsers((prev) =>
          prev
            .filter((u) => u.id !== removedId)
            .map((u) =>
              u.pembimbingId === removedId ? { ...u, pembimbingId: undefined } : u
            )
        );
        setPlacements((prev) =>
          prev.filter((p) => p.studentId !== removedId && p.pembimbingId !== removedId)
        );
        setAttendance((prev) => prev.filter((a) => a.studentId !== removedId));
        setJournals((prev) =>
          prev.filter((j) => j.studentId !== removedId && j.pembimbingId !== removedId)
        );
        setLeaves((prev) =>
          prev.filter((l) => l.studentId !== removedId && l.pembimbingId !== removedId)
        );
        setEvaluations((prev) =>
          prev.filter((ev) => ev.studentId !== removedId && ev.pembimbingId !== removedId)
        );
        setNotifications((prev) => prev.filter((n) => n.userId !== removedId));
        setPasswordResetRequests((prev) =>
          prev.filter((r) => r.userId !== removedId)
        );
        if (currentUserRef.current?.id === removedId) {
          clearSessionState();
        }
        if (target) showToast(`Pengguna ${target.name} dihapus.`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal menghapus pengguna.', 'error');
      }
    },
    [apiFetch, clearSessionState, showToast, users]
  );

  const resolvePasswordReset: AppContextValue['resolvePasswordReset'] = useCallback(
    async (requestId, action) => {
      try {
        const res = await apiFetch<{
          ok: boolean;
          request?: PasswordResetRequestItem;
          oneTimeCode?: string;
        }>(
          `/api/admin/password-resets/${encodeURIComponent(requestId)}/resolve`,
          {
            method: 'POST',
            body: JSON.stringify({ action }),
          }
        );
        if (res.request) {
          setPasswordResetRequests((prev) => upsertRecord(prev, res.request!));
        }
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
    [apiFetch, showToast]
  );

  const saveLocation: AppContextValue['saveLocation'] = useCallback(
    async (input) => {
      try {
        const res = await apiFetch<{ location: PklLocation }>('/api/admin/locations', {
          method: 'POST',
          body: JSON.stringify(input),
        });
        if (res.location) {
          setLocations((prev) => upsertRecord(prev, res.location));
        }
        showToast(
          input.id
            ? 'Unit kerja kampus berhasil diperbarui.'
            : 'Unit kerja baru berhasil ditambahkan.'
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal menyimpan unit kerja.', 'error');
      }
    },
    [apiFetch, showToast]
  );

  const toggleLocationActive = useCallback(
    async (locId: string) => {
      try {
        const target = locations.find((l) => l.id === locId);
        const res = await apiFetch<{ ok: boolean; location: PklLocation | null }>(
          `/api/admin/locations/${encodeURIComponent(locId)}/toggle`,
          { method: 'POST' }
        );
        if (res.location) {
          setLocations((prev) => upsertRecord(prev, res.location!));
        }
        if (target) showToast(`Unit kerja ${target.name} diperbarui.`, 'info');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal mengubah status unit kerja.', 'error');
      }
    },
    [apiFetch, locations, showToast]
  );

  const deleteLocation = useCallback(
    async (locId: string) => {
      try {
        const target = locations.find((l) => l.id === locId);
        const res = await apiFetch<{ ok: boolean; id?: string }>(
          `/api/admin/locations/${encodeURIComponent(locId)}`,
          { method: 'DELETE' }
        );
        const removedId = res.id ?? locId;
        setLocations((prev) => prev.filter((l) => l.id !== removedId));
        setUsers((prev) =>
          prev.map((u) =>
            u.locationId === removedId ? { ...u, locationId: undefined } : u
          )
        );
        setCurrentUser((prev) =>
          prev && prev.locationId === removedId ? { ...prev, locationId: undefined } : prev
        );
        if (target) showToast(`Unit kerja ${target.name} dihapus.`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal menghapus unit kerja.', 'error');
      }
    },
    [apiFetch, locations, showToast]
  );

  const savePlacement: AppContextValue['savePlacement'] = useCallback(
    async (input) => {
      try {
        const res = await apiFetch<{ placement: Placement }>('/api/admin/placements', {
          method: 'POST',
          body: JSON.stringify(input),
        });
        if (res.placement) {
          const placement = res.placement;
          setPlacements((prev) => upsertRecord(prev, placement));
          const applyToUser = (u: User): User =>
            u.id === placement.studentId
              ? {
                  ...u,
                  locationId: placement.locationId,
                  pembimbingId: placement.pembimbingId,
                  cohortId: placement.cohortId,
                }
              : u;
          setUsers((prev) => prev.map(applyToUser));
          setCurrentUser((prev) => (prev ? applyToUser(prev) : prev));
        }
        showToast('Data penempatan unit kerja berhasil disimpan.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal menyimpan penempatan.', 'error');
      }
    },
    [apiFetch, showToast]
  );

  const togglePlacementActive = useCallback(
    async (plcId: string) => {
      try {
        const res = await apiFetch<{ ok: boolean; placement: Placement | null }>(
          `/api/admin/placements/${encodeURIComponent(plcId)}/toggle`,
          { method: 'POST' }
        );
        if (res.placement) {
          setPlacements((prev) => upsertRecord(prev, res.placement!));
        }
        showToast('Status penempatan diperbarui.', 'info');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal memperbarui penempatan.', 'error');
      }
    },
    [apiFetch, showToast]
  );

  const deletePlacement = useCallback(
    async (plcId: string) => {
      try {
        const res = await apiFetch<{ ok: boolean; id?: string }>(
          `/api/admin/placements/${encodeURIComponent(plcId)}`,
          { method: 'DELETE' }
        );
        const removedId = res.id ?? plcId;
        setPlacements((prev) => prev.filter((p) => p.id !== removedId));
        showToast('Penempatan dihapus.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal menghapus penempatan.', 'error');
      }
    },
    [apiFetch, showToast]
  );

  const saveCohort: AppContextValue['saveCohort'] = useCallback(
    async (input) => {
      try {
        const res = await apiFetch<{ cohort: Cohort }>('/api/admin/cohorts', {
          method: 'POST',
          body: JSON.stringify(input),
        });
        if (res.cohort) {
          setCohorts((prev) => upsertRecord(prev, res.cohort));
        }
        showToast(
          input.id ? 'Angkatan berhasil diperbarui.' : 'Angkatan baru berhasil ditambahkan.'
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal menyimpan angkatan.', 'error');
      }
    },
    [apiFetch, showToast]
  );

  const toggleCohortStatus = useCallback(
    async (cohId: string) => {
      try {
        const res = await apiFetch<{ ok: boolean; cohort: Cohort | null }>(
          `/api/admin/cohorts/${encodeURIComponent(cohId)}/toggle`,
          { method: 'POST' }
        );
        if (res.cohort) {
          setCohorts((prev) => upsertRecord(prev, res.cohort!));
        }
        showToast('Status angkatan diperbarui.', 'info');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal mengubah status angkatan.', 'error');
      }
    },
    [apiFetch, showToast]
  );

  const deleteCohort = useCallback(
    async (cohId: string) => {
      try {
        const target = cohorts.find((c) => c.id === cohId);
        const res = await apiFetch<{ ok: boolean; id?: string }>(
          `/api/admin/cohorts/${encodeURIComponent(cohId)}`,
          { method: 'DELETE' }
        );
        const removedId = res.id ?? cohId;
        setCohorts((prev) => prev.filter((c) => c.id !== removedId));
        setUsers((prev) =>
          prev.map((u) => (u.cohortId === removedId ? { ...u, cohortId: undefined } : u))
        );
        setCurrentUser((prev) =>
          prev && prev.cohortId === removedId ? { ...prev, cohortId: undefined } : prev
        );
        setEvaluations((prev) =>
          prev.map((ev) =>
            ev.cohortId === removedId ? { ...ev, cohortId: undefined } : ev
          )
        );
        if (target) showToast(`Angkatan ${target.name} dihapus.`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal menghapus angkatan.', 'error');
      }
    },
    [apiFetch, cohorts, showToast]
  );

  const saveSchoolSchedule: AppContextValue['saveSchoolSchedule'] = useCallback(
    async (input) => {
      try {
        const res = await apiFetch<{ schedule: SchoolSchedule }>('/api/admin/school-schedules', {
          method: 'POST',
          body: JSON.stringify(input),
        });
        if (res.schedule) {
          setSchoolSchedules((prev) => upsertRecord(prev, res.schedule));
        }
        showToast(
          input.id
            ? `Jadwal PKL ${input.schoolName} berhasil diperbarui.`
            : `Jadwal PKL ${input.schoolName} berhasil ditambahkan.`
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal menyimpan jadwal PKL.', 'error');
      }
    },
    [apiFetch, showToast]
  );

  const deleteSchoolSchedule = useCallback(
    async (scheduleId: string) => {
      try {
        const target = schoolSchedules.find((s) => s.id === scheduleId);
        const res = await apiFetch<{ ok: boolean; id?: string }>(
          `/api/admin/school-schedules/${encodeURIComponent(scheduleId)}`,
          { method: 'DELETE' }
        );
        const removedId = res.id ?? scheduleId;
        setSchoolSchedules((prev) => prev.filter((s) => s.id !== removedId));
        if (target) showToast(`Jadwal PKL ${target.schoolName} dihapus.`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal menghapus jadwal PKL.', 'error');
      }
    },
    [apiFetch, schoolSchedules, showToast]
  );

  const updateDailyUniforms: AppContextValue['updateDailyUniforms'] = useCallback(
    async (items) => {
      try {
        const res = await apiFetch<{ dailyUniforms: DailyUniform[] }>(
          '/api/admin/daily-uniforms',
          {
            method: 'PUT',
            body: JSON.stringify({ items }),
          }
        );
        if (Array.isArray(res.dailyUniforms)) {
          setDailyUniforms(res.dailyUniforms);
        }
        showToast('Ketentuan seragam harian berhasil disimpan.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal menyimpan seragam harian.', 'error');
      }
    },
    [apiFetch, showToast]
  );

  const saveHoliday: AppContextValue['saveHoliday'] = useCallback(
    async (input) => {
      try {
        const res = await apiFetch<{
          holiday?: Holiday;
          holidays?: Holiday[];
          added?: number;
          updated?: number;
          total?: number;
        }>('/api/admin/holidays', {
          method: 'POST',
          body: JSON.stringify(input),
        });
        if (res.holidays && res.holidays.length > 0) {
          const incoming = res.holidays;
          setHolidays((prev) => {
            let next = prev;
            for (const holiday of incoming) next = upsertRecord(next, holiday);
            return next;
          });
          showToast(
            `Berhasil: ${res.added ?? 0} tanggal ditambahkan, ${res.updated ?? 0} diperbarui (total ${res.total ?? incoming.length} hari libur).`
          );
        } else if (res.holiday) {
          setHolidays((prev) => upsertRecord(prev, res.holiday!));
          showToast(
            input.id ? 'Hari libur berhasil diperbarui.' : 'Hari libur berhasil ditambahkan.'
          );
        } else {
          showToast('Hari libur berhasil disimpan.');
        }
        return true;
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal menyimpan hari libur.', 'error');
        return false;
      }
    },
    [apiFetch, showToast]
  );

  const deleteHoliday = useCallback(
    async (holId: string | string[]) => {
      try {
        if (Array.isArray(holId)) {
          const res = await apiFetch<{ ok: boolean; ids?: string[]; deletedCount?: number }>(
            '/api/admin/holidays/delete-range',
            { method: 'POST', body: JSON.stringify({ ids: holId }) }
          );
          const removed = new Set(res.ids ?? holId);
          setHolidays((prev) => prev.filter((h) => !removed.has(h.id)));
          showToast(
            `${res.deletedCount ?? removed.size} hari libur berhasil dihapus.`
          );
          return;
        }
        const res = await apiFetch<{ ok: boolean; id?: string }>(
          `/api/admin/holidays/${encodeURIComponent(holId)}`,
          { method: 'DELETE' }
        );
        const removedId = res.id ?? holId;
        setHolidays((prev) => prev.filter((h) => h.id !== removedId));
        showToast('Hari libur dihapus.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal menghapus hari libur.', 'error');
      }
    },
    [apiFetch, showToast]
  );

  const updateSettings = useCallback(
    async (next: AppSettings) => {
      try {
        const res = await apiFetch<{ settings: AppSettings }>('/api/admin/settings', {
          method: 'PUT',
          body: JSON.stringify(next),
        });
        if (res.settings) {
          setSettings(res.settings);
          setLocations((prev) =>
            prev.map((loc) => ({
              ...loc,
              radiusMeters: res.settings.geofenceRadiusMeters,
              lat: res.settings.geofenceCenterLat ?? loc.lat,
              lng: res.settings.geofenceCenterLng ?? loc.lng,
            }))
          );
        }
        showToast('Pengaturan sistem berhasil disimpan.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.', 'error');
      }
    },
    [apiFetch, showToast]
  );

  const saveRole: AppContextValue['saveRole'] = useCallback(
    async (input) => {
      try {
        const res = await apiFetch<{ role: CustomRole }>('/api/admin/roles', {
          method: 'POST',
          body: JSON.stringify(input),
        });
        if (res.role) {
          setRoles((prev) => upsertRecord(prev, res.role));
        }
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
    [apiFetch, showToast]
  );

  const toggleRoleActive = useCallback(
    async (roleId: string) => {
      try {
        const target = roles.find((r) => r.id === roleId);
        const res = await apiFetch<{ ok?: boolean; role: CustomRole }>(
          `/api/admin/roles/${encodeURIComponent(roleId)}/toggle`,
          { method: 'POST' }
        );
        if (res.role) {
          setRoles((prev) => upsertRecord(prev, res.role));
        }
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
    [apiFetch, roles, showToast]
  );

  const deleteRole = useCallback(
    async (roleId: string) => {
      try {
        const target = roles.find((r) => r.id === roleId);
        const res = await apiFetch<{ ok: boolean; id?: string }>(
          `/api/admin/roles/${encodeURIComponent(roleId)}`,
          { method: 'DELETE' }
        );
        const removedId = res.id ?? roleId;
        const fallbackRoleId = target
          ? getDefaultRoleIdForBase(target.baseRole)
          : undefined;
        setRoles((prev) => prev.filter((r) => r.id !== removedId));
        if (fallbackRoleId) {
          setUsers((prev) =>
            prev.map((u) =>
              u.customRoleId === removedId ? { ...u, customRoleId: fallbackRoleId } : u
            )
          );
          setCurrentUser((prev) =>
            prev && prev.customRoleId === removedId
              ? { ...prev, customRoleId: fallbackRoleId }
              : prev
          );
        }
        if (target) showToast(`Peran "${target.name}" dihapus.`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal menghapus peran.', 'error');
      }
    },
    [apiFetch, roles, showToast]
  );

  const updateUserAccess: AppContextValue['updateUserAccess'] = useCallback(
    async (userId, input) => {
      try {
        const res = await apiFetch<{ user: User }>(
          `/api/admin/users/${encodeURIComponent(userId)}/access`,
          {
            method: 'PUT',
            body: JSON.stringify(input),
          }
        );
        if (res.user) {
          setUsers((prev) => upsertRecord(prev, res.user));
          setCurrentUser((prev) => (prev && prev.id === res.user.id ? res.user : prev));
        }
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
    [apiFetch, showToast]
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

  const fetchUnitQrPayload: AppContextValue['fetchUnitQrPayload'] = useCallback(
    async (tokenId) => {
      return apiFetch<UnitQrPayloadData>(
        `/api/qr-units/${encodeURIComponent(tokenId)}/payload`
      );
    },
    [apiFetch]
  );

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
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    let refreshInFlight = false;
    let refreshQueued = false;
    let reconnectAttempt = 0;
    const pendingDomains = new Set<BootstrapDomain>();

    function scheduleSliceRefresh(domains: BootstrapDomain[]) {
      domains.forEach((domain) => pendingDomains.add(domain));
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        refreshTimer = null;
        void flushSliceRefresh();
      }, 350);
    }

    async function flushSliceRefresh() {
      if (isCancelled || pendingDomains.size === 0) return;
      if (refreshInFlight) {
        refreshQueued = true;
        return;
      }
      const domains = new Set(pendingDomains);
      pendingDomains.clear();
      refreshInFlight = true;
      try {
        const data = await apiFetch<BootstrapPayload>('/api/bootstrap');
        if (!isCancelled && tokenRef.current) {
          applyBootstrapSlices(data, domains);
        }
      } catch {
        // Transient refresh failures are retried by later events or manual refresh.
      } finally {
        refreshInFlight = false;
        if (!isCancelled && refreshQueued) {
          refreshQueued = false;
          scheduleSliceRefresh([]);
        }
      }
    }

    function scheduleReconnect(hadConnected: boolean) {
      if (isCancelled || !tokenRef.current) return;
      const delay = hadConnected
        ? 2000
        : Math.min(30000, 2000 * 2 ** Math.min(reconnectAttempt, 4));
      if (!hadConnected) reconnectAttempt += 1;
      reconnectTimer = setTimeout(() => void connectSSE(), delay);
    }

    async function connectSSE() {
      if (isCancelled || !tokenRef.current) return;
      let ticket = '';
      let hadConnected = false;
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
          scheduleReconnect(false);
        }
        return;
      }
      if (isCancelled || !ticket) return;

      const url = `/api/realtime/events?ticket=${encodeURIComponent(ticket)}`;
      es = new EventSource(url);

      es.onopen = () => {
        reconnectAttempt = 0;
        hadConnected = true;
      };

      es.addEventListener('journal_updated', (e) => {
        try {
          const data = JSON.parse((e as MessageEvent).data) as Extract<RealtimeAppEvent, { type: 'journal_updated' }>;
          if (data.journal) {
            setJournals((prev) =>
              prev.map((j) => (j.id === data.journal.id ? { ...j, ...data.journal } : j))
            );
          }
          if (currentUser?.id === data.studentId) {
            showToast(
              data.decision === 'disetujui'
                ? `Jurnal Anda ("${data.journal.activity}") telah disetujui pembimbing!`
                : `Jurnal Anda ("${data.journal.activity}") memerlukan revisi: ${data.journal.supervisorNote ?? ''}`,
              data.decision === 'disetujui' ? 'success' : 'info'
            );
          }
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
          if (currentUser?.id === data.pembimbingId) {
            showToast(
              `Mahasiswa bimbingan mengirim jurnal baru: "${data.journal.activity}".`,
              'info'
            );
          }
        } catch (err) {
          console.error('Error handling journal_created SSE:', err);
        }
      });

      es.addEventListener('leave_updated', (e) => {
        try {
          const data = JSON.parse((e as MessageEvent).data) as Extract<RealtimeAppEvent, { type: 'leave_updated' }>;
          if (data.leave) {
            setLeaves((prev) => [
              data.leave,
              ...prev.filter((l) => l.id !== data.leave.id),
            ]);
            if (data.leave.status === 'disetujui') {
              scheduleSliceRefresh(['attendance']);
            }
          }
          if (currentUser?.id === data.studentId) {
            showToast(
              data.decision === 'disetujui'
                ? `Pengajuan ${data.leave.type} Anda disetujui pembimbing!`
                : `Pengajuan ${data.leave.type} Anda ditolak: ${data.leave.supervisorNote ?? ''}`,
              data.decision === 'disetujui' ? 'success' : 'info'
            );
          }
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
          if (currentUser?.id === data.pembimbingId) {
            showToast(
              `Pengajuan izin baru diajukan oleh mahasiswa bimbingan.`,
              'info'
            );
          }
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
          if (currentUser?.id === data.studentId) {
            showToast('Nilai akhir PKL Anda telah dipublikasikan oleh pembimbing.', 'success');
          }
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

      es.addEventListener('data_invalidated', (e) => {
        try {
          const data = JSON.parse((e as MessageEvent).data) as Extract<RealtimeAppEvent, { type: 'data_invalidated' }>;
          const domain = data.domain;
          if (domain === 'journals' || domain === 'leaves' || domain === 'attendance' || domain === 'users' || domain === 'all') {
            scheduleSliceRefresh([domain]);
          }
        } catch {
          scheduleSliceRefresh(['all']);
        }
      });

      es.onerror = () => {
        if (es) {
          es.close();
          es = null;
        }
        if (!isCancelled) {
          scheduleReconnect(hadConnected);
        }
      };
    }

    void connectSSE();

    return () => {
      isCancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (refreshTimer) clearTimeout(refreshTimer);
      if (es) {
        es.close();
        es = null;
      }
    };
  }, [applyBootstrapSlices, apiFetch, currentUser, showToast, triggerRealtimeResetAlert]);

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
        isSyncing,
        isBootstrapping,
        bootstrapError,
        retryBootstrap,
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
        refreshData: refreshBootstrap,
        getAuthToken,
        login,
        logout,
        changePassword,
        uploadAttachment,
        fetchKioskQr,
        fetchUnitQrData,
        fetchUnitQrPayload,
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
