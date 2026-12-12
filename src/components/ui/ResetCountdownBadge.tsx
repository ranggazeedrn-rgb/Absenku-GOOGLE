import { useEffect, useState } from 'react';
import { Clock, Timer } from 'lucide-react';
import type { PasswordResetRequestItem } from '../../types/absenku.js';
import { getResetCountdownSnapshot } from '../../utils/passwordResetTimer.js';

export function useNowTick(enabled: boolean, intervalMs = 1000): number {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!enabled) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [enabled, intervalMs]);

  return nowMs;
}

export function ResetCountdownBadge({
  request,
  nowMs,
  compact = false,
  testId,
}: {
  request: PasswordResetRequestItem;
  nowMs: number;
  compact?: boolean;
  testId?: string;
}) {
  const snap = getResetCountdownSnapshot(request, nowMs);
  if (!snap.hasCountdown) return null;

  const isPending = request.status === 'pending';

  const toneClass =
    snap.urgency === 'expired'
      ? 'bg-rose-50 text-rose-700 border-rose-200'
      : snap.urgency === 'urgent'
      ? 'bg-rose-50 text-rose-700 border-rose-200'
      : snap.urgency === 'warning'
      ? 'bg-amber-50 text-amber-800 border-amber-200'
      : isPending
      ? 'bg-amber-50/90 text-amber-800 border-amber-200'
      : 'bg-emerald-50 text-emerald-800 border-emerald-200';

  const dotClass =
    snap.urgency === 'expired' || snap.urgency === 'urgent'
      ? 'bg-rose-500'
      : snap.urgency === 'warning'
      ? 'bg-amber-500'
      : isPending
      ? 'bg-amber-500'
      : 'bg-emerald-500';

  const label = isPending
    ? snap.isExpired
      ? 'Lewat Batas'
      : compact
      ? 'Respon'
      : 'Batas Respon'
    : snap.isExpired
    ? 'Kedaluwarsa'
    : compact
    ? 'Kode'
    : 'Sisa Berlaku';

  const Icon = isPending ? Clock : Timer;

  return (
    <span
      data-testid={testId ?? `reset-countdown-${request.id}`}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold tabular-nums shrink-0 ${toneClass}`}
    >
      <span
        aria-hidden="true"
        className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotClass} ${
          !snap.isExpired ? 'animate-pulse' : ''
        }`}
      />
      <Icon className="w-3 h-3 shrink-0" aria-hidden="true" />
      <span>
        {label} {snap.formatted}
      </span>
    </span>
  );
}
