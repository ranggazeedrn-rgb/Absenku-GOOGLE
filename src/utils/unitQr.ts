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
  dynamic_45s: 'Dinamis 45 Detik',
  permanent: 'Permanen',
};

export function isValidDurationMode(value: unknown): value is QrDurationMode {
  return (
    value === '1_hour' ||
    value === 'today' ||
    value === 'dynamic_45s' ||
    value === 'permanent'
  );
}

/**
 * Computes the ISO expiration timestamp for a generated unit QR token.
 * - '1_hour': now + 60 minutes
 * - 'today': end of today in WIB (23:59:59+07:00)
 * - 'dynamic_45s': null (session stays active in kiosk mode while rotating every 45s)
 * - 'permanent': null
 */
export function computeQrExpiresAt(
  durationMode: QrDurationMode,
  nowMs = Date.now()
): string | null {
  if (durationMode === '1_hour') {
    return new Date(nowMs + 60 * 60 * 1000).toISOString();
  }
  if (durationMode === 'today') {
    const wib = getWibTimeParts(new Date(nowMs));
    // End of current WIB calendar day (23:59:59+07:00)
    return new Date(`${wib.dateIso}T23:59:59+07:00`).toISOString();
  }
  return null;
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
  if (parts.length !== 4) {
    return {
      isManagedUnitQr: false,
      isDynamicSession: false,
      barcodeCode: upper,
    };
  }
  const [prefix, code, nonce, sig] = parts;
  if (!code || !nonce || !sig || sig.length < 8) {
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
  };
}

/**
 * Resolves which work units a user is authorized to manage QR codes for:
 * - Admin: all work units
 * - Pembimbing: work units where supervised students are placed (from users or placements),
 *   or all active work units if not yet tied to a specific unit.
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
    return allUnits.filter((u) => u.active);
  }

  const matched = allUnits.filter((u) => boundUnitIds.has(u.id));
  return matched.length > 0 ? matched : allUnits.filter((u) => u.active);
}
