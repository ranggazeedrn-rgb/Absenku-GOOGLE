import type { PasswordResetRequestItem } from '../types/absenku.js';

export const PENDING_RESET_SLA_MS = 15 * 60 * 1000; // 15 menit batas respon prioritas
export const APPROVED_RESET_TTL_MS = 30 * 60 * 1000; // 30 menit masa berlaku kode satu kali

export type CountdownUrgency = 'normal' | 'warning' | 'urgent' | 'expired';

export interface ResetCountdownSnapshot {
  hasCountdown: boolean;
  deadlineMs: number | null;
  remainingMs: number;
  totalMs: number;
  formatted: string;
  progressPercent: number;
  isExpired: boolean;
  urgency: CountdownUrgency;
}

/**
 * Parse a WIB formatted datetime string ("YYYY-MM-DD HH:mm") into epoch ms.
 */
export function parseWibDateTimeMs(createdAt: string): number | null {
  const match = /^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})$/.exec(createdAt.trim());
  if (!match) return null;
  const parsed = Date.parse(`${match[1]}T${match[2]}:00+07:00`);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Parse exact creation epoch ms from request ID (`pwr-<epochMs>-...`) or WIB string.
 */
export function getResetCreatedAtMs(
  req: Pick<PasswordResetRequestItem, 'id' | 'createdAt'>
): number | null {
  const idMatch = /^pwr-(\d{12,15})-/.exec(req.id.trim());
  if (idMatch) {
    const ms = Number(idMatch[1]);
    if (Number.isFinite(ms) && ms > 0) return ms;
  }
  return parseWibDateTimeMs(req.createdAt);
}

/**
 * Compute deadline timestamp (ms) for active password reset requests:
 * - pending: uses `expiresAt` if present, otherwise `createdAt + 15m` SLA window
 * - approved: uses `expiresAt` if present, otherwise `resolvedAt + 30m`
 * - completed / rejected: null
 */
export function getResetDeadlineMs(
  req: Pick<PasswordResetRequestItem, 'id' | 'status' | 'createdAt' | 'expiresAt' | 'resolvedAt'>
): number | null {
  if (req.status === 'completed' || req.status === 'rejected') {
    return null;
  }

  if (req.expiresAt) {
    const expMs = Date.parse(req.expiresAt);
    if (Number.isFinite(expMs)) return expMs;
  }

  if (req.status === 'pending') {
    const createdMs = getResetCreatedAtMs(req);
    return createdMs !== null ? createdMs + PENDING_RESET_SLA_MS : null;
  }

  if (req.status === 'approved') {
    const resolvedMs = req.resolvedAt ? parseWibDateTimeMs(req.resolvedAt) : null;
    if (resolvedMs !== null) return resolvedMs + APPROVED_RESET_TTL_MS;
    const createdMs = getResetCreatedAtMs(req);
    return createdMs !== null ? createdMs + APPROVED_RESET_TTL_MS : null;
  }

  return null;
}

export function formatCountdownMs(remainingMs: number): string {
  const safeMs = Math.max(0, remainingMs);
  const totalSeconds = Math.ceil(safeMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

export function getResetCountdownSnapshot(
  req: Pick<PasswordResetRequestItem, 'id' | 'status' | 'createdAt' | 'expiresAt' | 'resolvedAt'>,
  nowMs = Date.now()
): ResetCountdownSnapshot {
  const totalMs = req.status === 'approved' ? APPROVED_RESET_TTL_MS : PENDING_RESET_SLA_MS;
  const deadlineMs = getResetDeadlineMs(req);

  if (deadlineMs === null) {
    return {
      hasCountdown: false,
      deadlineMs: null,
      remainingMs: 0,
      totalMs,
      formatted: '00:00',
      progressPercent: 0,
      isExpired: false,
      urgency: 'normal',
    };
  }

  const remainingMs = Math.max(0, deadlineMs - nowMs);
  const isExpired = remainingMs <= 0;
  const progressPercent = Math.max(0, Math.min(100, (remainingMs / totalMs) * 100));

  let urgency: CountdownUrgency = 'normal';
  if (isExpired) {
    urgency = 'expired';
  } else if (req.status === 'approved') {
    if (remainingMs <= 5 * 60 * 1000) urgency = 'urgent';
    else if (remainingMs <= 10 * 60 * 1000) urgency = 'warning';
  } else if (req.status === 'pending') {
    if (remainingMs <= 3 * 60 * 1000) urgency = 'urgent';
    else if (remainingMs <= 7 * 60 * 1000) urgency = 'warning';
  }

  return {
    hasCountdown: true,
    deadlineMs,
    remainingMs,
    totalMs,
    formatted: formatCountdownMs(remainingMs),
    progressPercent,
    isExpired,
    urgency,
  };
}

export interface PendingResetSummary {
  count: number;
  urgentRequest: PasswordResetRequestItem | null;
  countdown: ResetCountdownSnapshot | null;
}

/**
 * Returns the pending request count along with the active pending request
 * whose countdown is closest to expiring (or most urgent).
 */
export function getPendingResetSummary(
  requests: PasswordResetRequestItem[],
  nowMs = Date.now()
): PendingResetSummary {
  const pending = requests.filter((r) => r.status === 'pending');
  if (pending.length === 0) {
    return { count: 0, urgentRequest: null, countdown: null };
  }

  let bestReq = pending[0];
  let bestSnap = getResetCountdownSnapshot(bestReq, nowMs);

  for (let i = 1; i < pending.length; i++) {
    const candidate = pending[i];
    const snap = getResetCountdownSnapshot(candidate, nowMs);
    const bestDeadline = bestSnap.deadlineMs ?? Number.MAX_SAFE_INTEGER;
    const candDeadline = snap.deadlineMs ?? Number.MAX_SAFE_INTEGER;
    if (candDeadline < bestDeadline) {
      bestReq = candidate;
      bestSnap = snap;
    }
  }

  return {
    count: pending.length,
    urgentRequest: bestReq,
    countdown: bestSnap,
  };
}

/**
 * Identifies newly arrived pending password reset requests compared to a previously known set of IDs.
 */
export function findNewlyArrivedPendingResets(
  knownPendingIds: ReadonlySet<string>,
  nextRequests: PasswordResetRequestItem[]
): PasswordResetRequestItem[] {
  return nextRequests.filter(
    (req) => req.status === 'pending' && !knownPendingIds.has(req.id)
  );
}
