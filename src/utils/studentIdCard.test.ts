import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildStudentIdCardPayload,
  formatParticipantCardNumber,
  formatShortIndoDate,
  parseStudentIdCardPayload,
  resolveParticipantPeriod,
} from './studentIdCard.js';
import type { Cohort, Placement, SchoolSchedule, User } from '../types/absenku.js';

const sampleStudent: User = {
  id: 'sis-1',
  name: 'Rizky Pratama',
  email: 'siswa1@absenku.test',
  role: 'siswa',
  nis: '2401001',
  kelas: 'XII RPL 1',
  schoolOrigin: 'SMK Negeri 1 Tasikmalaya',
  phone: '0812-3456-7890',
  active: true,
  cohortId: 'coh-1',
  pembimbingId: 'pem-1',
  locationId: 'unit-1',
  avatarInitials: 'RP',
};

const sampleSchedules: SchoolSchedule[] = [
  {
    id: 'sch-6',
    schoolName: 'SMK Negeri 1 Tasikmalaya',
    wave: 1,
    startDate: '2026-12-07',
    endDate: '2027-04-07',
    status: 'aktif',
    aliases: ['SMKN 1 Tasikmalaya'],
  },
  {
    id: 'sch-5',
    schoolName: 'SMKN 4',
    wave: 2,
    startDate: '2027-01-11',
    endDate: '2027-05-11',
    status: 'aktif',
    aliases: ['SMK Negeri 4 Tasikmalaya'],
  },
];

const sampleCohorts: Cohort[] = [
  {
    id: 'coh-1',
    name: 'PKL Kampus UMB — Semester Ganjil 2026/2027',
    academicYear: '2026/2027',
    startDate: '2026-09-01',
    endDate: '2027-02-28',
    status: 'aktif',
  },
];

const samplePlacements: Placement[] = [
  {
    id: 'plc-1',
    studentId: 'sis-1',
    locationId: 'unit-1',
    pembimbingId: 'pem-1',
    cohortId: 'coh-1',
    startDate: '2026-09-01',
    endDate: '2027-02-28',
    active: true,
  },
];

test('formatParticipantCardNumber formats card ID using start year and sanitized NIS or ID', () => {
  assert.equal(
    formatParticipantCardNumber(sampleStudent, '2026-12-07'),
    'UMB-PKL-2026-2401001'
  );
  assert.equal(
    formatParticipantCardNumber({ id: 'usr_99', nis: undefined }, '2027-01-11'),
    'UMB-PKL-2027-USR99'
  );
});

test('formatShortIndoDate converts ISO date to compact Indonesian date label', () => {
  assert.equal(formatShortIndoDate('2026-12-07'), '7 Des 2026');
  assert.equal(formatShortIndoDate('2027-05-11'), '11 Mei 2027');
});

test('resolveParticipantPeriod prioritizes matched schoolSchedule and handles upcoming status', () => {
  const activePeriod = resolveParticipantPeriod({
    student: sampleStudent,
    schoolSchedules: sampleSchedules,
    placements: samplePlacements,
    cohorts: sampleCohorts,
    todayIso: '2026-12-14',
  });
  assert.equal(activePeriod.waveLabel, 'Gelombang 1 · Desember');
  assert.equal(activePeriod.periodLabel, '7 Des 2026 – 7 Apr 2027');
  assert.equal(activePeriod.statusLabel, 'Aktif PKL');
  assert.equal(activePeriod.statusTone, 'aktif');

  const wave2Student: User = {
    ...sampleStudent,
    id: 'sis-2',
    schoolOrigin: 'SMK Negeri 4 Tasikmalaya',
  };
  const upcomingPeriod = resolveParticipantPeriod({
    student: wave2Student,
    schoolSchedules: sampleSchedules,
    placements: [],
    cohorts: sampleCohorts,
    todayIso: '2026-12-14',
  });
  assert.equal(upcomingPeriod.waveLabel, 'Gelombang 2 · Januari');
  assert.equal(upcomingPeriod.statusLabel, 'Menunggu Jadwal');
  assert.equal(upcomingPeriod.statusTone, 'akan-datang');
});

test('resolveParticipantPeriod falls back cleanly to placement or cohort when school schedule missing', () => {
  const otherStudent: User = {
    ...sampleStudent,
    schoolOrigin: 'SMK Tidak Terdaftar',
  };
  const fallbackPeriod = resolveParticipantPeriod({
    student: otherStudent,
    schoolSchedules: sampleSchedules,
    placements: samplePlacements,
    cohorts: sampleCohorts,
    todayIso: '2026-12-14',
  });
  assert.equal(fallbackPeriod.periodLabel, '1 Sep 2026 – 28 Feb 2027');
  assert.equal(fallbackPeriod.statusLabel, 'Aktif PKL');
});

test('buildStudentIdCardPayload and parseStudentIdCardPayload round-trip cleanly', () => {
  const raw = buildStudentIdCardPayload({
    student: sampleStudent,
    cardNumber: 'UMB-PKL-2026-2401001',
    unitName: 'UPT TIPD',
    supervisorName: 'Dr. Ahmad Fauzi',
    periodLabel: '7 Des 2026 – 7 Apr 2027',
    waveLabel: 'Gelombang 1 · Desember',
  });
  const parsed = parseStudentIdCardPayload(raw);
  assert.ok(parsed);
  assert.equal(parsed?.type, 'ABSENKU_PKL_ID');
  assert.equal(parsed?.cardNo, 'UMB-PKL-2026-2401001');
  assert.equal(parsed?.nama, 'Rizky Pratama');
  assert.equal(parsed?.unit, 'UPT TIPD');

  assert.equal(parseStudentIdCardPayload('{"foo":"bar"}'), null);
  assert.equal(parseStudentIdCardPayload('not-json'), null);
});
