import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateCheckInStatus,
  getWibTimeParts,
  summarizeAttendanceByStatus,
  buildWeeklyAttendanceRecap,
  countPendingVerifications,
  parseAndValidateUserCsv,
  calculateHaversineDistanceMeters,
  validateScannedUnitBarcode,
} from './attendanceLogic.js';
import type {
  AttendanceRecord,
  JournalEntry,
  LeaveRequest,
  PklLocation,
  User,
} from '../types/absenku.js';

test('evaluateCheckInStatus respects 08:00 + 15m tolerance rule', () => {
  assert.equal(evaluateCheckInStatus('07:45', '08:00', 15), 'hadir');
  assert.equal(evaluateCheckInStatus('08:00', '08:00', 15), 'hadir');
  assert.equal(evaluateCheckInStatus('08:15', '08:00', 15), 'hadir');
  assert.equal(evaluateCheckInStatus('08:16', '08:00', 15), 'terlambat');
  assert.equal(evaluateCheckInStatus('09:10', '08:00', 15), 'terlambat');
});

test('validateScannedUnitBarcode matches assigned campus work unit barcode and rejects wrong unit', () => {
  const units: PklLocation[] = [
    {
      id: 'unit-1',
      name: 'UPT TIPD Kampus UMB',
      address: 'Gedung Rektorat Lt. 2',
      barcodeCode: 'UMB-UNIT-TIPD-01',
      lat: -7.33,
      lng: 108.22,
      radiusMeters: 100,
      workStart: '08:00',
      workEnd: '16:00',
      toleranceMinutes: 15,
      active: true,
    },
    {
      id: 'unit-2',
      name: 'BAAK Kampus UMB',
      address: 'Gedung Rektorat Lt. 1',
      barcodeCode: 'UMB-UNIT-BAAK-02',
      lat: -7.33,
      lng: 108.22,
      radiusMeters: 100,
      workStart: '08:00',
      workEnd: '16:00',
      toleranceMinutes: 15,
      active: true,
    },
  ];

  const validRes = validateScannedUnitBarcode('umb-unit-tipd-01', units[0], units);
  assert.equal(validRes.valid, true);
  assert.equal(validRes.matchedUnitName, 'UPT TIPD Kampus UMB');

  const wrongUnitRes = validateScannedUnitBarcode('UMB-UNIT-BAAK-02', units[0], units);
  assert.equal(wrongUnitRes.valid, false);
  assert.match(wrongUnitRes.reason ?? '', /BAAK Kampus UMB/);

  const unknownRes = validateScannedUnitBarcode('RANDOM-123', units[0], units);
  assert.equal(unknownRes.valid, false);
  assert.match(unknownRes.reason ?? '', /tidak terdaftar/);
});

test('getWibTimeParts converts UTC timestamp accurately to WIB (UTC+7)', () => {
  const sample = new Date(Date.UTC(2026, 11, 10, 0, 5, 10));
  const wib = getWibTimeParts(sample);
  assert.equal(wib.dateIso, '2026-12-10');
  assert.equal(wib.timeFormatted, '07:05:10');
  assert.equal(wib.hmFormatted, '07:05');
  assert.equal(wib.fullDateIndonesian, 'Kamis, 10 Desember 2026');
});

test('summarizeAttendanceByStatus aggregates counts and attendance rate', () => {
  const records: AttendanceRecord[] = [
    { id: '1', studentId: 's1', locationId: 'unit-1', date: '2026-12-01', status: 'hadir' },
    { id: '2', studentId: 's1', locationId: 'unit-1', date: '2026-12-02', status: 'terlambat' },
    { id: '3', studentId: 's1', locationId: 'unit-1', date: '2026-12-03', status: 'izin' },
    { id: '4', studentId: 's1', locationId: 'unit-1', date: '2026-12-04', status: 'sakit' },
    { id: '5', studentId: 's1', locationId: 'unit-1', date: '2026-12-05', status: 'alpa' },
  ];
  const summary = summarizeAttendanceByStatus(records);
  assert.equal(summary.hadir, 1);
  assert.equal(summary.terlambat, 1);
  assert.equal(summary.izin, 2);
  assert.equal(summary.alpa, 1);
  assert.equal(summary.total, 5);
  assert.equal(summary.attendanceRate, 40);
});

test('countPendingVerifications filters by supervisor when provided', () => {
  const journals: JournalEntry[] = [
    {
      id: 'j1',
      studentId: 's1',
      pembimbingId: 'p1',
      date: '2026-12-09',
      activity: 'Setup',
      description: 'Desc',
      durationMinutes: 60,
      status: 'menunggu',
      createdAt: '2026-12-09',
    },
    {
      id: 'j2',
      studentId: 's2',
      pembimbingId: 'p2',
      date: '2026-12-09',
      activity: 'Setup',
      description: 'Desc',
      durationMinutes: 60,
      status: 'disetujui',
      createdAt: '2026-12-09',
    },
  ];
  const leaves: LeaveRequest[] = [
    {
      id: 'l1',
      studentId: 's1',
      pembimbingId: 'p1',
      type: 'izin',
      startDate: '2026-12-10',
      endDate: '2026-12-10',
      reason: 'Acara keluarga',
      status: 'menunggu',
      createdAt: '2026-12-09',
    },
  ];
  assert.deepEqual(countPendingVerifications(journals, leaves, 'p1'), {
    pendingJournals: 1,
    pendingLeaves: 1,
    total: 2,
  });
  assert.deepEqual(countPendingVerifications(journals, leaves, 'p2'), {
    pendingJournals: 0,
    pendingLeaves: 0,
    total: 0,
  });
});

test('parseAndValidateUserCsv distinguishes valid and invalid rows with reasons', () => {
  const existing: User[] = [
    {
      id: 'u1',
      name: 'Rizky Pratama',
      email: 'siswa1@absenku.test',
      password: 'password',
      role: 'siswa',
      nis: '2401001',
      phone: '0812',
      active: true,
      avatarInitials: 'RP',
    },
  ];
  const csv = [
    'nama,email,role,nim,prodi,telepon',
    'Bagus Santoso,bagus@absenku.test,siswa,2401099,S1 Teknik Informatika,081312345678',
    'Duplikat Email,siswa1@absenku.test,siswa,2401098,S1 Teknik Informatika,0813',
    'NIM Pendek,pendek@absenku.test,siswa,123,S1 Teknik Informatika,0813',
  ].join('\n');

  const results = parseAndValidateUserCsv(csv, existing);
  assert.equal(results.length, 3);
  assert.equal(results[0].valid, true);
  assert.equal(results[1].valid, false);
  assert.match(results[1].errorReason ?? '', /Email sudah terdaftar/);
  assert.equal(results[2].valid, false);
  assert.match(results[2].errorReason ?? '', /NIM mahasiswa wajib/);
});

test('calculateHaversineDistanceMeters returns near-zero for identical coordinates', () => {
  assert.equal(calculateHaversineDistanceMeters(-7.3274, 108.2207, -7.3274, 108.2207), 0);
  const d = calculateHaversineDistanceMeters(-7.3274, 108.2207, -7.3304, 108.2207);
  assert.ok(d > 300 && d < 360);
});

test('buildWeeklyAttendanceRecap groups records into calendar weeks with attendance rates', () => {
  const records: AttendanceRecord[] = [
    // Week 1 (Dec 01 - Dec 05, 2026)
    { id: '1', studentId: 's1', locationId: 'l1', date: '2026-12-01', status: 'hadir' },
    { id: '2', studentId: 's2', locationId: 'l1', date: '2026-12-02', status: 'hadir' },
    { id: '3', studentId: 's3', locationId: 'l1', date: '2026-12-03', status: 'terlambat' },
    { id: '4', studentId: 's4', locationId: 'l1', date: '2026-12-04', status: 'alpa' },
    // Current Week (Dec 08 - Dec 12, 2026)
    { id: '5', studentId: 's1', locationId: 'l1', date: '2026-12-08', status: 'hadir' },
    { id: '6', studentId: 's2', locationId: 'l1', date: '2026-12-09', status: 'hadir' },
  ];

  const recap = buildWeeklyAttendanceRecap(records, 4, '2026-12-11');
  assert.equal(recap.length, 4);

  // The last item is the current week
  const currentWeek = recap[recap.length - 1];
  assert.ok(currentWeek.weekLabel.includes('Minggu Ini'));
  assert.equal(currentWeek.hadir, 2);
  assert.equal(currentWeek.total, 2);
  assert.equal(currentWeek.attendanceRate, 100);

  // Previous week
  const prevWeek = recap[recap.length - 2];
  assert.equal(prevWeek.hadir, 2);
  assert.equal(prevWeek.terlambat, 1);
  assert.equal(prevWeek.alpa, 1);
  assert.equal(prevWeek.total, 4);
  assert.equal(prevWeek.attendanceRate, 75); // (2+1)/4 = 75%
  assert.equal(prevWeek.onTimeRate, 50); // 2/4 = 50%
});
