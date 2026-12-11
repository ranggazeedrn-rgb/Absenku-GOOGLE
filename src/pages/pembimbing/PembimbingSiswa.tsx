import { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  Building2,
  CheckCircle2,
  ChevronRight,
  FileDown,
  GraduationCap,
  Info,
  Loader2,
  Mail,
  Phone,
  Save,
  Search,
  Sparkles,
  Users,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.js';
import type { User } from '../../types/absenku.js';
import {
  formatIndonesianDate,
  formatIndonesianDateWithDay,
  getStudentLocationName,
  summarizeAttendanceByStatus,
} from '../../utils/attendanceLogic.js';
import {
  calculatePklProgress,
  computeFinalScore,
  scoreToGrade,
  suggestDisciplineScore,
} from '../../utils/pklEvaluation.js';
import { exportEvaluationPdf } from '../../utils/reportExport.js';
import { TopHeader } from '../../components/layout/TopHeader.js';
import { StatusBadge } from '../../components/ui/StatusBadge.js';
import { BottomSheet } from '../../components/ui/BottomSheet.js';
import { EmptyState } from '../../components/ui/StateViews.js';
import { AuthenticatedMedia } from '../../components/ui/AuthenticatedMedia.js';

export function PembimbingSiswa({
  onOpenNotifications,
  onOpenProfile,
}: {
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
}) {
  const {
    currentUser,
    users,
    locations,
    cohorts,
    placements,
    holidays,
    attendance,
    journals,
    leaves,
    evaluations,
    todayIso,
    saveEvaluation,
    showToast,
  } = useApp();
  const [query, setQuery] = useState('');
  const [selectedStudent, setSelectedStudent] = useState<User | null>(null);
  const [detailTab, setDetailTab] = useState<'profil' | 'jurnal' | 'izin' | 'riwayat' | 'nilai'>(
    'profil'
  );

  // Evaluation form state
  const [disciplineScore, setDisciplineScore] = useState(85);
  const [attitudeScore, setAttitudeScore] = useState(85);
  const [performanceScore, setPerformanceScore] = useState(85);
  const [reportScore, setReportScore] = useState(85);
  const [evalNotes, setEvalNotes] = useState('');
  const [savingEval, setSavingEval] = useState(false);

  const myStudents = useMemo(
    () =>
      users.filter(
        (u) => u.role === 'siswa' && u.pembimbingId === currentUser?.id
      ),
    [users, currentUser?.id]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return myStudents;
    return myStudents.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.nis ?? '').toLowerCase().includes(q) ||
        (s.kelas ?? '').toLowerCase().includes(q) ||
        (s.jurusan ?? '').toLowerCase().includes(q) ||
        (s.schoolOrigin ?? '').toLowerCase().includes(q)
    );
  }, [myStudents, query]);

  const holidayDates = useMemo(() => holidays.map((h) => h.date), [holidays]);

  const studentDetailData = useMemo(() => {
    if (!selectedStudent) return null;
    const stuAtt = attendance
      .filter((a) => a.studentId === selectedStudent.id)
      .sort((a, b) => b.date.localeCompare(a.date));
    const monthPrefix = todayIso.slice(0, 7);
    const monthSummary = summarizeAttendanceByStatus(
      stuAtt.filter((a) => a.date.startsWith(monthPrefix))
    );
    const allSummary = summarizeAttendanceByStatus(stuAtt);
    const stuJournals = journals
      .filter((j) => j.studentId === selectedStudent.id)
      .sort((a, b) => b.date.localeCompare(a.date));
    const stuLeaves = leaves
      .filter((l) => l.studentId === selectedStudent.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const existingEval = evaluations.find((ev) => ev.studentId === selectedStudent.id);
    const suggestedDiscipline = suggestDisciplineScore(stuAtt);

    const placement = placements.find((p) => p.studentId === selectedStudent.id);
    const cohort =
      cohorts.find((c) => c.id === selectedStudent.cohortId) ??
      cohorts.find((c) => c.status === 'aktif') ??
      cohorts[0];
    const startDate = placement?.startDate ?? cohort?.startDate ?? '';
    const endDate = placement?.endDate ?? cohort?.endDate ?? '';
    const progress =
      startDate && endDate
        ? calculatePklProgress(startDate, endDate, todayIso, holidayDates)
        : null;

    return {
      stuAtt,
      monthSummary,
      allSummary,
      stuJournals,
      stuLeaves,
      existingEval,
      suggestedDiscipline,
      cohortName: cohort?.name ?? 'Angkatan PKL Aktif',
      progress,
    };
  }, [
    selectedStudent,
    attendance,
    journals,
    leaves,
    evaluations,
    placements,
    cohorts,
    holidayDates,
    todayIso,
  ]);

  // Hydrate evaluation inputs whenever selected student changes
  useEffect(() => {
    if (!selectedStudent || !studentDetailData) return;
    const ev = studentDetailData.existingEval;
    if (ev) {
      setDisciplineScore(ev.disciplineScore);
      setAttitudeScore(ev.attitudeScore);
      setPerformanceScore(ev.performanceScore);
      setReportScore(ev.reportScore);
      setEvalNotes(ev.notes ?? '');
    } else {
      setDisciplineScore(studentDetailData.suggestedDiscipline);
      setAttitudeScore(85);
      setPerformanceScore(85);
      setReportScore(82);
      setEvalNotes('');
    }
  }, [selectedStudent?.id, studentDetailData?.existingEval?.updatedAt]);

  const liveFinalScore = computeFinalScore({
    disciplineScore,
    attitudeScore,
    performanceScore,
    reportScore,
  });
  const liveGrade = scoreToGrade(liveFinalScore);

  const handleSaveEvaluation = async (status: 'draft' | 'final') => {
    if (!selectedStudent) return;
    setSavingEval(true);
    try {
      await saveEvaluation({
        studentId: selectedStudent.id,
        disciplineScore,
        attitudeScore,
        performanceScore,
        reportScore,
        notes: evalNotes.trim() || undefined,
        status,
      });
    } finally {
      setSavingEval(false);
    }
  };

  const handleExportStudentEvalPdf = () => {
    if (!selectedStudent || !studentDetailData) return;
    const ev = studentDetailData.existingEval ?? {
      id: 'preview',
      studentId: selectedStudent.id,
      pembimbingId: currentUser?.id ?? '',
      cohortId: selectedStudent.cohortId,
      disciplineScore,
      attitudeScore,
      performanceScore,
      reportScore,
      finalScore: liveFinalScore,
      grade: liveGrade.grade,
      notes: evalNotes.trim() || undefined,
      status: 'draft' as const,
      updatedAt: todayIso,
    };
    exportEvaluationPdf({
      student: selectedStudent,
      supervisorName: currentUser?.name ?? 'Pembimbing Lapangan',
      unitName: getStudentLocationName(selectedStudent, locations),
      cohortName: studentDetailData.cohortName,
      evaluation: ev,
      attendanceRate: studentDetailData.allSummary.attendanceRate,
    });
    showToast('Lembar Penilaian Akhir PKL (PDF) berhasil diunduh.');
  };

  return (
    <div className="min-h-dvh pb-floating-nav">
      <TopHeader
        title="Siswa PKL & Penilaian"
        subtitle={`${myStudents.length} peserta PKL aktif dalam bimbingan Anda`}
        onOpenNotifications={onOpenNotifications}
        onOpenProfile={onOpenProfile}
      />

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-5 space-y-4">
        <div className="relative">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <label htmlFor="search-siswa-bimbingan" className="sr-only">
            Cari nama, asal sekolah, NIS, atau jurusan siswa PKL
          </label>
          <input
            id="search-siswa-bimbingan"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nama siswa, asal sekolah, NIS, atau jurusan..."
            className="w-full min-h-[48px] pl-10 pr-4 rounded-2xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
          />
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={Users}
            title="Mahasiswa Tidak Ditemukan"
            description="Tidak ada mahasiswa bimbingan yang cocok dengan kata kunci pencarian Anda."
          />
        ) : (
          <div className="bg-white rounded-2xl shadow-xs border border-slate-200/70 divide-y divide-slate-100 overflow-hidden">
            {filtered.map((s) => {
              const todayRec = attendance.find(
                (a) => a.studentId === s.id && a.date === todayIso
              );
              const stuEval = evaluations.find((ev) => ev.studentId === s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setSelectedStudent(s);
                    setDetailTab('profil');
                  }}
                  className="w-full min-h-[72px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50 text-left transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-full bg-brand-50 text-brand-700 text-xs font-bold flex items-center justify-center shrink-0">
                      {s.avatarInitials}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">{s.name}</p>
                      <p className="text-xs font-medium text-brand-700 truncate">
                        {s.schoolOrigin ?? 'Sekolah Mitra PKL'} · {s.kelas ?? '-'}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate tabular-nums">
                        NIS {s.nis} · {getStudentLocationName(s, locations)}
                        {stuEval
                          ? ` · Nilai ${stuEval.finalScore.toFixed(1)} (${stuEval.grade})`
                          : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <StatusBadge status={todayRec?.status ?? 'belum'} size="xs" />
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </main>

      <BottomSheet
        open={Boolean(selectedStudent)}
        onClose={() => setSelectedStudent(null)}
        title={selectedStudent?.name ?? 'Detail Siswa PKL'}
        subtitle={
          selectedStudent
            ? `${selectedStudent.schoolOrigin ?? 'Sekolah Mitra'} · NIS ${selectedStudent.nis ?? '-'}`
            : undefined
        }
        maxWidthClass="sm:max-w-2xl"
      >
        {selectedStudent && studentDetailData && (
          <div className="space-y-4">
            {/* 5 Tabs */}
            <div className="grid grid-cols-5 gap-1 p-1 bg-slate-100 rounded-xl">
              {(
                [
                  { id: 'profil', label: 'Profil' },
                  { id: 'nilai', label: 'Penilaian' },
                  { id: 'jurnal', label: `Jurnal (${studentDetailData.stuJournals.length})` },
                  { id: 'izin', label: `Izin (${studentDetailData.stuLeaves.length})` },
                  { id: 'riwayat', label: 'Riwayat' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setDetailTab(t.id)}
                  className={`min-h-[40px] px-1.5 rounded-lg text-[11px] sm:text-xs font-semibold truncate transition-colors ${
                    detailTab === t.id
                      ? 'bg-white text-brand-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {detailTab === 'profil' && (
              <div className="space-y-4">
                <div className="rounded-2xl bg-slate-50 border border-slate-200/70 p-4 space-y-2.5 text-sm">
                  <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-200/70">
                    <div className="flex items-center gap-2 text-slate-900 font-bold">
                      <GraduationCap className="w-4 h-4 text-brand-600 shrink-0" />
                      <span>{selectedStudent.schoolOrigin ?? 'Belum diisi'}</span>
                    </div>
                    <span className="text-[11px] font-semibold text-brand-700 bg-brand-50 px-2 py-0.5 rounded-md shrink-0">
                      {selectedStudent.kelas ?? '-'}
                    </span>
                  </div>
                  {selectedStudent.jurusan && (
                    <div className="flex items-center gap-2 text-slate-700 text-xs">
                      <BookOpen className="w-4 h-4 text-brand-600 shrink-0" />
                      <span>
                        Kompetensi: <strong>{selectedStudent.jurusan}</strong>
                      </span>
                    </div>
                  )}
                  <div className="flex items-center gap-2 text-slate-700 text-xs">
                    <Building2 className="w-4 h-4 text-brand-600 shrink-0" />
                    <span>
                      Unit Kerja UMB:{' '}
                      <strong>{getStudentLocationName(selectedStudent, locations)}</strong>
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 pt-0.5">
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <Phone className="w-3.5 h-3.5 text-brand-600 shrink-0" />
                      {selectedStudent.phone}
                    </span>
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <Mail className="w-3.5 h-3.5 text-brand-600 shrink-0" />
                      {selectedStudent.email}
                    </span>
                  </div>
                </div>

                {studentDetailData.progress && studentDetailData.progress.totalWorkingDays > 0 && (
                  <div className="rounded-2xl bg-white border border-slate-200/80 p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs font-bold text-slate-800">
                      <span>Progres Masa PKL ({studentDetailData.cohortName})</span>
                      <span className="text-brand-700 tabular-nums">
                        {studentDetailData.progress.progressPercent}%
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full bg-brand-600 rounded-full"
                        style={{ width: `${studentDetailData.progress.progressPercent}%` }}
                      />
                    </div>
                    <p className="text-xs text-slate-500 tabular-nums">
                      Hari kerja ke-{studentDetailData.progress.elapsedWorkingDays} dari{' '}
                      {studentDetailData.progress.totalWorkingDays} hari · Sisa{' '}
                      {studentDetailData.progress.remainingWorkingDays} hari kerja
                    </p>
                  </div>
                )}

                <div className="rounded-2xl bg-brand-50/50 border border-brand-200/70 p-4 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-brand-900">
                    <Info className="w-4 h-4 text-brand-600 shrink-0" />
                    <span>Informasi Tentang Siswa</span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                    {selectedStudent.studentInfo ??
                      'Belum ada catatan tambahan mengenai kompetensi dan penugasan siswa PKL.'}
                  </p>
                </div>

                <div>
                  <h4 className="text-xs font-bold text-slate-700 mb-2">
                    Rekap Kehadiran Bulan Ini
                  </h4>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {[
                      {
                        label: 'Hadir',
                        val: studentDetailData.monthSummary.hadir,
                        tone: 'text-emerald-700',
                      },
                      {
                        label: 'Terlambat',
                        val: studentDetailData.monthSummary.terlambat,
                        tone: 'text-amber-700',
                      },
                      {
                        label: 'Izin/Sakit',
                        val: studentDetailData.monthSummary.izin,
                        tone: 'text-sky-700',
                      },
                      {
                        label: 'Alpa',
                        val: studentDetailData.monthSummary.alpa,
                        tone: 'text-rose-700',
                      },
                    ].map((st) => (
                      <div
                        key={st.label}
                        className="rounded-xl border border-slate-200 p-3 bg-white"
                      >
                        <span className="text-[11px] text-slate-500 block">{st.label}</span>
                        <span className={`text-xl font-extrabold tabular-nums ${st.tone}`}>
                          {st.val}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* PKL Final Evaluation Form Tab */}
            {detailTab === 'nilai' && (
              <div className="space-y-4">
                <div className="rounded-2xl bg-slate-900 text-white p-4 flex items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                      <Award className="w-4 h-4" />
                      <span>Nilai Akhir Terbobot</span>
                    </div>
                    <p className="text-xs text-slate-300">
                      Status:{' '}
                      <strong>
                        {studentDetailData.existingEval?.status === 'final'
                          ? 'Dipublikasikan (Final)'
                          : studentDetailData.existingEval
                          ? 'Draf Tersimpan'
                          : 'Belum Dinilai'}
                      </strong>
                    </p>
                  </div>
                  <div className="text-right tabular-nums">
                    <span className="text-3xl font-extrabold leading-none block">
                      {liveFinalScore.toFixed(1)}
                    </span>
                    <span className="text-xs font-bold text-emerald-300">
                      {liveGrade.grade} · {liveGrade.predicate}
                    </span>
                  </div>
                </div>

                {/* Auto-suggestion banner */}
                <div className="rounded-xl bg-brand-50/70 border border-brand-200/80 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <span className="text-brand-900">
                    Saran otomatis nilai kedisiplinan dari riwayat kehadiran ({studentDetailData.allSummary.attendanceRate}%):{' '}
                    <strong className="tabular-nums">{studentDetailData.suggestedDiscipline}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setDisciplineScore(studentDetailData.suggestedDiscipline)}
                    className="min-h-[32px] px-2.5 rounded-lg bg-white border border-brand-300 text-brand-700 font-bold inline-flex items-center gap-1 shrink-0 hover:bg-brand-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Terapkan</span>
                  </button>
                </div>

                {/* 4 Weighted Score Components */}
                <div className="space-y-3">
                  {[
                    {
                      id: 'eval-disiplin',
                      label: 'Kedisiplinan & Kehadiran',
                      weight: '25%',
                      value: disciplineScore,
                      onChange: setDisciplineScore,
                    },
                    {
                      id: 'eval-sikap',
                      label: 'Sikap, Etika & Kerja Sama',
                      weight: '25%',
                      value: attitudeScore,
                      onChange: setAttitudeScore,
                    },
                    {
                      id: 'eval-kinerja',
                      label: 'Kinerja & Kompetensi Teknis',
                      weight: '30%',
                      value: performanceScore,
                      onChange: setPerformanceScore,
                    },
                    {
                      id: 'eval-laporan',
                      label: 'Kelengkapan Jurnal & Laporan PKL',
                      weight: '20%',
                      value: reportScore,
                      onChange: setReportScore,
                    },
                  ].map((field) => (
                    <div
                      key={field.id}
                      className="rounded-xl border border-slate-200/80 bg-white p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label htmlFor={field.id} className="text-xs font-bold text-slate-800">
                          {field.label}{' '}
                          <span className="text-slate-400 font-semibold">({field.weight})</span>
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={field.value}
                          onChange={(e) =>
                            field.onChange(Math.max(0, Math.min(100, Number(e.target.value) || 0)))
                          }
                          aria-label={`Nilai angka ${field.label}`}
                          className="w-16 min-h-[34px] px-2 rounded-lg border border-slate-200 text-right text-sm font-extrabold text-slate-900 tabular-nums"
                        />
                      </div>
                      <input
                        id={field.id}
                        type="range"
                        min={0}
                        max={100}
                        value={field.value}
                        onChange={(e) => field.onChange(Number(e.target.value))}
                        className="w-full accent-brand-600 cursor-pointer"
                      />
                    </div>
                  ))}
                </div>

                <div>
                  <label htmlFor="eval-notes" className="block text-xs font-semibold text-slate-700 mb-1">
                    Catatan Evaluasi Pembimbing (opsional)
                  </label>
                  <textarea
                    id="eval-notes"
                    rows={3}
                    value={evalNotes}
                    onChange={(e) => setEvalNotes(e.target.value)}
                    placeholder="Contoh: Sangat proaktif dalam dokumentasi jaringan dan cepat memahami prosedur unit kerja."
                    className="w-full p-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={savingEval}
                    onClick={() => void handleSaveEvaluation('draft')}
                    className="min-h-[46px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    {savingEval ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Save className="w-4 h-4" />
                    )}
                    <span>Simpan Draf</span>
                  </button>
                  <button
                    type="button"
                    disabled={savingEval}
                    onClick={() => void handleSaveEvaluation('final')}
                    className="min-h-[46px] px-3 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Publikasikan Final</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportStudentEvalPdf}
                    className="min-h-[46px] px-3 rounded-xl border border-brand-200 bg-brand-50 hover:bg-brand-100 text-brand-800 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <FileDown className="w-4 h-4" />
                    <span>Cetak PDF Nilai</span>
                  </button>
                </div>
              </div>
            )}

            {detailTab === 'jurnal' && (
              <div className="space-y-2.5">
                {studentDetailData.stuJournals.length === 0 ? (
                  <p className="text-sm text-slate-500 text-center py-6">
                    Siswa belum mengirim jurnal kegiatan.
                  </p>
                ) : (
                  studentDetailData.stuJournals.map((j) => (
                    <div
                      key={j.id}
                      className="rounded-xl border border-slate-200 p-3.5 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h5 className="text-sm font-bold text-slate-900">{j.activity}</h5>
                        <StatusBadge status={j.status} size="xs" />
                      </div>
                      <p className="text-xs text-slate-500">
                        {formatIndonesianDate(j.date)} · {j.durationMinutes} menit
                      </p>
                      <p className="text-xs text-slate-700 leading-relaxed">{j.description}</p>
                      {j.photoDataUrl && (
                        <AuthenticatedMedia
                          url={j.photoDataUrl}
                          fileName={j.photoName}
                          alt={j.activity}
                          className="w-full max-h-40 object-cover rounded-xl border border-slate-200"
                        />
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {detailTab === 'izin' && (
              <div className="space-y-2.5">
                {studentDetailData.stuLeaves.length === 0 ? (
                  <p className="text-sm text-slate-500 text-center py-6">
                    Belum ada pengajuan izin atau sakit.
                  </p>
                ) : (
                  studentDetailData.stuLeaves.map((l) => (
                    <div
                      key={l.id}
                      className="rounded-xl border border-slate-200 p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <StatusBadge status={l.type} size="xs" />
                        <StatusBadge status={l.status} size="xs" />
                      </div>
                      <p className="text-xs font-semibold text-slate-600">
                        {formatIndonesianDate(l.startDate)}
                        {l.endDate !== l.startDate ? ` – ${formatIndonesianDate(l.endDate)}` : ''}
                      </p>
                      <p className="text-xs text-slate-700">{l.reason}</p>
                      {l.attachmentPreviewUrl && (
                        <AuthenticatedMedia
                          url={l.attachmentPreviewUrl}
                          fileName={l.attachmentName}
                          alt={`Bukti ${l.type}`}
                          className="w-full max-h-40 object-cover rounded-xl border border-slate-200"
                        />
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {detailTab === 'riwayat' && (
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
                {studentDetailData.stuAtt.slice(0, 15).map((a) => (
                  <div
                    key={a.id}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-slate-900 block">
                        {formatIndonesianDateWithDay(a.date)}
                      </span>
                      <span className="text-slate-500 tabular-nums">
                        {a.checkInTime
                          ? `Masuk ${a.checkInTime}${a.checkOutTime ? ` · Pulang ${a.checkOutTime}` : ''}`
                          : 'Tidak ada jam absensi'}
                      </span>
                    </div>
                    <StatusBadge status={a.status} size="xs" />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </BottomSheet>
    </div>
  );
}
