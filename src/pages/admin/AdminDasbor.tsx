import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BellRing,
  BookOpen,
  Building2,
  CalendarRange,
  CheckCircle2,
  FileSpreadsheet,
  FileWarning,
  QrCode,
  Radio,
  RefreshCw,
  Send,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.js';
import {
  buildDailyTrendSeries,
  buildWeeklyAttendanceRecap,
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
import {
  AnimatedMetricValue,
  StaggerContainer,
  StaggerItem,
} from '../../components/ui/MotionPrimitives.js';
import { AttendanceHeatmap30Days } from '../../components/ui/AttendanceHeatmap30Days.js';
import { GeofenceValidationSummary } from '../../components/ui/GeofenceValidationSummary.js';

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

export function AdminDasbor({
  onOpenNotifications,
  onOpenProfile,
  onNavigate,
}: {
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
  onNavigate: (page: string) => void;
}) {
  const {
    users,
    locations,
    attendance,
    journals,
    leaves,
    holidays,
    schoolSchedules,
    settings,
    todayIso,
    isSyncing,
    refreshData,
    hasPermission,
    sendAttendanceReminders,
  } = useApp();

  const [rangeDays, setRangeDays] = useState<7 | 14 | 30>(30);
  const [weeklyWeeksCount, setWeeklyWeeksCount] = useState<4 | 6 | 8>(6);
  const [unitFilter, setUnitFilter] = useState<string>('all');
  const [liveSync, setLiveSync] = useState(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date>(() => new Date());
  const [isSendingReminder, setIsSendingReminder] = useState(false);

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

  const students = useMemo(() => {
    const all = users.filter((u) => u.role === 'siswa');
    return unitFilter === 'all' ? all : all.filter((s) => s.locationId === unitFilter);
  }, [users, unitFilter]);

  const supervisors = useMemo(
    () => users.filter((u) => u.role === 'pembimbing'),
    [users]
  );
  const activeUnits = useMemo(() => locations.filter((l) => l.active), [locations]);

  const trendDates = useMemo(() => {
    const past = buildWorkingDatesBeforeToday(rangeDays - 1, todayIso);
    return [...past, todayIso];
  }, [rangeDays, todayIso]);

  const scopedAttendance = useMemo(() => {
    const dateSet = new Set(trendDates);
    return attendance.filter(
      (a) =>
        dateSet.has(a.date) &&
        (unitFilter === 'all' || a.locationId === unitFilter)
    );
  }, [attendance, trendDates, unitFilter]);

  const unitScopedAttendance = useMemo(
    () =>
      unitFilter === 'all'
        ? attendance
        : attendance.filter((a) => a.locationId === unitFilter),
    [attendance, unitFilter]
  );

  const todayArrivalBuckets = useMemo(
    () => buildArrivalDistribution(scopedAttendance, todayIso),
    [scopedAttendance, todayIso]
  );

  const todayCheckInTotal = useMemo(
    () => todayArrivalBuckets.reduce((sum, b) => sum + b.count, 0),
    [todayArrivalBuckets]
  );

  const overallSummary = useMemo(
    () => summarizeAttendanceByStatus(scopedAttendance),
    [scopedAttendance]
  );

  const pendingJournalsCount = useMemo(
    () => journals.filter((j) => j.status === 'menunggu').length,
    [journals]
  );
  const pendingLeavesCount = useMemo(
    () => leaves.filter((l) => l.status === 'menunggu').length,
    [leaves]
  );

  const trendSeries = useMemo(
    () => buildDailyTrendSeries(scopedAttendance, trendDates),
    [scopedAttendance, trendDates]
  );

  const weeklyRecapSeries = useMemo(
    () => buildWeeklyAttendanceRecap(scopedAttendance, weeklyWeeksCount, todayIso),
    [scopedAttendance, weeklyWeeksCount, todayIso]
  );

  const checkedInTodayIds = useMemo(() => {
    const set = new Set<string>();
    for (const r of attendance) {
      if (r.date === todayIso && (r.status === 'hadir' || r.status === 'terlambat')) {
        set.add(r.studentId);
      }
    }
    return set;
  }, [attendance, todayIso]);

  const studentsNotCheckedInToday = useMemo(() => {
    return students.filter((s) => !checkedInTodayIds.has(s.id));
  }, [students, checkedInTodayIds]);

  const handleSendReminderToAll = async () => {
    if (studentsNotCheckedInToday.length === 0) return;
    setIsSendingReminder(true);
    try {
      await sendAttendanceReminders({
        studentIds: studentsNotCheckedInToday.map((s) => s.id),
        type: 'check_in',
      });
    } finally {
      setIsSendingReminder(false);
    }
  };

  const unitBars = useMemo(() => {
    const dateSet = new Set(trendDates);
    return locations.map((loc) => {
      const recs = attendance.filter(
        (a) => a.locationId === loc.id && dateSet.has(a.date)
      );
      const sum = summarizeAttendanceByStatus(recs);
      return {
        name: loc.name,
        title: loc.name,
        value: sum.attendanceRate,
      };
    });
  }, [locations, attendance, trendDates]);

  const supervisorPendingBars = useMemo(() => {
    return supervisors.map((sup) => ({
      name: sup.name.split(',')[0],
      title: sup.name,
      value: journals.filter((j) => j.pembimbingId === sup.id && j.status === 'menunggu')
        .length,
      secondaryValue: leaves.filter(
        (l) => l.pembimbingId === sup.id && l.status === 'menunggu'
      ).length,
    }));
  }, [supervisors, journals, leaves]);

  const shortcuts = [
    {
      label: 'Kelola Pengguna',
      Icon: UserPlus,
      page: 'admin-pengguna' as const,
      allowed: hasPermission('admin-pengguna'),
    },
    {
      label: 'Unit Kerja & QR',
      Icon: QrCode,
      page: 'admin-lokasi' as const,
      allowed: hasPermission('admin-lokasi'),
    },
    {
      label: 'Penempatan Mahasiswa',
      Icon: Building2,
      page: 'admin-penempatan' as const,
      allowed: hasPermission('admin-penempatan'),
    },
    {
      label: 'Manajemen Peran',
      Icon: ShieldCheck,
      page: 'admin-peran' as const,
      allowed: hasPermission('admin-peran') || hasPermission('action.manage_roles'),
    },
    {
      label: 'Unduh Laporan',
      Icon: FileSpreadsheet,
      page: 'admin-laporan' as const,
      allowed: hasPermission('admin-laporan'),
    },
  ].filter((s) => s.allowed);

  return (
    <div className="min-h-dvh pb-floating-nav">
      <TopHeader
        title="Dasbor Admin"
        subtitle="Pemantauan Kehadiran Real-Time Kampus Universitas Mayasari Bakti"
        onOpenNotifications={onOpenNotifications}
        onOpenProfile={onOpenProfile}
      />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-5 space-y-5">
        <>
            {/* Interactive Filter & Live Sync Toolbar */}
            <section
              aria-label="Filter grafik dasbor"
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
                  <label htmlFor="admin-unit-filter" className="text-xs font-semibold text-slate-500 shrink-0">
                    Unit:
                  </label>
                  <select
                    id="admin-unit-filter"
                    value={unitFilter}
                    onChange={(e) => setUnitFilter(e.target.value)}
                    className="min-h-[38px] px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 max-w-[220px]"
                  >
                    <option value="all">Semua Unit Kerja</option>
                    {locations.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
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
                  aria-label="Segarkan statistik kehadiran sekarang"
                  className="min-h-[36px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 transition-colors interactive-press disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin text-brand-600' : ''}`} />
                  <span className="tabular-nums">{formatWibClock(lastSyncedAt)} WIB</span>
                </button>
              </div>
            </section>

            {/* KPI Cards */}
            <StaggerContainer className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {[
                {
                  label: 'Mahasiswa PKL',
                  value: students.length,
                  Icon: Users,
                  tone: 'text-brand-700 bg-brand-50',
                },
                {
                  label: 'Pembimbing',
                  value: supervisors.length,
                  Icon: Users,
                  tone: 'text-slate-700 bg-slate-100',
                },
                {
                  label: 'Unit Kerja Aktif',
                  value: activeUnits.length,
                  Icon: Building2,
                  tone: 'text-sky-700 bg-sky-50',
                },
                {
                  label: `Kehadiran (${rangeDays}h)`,
                  value: `${overallSummary.attendanceRate}%`,
                  Icon: CheckCircle2,
                  tone: 'text-emerald-700 bg-emerald-50',
                },
                {
                  label: 'Jurnal Menunggu',
                  value: pendingJournalsCount,
                  Icon: BookOpen,
                  tone: 'text-amber-700 bg-amber-50',
                },
                {
                  label: 'Izin Menunggu',
                  value: pendingLeavesCount,
                  Icon: FileWarning,
                  tone: 'text-rose-700 bg-rose-50',
                },
              ].map((card) => {
                const Icon = card.Icon;
                return (
                  <StaggerItem key={card.label}>
                    <div className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200/70 flex items-start justify-between gap-2 interactive-surface h-full">
                      <div>
                        <span className="text-xs font-medium text-slate-500 block">
                          {card.label}
                        </span>
                        <AnimatedMetricValue
                          value={card.value}
                          className="text-2xl font-extrabold text-slate-900 mt-1"
                        />
                      </div>
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${card.tone}`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                    </div>
                  </StaggerItem>
                );
              })}
            </StaggerContainer>

            {/* Attendance Reminder Action Bar */}
            <section
              aria-label="Pengingat presensi mahasiswa"
              className="bg-gradient-to-r from-brand-50/90 via-emerald-50/70 to-teal-50/50 rounded-2xl p-4 border border-brand-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 interactive-surface"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-brand-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                  <BellRing className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900">
                      Pengingat Presensi Mahasiswa Hari Ini
                    </h3>
                    <span
                      data-testid="admin-not-checked-in-count"
                      className="px-2 py-0.5 rounded-md bg-white border border-brand-200 text-brand-800 text-xs font-extrabold tabular-nums shadow-2xs"
                    >
                      {studentsNotCheckedInToday.length} Belum Absen
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    Kirimkan notifikasi pengingat ke perangkat mahasiswa yang belum melakukan scan presensi barcode unit kerja sebelum batas toleransi (08:15 WIB).
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleSendReminderToAll}
                disabled={isSendingReminder || studentsNotCheckedInToday.length === 0}
                className="min-h-[42px] px-4 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:bg-brand-300 text-white text-xs font-bold inline-flex items-center justify-center gap-2 shadow-xs transition-colors whitespace-nowrap shrink-0 interactive-press"
              >
                <BellRing className="w-4 h-4" />
                <span>
                  {isSendingReminder
                    ? 'Mengirim Notifikasi...'
                    : studentsNotCheckedInToday.length === 0
                    ? 'Semua Sudah Absen'
                    : 'Ingatkan Semua Belum Absen'}
                </span>
              </button>
            </section>

            {/* Quick Action Shortcuts */}
            {shortcuts.length > 0 && (
              <section
                aria-label="Pintasan aksi"
                className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5"
              >
                {shortcuts.map((sc) => {
                  const Icon = sc.Icon;
                  return (
                    <button
                      key={sc.page}
                      type="button"
                      onClick={() => onNavigate(sc.page)}
                      className="min-h-[52px] px-4 py-3 rounded-2xl bg-white border border-slate-200/80 hover:border-brand-300 hover:bg-brand-50/40 shadow-xs flex items-center justify-between gap-2 text-left transition-colors interactive-surface interactive-press"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Icon className="w-4 h-4 text-brand-600 shrink-0" />
                        <span className="text-xs sm:text-sm font-bold text-slate-800 truncate">
                          {sc.label}
                        </span>
                      </div>
                      <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>
                  );
                })}
              </section>
            )}

            {/* Weekly Attendance Recap Chart */}
            <section
              aria-label="Grafik rekapitulasi kehadiran mingguan"
              className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200/70 space-y-3.5 interactive-surface"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <CalendarRange className="w-5 h-5 text-brand-600" />
                    <h2 className="text-base font-bold text-slate-900">
                      Rekapitulasi Kehadiran Mingguan
                    </h2>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Perbandingan tren status dan kurva persentase kehadiran antarminggu kerja ({weeklyWeeksCount} minggu)
                  </p>
                </div>

                <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl shrink-0">
                  {([4, 6, 8] as const).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setWeeklyWeeksCount(w)}
                      className={`min-h-[32px] px-2.5 rounded-lg text-xs font-semibold transition-colors interactive-press ${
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

              <WeeklyAttendanceRecapChart data={weeklyRecapSeries} height={260} />
            </section>

            {/* Charts Row 1 */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <section className="lg:col-span-2 bg-white rounded-2xl p-5 shadow-xs border border-slate-200/70 space-y-3 interactive-surface">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Tren Kehadiran Harian ({rangeDays} Hari Kerja)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Grafik kombinasi status harian dan kurva rasio kehadiran (%) — ketuk filter untuk analisis
                  </p>
                </div>
                <AttendanceStackedBarChart data={trendSeries} height={255} />
              </section>

              <section className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200/70 space-y-3 interactive-surface">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Gelombang Kedatangan Hari Ini
                    </h2>
                    <p className="text-xs text-slate-500">
                      Distribusi jam scan masuk mahasiswa ({todayCheckInTotal} tercatat)
                    </p>
                  </div>
                </div>
                <CheckInArrivalChart data={todayArrivalBuckets} height={225} />
              </section>
            </div>

            {/* Charts Row 2 */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <section className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200/70 space-y-3 interactive-surface">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Komposisi Status Kehadiran
                  </h2>
                  <p className="text-xs text-slate-500">
                    Proporsi hadir, terlambat, izin, dan alpa selama {rangeDays} hari
                  </p>
                </div>
                <StatusDonutChart
                  slices={[
                    { name: 'Hadir', value: overallSummary.hadir, color: '#10b981' },
                    { name: 'Terlambat', value: overallSummary.terlambat, color: '#f59e0b' },
                    { name: 'Izin / Sakit', value: overallSummary.izin, color: '#0ea5e9' },
                    { name: 'Alpa', value: overallSummary.alpa, color: '#f43f5e' },
                  ]}
                  height={220}
                />
              </section>

              <section className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200/70 space-y-3 interactive-surface">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Kehadiran per Unit Kerja (%)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Perbandingan kedisiplinan antar unit kerja Kampus UMB
                  </p>
                </div>
                <HorizontalComparisonBarChart
                  data={unitBars}
                  primaryName="Kehadiran (%)"
                  domainMax={100}
                  sortable
                  height={220}
                />
              </section>

              <section className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200/70 space-y-3 interactive-surface">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Antrean Verifikasi Pembimbing
                  </h2>
                  <p className="text-xs text-slate-500">
                    Jurnal dan pengajuan izin menunggu validasi pembimbing
                  </p>
                </div>
                <HorizontalComparisonBarChart
                  data={supervisorPendingBars}
                  primaryName="Jurnal Menunggu"
                  primaryColor="#0a7a5a"
                  secondaryName="Izin Menunggu"
                  secondaryColor="#0ea5e9"
                  allowDecimals={false}
                  sortable
                  height={220}
                />
              </section>
            </div>

            {/* Charts Row 3: Heatmap Kalender + Ringkasan Validasi Geofence */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <section className="lg:col-span-7 bg-white rounded-2xl p-5 shadow-xs border border-slate-200/70 space-y-3 interactive-surface min-w-0">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Heatmap Kalender Kehadiran ({rangeDays} Hari)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Pola kehadiran harian {rangeDays} hari terakhir; hari libur dan akhir pekan ditandai terpisah
                  </p>
                </div>
                <AttendanceHeatmap30Days
                  days={rangeDays}
                  todayIso={todayIso}
                  records={unitScopedAttendance}
                  holidays={holidays}
                  schoolSchedules={schoolSchedules}
                />
              </section>

              <section className="lg:col-span-5 bg-white rounded-2xl p-5 shadow-xs border border-slate-200/70 space-y-3 interactive-surface min-w-0">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Ringkasan Validasi Geofence
                  </h2>
                  <p className="text-xs text-slate-500">
                    Kepatuhan jarak scan terhadap radius aktif {settings.geofenceRadiusMeters} m selama {rangeDays} hari
                  </p>
                </div>
                <GeofenceValidationSummary
                  records={scopedAttendance}
                  radiusMeters={settings.geofenceRadiusMeters}
                  requireGeofence={Boolean(settings.requireGeofence)}
                />
              </section>
            </div>
          </>
      </main>
    </div>
  );
}
