import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bell,
  BellRing,
  BookOpen,
  CalendarRange,
  CheckCircle2,
  Clock,
  FileWarning,
  QrCode,
  Radio,
  RefreshCw,
  Send,
  Users,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.js';
import {
  buildDailyTrendSeries,
  buildWeeklyAttendanceRecap,
  countPendingVerifications,
  getStudentLocationName,
  summarizeAttendanceByStatus,
} from '../../utils/attendanceLogic.js';
import { buildWorkingDatesBeforeToday } from '../../data/mockData.js';
import { TopHeader } from '../../components/layout/TopHeader.js';
import {
  AttendanceStackedBarChart,
  CheckInArrivalChart,
  HorizontalComparisonBarChart,
  StatusDonutChart,
  WeeklyAttendanceRecapChart,
  type ArrivalBucketDatum,
} from '../../components/ui/Charts.js';
import { motion } from 'motion/react';
import {
  AnimatedMetricValue,
  SNAPPY_SPRING,
  StaggerContainer,
  StaggerItem,
} from '../../components/ui/MotionPrimitives.js';
import { StatusBadge } from '../../components/ui/StatusBadge.js';
import { EmptyState, SkeletonDashboard } from '../../components/ui/StateViews.js';
import { UniformTodayCard } from '../../components/ui/UniformTodayCard.js';
import { SchoolPeriodOverviewCard } from '../../components/ui/PklPeriodCard.js';

function formatWibClock(date: Date): string {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);
}

function buildArrivalDistribution(
  records: Array<{ date: string; checkInTime?: string }>,
  todayIso: string
): ArrivalBucketDatum[] {
  const buckets = [
    { slot: '< 07:30', count: 0, tone: '#0a7a5a' },
    { slot: '07:30–08:00', count: 0, tone: '#10b981' },
    { slot: '08:01–08:15', count: 0, tone: '#f59e0b' },
    { slot: '> 08:15', count: 0, tone: '#f43f5e' },
  ];

  for (const r of records) {
    if (r.date !== todayIso || !r.checkInTime) continue;
    const [hStr, mStr] = r.checkInTime.split(':');
    const mins = Number(hStr) * 60 + Number(mStr);
    if (!Number.isFinite(mins)) continue;
    if (mins < 7 * 60 + 30) buckets[0].count += 1;
    else if (mins <= 8 * 60) buckets[1].count += 1;
    else if (mins <= 8 * 60 + 15) buckets[2].count += 1;
    else buckets[3].count += 1;
  }

  return buckets;
}

export function PembimbingBeranda({
  onOpenNotifications,
  onOpenProfile,
  onGoToVerifikasi,
  onGoToSiswa,
  onGoToQr,
}: {
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
  onGoToVerifikasi: () => void;
  onGoToSiswa: () => void;
  onGoToQr?: () => void;
}) {
  const {
    currentUser,
    users,
    locations,
    attendance,
    journals,
    leaves,
    schoolSchedules,
    dailyUniforms,
    settings,
    todayIso,
    isSimulatingLoad,
    isSyncing,
    refreshData,
    hasPermission,
    sendAttendanceReminders,
  } = useApp();

  const [rangeDays, setRangeDays] = useState<7 | 14 | 30>(14);
  const [weeklyWeeksCount, setWeeklyWeeksCount] = useState<4 | 6 | 8>(6);
  const [unitFilter, setUnitFilter] = useState<string>('all');
  const [liveSync, setLiveSync] = useState(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date>(() => new Date());
  const [remindingStudentId, setRemindingStudentId] = useState<string | null>(null);
  const [isSendingAllReminders, setIsSendingAllReminders] = useState(false);

  const handleManualSync = useCallback(async () => {
    await refreshData();
    setLastSyncedAt(new Date());
  }, [refreshData]);

  useEffect(() => {
    if (!liveSync) return;
    const timer = window.setInterval(() => {
      void refreshData().then(() => setLastSyncedAt(new Date()));
    }, 30000);
    return () => window.clearInterval(timer);
  }, [liveSync, refreshData]);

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

  const todayArrivalBuckets = useMemo(
    () => buildArrivalDistribution(myAttendance, todayIso),
    [myAttendance, todayIso]
  );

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

  const weeklyRecapSeries = useMemo(
    () => buildWeeklyAttendanceRecap(myAttendance, weeklyWeeksCount, todayIso),
    [myAttendance, weeklyWeeksCount, todayIso]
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

  const handleRemindStudent = async (studentId: string) => {
    try {
      setRemindingStudentId(studentId);
      await sendAttendanceReminders({
        studentIds: [studentId],
        type: 'check_in',
      });
    } finally {
      setRemindingStudentId(null);
    }
  };

  const handleRemindAllStudents = async () => {
    if (todayStats.belum === 0) return;
    try {
      setIsSendingAllReminders(true);
      await sendAttendanceReminders({
        type: 'check_in',
      });
    } finally {
      setIsSendingAllReminders(false);
    }
  };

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
        subtitle={`Pemantauan Bimbingan Real-Time · ${currentUser?.name ?? ''}`}
        onOpenNotifications={onOpenNotifications}
        onOpenProfile={onOpenProfile}
      />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-5 space-y-5">
        {isSimulatingLoad ? (
          <SkeletonDashboard />
        ) : (
          <>
            {/* Interactive Filter & Live Sync Toolbar */}
            <section
              aria-label="Filter analitik bimbingan"
              className="bg-white rounded-2xl p-3.5 shadow-xs border border-slate-200/70 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="inline-flex rounded-xl bg-slate-100 p-1">
                  {([7, 14, 30] as const).map((days) => (
                    <button
                      key={days}
                      type="button"
                      onClick={() => setRangeDays(days)}
                      className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors interactive-press ${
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
                    Unit:
                  </label>
                  <select
                    id="pem-unit-filter"
                    value={unitFilter}
                    onChange={(e) => setUnitFilter(e.target.value)}
                    className="min-h-[38px] px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 max-w-[220px]"
                  >
                    <option value="all">Semua Unit Kerja</option>
                    {myUnits.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {onGoToQr && hasPermission('pembimbing-qr') && (
                  <button
                    type="button"
                    onClick={onGoToQr}
                    className="min-h-[36px] px-3 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors interactive-press"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>Buat QR Absensi</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setLiveSync((v) => !v)}
                  aria-pressed={liveSync}
                  className={`min-h-[36px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors interactive-press ${
                    liveSync
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Radio className="w-3.5 h-3.5" />
                  <span>{liveSync ? 'Auto-Sync 30d' : 'Auto-Sync Nonaktif'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleManualSync()}
                  disabled={isSyncing}
                  aria-label="Segarkan data kehadiran sekarang"
                  className="min-h-[36px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 transition-colors interactive-press disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin text-brand-600' : ''}`} />
                  <span className="tabular-nums">{formatWibClock(lastSyncedAt)} WIB</span>
                </button>
              </div>
            </section>

            {/* Summary Strip */}
            <StaggerContainer
              stagger={0.055}
              className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3"
            >
              {summaryCards.map((c) => {
                const Icon = c.Icon;
                const inner = (
                  <>
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-3 top-0 h-px bg-gradient-to-r from-transparent via-brand-400/50 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200"
                    />
                    <div className="flex items-start justify-between gap-2 relative z-10">
                      <div>
                        <span className="text-xs font-medium text-slate-500 group-hover:text-slate-700 transition-colors block">
                          {c.label}
                        </span>
                        <AnimatedMetricValue
                          value={c.value}
                          className="text-2xl font-extrabold text-slate-900 mt-1"
                        />
                      </div>
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-3 ${c.tone}`}
                      >
                        <Icon className="w-4 h-4" aria-hidden="true" />
                      </div>
                    </div>
                  </>
                );

                return (
                  <StaggerItem key={c.label}>
                    {c.onClick ? (
                      <motion.button
                        type="button"
                        onClick={c.onClick}
                        whileHover={{ y: -4, scale: 1.025 }}
                        whileTap={{ scale: 0.97 }}
                        transition={SNAPPY_SPRING}
                        className="group relative w-full h-full bg-white rounded-2xl p-4 shadow-xs hover:shadow-lg hover:shadow-brand-900/10 border border-slate-200/70 hover:border-brand-300/90 text-left transition-[box-shadow,border-color] duration-200 overflow-hidden focus-visible:outline-2 focus-visible:outline-brand-600"
                      >
                        {inner}
                      </motion.button>
                    ) : (
                      <motion.div
                        whileHover={{ y: -4, scale: 1.025 }}
                        whileTap={{ scale: 0.985 }}
                        transition={SNAPPY_SPRING}
                        className="group relative h-full bg-white rounded-2xl p-4 shadow-xs hover:shadow-lg hover:shadow-brand-900/10 border border-slate-200/70 hover:border-brand-200/90 transition-[box-shadow,border-color] duration-200 overflow-hidden"
                      >
                        {inner}
                      </motion.div>
                    )}
                  </StaggerItem>
                );
              })}
            </StaggerContainer>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <UniformTodayCard
                uniforms={dailyUniforms}
                todayIso={todayIso}
                breakStart={settings.breakStart}
                breakEnd={settings.breakEnd}
                workRules={settings.workRules}
              />
              <SchoolPeriodOverviewCard
                students={myStudentsAll}
                schedules={schoolSchedules}
                todayIso={todayIso}
              />
            </div>

            {/* Charts Row 1 */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <section className="lg:col-span-2 bg-white rounded-2xl p-5 shadow-xs border border-slate-200/70 space-y-3 interactive-surface">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Tren Kehadiran Real-Time ({rangeDays} Hari Kerja)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Kombinasi status kehadiran harian dan tren persentase (%) mahasiswa bimbingan
                  </p>
                </div>
                <AttendanceStackedBarChart data={trendSeries} height={250} />
              </section>

              <section className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200/70 space-y-3 interactive-surface">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Kedatangan Hari Ini
                  </h2>
                  <p className="text-xs text-slate-500">
                    Sebaran jam masuk bimbingan Anda ({todayStats.hadir + todayStats.terlambat} hadir)
                  </p>
                </div>
                <CheckInArrivalChart data={todayArrivalBuckets} height={220} />
              </section>
            </div>

            {/* Rekapitulasi Kehadiran Mingguan */}
            <section className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200/70 space-y-4 interactive-surface">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <CalendarRange className="w-4 h-4 text-brand-600" />
                    <h2 className="text-base font-bold text-slate-900">
                      Rekapitulasi Kehadiran Mingguan
                    </h2>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Agregasi tren kehadiran per minggu kerja (Senin–Jumat) mahasiswa bimbingan Anda
                  </p>
                </div>
                <div className="inline-flex rounded-xl bg-slate-100 p-1">
                  {([4, 6, 8] as const).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setWeeklyWeeksCount(w)}
                      className={`min-h-[32px] px-3 rounded-lg text-xs font-semibold transition-colors interactive-press ${
                        weeklyWeeksCount === w
                          ? 'bg-white text-brand-700 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {w} Minggu
                    </button>
                  ))}
                </div>
              </div>
              <WeeklyAttendanceRecapChart data={weeklyRecapSeries} height={320} />
            </section>

            {/* Charts Row 2: Donut + Per-student bar + Not checked in today */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <section className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200/70 space-y-3 interactive-surface">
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

              <section className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200/70 space-y-3 interactive-surface">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Persentase per Mahasiswa (%)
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
                  height={Math.max(220, perStudentBars.length * 28)}
                />
              </section>

              <section className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200/70 space-y-3 interactive-surface">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Belum Absen Hari Ini
                    </h2>
                    <p className="text-xs text-slate-500">
                      Mahasiswa yang belum scan QR unit kerja
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status="belum" customLabel={`${todayStats.belum} orang`} size="xs" />
                    {todayStats.belum > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleRemindAllStudents()}
                        disabled={isSendingAllReminders}
                        className="min-h-[30px] px-2.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors shadow-2xs interactive-press disabled:opacity-60"
                        title="Kirim notifikasi pengingat absen ke seluruh mahasiswa bimbingan yang belum absen"
                      >
                        <BellRing className={`w-3.5 h-3.5 ${isSendingAllReminders ? 'animate-bounce' : ''}`} />
                        <span>{isSendingAllReminders ? 'Mengirim...' : 'Ingatkan Semua'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {todayStats.notCheckedIn.length === 0 ? (
                  <EmptyState
                    icon={CheckCircle2}
                    title="Semua Mahasiswa Sudah Tercatat"
                    description="Seluruh mahasiswa bimbingan Anda sudah melakukan presensi atau memiliki status izin hari ini."
                  />
                ) : (
                  <div className="divide-y divide-slate-100">
                    {todayStats.notCheckedIn.map((s) => {
                      const isRemindingThis = remindingStudentId === s.id;
                      return (
                        <div
                          key={s.id}
                          className="w-full min-h-[56px] py-2.5 px-2 rounded-xl hover:bg-slate-50 flex items-center justify-between gap-3 text-left transition-colors"
                        >
                          <button
                            type="button"
                            onClick={onGoToSiswa}
                            className="flex items-center gap-3 min-w-0 text-left flex-1"
                          >
                            <div className="w-9 h-9 rounded-full bg-slate-100 text-slate-700 text-xs font-bold flex items-center justify-center shrink-0">
                              {s.avatarInitials}
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-slate-900 truncate hover:text-brand-600 transition-colors">
                                {s.name}
                              </p>
                              <p className="text-xs text-slate-500 truncate">
                                NIM {s.nis} · {getStudentLocationName(s, locations)}
                              </p>
                            </div>
                          </button>
                          <div className="flex items-center gap-2 shrink-0">
                            <StatusBadge status="belum" size="xs" />
                            <button
                              type="button"
                              onClick={() => void handleRemindStudent(s.id)}
                              disabled={isRemindingThis}
                              className="min-h-[30px] px-2.5 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors interactive-press disabled:opacity-50"
                              title={`Kirim notifikasi pengingat absen ke ${s.name}`}
                            >
                              <Bell className={`w-3 h-3 ${isRemindingThis ? 'animate-spin text-amber-600' : 'text-amber-700'}`} />
                              <span>{isRemindingThis ? '...' : 'Ingatkan'}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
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
