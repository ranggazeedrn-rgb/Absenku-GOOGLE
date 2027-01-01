import React, { useMemo, useState } from 'react';
import {
  Building2,
  CalendarDays,
  GraduationCap,
  Pencil,
  Plus,
  Power,
  Search,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.js';
import type { Cohort, Holiday, Placement, SchoolSchedule } from '../../types/absenku.js';
import { formatIndonesianDate } from '../../utils/attendanceLogic.js';
import {
  addDaysIso,
  countRangeDays,
  groupConsecutiveHolidays,
  MAX_HOLIDAY_RANGE_DAYS,
} from '../../utils/holidayRange.js';
import { TopHeader } from '../../components/layout/TopHeader.js';
import { StatusBadge } from '../../components/ui/StatusBadge.js';
import { ResponsiveTable } from '../../components/ui/ResponsiveTable.js';
import { BottomSheet } from '../../components/ui/BottomSheet.js';
import { Dialog } from '../../components/ui/Dialog.js';
import { EmptyState } from '../../components/ui/StateViews.js';

const PAGE_SIZE = 6;

// PENEMPATAN
export function AdminPenempatan({
  onOpenNotifications,
  onOpenProfile,
}: {
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
}) {
  const {
    placements,
    users,
    locations,
    cohorts,
    savePlacement,
    togglePlacementActive,
    deletePlacement,
  } = useApp();

  const [query, setQuery] = useState('');
  const [locFilter, setLocFilter] = useState('all');
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | undefined>(undefined);
  const [studentId, setStudentId] = useState('');
  const [locationId, setLocationId] = useState('');
  const [pembimbingId, setPembimbingId] = useState('');
  const [cohortId, setCohortId] = useState('');
  const [startDate, setStartDate] = useState('2026-09-01');
  const [endDate, setEndDate] = useState('2027-02-28');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [deleteTarget, setDeleteTarget] = useState<Placement | null>(null);

  const students = useMemo(() => users.filter((u) => u.role === 'siswa'), [users]);
  const supervisors = useMemo(() => users.filter((u) => u.role === 'pembimbing'), [users]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return placements.filter((p) => {
      if (locFilter !== 'all' && p.locationId !== locFilter) return false;
      const stu = users.find((u) => u.id === p.studentId);
      const loc = locations.find((l) => l.id === p.locationId);
      if (!q) return true;
      return (
        (stu?.name ?? '').toLowerCase().includes(q) ||
        (stu?.nis ?? '').toLowerCase().includes(q) ||
        (stu?.schoolOrigin ?? '').toLowerCase().includes(q) ||
        (loc?.name ?? '').toLowerCase().includes(q)
      );
    });
  }, [placements, locFilter, query, users, locations]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const openAdd = () => {
    setEditId(undefined);
    setStudentId(students[0]?.id ?? '');
    setLocationId(locations[0]?.id ?? '');
    setPembimbingId(supervisors[0]?.id ?? '');
    setCohortId(cohorts[0]?.id ?? '');
    setStartDate('2026-09-01');
    setEndDate('2027-02-28');
    setErrors({});
    setFormOpen(true);
  };

  const openEdit = (p: Placement) => {
    setEditId(p.id);
    setStudentId(p.studentId);
    setLocationId(p.locationId);
    setPembimbingId(p.pembimbingId);
    setCohortId(p.cohortId);
    setStartDate(p.startDate);
    setEndDate(p.endDate);
    setErrors({});
    setFormOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const nextErr: Record<string, string> = {};
    if (!studentId) nextErr.studentId = 'Pilih siswa.';
    if (!locationId) nextErr.locationId = 'Pilih unit kerja.';
    if (!pembimbingId) nextErr.pembimbingId = 'Pilih pembimbing.';
    if (!startDate || !endDate || endDate < startDate) {
      nextErr.date = 'Tanggal selesai harus setelah tanggal mulai.';
    }
    if (Object.keys(nextErr).length > 0) {
      setErrors(nextErr);
      return;
    }

    const existing = editId ? placements.find((p) => p.id === editId) : undefined;
    savePlacement({
      id: editId,
      studentId,
      locationId,
      pembimbingId,
      cohortId,
      startDate,
      endDate,
      active: existing?.active ?? true,
    });
    setFormOpen(false);
  };

  return (
    <div className="min-h-dvh pb-floating-nav">
      <TopHeader
        title="Penempatan PKL"
        subtitle="Hubungkan siswa dengan unit kerja kampus dan dosen pembimbing"
        onOpenNotifications={onOpenNotifications}
        onOpenProfile={onOpenProfile}
      />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                aria-label="Cari penempatan siswa"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Cari siswa, asal sekolah, NIS, atau unit kerja..."
                className="w-full min-h-[48px] pl-10 pr-4 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
            </div>

            <select
              aria-label="Filter unit kerja penempatan"
              value={locFilter}
              onChange={(e) => {
                setLocFilter(e.target.value);
                setPage(1);
              }}
              className="min-h-[48px] px-3.5 rounded-xl bg-white border border-slate-200 text-sm font-semibold"
            >
              <option value="all">Semua Unit Kerja</option>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={openAdd}
            className="min-h-[48px] px-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Penempatan</span>
          </button>
        </div>

        {paged.length === 0 ? (
          <EmptyState
            icon={Building2}
            title="Penempatan Kosong"
            description="Belum ada data penempatan yang sesuai filter."
            actionLabel="Tambah Penempatan"
            onAction={openAdd}
          />
        ) : (
          <ResponsiveTable
            data={paged}
            keyExtractor={(p) => p.id}
            columns={[
              {
                key: 'siswa',
                header: 'Siswa PKL & Asal Sekolah',
                render: (p) => {
                  const stu = users.find((u) => u.id === p.studentId);
                  return (
                    <div>
                      <div className="font-bold text-slate-900">{stu?.name ?? '-'}</div>
                      <div className="text-xs font-medium text-brand-700">
                        {stu?.schoolOrigin ?? 'Sekolah Mitra'}
                      </div>
                      <div className="text-xs text-slate-500">
                        NIS {stu?.nis ?? '-'} {stu?.kelas ? `· ${stu.kelas}` : ''}
                      </div>
                    </div>
                  );
                },
              },
              {
                key: 'lokasi',
                header: 'Unit Kerja & Pembimbing',
                render: (p) => {
                  const loc = locations.find((l) => l.id === p.locationId);
                  const pem = users.find((u) => u.id === p.pembimbingId);
                  const stu = users.find((u) => u.id === p.studentId);
                  return (
                    <div className="text-xs space-y-0.5 max-w-xs">
                      <div className="font-semibold text-slate-900">{loc?.name ?? '-'}</div>
                      <div className="text-slate-500">{pem?.name ?? '-'}</div>
                      {stu?.studentInfo && (
                        <div className="text-[11px] text-slate-500 line-clamp-1">
                          {stu.studentInfo}
                        </div>
                      )}
                    </div>
                  );
                },
              },
              {
                key: 'status',
                header: 'Status',
                render: (p) => (
                  <StatusBadge status={p.active ? 'aktif' : 'nonaktif'} size="xs" />
                ),
              },
              {
                key: 'aksi',
                header: 'Aksi',
                align: 'right',
                render: (p) => (
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(p)}
                      aria-label="Edit penempatan"
                      className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => togglePlacementActive(p.id)}
                      aria-label="Ubah status penempatan"
                      className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100"
                    >
                      <Power className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(p)}
                      aria-label="Hapus penempatan"
                      className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-slate-600 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ),
              },
            ]}
            renderMobileCard={(p) => {
              const stu = users.find((u) => u.id === p.studentId);
              const loc = locations.find((l) => l.id === p.locationId);
              const pem = users.find((u) => u.id === p.pembimbingId);
              return (
                <div className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200/70 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">{stu?.name ?? '-'}</p>
                      <p className="text-xs font-medium text-brand-700 truncate">
                        {stu?.schoolOrigin ?? 'Sekolah Mitra'} {stu?.kelas ? `· ${stu.kelas}` : ''}
                      </p>
                      <p className="text-xs text-slate-600 truncate">{loc?.name ?? '-'}</p>
                      <p className="text-xs text-slate-500 truncate">Pembimbing: {pem?.name ?? '-'}</p>
                    </div>
                    <StatusBadge status={p.active ? 'aktif' : 'nonaktif'} size="xs" />
                  </div>
                  {stu?.studentInfo && (
                    <p className="text-xs text-slate-600 bg-slate-50 rounded-xl px-3 py-2 line-clamp-2">
                      {stu.studentInfo}
                    </p>
                  )}
                  <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => openEdit(p)}
                      className="min-h-[44px] px-3 rounded-xl border border-slate-200 text-xs font-semibold"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => togglePlacementActive(p.id)}
                      className="min-h-[44px] px-3 rounded-xl border border-slate-200 text-xs font-semibold"
                    >
                      {p.active ? 'Nonaktifkan' : 'Aktifkan'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(p)}
                      className="min-h-[44px] px-3 rounded-xl border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-700"
                    >
                      Hapus
                    </button>
                  </div>
                </div>
              );
            }}
          />
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-600 tabular-nums">
              Halaman {safePage} dari {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 bg-white text-xs font-semibold disabled:opacity-40"
              >
                Sebelumnya
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 bg-white text-xs font-semibold disabled:opacity-40"
              >
                Berikutnya
              </button>
            </div>
          </div>
        )}
      </main>

      <BottomSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editId ? 'Edit Penempatan PKL' : 'Tambah Penempatan PKL'}
      >
        <form onSubmit={handleSave} className="space-y-3.5">
          <div>
            <label htmlFor="plc-stu" className="block text-xs font-semibold text-slate-700 mb-1">
              Siswa
            </label>
            <select
              id="plc-stu"
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              className="w-full min-h-[48px] px-3 rounded-xl border border-slate-200 text-sm bg-white"
            >
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.nis})
                </option>
              ))}
            </select>
            {errors.studentId && <p className="text-xs text-rose-600 mt-1">{errors.studentId}</p>}
          </div>

          <div>
            <label htmlFor="plc-loc" className="block text-xs font-semibold text-slate-700 mb-1">
              Unit Kerja
            </label>
            <select
              id="plc-loc"
              value={locationId}
              onChange={(e) => setLocationId(e.target.value)}
              className="w-full min-h-[48px] px-3 rounded-xl border border-slate-200 text-sm bg-white"
            >
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="plc-pem" className="block text-xs font-semibold text-slate-700 mb-1">
              Pembimbing
            </label>
            <select
              id="plc-pem"
              value={pembimbingId}
              onChange={(e) => setPembimbingId(e.target.value)}
              className="w-full min-h-[48px] px-3 rounded-xl border border-slate-200 text-sm bg-white"
            >
              {supervisors.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="plc-start" className="block text-xs font-semibold text-slate-700 mb-1">
                Tanggal Mulai
              </label>
              <input
                id="plc-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full min-h-[48px] px-3 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label htmlFor="plc-end" className="block text-xs font-semibold text-slate-700 mb-1">
                Tanggal Selesai
              </label>
              <input
                id="plc-end"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full min-h-[48px] px-3 rounded-xl border border-slate-200 text-sm"
              />
            </div>
          </div>
          {errors.date && <p className="text-xs text-rose-600">{errors.date}</p>}

          <button
            type="submit"
            className="w-full min-h-[48px] rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-bold"
          >
            Simpan Penempatan
          </button>
        </form>
      </BottomSheet>

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deletePlacement(deleteTarget.id);
        }}
        title="Hapus Penempatan?"
        description="Data penempatan siswa pada unit kerja ini akan dihapus."
        confirmLabel="Ya, Hapus"
      />
    </div>
  );
}

// ANGKATAN
export function AdminAngkatan({
  onOpenNotifications,
  onOpenProfile,
}: {
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
}) {
  const {
    cohorts,
    saveCohort,
    toggleCohortStatus,
    deleteCohort,
    schoolSchedules,
    saveSchoolSchedule,
    deleteSchoolSchedule,
  } = useApp();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'aktif' | 'arsip'>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [academicYear, setAcademicYear] = useState('2026/2027');
  const [startDate, setStartDate] = useState('2026-09-01');
  const [endDate, setEndDate] = useState('2027-02-28');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [deleteTarget, setDeleteTarget] = useState<Cohort | null>(null);

  const [scheduleFormOpen, setScheduleFormOpen] = useState(false);
  const [scheduleEditId, setScheduleEditId] = useState<string | undefined>(undefined);
  const [schoolName, setSchoolName] = useState('');
  const [wave, setWave] = useState('1');
  const [scheduleStart, setScheduleStart] = useState('2026-12-07');
  const [scheduleEnd, setScheduleEnd] = useState('2027-04-07');
  const [scheduleStatus, setScheduleStatus] = useState<SchoolSchedule['status']>('aktif');
  const [scheduleNotes, setScheduleNotes] = useState('');
  const [scheduleAliases, setScheduleAliases] = useState('');
  const [scheduleErrors, setScheduleErrors] = useState<Record<string, string>>({});
  const [scheduleDeleteTarget, setScheduleDeleteTarget] = useState<SchoolSchedule | null>(null);

  const sortedSchedules = useMemo(
    () =>
      [...schoolSchedules].sort(
        (a, b) => a.wave - b.wave || a.schoolName.localeCompare(b.schoolName)
      ),
    [schoolSchedules]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return cohorts.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!q) return true;
      return c.name.toLowerCase().includes(q) || c.academicYear.toLowerCase().includes(q);
    });
  }, [cohorts, query, statusFilter]);

  const openAdd = () => {
    setEditId(undefined);
    setName('');
    setAcademicYear('2026/2027');
    setStartDate('2026-09-01');
    setEndDate('2027-02-28');
    setErrors({});
    setFormOpen(true);
  };

  const openEdit = (c: Cohort) => {
    setEditId(c.id);
    setName(c.name);
    setAcademicYear(c.academicYear);
    setStartDate(c.startDate);
    setEndDate(c.endDate);
    setErrors({});
    setFormOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const nextErr: Record<string, string> = {};
    if (name.trim().length < 4) nextErr.name = 'Nama angkatan minimal 4 karakter.';
    if (!academicYear.trim()) nextErr.academicYear = 'Tahun ajaran wajib diisi.';
    if (!startDate || !endDate || endDate < startDate) {
      nextErr.date = 'Tanggal selesai tidak valid.';
    }
    if (Object.keys(nextErr).length > 0) {
      setErrors(nextErr);
      return;
    }
    const existing = editId ? cohorts.find((c) => c.id === editId) : undefined;
    saveCohort({
      id: editId,
      name: name.trim(),
      academicYear: academicYear.trim(),
      startDate,
      endDate,
      status: existing?.status ?? 'aktif',
    });
    setFormOpen(false);
  };

  const openAddSchedule = () => {
    setScheduleEditId(undefined);
    setSchoolName('');
    setWave('1');
    setScheduleStart('2026-12-07');
    setScheduleEnd('2027-04-07');
    setScheduleStatus('aktif');
    setScheduleNotes('');
    setScheduleAliases('');
    setScheduleErrors({});
    setScheduleFormOpen(true);
  };

  const openEditSchedule = (schedule: SchoolSchedule) => {
    setScheduleEditId(schedule.id);
    setSchoolName(schedule.schoolName);
    setWave(String(schedule.wave));
    setScheduleStart(schedule.startDate);
    setScheduleEnd(schedule.endDate);
    setScheduleStatus(schedule.status);
    setScheduleNotes(schedule.notes ?? '');
    setScheduleAliases(schedule.aliases.join(', '));
    setScheduleErrors({});
    setScheduleFormOpen(true);
  };

  const handleSaveSchedule = (e: React.FormEvent) => {
    e.preventDefault();
    const nextErr: Record<string, string> = {};
    if (schoolName.trim().length < 3) nextErr.schoolName = 'Nama sekolah minimal 3 karakter.';
    if (!scheduleStart || !scheduleEnd || scheduleEnd < scheduleStart) {
      nextErr.date = 'Tanggal selesai tidak valid.';
    }
    if (Object.keys(nextErr).length > 0) {
      setScheduleErrors(nextErr);
      return;
    }
    saveSchoolSchedule({
      id: scheduleEditId,
      schoolName: schoolName.trim(),
      wave: Number(wave) || 1,
      startDate: scheduleStart,
      endDate: scheduleEnd,
      status: scheduleStatus,
      notes: scheduleNotes.trim() || undefined,
      aliases: scheduleAliases
        .split(',')
        .map((alias) => alias.trim())
        .filter(Boolean),
    });
    setScheduleFormOpen(false);
  };

  return (
    <div className="min-h-dvh pb-floating-nav">
      <TopHeader
        title="Kelola Angkatan"
        subtitle="Periode pelaksanaan PKL Kampus Universitas Mayasari Bakti"
        onOpenNotifications={onOpenNotifications}
        onOpenProfile={onOpenProfile}
      />

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                aria-label="Cari angkatan"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari angkatan atau tahun ajaran..."
                className="w-full min-h-[48px] pl-10 pr-4 rounded-xl bg-white border border-slate-200 text-sm"
              />
            </div>
            <select
              aria-label="Filter status angkatan"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'aktif' | 'arsip')}
              className="min-h-[48px] px-3.5 rounded-xl bg-white border border-slate-200 text-sm font-semibold"
            >
              <option value="all">Semua Status</option>
              <option value="aktif">Aktif</option>
              <option value="arsip">Arsip</option>
            </select>
          </div>

          <button
            type="button"
            onClick={openAdd}
            className="min-h-[48px] px-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Angkatan</span>
          </button>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={GraduationCap}
            title="Tidak Ada Angkatan"
            description="Tambahkan periode angkatan PKL baru."
            actionLabel="Tambah Angkatan"
            onAction={openAdd}
          />
        ) : (
          <div className="space-y-3">
            {filtered.map((c) => (
              <div
                key={c.id}
                className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm sm:text-base font-bold text-slate-900">{c.name}</h3>
                    <StatusBadge status={c.status} size="xs" />
                  </div>
                  <p className="text-xs text-slate-500 mt-1 tabular-nums">
                    Tahun Ajaran {c.academicYear} · {formatIndonesianDate(c.startDate)} –{' '}
                    {formatIndonesianDate(c.endDate)}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEdit(c)}
                    className="min-h-[44px] px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleCohortStatus(c.id)}
                    className="min-h-[44px] px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700"
                  >
                    {c.status === 'aktif' ? 'Arsipkan' : 'Aktifkan'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(c)}
                    className="min-h-[44px] px-3 rounded-xl border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-700"
                  >
                    Hapus
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <section className="bg-white rounded-2xl shadow-xs border border-slate-200/70 p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 inline-flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-brand-600" aria-hidden="true" />
                Jadwal PKL per Sekolah
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Tanggal mulai dan selesai PKL bisa berbeda untuk setiap sekolah dan gelombang.
              </p>
            </div>
            <button
              type="button"
              onClick={openAddSchedule}
              className="min-h-[44px] px-3.5 rounded-xl border border-brand-200 bg-brand-50 text-brand-700 text-xs font-semibold inline-flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Tambah Jadwal
            </button>
          </div>

          {sortedSchedules.length === 0 ? (
            <p className="text-xs text-slate-500">Belum ada jadwal sekolah yang tercatat.</p>
          ) : (
            <div className="space-y-3">
              {sortedSchedules.map((schedule) => (
                <div
                  key={schedule.id}
                  className="rounded-xl border border-slate-200/80 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-bold uppercase tracking-wide text-brand-700 bg-brand-50 border border-brand-100 rounded-full px-2 py-0.5">
                        Gelombang {schedule.wave}
                      </span>
                      <h3 className="text-sm font-bold text-slate-900">{schedule.schoolName}</h3>
                      <StatusBadge status={schedule.status} size="xs" />
                    </div>
                    <p className="text-xs text-slate-500 mt-1 tabular-nums">
                      {formatIndonesianDate(schedule.startDate)} –{' '}
                      {formatIndonesianDate(schedule.endDate)}
                    </p>
                    {schedule.notes && (
                      <p className="text-xs text-slate-500 mt-0.5">{schedule.notes}</p>
                    )}
                    {schedule.aliases.length > 0 && (
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Alias: {schedule.aliases.join(', ')}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditSchedule(schedule)}
                      className="min-h-[44px] px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setScheduleDeleteTarget(schedule)}
                      className="min-h-[44px] px-3 rounded-xl border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-700"
                    >
                      Hapus
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      <BottomSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editId ? 'Edit Angkatan' : 'Tambah Angkatan Baru'}
      >
        <form onSubmit={handleSave} className="space-y-3.5">
          <div>
            <label htmlFor="coh-name" className="block text-xs font-semibold text-slate-700 mb-1">
              Nama Angkatan / Gelombang
            </label>
            <input
              id="coh-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: PKL Gelombang 2 — 2026/2027"
              className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm"
            />
            {errors.name && <p className="text-xs text-rose-600 mt-1">{errors.name}</p>}
          </div>
          <div>
            <label htmlFor="coh-year" className="block text-xs font-semibold text-slate-700 mb-1">
              Tahun Ajaran
            </label>
            <input
              id="coh-year"
              type="text"
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="coh-start" className="block text-xs font-semibold text-slate-700 mb-1">
                Mulai
              </label>
              <input
                id="coh-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full min-h-[48px] px-3 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label htmlFor="coh-end" className="block text-xs font-semibold text-slate-700 mb-1">
                Selesai
              </label>
              <input
                id="coh-end"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full min-h-[48px] px-3 rounded-xl border border-slate-200 text-sm"
              />
            </div>
          </div>
          {errors.date && <p className="text-xs text-rose-600">{errors.date}</p>}
          <button
            type="submit"
            className="w-full min-h-[48px] rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-bold"
          >
            Simpan Angkatan
          </button>
        </form>
      </BottomSheet>

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteCohort(deleteTarget.id);
        }}
        title="Hapus Angkatan?"
        description={`Angkatan ${deleteTarget?.name ?? ''} akan dihapus dari daftar.`}
        confirmLabel="Ya, Hapus"
      />

      <BottomSheet
        open={scheduleFormOpen}
        onClose={() => setScheduleFormOpen(false)}
        title={scheduleEditId ? 'Edit Jadwal Sekolah' : 'Tambah Jadwal Sekolah'}
      >
        <form onSubmit={handleSaveSchedule} className="space-y-3.5">
          <div>
            <label
              htmlFor="sch-school"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Nama Sekolah
            </label>
            <input
              id="sch-school"
              type="text"
              value={schoolName}
              onChange={(e) => setSchoolName(e.target.value)}
              placeholder="Contoh: SMK Negeri 4 Tasikmalaya"
              className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm"
            />
            {scheduleErrors.schoolName && (
              <p className="text-xs text-rose-600 mt-1">{scheduleErrors.schoolName}</p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="sch-wave"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Gelombang
              </label>
              <select
                id="sch-wave"
                value={wave}
                onChange={(e) => setWave(e.target.value)}
                className="w-full min-h-[48px] px-3 rounded-xl border border-slate-200 text-sm"
              >
                <option value="1">Gelombang 1</option>
                <option value="2">Gelombang 2</option>
                <option value="3">Gelombang 3</option>
                <option value="4">Gelombang 4</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="sch-status"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Status
              </label>
              <select
                id="sch-status"
                value={scheduleStatus}
                onChange={(e) => setScheduleStatus(e.target.value as SchoolSchedule['status'])}
                className="w-full min-h-[48px] px-3 rounded-xl border border-slate-200 text-sm"
              >
                <option value="aktif">Aktif</option>
                <option value="selesai">Selesai</option>
                <option value="arsip">Arsip</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="sch-start"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Mulai
              </label>
              <input
                id="sch-start"
                type="date"
                value={scheduleStart}
                onChange={(e) => setScheduleStart(e.target.value)}
                className="w-full min-h-[48px] px-3 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="sch-end"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Selesai
              </label>
              <input
                id="sch-end"
                type="date"
                value={scheduleEnd}
                onChange={(e) => setScheduleEnd(e.target.value)}
                className="w-full min-h-[48px] px-3 rounded-xl border border-slate-200 text-sm"
              />
            </div>
          </div>
          {scheduleErrors.date && <p className="text-xs text-rose-600">{scheduleErrors.date}</p>}
          <div>
            <label
              htmlFor="sch-notes"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Catatan
            </label>
            <input
              id="sch-notes"
              type="text"
              value={scheduleNotes}
              onChange={(e) => setScheduleNotes(e.target.value)}
              placeholder="Opsional, misal: gelombang pagi"
              className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="sch-aliases"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Alias Nama Sekolah (pisahkan dengan koma)
            </label>
            <input
              id="sch-aliases"
              type="text"
              value={scheduleAliases}
              onChange={(e) => setScheduleAliases(e.target.value)}
              placeholder="SMK Negeri 4 Tasikmalaya, SMKN 4"
              className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Dipakai agar variasi nama sekolah pada data siswa tetap terhubung ke jadwal ini.
            </p>
          </div>
          <button
            type="submit"
            className="w-full min-h-[48px] rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-bold"
          >
            Simpan Jadwal
          </button>
        </form>
      </BottomSheet>

      <Dialog
        open={Boolean(scheduleDeleteTarget)}
        onClose={() => setScheduleDeleteTarget(null)}
        onConfirm={() => {
          if (scheduleDeleteTarget) deleteSchoolSchedule(scheduleDeleteTarget.id);
        }}
        title="Hapus Jadwal Sekolah?"
        description={`Jadwal PKL ${scheduleDeleteTarget?.schoolName ?? ''} akan dihapus dari daftar.`}
        confirmLabel="Ya, Hapus"
      />
    </div>
  );
}

// HARI LIBUR

const HOLIDAY_TYPE_LABEL: Record<Holiday['type'], string> = {
  nasional: 'Nasional',
  kampus: 'Kampus',
  unit: 'Unit Kerja',
};

const HOLIDAY_TYPE_BADGE: Record<Holiday['type'], string> = {
  nasional: 'bg-rose-50 text-rose-700 border-rose-200',
  kampus: 'bg-brand-50 text-brand-700 border-brand-200',
  unit: 'bg-amber-50 text-amber-700 border-amber-200',
};

type HolidayDateMode = 'single' | 'range';

// In range mode, rangeLength is end offset from start, so the inclusive
// day count is rangeLength + 1: "+3 Hari" spans exactly 3 calendar days.
const HOLIDAY_SHORTCUTS: { label: string; offset: number; rangeLength: number }[] = [
  { label: 'Hari Ini', offset: 0, rangeLength: 0 },
  { label: 'Besok', offset: 1, rangeLength: 0 },
  { label: '+3 Hari', offset: 0, rangeLength: 2 },
  { label: '+1 Minggu', offset: 0, rangeLength: 6 },
];

export function AdminHariLibur({
  onOpenNotifications,
  onOpenProfile,
}: {
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
}) {
  const { holidays, saveHoliday, deleteHoliday, todayIso } = useApp();
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | Holiday['type']>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | undefined>(undefined);
  const [dateMode, setDateMode] = useState<HolidayDateMode>('single');
  const [date, setDate] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState<Holiday['type']>('nasional');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [deleteTarget, setDeleteTarget] = useState<{
    description: string;
    ids: string[];
  } | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return holidays
      .filter((h) => {
        if (typeFilter !== 'all' && h.type !== typeFilter) return false;
        if (!q) return true;
        return h.name.toLowerCase().includes(q) || h.date.includes(q);
      })
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [holidays, query, typeFilter]);

  const groups = useMemo(() => groupConsecutiveHolidays(filtered), [filtered]);

  const rangeDays =
    dateMode === 'range' ? countRangeDays(startDate, endDate) : null;
  const previewText = (() => {
    if (dateMode === 'single') {
      return date
        ? `Total: 1 hari libur (${formatIndonesianDate(date, true)})`
        : null;
    }
    if (!startDate || !endDate) return null;
    if (rangeDays === null) return null;
    return `Total: ${rangeDays} hari libur (${formatIndonesianDate(startDate, true)} – ${formatIndonesianDate(endDate, true)})`;
  })();

  const openAdd = () => {
    setEditId(undefined);
    setDateMode('single');
    setDate(todayIso);
    setStartDate(todayIso);
    setEndDate(todayIso);
    setName('');
    setType('nasional');
    setErrors({});
    setFormOpen(true);
  };

  const openEdit = (h: Holiday) => {
    setEditId(h.id);
    setDateMode('single');
    setDate(h.date);
    setStartDate(h.date);
    setEndDate(h.date);
    setName(h.name);
    setType(h.type);
    setErrors({});
    setFormOpen(true);
  };

  const applyShortcut = (offset: number, rangeLength: number) => {
    setErrors({});
    if (dateMode === 'single') {
      setDate(addDaysIso(todayIso, offset));
    } else {
      const start = addDaysIso(todayIso, offset);
      setStartDate(start);
      setEndDate(addDaysIso(start, rangeLength));
    }
  };

  const [savingHoliday, setSavingHoliday] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingHoliday) return;
    const nextErr: Record<string, string> = {};
    if (dateMode === 'single') {
      if (!date) nextErr.date = 'Tanggal wajib dipilih.';
    } else {
      if (!startDate) nextErr.startDate = 'Tanggal Mulai wajib dipilih.';
      if (!endDate) nextErr.endDate = 'Tanggal Selesai wajib dipilih.';
      if (startDate && endDate) {
        const days = countRangeDays(startDate, endDate);
        if (days === null) {
          nextErr.endDate = 'Tanggal Selesai harus setelah atau sama dengan Tanggal Mulai.';
        } else if (days > MAX_HOLIDAY_RANGE_DAYS) {
          nextErr.endDate = `Rentang hari libur maksimal ${MAX_HOLIDAY_RANGE_DAYS} hari.`;
        }
      }
    }
    if (name.trim().length < 3) nextErr.name = 'Nama hari libur minimal 3 karakter.';
    if (Object.keys(nextErr).length > 0) {
      setErrors(nextErr);
      return;
    }
    setSavingHoliday(true);
    try {
      const ok =
        dateMode === 'range' && !editId
          ? await saveHoliday({
              date: startDate,
              endDate,
              name: name.trim(),
              type,
            })
          : await saveHoliday({ id: editId, date, name: name.trim(), type });
      if (ok) setFormOpen(false);
    } finally {
      setSavingHoliday(false);
    }
  };

  return (
    <div className="min-h-dvh pb-floating-nav">
      <TopHeader
        title="Hari Libur"
        subtitle="Daftar hari libur nasional, kampus, dan unit kerja"
        onOpenNotifications={onOpenNotifications}
        onOpenProfile={onOpenProfile}
      />

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                aria-label="Cari hari libur"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari keterangan hari libur..."
                className="w-full min-h-[48px] pl-10 pr-4 rounded-xl bg-white border border-slate-200 text-sm"
              />
            </div>
            <select
              aria-label="Filter jenis hari libur"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | Holiday['type'])}
              className="min-h-[48px] px-3.5 rounded-xl bg-white border border-slate-200 text-sm font-semibold"
            >
              <option value="all">Semua Jenis</option>
              <option value="nasional">Nasional</option>
              <option value="kampus">Kampus</option>
              <option value="unit">Unit Kerja</option>
            </select>
          </div>

          <button
            type="button"
            onClick={openAdd}
            className="min-h-[48px] px-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Hari Libur</span>
          </button>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={CalendarDays}
            title="Belum Ada Hari Libur"
            description="Tambahkan jadwal libur agar absensi otomatis menyesuaikan kalender PKL."
            actionLabel="Tambah Hari Libur"
            onAction={openAdd}
          />
        ) : (
          <div className="space-y-2.5">
            {groups.map((group) => {
              const only = group.rows.length === 1 ? group.rows[0] : null;
              return (
                <div
                  key={group.key}
                  className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200/70 space-y-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 break-words">{group.name}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {only
                          ? formatIndonesianDate(only.date)
                          : `${formatIndonesianDate(group.startDate)} – ${formatIndonesianDate(group.endDate)} · ${group.rows.length} hari`}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 text-[10px] font-bold px-2 py-1 rounded-full border ${HOLIDAY_TYPE_BADGE[group.type]}`}
                    >
                      {HOLIDAY_TYPE_LABEL[group.type]}
                    </span>
                  </div>

                  {only ? (
                    <div className="flex items-center gap-1.5 justify-end">
                      <button
                        type="button"
                        onClick={() => openEdit(only)}
                        aria-label={`Edit ${only.name}`}
                        className="min-w-[44px] min-h-[44px] rounded-xl border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteTarget({
                            description: `Hari libur "${only.name}" pada ${formatIndonesianDate(only.date)} akan dihapus.`,
                            ids: [only.id],
                          })
                        }
                        aria-label={`Hapus ${only.name}`}
                        className="min-w-[44px] min-h-[44px] rounded-xl border border-rose-200 bg-rose-50 flex items-center justify-center text-rose-700"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center gap-1.5 justify-end">
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget({
                              description: `"${group.name}" (${formatIndonesianDate(group.startDate)} – ${formatIndonesianDate(group.endDate)}) akan dihapus semuanya (${group.rows.length} hari libur).`,
                              ids: group.rows.map((r) => r.id),
                            })
                          }
                          className="min-h-[44px] px-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <Trash2 className="w-4 h-4" />
                          <span>Hapus Rentang ({group.rows.length})</span>
                        </button>
                      </div>
                      <details className="rounded-xl border border-slate-200/80 bg-slate-50/60">
                        <summary className="cursor-pointer select-none px-3 py-3 min-h-[44px] flex items-center text-xs font-semibold text-slate-600">
                          Lihat / edit per tanggal ({group.rows.length})
                        </summary>
                        <ul className="px-3 pb-2 space-y-1">
                          {group.rows.map((r) => (
                            <li
                              key={r.id}
                              className="flex items-center justify-between gap-2 rounded-lg bg-white border border-slate-200/70 px-2.5 py-1.5"
                            >
                              <span className="text-xs text-slate-700">
                                {formatIndonesianDate(r.date)}
                              </span>
                              <span className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEdit(r)}
                                  aria-label={`Edit ${r.name} ${r.date}`}
                                  className="min-w-[44px] min-h-[44px] rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeleteTarget({
                                      description: `Hari libur "${r.name}" pada ${formatIndonesianDate(r.date)} akan dihapus.`,
                                      ids: [r.id],
                                    })
                                  }
                                  aria-label={`Hapus ${r.name} ${r.date}`}
                                  className="min-w-[44px] min-h-[44px] rounded-lg border border-rose-200 bg-rose-50 flex items-center justify-center text-rose-700"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </span>
                            </li>
                          ))}
                        </ul>
                      </details>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </main>

      <BottomSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editId ? 'Edit Hari Libur' : 'Tambah Hari Libur'}
      >
        <form onSubmit={handleSave} className="space-y-3.5 pb-safe">
          {!editId && (
            <div>
              <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                Mode Tanggal
              </span>
              <div
                role="group"
                aria-label="Mode tanggal hari libur"
                className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1"
              >
                {(
                  [
                    { id: 'single', label: '1 Hari' },
                    { id: 'range', label: 'Rentang Tanggal' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={dateMode === opt.id}
                    onClick={() => {
                      setDateMode(opt.id);
                      setErrors({});
                      if (opt.id === 'range') {
                        setStartDate(date || todayIso);
                        setEndDate(endDate && date && endDate >= date ? endDate : date || todayIso);
                      } else {
                        setDate(startDate || todayIso);
                      }
                    }}
                    className={`min-h-[44px] rounded-lg text-xs sm:text-sm font-semibold transition-colors ${
                      dateMode === opt.id
                        ? 'bg-white text-brand-700 shadow-xs border border-brand-200'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <div className="flex flex-wrap gap-1.5 mb-2" aria-label="Pintasan tanggal">
              {HOLIDAY_SHORTCUTS.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => applyShortcut(s.offset, s.rangeLength)}
                  className="min-h-[44px] px-3.5 rounded-full border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700"
                >
                  {s.label}
                </button>
              ))}
            </div>
            {dateMode === 'single' || editId ? (
              <>
                <label htmlFor="hol-date" className="block text-xs font-semibold text-slate-700 mb-1">
                  Tanggal
                </label>
                <input
                  id="hol-date"
                  type="date"
                  value={date}
                  aria-invalid={Boolean(errors.date)}
                  aria-describedby={errors.date ? 'hol-date-error' : undefined}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-base"
                />
                {errors.date && (
                  <p id="hol-date-error" className="text-xs text-rose-600 mt-1">
                    {errors.date}
                  </p>
                )}
              </>
            ) : (
              <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2.5">
                <div className="min-w-0">
                  <label htmlFor="hol-start-date" className="block text-xs font-semibold text-slate-700 mb-1">
                    Tanggal Mulai
                  </label>
                  <input
                    id="hol-start-date"
                    type="date"
                    value={startDate}
                    aria-invalid={Boolean(errors.startDate)}
                    aria-describedby={errors.startDate ? 'hol-start-date-error' : undefined}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full min-w-0 min-h-[48px] px-3 rounded-xl border border-slate-200 text-base"
                  />
                  {errors.startDate && (
                    <p id="hol-start-date-error" className="text-xs text-rose-600 mt-1">
                      {errors.startDate}
                    </p>
                  )}
                </div>
                <div className="min-w-0">
                  <label htmlFor="hol-end-date" className="block text-xs font-semibold text-slate-700 mb-1">
                    Tanggal Selesai
                  </label>
                  <input
                    id="hol-end-date"
                    type="date"
                    value={endDate}
                    min={startDate || undefined}
                    aria-invalid={Boolean(errors.endDate)}
                    aria-describedby={errors.endDate ? 'hol-end-date-error' : undefined}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full min-w-0 min-h-[48px] px-3 rounded-xl border border-slate-200 text-base"
                  />
                  {errors.endDate && (
                    <p id="hol-end-date-error" className="text-xs text-rose-600 mt-1">
                      {errors.endDate}
                    </p>
                  )}
                </div>
              </div>
            )}
            {previewText && (
              <p aria-live="polite" className="text-xs font-medium text-brand-700 mt-1.5">
                {previewText}
              </p>
            )}
            {dateMode === 'range' && !editId && rangeDays !== null && rangeDays > MAX_HOLIDAY_RANGE_DAYS && (
              <p className="text-xs text-rose-600 mt-1">
                Rentang melebihi maksimal {MAX_HOLIDAY_RANGE_DAYS} hari.
              </p>
            )}
          </div>
          <div>
            <label htmlFor="hol-name" className="block text-xs font-semibold text-slate-700 mb-1">
              Keterangan Hari Libur
            </label>
            <input
              id="hol-name"
              type="text"
              value={name}
              placeholder="Cth: Cuti Bersama Tahun Baru"
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'hol-name-error' : undefined}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-base"
            />
            {errors.name && (
              <p id="hol-name-error" className="text-xs text-rose-600 mt-1">
                {errors.name}
              </p>
            )}
          </div>
          <div>
            <label htmlFor="hol-type" className="block text-xs font-semibold text-slate-700 mb-1">
              Jenis Libur
            </label>
            <select
              id="hol-type"
              value={type}
              onChange={(e) => setType(e.target.value as Holiday['type'])}
              className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-base bg-white"
            >
              <option value="nasional">Nasional</option>
              <option value="kampus">Kampus</option>
              <option value="unit">Unit Kerja</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={savingHoliday}
            aria-disabled={savingHoliday}
            className="w-full min-h-[48px] rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white text-sm font-bold"
          >
            {savingHoliday
              ? 'Menyimpan…'
              : editId
              ? 'Perbarui Hari Libur'
              : dateMode === 'range'
              ? `Simpan ${rangeDays ?? ''} Hari Libur`.replace('  ', ' ')
              : 'Simpan Hari Libur'}
          </button>
        </form>
      </BottomSheet>

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) void deleteHoliday(deleteTarget.ids);
        }}
        title="Hapus Hari Libur?"
        description={deleteTarget?.description ?? ''}
        confirmLabel={
          deleteTarget && deleteTarget.ids.length > 1
            ? `Ya, Hapus ${deleteTarget.ids.length} Hari`
            : 'Ya, Hapus'
        }
      />
    </div>
  );
}
