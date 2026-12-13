import React from 'react';
import { BellRing, KeyRound, Volume2, VolumeX, X } from 'lucide-react';
import { useApp } from '../../context/AppContext.js';
import { ResetCountdownBadge, useNowTick } from './ResetCountdownBadge.js';

export function AdminResetRealtimeBanner({
  onReviewResets,
}: {
  onReviewResets: () => void;
}) {
  const {
    currentUser,
    effectivePermissions,
    latestRealtimeReset,
    dismissRealtimeReset,
    resetSoundEnabled,
    toggleResetSound,
    testResetSound,
    showToast,
  } = useApp();

  const canMonitorResets = Boolean(
    currentUser &&
      (currentUser.role === 'admin' ||
        effectivePermissions.has('admin-pengguna') ||
        effectivePermissions.has('action.manage_users'))
  );

  const nowMs = useNowTick(Boolean(latestRealtimeReset));

  if (!canMonitorResets || !latestRealtimeReset || latestRealtimeReset.status !== 'pending') {
    return null;
  }

  return (
    <aside
      aria-label="Notifikasi Permintaan Reset Sandi Baru"
      data-testid="realtime-reset-alert"
      className="fixed bottom-20 right-4 sm:bottom-6 sm:right-6 z-40 max-w-md w-full bg-slate-900 text-white rounded-2xl shadow-2xl border border-slate-700 p-4 animate-bounce-subtle"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-400 flex items-center justify-center shrink-0 mt-0.5 animate-pulse">
            <KeyRound className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-extrabold uppercase tracking-wider">
                Permintaan Baru
              </span>
              <ResetCountdownBadge
                request={latestRealtimeReset}
                nowMs={nowMs}
                compact
                testId="realtime-alert-countdown"
              />
            </div>
            <p className="text-sm font-bold text-white">
              {latestRealtimeReset.userName} ({latestRealtimeReset.email})
            </p>
            <p className="text-xs text-slate-300">
              Mengajukan reset kata sandi mandiri. Tinjau dan terbitkan kode sekali pakai.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={dismissRealtimeReset}
          aria-label="Tutup notifikasi"
          className="text-slate-400 hover:text-white p-1 rounded-lg transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="mt-3 pt-3 border-t border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleResetSound}
            title={resetSoundEnabled ? 'Suara aktif' : 'Suara senyap'}
            className={`p-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 transition-colors ${
              resetSoundEnabled
                ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/30'
                : 'bg-slate-800 border-slate-700 text-slate-400 hover:bg-slate-700'
            }`}
          >
            {resetSoundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => {
              void testResetSound().then((played) => {
                showToast(
                  played ? 'Nada notifikasi diputar.' : 'Audio diblokir browser — klik halaman.',
                  played ? 'info' : 'warning'
                );
              });
            }}
            className="p-2 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs transition-colors"
            title="Tes suara notifikasi"
          >
            <BellRing className="w-3.5 h-3.5 text-amber-400" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            dismissRealtimeReset();
            onReviewResets();
          }}
          className="min-h-[38px] px-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold transition-colors"
        >
          Buka Kelola Pengguna &amp; Tinjau
        </button>
      </div>
    </aside>
  );
}
