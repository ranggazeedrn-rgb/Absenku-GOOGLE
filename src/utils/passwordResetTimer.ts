import type { PasswordResetRequestItem } from '../types/absenku.js';

export function getResetCreatedAtMs(requestId: string, createdAtStr: string): number {
  if (requestId.startsWith('pwr-')) {
    const parts = requestId.split('-');
    const parsed = Number(parts[1]);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }
  const t = new Date(createdAtStr.replace(' WIB', '').trim()).getTime();
  if (Number.isFinite(t)) return t;
  return Date.now();
}

export function getResetDeadlineMs(request: PasswordResetRequestItem): {
  deadlineMs: number;
  initialTotalMs: number;
} {
  const createdMs = getResetCreatedAtMs(request.id, request.createdAt);
  const ttlMs = 15 * 60 * 1000; // 15 minutes SLA for admin response
  if (request.status === 'approved' && request.expiresAt) {
    const exp = new Date(request.expiresAt).getTime();
    if (Number.isFinite(exp)) {
      return { deadlineMs: exp, initialTotalMs: 30 * 60 * 1000 };
    }
  }
  return { deadlineMs: createdMs + ttlMs, initialTotalMs: ttlMs };
}

export interface CountdownSnapshot {
  remainingMs: number;
  totalMs: number;
  percent: number;
  formatted: string;
  isExpired: boolean;
  urgency: 'normal' | 'urgent' | 'expired';
}

export function formatCountdownMs(remainingMs: number): string {
  if (remainingMs <= 0) return '00:00';
  const totalSec = Math.floor(remainingMs / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  if (min >= 60) {
    const hr = Math.floor(min / 60);
    const m = min % 60;
    return `${hr}:${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
  }
  return `${min.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
}

export function getResetCountdownSnapshot(
  request: PasswordResetRequestItem,
  nowMs = Date.now()
): CountdownSnapshot {
  const { deadlineMs, initialTotalMs } = getResetDeadlineMs(request);
  const remainingMs = Math.max(0, deadlineMs - nowMs);
  const percent = Math.min(100, Math.max(0, (remainingMs / initialTotalMs) * 100));
  const isExpired = remainingMs <= 0;
  const urgency = isExpired ? 'expired' : remainingMs <= 3 * 60 * 1000 ? 'urgent' : 'normal';

  return {
    remainingMs,
    totalMs: initialTotalMs,
    percent,
    formatted: formatCountdownMs(remainingMs),
    isExpired,
    urgency,
  };
}

export function getPendingResetSummary(requests: PasswordResetRequestItem[], nowMs = Date.now()) {
  const pending = requests.filter((r) => r.status === 'pending');
  if (pending.length === 0) {
    return { count: 0, urgentRequest: null, countdown: null };
  }

  let earliest = pending[0];
  let minDeadline = getResetDeadlineMs(earliest).deadlineMs;

  for (let i = 1; i < pending.length; i++) {
    const d = getResetDeadlineMs(pending[i]).deadlineMs;
    if (d < minDeadline) {
      minDeadline = d;
      earliest = pending[i];
    }
  }

  const snap = getResetCountdownSnapshot(earliest, nowMs);
  return {
    count: pending.length,
    urgentRequest: earliest,
    countdown: snap,
  };
}

export function findNewlyArrivedPendingResets(
  knownPendingIds: Set<string>,
  allRequests: PasswordResetRequestItem[]
): PasswordResetRequestItem[] {
  const arrivals: PasswordResetRequestItem[] = [];
  for (const req of allRequests) {
    if (req.status === 'pending' && !knownPendingIds.has(req.id)) {
      arrivals.push(req);
    }
  }
  return arrivals;
}
