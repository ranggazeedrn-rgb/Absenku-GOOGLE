import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import QRCode from 'qrcode';
import {
  Building2,
  CheckCircle2,
  Clock,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useApp, type KioskQrData } from '../../context/AppContext.js';
import type { PklLocation } from '../../types/absenku.js';
import { getSynchronizedNowMs, getSynchronizedWibTime } from '../../utils/clockSync.js';
import { formatRotationCountdown } from '../../utils/unitQr.js';
import { StatusBadge } from './StatusBadge.js';
import { BrandLogo } from './BrandLogo.js';
import { SMOOTH_EASE } from './MotionPrimitives.js';

export function KioskQrModal({
  location,
  onClose,
}: {
  location: PklLocation | null;
  onClose: () => void;
}) {
  const { fetchKioskQr } = useApp();
  const [data, setData] = useState<KioskQrData | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [remainingSec, setRemainingSec] = useState<number>(600);
  const [wib, setWib] = useState(() => getSynchronizedWibTime());

  const loadQr = useCallback(async () => {
    if (!location) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchKioskQr(location.id);
      setData(res);
      setRemainingSec(res.qr.remainingSeconds);
      const url = await QRCode.toDataURL(res.qr.payload, {
        width: 320,
        margin: 2,
        color: {
          dark: '#064e3b',
          light: '#ffffff',
        },
        errorCorrectionLevel: 'M',
      });
      setQrDataUrl(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat QR dinamis kios.');
    } finally {
      setLoading(false);
    }
  }, [fetchKioskQr, location]);

  useEffect(() => {
    if (!location) return;
    void loadQr();
  }, [location, loadQr]);

  // Countdown + automatic QR rotation every 10 minutes + live WIB clock with millisecond sync
  useEffect(() => {
    if (!location) return;
    const timer = window.setInterval(() => {
      setWib(getSynchronizedWibTime());
      setData((prev) => {
        if (!prev) return prev;
        const left = Math.max(0, Math.ceil((prev.qr.expiresAtMs - getSynchronizedNowMs()) / 1000));
        setRemainingSec(left);
        if (left <= 0) {
          void loadQr();
        }
        return prev;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [location, loadQr]);

  useEffect(() => {
    if (!location) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [location, onClose]);

  const windowSeconds = data?.qr.windowSeconds ?? 600;
  const pct = Math.max(0, Math.min(100, (remainingSec / windowSeconds) * 100));

  return (
    <AnimatePresence>
      {location && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          role="dialog"
          aria-modal="true"
          aria-label={`Layar Kios QR ${location.name}`}
          className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.24, ease: SMOOTH_EASE }}
            className="w-full max-w-4xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-auto"
          >
            {/* Top Kiosk Header */}
            <div className="absenku-gradient text-white px-5 sm:px-7 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <BrandLogo variant="icon" size="md" tone="dark" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-emerald-100 text-xs font-semibold">
                    <QrCode className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">AbsenKu · Layar Kios QR Dinamis</span>
                  </div>
                  <h2 className="text-lg sm:text-xl font-extrabold tracking-tight truncate mt-0.5">
                    {location.name}
                  </h2>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void loadQr()}
                  disabled={loading}
                  aria-label="Perbarui kode QR sekarang"
                  className="min-w-[42px] min-h-[42px] px-3 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors interactive-press"
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">Perbarui</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Tutup mode kios QR"
                  className="min-w-[42px] min-h-[42px] rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors interactive-press"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Main Kiosk Body */}
            <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80">
              {/* Left: Dynamic QR Display */}
              <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col items-center justify-center text-center space-y-5 bg-slate-50/40">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-slate-500">{wib.fullDateIndonesian}</p>
                  <p className="text-3xl sm:text-4xl font-extrabold text-slate-900 tabular-nums tracking-tight">
                    {wib.timeFormatted}{' '}
                    <span className="text-base font-bold text-brand-700">WIB</span>
                  </p>
                </div>

                {error ? (
                  <div className="w-full max-w-xs rounded-2xl bg-rose-50 border border-rose-200 p-5 text-sm text-rose-800 space-y-2">
                    <p className="font-bold">Gagal Memuat QR</p>
                    <p className="text-xs">{error}</p>
                    <button
                      type="button"
                      onClick={() => void loadQr()}
                      className="min-h-[40px] px-4 rounded-xl bg-rose-600 text-white text-xs font-semibold"
                    >
                      Coba Lagi
                    </button>
                  </div>
                ) : (
                  <div className="bg-white p-4 rounded-3xl border border-slate-200 shadow-sm flex flex-col items-center">
                    {qrDataUrl ? (
                      <motion.img
                        key={data?.qr.windowIndex ?? qrDataUrl}
                        initial={{ opacity: 0.35, scale: 0.96 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ duration: 0.25, ease: SMOOTH_EASE }}
                        src={qrDataUrl}
                        alt={`QR Dinamis ${location.name}`}
                        className="w-60 h-60 sm:w-72 sm:h-72 object-contain"
                      />
                    ) : (
                      <div className="w-60 h-60 sm:w-72 sm:h-72 flex items-center justify-center text-slate-400">
                        <Loader2 className="w-8 h-8 animate-spin text-brand-600" />
                      </div>
                    )}

                    <div className="mt-3 w-full space-y-1.5">
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-600 tabular-nums">
                        <span className="inline-flex items-center gap-1 text-brand-700">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Token Terenkripsi HMAC
                        </span>
                        <span>Rotasi dalam {formatRotationCountdown(remainingSec)}</span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full bg-brand-600 transition-[width] duration-700"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                )}

            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5 font-mono font-bold text-brand-700">
                <Building2 className="w-3.5 h-3.5" />
                {location.barcodeCode}
              </span>
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                {location.workStart}–{location.workEnd} WIB (+{location.toleranceMinutes}m)
              </span>
            </div>
          </div>

          {/* Right: Live Check-In Feed */}
          <div className="lg:col-span-5 p-5 sm:p-6 flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">
                  Presensi Masuk Hari Ini
                </h3>
                <span className="text-xs font-bold text-brand-700 tabular-nums">
                  {data?.recentCheckIns.length ?? 0} siswa
                </span>
              </div>

              {!data || data.recentCheckIns.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
                  Belum ada siswa yang memindai QR unit ini hari ini.
                </div>
              ) : (
                <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                  {data.recentCheckIns.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl border border-slate-200/80 p-3 flex items-center justify-between gap-2 bg-white"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">
                          {item.studentName}
                        </p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          {item.nis} · Masuk {item.checkInTime} WIB
                          {item.checkOutTime ? ` · Pulang ${item.checkOutTime}` : ''}
                        </p>
                      </div>
                      <StatusBadge
                        status={item.status as 'hadir' | 'terlambat' | 'izin' | 'sakit' | 'alpa'}
                        size="xs"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl bg-emerald-50 border border-emerald-200/80 p-3.5 text-xs text-emerald-900 flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Tampilkan layar ini pada tablet atau monitor meja unit kerja. Kode QR berganti otomatis
                setiap 10 menit sehingga foto layar tidak dapat digunakan ulang dari luar kampus.
              </p>
            </div>
          </div>
        </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
