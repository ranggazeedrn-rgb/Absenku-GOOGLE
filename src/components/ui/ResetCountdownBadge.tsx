import React, { useState, useEffect } from 'react';
import { KeyRound, Timer } from 'lucide-react';
import type { PasswordResetRequestItem } from '../../types/absenku.js';
import { getResetCountdownSnapshot } from '../../utils/passwordResetTimer.js';

export function useNowTick(active = true): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const interval = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => window.clearInterval(interval);
  }, [active]);
  return now;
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
  const isUrgent = snap.urgency === 'urgent' || snap.urgency === 'expired';

  return (
    <span
      data-testid={testId}
      className={`inline-flex items-center gap-1.5 font-bold tabular-nums rounded-lg border transition-colors ${
        compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-xs'
      } ${
        isUrgent
          ? 'bg-rose-50 border-rose-200 text-rose-700 animate-pulse'
          : 'bg-amber-50 border-amber-200 text-amber-800'
      }`}
      title={`Sisa waktu SLA respon admin: ${snap.formatted}`}
    >
      <Timer className="w-3 h-3 shrink-0" aria-hidden="true" />
      <span>{snap.formatted}</span>
    </span>
  );
}
