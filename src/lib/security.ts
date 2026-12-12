import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseDynamicQrPayload } from '../utils/geofence.js';

let ephemeralSecret: string | null = null;
const DEV_SECRET_PATH = path.join(os.tmpdir(), '.absenku-session-secret.key');

export function getSigningSecret(): string {
  const envSecret = process.env['SESSION_SECRET']?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }

  // Derive a stable server-only HMAC secret from configured DB credentials
  // so sessions & dynamic QR signatures survive dev/Cloud Run restarts.
  const dbUrl = process.env['DATABASE_URL']?.trim();
  const sqlSeed =
    dbUrl ||
    (process.env['SQL_HOST'] && process.env['SQL_USER']
      ? `${process.env['SQL_HOST']}:${process.env['SQL_USER']}:${process.env['SQL_PASSWORD'] ?? ''}:${process.env['SQL_DB_NAME'] ?? ''}`
      : '');
  if (sqlSeed) {
    return crypto
      .createHmac('sha256', 'absenku-umb-session-secret-v1')
      .update(sqlSeed)
      .digest('hex');
  }

  if (ephemeralSecret) {
    return ephemeralSecret;
  }

  try {
    if (fs.existsSync(DEV_SECRET_PATH)) {
      const stored = fs.readFileSync(DEV_SECRET_PATH, 'utf8').trim();
      if (stored.length >= 32) {
        ephemeralSecret = stored;
        return ephemeralSecret;
      }
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(DEV_SECRET_PATH, generated, { encoding: 'utf8', mode: 0o600 });
    ephemeralSecret = generated;
    return ephemeralSecret;
  } catch {
    ephemeralSecret = crypto.randomBytes(32).toString('hex');
    return ephemeralSecret;
  }
}

export function isThreePartJwt(token: string): boolean {
  const parts = token.trim().split('.');
  return parts.length === 3 && parts.every((p) => p.length > 0);
}

export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(plain: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  try {
    const actualBuf = crypto.scryptSync(plain, salt, 64);
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (actualBuf.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(actualBuf, expectedBuf);
  } catch {
    return false;
  }
}

export interface SessionPayload {
  userId: string;
  role: string;
  exp: number;
}

export function createSessionToken(
  payload: Omit<SessionPayload, 'exp'>,
  ttlMs = 1000 * 60 * 60 * 24
): string {
  const fullPayload: SessionPayload = {
    ...payload,
    exp: Date.now() + ttlMs,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  try {
    const expectedSig = crypto
      .createHmac('sha256', getSigningSecret())
      .update(encoded)
      .digest('base64url');
    const a = Buffer.from(providedSig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed || typeof parsed.userId !== 'string' || typeof parsed.exp !== 'number') {
      return null;
    }
    if (Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

// ============================================================
// Dynamic Rotating QR Token (Anti Titip Absen)
// ============================================================
export const DYNAMIC_QR_WINDOW_SECONDS = 45;

function signDynamicQrWindow(barcodeCode: string, windowIndex: number): string {
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update(`qr:${barcodeCode.trim().toUpperCase()}:${windowIndex}`)
    .digest('hex')
    .slice(0, 12);
}

export function generateDynamicQrToken(barcodeCode: string, nowMs = Date.now()) {
  const cleanCode = barcodeCode.trim().toUpperCase();
  const windowMs = DYNAMIC_QR_WINDOW_SECONDS * 1000;
  const windowIndex = Math.floor(nowMs / windowMs);
  const sig = signDynamicQrWindow(cleanCode, windowIndex);
  const expiresAtMs = (windowIndex + 1) * windowMs;
  const remainingSeconds = Math.max(1, Math.ceil((expiresAtMs - nowMs) / 1000));
  return {
    payload: `UMB-DYN|${cleanCode}|${windowIndex}|${sig}`,
    barcodeCode: cleanCode,
    windowIndex,
    expiresAtMs,
    remainingSeconds,
    windowSeconds: DYNAMIC_QR_WINDOW_SECONDS,
  };
}

export function verifyDynamicQrToken(
  rawPayload: string,
  expectedBarcodeCode: string,
  nowMs = Date.now()
): { valid: boolean; expired?: boolean; barcodeCode: string } {
  const parsed = parseDynamicQrPayload(rawPayload);
  const expected = expectedBarcodeCode.trim().toUpperCase();
  if (!parsed.isDynamic || parsed.windowIndex === undefined || !parsed.signature) {
    return { valid: false, barcodeCode: parsed.barcodeCode };
  }
  if (parsed.barcodeCode !== expected) {
    return { valid: false, barcodeCode: parsed.barcodeCode };
  }

  const windowMs = DYNAMIC_QR_WINDOW_SECONDS * 1000;
  const currentWindow = Math.floor(nowMs / windowMs);

  // Accept current window and previous window (grace period for scanning right at rotation)
  const diff = currentWindow - parsed.windowIndex;
  if (diff < -1 || diff > 1) {
    return { valid: false, expired: true, barcodeCode: parsed.barcodeCode };
  }

  const expectedSig = signDynamicQrWindow(expected, parsed.windowIndex);
  try {
    const a = Buffer.from(parsed.signature, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { valid: false, barcodeCode: parsed.barcodeCode };
    }
    return { valid: true, barcodeCode: parsed.barcodeCode };
  } catch {
    return { valid: false, barcodeCode: parsed.barcodeCode };
  }
}

// ============================================================
// Self-Service Password Reset One-Time Code Helpers
// ============================================================
const RESET_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateOneTimeResetCode(): string {
  const bytes = crypto.randomBytes(8);
  let out = '';
  for (let i = 0; i < 8; i++) {
    out += RESET_ALPHABET[bytes[i] % RESET_ALPHABET.length];
    if (i === 3) out += '-';
  }
  return out; // e.g. "K7MP-4R9Q"
}

export function normalizeResetCode(code: string): string {
  return code.trim().toUpperCase().replace(/[\s-]+/g, '');
}

export function hashResetCode(code: string): string {
  return hashPassword(normalizeResetCode(code));
}

export function verifyResetCode(code: string, storedHash: string | null | undefined): boolean {
  return verifyPassword(normalizeResetCode(code), storedHash);
}

// ============================================================
// Managed Unit QR Token (HMAC-signed, stored in unit_qr_tokens)
// ============================================================
export function generateSignedUnitQrToken(
  barcodeCode: string,
  durationMode: '1_hour' | 'today' | 'dynamic_45s' | 'permanent'
): string {
  const cleanCode = barcodeCode.trim().toUpperCase();
  const prefix = durationMode === 'dynamic_45s' ? 'UMB-QRDYN' : 'UMB-QR';
  const nonce = crypto.randomBytes(6).toString('hex').toUpperCase();
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`${prefix}:${cleanCode}:${nonce}`)
    .digest('hex')
    .slice(0, 12)
    .toUpperCase();
  return `${prefix}|${cleanCode}|${nonce}|${sig}`;
}

export function verifySignedUnitQrTokenSignature(rawToken: string): boolean {
  const parts = rawToken.trim().split('|');
  if (parts.length !== 4) return false;
  const [prefix, code, nonce, providedSig] = parts;
  if ((prefix !== 'UMB-QR' && prefix !== 'UMB-QRDYN') || !code || !nonce || !providedSig) {
    return false;
  }
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`${prefix}:${code.trim().toUpperCase()}:${nonce.trim().toUpperCase()}`)
    .digest('hex')
    .slice(0, 12)
    .toUpperCase();
  try {
    const a = Buffer.from(providedSig.trim().toUpperCase(), 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
