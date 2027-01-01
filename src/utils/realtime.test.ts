import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canClientReceiveRealtimeEvent,
  type RealtimeAppEvent,
  type RealtimeRecipient,
} from '../lib/realtime.js';
import type { PermissionKey } from '../types/absenku.js';

const siswaA: RealtimeRecipient = { user: { id: 'sis-1', role: 'siswa', active: true } };
const siswaB: RealtimeRecipient = { user: { id: 'sis-2', role: 'siswa', active: true } };
const pemA: RealtimeRecipient = { user: { id: 'pem-1', role: 'pembimbing', active: true } };
const pemB: RealtimeRecipient = { user: { id: 'pem-2', role: 'pembimbing', active: true } };
const admin: RealtimeRecipient = { user: { id: 'adm-1', role: 'admin', active: true } };
const customUserManager: RealtimeRecipient = {
  user: { id: 'usr-mgr', role: 'pembimbing', active: true },
  permissions: new Set<PermissionKey>(['action.manage_users']),
};
const inactiveAdmin: RealtimeRecipient = {
  user: { id: 'adm-2', role: 'admin', active: false },
};

test('password_reset events are restricted to admin and users with manage_users permission', () => {
  const evt: RealtimeAppEvent = {
    type: 'password_reset_new',
    timestampMs: Date.now(),
    request: {
      id: 'pwr-1',
      userId: 'sis-1',
      userName: 'Siswa Satu',
      email: 's1@test',
      role: 'siswa',
      status: 'pending',
      createdAt: '2026-12-28 08:00',
    },
  };
  assert.equal(canClientReceiveRealtimeEvent(admin, evt), true);
  assert.equal(canClientReceiveRealtimeEvent(customUserManager, evt), true);
  assert.equal(canClientReceiveRealtimeEvent(siswaA, evt), false);
  assert.equal(canClientReceiveRealtimeEvent(pemA, evt), false);
  assert.equal(canClientReceiveRealtimeEvent(inactiveAdmin, evt), false);
});

test('journal and leave events isolate student ownership and assigned supervisor', () => {
  const journalEvent: RealtimeAppEvent = {
    type: 'journal_updated',
    studentId: 'sis-1',
    pembimbingId: 'pem-1',
    decision: 'disetujui',
    message: 'OK',
    timestampMs: Date.now(),
    journal: {
      id: 'j-1',
      studentId: 'sis-1',
      pembimbingId: 'pem-1',
      date: '2026-12-28',
      activity: 'Setup',
      description: 'Desc',
      durationMinutes: 60,
      status: 'disetujui',
      createdAt: '2026-12-28 08:00',
    },
  };
  assert.equal(canClientReceiveRealtimeEvent(siswaA, journalEvent), true);
  assert.equal(canClientReceiveRealtimeEvent(siswaB, journalEvent), false);
  assert.equal(canClientReceiveRealtimeEvent(pemA, journalEvent), true);
  assert.equal(canClientReceiveRealtimeEvent(pemB, journalEvent), false);
  assert.equal(canClientReceiveRealtimeEvent(admin, journalEvent), true);
});

test('attendance and evaluation events do not leak to unrelated students or supervisors', () => {
  const attEvent: RealtimeAppEvent = {
    type: 'attendance_updated',
    studentId: 'sis-1',
    pembimbingId: 'pem-1',
    message: 'Hadir',
    timestampMs: Date.now(),
    record: {
      id: 'a-1',
      studentId: 'sis-1',
      locationId: 'unit-1',
      date: '2026-12-28',
      status: 'hadir',
    },
  };
  assert.equal(canClientReceiveRealtimeEvent(siswaA, attEvent), true);
  assert.equal(canClientReceiveRealtimeEvent(siswaB, attEvent), false);
  assert.equal(canClientReceiveRealtimeEvent(pemA, attEvent), true);
  assert.equal(canClientReceiveRealtimeEvent(pemB, attEvent), false);
  assert.equal(canClientReceiveRealtimeEvent(admin, attEvent), true);

  const evalEvent: RealtimeAppEvent = {
    type: 'evaluation_updated',
    studentId: 'sis-1',
    timestampMs: Date.now(),
    evaluation: {
      id: 'ev-1',
      studentId: 'sis-1',
      pembimbingId: 'pem-1',
      disciplineScore: 90,
      attitudeScore: 90,
      performanceScore: 90,
      reportScore: 90,
      finalScore: 90,
      grade: 'A',
      status: 'final',
      updatedAt: '2026-12-28 16:00',
    },
  };
  assert.equal(canClientReceiveRealtimeEvent(siswaA, evalEvent), true);
  assert.equal(canClientReceiveRealtimeEvent(siswaB, evalEvent), false);
  assert.equal(canClientReceiveRealtimeEvent(pemA, evalEvent), true);
  assert.equal(canClientReceiveRealtimeEvent(pemB, evalEvent), false);
  assert.equal(canClientReceiveRealtimeEvent(admin, evalEvent), true);
});

test('data_invalidated respects targetUserIds and defaults to admin-only when unscoped', () => {
  const scoped: RealtimeAppEvent = {
    type: 'data_invalidated',
    domain: 'leaves',
    targetUserIds: ['sis-1', 'pem-1'],
    timestampMs: Date.now(),
  };
  assert.equal(canClientReceiveRealtimeEvent(siswaA, scoped), true);
  assert.equal(canClientReceiveRealtimeEvent(pemA, scoped), true);
  assert.equal(canClientReceiveRealtimeEvent(siswaB, scoped), false);
  assert.equal(canClientReceiveRealtimeEvent(admin, scoped), true);

  const unscoped: RealtimeAppEvent = {
    type: 'data_invalidated',
    domain: 'all',
    timestampMs: Date.now(),
  };
  assert.equal(canClientReceiveRealtimeEvent(siswaA, unscoped), false);
  assert.equal(canClientReceiveRealtimeEvent(pemA, unscoped), false);
  assert.equal(canClientReceiveRealtimeEvent(admin, unscoped), true);
});

test('time_sync is delivered to all active connected clients', () => {
  const syncEvt: RealtimeAppEvent = { type: 'time_sync', serverTimeMs: Date.now() };
  assert.equal(canClientReceiveRealtimeEvent(siswaA, syncEvt), true);
  assert.equal(canClientReceiveRealtimeEvent(pemB, syncEvt), true);
  assert.equal(canClientReceiveRealtimeEvent(admin, syncEvt), true);
  assert.equal(canClientReceiveRealtimeEvent(inactiveAdmin, syncEvt), false);
});

test('draft evaluation events never reach the student, final ones do', () => {
  const base = {
    type: 'evaluation_updated' as const,
    studentId: 'sis-1',
    timestampMs: Date.now(),
    evaluation: {
      id: 'ev-1',
      studentId: 'sis-1',
      pembimbingId: 'pem-1',
      disciplineScore: 90,
      attitudeScore: 90,
      performanceScore: 90,
      reportScore: 90,
      finalScore: 90,
      grade: 'A',
      status: 'draft' as const,
      updatedAt: '2026-12-28 16:00',
    },
  };
  assert.equal(canClientReceiveRealtimeEvent(siswaA, base), false);
  assert.equal(canClientReceiveRealtimeEvent(pemA, base), true);
  assert.equal(canClientReceiveRealtimeEvent(admin, base), true);
  const final = { ...base, evaluation: { ...base.evaluation, status: 'final' as const } };
  assert.equal(canClientReceiveRealtimeEvent(siswaA, final), true);
});
