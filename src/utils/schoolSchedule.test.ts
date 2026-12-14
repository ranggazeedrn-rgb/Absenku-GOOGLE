import test from 'node:test';
import assert from 'node:assert/strict';
import type { DailyUniform, SchoolSchedule } from '../types/absenku.js';
import {
  calculateScheduleDuration,
  findSchoolScheduleForOrigin,
  getDaysBetween,
  getSchedulePeriodStatus,
  getUniformDayInfo,
  getWaveLabel,
  normalizeSchoolName,
  sortUniforms,
} from './schoolSchedule.js';

const schedules: SchoolSchedule[] = [
  {
    id: 'sch-1',
    schoolName: 'SMK Muhammadiyah',
    wave: 1,
    startDate: '2026-12-07',
    endDate: '2027-04-07',
    status: 'aktif',
    aliases: ['SMK Muhammadiyah Tasikmalaya'],
  },
  {
    id: 'sch-2',
    schoolName: 'SMKN 4',
    wave: 2,
    startDate: '2027-01-11',
    endDate: '2027-05-11',
    status: 'aktif',
    aliases: ['SMK Negeri 4 Tasikmalaya'],
  },
];

const uniforms: DailyUniform[] = [
  { id: 'u3', dayOfWeek: 3, label: 'Rabu', uniform: 'Batik' },
  { id: 'u1', dayOfWeek: 1, label: 'Senin', uniform: 'Kemeja putih' },
  { id: 'u5', dayOfWeek: 5, label: 'Jumat', uniform: 'Baju koko' },
];

test('normalizeSchoolName menyamakan variasi penulisan sekolah', () => {
  assert.equal(
    normalizeSchoolName('SMK Negeri 4 Tasikmalaya'),
    normalizeSchoolName('SMKN 4')
  );
  assert.equal(
    normalizeSchoolName('SMK Muhammadiyah Kota Tasikmalaya'),
    normalizeSchoolName('SMK Muhammadiyah')
  );
});

test('findSchoolScheduleForOrigin mencocokkan nama utama, alias, dan mengabaikan arsip', () => {
  assert.equal(
    findSchoolScheduleForOrigin('SMK Negeri 4 Tasikmalaya', schedules)?.id,
    'sch-2'
  );
  assert.equal(
    findSchoolScheduleForOrigin('SMK Muhammadiyah Tasikmalaya', schedules)?.id,
    'sch-1'
  );
  assert.equal(findSchoolScheduleForOrigin('SMK Lain', schedules), undefined);
  assert.equal(
    findSchoolScheduleForOrigin('SMK Negeri 4 Tasikmalaya', [
      { ...schedules[1], status: 'arsip' },
    ]),
    undefined
  );
});

test('getSchedulePeriodStatus menghitung status dari tanggal', () => {
  assert.equal(getSchedulePeriodStatus(schedules[0], '2026-12-06'), 'akan-datang');
  assert.equal(getSchedulePeriodStatus(schedules[0], '2026-12-07'), 'aktif');
  assert.equal(getSchedulePeriodStatus(schedules[0], '2027-04-07'), 'aktif');
  assert.equal(getSchedulePeriodStatus(schedules[0], '2027-04-08'), 'selesai');
});

test('calculateScheduleDuration menghitung total hari inklusif dan bulan', () => {
  const duration = calculateScheduleDuration('2026-12-07', '2026-12-13');
  assert.equal(duration.totalDays, 7);
  assert.equal(duration.label, '7 hari');

  const longDuration = calculateScheduleDuration('2026-12-07', '2027-04-07');
  assert.equal(longDuration.totalDays, 122);
  assert.equal(longDuration.months, 4);
  assert.equal(longDuration.label, '122 hari · ±4 bulan');
  assert.equal(calculateScheduleDuration('2027-04-07', '2026-12-07').label, '-');
});

test('getUniformDayInfo mendeteksi Senin dan akhir pekan', () => {
  const monday = getUniformDayInfo(uniforms, '2026-12-07');
  assert.equal(monday.dayOfWeek, 1);
  assert.equal(monday.dayLabel, 'Senin');
  assert.equal(monday.isWeekend, false);
  assert.equal(monday.uniform?.uniform, 'Kemeja putih');

  const sunday = getUniformDayInfo(uniforms, '2026-12-13');
  assert.equal(sunday.isWeekend, true);
  assert.equal(sunday.uniform, undefined);
});

test('sortUniforms mengurutkan Senin-Jumat dan menyaring akhir pekan', () => {
  const sorted = sortUniforms([
    ...uniforms,
    { id: 'u0', dayOfWeek: 0, label: 'Minggu', uniform: 'Bebas' },
    { id: 'u6', dayOfWeek: 6, label: 'Sabtu', uniform: 'Bebas' },
  ]);
  assert.deepEqual(
    sorted.map((item) => item.dayOfWeek),
    [1, 3, 5]
  );
});

test('getDaysBetween dan getWaveLabel memberi label periode yang benar', () => {
  assert.equal(getDaysBetween('2026-12-14', '2027-01-11'), 28);
  assert.equal(getWaveLabel(1, '2026-12-07'), 'Gelombang 1 · Desember');
  assert.equal(getWaveLabel(2, '2027-01-11'), 'Gelombang 2 · Januari');
});
