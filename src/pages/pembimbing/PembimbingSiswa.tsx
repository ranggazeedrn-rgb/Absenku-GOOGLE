import { useMemo, useState } from 'react';
import {
  BookOpen,
  Building2,
  ChevronRight,
  GraduationCap,
  Info,
  Mail,
  Phone,
  Search,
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
import { TopHeader } from '../../components/layout/TopHeader.js';
import { StatusBadge } from '../../components/ui/StatusBadge.js';
import { BottomSheet } from '../../components/ui/BottomSheet.js';
import { EmptyState } from '../../components/ui/StateViews.js';

export function PembimbingSiswa({
  onOpenNotifications,
  onOpenProfile,
}: {
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
}) {
  const { currentUser, users, locations, attendance, journals, leaves, todayIso } = useApp();
  const [query, setQuery] = useState('');
  const [selectedStudent, setSelectedStudent] = useState<User | null>(null);
  const [detailTab, setDetailTab] = useState<'profil' | 'jurnal' | 'izin' | 'riwayat'>('profil');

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

  const studentDetailData = useMemo(() => {
    if (!selectedStudent) return null;
    const stuAtt = attendance
      .filter((a) => a.studentId === selectedStudent.id)
      .sort((a, b) => b.date.localeCompare(a.date));
    const monthPrefix = todayIso.slice(0, 7);
    const monthSummary = summarizeAttendanceByStatus(
      stuAtt.filter((a) => a.date.startsWith(monthPrefix))
    );
    const stuJournals = journals
      .filter((j) => j.studentId === selectedStudent.id)
      .sort((a, b) => b.date.localeCompare(a.date));
    const stuLeaves = leaves
      .filter((l) => l.studentId === selectedStudent.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return { stuAtt, monthSummary, stuJournals, stuLeaves };
  }, [selectedStudent, attendance, journals, leaves, todayIso]);

  return (
    <div className="min-h-dvh pb-floating-nav">
      <TopHeader
        title="Siswa PKL Bimbingan"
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
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setSelectedStudent(s);
                    setDetailTab('profil');
                  }}
                  className="w-full min-h-[68px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50 text-left transition-colors"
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
                      <p className="text-[11px] text-slate-500 truncate">
                        NIS {s.nis} · {getStudentLocationName(s, locations)}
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
            {/* Tabs */}
            <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-xl">
              {(
                [
                  { id: 'profil', label: 'Profil & Rekap' },
                  { id: 'jurnal', label: `Jurnal (${studentDetailData.stuJournals.length})` },
                  { id: 'izin', label: `Izin (${studentDetailData.stuLeaves.length})` },
                  { id: 'riwayat', label: 'Riwayat' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setDetailTab(t.id)}
                  className={`min-h-[40px] px-2 rounded-lg text-xs font-semibold truncate transition-colors ${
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
                      <span>Kompetensi: <strong>{selectedStudent.jurusan}</strong></span>
                    </div>
                  )}
                  <div className="flex items-center gap-2 text-slate-700 text-xs">
                    <Building2 className="w-4 h-4 text-brand-600 shrink-0" />
                    <span>
                      Unit Kerja UMB: <strong>{getStudentLocationName(selectedStudent, locations)}</strong>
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
                      className="rounded-xl border border-slate-200 p-3.5 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h5 className="text-sm font-bold text-slate-900">{j.activity}</h5>
                        <StatusBadge status={j.status} size="xs" />
                      </div>
                      <p className="text-xs text-slate-500">
                        {formatIndonesianDate(j.date)} · {j.durationMinutes} menit
                      </p>
                      <p className="text-xs text-slate-700 leading-relaxed">{j.description}</p>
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
                      className="rounded-xl border border-slate-200 p-3.5 space-y-1.5"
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
