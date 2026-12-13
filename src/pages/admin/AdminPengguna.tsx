import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BellRing,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  GraduationCap,
  Info,
  KeyRound,
  Mail,
  Pencil,
  Phone,
  Plus,
  Power,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  UserCheck,
  Users,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.js';
import type { PasswordResetRequestItem, User, UserRole } from '../../types/absenku.js';
import {
  getStudentLocationName,
  parseAndValidateUserCsv,
  type CsvImportRowResult,
} from '../../utils/attendanceLogic.js';
import {
  getPendingResetSummary,
  getResetCountdownSnapshot,
} from '../../utils/passwordResetTimer.js';
import { getDefaultRoleIdForBase, getEffectiveRoleName } from '../../utils/rbac.js';
import { TopHeader } from '../../components/layout/TopHeader.js';
import { StatusBadge } from '../../components/ui/StatusBadge.js';
import { ResponsiveTable } from '../../components/ui/ResponsiveTable.js';
import { BottomSheet } from '../../components/ui/BottomSheet.js';
import { Dialog } from '../../components/ui/Dialog.js';
import { EmptyState } from '../../components/ui/StateViews.js';
import { ResetCountdownBadge, useNowTick } from '../../components/ui/ResetCountdownBadge.js';

const PAGE_SIZE = 8;

const SAMPLE_CSV = `nama,email,role,nis,kelas,telepon,asal_sekolah
Naufal Hidayat,naufal@absenku.test,siswa,2401081,XII RPL 1,081345678901,SMK Negeri 1 Tasikmalaya
Rina Oktaviani,rina@absenku.test,siswa,2401082,XII TKJ 2,081345678902,SMK Negeri 2 Tasikmalaya
Duplikat Siswa,siswa1@absenku.test,siswa,2401001,XII RPL 1,081200000001,SMK Negeri 1 Tasikmalaya
Format NIS Salah,budi.salah@absenku.test,siswa,12A,XII AKL 1,081200000002,SMK YPC Tasikmalaya`;

export function AdminPengguna({
  onOpenNotifications,
  onOpenProfile,
}: {
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
}) {
  const {
    roles,
    users,
    locations,
    cohorts,
    passwordResetRequests,
    recentResetIds,
    resetSoundEnabled,
    openResetTabSignal,
    isSyncing,
    refreshData,
    showToast,
    toggleResetSound,
    testResetSound,
    saveUser,
    resolvePasswordReset,
    importUsersBatch,
    toggleUserActive,
    deleteUser,
  } = useApp();

  const [activeSection, setActiveSection] = useState<'users' | 'resets'>(() =>
    openResetTabSignal > 0 ? 'resets' : 'users'
  );
  const [resetFilter, setResetFilter] = useState<'all' | PasswordResetRequestItem['status']>('all');
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [issuedCodes, setIssuedCodes] = useState<
    Record<string, { code: string; expiresAt?: string }>
  >({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (openResetTabSignal > 0) {
      setActiveSection('resets');
      setResetFilter('all');
    }
  }, [openResetTabSignal]);

  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('siswa');
  const [customRoleId, setCustomRoleId] = useState<string>('role-siswa');
  const [nis, setNis] = useState('');
  const [kelas, setKelas] = useState('XII RPL 1');
  const [jurusan, setJurusan] = useState('Rekayasa Perangkat Lunak');
  const [fakultas, setFakultas] = useState('');
  const [jabatan, setJabatan] = useState('');
  const [programStudi, setProgramStudi] = useState('');
  const [schoolOrigin, setSchoolOrigin] = useState('SMK Negeri 1 Tasikmalaya');
  const [studentInfo, setStudentInfo] = useState('');
  const [phone, setPhone] = useState('');
  const [locationId, setLocationId] = useState(locations[0]?.id ?? '');
  const [pembimbingId, setPembimbingId] = useState('');
  const [cohortId, setCohortId] = useState(cohorts[0]?.id ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [detailTarget, setDetailTarget] = useState<User | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);

  // CSV Import state
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [csvPreview, setCsvPreview] = useState<CsvImportRowResult[] | null>(null);

  const supervisors = useMemo(() => users.filter((u) => u.role === 'pembimbing'), [users]);

  const hasActiveResetTimers = useMemo(
    () => passwordResetRequests.some((r) => r.status === 'pending' || r.status === 'approved'),
    [passwordResetRequests]
  );
  const nowMs = useNowTick(hasActiveResetTimers);
  const pendingSummary = useMemo(
    () => getPendingResetSummary(passwordResetRequests, nowMs),
    [passwordResetRequests, nowMs]
  );
  const pendingResetCount = pendingSummary.count;
  const recentResetSet = useMemo(() => new Set(recentResetIds), [recentResetIds]);

  const sortedResetRequests = useMemo(() => {
    const rank: Record<PasswordResetRequestItem['status'], number> = {
      pending: 0,
      approved: 1,
      completed: 2,
      rejected: 3,
    };
    return [...passwordResetRequests]
      .filter((r) => (resetFilter === 'all' ? true : r.status === resetFilter))
      .sort((a, b) => {
        const diff = rank[a.status] - rank[b.status];
        if (diff !== 0) return diff;
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [passwordResetRequests, resetFilter]);

  const handleResolveReset = async (
    reqItem: PasswordResetRequestItem,
    action: 'approve' | 'reject'
  ) => {
    setResolvingId(reqItem.id);
    try {
      const res = await resolvePasswordReset(reqItem.id, action);
      if (res.ok && action === 'approve' && res.oneTimeCode) {
        setIssuedCodes((prev) => ({
          ...prev,
          [reqItem.id]: {
            code: res.oneTimeCode!,
            expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
          },
        }));
      } else if (res.ok && action === 'reject') {
        setIssuedCodes((prev) => {
          const next = { ...prev };
          delete next[reqItem.id];
          return next;
        });
      }
    } finally {
      setResolvingId(null);
    }
  };

  const handleCopyCode = async (requestId: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(requestId);
      showToast('Kode reset disalin ke clipboard.');
      setTimeout(() => {
        setCopiedId((cur) => (cur === requestId ? null : cur));
      }, 2200);
    } catch {
      showToast(`Kode reset: ${code}`, 'info');
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.nis ?? '').toLowerCase().includes(q) ||
        (u.schoolOrigin ?? '').toLowerCase().includes(q) ||
        (u.jurusan ?? '').toLowerCase().includes(q)
      );
    });
  }, [users, roleFilter, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedUsers = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const openAdd = () => {
    const defaultSiswaRole =
      roles.find((r) => r.id === 'role-siswa') ??
      roles.find((r) => r.baseRole === 'siswa' && r.active) ??
      roles[0];
    setEditId(undefined);
    setName('');
    setEmail('');
    setPassword('');
    setRole(defaultSiswaRole?.baseRole ?? 'siswa');
    setCustomRoleId(defaultSiswaRole?.id ?? 'role-siswa');
    setNis('');
    setKelas('XII RPL 1');
    setJurusan('Rekayasa Perangkat Lunak');
    setSchoolOrigin('SMK Negeri 1 Tasikmalaya');
    setStudentInfo('');
    setPhone('');
    setLocationId(locations[0]?.id ?? '');
    setPembimbingId(supervisors[0]?.id ?? '');
    setCohortId(cohorts[0]?.id ?? '');
    setErrors({});
    setSubmitError(null);
    setFormOpen(true);
  };

  const openEdit = (u: User) => {
    setEditId(u.id);
    setName(u.name);
    setEmail(u.email);
    setPassword('');
    setRole(u.role);
    setCustomRoleId(u.customRoleId ?? getDefaultRoleIdForBase(u.role));
    setNis(u.nis ?? '');
    setKelas(u.kelas ?? '');
    setJurusan(u.jurusan ?? '');
    setFakultas(u.fakultas ?? '');
    setJabatan(u.jabatan ?? '');
    setProgramStudi(u.programStudi ?? '');
    setSchoolOrigin(u.schoolOrigin ?? '');
    setStudentInfo(u.studentInfo ?? '');
    setPhone(u.phone === '-' ? '' : u.phone);
    setLocationId(u.locationId ?? '');
    setPembimbingId(u.pembimbingId ?? '');
    setCohortId(u.cohortId ?? '');
    setErrors({});
    setSubmitError(null);
    setFormOpen(true);
  };

  const cleanOptional = (value: string): string | undefined => {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const nextErr: Record<string, string> = {};
    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedPassword = password.trim();
    const trimmedNis = nis.trim();
    const trimmedPhone = phone.trim();
    const trimmedSchool = schoolOrigin.trim();

    if (trimmedName.length < 3) nextErr.name = 'Nama minimal 3 karakter.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      nextErr.email = 'Format email tidak valid.';
    } else if (
      users.some(
        (u) => u.email.trim().toLowerCase() === trimmedEmail && u.id !== editId
      )
    ) {
      nextErr.email = 'Email sudah terdaftar pada pengguna lain.';
    }

    if (trimmedPassword.length > 0 && trimmedPassword.length < 6) {
      nextErr.password = 'Kata sandi minimal 6 karakter.';
    }

    if (role === 'siswa') {
      if (trimmedNis.length > 0) {
        if (!/^\d{6,12}$/.test(trimmedNis)) {
          nextErr.nis = 'NIS/NIM peserta PKL wajib 6-12 digit angka.';
        } else if (users.some((u) => u.nis === trimmedNis && u.id !== editId)) {
          nextErr.nis = 'NIS/NIM sudah digunakan peserta lain.';
        }
      }
      if (trimmedSchool.length > 0 && trimmedSchool.length < 3) {
        nextErr.schoolOrigin = 'Asal sekolah minimal 3 karakter.';
      }
    }

    if (trimmedPhone.length > 0 && trimmedPhone.length < 8) {
      nextErr.phone = 'Nomor telepon minimal 8 digit.';
    }

    if (Object.keys(nextErr).length > 0) {
      setErrors(nextErr);
      return;
    }

    setErrors({});
    const existing = editId ? users.find((u) => u.id === editId) : undefined;
    const matchedRole = roles.find((r) => r.id === customRoleId);
    const effectiveBaseRole: UserRole = matchedRole?.baseRole ?? role;
    const isSiswa = effectiveBaseRole === 'siswa';

    setIsSaving(true);
    try {
      const result = await saveUser({
        id: editId,
        name: trimmedName,
        email: trimmedEmail,
        password: cleanOptional(password),
        role: effectiveBaseRole,
        customRoleId: cleanOptional(customRoleId),
        nis: isSiswa ? cleanOptional(nis) : undefined,
        kelas: isSiswa ? cleanOptional(kelas) : undefined,
        jurusan: cleanOptional(jurusan),
        fakultas: isSiswa ? undefined : cleanOptional(fakultas),
        jabatan: isSiswa ? undefined : cleanOptional(jabatan),
        programStudi: isSiswa ? undefined : cleanOptional(programStudi),
        schoolOrigin: isSiswa ? cleanOptional(schoolOrigin) : undefined,
        studentInfo: isSiswa ? cleanOptional(studentInfo) : undefined,
        phone: trimmedPhone || '-',
        active: existing?.active ?? true,
        locationId: isSiswa ? cleanOptional(locationId) : undefined,
        pembimbingId: isSiswa ? cleanOptional(pembimbingId) : undefined,
        cohortId: isSiswa ? cleanOptional(cohortId) : undefined,
      });

      if (result.ok) {
        setFormOpen(false);
      } else {
        setSubmitError(result.error ?? 'Gagal menyimpan data pengguna.');
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handlePreviewCsv = () => {
    setCsvPreview(parseAndValidateUserCsv(csvText, users));
  };

  const handleConfirmCsvImport = () => {
    if (!csvPreview) return;
    const validRows = csvPreview.filter((r) => r.valid);
    if (validRows.length === 0) return;
    importUsersBatch(
      validRows.map((r) => ({
        name: r.name,
        email: r.email,
        role: r.role as UserRole,
        nis: r.nis,
        kelas: r.kelas,
        phone: r.phone,
        schoolOrigin: r.schoolOrigin,
        studentInfo: r.studentInfo,
      }))
    );
    setCsvOpen(false);
    setCsvPreview(null);
  };

  const handleCsvFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? '');
      setCsvText(content);
      setCsvPreview(parseAndValidateUserCsv(content, users));
    };
    reader.readAsText(file);
  };

  return (
    <div className="min-h-dvh pb-floating-nav">
      <TopHeader
        title="Kelola Pengguna"
        subtitle={`${users.length} akun terdaftar (Siswa PKL, Pembimbing, Admin)`}
        onOpenNotifications={onOpenNotifications}
        onOpenProfile={onOpenProfile}
      />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-5 space-y-4">
        {/* Segmented Tab Switcher */}
        <div
          role="tablist"
          aria-label="Navigasi kelola pengguna dan reset sandi"
          className="inline-flex flex-wrap rounded-2xl bg-white p-1.5 shadow-xs border border-slate-200/80 gap-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeSection === 'users'}
            onClick={() => setActiveSection('users')}
            className={`min-h-[40px] px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-colors interactive-press ${
              activeSection === 'users'
                ? 'bg-brand-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Daftar Pengguna ({users.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeSection === 'resets'}
            onClick={() => {
              setActiveSection('resets');
              void refreshData();
            }}
            className={`min-h-[40px] px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-colors interactive-press ${
              activeSection === 'resets'
                ? 'bg-brand-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <KeyRound className="w-4 h-4" />
            <span>Permintaan Reset Sandi</span>
            {pendingResetCount > 0 && (
              <span className="inline-flex items-center gap-1">
                <span
                  className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-extrabold inline-flex items-center justify-center tabular-nums ${
                    activeSection === 'resets'
                      ? 'bg-white text-brand-700'
                      : 'bg-amber-500 text-white'
                  }`}
                >
                  {pendingResetCount}
                </span>
                {pendingSummary.countdown && (
                  <span
                    data-testid="tab-reset-countdown"
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold tabular-nums ${
                      activeSection === 'resets'
                        ? 'bg-white/20 text-white'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {pendingSummary.countdown.formatted}
                  </span>
                )}
              </span>
            )}
          </button>
        </div>

        {activeSection === 'users' && pendingResetCount > 0 && (
          <div className="rounded-2xl bg-amber-50 border border-amber-200/90 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                <KeyRound className="w-4 h-4" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-xs sm:text-sm font-bold text-amber-950">
                    {pendingResetCount} Permintaan Reset Kata Sandi Menunggu Persetujuan
                  </p>
                  {pendingSummary.urgentRequest && (
                    <ResetCountdownBadge
                      request={pendingSummary.urgentRequest}
                      nowMs={nowMs}
                      compact
                      testId="users-banner-countdown"
                    />
                  )}
                </div>
                <p className="text-xs text-amber-800 mt-0.5">
                  Setujui permintaan untuk menerbitkan kode reset sekali pakai bagi pengguna yang lupa sandi.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveSection('resets')}
              className="min-h-[40px] px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shrink-0 transition-colors"
            >
              Tinjau &amp; Terbitkan Kode
            </button>
          </div>
        )}

        {activeSection === 'resets' ? (
          <section aria-label="Daftar permintaan reset kata sandi" className="space-y-4">
            <div className="rounded-2xl bg-white border border-slate-200/70 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shadow-xs">
              <div className="space-y-0.5">
                <h2 className="text-sm font-bold text-slate-900">
                  Penerbitan Kode Reset Kata Sandi
                </h2>
                <p className="text-xs text-slate-500">
                  Permintaan baru dari siswa maupun pembimbing muncul otomatis secara realtime disertai notifikasi suara, visual, dan hitung mundur.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="reset-sound-toggle"
                  onClick={toggleResetSound}
                  aria-pressed={resetSoundEnabled}
                  className={`min-h-[40px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                    resetSoundEnabled
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {resetSoundEnabled ? (
                    <>
                      <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Suara Aktif</span>
                    </>
                  ) : (
                    <>
                      <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Suara Senyap</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  data-testid="reset-sound-test"
                  onClick={() => {
                    void testResetSound().then((played) => {
                      showToast(
                        played
                          ? 'Nada notifikasi reset sandi diputar.'
                          : 'Audio diblokir browser — klik halaman terlebih dahulu.',
                        played ? 'info' : 'warning'
                      );
                    });
                  }}
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 transition-colors"
                >
                  <BellRing className="w-3.5 h-3.5 text-brand-600" aria-hidden="true" />
                  <span>Tes Suara</span>
                </button>
                <button
                  type="button"
                  onClick={() => void refreshData()}
                  disabled={isSyncing}
                  className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin text-brand-600' : ''}`} />
                  <span>Segarkan</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `Semua (${passwordResetRequests.length})` },
                  { id: 'pending', label: `Menunggu (${pendingResetCount})` },
                  { id: 'approved', label: 'Kode Aktif' },
                  { id: 'completed', label: 'Selesai' },
                  { id: 'rejected', label: 'Ditolak' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setResetFilter(opt.id)}
                  className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold border transition-colors ${
                    resetFilter === opt.id
                      ? 'bg-brand-600 text-white border-brand-600'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {sortedResetRequests.length === 0 ? (
              <EmptyState
                icon={KeyRound}
                title="Belum Ada Permintaan Reset Sandi"
                description="Permintaan yang dikirim pengguna lewat tombol Lupa password? di halaman masuk akan muncul di sini."
              />
            ) : (
              <div className="space-y-3">
                {sortedResetRequests.map((reqItem) => {
                  const issued = issuedCodes[reqItem.id];
                  const isBusy = resolvingId === reqItem.id;
                  const isRecentNew = recentResetSet.has(reqItem.id) && reqItem.status === 'pending';
                  const countdownSnap = getResetCountdownSnapshot(reqItem, nowMs);
                  const statusBadge =
                    reqItem.status === 'pending'
                      ? { label: 'Menunggu Persetujuan', cls: 'bg-amber-50 text-amber-800 border-amber-200' }
                      : reqItem.status === 'approved'
                      ? { label: 'Kode Aktif', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' }
                      : reqItem.status === 'completed'
                      ? { label: 'Selesai Direset', cls: 'bg-sky-50 text-sky-800 border-sky-200' }
                      : { label: 'Ditolak', cls: 'bg-rose-50 text-rose-700 border-rose-200' };

                  return (
                    <div
                      key={reqItem.id}
                      data-testid={`reset-request-card-${reqItem.id}`}
                      className={`rounded-2xl border p-4 shadow-xs space-y-3 transition-colors ${
                        isRecentNew
                          ? 'bg-amber-50/35 border-amber-300 ring-1 ring-amber-200/80'
                          : 'bg-white border-slate-200/80'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            {isRecentNew && (
                              <span className="px-2 py-0.5 rounded-md bg-amber-500 text-white text-[10px] font-extrabold uppercase tracking-wide animate-pulse">
                                Baru
                              </span>
                            )}
                            <span className="text-sm font-bold text-slate-900">
                              {reqItem.userName}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-semibold uppercase">
                              {reqItem.role}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${statusBadge.cls}`}
                            >
                              {statusBadge.label}
                            </span>
                            {(reqItem.status === 'pending' || reqItem.status === 'approved') && (
                              <ResetCountdownBadge request={reqItem} nowMs={nowMs} />
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                            <span className="inline-flex items-center gap-1">
                              <Mail className="w-3.5 h-3.5 text-slate-400" />
                              {reqItem.email}
                            </span>
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <Clock className="w-3.5 h-3.5 text-slate-400" />
                              Diajukan {reqItem.createdAt} WIB
                            </span>
                            {reqItem.resolvedAt && (
                              <span className="tabular-nums">
                                Diproses {reqItem.resolvedAt} WIB
                              </span>
                            )}
                          </div>
                        </div>

                        {(reqItem.status === 'pending' || reqItem.status === 'approved') && (
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleResolveReset(reqItem, 'approve')}
                              className="min-h-[40px] px-3.5 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                              <span>
                                {isBusy
                                  ? 'Memproses...'
                                  : reqItem.status === 'approved'
                                  ? 'Terbitkan Ulang Kode'
                                  : 'Setujui & Terbitkan Kode'}
                              </span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleResolveReset(reqItem, 'reject')}
                              className="min-h-[40px] px-3.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 disabled:opacity-60 text-rose-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Tolak</span>
                            </button>
                          </div>
                        )}
                      </div>

                      {issued && reqItem.status === 'approved' && (
                        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-[11px] font-bold text-emerald-800 uppercase tracking-wide">
                                Kode Reset Sekali Pakai
                              </p>
                              <span className="px-2 py-0.5 rounded-md bg-white border border-emerald-300 text-emerald-800 text-[11px] font-extrabold tabular-nums">
                                {countdownSnap.isExpired
                                  ? 'Kedaluwarsa (00:00)'
                                  : `Berlaku ${countdownSnap.formatted} lagi`}
                              </span>
                            </div>
                            <p
                              data-testid={`issued-reset-code-${reqItem.id}`}
                              className="font-mono text-xl font-extrabold tracking-widest text-emerald-950 select-all"
                            >
                              {issued.code}
                            </p>
                            <p className="text-xs text-emerald-800">
                              Sampaikan kode ini ke pengguna untuk dimasukkan pada tab{' '}
                              <strong>Konfirmasi Kode</strong> di modal <strong>Lupa password?</strong>.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleCopyCode(reqItem.id, issued.code)}
                            className="min-h-[40px] px-4 rounded-xl bg-white hover:bg-emerald-100 border border-emerald-300 text-emerald-800 text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors"
                          >
                            {copiedId === reqItem.id ? (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                <span>Disalin</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>Salin Kode</span>
                              </>
                            )}
                          </button>
                        </div>
                      )}

                      {!issued && reqItem.status === 'approved' && (
                        <p className="text-xs text-slate-600 bg-slate-50 rounded-xl px-3 py-2 border border-slate-200/70">
                          Kode reset aktif telah diterbitkan sebelumnya (kode asli dienkripsi demi keamanan). Klik{' '}
                          <strong>Terbitkan Ulang Kode</strong> jika pengguna membutuhkan kode baru.
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        ) : (
          <>
        {/* Controls */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <label htmlFor="user-search" className="sr-only">
                Cari pengguna
              </label>
              <input
                id="user-search"
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Cari nama, asal sekolah, email, atau NIS..."
                className="w-full min-h-[48px] pl-10 pr-4 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
            </div>

            <select
              aria-label="Filter peran"
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value as 'all' | UserRole);
                setPage(1);
              }}
              className="min-h-[48px] px-3.5 rounded-xl bg-white border border-slate-200 text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-600"
            >
              <option value="all">Semua Peran</option>
              <option value="siswa">Siswa PKL</option>
              <option value="pembimbing">Pembimbing</option>
              <option value="admin">Admin</option>
            </select>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setCsvPreview(parseAndValidateUserCsv(csvText, users));
                setCsvOpen(true);
              }}
              className="min-h-[48px] px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold inline-flex items-center gap-2 transition-colors"
            >
              <Upload className="w-4 h-4 text-brand-600" />
              <span>Impor CSV</span>
            </button>
            <button
              type="button"
              onClick={openAdd}
              className="min-h-[48px] px-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah</span>
            </button>
          </div>
        </div>

        {/* Data List */}
        {pagedUsers.length === 0 ? (
          <EmptyState
            icon={Users}
            title="Tidak Ada Pengguna Cocok"
            description="Coba ubah filter peran atau kata kunci pencarian."
            actionLabel="Tambah Pengguna"
            onAction={openAdd}
          />
        ) : (
          <ResponsiveTable
            data={pagedUsers}
            keyExtractor={(u) => u.id}
            columns={[
              {
                key: 'nama',
                header: 'Nama & Asal Sekolah',
                render: (u) => (
                  <div>
                    <div className="font-bold text-slate-900">{u.name}</div>
                    {u.role === 'siswa' && u.schoolOrigin && (
                      <div className="text-xs font-medium text-brand-700">{u.schoolOrigin}</div>
                    )}
                    <div className="text-xs text-slate-500">{u.email}</div>
                  </div>
                ),
              },
              {
                key: 'role',
                header: 'Peran / Identitas',
                render: (u) => {
                  const hasOverride =
                    (u.permissionOverrides?.grant?.length ?? 0) > 0 ||
                    (u.permissionOverrides?.revoke?.length ?? 0) > 0;
                  return (
                    <div className="text-xs">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-slate-800">
                          {getEffectiveRoleName(u, roles)}
                        </span>
                        {hasOverride && (
                          <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 text-[10px] font-bold">
                            Akses Khusus
                          </span>
                        )}
                      </div>
                      {u.nis && (
                        <div className="text-slate-500 tabular-nums">
                          NIS {u.nis} {u.kelas ? `· ${u.kelas}` : ''}
                        </div>
                      )}
                    </div>
                  );
                },
              },
              {
                key: 'status',
                header: 'Status',
                render: (u) => (
                  <StatusBadge status={u.active ? 'aktif' : 'nonaktif'} size="xs" />
                ),
              },
              {
                key: 'aksi',
                header: 'Aksi',
                align: 'right',
                render: (u) => (
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setDetailTarget(u)}
                      aria-label={`Detail ${u.name}`}
                      className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-slate-600 hover:bg-brand-50 hover:text-brand-700"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(u)}
                      aria-label={`Edit ${u.name}`}
                      className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100 hover:text-brand-700"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleUserActive(u.id)}
                      aria-label={
                        u.active ? `Nonaktifkan ${u.name}` : `Aktifkan ${u.name}`
                      }
                      className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100 hover:text-amber-700"
                    >
                      <Power className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(u)}
                      aria-label={`Hapus ${u.name}`}
                      className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-slate-600 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ),
              },
            ]}
            renderMobileCard={(u) => (
              <div className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200/70 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 truncate">{u.name}</p>
                    {u.role === 'siswa' && u.schoolOrigin && (
                      <p className="text-xs font-medium text-brand-700 truncate">
                        {u.schoolOrigin} {u.kelas ? `· ${u.kelas}` : ''}
                      </p>
                    )}
                    <p className="text-xs text-slate-500 truncate">
                      {u.email} · <span className="font-semibold text-slate-700">{getEffectiveRoleName(u, roles)}</span>
                      {u.nis ? ` (${u.nis})` : ''}
                    </p>
                  </div>
                  <StatusBadge status={u.active ? 'aktif' : 'nonaktif'} size="xs" />
                </div>
                <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-100 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setDetailTarget(u)}
                    className="min-h-[44px] px-3 rounded-xl border border-brand-200 bg-brand-50 text-xs font-semibold text-brand-700"
                  >
                    Info
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(u)}
                    className="min-h-[44px] px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleUserActive(u.id)}
                    className="min-h-[44px] px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {u.active ? 'Nonaktifkan' : 'Aktifkan'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(u)}
                    aria-label={`Hapus ${u.name}`}
                    className="min-h-[44px] px-3 rounded-xl border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-700"
                  >
                    Hapus
                  </button>
                </div>
              </div>
            )}
          />
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-xs text-slate-600 tabular-nums">
              Halaman {safePage} dari {totalPages} ({filtered.length} pengguna)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 disabled:opacity-40"
              >
                Sebelumnya
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 disabled:opacity-40"
              >
                Berikutnya
              </button>
            </div>
          </div>
        )}
          </>
        )}
      </main>

      {/* Add/Edit Form Sheet */}
      <BottomSheet
        open={formOpen}
        onClose={() => {
          if (!isSaving) setFormOpen(false);
        }}
        title={editId ? 'Edit Pengguna' : 'Tambah Pengguna Baru'}
        subtitle="Lengkapi identitas akun dengan validasi otomatis"
      >
        <form onSubmit={handleSave} className="space-y-3.5" noValidate>
          {submitError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{submitError}</span>
            </div>
          )}

          <div>
            <label htmlFor="usr-name" className="block text-xs font-semibold text-slate-700 mb-1">
              Nama Lengkap
            </label>
            <input
              id="usr-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
            />
            {errors.name && <p className="text-xs text-rose-600 mt-1">{errors.name}</p>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="usr-email" className="block text-xs font-semibold text-slate-700 mb-1">
                Email
              </label>
              <input
                id="usr-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
              {errors.email && <p className="text-xs text-rose-600 mt-1">{errors.email}</p>}
            </div>

            <div>
              <label htmlFor="usr-role" className="block text-xs font-semibold text-slate-700 mb-1">
                Peran / Role Akses
              </label>
              <select
                id="usr-role"
                value={customRoleId}
                onChange={(e) => {
                  const pickedId = e.target.value;
                  setCustomRoleId(pickedId);
                  const pickedRole = roles.find((r) => r.id === pickedId);
                  if (pickedRole) setRole(pickedRole.baseRole);
                }}
                className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-600"
              >
                {roles
                  .filter((r) => r.active || r.id === customRoleId)
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="usr-password" className="block text-xs font-semibold text-slate-700 mb-1">
              <span className="inline-flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-slate-400" />
                {editId ? 'Kata Sandi Baru (Opsional)' : 'Kata Sandi (Opsional)'}
              </span>
            </label>
            <input
              id="usr-password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={
                editId
                  ? 'Kosongkan jika tidak ingin mengubah kata sandi'
                  : 'Kosongkan untuk sandi bawaan: password'
              }
              className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
            />
            {errors.password && <p className="text-xs text-rose-600 mt-1">{errors.password}</p>}
          </div>

          {role === 'siswa' && (
            <>
              <div>
                <label htmlFor="usr-school" className="block text-xs font-semibold text-slate-700 mb-1">
                  Asal Sekolah
                </label>
                <input
                  id="usr-school"
                  type="text"
                  value={schoolOrigin}
                  onChange={(e) => setSchoolOrigin(e.target.value)}
                  placeholder="Contoh: SMK Negeri 1 Tasikmalaya"
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
                {errors.schoolOrigin && (
                  <p className="text-xs text-rose-600 mt-1">{errors.schoolOrigin}</p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="usr-nis" className="block text-xs font-semibold text-slate-700 mb-1">
                    NIS / Nomor Induk Siswa
                  </label>
                  <input
                    id="usr-nis"
                    type="text"
                    value={nis}
                    onChange={(e) => setNis(e.target.value)}
                    placeholder="Opsional (6-12 digit angka)"
                    className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-brand-600"
                  />
                  {errors.nis && <p className="text-xs text-rose-600 mt-1">{errors.nis}</p>}
                </div>
                <div>
                  <label htmlFor="usr-kelas" className="block text-xs font-semibold text-slate-700 mb-1">
                    Kelas
                  </label>
                  <input
                    id="usr-kelas"
                    type="text"
                    value={kelas}
                    onChange={(e) => setKelas(e.target.value)}
                    className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
                  />
                </div>
              </div>
            </>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="usr-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                No. Telepon
              </label>
              <input
                id="usr-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Opsional (mis. 081234567890)"
                className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
              {errors.phone && <p className="text-xs text-rose-600 mt-1">{errors.phone}</p>}
            </div>
            <div>
              <label htmlFor="usr-jurusan" className="block text-xs font-semibold text-slate-700 mb-1">
                Jurusan / Bidang
              </label>
              <input
                id="usr-jurusan"
                type="text"
                value={jurusan}
                onChange={(e) => setJurusan(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
            </div>
          </div>

          {role !== 'siswa' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="usr-fakultas" className="block text-xs font-semibold text-slate-700 mb-1">
                  Fakultas
                </label>
                <input
                  id="usr-fakultas"
                  type="text"
                  value={fakultas}
                  onChange={(e) => setFakultas(e.target.value)}
                  placeholder="mis. Fakultas Teknik"
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>
              <div>
                <label htmlFor="usr-jabatan" className="block text-xs font-semibold text-slate-700 mb-1">
                  Jabatan
                </label>
                <input
                  id="usr-jabatan"
                  type="text"
                  value={jabatan}
                  onChange={(e) => setJabatan(e.target.value)}
                  placeholder="mis. Dekan / Kaprodi"
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>
              <div>
                <label htmlFor="usr-prodi" className="block text-xs font-semibold text-slate-700 mb-1">
                  Program Studi
                </label>
                <input
                  id="usr-prodi"
                  type="text"
                  value={programStudi}
                  onChange={(e) => setProgramStudi(e.target.value)}
                  placeholder="mis. Teknik Informatika"
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>
            </div>
          )}

          {role === 'siswa' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="usr-loc" className="block text-xs font-semibold text-slate-700 mb-1">
                    Unit Kerja UMB
                  </label>
                  <select
                    id="usr-loc"
                    value={locationId}
                    onChange={(e) => setLocationId(e.target.value)}
                    className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm bg-white"
                  >
                    <option value="">-- Belum ditentukan --</option>
                    {locations.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="usr-pem" className="block text-xs font-semibold text-slate-700 mb-1">
                    Pembimbing
                  </label>
                  <select
                    id="usr-pem"
                    value={pembimbingId}
                    onChange={(e) => setPembimbingId(e.target.value)}
                    className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm bg-white"
                  >
                    <option value="">-- Belum ditentukan --</option>
                    {supervisors.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="usr-cohort" className="block text-xs font-semibold text-slate-700 mb-1">
                  Angkatan PKL
                </label>
                <select
                  id="usr-cohort"
                  value={cohortId}
                  onChange={(e) => setCohortId(e.target.value)}
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  <option value="">-- Belum ditentukan --</option>
                  {cohorts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.academicYear})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="usr-info" className="block text-xs font-semibold text-slate-700 mb-1">
                  Informasi Tentang Siswa (Keahlian / Catatan / Pendamping Sekolah)
                </label>
                <textarea
                  id="usr-info"
                  rows={3}
                  value={studentInfo}
                  onChange={(e) => setStudentInfo(e.target.value)}
                  placeholder="Tuliskan kompetensi keahlian, fokus tugas PKL, atau kontak guru pendamping sekolah..."
                  className="w-full p-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={isSaving}
            className="w-full min-h-[48px] rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white text-sm font-bold transition-colors"
          >
            {isSaving ? 'Menyimpan...' : editId ? 'Simpan Perubahan' : 'Simpan Pengguna'}
          </button>
        </form>
      </BottomSheet>

      {/* CSV Import Preview Sheet */}
      <BottomSheet
        open={csvOpen}
        onClose={() => setCsvOpen(false)}
        title="Impor Pengguna dari CSV"
        subtitle="Validasi otomatis baris sah dan baris gagal sebelum impor"
        maxWidthClass="sm:max-w-2xl"
        footer={
          csvPreview && csvPreview.some((r) => r.valid) ? (
            <button
              type="button"
              onClick={handleConfirmCsvImport}
              className="w-full min-h-[48px] rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-bold transition-colors"
            >
              Impor {csvPreview.filter((r) => r.valid).length} Baris Sah
            </button>
          ) : undefined
        }
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">
              Format kolom: nama,email,role,nis,kelas,telepon,asal_sekolah
            </span>
            <label className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>Pilih File .csv</span>
              <input type="file" accept=".csv,text/csv" onChange={handleCsvFileUpload} className="sr-only" />
            </label>
          </div>

          <textarea
            rows={5}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            aria-label="Konten CSV pengguna"
            className="w-full p-3 rounded-xl border border-slate-200 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-brand-600"
          />

          <button
            type="button"
            onClick={handlePreviewCsv}
            className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors"
          >
            Periksa &amp; Pratinjau Baris CSV
          </button>

          {csvPreview && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-3 text-xs font-bold">
                <span className="text-emerald-700">
                  Baris Sah: {csvPreview.filter((r) => r.valid).length}
                </span>
                <span className="text-rose-700">
                  Baris Gagal: {csvPreview.filter((r) => !r.valid).length}
                </span>
              </div>

              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
                {csvPreview.map((row) => (
                  <div
                    key={row.rowNumber}
                    className={`p-3 text-xs flex items-start justify-between gap-3 ${
                      row.valid ? 'bg-emerald-50/40' : 'bg-rose-50/50'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900">
                        Baris {row.rowNumber}: {row.name || '(tanpa nama)'} · {row.email}
                      </p>
                      {!row.valid && (
                        <p className="text-rose-700 font-medium mt-0.5">{row.errorReason}</p>
                      )}
                    </div>
                    {row.valid ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-bold shrink-0">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Sah
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-rose-700 font-bold shrink-0">
                        <XCircle className="w-3.5 h-3.5" /> Gagal
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </BottomSheet>

      {/* Detail Informasi Siswa / Pengguna Sheet */}
      <BottomSheet
        open={Boolean(detailTarget)}
        onClose={() => setDetailTarget(null)}
        title={detailTarget?.name ?? 'Detail Pengguna'}
        subtitle={
          detailTarget
            ? detailTarget.role === 'siswa'
              ? `${detailTarget.schoolOrigin ?? 'Sekolah Mitra'} · NIS ${detailTarget.nis ?? '-'}`
              : detailTarget.email
            : undefined
        }
        footer={
          detailTarget ? (
            <button
              type="button"
              onClick={() => {
                const target = detailTarget;
                setDetailTarget(null);
                openEdit(target);
              }}
              className="w-full min-h-[48px] rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
            >
              <Pencil className="w-4 h-4" />
              <span>Edit Data Pengguna</span>
            </button>
          ) : undefined
        }
      >
        {detailTarget && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-slate-50 border border-slate-200/70 p-4 space-y-2.5 text-xs sm:text-sm">
              {detailTarget.role === 'siswa' && (
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/70">
                  <span className="inline-flex items-center gap-2 font-bold text-slate-900">
                    <GraduationCap className="w-4 h-4 text-brand-600 shrink-0" />
                    {detailTarget.schoolOrigin ?? 'Belum diisi'}
                  </span>
                  <span className="text-[11px] font-semibold text-brand-700 bg-brand-50 px-2 py-0.5 rounded-md">
                    {detailTarget.kelas ?? '-'}
                  </span>
                </div>
              )}

              {detailTarget.jurusan && (
                <div className="text-slate-700">
                  <span className="text-slate-500">Jurusan / Bidang:</span>{' '}
                  <strong className="text-slate-900">{detailTarget.jurusan}</strong>
                </div>
              )}

              {detailTarget.role === 'siswa' && (
                <>
                  <div className="flex items-center gap-2 text-slate-700">
                    <Building2 className="w-4 h-4 text-brand-600 shrink-0" />
                    <span>
                      Unit Kerja UMB:{' '}
                      <strong className="text-slate-900">
                        {getStudentLocationName(detailTarget, locations)}
                      </strong>
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-700">
                    <UserCheck className="w-4 h-4 text-brand-600 shrink-0" />
                    <span>
                      Pembimbing:{' '}
                      <strong className="text-slate-900">
                        {users.find((s) => s.id === detailTarget.pembimbingId)?.name ?? '-'}
                      </strong>
                    </span>
                  </div>
                </>
              )}

              <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-slate-600 pt-1">
                <span className="inline-flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-brand-600" />
                  {detailTarget.email}
                </span>
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Phone className="w-3.5 h-3.5 text-brand-600" />
                  {detailTarget.phone}
                </span>
              </div>
            </div>

            {detailTarget.role === 'siswa' && (
              <div className="rounded-2xl bg-brand-50/50 border border-brand-200/70 p-4 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-brand-900">
                  <Info className="w-4 h-4 text-brand-600 shrink-0" />
                  <span>Informasi Tentang Siswa</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                  {detailTarget.studentInfo ??
                    'Belum ada catatan tambahan mengenai profil dan kompetensi siswa.'}
                </p>
              </div>
            )}
          </div>
        )}
      </BottomSheet>

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteUser(deleteTarget.id);
        }}
        title="Hapus Pengguna?"
        description={`Akun ${deleteTarget?.name ?? ''} akan dihapus permanen dari daftar pengguna.`}
        confirmLabel="Ya, Hapus"
        tone="danger"
      />
    </div>
  );
}
