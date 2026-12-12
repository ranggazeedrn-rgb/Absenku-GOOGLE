import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, BellRing, KeyRound, Volume2, VolumeX, X } from 'lucide-react';
import { useApp } from '../../context/AppContext.js';
import { SMOOTH_EASE } from './MotionPrimitives.js';
import { ResetCountdownBadge, useNowTick } from './ResetCountdownBadge.js';

export function AdminResetRealtimeBanner({
  onReviewResets,
}: {
  onReviewResets: () => void;
}) {
  const {
    currentUser,
    hasPermission,
    latestRealtimeReset,
    dismissRealtimeReset,
    resetSoundEnabled,
    toggleResetSound,
  } = useApp();

  const canMonitor = Boolean(
    currentUser && (hasPermission('admin-pengguna') || hasPermission('action.manage_users'))
  );
  const nowMs = useNowTick(Boolean(canMonitor && latestRealtimeReset));

  if (!canMonitor) return null;

  const roleLabel =
    latestRealtimeReset?.role === 'pembimbing'
      ? 'Pembimbing'
      : latestRealtimeReset?.role === 'admin'
      ? 'Admin'
      : 'Siswa PKL';

  return (
    <AnimatePresence>
      {latestRealtimeReset && (
        <motion.aside
          key={latestRealtimeReset.id}
          data-testid="realtime-reset-alert"
          role="status"
          aria-live="assertive"
          initial={{ opacity: 0, y: 20, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 16, scale: 0.96 }}
          transition={{ duration: 0.24, ease: SMOOTH_EASE }}
          className="fixed bottom-24 lg:bottom-6 right-4 sm:right-6 z-[65] w-[calc(100%-2rem)] max-w-md rounded-2xl bg-white/95 backdrop-blur-xl border border-amber-300 shadow-[0_18px_42px_rgba(15,23,42,0.16)] p-4 space-y-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="relative w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                <BellRing className="w-5 h-5" aria-hidden="true" />
                <span
                  aria-hidden="true"
                  className="absolute -inset-1 rounded-2xl border-2 border-amber-400/70 animate-ping opacity-40"
                />
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 text-[10px] font-extrabold uppercase tracking-wide">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-600 animate-pulse" />
                    Permintaan Baru · Real-time
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-bold uppercase">
                    {roleLabel}
                  </span>
                </div>
                <p className="text-sm font-extrabold text-slate-900 truncate">
                  {latestRealtimeReset.userName}
                </p>
                <p className="text-xs text-slate-600 leading-snug break-words">
                  <span className="font-medium text-slate-700">{latestRealtimeReset.email}</span> meminta kode reset kata sandi.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={dismissRealtimeReset}
              aria-label="Tutup notifikasi permintaan reset sandi"
              className="min-w-[36px] min-h-[36px] -mr-1 -mt-1 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
            <div className="flex items-center gap-1.5 flex-wrap">
              <ResetCountdownBadge
                request={latestRealtimeReset}
                nowMs={nowMs}
                compact
                testId="realtime-alert-countdown"
              />
              <button
                type="button"
                onClick={toggleResetSound}
                aria-label={
                  resetSoundEnabled
                    ? 'Matikan suara notifikasi reset sandi'
                    : 'Aktifkan suara notifikasi reset sandi'
                }
                title={resetSoundEnabled ? 'Suara aktif' : 'Suara senyap'}
                className={`min-h-[32px] px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                  resetSoundEnabled
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {resetSoundEnabled ? (
                  <>
                    <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Suara Aktif</span>
                  </>
                ) : (
                  <>
                    <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Senyap</span>
                  </>
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                dismissRealtimeReset();
                onReviewResets();
              }}
              className="min-h-[38px] px-3.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition-colors interactive-press"
            >
              <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Tinjau &amp; Terbitkan Kode</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
