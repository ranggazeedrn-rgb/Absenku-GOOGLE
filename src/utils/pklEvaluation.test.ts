import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculatePklProgress,
  computeFinalScore,
  scoreToGrade,
  suggestDisciplineScore,
} from './pklEvaluation.js';
import type { AttendanceRecord } from '../types/absenku.js';

test('computeFinalScore computes weighted average accurately', () => {
  // 80*0.25 + 90*0.25 + 88*0.30 + 85*0.20 = 20 + 22.5 + 26.4 + 17 = 85.9
  const score = computeFinalScore({
    disciplineScore: 80,
    attitudeScore: 90,
    performanceScore: 88,
    reportScore: 85,
  });
  assert.equal(score, 85.9);
  assert.equal(scoreToGrade(score).grade, 'A');
  assert.equal(scoreToGrade(76).grade, 'B+');
  assert.equal(scoreToGrade(55).grade, 'D');
});

test('suggestDisciplineScore weights attendance statuses properly', () => {
  const sample: AttendanceRecord[] = [
    { id: '1', studentId: 's1', locationId: 'u1', date: '2026-08-03', status: 'hadir' },
    { id: '2', studentId: 's1', locationId: 'u1', date: '2026-08-04', status: 'hadir' },
    { id: '3', studentId: 's1', locationId: 'u1', date: '2026-08-05', status: 'terlambat' },
    { id: '4', studentId: 's1', locationId: 'u1', date: '2026-08-06', status: 'izin' },
  ];
  // (100 + 100 + 85 + 75) / 4 = 90
  assert.equal(suggestDisciplineScore(sample), 90);
  assert.equal(suggestDisciplineScore([]), 85);
});

test('calculatePklProgress counts Mon-Fri working days and excludes holidays', () => {
  // 2026-08-03 (Mon) to 2026-08-14 (Fri) = 10 weekdays, minus 1 holiday = 9 working days
  const progress = calculatePklProgress(
    '2026-08-03',
    '2026-08-14',
    '2026-08-07',
    ['2026-08-05']
  );
  assert.equal(progress.totalWorkingDays, 9);
  assert.equal(progress.elapsedWorkingDays, 4); // Mon, Tue, Thu, Fri (Wed is holiday)
  assert.equal(progress.remainingWorkingDays, 5);
  assert.equal(progress.progressPercent, 44);
  assert.equal(progress.hasStarted, true);
  assert.equal(progress.isCompleted, false);
});
