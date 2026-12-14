import type { DailyUniform, SchoolSchedule } from '../types/absenku.js';
import { INDONESIAN_DAYS, INDONESIAN_MONTHS } from './attendanceLogic.js';

export type SchedulePeriodStatus = 'akan-datang' | 'aktif' | 'selesai';

export interface UniformDayInfo {
  dayOfWeek: number;
  dayLabel: string;
  isWeekend: boolean;
  uniform?: DailyUniform;
}

export interface ScheduleDuration {
  totalDays: number;
  months: number;
  label: string;
}

const MS_PER_DAY = 86_400_000;

function parseIsoUtc(dateIso: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso.trim());
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Menyamakan variasi penulisan nama sekolah agar data siswa tetap terhubung
 * ke jadwal PKL yang dibuat admin (sama dengan normalisasi di repository).
 */
export function normalizeSchoolName(value: string): string {
  return value
    .toUpperCase()
    .replace(/\bKABUPATEN\b|\bKAB\.?\b/g, ' ')
    .replace(/\bKOTA\b/g, ' ')
    .replace(/\bTASIKMALAYA\b/g, ' ')
    .replace(/\bNEGERI\b/g, 'N')
    .replace(/[^A-Z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\bSMK N\b/g, 'SMKN');
}

export function findSchoolScheduleForOrigin(
  schoolOrigin: string | undefined,
  schedules: SchoolSchedule[]
): SchoolSchedule | undefined {
  if (!schoolOrigin) return undefined;
  const key = normalizeSchoolName(schoolOrigin);
  if (!key) return undefined;
  return schedules.find(
    (schedule) =>
      schedule.status !== 'arsip' &&
      [schedule.schoolName, ...(Array.isArray(schedule.aliases) ? schedule.aliases : [])].some(
        (candidate) => normalizeSchoolName(candidate) === key
      )
  );
}

export function getSchedulePeriodStatus(
  schedule: Pick<SchoolSchedule, 'startDate' | 'endDate'>,
  todayIso: string
): SchedulePeriodStatus {
  if (todayIso < schedule.startDate) return 'akan-datang';
  if (todayIso > schedule.endDate) return 'selesai';
  return 'aktif';
}

export function getIsoDayOfWeek(dateIso: string): number {
  const parsed = parseIsoUtc(dateIso);
  return parsed ? parsed.getUTCDay() : new Date().getDay();
}

export function getUniformDayInfo(uniforms: DailyUniform[], dateIso: string): UniformDayInfo {
  const dayOfWeek = getIsoDayOfWeek(dateIso);
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
  return {
    dayOfWeek,
    dayLabel: INDONESIAN_DAYS[dayOfWeek] ?? '',
    isWeekend,
    uniform: uniforms.find((item) => item.dayOfWeek === dayOfWeek),
  };
}

export function sortUniforms(uniforms: DailyUniform[]): DailyUniform[] {
  return [...uniforms]
    .filter((item) => item.dayOfWeek >= 1 && item.dayOfWeek <= 5)
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek);
}

export function calculateScheduleDuration(
  startDateIso: string,
  endDateIso: string
): ScheduleDuration {
  const start = parseIsoUtc(startDateIso);
  const end = parseIsoUtc(endDateIso);
  if (!start || !end || end < start) {
    return { totalDays: 0, months: 0, label: '-' };
  }
  const totalDays = Math.floor((end.getTime() - start.getTime()) / MS_PER_DAY) + 1;
  const months = Math.max(1, Math.round(totalDays / 30));
  return {
    totalDays,
    months,
    label: totalDays >= 60 ? `${totalDays} hari · ±${months} bulan` : `${totalDays} hari`,
  };
}

export function getDaysBetween(fromIso: string, toIso: string): number {
  const from = parseIsoUtc(fromIso);
  const to = parseIsoUtc(toIso);
  if (!from || !to) return 0;
  return Math.round((to.getTime() - from.getTime()) / MS_PER_DAY);
}

export function getWaveLabel(wave: number, startDateIso: string): string {
  const monthIdx = Number(startDateIso.split('-')[1]) - 1;
  const monthName = INDONESIAN_MONTHS[monthIdx];
  return monthName ? `Gelombang ${wave} · ${monthName}` : `Gelombang ${wave}`;
}
