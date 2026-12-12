import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSessionToken,
  getSigningSecret,
  isThreePartJwt,
  verifySessionToken,
} from '../lib/security.js';

test('createSessionToken and verifySessionToken issue and validate 2-part session tokens', () => {
  const token = createSessionToken({ userId: 'u-pem-1', role: 'pembimbing' }, 60_000);
  assert.equal(token.split('.').length, 2);
  assert.equal(isThreePartJwt(token), false);

  const decoded = verifySessionToken(token);
  assert.ok(decoded);
  assert.equal(decoded.userId, 'u-pem-1');
  assert.equal(decoded.role, 'pembimbing');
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
