import crypto from 'node:crypto';
import { parseDynamicQrPayload } from '../utils/geofence.js';

let ephemeralSecret: string | null = null;
const consumedSseTicketJtis = new Map<string, number>();
export const SSE_TICKET_TTL_MS = 30_000;

export function getSigningSecret(): string {
  const envSecret = process.env['SESSION_SECRET']?.trim();
  const isProd = process.env['NODE_ENV'] === 'production' || Boolean(process.env['VERCEL']);

  if (envSecret && envSecret.length >= 32) {
    return envSecret;
  }

  if (isProd) {
    throw new Error(
      'SESSION_SECRET wajib dikonfigurasi pada lingkungan produksi (minimal 32 karakter).'
    );
  }

  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }

  if (!ephemeralSecret) {
    ephemeralSecret = crypto.randomBytes(32).toString('hex');
  }
  return ephemeralSecret;
}

export function isSessionVersionValid(
  tokenVersion: number | undefined,
  currentTokenVersion: number | undefined
): boolean {
  if (typeof currentTokenVersion !== 'number' || !Number.isFinite(currentTokenVersion)) {
    return false;
  }
  const actual =
    typeof tokenVersion === 'number' && Number.isFinite(tokenVersion) ? tokenVersion : 0;
  return actual === currentTokenVersion;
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
  sessionVersion?: number;
}

export function createSessionToken(
  payload: { userId: string; role: string; sessionVersion: number },
  ttlMs = 1000 * 60 * 60 * 24
): string {
  const fullPayload: SessionPayload = {
    userId: payload.userId,
    role: payload.role,
    sessionVersion:
      typeof payload.sessionVersion === 'number' && Number.isFinite(payload.sessionVersion)
        ? payload.sessionVersion
        : 1,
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

export interface SseTicketPayload {
  userId: string;
  role: string;
  purpose: 'sse_ticket';
  jti: string;
  sessionVersion: number;
  exp: number;
}

function pruneConsumedSseTickets(nowMs: number): void {
  if (consumedSseTicketJtis.size < 200) return;
  for (const [jti, exp] of consumedSseTicketJtis.entries()) {
    if (nowMs > exp) {
      consumedSseTicketJtis.delete(jti);
    }
  }
}

export function createSseTicket(
  userId: string,
  role: string,
  sessionVersion: number,
  ttlMs = SSE_TICKET_TTL_MS
): string {
  const payload: SseTicketPayload = {
    userId,
    role,
    purpose: 'sse_ticket',
    jti: crypto.randomBytes(12).toString('base64url'),
    sessionVersion,
    exp: Date.now() + ttlMs,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`sse:${encoded}`)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySseTicket(ticket: string): SseTicketPayload | null {
  const parts = ticket.trim().split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  try {
    const expectedSig = crypto
      .createHmac('sha256', getSigningSecret())
      .update(`sse:${encoded}`)
      .digest('base64url');
    const a = Buffer.from(providedSig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }

    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as Partial<SseTicketPayload>;
    const nowMs = Date.now();
    if (
      !parsed ||
      parsed.purpose !== 'sse_ticket' ||
      typeof parsed.userId !== 'string' ||
      typeof parsed.role !== 'string' ||
      typeof parsed.jti !== 'string' ||
      typeof parsed.exp !== 'number' ||
      typeof parsed.sessionVersion !== 'number'
    ) {
      return null;
    }
    if (nowMs > parsed.exp) {
      return null;
    }

    pruneConsumedSseTickets(nowMs);
    if (consumedSseTicketJtis.has(parsed.jti)) {
      return null;
    }
    consumedSseTicketJtis.set(parsed.jti, parsed.exp);

    return parsed as SseTicketPayload;
  } catch {
    return null;
  }
}

// Dynamic Rotating QR Token (Anti Titip Absen)
// The persisted mode value stays 'dynamic_45s' for backward compatibility
// with stored tokens; only the rotation window changed (45s -> 10 minutes).
export const DYNAMIC_QR_WINDOW_SECONDS = 600;
// Grace is time-based, not a full extra window: a payload from the previous
// window is accepted only in the first 15s after it expires, and a next
// window payload only in the last 15s before it starts. A screenshot can
// therefore never live longer than ~10 minutes 15 seconds.
export const DYNAMIC_QR_GRACE_MS = 15_000;

function isDynamicWindowAcceptable(
  nowMs: number,
  windowIndex: number,
  windowMs: number
): boolean {
  const windowStartMs = windowIndex * windowMs;
  if (nowMs >= windowStartMs && nowMs < windowStartMs + windowMs) return true;
  if (nowMs >= windowStartMs + windowMs) {
    return nowMs - (windowStartMs + windowMs) <= DYNAMIC_QR_GRACE_MS;
  }
  return windowStartMs - nowMs <= DYNAMIC_QR_GRACE_MS;
}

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
  if (!isDynamicWindowAcceptable(nowMs, parsed.windowIndex, windowMs)) {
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

// Self-Service Password Reset One-Time Code Helpers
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

export function generateNumericResetCode(digits = 6): string {
  const length = Math.max(4, Math.min(10, Math.trunc(digits)));
  let out = '';
  for (let i = 0; i < length; i++) {
    out += crypto.randomInt(0, 10).toString();
  }
  return out;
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

export interface PasswordResetVerificationPayload {
  requestId: string;
  userId: string;
  exp: number;
}

export function createPasswordResetVerificationToken(
  payload: { requestId: string; userId: string },
  ttlMs = 10 * 60 * 1000
): string {
  const encoded = Buffer.from(
    JSON.stringify({ ...payload, exp: Date.now() + ttlMs }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`password-reset-verify:${encoded}`)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyPasswordResetVerificationToken(
  token: string
): PasswordResetVerificationPayload | null {
  const parts = token.trim().split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  try {
    const expectedSig = crypto
      .createHmac('sha256', getSigningSecret())
      .update(`password-reset-verify:${encoded}`)
      .digest('base64url');
    const a = Buffer.from(providedSig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Partial<PasswordResetVerificationPayload>;
    if (
      !parsed ||
      typeof parsed.requestId !== 'string' ||
      typeof parsed.userId !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    return { requestId: parsed.requestId, userId: parsed.userId, exp: parsed.exp };
  } catch {
    return null;
  }
}

// Managed Unit QR Token (HMAC-signed, stored in unit_qr_tokens)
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

// Rotating payload for a managed dynamic session token (persisted mode
// value 'dynamic_45s'). The stored session token (UMB-QRDYN|CODE|NONCE|SIG)
// is never itself scannable; the displayed QR carries
// UMB-QRDYN|CODE|NONCE|WINDOW|SIG where SIG binds the session nonce to one
// 10-minute window, so a screenshot dies with its window (plus the same
// 15-second grace as the kiosk QR).
function signManagedDynamicWindow(
  barcodeCode: string,
  nonce: string,
  windowIndex: number
): string {
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update(
      `UMB-QRDYN:${barcodeCode.trim().toUpperCase()}:${nonce.trim().toUpperCase()}:${windowIndex}`
    )
    .digest('hex')
    .slice(0, 12)
    .toUpperCase();
}

export function generateManagedDynamicQrPayload(
  barcodeCode: string,
  nonce: string,
  nowMs = Date.now()
) {
  const cleanCode = barcodeCode.trim().toUpperCase();
  const cleanNonce = nonce.trim().toUpperCase();
  const windowMs = DYNAMIC_QR_WINDOW_SECONDS * 1000;
  const windowIndex = Math.floor(nowMs / windowMs);
  const sig = signManagedDynamicWindow(cleanCode, cleanNonce, windowIndex);
  const expiresAtMs = (windowIndex + 1) * windowMs;
  return {
    payload: `UMB-QRDYN|${cleanCode}|${cleanNonce}|${windowIndex}|${sig}`,
    windowIndex,
    expiresAtMs,
    remainingSeconds: Math.max(1, Math.ceil((expiresAtMs - nowMs) / 1000)),
    windowSeconds: DYNAMIC_QR_WINDOW_SECONDS,
  };
}

export function verifyManagedDynamicQrPayload(
  barcodeCode: string,
  nonce: string,
  windowIndex: number,
  providedSig: string,
  nowMs = Date.now()
): { valid: boolean; expired?: boolean } {
  const windowMs = DYNAMIC_QR_WINDOW_SECONDS * 1000;
  if (!isDynamicWindowAcceptable(nowMs, windowIndex, windowMs)) {
    return { valid: false, expired: true };
  }
  const expectedSig = signManagedDynamicWindow(barcodeCode, nonce, windowIndex);
  try {
    const a = Buffer.from(providedSig.trim().toUpperCase(), 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { valid: false };
    }
    return { valid: true };
  } catch {
    return { valid: false };
  }
}
