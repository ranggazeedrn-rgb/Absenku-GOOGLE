import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  BarChart3,
  CalendarRange,
  CheckCircle2,
  Clock,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  formatIndonesianDate,
  type WeeklyRecapPoint,
} from '../../utils/attendanceLogic.js';

export interface DailyTrendPoint {
  date: string;
  label: string;
  hadir: number;
  terlambat: number;
  izin: number;
  alpa: number;
}

type SeriesKey = 'hadir' | 'terlambat' | 'izin' | 'alpa';

const SERIES_META: Array<{ key: SeriesKey; label: string; color: string }> = [
  { key: 'hadir', label: 'Hadir', color: '#10b981' },
  { key: 'terlambat', label: 'Terlambat', color: '#f59e0b' },
  { key: 'izin', label: 'Izin/Sakit', color: '#0ea5e9' },
  { key: 'alpa', label: 'Alpa', color: '#f43f5e' },
];

export function AttendanceStackedBarChart({
  data,
  height = 260,
}: {
  data: DailyTrendPoint[];
  height?: number;
}) {
  const [chartType, setChartType] = useState<'composed' | 'stacked' | 'rate'>('composed');
  const [visibleSeries, setVisibleSeries] = useState<Record<SeriesKey, boolean>>({
    hadir: true,
    terlambat: true,
    izin: true,
    alpa: true,
  });
  const [selectedDay, setSelectedDay] = useState<DailyTrendPoint | null>(null);

  const enrichedData = useMemo(
    () =>
      data.map((d) => {
        const total = d.hadir + d.terlambat + d.izin + d.alpa;
        const rate = total > 0 ? Math.round(((d.hadir + d.terlambat) / total) * 100) : 0;
        return { ...d, total, rate };
      }),
    [data]
  );

  const activeDay = selectedDay
    ? enrichedData.find((d) => d.date === selectedDay.date) ?? enrichedData[enrichedData.length - 1]
    : enrichedData[enrichedData.length - 1];

  const toggleSeries = (key: SeriesKey) => {
    setVisibleSeries((prev) => {
      const enabledCount = Object.values(prev).filter(Boolean).length;
      if (prev[key] && enabledCount <= 1) return prev;
      return { ...prev, [key]: !prev[key] };
    });
  };

  return (
    <div className="space-y-3 tabular-nums">
      {/* Interactive Controls: Series filters & Chart mode toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Filter status grafik"
        >
          {SERIES_META.map((s) => {
            const active = visibleSeries[s.key];
            return (
              <button
                key={s.key}
                type="button"
                disabled={chartType === 'rate'}
                onClick={() => toggleSeries(s.key)}
                aria-pressed={active}
                className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 border transition-colors interactive-press ${
                  chartType === 'rate'
                    ? 'opacity-40 cursor-not-allowed bg-slate-50 border-slate-200 text-slate-500'
                    : active
                    ? 'bg-white border-slate-300 text-slate-800 shadow-2xs'
                    : 'bg-slate-50 border-slate-200/70 text-slate-400 line-through'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                  style={{ backgroundColor: active ? s.color : '#cbd5e1' }}
                  aria-hidden="true"
                />
                <span>{s.label}</span>
              </button>
            );
          })}
        </div>

        <div className="inline-flex rounded-lg bg-slate-100 p-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setChartType('composed')}
            aria-label="Tampilan kombinasi batang dan kurva persentase"
            className={`min-h-[30px] px-2.5 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
              chartType === 'composed'
                ? 'bg-white text-brand-700 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Kombinasi</span>
          </button>
          <button
            type="button"
            onClick={() => setChartType('stacked')}
            aria-label="Tampilan jumlah status"
            className={`min-h-[30px] px-2.5 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
              chartType === 'stacked'
                ? 'bg-white text-brand-700 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Jumlah</span>
          </button>
          <button
            type="button"
            onClick={() => setChartType('rate')}
            aria-label="Tampilan tren persentase kehadiran"
            className={`min-h-[30px] px-2.5 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
              chartType === 'rate'
                ? 'bg-white text-brand-700 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Tren %</span>
          </button>
        </div>
      </div>

      {/* Selected / Latest Day Live Readout */}
      {activeDay && (
        <div className="rounded-xl bg-slate-50/90 border border-slate-200/70 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-700">
            {formatIndonesianDate(activeDay.date, true)}
            {selectedDay ? ' (Dipilih)' : ' (Terbaru)'}
          </span>
          <div className="flex flex-wrap items-center gap-3 font-semibold">
            <span className="text-emerald-700">Hadir: {activeDay.hadir}</span>
            <span className="text-amber-700">Terlambat: {activeDay.terlambat}</span>
            <span className="text-sky-700">Izin: {activeDay.izin}</span>
            <span className="text-rose-700">Alpa: {activeDay.alpa}</span>
            <span className="text-brand-700 font-bold">{activeDay.rate}%</span>
          </div>
        </div>
      )}

      {/* Chart Canvas */}
      <div style={{ width: '100%', height }}>
        <ResponsiveContainer width="100%" height="100%">
          {chartType === 'composed' ? (
            <ComposedChart
              data={enrichedData}
              margin={{ top: 16, right: 6, left: -18, bottom: 0 }}
              onClick={(state) => {
                const payload = (state as { activePayload?: Array<{ payload: DailyTrendPoint }> })
                  ?.activePayload?.[0]?.payload;
                if (payload) setSelectedDay(payload);
              }}
            >
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#64748b' }}
                tickLine={false}
                axisLine={{ stroke: '#e2e8f0' }}
                minTickGap={20}
              />
              <YAxis
                yAxisId="left"
                tick={{ fontSize: 11, fill: '#64748b' }}
                tickLine={false}
                axisLine={false}
                allowDecimals={false}
              />
              <YAxis
                yAxisId="right"
                orientation="right"
                domain={[0, 105]}
                ticks={[0, 20, 40, 60, 80, 100]}
                tick={{ fontSize: 11, fill: '#0a7a5a' }}
                tickLine={false}
                axisLine={false}
                unit="%"
                width={38}
              />
              <Tooltip
                cursor={{ fill: 'rgba(10, 122, 90, 0.06)' }}
                contentStyle={{
                  borderRadius: '12px',
                  border: '1px solid #e2e8f0',
                  fontSize: '12px',
                  boxShadow: '0 8px 24px rgba(15,23,42,0.08)',
                }}
                formatter={(value, name) =>
                  name === 'Tingkat Kehadiran'
                    ? [`${value ?? 0}%`, String(name)]
                    : [String(value ?? 0), String(name)]
                }
              />
              {visibleSeries.hadir && (
                <Bar
                  yAxisId="left"
                  dataKey="hadir"
                  name="Hadir"
                  stackId="a"
                  fill="#10b981"
                  animationDuration={450}
                />
              )}
              {visibleSeries.terlambat && (
                <Bar
                  yAxisId="left"
                  dataKey="terlambat"
                  name="Terlambat"
                  stackId="a"
                  fill="#f59e0b"
                  animationDuration={450}
                />
              )}
              {visibleSeries.izin && (
                <Bar
                  yAxisId="left"
                  dataKey="izin"
                  name="Izin/Sakit"
                  stackId="a"
                  fill="#0ea5e9"
                  animationDuration={450}
                />
              )}
              {visibleSeries.alpa && (
                <Bar
                  yAxisId="left"
                  dataKey="alpa"
                  name="Alpa"
                  stackId="a"
                  fill="#f43f5e"
                  radius={[4, 4, 0, 0]}
                  animationDuration={450}
                />
              )}
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="rate"
                name="Tingkat Kehadiran"
                stroke="#064e3b"
                strokeWidth={2.2}
                dot={{ r: 2.5, fill: '#064e3b', strokeWidth: 0 }}
                activeDot={{ r: 5, fill: '#0d946d', stroke: '#ffffff', strokeWidth: 2 }}
                animationDuration={550}
              />
            </ComposedChart>
          ) : chartType === 'stacked' ? (
            <BarChart
              data={enrichedData}
              margin={{ top: 16, right: 8, left: -18, bottom: 0 }}
              onClick={(state) => {
                const payload = (state as { activePayload?: Array<{ payload: DailyTrendPoint }> })
                  ?.activePayload?.[0]?.payload;
                if (payload) setSelectedDay(payload);
              }}
            >
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#64748b' }}
                tickLine={false}
                axisLine={{ stroke: '#e2e8f0' }}
                minTickGap={20}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#64748b' }}
                tickLine={false}
                axisLine={false}
                allowDecimals={false}
              />
              <Tooltip
                cursor={{ fill: 'rgba(10, 122, 90, 0.06)' }}
                contentStyle={{
                  borderRadius: '12px',
                  border: '1px solid #e2e8f0',
                  fontSize: '12px',
                  boxShadow: '0 8px 24px rgba(15,23,42,0.08)',
                }}
              />
              {visibleSeries.hadir && (
                <Bar
                  dataKey="hadir"
                  name="Hadir"
                  stackId="a"
                  fill="#10b981"
                  animationDuration={450}
                />
              )}
              {visibleSeries.terlambat && (
                <Bar
                  dataKey="terlambat"
                  name="Terlambat"
                  stackId="a"
                  fill="#f59e0b"
                  animationDuration={450}
                />
              )}
              {visibleSeries.izin && (
                <Bar
                  dataKey="izin"
                  name="Izin/Sakit"
                  stackId="a"
                  fill="#0ea5e9"
                  animationDuration={450}
                />
              )}
              {visibleSeries.alpa && (
                <Bar
                  dataKey="alpa"
                  name="Alpa"
                  stackId="a"
                  fill="#f43f5e"
                  radius={[4, 4, 0, 0]}
                  animationDuration={450}
                />
              )}
            </BarChart>
          ) : (
            <AreaChart
              data={enrichedData}
              margin={{ top: 16, right: 8, left: -18, bottom: 0 }}
              onClick={(state) => {
                const payload = (state as { activePayload?: Array<{ payload: DailyTrendPoint }> })
                  ?.activePayload?.[0]?.payload;
                if (payload) setSelectedDay(payload);
              }}
            >
              <defs>
                <linearGradient id="umbRateFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#0a7a5a" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#0a7a5a" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#64748b' }}
                tickLine={false}
                axisLine={{ stroke: '#e2e8f0' }}
                minTickGap={20}
              />
              <YAxis
                domain={[0, 105]}
                ticks={[0, 20, 40, 60, 80, 100]}
                tick={{ fontSize: 11, fill: '#64748b' }}
                tickLine={false}
                axisLine={false}
                unit="%"
              />
              <Tooltip
                formatter={(val) => [`${val ?? 0}%`, 'Tingkat Kehadiran']}
                contentStyle={{
                  borderRadius: '12px',
                  border: '1px solid #e2e8f0',
                  fontSize: '12px',
                  boxShadow: '0 8px 24px rgba(15,23,42,0.08)',
                }}
              />
              <Area
                type="monotone"
                dataKey="rate"
                name="Kehadiran (%)"
                stroke="#0a7a5a"
                strokeWidth={2.5}
                fill="url(#umbRateFill)"
                activeDot={{ r: 5, fill: '#0a7a5a', stroke: '#ffffff', strokeWidth: 2 }}
                animationDuration={500}
              />
            </AreaChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export interface ArrivalBucketDatum {
  slot: string;
  count: number;
  tone: string;
}

export function formatWibClock(date: Date): string {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);
}

export function buildArrivalDistribution(
  records: Array<{ date: string; checkInTime?: string }>,
  todayIso: string
): ArrivalBucketDatum[] {
  const buckets: ArrivalBucketDatum[] = [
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

export function CheckInArrivalChart({
  data,
  height = 195,
}: {
  data: ArrivalBucketDatum[];
  height?: number;
}) {
  const totalCheckIns = data.reduce((acc, d) => acc + d.count, 0);

  if (totalCheckIns === 0) {
    return (
      <div className="h-[195px] rounded-xl border border-dashed border-slate-200 flex flex-col items-center justify-center text-center px-4 text-xs text-slate-500 gap-1.5">
        <Clock className="w-5 h-5 text-slate-400" />
        <p className="font-semibold text-slate-700">Belum ada presensi masuk tercatat</p>
        <p>Distribusi waktu kedatangan akan diperbarui otomatis saat siswa memindai QR.</p>
      </div>
    );
  }

  return (
    <div className="space-y-2 tabular-nums">
      <div style={{ width: '100%', height }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
            <XAxis
              dataKey="slot"
              tick={{ fontSize: 11, fill: '#64748b' }}
              tickLine={false}
              axisLine={{ stroke: '#e2e8f0' }}
            />
            <YAxis
              allowDecimals={false}
              tick={{ fontSize: 11, fill: '#64748b' }}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip
              cursor={{ fill: 'rgba(10, 122, 90, 0.06)' }}
              formatter={(value) => [`${value ?? 0} siswa`, 'Presensi Masuk']}
              contentStyle={{
                borderRadius: '12px',
                border: '1px solid #e2e8f0',
                fontSize: '12px',
                boxShadow: '0 8px 24px rgba(15,23,42,0.08)',
              }}
            />
            <Bar dataKey="count" radius={[6, 6, 0, 0]} barSize={32} animationDuration={450}>
              {data.map((entry) => (
                <Cell key={entry.slot} fill={entry.tone} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export interface StatusSlice {
  name: string;
  value: number;
  color: string;
}

export function StatusDonutChart({
  slices,
  height = 230,
}: {
  slices: StatusSlice[];
  height?: number;
}) {
  const [focusedName, setFocusedName] = useState<string | null>(null);
  const total = slices.reduce((acc, s) => acc + s.value, 0);
  const focusedSlice = slices.find((s) => s.name === focusedName) ?? null;

  const centerVal = focusedSlice ? focusedSlice.value : total;
  const centerPct =
    focusedSlice && total > 0 ? Math.round((focusedSlice.value / total) * 100) : null;
  const centerLabel = focusedSlice ? focusedSlice.name : 'Total Catatan';

  return (
    <div className="flex flex-col items-center gap-4">
      <div
        style={{ width: '100%', maxWidth: 220, height }}
        className="relative shrink-0 mx-auto"
      >
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={slices}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius={56}
              outerRadius={80}
              paddingAngle={3}
              animationDuration={480}
              onClick={(entry) => {
                const name = (entry as { name?: string })?.name;
                if (name) {
                  setFocusedName((curr) => (curr === name ? null : name));
                }
              }}
            >
              {slices.map((entry) => {
                const dimmed = focusedName !== null && focusedName !== entry.name;
                return (
                  <Cell
                    key={entry.name}
                    fill={entry.color}
                    fillOpacity={dimmed ? 0.3 : 1}
                    stroke={focusedName === entry.name ? '#0f172a' : 'none'}
                    strokeWidth={focusedName === entry.name ? 1.5 : 0}
                    className="cursor-pointer outline-none"
                  />
                );
              })}
            </Pie>
            <Tooltip
              formatter={(value) => {
                const num = Number(value ?? 0);
                const pct = total > 0 ? Math.round((num / total) * 100) : 0;
                return [`${num} (${pct}%)`, 'Jumlah'];
              }}
              contentStyle={{
                borderRadius: '12px',
                border: '1px solid #e2e8f0',
                fontSize: '12px',
              }}
            />
          </PieChart>
        </ResponsiveContainer>

        {/* Center Live Readout */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-4">
          <span className="text-2xl font-extrabold text-slate-900 tabular-nums leading-none">
            {centerPct !== null ? `${centerPct}%` : centerVal}
          </span>
          <span className="text-[11px] font-semibold text-slate-500 mt-1 leading-tight max-w-[120px]">
            {centerLabel}
          </span>
        </div>
      </div>

      {/* Interactive Breakdown Legend */}
      <div className="w-full space-y-2">
        {slices.map((s) => {
          const pct = total > 0 ? Math.round((s.value / total) * 100) : 0;
          const isFocused = focusedName === s.name;
          return (
            <button
              key={s.name}
              type="button"
              onClick={() => setFocusedName((curr) => (curr === s.name ? null : s.name))}
              className={`w-full text-left px-3 py-2 rounded-xl border transition-colors interactive-press ${
                isFocused
                  ? 'bg-slate-50 border-slate-300 shadow-2xs'
                  : 'bg-transparent border-transparent hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between text-sm gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-3 h-3 rounded-sm shrink-0"
                    style={{ backgroundColor: s.color }}
                    aria-hidden="true"
                  />
                  <span className="text-slate-700 font-semibold">{s.name}</span>
                </div>
                <div className="tabular-nums font-bold text-slate-900 shrink-0 whitespace-nowrap">
                  {s.value} <span className="text-xs font-normal text-slate-500">({pct}%)</span>
                </div>
              </div>
              <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full transition-[width] duration-500"
                  style={{ width: `${pct}%`, backgroundColor: s.color }}
                />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export interface HorizontalBarDatum {
  name: string;
  value: number;
  secondaryValue?: number;
  title?: string;
}

export function HorizontalComparisonBarChart({
  data,
  primaryName = 'Kehadiran (%)',
  primaryColor = '#0a7a5a',
  secondaryName,
  secondaryColor = '#0ea5e9',
  height = 250,
  domainMax,
  allowDecimals = true,
  sortable = false,
}: {
  data: HorizontalBarDatum[];
  primaryName?: string;
  primaryColor?: string;
  secondaryName?: string;
  secondaryColor?: string;
  height?: number;
  domainMax?: number;
  allowDecimals?: boolean;
  sortable?: boolean;
}) {
  const [sortOrder, setSortOrder] = useState<'default' | 'desc' | 'asc'>('default');

  const displayData = useMemo(() => {
    if (sortOrder === 'default') return data;
    const copy = [...data];
    copy.sort((a, b) =>
      sortOrder === 'desc' ? b.value - a.value : a.value - b.value
    );
    return copy;
  }, [data, sortOrder]);

  const hasSecondary = Boolean(secondaryName);
  const primaryIsPercent = primaryName.includes('%');
  const secondaryIsPercent = Boolean(secondaryName?.includes('%'));

  const scaleMax = useMemo(() => {
    if (domainMax && domainMax > 0) return domainMax;
    const values = displayData.flatMap((d) =>
      hasSecondary ? [d.value, d.secondaryValue ?? 0] : [d.value]
    );
    const maxValue = Math.max(0, ...values);
    return maxValue > 0 ? maxValue : 1;
  }, [displayData, domainMax, hasSecondary]);

  const formatValue = (value: number, isPercent: boolean) => {
    const safeValue = allowDecimals ? value : Math.round(value);
    return `${safeValue}${isPercent ? '%' : ''}`;
  };

  const toWidth = (value: number) => {
    const pct = Math.max(0, Math.min(100, (value / scaleMax) * 100));
    return `${pct}%`;
  };

  return (
    <div className="space-y-2 tabular-nums">
      {((sortable && data.length > 1) || hasSecondary) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {sortable && data.length > 1 ? (
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'default', label: 'Urutan Awal' },
                  { id: 'desc', label: 'Tertinggi' },
                  { id: 'asc', label: 'Terendah' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSortOrder(opt.id)}
                  className={`min-h-[28px] px-2.5 rounded-lg text-[11px] font-semibold transition-colors interactive-press ${
                    sortOrder === opt.id
                      ? 'bg-brand-50 text-brand-700 border border-brand-200'
                      : 'text-slate-500 hover:bg-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          ) : (
            <span />
          )}

          {hasSecondary && (
            <div className="flex flex-wrap items-center gap-2.5 text-[10px] font-semibold text-slate-500">
              <span className="inline-flex items-center gap-1">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: primaryColor }}
                  aria-hidden="true"
                />
                {primaryName}
              </span>
              <span className="inline-flex items-center gap-1">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: secondaryColor }}
                  aria-hidden="true"
                />
                {secondaryName}
              </span>
            </div>
          )}
        </div>
      )}

      <div className="space-y-1" style={{ minHeight: height }}>
        {displayData.map((item, index) => {
          const secondaryValue = item.secondaryValue ?? 0;
          return (
            <div
              key={`${item.name}-${index}`}
              className="rounded-xl px-2 py-2 hover:bg-slate-50 transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className="min-w-0 truncate text-xs font-semibold text-slate-700"
                  title={item.title ?? item.name}
                >
                  {item.name}
                </span>
                <div className="flex shrink-0 items-center gap-2 whitespace-nowrap text-xs font-bold text-slate-900">
                  <span className="inline-flex items-center gap-1" title={primaryName}>
                    {hasSecondary && (
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: primaryColor }}
                        aria-hidden="true"
                      />
                    )}
                    {formatValue(item.value, primaryIsPercent)}
                  </span>
                  {hasSecondary && (
                    <span
                      className="inline-flex items-center gap-1 text-slate-600"
                      title={secondaryName}
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: secondaryColor }}
                        aria-hidden="true"
                      />
                      {formatValue(secondaryValue, secondaryIsPercent)}
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-1.5 space-y-1">
                <div
                  className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden"
                  title={`${primaryName}: ${formatValue(item.value, primaryIsPercent)}`}
                >
                  <div
                    className="h-full rounded-full transition-[width] duration-500"
                    style={{
                      width: toWidth(item.value),
                      backgroundColor: primaryColor,
                    }}
                  />
                </div>
                {hasSecondary && (
                  <div
                    className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden"
                    title={`${secondaryName}: ${formatValue(secondaryValue, secondaryIsPercent)}`}
                  >
                    <div
                      className="h-full rounded-full transition-[width] duration-500"
                      style={{
                        width: toWidth(secondaryValue),
                        backgroundColor: secondaryColor,
                      }}
                    />
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function WeeklyAttendanceRecapChart({
  data,
  height = 260,
}: {
  data: WeeklyRecapPoint[];
  height?: number;
}) {
  const [chartMode, setChartMode] = useState<'composed' | 'stacked' | 'rate'>('composed');
  const [selectedWeekKey, setSelectedWeekKey] = useState<string | null>(null);

  const selectedWeek = useMemo(() => {
    if (selectedWeekKey) {
      const found = data.find((d) => d.weekKey === selectedWeekKey);
      if (found) return found;
    }
    return data[data.length - 1] ?? null;
  }, [data, selectedWeekKey]);

  const summary = useMemo(() => {
    const validWeeks = data.filter((d) => d.total > 0);
    if (validWeeks.length === 0) {
      return { avgRate: 0, bestWeek: null, totalRecords: 0 };
    }
    const totalRecords = validWeeks.reduce((acc, d) => acc + d.total, 0);
    const avgRate = Math.round(
      validWeeks.reduce((acc, d) => acc + d.attendanceRate, 0) / validWeeks.length
    );
    const bestWeek = [...validWeeks].sort((a, b) => b.attendanceRate - a.attendanceRate)[0] ?? null;
    return { avgRate, bestWeek, totalRecords };
  }, [data]);

  return (
    <div className="space-y-3 tabular-nums">
      {/* Metric summary badges + Mode selector */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200/70 font-semibold">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>
              Rata-rata: <strong>{summary.avgRate}%</strong>
            </span>
          </div>

          {summary.bestWeek && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-brand-50 text-brand-800 border border-brand-200/70 font-semibold">
              <Sparkles className="w-3.5 h-3.5 text-brand-600 shrink-0" />
              <span>
                Terbaik: <strong>{summary.bestWeek.shortLabel}</strong> ({summary.bestWeek.attendanceRate}%)
              </span>
            </div>
          )}

          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 text-slate-700 border border-slate-200 font-medium">
            <span>
              Total: <strong>{summary.totalRecords}</strong> presensi
            </span>
          </div>
        </div>

        <div className="inline-flex rounded-lg bg-slate-100 p-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setChartMode('composed')}
            aria-label="Tampilan kombinasi status dan tren persen mingguan"
            className={`min-h-[30px] px-2.5 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
              chartMode === 'composed'
                ? 'bg-white text-brand-700 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Kombinasi</span>
          </button>

          <button
            type="button"
            onClick={() => setChartMode('stacked')}
            aria-label="Tampilan jumlah status per minggu"
            className={`min-h-[30px] px-2.5 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
              chartMode === 'stacked'
                ? 'bg-white text-brand-700 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Status</span>
          </button>

          <button
            type="button"
            onClick={() => setChartMode('rate')}
            aria-label="Tampilan kurva persentase kehadiran mingguan"
            className={`min-h-[30px] px-2.5 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
              chartMode === 'rate'
                ? 'bg-white text-brand-700 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Tren %</span>
          </button>
        </div>
      </div>

      {/* Chart Canvas */}
      <div style={{ width: '100%', height }}>
        <ResponsiveContainer width="100%" height="100%">
          {chartMode === 'composed' ? (
            <ComposedChart
              data={data}
              margin={{ top: 16, right: 10, left: -14, bottom: 0 }}
              onClick={(state: any) => {
                const clicked = state?.activePayload?.[0]?.payload as WeeklyRecapPoint | undefined;
                if (clicked?.weekKey) setSelectedWeekKey(clicked.weekKey);
              }}
            >
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
              <XAxis
                dataKey="shortLabel"
                tick={{ fontSize: 11, fill: '#64748b' }}
                tickLine={false}
                axisLine={{ stroke: '#e2e8f0' }}
              />
              <YAxis
                yAxisId="left"
                allowDecimals={false}
                tick={{ fontSize: 11, fill: '#64748b' }}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                yAxisId="right"
                orientation="right"
                domain={[0, 105]}
                ticks={[0, 20, 40, 60, 80, 100]}
                unit="%"
                tick={{ fontSize: 11, fill: '#0a7a5a' }}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip
                cursor={{ fill: 'rgba(10, 122, 90, 0.06)' }}
                contentStyle={{
                  borderRadius: '12px',
                  border: '1px solid #e2e8f0',
                  fontSize: '12px',
                  boxShadow: '0 8px 24px rgba(15,23,42,0.08)',
                }}
                formatter={(value, name) => {
                  if (name === 'Kehadiran (%)') return [`${value}%`, name];
                  return [`${value} siswa`, name];
                }}
                labelFormatter={(_label, payload) => {
                  const item = payload?.[0]?.payload as WeeklyRecapPoint | undefined;
                  return item?.weekLabel ?? String(_label);
                }}
              />
              <Bar
                yAxisId="left"
                dataKey="hadir"
                stackId="status"
                fill="#10b981"
                name="Hadir"
                radius={[0, 0, 0, 0]}
                animationDuration={450}
              />
              <Bar
                yAxisId="left"
                dataKey="terlambat"
                stackId="status"
                fill="#f59e0b"
                name="Terlambat"
                radius={[0, 0, 0, 0]}
                animationDuration={450}
              />
              <Bar
                yAxisId="left"
                dataKey="izin"
                stackId="status"
                fill="#0ea5e9"
                name="Izin/Sakit"
                radius={[0, 0, 0, 0]}
                animationDuration={450}
              />
              <Bar
                yAxisId="left"
                dataKey="alpa"
                stackId="status"
                fill="#f43f5e"
                name="Alpa"
                radius={[4, 4, 0, 0]}
                animationDuration={450}
              />
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="attendanceRate"
                stroke="#0a7a5a"
                strokeWidth={2.75}
                name="Kehadiran (%)"
                dot={{ r: 4, fill: '#0a7a5a', stroke: '#ffffff', strokeWidth: 2 }}
                activeDot={{ r: 6, fill: '#065f46' }}
                animationDuration={600}
              />
            </ComposedChart>
          ) : chartMode === 'stacked' ? (
            <BarChart
              data={data}
              margin={{ top: 16, right: 10, left: -14, bottom: 0 }}
              onClick={(state: any) => {
                const clicked = state?.activePayload?.[0]?.payload as WeeklyRecapPoint | undefined;
                if (clicked?.weekKey) setSelectedWeekKey(clicked.weekKey);
              }}
            >
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
              <XAxis
                dataKey="shortLabel"
                tick={{ fontSize: 11, fill: '#64748b' }}
                tickLine={false}
                axisLine={{ stroke: '#e2e8f0' }}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 11, fill: '#64748b' }}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip
                cursor={{ fill: 'rgba(10, 122, 90, 0.06)' }}
                contentStyle={{
                  borderRadius: '12px',
                  border: '1px solid #e2e8f0',
                  fontSize: '12px',
                  boxShadow: '0 8px 24px rgba(15,23,42,0.08)',
                }}
                formatter={(value, name) => [`${value} siswa`, name]}
                labelFormatter={(_label, payload) => {
                  const item = payload?.[0]?.payload as WeeklyRecapPoint | undefined;
                  return item?.weekLabel ?? String(_label);
                }}
              />
              <Bar
                dataKey="hadir"
                stackId="status"
                fill="#10b981"
                name="Hadir"
                radius={[0, 0, 0, 0]}
                animationDuration={450}
              />
              <Bar
                dataKey="terlambat"
                stackId="status"
                fill="#f59e0b"
                name="Terlambat"
                radius={[0, 0, 0, 0]}
                animationDuration={450}
              />
              <Bar
                dataKey="izin"
                stackId="status"
                fill="#0ea5e9"
                name="Izin/Sakit"
                radius={[0, 0, 0, 0]}
                animationDuration={450}
              />
              <Bar
                dataKey="alpa"
                stackId="status"
                fill="#f43f5e"
                name="Alpa"
                radius={[4, 4, 0, 0]}
                animationDuration={450}
              />
            </BarChart>
          ) : (
            <AreaChart
              data={data}
              margin={{ top: 16, right: 10, left: -14, bottom: 0 }}
              onClick={(state: any) => {
                const clicked = state?.activePayload?.[0]?.payload as WeeklyRecapPoint | undefined;
                if (clicked?.weekKey) setSelectedWeekKey(clicked.weekKey);
              }}
            >
              <defs>
                <linearGradient id="weeklyRateGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#0a7a5a" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#0a7a5a" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
              <XAxis
                dataKey="shortLabel"
                tick={{ fontSize: 11, fill: '#64748b' }}
                tickLine={false}
                axisLine={{ stroke: '#e2e8f0' }}
              />
              <YAxis
                domain={[0, 105]}
                ticks={[0, 20, 40, 60, 80, 100]}
                unit="%"
                tick={{ fontSize: 11, fill: '#64748b' }}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip
                cursor={{ stroke: '#0a7a5a', strokeWidth: 1, strokeDasharray: '3 3' }}
                contentStyle={{
                  borderRadius: '12px',
                  border: '1px solid #e2e8f0',
                  fontSize: '12px',
                  boxShadow: '0 8px 24px rgba(15,23,42,0.08)',
                }}
                formatter={(value) => [`${value}%`, 'Tingkat Kehadiran']}
                labelFormatter={(_label, payload) => {
                  const item = payload?.[0]?.payload as WeeklyRecapPoint | undefined;
                  return item?.weekLabel ?? String(_label);
                }}
              />
              <Area
                type="monotone"
                dataKey="attendanceRate"
                stroke="#0a7a5a"
                strokeWidth={2.75}
                fill="url(#weeklyRateGradient)"
                name="Kehadiran (%)"
                dot={{ r: 4, fill: '#0a7a5a', stroke: '#ffffff', strokeWidth: 2 }}
                activeDot={{ r: 6 }}
                animationDuration={500}
              />
            </AreaChart>
          )}
        </ResponsiveContainer>
      </div>

      {/* Interactive Detail Strip for Selected / Latest Week */}
      {selectedWeek && (
        <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 text-brand-700 font-bold">
              <CalendarRange className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="font-bold text-slate-900 truncate">{selectedWeek.weekLabel}</p>
              <p className="text-[11px] text-slate-500">
                Rata-rata <strong>{selectedWeek.averageDailyCheckIns}</strong> presensi/hari kerja
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <span className="px-2 py-0.5 rounded-md bg-emerald-100/70 text-emerald-800 font-bold text-[11px]">
              {selectedWeek.hadir} Hadir
            </span>
            <span className="px-2 py-0.5 rounded-md bg-amber-100/70 text-amber-800 font-bold text-[11px]">
              {selectedWeek.terlambat} Terlambat
            </span>
            <span className="px-2 py-0.5 rounded-md bg-sky-100/70 text-sky-800 font-bold text-[11px]">
              {selectedWeek.izin} Izin
            </span>
            <span className="px-2 py-0.5 rounded-md bg-rose-100/70 text-rose-800 font-bold text-[11px]">
              {selectedWeek.alpa} Alpa
            </span>
            <span className="px-2 py-0.5 rounded-md bg-brand-600 text-white font-extrabold text-[11px]">
              {selectedWeek.attendanceRate}% Hadir
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

