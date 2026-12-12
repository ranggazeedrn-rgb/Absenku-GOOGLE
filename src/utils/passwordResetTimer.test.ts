import test from 'node:test';
import assert from 'node:assert/strict';
import type { PasswordResetRequestItem } from '../types/absenku.js';
import {
  APPROVED_RESET_TTL_MS,
  PENDING_RESET_SLA_MS,
  findNewlyArrivedPendingResets,
  formatCountdownMs,
  getPendingResetSummary,
  getResetCountdownSnapshot,
  getResetCreatedAtMs,
  getResetDeadlineMs,
} from './passwordResetTimer.js';

function makeReq(overrides: Partial<PasswordResetRequestItem> = {}): PasswordResetRequestItem {
  return {
    id: 'pwr-1765540000000-abc123',
    userId: 'usr-1',
    userName: 'Rizky Pratama',
    email: 'siswa1@absenku.test',
    role: 'siswa',
    status: 'pending',
    createdAt: '2026-12-12 20:00',
    ...overrides,
  };
}

test('formatCountdownMs formats minutes, seconds, and hours cleanly', () => {
  assert.equal(formatCountdownMs(15 * 60 * 1000), '15:00');
  assert.equal(formatCountdownMs(4 * 60 * 1000 + 5 * 1000), '04:05');
  assert.equal(formatCountdownMs(1200), '00:02');
  assert.equal(formatCountdownMs(0), '00:00');
  assert.equal(formatCountdownMs(-5000), '00:00');
  assert.equal(formatCountdownMs(3661 * 1000), '01:01:01');
});

test('getResetCreatedAtMs extracts exact timestamp from pwr- id or falls back to WIB string', () => {
  const fromId = getResetCreatedAtMs(makeReq({ id: 'pwr-1765540000000-xyz999' }));
  assert.equal(fromId, 1765540000000);

  const fromWib = getResetCreatedAtMs(
    makeReq({ id: 'legacy-req-1', createdAt: '2026-12-12 20:00' })
  );
  assert.equal(fromWib, Date.parse('2026-12-12T20:00:00+07:00'));
});

test('getResetDeadlineMs prioritizes expiresAt and derives pending/approved defaults', () => {
  const explicit = '2026-12-12T13:30:00.000Z';
  assert.equal(
    getResetDeadlineMs(makeReq({ status: 'approved', expiresAt: explicit })),
    Date.parse(explicit)
  );

  const pendingReq = makeReq({ id: 'pwr-1765540000000-a1', status: 'pending', expiresAt: undefined });
  assert.equal(getResetDeadlineMs(pendingReq), 1765540000000 + PENDING_RESET_SLA_MS);

  const approvedFallback = makeReq({
    id: 'legacy-2',
    status: 'approved',
    expiresAt: undefined,
    resolvedAt: '2026-12-12 20:10',
  });
  assert.equal(
    getResetDeadlineMs(approvedFallback),
    Date.parse('2026-12-12T20:10:00+07:00') + APPROVED_RESET_TTL_MS
  );

  assert.equal(getResetDeadlineMs(makeReq({ status: 'completed' })), null);
  assert.equal(getResetDeadlineMs(makeReq({ status: 'rejected' })), null);
});

test('getResetCountdownSnapshot computes urgency and expiry accurately', () => {
  const baseMs = 1765540000000;
  const req = makeReq({
    status: 'pending',
    expiresAt: new Date(baseMs + 15 * 60 * 1000).toISOString(),
  });

  const normalSnap = getResetCountdownSnapshot(req, baseMs + 2 * 60 * 1000);
  assert.equal(normalSnap.hasCountdown, true);
  assert.equal(normalSnap.formatted, '13:00');
  assert.equal(normalSnap.urgency, 'normal');

  const warnSnap = getResetCountdownSnapshot(req, baseMs + 9 * 60 * 1000);
  assert.equal(warnSnap.formatted, '06:00');
  assert.equal(warnSnap.urgency, 'warning');

  const urgentSnap = getResetCountdownSnapshot(req, baseMs + 13 * 60 * 1000);
  assert.equal(urgentSnap.formatted, '02:00');
  assert.equal(urgentSnap.urgency, 'urgent');

  const expiredSnap = getResetCountdownSnapshot(req, baseMs + 16 * 60 * 1000);
  assert.equal(expiredSnap.formatted, '00:00');
  assert.equal(expiredSnap.isExpired, true);
  assert.equal(expiredSnap.urgency, 'expired');
});

test('getPendingResetSummary picks the pending request closest to deadline', () => {
  const now = 1765540000000;
  const requests: PasswordResetRequestItem[] = [
    makeReq({ id: 'pwr-1', status: 'approved', expiresAt: new Date(now + 1000).toISOString() }),
    makeReq({ id: 'pwr-2', status: 'pending', expiresAt: new Date(now + 14 * 60 * 1000).toISOString() }),
    makeReq({ id: 'pwr-3', status: 'pending', expiresAt: new Date(now + 4 * 60 * 1000).toISOString() }),
  ];

  const summary = getPendingResetSummary(requests, now);
  assert.equal(summary.count, 2);
  assert.equal(summary.urgentRequest?.id, 'pwr-3');
  assert.equal(summary.countdown?.formatted, '04:00');
});

test('findNewlyArrivedPendingResets only returns pending items absent from knownPendingIds', () => {
  const known = new Set(['pwr-1']);
  const next: PasswordResetRequestItem[] = [
    makeReq({ id: 'pwr-1', status: 'pending' }),
    makeReq({ id: 'pwr-2', status: 'pending', role: 'pembimbing' }),
    makeReq({ id: 'pwr-3', status: 'approved' }),
  ];

  const arrived = findNewlyArrivedPendingResets(known, next);
  assert.equal(arrived.length, 1);
  assert.equal(arrived[0].id, 'pwr-2');
});
