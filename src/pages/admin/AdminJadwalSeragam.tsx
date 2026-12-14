import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  Coffee,
  GraduationCap,
  Pencil,
  Plus,
  Save,
  Search,
  Shirt,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.js';
import { INITIAL_DAILY_UNIFORMS } from '../../data/mockData.js';
import type { DailyUniform, SchoolSchedule } from '../../types/absenku.js';
import { formatIndonesianDate } from '../../utils/attendanceLogic.js';
import {
  calculateScheduleDuration,
  getSchedulePeriodStatus,
  getWaveLabel,
} from '../../utils/schoolSchedule.js';
import { TopHeader } from '../../components/layout/TopHeader.js';
import { BottomSheet } from '../../components/ui/BottomSheet.js';
import { Dialog } from '../../components/ui/Dialog.js';
import { ResponsiveTable } from '../../components/ui/ResponsiveTable.js';
import { EmptyState } from '../../components/ui/StateViews.js';
import { StatusBadge } from '../../components/ui/StatusBadge.js';

type UniformDraft = DailyUniform;

export function AdminJadwalSeragam({
  onOpenNotifications,
  onOpenProfile,
}: {
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
}) {
  const {
    schoolSchedules,
    saveSchoolSchedule,
    deleteSchoolSchedule,
    dailyUniforms,
    updateDailyUniforms,
    settings,
    updateSettings,
    hasPermission,
    todayIso,
  } = useApp();

  const canManageSchedule = hasPermission('admin-angkatan');
  const canManageUniforms = hasPermission('admin-pengaturan');

  const [query, setQuery] = useState('');

  // School schedule form state
  const [scheduleFormOpen, setScheduleFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | undefined>(undefined);
  const [schoolName, setSchoolName] = useState('');
  const [wave, setWave] = useState('1');
  const [startDate, setStartDate] = useState('2026-12-07');
  const [endDate, setEndDate] = useState('2027-04-07');
  const [notes, setNotes] = useState('');
  const [aliases, setAliases] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SchoolSchedule | null>(null);

  // Work hours & uniform state
  const [workStart, setWorkStart] = useState(settings.defaultWorkStart);
  const [workEnd, setWorkEnd] = useState(settings.defaultWorkEnd);
  const [breakStart, setBreakStart] = useState(settings.breakStart || '12:00');
  const [breakEnd, setBreakEnd] = useState(settings.breakEnd || '13:00');
  const [workRulesText, setWorkRulesText] = useState((settings.workRules ?? []).join('\n'));
  const [uniformDrafts, setUniformDrafts] = useState<UniformDraft[]>(() =>
    (dailyUniforms.length > 0 ? dailyUniforms : INITIAL_DAILY_UNIFORMS).map((item) => ({
      ...item,
    }))
  );
  const [savingUniforms, setSavingUniforms] = useState(false);

  useEffect(() => {
    setWorkStart(settings.defaultWorkStart);
    setWorkEnd(settings.defaultWorkEnd);
    setBreakStart(settings.breakStart || '12:00');
    setBreakEnd(settings.breakEnd || '13:00');
    setWorkRulesText((settings.workRules ?? []).join('\n'));
  }, [settings]);

  useEffect(() => {
    const source = dailyUniforms.length > 0 ? dailyUniforms : INITIAL_DAILY_UNIFORMS;
    setUniformDrafts(source.map((item) => ({ ...item })));
  }, [dailyUniforms]);

  const filteredSchedules = useMemo(() => {
    const q = query.trim().toLowerCase();
    const sorted = [...schoolSchedules].sort(
      (a, b) => a.wave - b.wave || a.schoolName.localeCompare(b.schoolName)
    );
    if (!q) return sorted;
    return sorted.filter(
      (schedule) =>
        schedule.schoolName.toLowerCase().includes(q) ||
        `gelombang ${schedule.wave}`.includes(q) ||
        (schedule.notes ?? '').toLowerCase().includes(q) ||
        schedule.aliases.some((alias) => alias.toLowerCase().includes(q))
    );
  }, [schoolSchedules, query]);

  const openAdd = () => {
    setEditId(undefined);
    setSchoolName('');
    setWave('1');
    setStartDate('2026-12-07');
    setEndDate('2027-04-07');
    setNotes('');
    setAliases('');
    setErrors({});
    setScheduleFormOpen(true);
  };

  const openEdit = (schedule: SchoolSchedule) => {
    setEditId(schedule.id);
    setSchoolName(schedule.schoolName);
    setWave(String(schedule.wave));
    setStartDate(schedule.startDate);
    setEndDate(schedule.endDate);
    setNotes(schedule.notes ?? '');
    setAliases(schedule.aliases.join(', '));
    setErrors({});
    setScheduleFormOpen(true);
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (schoolName.trim().length < 3) nextErrors.schoolName = 'Nama sekolah minimal 3 karakter.';
    if (!startDate || !endDate) nextErrors.date = 'Tanggal masuk dan selesai wajib diisi.';
    else if (endDate < startDate) nextErrors.date = 'Tanggal selesai harus setelah tanggal masuk.';
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    const existing = editId ? schoolSchedules.find((item) => item.id === editId) : undefined;
    setSavingSchedule(true);
    try {
      await saveSchoolSchedule({
        id: editId,
        schoolName: schoolName.trim(),
        wave: Number(wave) || 1,
        startDate,
        endDate,
        status: existing?.status ?? 'aktif',
        notes: notes.trim() || undefined,
        aliases: aliases
          .split(',')
          .map((alias) => alias.trim())
          .filter(Boolean),
      });
      setScheduleFormOpen(false);
    } finally {
      setSavingSchedule(false);
    }
  };

  const updateUniformDraft = (
    dayOfWeek: number,
    field: 'uniform' | 'notes',
    value: string
  ) => {
    setUniformDrafts((prev) =>
      prev.map((draft) =>
        draft.dayOfWeek === dayOfWeek ? { ...draft, [field]: value } : draft
      )
    );
  };

  const handleSaveUniforms = async (e: React.FormEvent) => {
    e.preventDefault();
    const workRules = workRulesText
      .split('\n')
      .map((rule) => rule.trim())
      .filter(Boolean);
    setSavingUniforms(true);
    try {
      await updateSettings({
        ...settings,
        defaultWorkStart: workStart,
        defaultWorkEnd: workEnd,
        breakStart,
        breakEnd,
        workRules,
      });
      await updateDailyUniforms(
        uniformDrafts
          .filter((draft) => draft.uniform.trim().length > 0)
          .map((draft) => ({
            id: draft.id,
            dayOfWeek: draft.dayOfWeek,
            label: draft.label,
            uniform: draft.uniform,
            notes: draft.notes,
          }))
      );
    } finally {
      setSavingUniforms(false);
    }
  };

  return (
    <div className="min-h-dvh pb-floating-nav">
      <TopHeader
        title="Jadwal & Seragam PKL"
        subtitle="Atur periode PKL tiap sekolah, jam kerja, dan ketentuan pakaian harian"
        onOpenNotifications={onOpenNotifications}
        onOpenProfile={onOpenProfile}
      />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-5 space-y-5">
        {canManageSchedule && (
          <section className="space-y-3" aria-label="Manajemen jadwal PKL per sekolah">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-900 inline-flex items-center gap-2">
                  <GraduationCap className="w-4 h-4 text-brand-600" aria-hidden="true" />
                  Jadwal Masuk &amp; Selesai PKL per Sekolah
                </h2>
                <p className="text-xs text-slate-500 mt-1 max-w-2xl">
                  Tanggal masuk dan selesai dapat berbeda untuk setiap sekolah dan gelombang.
                  Durasi serta status dihitung otomatis dari tanggal tersebut.
                </p>
              </div>
              <button
                type="button"
                onClick={openAdd}
                className="min-h-[44px] px-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors shrink-0"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Tambah Sekolah</span>
              </button>
            </div>

            <div className="relative max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                aria-label="Cari sekolah"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari nama sekolah atau gelombang..."
                className="w-full min-h-[48px] pl-10 pr-4 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
            </div>

            {filteredSchedules.length === 0 ? (
              <EmptyState
                icon={CalendarDays}
                title="Belum Ada Jadwal Sekolah"
                description="Tambahkan jadwal PKL agar siswa dan pembimbing melihat periode yang tepat."
                actionLabel="Tambah Sekolah"
                onAction={openAdd}
              />
            ) : (
              <ResponsiveTable
                data={filteredSchedules}
                keyExtractor={(schedule) => schedule.id}
                columns={[
                  {
                    key: 'school',
                    header: 'Nama Sekolah',
                    render: (schedule) => (
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900">{schedule.schoolName}</p>
                        {schedule.notes && (
                          <p className="text-[11px] text-slate-500 mt-0.5">{schedule.notes}</p>
                        )}
                        {schedule.aliases.length > 0 && (
                          <p className="text-[11px] text-slate-400 mt-0.5 truncate max-w-[240px]">
                            Alias: {schedule.aliases.join(', ')}
                          </p>
                        )}
                      </div>
                    ),
                  },
                  {
                    key: 'wave',
                    header: 'Gelombang',
                    render: (schedule) => (
                      <span className="inline-flex items-center rounded-full border border-brand-100 bg-brand-50 px-2.5 py-0.5 text-[11px] font-bold text-brand-700 whitespace-nowrap">
                        {getWaveLabel(schedule.wave, schedule.startDate)}
                      </span>
                    ),
                  },
                  {
                    key: 'start',
                    header: 'Tanggal Masuk',
                    render: (schedule) => (
                      <span className="tabular-nums text-slate-800">
                        {formatIndonesianDate(schedule.startDate)}
                      </span>
                    ),
                  },
                  {
                    key: 'end',
                    header: 'Tanggal Selesai',
                    render: (schedule) => (
                      <span className="tabular-nums text-slate-800">
                        {formatIndonesianDate(schedule.endDate)}
                      </span>
                    ),
                  },
                  {
                    key: 'duration',
                    header: 'Durasi',
                    render: (schedule) => {
                      const duration = calculateScheduleDuration(
                        schedule.startDate,
                        schedule.endDate
                      );
                      return (
                        <span className="text-xs font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                          {duration.label}
                        </span>
                      );
                    },
                  },
                  {
                    key: 'status',
                    header: 'Status',
                    render: (schedule) => {
                      const status = getSchedulePeriodStatus(schedule, todayIso);
                      return <StatusBadge status={status} size="xs" />;
                    },
                  },
                  {
                    key: 'aksi',
                    header: 'Aksi',
                    align: 'right',
                    render: (schedule) => (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(schedule)}
                          aria-label={`Edit jadwal ${schedule.schoolName}`}
                          className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(schedule)}
                          aria-label={`Hapus jadwal ${schedule.schoolName}`}
                          className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-slate-600 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ),
                  },
                ]}
                renderMobileCard={(schedule) => {
                  const duration = calculateScheduleDuration(schedule.startDate, schedule.endDate);
                  const status = getSchedulePeriodStatus(schedule, todayIso);
                  return (
                    <div className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200/70 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900">{schedule.schoolName}</p>
                          <span className="mt-1 inline-flex items-center rounded-full border border-brand-100 bg-brand-50 px-2 py-0.5 text-[10px] font-bold text-brand-700">
                            {getWaveLabel(schedule.wave, schedule.startDate)}
                          </span>
                        </div>
                        <StatusBadge status={status} size="xs" />
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="rounded-xl bg-slate-50 border border-slate-100 px-2.5 py-2">
                          <span className="block text-[10px] font-semibold text-slate-500">Masuk</span>
                          <span className="font-bold text-slate-900 tabular-nums">
                            {formatIndonesianDate(schedule.startDate)}
                          </span>
                        </div>
                        <div className="rounded-xl bg-slate-50 border border-slate-100 px-2.5 py-2">
                          <span className="block text-[10px] font-semibold text-slate-500">Selesai</span>
                          <span className="font-bold text-slate-900 tabular-nums">
                            {formatIndonesianDate(schedule.endDate)}
                          </span>
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-500 tabular-nums">Durasi: {duration.label}</p>
                      <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => openEdit(schedule)}
                          className="min-h-[44px] px-3 rounded-xl border border-slate-200 text-xs font-semibold"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(schedule)}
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
          </section>
        )}

        {canManageUniforms && (
          <section
            className="bg-white rounded-2xl shadow-xs border border-slate-200/70 p-4 sm:p-5"
            aria-label="Pengaturan jam kerja dan ketentuan seragam"
          >
            <div className="flex items-start gap-2.5 pb-4 border-b border-slate-100">
              <div className="w-10 h-10 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center shrink-0">
                <Shirt className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-900">
                  Jam Kerja &amp; Ketentuan Seragam Harian
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Berlaku selama pelaksanaan PKL di lingkungan Kampus Universitas Mayasari Bakti.
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveUniforms} className="pt-4 space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="jsj-work-start" className="block text-xs font-semibold text-slate-700 mb-1">
                    Jam Masuk
                  </label>
                  <input
                    id="jsj-work-start"
                    type="time"
                    value={workStart}
                    onChange={(e) => setWorkStart(e.target.value)}
                    className="w-full min-h-[48px] px-3 rounded-xl border border-slate-200 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="jsj-work-end" className="block text-xs font-semibold text-slate-700 mb-1">
                    Jam Pulang
                  </label>
                  <input
                    id="jsj-work-end"
                    type="time"
                    value={workEnd}
                    onChange={(e) => setWorkEnd(e.target.value)}
                    className="w-full min-h-[48px] px-3 rounded-xl border border-slate-200 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="jsj-break-start" className="block text-xs font-semibold text-slate-700 mb-1">
                    Istirahat Mulai
                  </label>
                  <input
                    id="jsj-break-start"
                    type="time"
                    value={breakStart}
                    onChange={(e) => setBreakStart(e.target.value)}
                    className="w-full min-h-[48px] px-3 rounded-xl border border-slate-200 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="jsj-break-end" className="block text-xs font-semibold text-slate-700 mb-1">
                    Istirahat Selesai
                  </label>
                  <input
                    id="jsj-break-end"
                    type="time"
                    value={breakEnd}
                    onChange={(e) => setBreakEnd(e.target.value)}
                    className="w-full min-h-[48px] px-3 rounded-xl border border-slate-200 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div className="rounded-xl bg-slate-50/80 border border-slate-200/70 px-3.5 py-2.5 flex items-center gap-2.5">
                <Coffee className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
                <p className="text-xs text-slate-600">
                  Jam kerja <strong className="tabular-nums">{workStart} – {workEnd} WIB</strong>
                  {' · '}Istirahat{' '}
                  <strong className="tabular-nums">{breakStart} – {breakEnd} WIB</strong>
                </p>
              </div>

              <div className="space-y-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Deskripsi Pakaian per Hari</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Tampil pada widget &ldquo;Seragam Hari Ini&rdquo; di beranda siswa dan pembimbing.
                  </p>
                </div>

                {uniformDrafts.map((draft) => (
                  <div
                    key={draft.dayOfWeek}
                    className="rounded-xl border border-slate-200/80 p-3 space-y-2"
                  >
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center justify-center min-w-[56px] rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                        {draft.label}
                      </span>
                      <span className="text-[11px] text-slate-400">Hari ke-{draft.dayOfWeek}</span>
                    </div>
                    <div>
                      <label
                        htmlFor={`jsj-uniform-${draft.dayOfWeek}`}
                        className="block text-[11px] font-semibold text-slate-600 mb-1"
                      >
                        Pakaian {draft.label}
                      </label>
                      <textarea
                        id={`jsj-uniform-${draft.dayOfWeek}`}
                        rows={2}
                        value={draft.uniform}
                        onChange={(e) =>
                          updateUniformDraft(draft.dayOfWeek, 'uniform', e.target.value)
                        }
                        className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm leading-relaxed"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`jsj-uniform-note-${draft.dayOfWeek}`}
                        className="block text-[11px] font-semibold text-slate-600 mb-1"
                      >
                        Catatan tambahan (opsional)
                      </label>
                      <input
                        id={`jsj-uniform-note-${draft.dayOfWeek}`}
                        type="text"
                        value={draft.notes ?? ''}
                        onChange={(e) =>
                          updateUniformDraft(draft.dayOfWeek, 'notes', e.target.value)
                        }
                        placeholder="Contoh: wajib name tag dan sepatu tertutup"
                        className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div>
                <label htmlFor="jsj-rules" className="block text-xs font-semibold text-slate-700 mb-1">
                  Tata Tertib Kampus (satu aturan per baris)
                </label>
                <textarea
                  id="jsj-rules"
                  rows={4}
                  value={workRulesText}
                  onChange={(e) => setWorkRulesText(e.target.value)}
                  placeholder="Wajib memakai name tag selama jam kerja"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm leading-relaxed"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Contoh: dilarang merokok, bermain game, atau panggilan video pribadi saat jam
                  kerja.
                </p>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={savingUniforms}
                  className="w-full sm:w-auto min-h-[48px] px-5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                >
                  <Save className="w-4 h-4" aria-hidden="true" />
                  <span>{savingUniforms ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
                </button>
              </div>
            </form>
          </section>
        )}
      </main>

      <BottomSheet
        open={scheduleFormOpen}
        onClose={() => setScheduleFormOpen(false)}
        title={editId ? 'Edit Jadwal Sekolah' : 'Tambah Sekolah'}
        subtitle="Tanggal masuk dan selesai dapat diatur terpisah untuk setiap sekolah."
      >
        <form onSubmit={handleSaveSchedule} className="space-y-3.5">
          <div>
            <label htmlFor="jsj-school" className="block text-xs font-semibold text-slate-700 mb-1">
              Nama Sekolah
            </label>
            <input
              id="jsj-school"
              type="text"
              value={schoolName}
              onChange={(e) => setSchoolName(e.target.value)}
              placeholder="Contoh: SMK Negeri 4 Tasikmalaya"
              className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm"
            />
            {errors.schoolName && <p className="text-xs text-rose-600 mt-1">{errors.schoolName}</p>}
          </div>

          <div>
            <label htmlFor="jsj-wave" className="block text-xs font-semibold text-slate-700 mb-1">
              Gelombang
            </label>
            <select
              id="jsj-wave"
              value={wave}
              onChange={(e) => setWave(e.target.value)}
              className="w-full min-h-[48px] px-3 rounded-xl border border-slate-200 text-sm bg-white"
            >
              <option value="1">Gelombang 1 — Desember</option>
              <option value="2">Gelombang 2 — Januari</option>
              <option value="3">Gelombang 3</option>
              <option value="4">Gelombang 4</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="jsj-start" className="block text-xs font-semibold text-slate-700 mb-1">
                Tanggal Masuk
              </label>
              <input
                id="jsj-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full min-h-[48px] px-3 rounded-xl border border-slate-200 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="jsj-end" className="block text-xs font-semibold text-slate-700 mb-1">
                Tanggal Selesai
              </label>
              <input
                id="jsj-end"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full min-h-[48px] px-3 rounded-xl border border-slate-200 text-sm tabular-nums"
              />
            </div>
          </div>
          {errors.date && <p className="text-xs text-rose-600">{errors.date}</p>}

          <div>
            <label htmlFor="jsj-notes" className="block text-xs font-semibold text-slate-700 mb-1">
              Catatan (opsional)
            </label>
            <input
              id="jsj-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contoh: gelombang pagi"
              className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm"
            />
          </div>

          <div>
            <label htmlFor="jsj-aliases" className="block text-xs font-semibold text-slate-700 mb-1">
              Alias Nama Sekolah (pisahkan dengan koma)
            </label>
            <input
              id="jsj-aliases"
              type="text"
              value={aliases}
              onChange={(e) => setAliases(e.target.value)}
              placeholder="SMKN 4, SMK Negeri 4 Tasikmalaya"
              className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Dipakai agar variasi nama sekolah pada data siswa tetap terhubung ke jadwal ini.
            </p>
          </div>

          <button
            type="submit"
            disabled={savingSchedule}
            className="w-full min-h-[48px] rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-bold transition-colors disabled:opacity-60"
          >
            {savingSchedule ? 'Menyimpan...' : 'Simpan Jadwal'}
          </button>
        </form>
      </BottomSheet>

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) void deleteSchoolSchedule(deleteTarget.id);
        }}
        title="Hapus Jadwal Sekolah?"
        description={`Jadwal PKL ${deleteTarget?.schoolName ?? ''} akan dihapus dari daftar.`}
        confirmLabel="Ya, Hapus"
      />
    </div>
  );
}
