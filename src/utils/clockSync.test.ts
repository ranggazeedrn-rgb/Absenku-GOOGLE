import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCristianOffset,
  setClockOffset,
  getClockOffset,
  getSynchronizedNowMs,
  getSynchronizedWibTime,
  applyServerTimePing,
  resetClockSync,
} from './clockSync.js';

test('calculateCristianOffset computes network jitter compensation accurately', () => {
  // Client sent at 1000, server responded at 1020, client received at 1040
  // RTT = 40, one-way delay = 20. Estimated server time at receive = 1040. Offset = 0
  const sync1 = calculateCristianOffset(1000, 1020, 1040);
  assert.equal(sync1.rttMs, 40);
  assert.equal(sync1.offsetMs, 0);

  // Client clock is 5000ms behind server
  // Client sent at 1000, server was at 6025, client received at 1050
  // RTT = 50, one-way delay = 25. Server at receive = 6050. Offset = 6050 - 1050 = 5000
  const sync2 = calculateCristianOffset(1000, 6025, 1050);
  assert.equal(sync2.rttMs, 50);
  assert.equal(sync2.offsetMs, 5000);
});

test('getSynchronizedNowMs applies clock offset to current timestamp', () => {
  resetClockSync();
  const baseBefore = Date.now();
  assert.equal(getClockOffset(), 0);

  setClockOffset(1500, 30);
  assert.equal(getClockOffset(), 1500);

  const synced = getSynchronizedNowMs();
  assert.ok(synced >= baseBefore + 1490);
  resetClockSync();
});

test('getSynchronizedWibTime extracts millisecond precision and formatted WIB time', () => {
  // Fixed UTC timestamp: 2026-03-15T08:30:45.678Z
  // In WIB (UTC+7): 2026-03-15 15:30:45.678 WIB (Minggu)
  const utcMs = Date.UTC(2026, 2, 15, 8, 30, 45, 678);
  const wib = getSynchronizedWibTime(utcMs);

  assert.equal(wib.dateIso, '2026-03-15');
  assert.equal(wib.hours, 15);
  assert.equal(wib.minutes, 30);
  assert.equal(wib.seconds, 45);
  assert.equal(wib.milliseconds, 678);
  assert.equal(wib.timeFormatted, '15:30:45');
  assert.equal(wib.millisFormatted, '678');
  assert.equal(wib.timeWithMillis, '15:30:45.678');
  assert.equal(wib.hmFormatted, '15:30');
  assert.equal(wib.fullDateIndonesian, 'Minggu, 15 Maret 2026');
});

test('applyServerTimePing smooths drift without abrupt jumps', () => {
  resetClockSync();
  const now = Date.now();
  applyServerTimePing(now + 1000);
  assert.ok(getClockOffset() >= 900 && getClockOffset() <= 1100);

  // Second ping slightly different
  applyServerTimePing(now + 1050);
  assert.ok(getClockOffset() > 0);
  resetClockSync();
});
