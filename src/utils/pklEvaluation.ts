import type { AttendanceRecord } from '../types/absenku.js';

export interface EvaluationScoreInput {
  disciplineScore: number;
  attitudeScore: number;
  performanceScore: number;
  reportScore: number;
}

export interface GradeInfo {
  grade: string;
  predicate: string;
}

export interface PklProgressSummary {
  totalWorkingDays: number;
  elapsedWorkingDays: number;
  remainingWorkingDays: number;
  progressPercent: number;
  hasStarted: boolean;
  isCompleted: boolean;
}

export function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

/**
 * Weighted final PKL score:
 * - Kedisiplinan & Kehadiran: 25%
 * - Sikap & Etika Kerja: 25%
 * - Kinerja & Kompetensi Teknis: 30%
 * - Laporan & Jurnal PKL: 20%
 */
export function computeFinalScore(input: EvaluationScoreInput): number {
  const d = clampScore(input.disciplineScore);
  const a = clampScore(input.attitudeScore);
  const p = clampScore(input.performanceScore);
  const r = clampScore(input.reportScore);
  const weighted = d * 0.25 + a * 0.25 + p * 0.3 + r * 0.2;
  return Math.round(weighted * 10) / 10;
}

export function scoreToGrade(finalScore: number): GradeInfo {
  if (finalScore >= 85) return { grade: 'A', predicate: 'Sangat Baik' };
  if (finalScore >= 80) return { grade: 'A-', predicate: 'Sangat Baik' };
  if (finalScore >= 75) return { grade: 'B+', predicate: 'Baik' };
  if (finalScore >= 70) return { grade: 'B', predicate: 'Baik' };
  if (finalScore >= 60) return { grade: 'C', predicate: 'Cukup' };
  return { grade: 'D', predicate: 'Perlu Pembinaan' };
}

export function suggestDisciplineScore(records: AttendanceRecord[]): number {
  if (records.length === 0) return 85;
  let points = 0;
  for (const r of records) {
    if (r.status === 'hadir') points += 100;
    else if (r.status === 'terlambat') points += 85;
    else if (r.status === 'izin' || r.status === 'sakit') points += 75;
    else points += 0;
  }
  return clampScore(points / records.length);
}

function parseIsoUtc(dateIso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso.trim());
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatUtcIso(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Computes Mon–Fri working-day progress for a PKL cohort/placement excluding campus holidays.
 */
export function calculatePklProgress(
  startDateIso: string,
  endDateIso: string,
  todayIso: string,
  holidayDates: string[] = []
): PklProgressSummary {
  const start = parseIsoUtc(startDateIso);
  const end = parseIsoUtc(endDateIso);
  const today = parseIsoUtc(todayIso);

  if (!start || !end || !today || end < start) {
    return {
      totalWorkingDays: 0,
      elapsedWorkingDays: 0,
      remainingWorkingDays: 0,
      progressPercent: 0,
      hasStarted: false,
      isCompleted: false,
    };
  }

  const holidaySet = new Set(holidayDates);
  let totalWorkingDays = 0;
  let elapsedWorkingDays = 0;

  const cursor = new Date(start.getTime());
  while (cursor <= end) {
    const dow = cursor.getUTCDay();
    const iso = formatUtcIso(cursor);
    if (dow !== 0 && dow !== 6 && !holidaySet.has(iso)) {
      totalWorkingDays += 1;
      if (cursor <= today) {
        elapsedWorkingDays += 1;
      }
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  const remainingWorkingDays = Math.max(0, totalWorkingDays - elapsedWorkingDays);
  const progressPercent =
    totalWorkingDays > 0 ? Math.min(100, Math.round((elapsedWorkingDays / totalWorkingDays) * 100)) : 0;

  return {
    totalWorkingDays,
    elapsedWorkingDays,
    remainingWorkingDays,
    progressPercent,
    hasStarted: today >= start,
    isCompleted: today > end || (totalWorkingDays > 0 && elapsedWorkingDays >= totalWorkingDays),
  };
}
