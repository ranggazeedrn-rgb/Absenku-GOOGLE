import { CheckCircle2, Loader2 } from 'lucide-react';

export const ATTENDANCE_SUBMIT_STEPS = [
  'Memvalidasi QR',
  'Memeriksa lokasi',
  'Menyimpan absensi',
] as const;

/**
 * Staged progress line shown while a submit is in flight.
 * `activeIndex` is the step currently running; earlier steps render as done.
 */
export function ThoughtLine({
  steps = ATTENDANCE_SUBMIT_STEPS,
  activeIndex,
}: {
  steps?: readonly string[];
  activeIndex: number;
}) {
  return (
    <ol
      aria-live="polite"
      className="space-y-1.5 rounded-xl border border-slate-200 bg-white/70 px-3.5 py-3"
    >
      {steps.map((step, index) => {
        const done = index < activeIndex;
        const active = index === activeIndex;
        return (
          <li
            key={step}
            className={`flex items-center gap-2 text-xs ${
              active
                ? 'font-semibold text-slate-800'
                : done
                ? 'text-emerald-700'
                : 'text-slate-400'
            }`}
          >
            {done ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : active ? (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
            ) : (
              <span
                className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border border-current"
                aria-hidden="true"
              >
                <span className="h-1 w-1 rounded-full bg-current" />
              </span>
            )}
            <span>{step}</span>
            {active && <span className="sr-only">(sedang berlangsung)</span>}
          </li>
        );
      })}
    </ol>
  );
}
