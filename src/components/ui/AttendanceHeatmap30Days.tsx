import { useMemo, useState, type CSSProperties } from 'react';
import type {
  AttendanceRecord,
  Holiday,
  SchoolSchedule,
} from '../../types/absenku.js';
import {
  formatIndonesianDateWithDay,
  summarizeAttendanceByStatus,
} from '../../utils/attendanceLogic.js';

const DAY_MS = 86_400_000;
const DAY_LABELS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

type HeatLevel = 'off' | 'empty' | 'low' | 'medium' | 'high' | 'full';

interface DaySummary {
  hadir: number;
  terlambat: number;
  izin: number;
  alpa: number;
  total: number;
  attendanceRate: number;
}

interface DayInfo {
  iso: string;
  day: number;
  isWeekend: boolean;
  summary: DaySummary;
  level: HeatLevel;
  offReason: string | null;
}

const EMPTY_SUMMARY: DaySummary = {
  hadir: 0,
  terlambat: 0,
  izin: 0,
  alpa: 0,
  total: 0,
  attendanceRate: 0,
};

const CELL_STYLES: Record<HeatLevel, string> = {
  off: 'border-slate-200 bg-slate-100 text-slate-500',
  empty: 'border-slate-200/80 bg-slate-50 text-slate-400 hover:bg-slate-100',
  low: 'border-amber-200 bg-amber-100 text-amber-900 hover:bg-amber-200',
  medium: 'border-amber-400 bg-amber-300 text-amber-950 hover:bg-amber-400',
  high: 'border-emerald-400 bg-emerald-300 text-emerald-950 hover:bg-emerald-400',
  full: 'border-emerald-800 text-white hover:opacity-90',
};

const LEGEND_ITEMS: Array<{
  label: string;
  className: string;
  style?: CSSProperties;
}> = [
  { label: 'Kosong/Libur', className: 'border-slate-300 bg-slate-100' },
  { label: 'Rendah', className: 'border-amber-200 bg-amber-100' },
  { label: 'Sedang', className: 'border-amber-400 bg-amber-300' },
  { label: 'Tinggi', className: 'border-emerald-400 bg-emerald-300' },
  {
    label: 'Hadir Penuh',
    className: 'border-emerald-800',
    style: { backgroundColor: '#047857' },
  },
];

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function parseIsoUtc(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function toIsoUtc(date: Date): string {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

function getHeatLevel(summary: DaySummary, isOff: boolean): HeatLevel {
  if (isOff) return 'off';
  if (summary.total === 0) return 'empty';
  if (summary.attendanceRate >= 100) return 'full';
  if (summary.attendanceRate >= 75) return 'high';
  if (summary.attendanceRate >= 50) return 'medium';
  return 'low';
}

export function AttendanceHeatmap30Days({
  days,
  todayIso,
  records,
  holidays,
  schoolSchedules,
}: {
  days: number;
  todayIso: string;
  records: AttendanceRecord[];
  holidays: Holiday[];
  schoolSchedules: SchoolSchedule[];
}) {
  const [selectedIso, setSelectedIso] = useState<string | null>(null);

  const dayEntries = useMemo(() => {
    const end = parseIsoUtc(todayIso);
    if (Number.isNaN(end.getTime())) return [];

    const entries: Array<{ iso: string; day: number; isWeekend: boolean }> = [];
    for (let offset = days - 1; offset >= 0; offset--) {
      const date = new Date(end.getTime() - offset * DAY_MS);
      const dow = date.getUTCDay();
      entries.push({
        iso: toIsoUtc(date),
        day: date.getUTCDate(),
        isWeekend: dow === 0 || dow === 6,
      });
    }
    return entries;
  }, [days, todayIso]);

  const holidayByDate = useMemo(() => {
    const map = new Map<string, Holiday[]>();
    for (const holiday of holidays) {
      const existing = map.get(holiday.date);
      if (existing) existing.push(holiday);
      else map.set(holiday.date, [holiday]);
    }
    return map;
  }, [holidays]);

  const activeSchedules = useMemo(
    () => schoolSchedules.filter((schedule) => schedule.status !== 'arsip'),
    [schoolSchedules]
  );

  const dayInfoMap = useMemo(() => {
    const dateSet = new Set(dayEntries.map((entry) => entry.iso));
    const grouped = new Map<string, AttendanceRecord[]>();

    for (const record of records) {
      if (!dateSet.has(record.date)) continue;
      const bucket = grouped.get(record.date);
      if (bucket) bucket.push(record);
      else grouped.set(record.date, [record]);
    }

    const map = new Map<string, DayInfo>();
    for (const entry of dayEntries) {
      const dayRecords = grouped.get(entry.iso) ?? [];
      const summary = dayRecords.length
        ? summarizeAttendanceByStatus(dayRecords)
        : EMPTY_SUMMARY;
      const dayHolidays = holidayByDate.get(entry.iso) ?? [];
      const offSchedule =
        activeSchedules.length > 0 &&
        !activeSchedules.some(
          (schedule) =>
            entry.iso >= schedule.startDate && entry.iso <= schedule.endDate
        );
      const isOff = entry.isWeekend || dayHolidays.length > 0 || offSchedule;
      const offReason =
        dayHolidays.length > 0
          ? dayHolidays.map((holiday) => holiday.name).join(', ')
          : entry.isWeekend
          ? 'Akhir pekan'
          : offSchedule
          ? 'Di luar jadwal PKL'
          : null;

      map.set(entry.iso, {
        ...entry,
        summary,
        level: getHeatLevel(summary, isOff),
        offReason,
      });
    }
    return map;
  }, [dayEntries, records, holidayByDate, activeSchedules]);

  const weeks = useMemo(() => {
    if (dayEntries.length === 0) return [] as Array<Array<DayInfo | null>>;

    const first = parseIsoUtc(dayEntries[0].iso);
    const last = parseIsoUtc(dayEntries[dayEntries.length - 1].iso);
    const leadingDays = (first.getUTCDay() + 6) % 7;
    const trailingDays = 6 - ((last.getUTCDay() + 6) % 7);
    const gridStartMs = first.getTime() - leadingDays * DAY_MS;
    const gridEndMs = last.getTime() + trailingDays * DAY_MS;

    const columns: Array<Array<DayInfo | null>> = [];
    for (
      let weekStartMs = gridStartMs;
      weekStartMs <= gridEndMs;
      weekStartMs += 7 * DAY_MS
    ) {
      const column: Array<DayInfo | null> = [];
      for (let dow = 0; dow < 7; dow++) {
        const iso = toIsoUtc(new Date(weekStartMs + dow * DAY_MS));
        column.push(dayInfoMap.get(iso) ?? null);
      }
      columns.push(column);
    }
    return columns;
  }, [dayEntries, dayInfoMap]);

  const fallbackIso = dayEntries[dayEntries.length - 1]?.iso ?? todayIso;
  const activeIso =
    selectedIso && dayInfoMap.has(selectedIso) ? selectedIso : fallbackIso;
  const activeInfo = dayInfoMap.get(activeIso);
  const activeSummary = activeInfo?.summary ?? EMPTY_SUMMARY;

  const detailItems = [
    { label: 'Hadir', value: activeSummary.hadir, color: '#047857' },
    { label: 'Terlambat', value: activeSummary.terlambat, color: '#d97706' },
    { label: 'Izin / Sakit', value: activeSummary.izin, color: '#0284c7' },
    { label: 'Alpa', value: activeSummary.alpa, color: '#e11d48' },
  ];

  return (
    <div className="space-y-3.5">
      {/* Contribution-style calendar grid */}
      <div className="overflow-x-auto pb-1">
        <div className="min-w-max flex gap-1.5">
          <div className="flex flex-col gap-1 pr-1">
            {DAY_LABELS.map((label, index) => (
              <div
                key={label}
                className={`flex h-8 w-7 items-center text-[10px] font-semibold sm:h-9 ${
                  index >= 5 ? 'text-slate-400' : 'text-slate-600'
                }`}
              >
                {label}
              </div>
            ))}
          </div>

          <div className="flex gap-1">
            {weeks.map((week, weekIndex) => (
              <div key={`week-${weekIndex}`} className="flex flex-col gap-1">
                {week.map((cell, dayIndex) => {
                  if (!cell) {
                    return (
                      <div
                        key={`empty-${weekIndex}-${dayIndex}`}
                        className="h-8 w-8 sm:h-9 sm:w-9"
                        aria-hidden="true"
                      />
                    );
                  }

                  const isActive = cell.iso === activeIso;
                  const cellStyle =
                    cell.level === 'full'
                      ? { backgroundColor: '#047857', borderColor: '#065f46' }
                      : undefined;
                  const ariaLabel = `${formatIndonesianDateWithDay(cell.iso)}, ${
                    cell.offReason
                      ? `libur: ${cell.offReason}`
                      : `${cell.summary.attendanceRate}% kehadiran, ${cell.summary.hadir} hadir, ${cell.summary.terlambat} terlambat, ${cell.summary.izin} izin/sakit, ${cell.summary.alpa} alpa`
                  }`;

                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      onMouseEnter={() => setSelectedIso(cell.iso)}
                      onFocus={() => setSelectedIso(cell.iso)}
                      onClick={() => setSelectedIso(cell.iso)}
                      aria-label={ariaLabel}
                      aria-pressed={isActive}
                      title={`${formatIndonesianDateWithDay(cell.iso)} · ${
                        cell.offReason ?? `${cell.summary.attendanceRate}% kehadiran`
                      }`}
                      className={`flex h-8 w-8 items-center justify-center rounded-lg border text-[11px] font-bold tabular-nums transition-colors focus:outline-none focus:ring-2 focus:ring-brand-600 sm:h-9 sm:w-9 ${
                        CELL_STYLES[cell.level]
                      } ${isActive ? 'ring-2 ring-brand-600 ring-offset-1' : ''}`}
                      style={cellStyle}
                    >
                      {cell.day}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] font-medium text-slate-600">
        {LEGEND_ITEMS.map((item) => (
          <span key={item.label} className="inline-flex items-center gap-1.5">
            <span
              className={`h-3 w-3 rounded-[4px] border ${item.className}`}
              style={item.style}
              aria-hidden="true"
            />
            {item.label}
          </span>
        ))}
      </div>

      {/* Selected day detail panel */}
      {activeInfo && (
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900">
                {formatIndonesianDateWithDay(activeInfo.iso)}
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                {activeInfo.offReason
                  ? `Libur / tidak terjadwal: ${activeInfo.offReason}`
                  : activeInfo.summary.total === 0
                  ? 'Belum ada catatan presensi pada tanggal ini'
                  : 'Arahkan kursor atau ketuk tanggal lain untuk detail'}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Kehadiran
              </p>
              <p
                className={`text-sm font-extrabold tabular-nums ${
                  activeSummary.total > 0 ? 'text-emerald-700' : 'text-slate-400'
                }`}
              >
                {activeSummary.total > 0
                  ? `${activeSummary.attendanceRate}%`
                  : '—'}
              </p>
            </div>
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {detailItems.map((item) => (
              <div
                key={item.label}
                className="rounded-lg border border-slate-200/70 bg-white px-2.5 py-2"
              >
                <div className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-500">
                  <span
                    className="h-1.5 w-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: item.color }}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </div>
                <p className="mt-0.5 text-sm font-extrabold text-slate-900 tabular-nums">
                  {item.value}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
