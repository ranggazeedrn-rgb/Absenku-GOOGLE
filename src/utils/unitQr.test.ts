import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDefaultQrLabel,
  computeQrExpiresAt,
  computeQrTokenStatus,
  formatRotationCountdown,
  isValidDurationMode,
  parseManagedUnitQrPayload,
  resolveAllowedQrWorkUnits,
} from './unitQr.js';
import type { PklLocation } from '../types/absenku.js';

const MOCK_UNITS: PklLocation[] = [
  {
    id: 'unit-1',
    name: 'UPT TIPD',
    address: 'Gedung A',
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
    name: 'BAAK',
    address: 'Gedung B',
    barcodeCode: 'UMB-UNIT-BAAK-02',
    lat: -7.33,
    lng: 108.22,
    radiusMeters: 100,
    workStart: '08:00',
    workEnd: '16:00',
    toleranceMinutes: 15,
    active: true,
  },
  {
    id: 'unit-3',
    name: 'Arsip Lama',
    address: 'Gedung C',
    barcodeCode: 'UMB-UNIT-ARSIP-03',
    lat: -7.33,
    lng: 108.22,
    radiusMeters: 100,
    workStart: '08:00',
    workEnd: '16:00',
    toleranceMinutes: 15,
    active: false,
  },
];

test('isValidDurationMode validates supported modes only', () => {
  assert.equal(isValidDurationMode('1_hour'), true);
  assert.equal(isValidDurationMode('today'), true);
  assert.equal(isValidDurationMode('dynamic_45s'), true);
  assert.equal(formatRotationCountdown(600), '10:00');
  assert.equal(formatRotationCountdown(599), '09:59');
  assert.equal(formatRotationCountdown(45), '00:45');
  assert.equal(formatRotationCountdown(0), '00:00');
  assert.equal(isValidDurationMode('permanent'), true);
  assert.equal(isValidDurationMode('invalid'), false);
});

test('computeQrExpiresAt produces expected expiration timestamps', () => {
  const fixedNow = Date.parse('2026-06-15T02:00:00.000Z'); // 09:00 WIB
  const oneHour = computeQrExpiresAt('1_hour', fixedNow);
  assert.equal(oneHour, '2026-06-15T03:00:00.000Z');

  const today = computeQrExpiresAt('today', fixedNow);
  assert.equal(today, new Date('2026-06-15T23:59:59+07:00').toISOString());

  assert.equal(
    computeQrExpiresAt('dynamic_45s', fixedNow),
    new Date('2026-06-15T23:59:59+07:00').toISOString()
  );
  assert.equal(
    computeQrExpiresAt('permanent', fixedNow),
    new Date(fixedNow + 30 * 24 * 60 * 60 * 1000).toISOString()
  );
});

test('computeQrTokenStatus distinguishes aktif, kedaluwarsa, and dicabut', () => {
  const now = Date.parse('2026-06-15T05:00:00.000Z');
  assert.equal(
    computeQrTokenStatus({ isActive: false, expiresAt: null }, now),
    'dicabut'
  );
  assert.equal(
    computeQrTokenStatus(
      { isActive: true, expiresAt: '2026-06-15T04:00:00.000Z' },
      now
    ),
    'kedaluwarsa'
  );
  assert.equal(
    computeQrTokenStatus(
      { isActive: true, expiresAt: '2026-06-15T06:00:00.000Z' },
      now
    ),
    'aktif'
  );
  assert.equal(
    computeQrTokenStatus({ isActive: true, expiresAt: null }, now),
    'aktif'
  );
});

test('parseManagedUnitQrPayload parses static and dynamic managed QR strings', () => {
  const parsed = parseManagedUnitQrPayload('UMB-QR|UMB-UNIT-TIPD-01|ABCDEF123456|998877665544');
  assert.equal(parsed.isManagedUnitQr, true);
  assert.equal(parsed.isDynamicSession, false);
  assert.equal(parsed.barcodeCode, 'UMB-UNIT-TIPD-01');

  const parsedDyn = parseManagedUnitQrPayload(
    'UMB-QRDYN|UMB-UNIT-BAAK-02|AABBCC112233|1234567|112233445566'
  );
  assert.equal(parsedDyn.isManagedUnitQr, true);
  assert.equal(parsedDyn.isDynamicSession, true);
  assert.equal(parsedDyn.barcodeCode, 'UMB-UNIT-BAAK-02');
  assert.equal(parsedDyn.windowIndex, 1234567);

  // Legacy static dynamic token: parses as managed but has no window, so
  // the server rejects it instead of accepting a replayable screenshot.
  const legacyDyn = parseManagedUnitQrPayload('UMB-QRDYN|UMB-UNIT-BAAK-02|AABBCC112233|112233445566');
  assert.equal(legacyDyn.isManagedUnitQr, true);
  assert.equal(legacyDyn.isDynamicSession, true);
  assert.equal(legacyDyn.windowIndex, undefined);

  const plain = parseManagedUnitQrPayload('UMB-UNIT-TIPD-01');
  assert.equal(plain.isManagedUnitQr, false);
});

test('resolveAllowedQrWorkUnits enforces admin, bound pembimbing, and fail-closed unbound', () => {
  const adminUnits = resolveAllowedQrWorkUnits(
    { id: 'adm-1', role: 'admin' },
    MOCK_UNITS,
    [],
    []
  );
  assert.equal(adminUnits.length, 3);

  const boundPembimbing = resolveAllowedQrWorkUnits(
    { id: 'pem-1', role: 'pembimbing' },
    MOCK_UNITS,
    [{ role: 'siswa', active: true, pembimbingId: 'pem-1', locationId: 'unit-1' }],
    []
  );
  assert.deepEqual(
    boundPembimbing.map((u) => u.id),
    ['unit-1']
  );

  const unboundPembimbing = resolveAllowedQrWorkUnits(
    { id: 'pem-2', role: 'pembimbing' },
    MOCK_UNITS,
    [],
    []
  );
  // Fail-closed: no supervised students means no QR units at all.
  assert.deepEqual(unboundPembimbing, []);

  const siswaUnits = resolveAllowedQrWorkUnits(
    { id: 'sis-1', role: 'siswa' },
    MOCK_UNITS,
    [],
    []
  );
  assert.equal(siswaUnits.length, 0);
});

test('buildDefaultQrLabel formats Indonesian unit daily label', () => {
  const label = buildDefaultQrLabel('UPT TIPD', new Date('2026-06-15T02:00:00.000Z'));
  assert.equal(label, 'QR Harian UPT TIPD · 15/06/2026');
});
