import type { Holiday } from '../types/absenku.js';

export const MAX_HOLIDAY_RANGE_DAYS = 366;

function parseIsoUtcMs(dateIso: string): number | null {
  const parts = dateIso.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  const [y, m, d] = parts;
  const ms = Date.UTC(y, m - 1, d);
  const dt = new Date(ms);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return ms;
}

export function isValidIsoDate(dateIso: string): boolean {
  return parseIsoUtcMs(dateIso) !== null;
}

function toIsoUtc(ms: number): string {
  const dt = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function addDaysIso(dateIso: string, days: number): string {
  const ms = parseIsoUtcMs(dateIso);
  if (ms === null) return dateIso;
  return toIsoUtc(ms + days * 86_400_000);
}

/** Inclusive day count between two ISO dates, or null when invalid/reversed. */
export function countRangeDays(startIso: string, endIso: string): number | null {
  const start = parseIsoUtcMs(startIso);
  const end = parseIsoUtcMs(endIso);
  if (start === null || end === null || end < start) return null;
  return Math.round((end - start) / 86_400_000) + 1;
}

/** Every ISO date in [start, end] inclusive; null when invalid or over the cap. */
export function enumerateDateRange(
  startIso: string,
  endIso: string,
  maxDays: number = MAX_HOLIDAY_RANGE_DAYS
): string[] | null {
  const total = countRangeDays(startIso, endIso);
  if (total === null || total > maxDays) return null;
  return Array.from({ length: total }, (_, i) => addDaysIso(startIso, i));
}

export interface HolidayGroup {
  key: string;
  name: string;
  type: Holiday['type'];
  startDate: string;
  endDate: string;
  rows: Holiday[];
}

/**
 * Collapses consecutive-day holidays sharing name + type into one group so a
 * bulk-added range renders as a single readable entry. Input order is ignored;
 * each group stays sorted by date.
 */
export function groupConsecutiveHolidays(rows: Holiday[]): HolidayGroup[] {
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));
  const groups: HolidayGroup[] = [];
  for (const row of sorted) {
    const last = groups[groups.length - 1];
    const extendsLast =
      last &&
      last.name === row.name &&
      last.type === row.type &&
      addDaysIso(last.endDate, 1) === row.date;
    if (extendsLast) {
      last.rows.push(row);
      last.endDate = row.date;
    } else {
      groups.push({
        key: `${row.name}|${row.type}|${row.date}`,
        name: row.name,
        type: row.type,
        startDate: row.date,
        endDate: row.date,
        rows: [row],
      });
    }
  }
  return groups;
}
