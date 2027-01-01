import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Ban,
  Building2,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  Loader2,
  Maximize2,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useApp, type UnitQrPayloadData } from '../../context/AppContext.js';
import type {
  PklLocation,
  QrDurationMode,
  QrTokenStatus,
  UnitQrTokenItem,
} from '../../types/absenku.js';
import {
  buildDefaultQrLabel,
  formatRotationCountdown,
  QR_DURATION_LABELS,
} from '../../utils/unitQr.js';
import { ResponsiveTable } from './ResponsiveTable.js';
import { Dialog } from './Dialog.js';
import { KioskQrModal } from './KioskQrModal.js';
import { EmptyState } from './StateViews.js';
import { SMOOTH_EASE } from './MotionPrimitives.js';

const DURATION_OPTIONS: Array<{
  mode: QrDurationMode;
  label: string;
  helper: string;
}> = [
  { mode: '1_hour', label: '1 Jam', helper: 'Otomatis kedaluwarsa 60 menit setelah dibuat' },
  { mode: 'today', label: 'Hari Ini', helper: 'Berlaku hingga pukul 23:59 WIB hari ini' },
  {
    mode: 'dynamic_45s',
    label: 'Mode Layar Dinamis 10 Menit',
    helper: 'Kode QR berputar tiap 10 menit untuk layar kios',
  },
  { mode: 'permanent', label: 'Permanen (maks. 30 hari)', helper: 'Berlaku maksimal 30 hari, lalu wajib diterbitkan ulang' },
];

function formatWibDateTime(iso: string | null | undefined): string {
  if (!iso) return 'Permanen (Tanpa Batas)';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d)} WIB`;
}

function getCreatorRoleLabel(role: 'admin' | 'pembimbing'): string {
  return role === 'admin' ? 'Admin' : 'Pembimbing';
}

function QrStatusBadge({ status }: { status: QrTokenStatus | string }) {
  const styles: Record<string, { label: string; cls: string }> = {
    aktif: {
      label: 'Aktif',
      cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    },
    kedaluwarsa: {
      label: 'Kedaluwarsa',
      cls: 'bg-amber-50 text-amber-800 border-amber-200',
    },
    dicabut: {
      label: 'Dicabut',
      cls: 'bg-rose-50 text-rose-700 border-rose-200',
    },
  };
  const cfg = styles[status] ?? {
    label: String(status || 'Aktif'),
    cls: 'bg-slate-50 text-slate-700 border-slate-200',
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-bold whitespace-nowrap ${cfg.cls}`}
    >
      {cfg.label}
    </span>
  );
}

function CreatorRoleBadge({ role }: { role: 'admin' | 'pembimbing' }) {
  const isAdmin = role === 'admin';
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-bold whitespace-nowrap ${
        isAdmin
          ? 'bg-brand-50 text-brand-800 border-brand-200'
          : 'bg-sky-50 text-sky-800 border-sky-200'
      }`}
    >
      {isAdmin ? (
        <ShieldCheck className="w-3 h-3 shrink-0" />
      ) : (
        <UserCheck className="w-3 h-3 shrink-0" />
      )}
      <span>{getCreatorRoleLabel(role)}</span>
    </span>
  );
}

export function UnitQrManager({
  initialUnitId,
}: {
  initialUnitId?: string;
}) {
  const { fetchUnitQrData, fetchUnitQrPayload, generateUnitQr, revokeUnitQr, showToast } = useApp();

  const [units, setUnits] = useState<PklLocation[]>([]);
  const [tokens, setTokens] = useState<UnitQrTokenItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Generator form state
  const [selectedUnitId, setSelectedUnitId] = useState<string>(initialUnitId ?? '');
  const [label, setLabel] = useState('');
  const [durationMode, setDurationMode] = useState<QrDurationMode>('today');
  const [deactivatePrevious, setDeactivatePrevious] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);

  // Preview state
  const [selectedTokenId, setSelectedTokenId] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [dynamicPayload, setDynamicPayload] = useState<UnitQrPayloadData | null>(null);
  const [dynamicCountdown, setDynamicCountdown] = useState<number>(600);
  const [kioskModalUnit, setKioskModalUnit] = useState<PklLocation | null>(null);
  const previewCardRef = useRef<HTMLDivElement | null>(null);

  // Log filters & revoke dialog
  const [searchQuery, setSearchQuery] = useState('');
  const [unitFilter, setUnitFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | QrTokenStatus>('all');
  const [revokeTarget, setRevokeTarget] = useState<UnitQrTokenItem | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const loadData = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        const res = await fetchUnitQrData();
        setUnits(res.units);
        setTokens(res.tokens);
        setSelectedUnitId((prev) => {
          if (initialUnitId && res.units.some((u) => u.id === initialUnitId)) {
            return initialUnitId;
          }
          if (prev && res.units.some((u) => u.id === prev)) return prev;
          return res.units[0]?.id ?? '';
        });
        setSelectedTokenId((prev) => {
          if (prev && res.tokens.some((t) => t.id === prev)) return prev;
          const preferred =
            (initialUnitId
              ? res.tokens.find((t) => t.workUnitId === initialUnitId && t.status === 'aktif')
              : null) ??
            res.tokens.find((t) => t.status === 'aktif') ??
            res.tokens[0] ??
            null;
          return preferred?.id ?? null;
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal memuat data QR Unit Kerja.';
        showToast(msg, 'error');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [fetchUnitQrData, initialUnitId, showToast]
  );

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  useEffect(() => {
    if (initialUnitId && units.some((u) => u.id === initialUnitId)) {
      setSelectedUnitId(initialUnitId);
    }
  }, [initialUnitId, units]);

  const selectedUnitForForm = useMemo(
    () => units.find((u) => u.id === selectedUnitId) ?? null,
    [units, selectedUnitId]
  );

  const selectedToken = useMemo(
    () => tokens.find((t) => t.id === selectedTokenId) ?? null,
    [tokens, selectedTokenId]
  );

  const selectedTokenUnit = useMemo(
    () => (selectedToken ? units.find((u) => u.id === selectedToken.workUnitId) ?? null : null),
    [units, selectedToken]
  );

  // If the previewed token is active dynamic_45s, pull its rotating
  // 10-minute payload. There is deliberately no static-token fallback:
  // the stored session token itself is not scannable.
  useEffect(() => {
    if (!selectedToken || selectedToken.durationMode !== 'dynamic_45s' || selectedToken.status !== 'aktif') {
      setDynamicPayload(null);
      return;
    }

    let cancelled = false;
    const pullDynamic = async () => {
      try {
        const data = await fetchUnitQrPayload(selectedToken.id);
        if (!cancelled) {
          setDynamicPayload(data);
          setDynamicCountdown(data.remainingSeconds);
        }
      } catch {
        if (!cancelled) setDynamicPayload(null);
      }
    };

    void pullDynamic();
    const tick = window.setInterval(() => {
      setDynamicCountdown((prev) => {
        if (prev <= 1) {
          void pullDynamic();
          return dynamicPayload?.windowSeconds ?? 600;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      cancelled = true;
      window.clearInterval(tick);
    };
  }, [selectedToken, fetchUnitQrPayload]);

  const effectiveQrPayload = useMemo(() => {
    if (!selectedToken) return '';
    if (selectedToken.durationMode === 'dynamic_45s') {
      return selectedToken.status === 'aktif' ? dynamicPayload?.payload ?? '' : '';
    }
    return selectedToken.token;
  }, [selectedToken, dynamicPayload]);

  // Render high-res QR data URL whenever effectiveQrPayload changes
  useEffect(() => {
    if (!effectiveQrPayload) {
      setQrDataUrl('');
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(effectiveQrPayload, {
      width: 440,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });

    return () => {
      cancelled = true;
    };
  }, [effectiveQrPayload]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUnitId) {
      showToast('Pilih Unit Kerja terlebih dahulu.', 'error');
      return;
    }

    setIsGenerating(true);
    try {
      const created = await generateUnitQr({
        workUnitId: selectedUnitId,
        label: label.trim() || undefined,
        durationMode,
        deactivatePrevious,
      });
      setLabel('');
      await loadData(true);
      setSelectedTokenId(created.id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal membuat QR Code unit kerja.';
      showToast(msg, 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleConfirmRevoke = async () => {
    if (!revokeTarget) return;
    setRevokingId(revokeTarget.id);
    try {
      await revokeUnitQr(revokeTarget.id);
      await loadData(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mencabut QR Code.';
      showToast(msg, 'error');
    } finally {
      setRevokingId(null);
      setRevokeTarget(null);
    }
  };

  const handleDownloadPng = async () => {
    if (!selectedToken || !qrDataUrl) return;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 900;
      canvas.height = 1140;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Crisp white background
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Brand header band
      ctx.fillStyle = '#0a7a5a';
      ctx.fillRect(0, 0, canvas.width, 150);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 34px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ABSENKU · UNIVERSITAS MAYASARI BAKTI', canvas.width / 2, 68);

      ctx.fillStyle = '#d1fae5';
      ctx.font = '600 22px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText('KARTU QR PRESENSI UNIT KERJA PKL', canvas.width / 2, 112);

      // Unit name & label
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 32px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(selectedToken.workUnitName, canvas.width / 2, 224, 820);

      ctx.fillStyle = '#475569';
      ctx.font = '600 22px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(selectedToken.label, canvas.width / 2, 266, 820);

      // Draw QR image inside clean bordered frame
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Gagal merender QR PNG.'));
        el.src = qrDataUrl;
      });

      const qrSize = 520;
      const qrX = (canvas.width - qrSize) / 2;
      const qrY = 308;

      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 3;
      ctx.strokeRect(qrX - 18, qrY - 18, qrSize + 36, qrSize + 36);
      ctx.drawImage(img, qrX, qrY, qrSize, qrSize);

      // Validity & Creator footer box
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(60, 886, canvas.width - 120, 196);
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2;
      ctx.strokeRect(60, 886, canvas.width - 120, 196);

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 22px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(
        `Masa Berlaku: ${QR_DURATION_LABELS[selectedToken.durationMode]}`,
        canvas.width / 2,
        936
      );

      ctx.fillStyle = '#475569';
      ctx.font = '500 20px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(
        `Kedaluwarsa: ${formatWibDateTime(selectedToken.expiresAt)}`,
        canvas.width / 2,
        976
      );

      ctx.fillStyle = '#065f46';
      ctx.font = 'bold 22px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(
        `Dibuat oleh: ${selectedToken.createdByName} (${getCreatorRoleLabel(selectedToken.createdByRole)})`,
        canvas.width / 2,
        1032,
        740
      );

      const safeSlug = selectedToken.workUnitName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 36);
      const link = document.createElement('a');
      link.download = `qr-absenku-${safeSlug || 'unit'}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
      showToast('Gambar kartu QR PNG berhasil diunduh.');
    } catch {
      showToast('Gagal mengunduh gambar PNG QR.', 'error');
    }
  };

  const handlePrintCard = () => {
    if (!selectedToken) return;
    window.print();
  };

  const handleInspectToken = (token: UnitQrTokenItem) => {
    setSelectedTokenId(token.id);
    previewCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const filteredTokens = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tokens.filter((t) => {
      if (unitFilter !== 'all' && t.workUnitId !== unitFilter) return false;
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.workUnitName.toLowerCase().includes(q) ||
        t.label.toLowerCase().includes(q) ||
        t.createdByName.toLowerCase().includes(q) ||
        t.token.toLowerCase().includes(q)
      );
    });
  }, [tokens, searchQuery, unitFilter, statusFilter]);

  const activeCount = useMemo(() => tokens.filter((t) => t.status === 'aktif').length, [tokens]);

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200/80 p-8 flex flex-col items-center justify-center gap-3 text-slate-500">
        <Loader2 className="w-6 h-6 animate-spin text-brand-600" />
        <p className="text-sm font-medium">Memuat generator dan log QR Unit Kerja...</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top 2-Column Workspace: Generator Form + Active QR Preview Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Form Generate QR */}
        <section
          aria-label="Form buat QR Code Unit Kerja"
          className="lg:col-span-5 bg-white rounded-2xl p-5 shadow-xs border border-slate-200/80 space-y-4 qr-no-print"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <QrCode className="w-4 h-4 text-brand-600" />
                <span>Generator QR Unit Kerja</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Buat QR presensi resmi dengan masa berlaku terkendali dan tercatat di log audit.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadData(true)}
              disabled={refreshing}
              aria-label="Segarkan daftar QR"
              className="min-w-[36px] min-h-[36px] rounded-xl border border-slate-200 hover:bg-slate-50 flex items-center justify-center text-slate-600 transition-colors interactive-press"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-brand-600' : ''}`} />
            </button>
          </div>

          {units.length === 0 ? (
            <EmptyState
              icon={Building2}
              title="Belum Ada Unit Kerja Aktif"
              description="Tambahkan atau aktifkan unit kerja penempatan terlebih dahulu untuk membuat QR absensi."
            />
          ) : (
            <form onSubmit={handleGenerate} className="space-y-3.5" noValidate>
              <div>
                <label htmlFor="qr-unit-select" className="block text-xs font-semibold text-slate-700 mb-1">
                  Unit Kerja
                </label>
                <select
                  id="qr-unit-select"
                  value={selectedUnitId}
                  onChange={(e) => setSelectedUnitId(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-600"
                >
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
                {selectedUnitForForm && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    {selectedUnitForForm.address} · Jam kerja {selectedUnitForForm.workStart}–{selectedUnitForForm.workEnd} WIB
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="qr-label-input" className="block text-xs font-semibold text-slate-700 mb-1">
                  Label QR <span className="font-normal text-slate-400">(opsional)</span>
                </label>
                <input
                  id="qr-label-input"
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder={
                    selectedUnitForForm
                      ? buildDefaultQrLabel(selectedUnitForForm.name)
                      : 'Contoh: QR Harian Unit Rektorat'
                  }
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Kosongkan untuk mengisi otomatis dengan nama unit dan tanggal hari ini.
                </p>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-slate-700">Masa Berlaku QR</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {DURATION_OPTIONS.map((opt) => {
                    const active = durationMode === opt.mode;
                    return (
                      <button
                        key={opt.mode}
                        type="button"
                        onClick={() => setDurationMode(opt.mode)}
                        aria-pressed={active}
                        className={`p-3 rounded-xl border text-left transition-colors interactive-press ${
                          active
                            ? 'bg-brand-50 border-brand-500 text-brand-900 shadow-2xs'
                            : 'bg-white border-slate-200 hover:border-slate-300 text-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold">{opt.label}</span>
                          {active && <CheckCircle2 className="w-3.5 h-3.5 text-brand-600 shrink-0" />}
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                          {opt.helper}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200/80 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={deactivatePrevious}
                  onChange={(e) => setDeactivatePrevious(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 accent-brand-600"
                />
                <div>
                  <span className="text-xs font-bold text-slate-800 block">
                    Nonaktifkan QR lama pada unit ini
                  </span>
                  <span className="text-[11px] text-slate-500 block">
                    Mencegah penyalahgunaan foto QR sebelumnya saat QR baru diterbitkan.
                  </span>
                </div>
              </label>

              <button
                type="submit"
                disabled={isGenerating}
                className="w-full min-h-[48px] px-4 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:bg-brand-400 text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-xs transition-colors interactive-press"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Menerbitkan QR Code...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Generate QR Code Unit</span>
                  </>
                )}
              </button>
            </form>
          )}
        </section>

        {/* Active QR Preview Card */}
        <section
          ref={previewCardRef}
          aria-label="Pratinjau Kartu QR Aktif"
          className="lg:col-span-7 bg-white rounded-2xl p-5 shadow-xs border border-slate-200/80 qr-print-area"
        >
          {!selectedToken ? (
            <EmptyState
              icon={QrCode}
              title="Belum Ada QR Code Dipilih"
              description="Buat QR Code baru melalui formulir di samping atau klik Lihat QR pada tabel log di bawah."
            />
          ) : (
            <AnimatePresence mode="wait">
              <motion.div
                key={selectedToken.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: SMOOTH_EASE }}
                className="space-y-4"
              >
                {/* Header row */}
                <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-slate-100">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-extrabold text-slate-900">
                        {selectedToken.workUnitName}
                      </h3>
                      <QrStatusBadge status={selectedToken.status} />
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5 font-medium">
                      {selectedToken.label}
                    </p>
                  </div>

                  {/* Creator attribution badge (required format) */}
                  <div
                    data-testid="qr-creator-badge"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-brand-50 border border-brand-200/80 text-xs font-bold text-brand-900"
                  >
                    {selectedToken.createdByRole === 'admin' ? (
                      <ShieldCheck className="w-3.5 h-3.5 text-brand-700 shrink-0" />
                    ) : (
                      <UserCheck className="w-3.5 h-3.5 text-brand-700 shrink-0" />
                    )}
                    <span>
                      Dibuat oleh: {selectedToken.createdByName} (
                      {getCreatorRoleLabel(selectedToken.createdByRole)})
                    </span>
                  </div>
                </div>

                {/* Body: QR Canvas + Metadata */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
                  <div className="sm:col-span-5 flex flex-col items-center">
                    <div
                      className={`p-3 rounded-2xl border-2 bg-white shadow-xs transition-opacity ${
                        selectedToken.status === 'aktif'
                          ? 'border-brand-200'
                          : 'border-slate-200 opacity-60'
                      }`}
                    >
                      {qrDataUrl ? (
                        <img
                          src={qrDataUrl}
                          alt={`QR Code presensi ${selectedToken.workUnitName}`}
                          className="w-52 h-52 sm:w-48 sm:h-48 object-contain"
                        />
                      ) : (
                        <div className="w-48 h-48 flex items-center justify-center text-slate-400">
                          <Loader2 className="w-6 h-6 animate-spin" />
                        </div>
                      )}
                    </div>

                    {selectedToken.durationMode === 'dynamic_45s' &&
                      selectedToken.status === 'aktif' && (
                        <div className="w-full max-w-[216px] mt-2.5 space-y-1">
                          <div className="flex items-center justify-between text-[11px] font-semibold text-brand-700 tabular-nums">
                            <span>Rotasi Dinamis</span>
                            <span>{formatRotationCountdown(dynamicCountdown)}</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className="h-full bg-brand-600 transition-[width] duration-700"
                              style={{ width: `${Math.max(0, Math.min(100, (dynamicCountdown / (dynamicPayload?.windowSeconds ?? 600)) * 100))}%` }}
                            />
                          </div>
                        </div>
                      )}
                  </div>

                  <div className="sm:col-span-7 space-y-3">
                    <div className="grid grid-cols-1 gap-2 rounded-xl bg-slate-50 border border-slate-200/70 p-3.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500">Mode Masa Berlaku</span>
                        <span className="font-bold text-slate-900">
                          {QR_DURATION_LABELS[selectedToken.durationMode]}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500">Waktu Dibuat</span>
                        <span className="font-semibold text-slate-800 tabular-nums">
                          {formatWibDateTime(selectedToken.createdAt)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500">Berlaku Hingga</span>
                        <span className="font-semibold text-slate-800 tabular-nums">
                          {formatWibDateTime(selectedToken.expiresAt)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500">Kode Token</span>
                        <span className="font-mono text-[11px] font-bold text-brand-700 truncate max-w-[200px]">
                          {selectedToken.token}
                        </span>
                      </div>
                      {selectedToken.revokedByName && (
                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/70">
                          <span className="text-rose-600 font-semibold">Dicabut oleh</span>
                          <span className="font-bold text-rose-700">
                            {selectedToken.revokedByName}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Action Buttons */}
                    <div className="flex flex-wrap items-center gap-2 qr-no-print">
                      <button
                        type="button"
                        onClick={() => void handleDownloadPng()}
                        disabled={!qrDataUrl}
                        className="min-h-[42px] px-3.5 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:bg-brand-300 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors interactive-press"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Unduh PNG</span>
                      </button>

                      <button
                        type="button"
                        onClick={handlePrintCard}
                        className="min-h-[42px] px-3.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 transition-colors interactive-press"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Cetak Kartu QR</span>
                      </button>

                      {selectedToken.durationMode === 'dynamic_45s' &&
                        selectedToken.status === 'aktif' &&
                        selectedTokenUnit && (
                          <button
                            type="button"
                            onClick={() => setKioskModalUnit(selectedTokenUnit)}
                            className="min-h-[42px] px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors interactive-press"
                          >
                            <Maximize2 className="w-3.5 h-3.5" />
                            <span>Mode Kios</span>
                          </button>
                        )}

                      {selectedToken.status === 'aktif' && (
                        <button
                          type="button"
                          onClick={() => setRevokeTarget(selectedToken)}
                          className="min-h-[42px] px-3.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5 transition-colors interactive-press"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          <span>Cabut QR</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </motion.div>
            </AnimatePresence>
          )}
        </section>
      </div>

      {/* QR Creation Log Table */}
      <section
        aria-label="Log Pembuatan QR Code"
        className="space-y-3 qr-no-print"
      >
        <div className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Clock className="w-4 h-4 text-brand-600" />
              <span>Log Pembuatan QR Unit Kerja</span>
              <span className="text-xs font-bold text-brand-700 bg-brand-50 border border-brand-200/70 px-2 py-0.5 rounded-md tabular-nums">
                {activeCount} Aktif · {tokens.length} Total
              </span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Seluruh riwayat penerbitan QR tercatat lengkap beserta pembuat dan status validasinya.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="relative flex-1 sm:w-56">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <label htmlFor="qr-log-search" className="sr-only">
                Cari log QR berdasarkan unit, label, atau nama pembuat
              </label>
              <input
                id="qr-log-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari unit, label, pembuat..."
                className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
            </div>

            <select
              aria-label="Filter unit kerja log QR"
              value={unitFilter}
              onChange={(e) => setUnitFilter(e.target.value)}
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
            >
              <option value="all">Semua Unit</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter status log QR"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | QrTokenStatus)}
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
            >
              <option value="all">Semua Status</option>
              <option value="aktif">Aktif</option>
              <option value="expired">Kedaluwarsa</option>
              <option value="revoked">Dicabut</option>
            </select>
          </div>
        </div>

        {filteredTokens.length === 0 ? (
          <EmptyState
            icon={QrCode}
            title="Belum Ada Riwayat QR"
            description="Belum ada QR Code yang cocok dengan filter saat ini. Buat QR baru melalui formulir di atas."
          />
        ) : (
          <ResponsiveTable
            data={filteredTokens}
            keyExtractor={(t) => t.id}
            columns={[
              {
                key: 'unit',
                header: 'Unit Kerja',
                render: (t) => (
                  <div className="min-w-[160px]">
                    <p className="font-bold text-slate-900">{t.workUnitName}</p>
                    <p className="text-[11px] text-slate-500 font-mono truncate max-w-[200px]">
                      {t.token}
                    </p>
                  </div>
                ),
              },
              {
                key: 'label',
                header: 'Label QR',
                render: (t) => (
                  <span className="text-xs font-semibold text-slate-800">{t.label}</span>
                ),
              },
              {
                key: 'created',
                header: 'Waktu Dibuat',
                render: (t) => (
                  <span className="text-xs text-slate-600 tabular-nums whitespace-nowrap">
                    {formatWibDateTime(t.createdAt)}
                  </span>
                ),
              },
              {
                key: 'validity',
                header: 'Masa Berlaku',
                render: (t) => (
                  <div className="text-xs">
                    <p className="font-semibold text-slate-800">
                      {QR_DURATION_LABELS[t.durationMode]}
                    </p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {formatWibDateTime(t.expiresAt)}
                    </p>
                  </div>
                ),
              },
              {
                key: 'creator',
                header: 'Pembuat',
                render: (t) => (
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-slate-900">{t.createdByName}</p>
                    <CreatorRoleBadge role={t.createdByRole} />
                  </div>
                ),
              },
              {
                key: 'status',
                header: 'Status',
                render: (t) => (
                  <div className="space-y-0.5">
                    <QrStatusBadge status={t.status} />
                    {t.revokedByName && (
                      <p className="text-[10px] text-rose-600">oleh {t.revokedByName}</p>
                    )}
                  </div>
                ),
              },
              {
                key: 'actions',
                header: 'Aksi',
                align: 'right',
                render: (t) => (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleInspectToken(t)}
                      className={`min-h-[36px] px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap interactive-press ${
                        selectedTokenId === t.id
                          ? 'bg-brand-600 text-white'
                          : 'bg-brand-50 hover:bg-brand-100 text-brand-700'
                      }`}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Lihat QR</span>
                    </button>
                    {t.status === 'aktif' && (
                      <button
                        type="button"
                        disabled={revokingId === t.id}
                        onClick={() => setRevokeTarget(t)}
                        className="min-h-[36px] px-2.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap interactive-press disabled:opacity-50"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        <span>Cabut</span>
                      </button>
                    )}
                  </div>
                ),
              },
            ]}
            renderMobileCard={(t) => (
              <div className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200/80 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900">{t.workUnitName}</p>
                    <p className="text-xs text-slate-600 mt-0.5">{t.label}</p>
                  </div>
                  <QrStatusBadge status={t.status} />
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 rounded-xl p-2.5">
                  <div>
                    <span className="text-[11px] text-slate-500 block">Dibuat</span>
                    <span className="font-semibold text-slate-800 tabular-nums">
                      {formatWibDateTime(t.createdAt)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500 block">Masa Berlaku</span>
                    <span className="font-semibold text-slate-800">
                      {QR_DURATION_LABELS[t.durationMode]}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs font-bold text-slate-800 truncate">
                      {t.createdByName}
                    </span>
                    <CreatorRoleBadge role={t.createdByRole} />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => handleInspectToken(t)}
                    className="min-h-[42px] px-3.5 rounded-xl bg-brand-50 border border-brand-200 text-brand-700 text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Lihat QR</span>
                  </button>
                  {t.status === 'aktif' && (
                    <button
                      type="button"
                      onClick={() => setRevokeTarget(t)}
                      className="min-h-[42px] px-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>Cabut</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          />
        )}
      </section>

      <KioskQrModal location={kioskModalUnit} onClose={() => setKioskModalUnit(null)} />

      <Dialog
        open={Boolean(revokeTarget)}
        onClose={() => setRevokeTarget(null)}
        onConfirm={() => void handleConfirmRevoke()}
        title="Cabut QR Code Unit Kerja?"
        description={`QR "${revokeTarget?.label ?? ''}" pada ${revokeTarget?.workUnitName ?? ''} akan langsung dinonaktifkan dan tidak dapat dipindai lagi oleh siswa.`}
        confirmLabel="Ya, Cabut QR"
        tone="danger"
      />
    </div>
  );
}
