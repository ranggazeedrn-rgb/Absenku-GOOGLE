import { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Building2,
  CheckCircle2,
  FileSpreadsheet,
  FileWarning,
  QrCode,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.js';
import {
  buildDailyTrendSeries,
  summarizeAttendanceByStatus,
} from '../../utils/attendanceLogic.js';
import { buildWorkingDatesBeforeToday } from '../../data/mockData.js';
import { TopHeader } from '../../components/layout/TopHeader.js';
import {
  AttendanceStackedBarChart,
  HorizontalComparisonBarChart,
  StatusDonutChart,
} from '../../components/ui/Charts.js';
import { SkeletonDashboard } from '../../components/ui/StateViews.js';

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
    todayIso,
    isSimulatingLoad,
    hasPermission,
  } = useApp();

  const [rangeDays, setRangeDays] = useState<7 | 14 | 30>(30);
  const [unitFilter, setUnitFilter] = useState<string>('all');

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

  const unitBars = useMemo(() => {
    const dateSet = new Set(trendDates);
    return locations.map((loc) => {
      const recs = attendance.filter(
        (a) => a.locationId === loc.id && dateSet.has(a.date)
      );
      const sum = summarizeAttendanceByStatus(recs);
      const shortName = loc.name.match(/\(([^)]+)\)/)?.[1]
        ? `${loc.name.split('(')[0].trim().slice(0, 14)} (${loc.name.match(/\(([^)]+)\)/)?.[1]})`
        : loc.name.length > 20
        ? loc.name.slice(0, 19) + '…'
        : loc.name;
      return {
        name: shortName,
        value: sum.attendanceRate,
      };
    });
  }, [locations, attendance, trendDates]);

  const supervisorPendingBars = useMemo(() => {
    return supervisors.map((sup) => ({
      name: sup.name.split(',')[0],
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
      label: 'Unit Kerja & Barcode',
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
        subtitle="Ringkasan PKL Kampus Universitas Mayasari Bakti"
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
              aria-label="Filter grafik dasbor"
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
                <label htmlFor="admin-unit-filter" className="text-xs font-semibold text-slate-500 shrink-0">
                  Unit Kerja:
                </label>
                <select
                  id="admin-unit-filter"
                  value={unitFilter}
                  onChange={(e) => setUnitFilter(e.target.value)}
                  className="min-h-[38px] px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 max-w-[240px]"
                >
                  <option value="all">Semua Unit Kerja</option>
                  {locations.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
            </section>

            {/* KPI Cards */}
            <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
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
                  <div
                    key={card.label}
                    className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200/70 flex items-start justify-between gap-2"
                  >
                    <div>
                      <span className="text-xs font-medium text-slate-500 block">
                        {card.label}
                      </span>
                      <span className="text-2xl font-extrabold text-slate-900 tabular-nums mt-1 block">
                        {card.value}
                      </span>
                    </div>
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${card.tone}`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                  </div>
                );
              })}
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
                    className="min-h-[52px] px-4 py-3 rounded-2xl bg-white border border-slate-200/80 hover:border-brand-300 hover:bg-brand-50/40 shadow-xs flex items-center justify-between gap-2 text-left transition-colors"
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

            {/* Charts Row 1 */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <section className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200/70 space-y-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Tren Kehadiran {rangeDays} Hari Kerja
                  </h2>
                  <p className="text-xs text-slate-500">
                    Ketuk status untuk menyaring atau beralih ke tampilan tren persentase (%)
                  </p>
                </div>
                <AttendanceStackedBarChart data={trendSeries} height={240} />
              </section>

              <section className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200/70 space-y-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Komposisi Status Kehadiran
                  </h2>
                  <p className="text-xs text-slate-500">
                    Ketuk segmen donat atau baris keterangan untuk menyorot detail proporsi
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
            </div>

            {/* Charts Row 2 */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <section className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200/70 space-y-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Kehadiran per Unit Kerja (%)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Perbandingan kedisiplinan antar unit kerja Kampus Universitas Mayasari Bakti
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

              <section className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200/70 space-y-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Jurnal &amp; Izin Menunggu per Pembimbing
                  </h2>
                  <p className="text-xs text-slate-500">
                    Antrean verifikasi aktif untuk setiap dosen pembimbing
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
          </>
        )}
      </main>
    </div>
  );
}
