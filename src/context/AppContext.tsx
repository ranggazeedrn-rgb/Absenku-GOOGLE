import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { createInitialSnapshot } from '../data/mockData';
import type {
  AppNotification,
  AppSettings,
  AttendanceRecord,
  AuditLogEntry,
  Cohort,
  Holiday,
  JournalEntry,
  LeaveRequest,
  Placement,
  PklLocation,
  ToastItem,
  User,
} from '../types/absenku';
import {
  evaluateCheckInStatus,
  getWibTimeParts,
  validateScannedUnitBarcode,
} from '../utils/attendanceLogic';

interface AppContextValue {
  todayIso: string;
  currentUser: User | null;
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
  login: (identifier: string, password: string) => { ok: boolean; error?: string };
  logout: () => void;
  changePassword: (oldPassword: string, newPassword: string) => { ok: boolean; error?: string };

  // Mahasiswa actions
  checkIn: (params: {
    scannedBarcode?: string;
    isManual?: boolean;
    manualReason?: string;
  }) => { ok: boolean; message: string };
  checkOut: (params: {
    scannedBarcode?: string;
    isManual?: boolean;
    manualReason?: string;
  }) => { ok: boolean; message: string };
  submitJournal: (input: {
    id?: string;
    date: string;
    activity: string;
    description: string;
    durationMinutes: number;
    photoDataUrl?: string;
    photoName?: string;
  }) => void;
  submitLeave: (input: {
    type: 'izin' | 'sakit';
    startDate: string;
    endDate: string;
    reason: string;
    attachmentName?: string;
    attachmentSizeBytes?: number;
    attachmentPreviewUrl?: string;
  }) => void;
  cancelLeave: (leaveId: string) => void;
  markNotificationRead: (notifId: string) => void;
  markAllNotificationsRead: () => void;

  // Pembimbing actions
  reviewJournal: (
    journalId: string,
    decision: 'disetujui' | 'revisi',
    note?: string
  ) => void;
  reviewLeave: (
    leaveId: string,
    decision: 'disetujui' | 'ditolak',
    note?: string
  ) => void;

  // Admin actions
  saveUser: (user: Omit<User, 'id' | 'avatarInitials'> & { id?: string }) => void;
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
  ) => void;
  toggleUserActive: (userId: string) => void;
  deleteUser: (userId: string) => void;

  saveLocation: (loc: Omit<PklLocation, 'id'> & { id?: string }) => void;
  toggleLocationActive: (locId: string) => void;
  deleteLocation: (locId: string) => void;

  savePlacement: (plc: Omit<Placement, 'id'> & { id?: string }) => void;
  togglePlacementActive: (plcId: string) => void;
  deletePlacement: (plcId: string) => void;

  saveCohort: (coh: Omit<Cohort, 'id'> & { id?: string }) => void;
  toggleCohortStatus: (cohId: string) => void;
  deleteCohort: (cohId: string) => void;

  saveHoliday: (hol: Omit<Holiday, 'id'> & { id?: string }) => void;
  deleteHoliday: (holId: string) => void;

  updateSettings: (next: AppSettings) => void;
  recordAuditLog: (action: string, target: string, detail: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function makeInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const initial = useMemo(() => createInitialSnapshot(), []);
  const [todayIso] = useState(initial.todayIso);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);

  const [users, setUsers] = useState<User[]>(initial.users);
  const [locations, setLocations] = useState<PklLocation[]>(initial.locations);
  const [cohorts, setCohorts] = useState<Cohort[]>(initial.cohorts);
  const [placements, setPlacements] = useState<Placement[]>(initial.placements);
  const [holidays, setHolidays] = useState<Holiday[]>(initial.holidays);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>(initial.attendance);
  const [journals, setJournals] = useState<JournalEntry[]>(initial.journals);
  const [leaves, setLeaves] = useState<LeaveRequest[]>(initial.leaves);
  const [notifications, setNotifications] = useState<AppNotification[]>(initial.notifications);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(initial.auditLogs);
  const [settings, setSettings] = useState<AppSettings>(initial.settings);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [isSimulatingLoad, setIsSimulatingLoad] = useState(false);
  const [simulatedError, setSimulatedError] = useState<string | null>(null);

  const currentUser = useMemo(
    () => users.find((u) => u.id === currentUserId) ?? null,
    [users, currentUserId]
  );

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

  const triggerSkeletonDemo = useCallback(() => {
    setIsSimulatingLoad(true);
    setTimeout(() => setIsSimulatingLoad(false), 450);
  }, []);

  const clearSimulatedError = useCallback(() => {
    setSimulatedError(null);
  }, []);

  const recordAuditLog = useCallback(
    (action: string, target: string, detail: string) => {
      const wib = getWibTimeParts();
      const actorName = currentUser?.name ?? 'Sistem';
      const actorRole = currentUser?.role ?? 'admin';
      setAuditLogs((prev) => [
        {
          id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          actorName,
          actorRole,
          action,
          target,
          detail,
          timestamp: `${wib.dateIso} ${wib.hmFormatted}`,
        },
        ...prev,
      ]);
    },
    [currentUser]
  );

  const login = useCallback(
    (identifier: string, password: string) => {
      const cleanId = identifier.trim().toLowerCase();
      const found = users.find(
        (u) =>
          (u.email.toLowerCase() === cleanId || (u.nis && u.nis === identifier.trim())) &&
          u.password === password
      );
      if (!found) {
        return { ok: false, error: 'Email/NIM atau kata sandi tidak sesuai.' };
      }
      if (!found.active) {
        return { ok: false, error: 'Akun Anda sedang dinonaktifkan. Hubungi administrator kampus.' };
      }
      setCurrentUserId(found.id);
      return { ok: true };
    },
    [users]
  );

  const logout = useCallback(() => {
    setCurrentUserId(null);
  }, []);

  const changePassword = useCallback(
    (oldPassword: string, newPassword: string) => {
      if (!currentUser) return { ok: false, error: 'Sesi tidak ditemukan.' };
      if (currentUser.password !== oldPassword) {
        return { ok: false, error: 'Kata sandi saat ini tidak cocok.' };
      }
      setUsers((prev) =>
        prev.map((u) => (u.id === currentUser.id ? { ...u, password: newPassword } : u))
      );
      showToast('Kata sandi berhasil diperbarui.');
      return { ok: true };
    },
    [currentUser, showToast]
  );

  const checkIn: AppContextValue['checkIn'] = useCallback(
    ({ scannedBarcode, isManual, manualReason }) => {
      if (!currentUser) return { ok: false, message: 'Pengguna tidak ditemukan.' };
      const wib = getWibTimeParts();
      const existing = attendance.find(
        (a) => a.studentId === currentUser.id && a.date === wib.dateIso
      );
      if (existing && existing.checkInTime) {
        return { ok: false, message: 'Anda sudah melakukan absen masuk hari ini.' };
      }
      if (existing && (existing.status === 'izin' || existing.status === 'sakit')) {
        return {
          ok: false,
          message: 'Anda tercatat Izin/Sakit hari ini sehingga tidak perlu absen masuk.',
        };
      }

      const unit = locations.find((l) => l.id === currentUser.locationId);
      let validatedCode: string | undefined;

      if (isManual) {
        if (!manualReason || manualReason.trim().length < 10) {
          return { ok: false, message: 'Alasan absen manual minimal 10 karakter.' };
        }
      } else {
        const validation = validateScannedUnitBarcode(scannedBarcode ?? '', unit, locations);
        if (!validation.valid) {
          const errMsg = validation.reason ?? 'Barcode unit kerja tidak sesuai.';
          showToast(errMsg, 'error');
          return { ok: false, message: errMsg };
        }
        validatedCode = validation.scannedCode;
      }

      const workStart = unit?.workStart ?? settings.defaultWorkStart;
      const tolerance = unit?.toleranceMinutes ?? settings.defaultToleranceMinutes;
      const status = evaluateCheckInStatus(wib.hmFormatted, workStart, tolerance);

      const newRecord: AttendanceRecord = {
        id: existing?.id ?? `att-${Date.now()}`,
        studentId: currentUser.id,
        locationId: currentUser.locationId ?? 'unit-1',
        date: wib.dateIso,
        status,
        checkInTime: wib.hmFormatted,
        scannedBarcode: validatedCode,
        isManual,
        manualReason: isManual ? manualReason?.trim() : undefined,
      };

      setAttendance((prev) => {
        const filtered = prev.filter((a) => a.id !== newRecord.id);
        return [newRecord, ...filtered];
      });

      const statusText = status === 'hadir' ? 'Hadir tepat waktu' : 'Terlambat';
      const msg = isManual
        ? `Absen masuk manual berhasil dicatat (${wib.hmFormatted} WIB · ${statusText}).`
        : `Scan barcode berhasil · Absen masuk ${wib.hmFormatted} WIB (${statusText}).`;

      showToast(msg, 'success');
      return { ok: true, message: msg };
    },
    [attendance, currentUser, locations, settings, showToast]
  );

  const checkOut: AppContextValue['checkOut'] = useCallback(
    ({ scannedBarcode, isManual, manualReason }) => {
      if (!currentUser) return { ok: false, message: 'Pengguna tidak ditemukan.' };
      const wib = getWibTimeParts();
      const existing = attendance.find(
        (a) => a.studentId === currentUser.id && a.date === wib.dateIso
      );
      if (!existing || !existing.checkInTime) {
        return { ok: false, message: 'Anda belum melakukan absen masuk hari ini.' };
      }
      if (existing.checkOutTime) {
        return { ok: false, message: 'Anda sudah melakukan absen pulang hari ini.' };
      }

      const unit = locations.find((l) => l.id === currentUser.locationId);
      let validatedCode: string | undefined;

      if (isManual) {
        if (!manualReason || manualReason.trim().length < 10) {
          return { ok: false, message: 'Alasan absen manual minimal 10 karakter.' };
        }
      } else {
        const validation = validateScannedUnitBarcode(scannedBarcode ?? '', unit, locations);
        if (!validation.valid) {
          const errMsg = validation.reason ?? 'Barcode unit kerja tidak sesuai.';
          showToast(errMsg, 'error');
          return { ok: false, message: errMsg };
        }
        validatedCode = validation.scannedCode;
      }

      setAttendance((prev) =>
        prev.map((a) =>
          a.id === existing.id
            ? {
                ...a,
                checkOutTime: wib.hmFormatted,
                checkOutBarcode: isManual ? a.checkOutBarcode : validatedCode,
                isManual: a.isManual || isManual,
                manualReason: manualReason
                  ? `${a.manualReason ? a.manualReason + ' | ' : ''}Pulang: ${manualReason.trim()}`
                  : a.manualReason,
              }
            : a
        )
      );

      const msg = isManual
        ? `Absen pulang manual dicatat pukul ${wib.hmFormatted} WIB.`
        : `Scan barcode berhasil · Absen pulang pukul ${wib.hmFormatted} WIB.`;
      showToast(msg, 'success');
      return { ok: true, message: msg };
    },
    [attendance, currentUser, locations, showToast]
  );

  const submitJournal: AppContextValue['submitJournal'] = useCallback(
    (input) => {
      if (!currentUser) return;
      const wib = getWibTimeParts();
      if (input.id) {
        setJournals((prev) =>
          prev.map((j) =>
            j.id === input.id
              ? {
                  ...j,
                  date: input.date,
                  activity: input.activity.trim(),
                  description: input.description.trim(),
                  durationMinutes: input.durationMinutes,
                  photoDataUrl: input.photoDataUrl,
                  photoName: input.photoName,
                  status: 'menunggu',
                }
              : j
          )
        );
        showToast('Jurnal berhasil diperbarui dan dikirim ulang untuk verifikasi.');
        return;
      }

      const newJournal: JournalEntry = {
        id: `jrn-${Date.now()}`,
        studentId: currentUser.id,
        pembimbingId: currentUser.pembimbingId ?? 'pem-1',
        date: input.date,
        activity: input.activity.trim(),
        description: input.description.trim(),
        durationMinutes: input.durationMinutes,
        photoDataUrl: input.photoDataUrl,
        photoName: input.photoName,
        status: 'menunggu',
        createdAt: `${wib.dateIso} ${wib.hmFormatted}`,
      };
      setJournals((prev) => [newJournal, ...prev]);

      setNotifications((prev) => [
        {
          id: `notif-${Date.now()}`,
          userId: currentUser.pembimbingId ?? 'pem-1',
          title: 'Jurnal Baru Masuk',
          message: `${currentUser.name} mengirim jurnal "${newJournal.activity}".`,
          category: 'jurnal',
          createdAt: `${wib.dateIso} ${wib.hmFormatted}`,
          read: false,
        },
        ...prev,
      ]);

      showToast('Jurnal kegiatan berhasil ditambahkan.');
    },
    [currentUser, showToast]
  );

  const submitLeave: AppContextValue['submitLeave'] = useCallback(
    (input) => {
      if (!currentUser) return;
      const wib = getWibTimeParts();
      const newLeave: LeaveRequest = {
        id: `lve-${Date.now()}`,
        studentId: currentUser.id,
        pembimbingId: currentUser.pembimbingId ?? 'pem-1',
        type: input.type,
        startDate: input.startDate,
        endDate: input.endDate,
        reason: input.reason.trim(),
        attachmentName: input.attachmentName,
        attachmentSizeBytes: input.attachmentSizeBytes,
        attachmentPreviewUrl: input.attachmentPreviewUrl,
        status: 'menunggu',
        createdAt: `${wib.dateIso} ${wib.hmFormatted}`,
      };
      setLeaves((prev) => [newLeave, ...prev]);

      setNotifications((prev) => [
        {
          id: `notif-${Date.now()}`,
          userId: currentUser.pembimbingId ?? 'pem-1',
          title: `Pengajuan ${input.type === 'sakit' ? 'Sakit' : 'Izin'} Baru`,
          message: `${currentUser.name} mengajukan ${input.type} untuk tanggal ${input.startDate}.`,
          category: 'izin',
          createdAt: `${wib.dateIso} ${wib.hmFormatted}`,
          read: false,
        },
        ...prev,
      ]);

      showToast('Pengajuan izin berhasil dikirim ke pembimbing.');
    },
    [currentUser, showToast]
  );

  const cancelLeave = useCallback(
    (leaveId: string) => {
      setLeaves((prev) =>
        prev.map((l) => (l.id === leaveId ? { ...l, status: 'dibatalkan' } : l))
      );
      showToast('Pengajuan izin dibatalkan.', 'info');
    },
    [showToast]
  );

  const markNotificationRead = useCallback((notifId: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === notifId ? { ...n, read: true } : n))
    );
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    if (!currentUser) return;
    setNotifications((prev) =>
      prev.map((n) => (n.userId === currentUser.id ? { ...n, read: true } : n))
    );
    showToast('Semua notifikasi ditandai sudah dibaca.', 'info');
  }, [currentUser, showToast]);

  const reviewJournal = useCallback(
    (journalId: string, decision: 'disetujui' | 'revisi', note?: string) => {
      const wib = getWibTimeParts();
      const target = journals.find((j) => j.id === journalId);
      setJournals((prev) =>
        prev.map((j) =>
          j.id === journalId
            ? {
                ...j,
                status: decision,
                supervisorNote: note?.trim() || j.supervisorNote,
                reviewedAt: `${wib.dateIso} ${wib.hmFormatted}`,
              }
            : j
        )
      );
      if (target) {
        setNotifications((prev) => [
          {
            id: `notif-${Date.now()}`,
            userId: target.studentId,
            title: decision === 'disetujui' ? 'Jurnal Disetujui' : 'Jurnal Perlu Revisi',
            message:
              decision === 'disetujui'
                ? `Jurnal "${target.activity}" telah disetujui pembimbing.`
                : `Jurnal "${target.activity}" memerlukan revisi: ${note}`,
            category: 'jurnal',
            createdAt: `${wib.dateIso} ${wib.hmFormatted}`,
            read: false,
          },
          ...prev,
        ]);
        recordAuditLog(
          decision === 'disetujui' ? 'Setujui Jurnal' : 'Minta Revisi Jurnal',
          target.activity,
          note ? `Catatan: ${note}` : 'Disetujui oleh dosen pembimbing'
        );
      }
      showToast(
        decision === 'disetujui'
          ? 'Jurnal mahasiswa berhasil disetujui.'
          : 'Permintaan revisi jurnal telah dikirim.'
      );
    },
    [journals, recordAuditLog, showToast]
  );

  const reviewLeave = useCallback(
    (leaveId: string, decision: 'disetujui' | 'ditolak', note?: string) => {
      const wib = getWibTimeParts();
      const target = leaves.find((l) => l.id === leaveId);
      setLeaves((prev) =>
        prev.map((l) =>
          l.id === leaveId
            ? {
                ...l,
                status: decision,
                supervisorNote: note?.trim() || l.supervisorNote,
                reviewedAt: `${wib.dateIso} ${wib.hmFormatted}`,
              }
            : l
        )
      );

      if (target && decision === 'disetujui') {
        const stu = users.find((u) => u.id === target.studentId);
        setAttendance((prev) => {
          const existsToday = prev.find(
            (a) => a.studentId === target.studentId && a.date === target.startDate
          );
          if (existsToday) {
            return prev.map((a) =>
              a.id === existsToday.id ? { ...a, status: target.type } : a
            );
          }
          return [
            {
              id: `att-${Date.now()}`,
              studentId: target.studentId,
              locationId: stu?.locationId ?? 'unit-1',
              date: target.startDate,
              status: target.type,
            },
            ...prev,
          ];
        });
      }

      if (target) {
        setNotifications((prev) => [
          {
            id: `notif-${Date.now()}`,
            userId: target.studentId,
            title: decision === 'disetujui' ? 'Pengajuan Izin Disetujui' : 'Pengajuan Izin Ditolak',
            message:
              decision === 'disetujui'
                ? `Pengajuan ${target.type} tanggal ${target.startDate} telah disetujui.`
                : `Pengajuan ${target.type} tanggal ${target.startDate} ditolak: ${note}`,
            category: 'izin',
            createdAt: `${wib.dateIso} ${wib.hmFormatted}`,
            read: false,
          },
          ...prev,
        ]);
        recordAuditLog(
          decision === 'disetujui' ? 'Setujui Izin' : 'Tolak Izin',
          `Pengajuan ${target.type}`,
          note ? `Catatan: ${note}` : 'Disetujui pembimbing'
        );
      }

      showToast(
        decision === 'disetujui'
          ? 'Pengajuan izin disetujui.'
          : 'Pengajuan izin ditolak dengan catatan.'
      );
    },
    [leaves, recordAuditLog, showToast, users]
  );

  // Admin CRUD
  const saveUser: AppContextValue['saveUser'] = useCallback(
    (input) => {
      if (input.id) {
        setUsers((prev) =>
          prev.map((u) =>
            u.id === input.id
              ? {
                  ...u,
                  ...input,
                  avatarInitials: makeInitials(input.name),
                }
              : u
          )
        );
        recordAuditLog('Perbarui Pengguna', input.name, `Peran: ${input.role}`);
        showToast('Data pengguna berhasil diperbarui.');
        return;
      }
      const newUser: User = {
        ...input,
        id: `usr-${Date.now()}`,
        avatarInitials: makeInitials(input.name),
      };
      setUsers((prev) => [newUser, ...prev]);
      recordAuditLog('Tambah Pengguna', newUser.name, `Email: ${newUser.email}`);
      showToast('Pengguna baru berhasil ditambahkan.');
    },
    [recordAuditLog, showToast]
  );

  const importUsersBatch: AppContextValue['importUsersBatch'] = useCallback(
    (rows) => {
      const created: User[] = rows.map((r, i) => ({
        id: `usr-imp-${Date.now()}-${i}`,
        name: r.name,
        email: r.email,
        password: 'password',
        role: r.role,
        nis: r.role === 'siswa' ? r.nis : undefined,
        kelas: r.role === 'siswa' ? r.kelas || 'XII RPL 1' : undefined,
        jurusan: r.role === 'siswa' ? 'Rekayasa Perangkat Lunak' : undefined,
        schoolOrigin: r.role === 'siswa' ? r.schoolOrigin || 'SMK Mitra UMB' : undefined,
        studentInfo: r.role === 'siswa' ? r.studentInfo : undefined,
        phone: r.phone,
        active: true,
        cohortId: r.role === 'siswa' ? 'coh-1' : undefined,
        pembimbingId: r.role === 'siswa' ? 'pem-1' : undefined,
        locationId: r.role === 'siswa' ? 'unit-1' : undefined,
        avatarInitials: makeInitials(r.name),
      }));
      setUsers((prev) => [...created, ...prev]);
      recordAuditLog('Impor CSV Pengguna', `${created.length} pengguna`, 'Impor massal valid');
      showToast(`${created.length} pengguna berhasil diimpor.`);
    },
    [recordAuditLog, showToast]
  );

  const toggleUserActive = useCallback(
    (userId: string) => {
      const target = users.find((u) => u.id === userId);
      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, active: !u.active } : u))
      );
      if (target) {
        recordAuditLog(
          target.active ? 'Nonaktifkan Pengguna' : 'Aktifkan Pengguna',
          target.name,
          `Status diubah menjadi ${target.active ? 'Nonaktif' : 'Aktif'}`
        );
        showToast(
          `${target.name} ${target.active ? 'dinonaktifkan' : 'diaktifkan'}.`,
          'info'
        );
      }
    },
    [recordAuditLog, showToast, users]
  );

  const deleteUser = useCallback(
    (userId: string) => {
      const target = users.find((u) => u.id === userId);
      setUsers((prev) => prev.filter((u) => u.id !== userId));
      setPlacements((prev) => prev.filter((p) => p.studentId !== userId));
      if (target) {
        recordAuditLog('Hapus Pengguna', target.name, `Email: ${target.email}`);
        showToast(`Pengguna ${target.name} dihapus.`);
      }
    },
    [recordAuditLog, showToast, users]
  );

  const saveLocation: AppContextValue['saveLocation'] = useCallback(
    (input) => {
      if (input.id) {
        setLocations((prev) =>
          prev.map((l) => (l.id === input.id ? { ...l, ...input } : l))
        );
        recordAuditLog('Perbarui Unit Kerja', input.name, `Kode barcode ${input.barcodeCode}`);
        showToast('Unit kerja kampus berhasil diperbarui.');
        return;
      }
      const newLoc: PklLocation = { ...input, id: `unit-${Date.now()}` };
      setLocations((prev) => [newLoc, ...prev]);
      recordAuditLog('Tambah Unit Kerja', newLoc.name, `Barcode ${newLoc.barcodeCode}`);
      showToast('Unit kerja baru berhasil ditambahkan.');
    },
    [recordAuditLog, showToast]
  );

  const toggleLocationActive = useCallback(
    (locId: string) => {
      const target = locations.find((l) => l.id === locId);
      setLocations((prev) =>
        prev.map((l) => (l.id === locId ? { ...l, active: !l.active } : l))
      );
      if (target) {
        recordAuditLog(
          target.active ? 'Nonaktifkan Unit Kerja' : 'Aktifkan Unit Kerja',
          target.name,
          'Status operasional unit kerja diperbarui'
        );
        showToast(`Unit kerja ${target.name} diperbarui.`, 'info');
      }
    },
    [locations, recordAuditLog, showToast]
  );

  const deleteLocation = useCallback(
    (locId: string) => {
      const target = locations.find((l) => l.id === locId);
      setLocations((prev) => prev.filter((l) => l.id !== locId));
      if (target) {
        recordAuditLog('Hapus Unit Kerja', target.name, target.address);
        showToast(`Unit kerja ${target.name} dihapus.`);
      }
    },
    [locations, recordAuditLog, showToast]
  );

  const savePlacement: AppContextValue['savePlacement'] = useCallback(
    (input) => {
      if (input.id) {
        setPlacements((prev) =>
          prev.map((p) => (p.id === input.id ? { ...p, ...input } : p))
        );
      } else {
        setPlacements((prev) => [{ ...input, id: `plc-${Date.now()}` }, ...prev]);
      }
      setUsers((prev) =>
        prev.map((u) =>
          u.id === input.studentId
            ? {
                ...u,
                locationId: input.locationId,
                pembimbingId: input.pembimbingId,
                cohortId: input.cohortId,
              }
            : u
        )
      );
      const stuName = users.find((u) => u.id === input.studentId)?.name ?? input.studentId;
      recordAuditLog(
        input.id ? 'Perbarui Penempatan' : 'Tambah Penempatan',
        stuName,
        'Penempatan unit kerja kampus & pembimbing diperbarui'
      );
      showToast('Data penempatan unit kerja berhasil disimpan.');
    },
    [recordAuditLog, showToast, users]
  );

  const togglePlacementActive = useCallback(
    (plcId: string) => {
      setPlacements((prev) =>
        prev.map((p) => (p.id === plcId ? { ...p, active: !p.active } : p))
      );
      showToast('Status penempatan diperbarui.', 'info');
    },
    [showToast]
  );

  const deletePlacement = useCallback(
    (plcId: string) => {
      setPlacements((prev) => prev.filter((p) => p.id !== plcId));
      recordAuditLog('Hapus Penempatan', plcId, 'Penempatan unit kerja dihapus');
      showToast('Penempatan dihapus.');
    },
    [recordAuditLog, showToast]
  );

  const saveCohort: AppContextValue['saveCohort'] = useCallback(
    (input) => {
      if (input.id) {
        setCohorts((prev) =>
          prev.map((c) => (c.id === input.id ? { ...c, ...input } : c))
        );
        recordAuditLog('Perbarui Angkatan', input.name, input.academicYear);
        showToast('Angkatan berhasil diperbarui.');
        return;
      }
      setCohorts((prev) => [{ ...input, id: `coh-${Date.now()}` }, ...prev]);
      recordAuditLog('Tambah Angkatan', input.name, input.academicYear);
      showToast('Angkatan baru berhasil ditambahkan.');
    },
    [recordAuditLog, showToast]
  );

  const toggleCohortStatus = useCallback(
    (cohId: string) => {
      const target = cohorts.find((c) => c.id === cohId);
      setCohorts((prev) =>
        prev.map((c) =>
          c.id === cohId ? { ...c, status: c.status === 'aktif' ? 'arsip' : 'aktif' } : c
        )
      );
      if (target) {
        recordAuditLog(
          'Ubah Status Angkatan',
          target.name,
          `Menjadi ${target.status === 'aktif' ? 'Arsip' : 'Aktif'}`
        );
        showToast('Status angkatan diperbarui.', 'info');
      }
    },
    [cohorts, recordAuditLog, showToast]
  );

  const deleteCohort = useCallback(
    (cohId: string) => {
      const target = cohorts.find((c) => c.id === cohId);
      setCohorts((prev) => prev.filter((c) => c.id !== cohId));
      if (target) {
        recordAuditLog('Hapus Angkatan', target.name, target.academicYear);
        showToast(`Angkatan ${target.name} dihapus.`);
      }
    },
    [cohorts, recordAuditLog, showToast]
  );

  const saveHoliday: AppContextValue['saveHoliday'] = useCallback(
    (input) => {
      if (input.id) {
        setHolidays((prev) =>
          prev.map((h) => (h.id === input.id ? { ...h, ...input } : h))
        );
        recordAuditLog('Perbarui Hari Libur', input.name, input.date);
        showToast('Hari libur berhasil diperbarui.');
        return;
      }
      setHolidays((prev) => [{ ...input, id: `hol-${Date.now()}` }, ...prev]);
      recordAuditLog('Tambah Hari Libur', input.name, input.date);
      showToast('Hari libur berhasil ditambahkan.');
    },
    [recordAuditLog, showToast]
  );

  const deleteHoliday = useCallback(
    (holId: string) => {
      const target = holidays.find((h) => h.id === holId);
      setHolidays((prev) => prev.filter((h) => h.id !== holId));
      if (target) {
        recordAuditLog('Hapus Hari Libur', target.name, target.date);
        showToast('Hari libur dihapus.');
      }
    },
    [holidays, recordAuditLog, showToast]
  );

  const updateSettings = useCallback(
    (next: AppSettings) => {
      setSettings(next);
      recordAuditLog(
        'Perbarui Pengaturan',
        'Sistem AbsenKu UMB',
        `Absen manual: ${next.allowManualAttendance ? 'Aktif' : 'Nonaktif'}, Jam masuk ${next.defaultWorkStart}`
      );
      showToast('Pengaturan sistem berhasil disimpan.');
    },
    [recordAuditLog, showToast]
  );

  return (
    <AppContext.Provider
      value={{
        todayIso,
        currentUser,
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
