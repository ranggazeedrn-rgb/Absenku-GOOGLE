import React, { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Eye,
  GraduationCap,
  Info,
  Mail,
  Pencil,
  Phone,
  Plus,
  Power,
  Search,
  Trash2,
  Upload,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.js';
import type { User, UserRole } from '../../types/absenku.js';
import {
  getStudentLocationName,
  parseAndValidateUserCsv,
  type CsvImportRowResult,
} from '../../utils/attendanceLogic.js';
import { getDefaultRoleIdForBase, getEffectiveRoleName } from '../../utils/rbac.js';
import { TopHeader } from '../../components/layout/TopHeader.js';
import { StatusBadge } from '../../components/ui/StatusBadge.js';
import { ResponsiveTable } from '../../components/ui/ResponsiveTable.js';
import { BottomSheet } from '../../components/ui/BottomSheet.js';
import { Dialog } from '../../components/ui/Dialog.js';
import { EmptyState } from '../../components/ui/StateViews.js';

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
    saveUser,
    importUsersBatch,
    toggleUserActive,
    deleteUser,
  } = useApp();

  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('siswa');
  const [customRoleId, setCustomRoleId] = useState<string>('role-siswa');
  const [nis, setNis] = useState('');
  const [kelas, setKelas] = useState('XII RPL 1');
  const [jurusan, setJurusan] = useState('Rekayasa Perangkat Lunak');
  const [schoolOrigin, setSchoolOrigin] = useState('SMK Negeri 1 Tasikmalaya');
  const [studentInfo, setStudentInfo] = useState('');
  const [phone, setPhone] = useState('');
  const [locationId, setLocationId] = useState(locations[0]?.id ?? '');
  const [pembimbingId, setPembimbingId] = useState('pem-1');
  const [cohortId, setCohortId] = useState(cohorts[0]?.id ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [detailTarget, setDetailTarget] = useState<User | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);

  // CSV Import state
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [csvPreview, setCsvPreview] = useState<CsvImportRowResult[] | null>(null);

  const supervisors = useMemo(() => users.filter((u) => u.role === 'pembimbing'), [users]);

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
    setEditId(undefined);
    setName('');
    setEmail('');
    setRole('siswa');
    setCustomRoleId('role-siswa');
    setNis('');
    setKelas('XII RPL 1');
    setJurusan('Rekayasa Perangkat Lunak');
    setSchoolOrigin('SMK Negeri 1 Tasikmalaya');
    setStudentInfo('');
    setPhone('0812');
    setLocationId(locations[0]?.id ?? '');
    setPembimbingId(supervisors[0]?.id ?? 'pem-1');
    setCohortId(cohorts[0]?.id ?? '');
    setErrors({});
    setFormOpen(true);
  };

  const openEdit = (u: User) => {
    setEditId(u.id);
    setName(u.name);
    setEmail(u.email);
    setRole(u.role);
    setCustomRoleId(u.customRoleId ?? getDefaultRoleIdForBase(u.role));
    setNis(u.nis ?? '');
    setKelas(u.kelas ?? '');
    setJurusan(u.jurusan ?? '');
    setSchoolOrigin(u.schoolOrigin ?? '');
    setStudentInfo(u.studentInfo ?? '');
    setPhone(u.phone);
    setLocationId(u.locationId ?? locations[0]?.id ?? '');
    setPembimbingId(u.pembimbingId ?? supervisors[0]?.id ?? '');
    setCohortId(u.cohortId ?? cohorts[0]?.id ?? '');
    setErrors({});
    setFormOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const nextErr: Record<string, string> = {};
    if (name.trim().length < 3) nextErr.name = 'Nama minimal 3 karakter.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      nextErr.email = 'Format email tidak valid.';
    } else if (
      users.some(
        (u) => u.email.toLowerCase() === email.trim().toLowerCase() && u.id !== editId
      )
    ) {
      nextErr.email = 'Email sudah terdaftar.';
    }
    if (role === 'siswa') {
      if (!/^\d{6,12}$/.test(nis.trim())) {
        nextErr.nis = 'NIS/NIM peserta PKL wajib 6-12 digit angka.';
      } else if (users.some((u) => u.nis === nis.trim() && u.id !== editId)) {
        nextErr.nis = 'NIS/NIM sudah digunakan peserta lain.';
      }
      if (schoolOrigin.trim().length < 3) {
        nextErr.schoolOrigin = 'Asal sekolah wajib diisi minimal 3 karakter.';
      }
    }
    if (phone.trim().length < 8) nextErr.phone = 'Nomor telepon minimal 8 digit.';

    if (Object.keys(nextErr).length > 0) {
      setErrors(nextErr);
      return;
    }

    const existing = editId ? users.find((u) => u.id === editId) : undefined;

    saveUser({
      id: editId,
      name: name.trim(),
      email: email.trim(),
      password: existing?.password ?? 'password',
      role,
      customRoleId,
      nis: role === 'siswa' ? nis.trim() : undefined,
      kelas: role === 'siswa' ? kelas.trim() : undefined,
      jurusan: jurusan.trim(),
      schoolOrigin: role === 'siswa' ? schoolOrigin.trim() : undefined,
      studentInfo: role === 'siswa' ? studentInfo.trim() || undefined : undefined,
      phone: phone.trim(),
      active: existing?.active ?? true,
      locationId: role === 'siswa' ? locationId : undefined,
      pembimbingId: role === 'siswa' ? pembimbingId : undefined,
      cohortId: role === 'siswa' ? cohortId : undefined,
    });
    setFormOpen(false);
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
      </main>

      {/* Add/Edit Form Sheet */}
      <BottomSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editId ? 'Edit Pengguna' : 'Tambah Pengguna Baru'}
        subtitle="Lengkapi identitas akun dengan validasi otomatis"
      >
        <form onSubmit={handleSave} className="space-y-3.5" noValidate>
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
                    {supervisors.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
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
            className="w-full min-h-[48px] rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-bold transition-colors"
          >
            {editId ? 'Simpan Perubahan' : 'Simpan Pengguna'}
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
