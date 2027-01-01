import type {
  Placement,
  PklLocation,
  QrDurationMode,
  QrTokenStatus,
  User,
} from '../types/absenku.js';
import { getWibTimeParts } from './attendanceLogic.js';

export const QR_DURATION_LABELS: Record<QrDurationMode, string> = {
  '1_hour': '1 Jam',
  today: 'Hari Ini',
  dynamic_45s: 'Dinamis 10 Menit',
  permanent: 'Permanen',
};

/** Formats a rotation countdown as MM:SS (e.g. 600 -> "10:00", 599 -> "09:59"). */
export function formatRotationCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function isValidDurationMode(value: unknown): value is QrDurationMode {
  return (
    value === '1_hour' ||
    value === 'today' ||
    value === 'dynamic_45s' ||
    value === 'permanent'
  );
}

export const QR_PERMANENT_MAX_DAYS = 30;

/**
 * Computes the ISO expiration timestamp for a generated unit QR token.
 * No mode is unbounded:
 * - '1_hour': now + 60 minutes
 * - 'today' / 'dynamic_45s': end of today in WIB (23:59:59+07:00). For
 *   dynamic_45s (persisted value kept for compatibility) this bounds the
 *   rotating-payload session; each displayed payload itself only lives for
 *   one 10-minute window (plus a 15-second grace, see security.ts).
 * - 'permanent': capped at QR_PERMANENT_MAX_DAYS from creation.
 */
export function computeQrExpiresAt(
  durationMode: QrDurationMode,
  nowMs = Date.now()
): string {
  if (durationMode === '1_hour') {
    return new Date(nowMs + 60 * 60 * 1000).toISOString();
  }
  if (durationMode === 'permanent') {
    return new Date(nowMs + QR_PERMANENT_MAX_DAYS * 24 * 60 * 60 * 1000).toISOString();
  }
  const wib = getWibTimeParts(new Date(nowMs));
  // End of current WIB calendar day (23:59:59+07:00)
  return new Date(`${wib.dateIso}T23:59:59+07:00`).toISOString();
}

export function computeQrTokenStatus(
  token: { isActive: boolean; expiresAt: string | null },
  nowMs = Date.now()
): QrTokenStatus {
  if (!token.isActive) return 'dicabut';
  if (token.expiresAt) {
    const expMs = new Date(token.expiresAt).getTime();
    if (Number.isFinite(expMs) && nowMs > expMs) {
      return 'kedaluwarsa';
    }
  }
  return 'aktif';
}

export function buildDefaultQrLabel(unitName: string, now = new Date()): string {
  const wib = getWibTimeParts(now);
  const shortDate = wib.dateIso.split('-').reverse().join('/');
  return `QR Harian ${unitName} · ${shortDate}`;
}

export interface ParsedManagedUnitQr {
  isManagedUnitQr: boolean;
  isDynamicSession: boolean;
  barcodeCode: string;
  nonce?: string;
  signature?: string;
  /** Present only on rotating dynamic payloads (5-part). Legacy static
   * dynamic payloads (4-part) have no window and must be rejected. */
  windowIndex?: number;
}

export function parseManagedUnitQrPayload(raw: string): ParsedManagedUnitQr {
  const trimmed = raw.trim();
  const upper = trimmed.toUpperCase();
  if (!upper.startsWith('UMB-QR|') && !upper.startsWith('UMB-QRDYN|')) {
    return {
      isManagedUnitQr: false,
      isDynamicSession: false,
      barcodeCode: upper,
    };
  }
  const parts = trimmed.split('|');
  const isDynamic = upper.startsWith('UMB-QRDYN|');
  // Rotating dynamic payload: UMB-QRDYN|CODE|NONCE|WINDOW|SIG (5 parts).
  // Static managed payload:    UMB-QR|CODE|NONCE|SIG (4 parts).
  // A 4-part UMB-QRDYN payload is a legacy static token; it still parses as
  // managed so the server can reject it explicitly instead of treating it
  // as a plain barcode.
  if (parts.length !== 4 && !(isDynamic && parts.length === 5)) {
    return {
      isManagedUnitQr: false,
      isDynamicSession: false,
      barcodeCode: upper,
    };
  }
  const [prefix, code, nonce] = parts;
  const sig = parts[parts.length - 1];
  const windowRaw = parts.length === 5 ? parts[3] : undefined;
  const windowIndex =
    windowRaw !== undefined && /^\d+$/.test(windowRaw.trim())
      ? Number(windowRaw.trim())
      : undefined;
  if (!code || !nonce || !sig || sig.length < 8 || (parts.length === 5 && windowIndex === undefined)) {
    return {
      isManagedUnitQr: false,
      isDynamicSession: false,
      barcodeCode: upper,
    };
  }
  return {
    isManagedUnitQr: true,
    isDynamicSession: prefix.toUpperCase() === 'UMB-QRDYN',
    barcodeCode: code.trim().toUpperCase(),
    nonce: nonce.trim().toUpperCase(),
    signature: sig.trim().toUpperCase(),
    windowIndex,
  };
}

/**
 * Resolves which work units a user is authorized to manage QR codes for:
 * - Admin: all work units
 * - Pembimbing: only work units where supervised students are placed (from
 *   users or placements). Fail-closed: a pembimbing with no supervised
 *   students gets no units at all.
 */
export function resolveAllowedQrWorkUnits(
  actor: Pick<User, 'id' | 'role'>,
  allUnits: PklLocation[],
  allUsers: Array<Pick<User, 'role' | 'active' | 'pembimbingId' | 'locationId'>>,
  allPlacements: Array<Pick<Placement, 'pembimbingId' | 'locationId' | 'active'>>
): PklLocation[] {
  if (actor.role === 'admin') {
    return allUnits;
  }
  if (actor.role !== 'pembimbing') {
    return [];
  }

  const boundUnitIds = new Set<string>();
  for (const u of allUsers) {
    if (u.role === 'siswa' && u.pembimbingId === actor.id && u.locationId) {
      boundUnitIds.add(u.locationId);
    }
  }
  for (const p of allPlacements) {
    if (p.pembimbingId === actor.id && p.active && p.locationId) {
      boundUnitIds.add(p.locationId);
    }
  }

  if (boundUnitIds.size === 0) {
    return [];
  }

  return allUnits.filter((u) => boundUnitIds.has(u.id));
}
