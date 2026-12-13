import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatCountdownMs,
  getResetCountdownSnapshot,
  getPendingResetSummary,
  findNewlyArrivedPendingResets,
} from './passwordResetTimer';
import type { PasswordResetRequestItem } from '../types/absenku';

test('formatCountdownMs formats remaining milliseconds cleanly', () => {
  assert.equal(formatCountdownMs(0), '00:00');
  assert.equal(formatCountdownMs(125_000), '02:05');
  assert.equal(formatCountdownMs(3_661_000), '1:01:01');
});

test('getResetCountdownSnapshot computes urgency and formatted time accurately', () => {
  const now = 1_700_000_000_000;
  const req: PasswordResetRequestItem = {
    id: 'pwr-1700000000000-abc',
    userId: 'u1',
    userName: 'Rizky',
    email: 'siswa1@absenku.test',
    role: 'siswa',
    status: 'pending',
    createdAt: '14 Des 2026 10:00',
  };

  const snapNormal = getResetCountdownSnapshot(req, now);
  assert.equal(snapNormal.urgency, 'normal');

  const snapUrgent = getResetCountdownSnapshot(req, now + 13 * 60 * 1000);
  assert.equal(snapUrgent.urgency, 'urgent');

  const snapExpired = getResetCountdownSnapshot(req, now + 20 * 60 * 1000);
  assert.equal(snapExpired.urgency, 'expired');
  assert.equal(snapExpired.formatted, '00:00');
});

test('findNewlyArrivedPendingResets detects new pending items absent from known set', () => {
  const known = new Set(['pwr-1']);
  const list: PasswordResetRequestItem[] = [
    { id: 'pwr-2', userId: 'u2', userName: 'Budi', email: 'budi@test.com', role: 'siswa', status: 'pending', createdAt: 'now' },
    { id: 'pwr-1', userId: 'u1', userName: 'Rizky', email: 'r@test.com', role: 'siswa', status: 'pending', createdAt: 'now' },
  ];
  const arrived = findNewlyArrivedPendingResets(known, list);
  assert.equal(arrived.length, 1);
  assert.equal(arrived[0].id, 'pwr-2');
});
