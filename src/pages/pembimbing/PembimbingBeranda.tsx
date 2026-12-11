import { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Clock,
  FileWarning,
  Users,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.js';
import {
  buildDailyTrendSeries,
  countPendingVerifications,
  getStudentLocationName,
  summarizeAttendanceByStatus,
} from '../../utils/attendanceLogic.js';
import { buildWorkingDatesBeforeToday } from '../../data/mockData.js';
import { TopHeader } from '../../components/layout/TopHeader.js';
import {
  AttendanceStackedBarChart,
  HorizontalComparisonBarChart,
  StatusDonutChart,
} from '../../components/ui/Charts.js';
import { StatusBadge } from '../../components/ui/StatusBadge.js';
import { EmptyState, SkeletonDashboard } from '../../components/ui/StateViews.js';

export function PembimbingBeranda({
  onOpenNotifications,
  onOpenProfile,
  onGoToVerifikasi,
  onGoToSiswa,
}: {
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
  onGoToVerifikasi: () => void;
  onGoToSiswa: () => void;
}) {
  const {
    currentUser,
    users,
    locations,
    attendance,
    journals,
    leaves,
    todayIso,
    isSimulatingLoad,
  } = useApp();

  const [rangeDays, setRangeDays] = useState<7 | 14 | 30>(14);
  const [unitFilter, setUnitFilter] = useState<string>('all');

  const myStudentsAll = useMemo(
    () =>
      users.filter(
        (u) => u.role === 'siswa' && u.active && u.pembimbingId === currentUser?.id
      ),
    [users, currentUser?.id]
  );

  const myUnits = useMemo(() => {
    const unitIds = new Set(myStudentsAll.map((s) => s.locationId).filter(Boolean));
    return locations.filter((l) => unitIds.has(l.id));
  }, [myStudentsAll, locations]);

  const myStudents = useMemo(
    () =>
      unitFilter === 'all'
        ? myStudentsAll
        : myStudentsAll.filter((s) => s.locationId === unitFilter),
    [myStudentsAll, unitFilter]
  );

  const myStudentIds = useMemo(() => new Set(myStudents.map((s) => s.id)), [myStudents]);

  const myAttendance = useMemo(
    () => attendance.filter((a) => myStudentIds.has(a.studentId)),
    [attendance, myStudentIds]
  );

  const todayMap = useMemo(() => {
    const map = new Map<string, (typeof myAttendance)[number]>();
    for (const r of myAttendance) {
      if (r.date === todayIso) map.set(r.studentId, r);
    }
    return map;
  }, [myAttendance, todayIso]);

  const pending = useMemo(
    () => countPendingVerifications(journals, leaves, currentUser?.id),
    [journals, leaves, currentUser?.id]
  );

  const todayStats = useMemo(() => {
    let hadir = 0;
    let terlambat = 0;
    let belum = 0;
    const notCheckedIn: typeof myStudents = [];

    for (const s of myStudents) {
      const rec = todayMap.get(s.id);
      if (!rec) {
        belum++;
        notCheckedIn.push(s);
      } else if (rec.status === 'hadir') {
        hadir++;
      } else if (rec.status === 'terlambat') {
        terlambat++;
      }
    }
    return { hadir, terlambat, belum, notCheckedIn };
  }, [myStudents, todayMap]);

  const trendDates = useMemo(() => {
    const past = buildWorkingDatesBeforeToday(rangeDays - 1, todayIso);
    return [...past, todayIso];
  }, [rangeDays, todayIso]);

  const trendSeries = useMemo(
    () => buildDailyTrendSeries(myAttendance, trendDates),
    [myAttendance, trendDates]
  );

  const rangeSummary = useMemo(() => {
    const dateSet = new Set(trendDates);
    const recs = myAttendance.filter((r) => dateSet.has(r.date));
    return summarizeAttendanceByStatus(recs);
  }, [myAttendance, trendDates]);

  const perStudentBars = useMemo(() => {
    const dateSet = new Set(trendDates);
    return myStudents.map((s) => {
      const recs = myAttendance.filter((a) => a.studentId === s.id && dateSet.has(a.date));
      const sum = summarizeAttendanceByStatus(recs);
      return {
        name: s.name.split(' ').slice(0, 2).join(' '),
        value: sum.attendanceRate,
      };
    });
  }, [myStudents, myAttendance, trendDates]);

  const summaryCards = [
    {
      label: 'Mahasiswa Bimbingan',
      value: myStudents.length,
      Icon: Users,
      tone: 'text-brand-700 bg-brand-50',
      onClick: onGoToSiswa,
    },
    {
      label: 'Hadir Hari Ini',
      value: todayStats.hadir,
      Icon: CheckCircle2,
      tone: 'text-emerald-700 bg-emerald-50',
    },
    {
      label: 'Terlambat',
      value: todayStats.terlambat,
      Icon: Clock,
      tone: 'text-amber-700 bg-amber-50',
    },
    {
      label: 'Belum Absen',
      value: todayStats.belum,
      Icon: AlertCircle,
      tone: 'text-rose-700 bg-rose-50',
    },
    {
      label: 'Jurnal Menunggu',
      value: pending.pendingJournals,
      Icon: BookOpen,
      tone: 'text-brand-700 bg-brand-50',
      onClick: onGoToVerifikasi,
    },
    {
      label: 'Izin Menunggu',
      value: pending.pendingLeaves,
      Icon: FileWarning,
      tone: 'text-sky-700 bg-sky-50',
      onClick: onGoToVerifikasi,
    },
  ];

  return (
    <div className="min-h-dvh pb-floating-nav">
      <TopHeader
        title="Beranda Pembimbing"
        subtitle={`Halo, ${currentUser?.name ?? ''}`}
        onOpenNotifications={onOpenNotifications}
        onOpenProfile={onOpenProfile}
      />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-5 space-y-5">
        {isSimulatingLoad ? (
          <SkeletonDashboard />
        ) : (
          <>
            {/* Interactive Filter Toolbar */}
            <section
              aria-label="Filter analitik bimbingan"
              className="bg-white rounded-2xl p-3.5 shadow-xs border border-slate-200/70 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="inline-flex rounded-xl bg-slate-100 p-1">
                {([7, 14, 30] as const).map((days) => (
                  <button
                    key={days}
                    type="button"
                    onClick={() => setRangeDays(days)}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                      rangeDays === days
                        ? 'bg-white text-brand-700 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {days} Hari
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 min-w-0">
                <label htmlFor="pem-unit-filter" className="text-xs font-semibold text-slate-500 shrink-0">
                  Unit Kerja:
                </label>
                <select
                  id="pem-unit-filter"
                  value={unitFilter}
                  onChange={(e) => setUnitFilter(e.target.value)}
                  className="min-h-[38px] px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 max-w-[230px]"
                >
                  <option value="all">Semua Unit Kerja</option>
                  {myUnits.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
            </section>

            {/* Summary Strip */}
            <section aria-label="Ringkasan hari ini" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {summaryCards.map((c) => {
                const Icon = c.Icon;
                const inner = (
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-xs font-medium text-slate-500 block">
                        {c.label}
                      </span>
                      <span className="text-2xl font-extrabold text-slate-900 tabular-nums mt-1 block">
                        {c.value}
                      </span>
                    </div>
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${c.tone}`}>
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </div>
                  </div>
                );

                return c.onClick ? (
                  <button
                    key={c.label}
                    type="button"
                    onClick={c.onClick}
                    className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200/70 hover:border-brand-300 text-left transition-colors"
                  >
                    {inner}
                  </button>
                ) : (
                  <div
                    key={c.label}
                    className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200/70"
                  >
                    {inner}
                  </div>
                );
              })}
            </section>

            {/* Charts Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <section className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200/70 space-y-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Tren Kehadiran {rangeDays} Hari Kerja
                  </h2>
                  <p className="text-xs text-slate-500">
                    Ketuk status atau batang grafik untuk melihat detail harian mahasiswa bimbingan
                  </p>
                </div>
                <AttendanceStackedBarChart data={trendSeries} height={240} />
              </section>

              <section className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200/70 space-y-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Komposisi Status ({rangeDays} Hari)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Ketuk segmen atau daftar status untuk menyorot proporsi kehadiran
                  </p>
                </div>
                <StatusDonutChart
                  slices={[
                    { name: 'Hadir', value: rangeSummary.hadir, color: '#10b981' },
                    { name: 'Terlambat', value: rangeSummary.terlambat, color: '#f59e0b' },
                    { name: 'Izin / Sakit', value: rangeSummary.izin, color: '#0ea5e9' },
                    { name: 'Alpa', value: rangeSummary.alpa, color: '#f43f5e' },
                  ]}
                  height={220}
                />
              </section>
            </div>

            {/* Per-student bar + Not checked in today */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <section className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200/70 space-y-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Persentase Kehadiran per Mahasiswa (%)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Perbandingan tingkat kehadiran dalam {rangeDays} hari kerja terakhir
                  </p>
                </div>
                <HorizontalComparisonBarChart
                  data={perStudentBars}
                  primaryName="Kehadiran (%)"
                  domainMax={100}
                  sortable
                  height={Math.max(240, perStudentBars.length * 28)}
                />
              </section>

              <section className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200/70 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Mahasiswa Belum Absen Hari Ini
                    </h2>
                    <p className="text-xs text-slate-500">
                      Daftar mahasiswa yang belum scan barcode unit kerja hari ini
                    </p>
                  </div>
                  <StatusBadge status="belum" customLabel={`${todayStats.belum} mahasiswa`} size="xs" />
                </div>

                {todayStats.notCheckedIn.length === 0 ? (
                  <EmptyState
                    icon={CheckCircle2}
                    title="Semua Mahasiswa Sudah Tercatat"
                    description="Seluruh mahasiswa bimbingan Anda sudah melakukan presensi atau memiliki status izin hari ini."
                  />
                ) : (
                  <div className="divide-y divide-slate-100">
                    {todayStats.notCheckedIn.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={onGoToSiswa}
                        className="w-full min-h-[56px] py-2.5 px-2 rounded-xl hover:bg-slate-50 flex items-center justify-between gap-3 text-left transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-full bg-slate-100 text-slate-700 text-xs font-bold flex items-center justify-center shrink-0">
                            {s.avatarInitials}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-900 truncate">{s.name}</p>
                            <p className="text-xs text-slate-500 truncate">
                              NIM {s.nis} · {getStudentLocationName(s, locations)}
                            </p>
                          </div>
                        </div>
                        <StatusBadge status="belum" size="xs" />
                      </button>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
