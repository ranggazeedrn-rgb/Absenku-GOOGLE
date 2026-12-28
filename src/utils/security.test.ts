import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bumpUserSessionVersion,
  createSessionToken,
  createSseTicket,
  getSigningSecret,
  getUserSessionVersion,
  isSessionVersionValid,
  isThreePartJwt,
  verifySessionToken,
  verifySseTicket,
} from '../lib/security.js';

test('createSessionToken and verifySessionToken issue and validate 2-part session tokens', () => {
  const token = createSessionToken({ userId: 'u-pem-1', role: 'pembimbing' }, 60_000);
  assert.equal(token.split('.').length, 2);
  assert.equal(isThreePartJwt(token), false);

  const decoded = verifySessionToken(token);
  assert.ok(decoded);
  assert.equal(decoded.userId, 'u-pem-1');
  assert.equal(decoded.role, 'pembimbing');
  assert.equal(typeof decoded.sessionVersion, 'number');
});

test('verifySessionToken rejects tampered, expired, and 3-part JWT tokens', () => {
  const token = createSessionToken({ userId: 'u-adm-1', role: 'admin' }, 60_000);
  const tampered = `${token}x`;
  assert.equal(verifySessionToken(tampered), null);

  const expired = createSessionToken({ userId: 'u-adm-1', role: 'admin' }, -1000);
  assert.equal(verifySessionToken(expired), null);

  const fakeJwt = 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxMjMifQ.c2ln';
  assert.equal(isThreePartJwt(fakeJwt), true);
  assert.equal(verifySessionToken(fakeJwt), null);
});

test('getSigningSecret remains stable across repeated calls', () => {
  const first = getSigningSecret();
  const second = getSigningSecret();
  assert.ok(first.length >= 32);
  assert.equal(first, second);
});

test('getSigningSecret fails fast in production when SESSION_SECRET is missing or too short', () => {
  const prevNodeEnv = process.env['NODE_ENV'];
  const prevSecret = process.env['SESSION_SECRET'];
  const prevVercel = process.env['VERCEL'];
  try {
    process.env['NODE_ENV'] = 'production';
    delete process.env['SESSION_SECRET'];
    delete process.env['VERCEL'];
    assert.throws(() => getSigningSecret(), /SESSION_SECRET/);

    process.env['SESSION_SECRET'] = 'too-short-secret';
    assert.throws(() => getSigningSecret(), /SESSION_SECRET/);

    const validSecret = 'a'.repeat(32);
    process.env['SESSION_SECRET'] = validSecret;
    assert.equal(getSigningSecret(), validSecret);
  } finally {
    if (prevNodeEnv === undefined) delete process.env['NODE_ENV'];
    else process.env['NODE_ENV'] = prevNodeEnv;
    if (prevSecret === undefined) delete process.env['SESSION_SECRET'];
    else process.env['SESSION_SECRET'] = prevSecret;
    if (prevVercel === undefined) delete process.env['VERCEL'];
    else process.env['VERCEL'] = prevVercel;
  }
});

test('bumpUserSessionVersion revokes previous session tokens and accepts new ones', () => {
  const userId = 'u-revoke-test';
  const v0 = getUserSessionVersion(userId);
  assert.equal(isSessionVersionValid(userId, v0), true);

  const v1 = bumpUserSessionVersion(userId);
  assert.equal(v1, v0 + 1);
  assert.equal(isSessionVersionValid(userId, v0), false);
  assert.equal(isSessionVersionValid(userId, v1), true);
  assert.equal(isSessionVersionValid(userId, v1, v1 + 1), false);
});

test('SSE tickets are short-lived, single-use, tamper-proof, and invalidated on session bump', () => {
  const userId = 'u-sse-ticket-test';
  const version = getUserSessionVersion(userId);

  const ticket = createSseTicket(userId, 'siswa', version, 30_000);
  const firstUse = verifySseTicket(ticket);
  assert.ok(firstUse);
  assert.equal(firstUse.userId, userId);
  assert.equal(firstUse.purpose, 'sse_ticket');

  // Replay must be rejected
  assert.equal(verifySseTicket(ticket), null);

  // Tampered or expired must be rejected
  const fresh = createSseTicket(userId, 'siswa', version, 30_000);
  assert.equal(verifySseTicket(`${fresh}z`), null);
  const expired = createSseTicket(userId, 'siswa', version, -1000);
  assert.equal(verifySseTicket(expired), null);

  // Revoked sessionVersion must be rejected
  const beforeBump = createSseTicket(userId, 'siswa', version, 30_000);
  bumpUserSessionVersion(userId);
  assert.equal(verifySseTicket(beforeBump), null);
});
