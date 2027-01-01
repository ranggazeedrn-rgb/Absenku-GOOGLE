import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertCircle,
  Building2,
  Camera,
  CheckCircle2,
  QrCode,
  RefreshCw,
  ScanBarcode,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.js';
import type { BarcodeSimulationMode } from '../../types/absenku.js';
import { BottomSheet } from '../../components/ui/BottomSheet.js';
import { ThoughtLine } from '../../components/ui/ThoughtLine.js';
import { StatusBadge } from '../../components/ui/StatusBadge.js';
import { UnitBarcodeGraphic } from '../../components/ui/UnitBarcodeGraphic.js';
import {
  evaluateCheckInStatus,
  getWibTimeParts,
  validateScannedUnitBarcode,
} from '../../utils/attendanceLogic.js';
import { getSynchronizedWibTime } from '../../utils/clockSync.js';
import { parseDynamicQrPayload } from '../../utils/geofence.js';
import { parseManagedUnitQrPayload } from '../../utils/unitQr.js';

type CachedCoordinates = { lat: number; lng: number; timestamp: number };

const GPS_FRESH_MS = 15_000;
const GPS_OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  timeout: 5000,
  maximumAge: GPS_FRESH_MS,
};

/** One-shot fix used only when the warm cache is missing/stale. Never rejects. */
function getFreshCoordinates(): Promise<CachedCoordinates | null> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          timestamp: position.timestamp || Date.now(),
        }),
      () => resolve(null),
      GPS_OPTIONS
    );
  });
}

export function AbsenSheet({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { currentUser, locations, attendance, settings, checkIn, checkOut } = useApp();
  const [simMode, setSimMode] = useState<BarcodeSimulationMode>('valid_unit');
  const [scannedCode, setScannedCode] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraNote, setCameraNote] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [manualReason, setManualReason] = useState('');
  const [manualError, setManualError] = useState('');
  const [submitBusy, setSubmitBusy] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitStage, setSubmitStage] = useState<number | null>(null);
  const [gpsStatus, setGpsStatus] = useState<'warming' | 'ready' | 'error'>('warming');
  // Synchronous double-submit guard: set before any await, unlike state.
  const submittingRef = useRef(false);
  const coordsRef = useRef<CachedCoordinates | null>(null);
  const gpsWatchRef = useRef<number | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanIntervalRef = useRef<number | null>(null);

  const unit = locations.find((l) => l.id === currentUser?.locationId) ?? locations[0];
  const otherUnit = locations.find((l) => l.id !== unit?.id) ?? locations[1];

  const stopCamera = useCallback(() => {
    if (scanIntervalRef.current !== null) {
      window.clearInterval(scanIntervalRef.current);
      scanIntervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    if (!open) {
      stopCamera();
      // Never carry a fix across sheet sessions: the student may have moved.
      coordsRef.current = null;
      setGpsStatus('warming');
      setScannedCode(null);
      setManualCode('');
      setManualError('');
      setSubmitError('');
      setSubmitStage(null);
      setCameraNote('');
    }
    return () => stopCamera();
  }, [open, stopCamera]);

  // GPS warm-up: start watching as soon as the scanner opens so a fix is
  // usually cached by the time the student taps Absen (no cold-start wait).
  useEffect(() => {
    if (!open) {
      if (gpsWatchRef.current !== null) {
        navigator.geolocation?.clearWatch(gpsWatchRef.current);
        gpsWatchRef.current = null;
      }
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatus('error');
      return;
    }
    setGpsStatus(coordsRef.current ? 'ready' : 'warming');
    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        coordsRef.current = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          // Stamp with the fix's own time, not delivery time, so an
          // OS-cached fix cannot masquerade as fresh for another 15s.
          timestamp: position.timestamp || Date.now(),
        };
        setGpsStatus('ready');
      },
      () => {
        if (!coordsRef.current) setGpsStatus('error');
      },
      GPS_OPTIONS
    );
    gpsWatchRef.current = watchId;
    return () => {
      navigator.geolocation.clearWatch(watchId);
      if (gpsWatchRef.current === watchId) gpsWatchRef.current = null;
    };
  }, [open]);

  /** Cached fix if <15s old, otherwise one fresh fix. Stale cache is never
      used as a fallback — resolves null on failure instead. */
  const resolveCoordinates = useCallback(async (): Promise<CachedCoordinates | null> => {
    const cached = coordsRef.current;
    if (cached && Date.now() - cached.timestamp < GPS_FRESH_MS) return cached;
    coordsRef.current = null;
    const fresh = await getFreshCoordinates();
    if (fresh) {
      coordsRef.current = fresh;
      setGpsStatus('ready');
      return fresh;
    }
    setGpsStatus('error');
    return null;
  }, []);

  // Real live camera QR frame scanner via jsQR
  useEffect(() => {
    if (!cameraActive) return;

    const tick = () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2 || video.videoWidth === 0) return;

      const width = Math.min(video.videoWidth, 640);
      const height = Math.round((video.videoHeight / video.videoWidth) * width);
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      ctx.drawImage(video, 0, 0, width, height);
      const imageData = ctx.getImageData(0, 0, width, height);
      const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: 'dontInvert',
      });

      if (decoded?.data) {
        const value = decoded.data.trim();
        if (value) {
          setScannedCode(value);
          setSubmitError('');
          stopCamera();
        }
      }
    };

    scanIntervalRef.current = window.setInterval(tick, 240);
    return () => {
      if (scanIntervalRef.current !== null) {
        window.clearInterval(scanIntervalRef.current);
        scanIntervalRef.current = null;
      }
    };
  }, [cameraActive, stopCamera]);

  if (!currentUser) return null;

  const wib = getSynchronizedWibTime();
  const workStart = unit?.workStart ?? settings.defaultWorkStart;
  const tolerance = unit?.toleranceMinutes ?? settings.defaultToleranceMinutes;

  const todayRecord = attendance.find(
    (a) => a.studentId === currentUser.id && a.date === wib.dateIso
  );

  const hasCheckedIn = Boolean(todayRecord?.checkInTime);
  const hasCheckedOut = Boolean(todayRecord?.checkOutTime);
  const isLeaveToday =
    todayRecord?.status === 'izin' || todayRecord?.status === 'sakit';

  const predictedCheckInStatus = evaluateCheckInStatus(
    wib.hmFormatted,
    workStart,
    tolerance
  );

  // Evaluate managed unit QR (UMB-QR|...), dynamic kiosk QR (UMB-DYN|...), and static unit barcode
  const parsedManagedQr = scannedCode ? parseManagedUnitQrPayload(scannedCode) : null;
  const parsedDynamicQr = scannedCode ? parseDynamicQrPayload(scannedCode) : null;
  const scanValidation = (() => {
    if (!scannedCode) return null;
    // Static unit barcode codes are no longer sent to students, so the
    // client cannot verify unit ownership locally; the server is the
    // authority and will reject a QR from another unit.
    if (unit && !unit.barcodeCode) {
      return {
        valid: true,
        scannedCode: parsedManagedQr?.barcodeCode ?? parsedDynamicQr?.barcodeCode ?? scannedCode,
        isDynamic: Boolean(parsedManagedQr?.isDynamicSession || parsedDynamicQr?.isDynamic),
      };
    }
    if (parsedManagedQr?.isManagedUnitQr) {
      if (!unit) {
        return {
          valid: false,
          scannedCode: parsedManagedQr.barcodeCode,
          reason: 'Unit kerja penempatan Anda belum ditetapkan.',
          isDynamic: parsedManagedQr.isDynamicSession,
        };
      }
      if (parsedManagedQr.barcodeCode.toUpperCase() === unit.barcodeCode.toUpperCase()) {
        return {
          valid: true,
          scannedCode: parsedManagedQr.barcodeCode,
          isDynamic: true,
        };
      }
      return {
        valid: false,
        scannedCode: parsedManagedQr.barcodeCode,
        reason: `QR Code milik unit lain (${parsedManagedQr.barcodeCode}). Pindai QR di ${unit.name}.`,
        isDynamic: true,
      };
    }
    if (parsedDynamicQr?.isDynamic) {
      if (!unit) {
        return {
          valid: false,
          scannedCode: parsedDynamicQr.barcodeCode,
          reason: 'Unit kerja penempatan Anda belum ditetapkan.',
          isDynamic: true,
        };
      }
      if (parsedDynamicQr.barcodeCode.toUpperCase() === unit.barcodeCode.toUpperCase()) {
        return {
          valid: true,
          scannedCode: parsedDynamicQr.barcodeCode,
          isDynamic: true,
        };
      }
      return {
        valid: false,
        scannedCode: parsedDynamicQr.barcodeCode,
        reason: `QR dinamis milik unit lain (${parsedDynamicQr.barcodeCode}). Pindai QR di ${unit.name}.`,
        isDynamic: true,
      };
    }
    const base = validateScannedUnitBarcode(scannedCode, unit, locations);
    return { ...base, isDynamic: false };
  })();

  const handleToggleCamera = async () => {
    if (cameraActive) {
      stopCamera();
      setCameraNote('');
      return;
    }
    setCameraNote('');
    setScannedCode(null);
    setSubmitError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraNote(
        'Kamera langsung tidak tersedia pada browser ini. Gunakan input kode unit manual di bawah.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      setCameraNote(
        'Kamera perangkat tidak terdeteksi atau izin ditolak. Gunakan input kode unit manual di bawah.'
      );
    }
  };

  const handleApplyManualCode = () => {
    const value = manualCode.trim();
    if (!value) return;
    stopCamera();
    setCameraNote('');
    setSubmitError('');
    setScannedCode(value);
    setManualCode('');
  };

  const handleSelectMode = (mode: BarcodeSimulationMode) => {
    setSimMode(mode);
    setManualError('');
    setSubmitError('');
    if (mode === 'camera_denied') {
      stopCamera();
      setScannedCode(null);
    } else if (mode === 'wrong_unit') {
      setScannedCode(otherUnit?.barcodeCode ?? null);
    } else {
      setScannedCode(null);
    }
  };

  const handlePrimaryAbsen = async () => {
    if (!scanValidation?.valid || !scannedCode || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitBusy(true);
    setSubmitStage(0);
    setSubmitError('');
    try {
      setSubmitStage(1);
      const coords = await resolveCoordinates();
      if (!coords && settings.requireGeofence) {
        setSubmitError(
          'Lokasi GPS belum tersedia. Izinkan akses lokasi pada browser, tunggu ikon lokasi muncul, lalu coba absen lagi.'
        );
        return;
      }
      setSubmitStage(2);
      const payload = {
        scannedBarcode: scannedCode,
        ...(coords ? { lat: coords.lat, lng: coords.lng } : {}),
      };
      const res = !hasCheckedIn
        ? await checkIn(payload)
        : !hasCheckedOut
        ? await checkOut(payload)
        : { ok: false, message: 'Presensi hari ini sudah lengkap.' };

      if (res.ok) {
        onClose();
      } else {
        setSubmitError(res.message);
      }
    } finally {
      submittingRef.current = false;
      setSubmitBusy(false);
      setSubmitStage(null);
    }
  };

  const handleManualSubmit = async () => {
    if (submittingRef.current) return;
    setManualError('');
    setSubmitError('');
    if (manualReason.trim().length < 10) {
      setManualError('Alasan absen manual minimal 10 karakter.');
      return;
    }
    submittingRef.current = true;
    setSubmitBusy(true);
    setSubmitStage(1);
    try {
      const coords = await resolveCoordinates();
      if (!coords && settings.requireGeofence) {
        setManualError(
          'Lokasi GPS belum tersedia. Izinkan akses lokasi pada browser, tunggu ikon lokasi muncul, lalu coba lagi.'
        );
        return;
      }
      setSubmitStage(2);
      const payload = {
        isManual: true,
        manualReason: manualReason.trim(),
        ...(coords ? { lat: coords.lat, lng: coords.lng } : {}),
      };
      const res = !hasCheckedIn
        ? await checkIn(payload)
        : !hasCheckedOut
        ? await checkOut(payload)
        : { ok: false, message: 'Presensi hari ini sudah lengkap.' };
      if (res.ok) {
        setManualReason('');
        onClose();
      } else {
        setManualError(res.message);
      }
    } finally {
      submittingRef.current = false;
      setSubmitBusy(false);
      setSubmitStage(null);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Presensi QR & Barcode Unit"
      subtitle={`${wib.fullDateIndonesian} · ${wib.hmFormatted} WIB`}
    >
      {/* Hidden canvas used for real jsQR frame decoding */}
      <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

      {/* Status Hari Ini & Unit Kerja Penempatan */}
      <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-500">Status Hari Ini</span>
          {todayRecord ? (
            <StatusBadge status={todayRecord.status} />
          ) : (
            <StatusBadge status="belum" />
          )}
        </div>
        <div className="grid grid-cols-2 gap-3 pt-1 text-sm">
          <div>
            <span className="text-xs text-slate-500 block">Jam Masuk</span>
            <span className="font-bold text-slate-900 tabular-nums">
              {todayRecord?.checkInTime ? `${todayRecord.checkInTime} WIB` : 'Belum absen'}
            </span>
          </div>
          <div>
            <span className="text-xs text-slate-500 block">Jam Pulang</span>
            <span className="font-bold text-slate-900 tabular-nums">
              {todayRecord?.checkOutTime ? `${todayRecord.checkOutTime} WIB` : 'Belum pulang'}
            </span>
          </div>
        </div>
        <div className="pt-2 border-t border-slate-200/70 space-y-1">
          <div className="text-xs text-slate-700 flex items-center gap-1.5">
            <Building2 className="w-3.5 h-3.5 text-brand-600 shrink-0" />
            <span className="truncate font-semibold">{unit?.name ?? 'Unit Kerja Kampus UMB'}</span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <span className="truncate">{unit?.address}</span>
            <span className="font-mono font-semibold text-brand-700 shrink-0 tabular-nums">
              {unit?.barcodeCode} · {workStart} (+{tolerance}m)
            </span>
          </div>
        </div>
      </div>

      {/* Panel Simulasi Kondisi Scan (Demo / Dev only or when camera unavailable) */}
      {!import.meta.env.PROD && (
        <div className="rounded-2xl bg-brand-50/60 border border-brand-200/80 p-3.5 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-brand-950">
            <QrCode className="w-3.5 h-3.5 text-brand-600" />
            <span>Simulasi Pemindaian (Pengujian)</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'valid_unit', label: 'Barcode Sesuai' },
                { id: 'wrong_unit', label: 'Barcode Salah' },
                { id: 'camera_denied', label: 'Kamera Ditolak' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  handleSelectMode(opt.id);
                  if (opt.id === 'valid_unit') {
                    setScannedCode(unit?.barcodeCode ?? null);
                  }
                }}
                className={`min-h-[40px] px-2 rounded-xl text-[11px] font-semibold border transition-colors ${
                  simMode === opt.id
                    ? 'bg-brand-600 text-white border-brand-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Area Pemindai QR / Barcode */}
      {isLeaveToday ? (
        <div className="rounded-2xl bg-sky-50 border border-sky-200 p-4 text-sm text-sky-900 font-medium">
          Anda berstatus <strong>{todayRecord?.status === 'sakit' ? 'Sakit' : 'Izin'}</strong> hari
          ini, sehingga tidak perlu melakukan scan barcode presensi.
        </div>
      ) : hasCheckedIn && hasCheckedOut ? (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 flex items-center gap-3 text-sm text-emerald-900 font-medium">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          <span>
            Presensi masuk dan pulang hari ini sudah lengkap. Terima kasih atas kedisiplinan Anda.
          </span>
        </div>
      ) : simMode === 'camera_denied' ? (
        <div
          role="alert"
          className="rounded-2xl bg-amber-50 border border-amber-200 p-4 space-y-2.5"
        >
          <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
            <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0" />
            <span>Izin Kamera Perangkat Ditolak</span>
          </div>
          <p className="text-xs text-amber-900 leading-relaxed">
            AbsenKu membutuhkan akses kamera untuk memindai QR dinamis atau barcode pada Unit Kerja Kampus UMB.
          </p>
          <ol className="text-xs text-amber-900 space-y-1 list-decimal list-inside">
            <li>Ketuk ikon gembok / pengaturan situs pada bilah alamat browser.</li>
            <li>Ubah izin <strong>Kamera (Camera)</strong> menjadi <strong>Izinkan (Allow)</strong>.</li>
            <li>Ketuk tombol di bawah untuk mengaktifkan pemindai kembali.</li>
          </ol>
          <button
            type="button"
            onClick={() => {
              handleSelectMode('valid_unit');
              setCameraNote('');
            }}
            className="w-full min-h-[44px] mt-1 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Periksa Izin Kamera Lagi</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Viewfinder Kamera Real QR Scanner */}
          <div className="rounded-2xl bg-slate-900 text-white p-4 space-y-3 relative overflow-hidden">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-emerald-300 flex items-center gap-1.5">
                <ScanBarcode className="w-4 h-4" />
                <span>Pemindai QR Kios & Barcode</span>
              </span>
              <span
                className={`px-2 py-1 rounded-md text-[10px] font-semibold ${
                  cameraActive
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : scanValidation?.valid
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-white/10 text-slate-300'
                }`}
              >
                {cameraActive
                  ? 'Kamera aktif · auto-detect'
                  : scanValidation?.valid
                  ? 'Kode terdeteksi'
                  : 'Kamera nonaktif'}
              </span>
            </div>

            <div className="relative rounded-xl bg-slate-950/90 border border-slate-700/80 h-40 flex flex-col items-center justify-center overflow-hidden px-4">
              {cameraActive && (
                <video
                  ref={videoRef}
                  muted
                  playsInline
                  className="absolute inset-0 w-full h-full object-cover opacity-75"
                />
              )}

              {/* Corner scanner reticle */}
              <div className="relative z-10 w-48 h-28 flex flex-col items-center justify-center">
                <span className="absolute top-0 left-0 w-5 h-5 border-t-2 border-l-2 border-emerald-400 rounded-tl-md" />
                <span className="absolute top-0 right-0 w-5 h-5 border-t-2 border-r-2 border-emerald-400 rounded-tr-md" />
                <span className="absolute bottom-0 left-0 w-5 h-5 border-b-2 border-l-2 border-emerald-400 rounded-bl-md" />
                <span className="absolute bottom-0 right-0 w-5 h-5 border-b-2 border-r-2 border-emerald-400 rounded-br-md" />
                <div className="w-40 h-0.5 bg-emerald-400/90 shadow-[0_0_8px_#34d399] animate-scan-beam" />
                <span className="mt-3 text-[11px] font-medium text-slate-100 text-center bg-slate-950/60 px-2 py-0.5 rounded-md">
                  {cameraActive
                    ? 'Arahkan kamera ke QR Kios Unit Kerja...'
                    : scanValidation
                    ? `Terdeteksi: ${scanValidation.scannedCode}`
                    : 'Aktifkan kamera untuk memindai QR kode unit'}
                </span>
              </div>
            </div>

            <p className="text-[11px] text-slate-300" aria-live="polite">
              {gpsStatus === 'ready'
                ? 'Lokasi GPS siap — absen akan langsung terkirim.'
                : gpsStatus === 'warming'
                ? 'Mencari lokasi GPS…'
                : 'Lokasi GPS belum tersedia. Izinkan akses lokasi agar geofence dapat diverifikasi.'}
            </p>

            {cameraNote && (
              <p className="text-[11px] text-amber-200 leading-relaxed">{cameraNote}</p>
            )}

            {cameraActive ? (
              <button
                type="button"
                onClick={() => void handleToggleCamera()}
                className="w-full min-h-[44px] rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <Camera className="w-4 h-4" />
                <span>Matikan Kamera</span>
              </button>
            ) : !scanValidation?.valid ? (
              <button
                type="button"
                onClick={() => void handleToggleCamera()}
                className="w-full min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors"
              >
                <ScanBarcode className="w-4 h-4" />
                <span>Buka Kamera &amp; Pindai QR</span>
              </button>
            ) : null}

            {!cameraActive && !scanValidation?.valid && (
              <details className="rounded-xl border border-white/10 bg-white/5 text-slate-200">
                <summary className="cursor-pointer select-none px-3 py-3 min-h-[44px] flex items-center text-[11px] font-semibold text-slate-300 hover:text-white">
                  Input kode unit manual (fallback)
                </summary>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleApplyManualCode();
                  }}
                  className="px-3 pb-3 space-y-2"
                >
                  <div className="flex flex-col sm:flex-row gap-2">
                    <label htmlFor="manual-unit-code-input" className="sr-only">
                      Kode unit kerja
                    </label>
                    <input
                      id="manual-unit-code-input"
                      type="text"
                      value={manualCode}
                      onChange={(e) => setManualCode(e.target.value)}
                      placeholder="Tempel barcode atau payload QR unit"
                      className="flex-1 min-h-[44px] px-3 rounded-lg bg-slate-950/70 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-400"
                    />
                    <button
                      type="submit"
                      disabled={!manualCode.trim()}
                      className="min-h-[44px] px-3.5 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold text-white transition-colors"
                    >
                      Terapkan
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Gunakan hanya jika kamera tidak tersedia atau QR tidak terbaca.
                  </p>
                </form>
              </details>
            )}
          </div>

          {submitError && (
            <div
              role="alert"
              className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-800"
            >
              {submitError}
            </div>
          )}

          {/* Hasil Validasi Scan */}
          {scanValidation?.valid && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 text-emerald-800 text-xs font-bold">
                  {scanValidation.isDynamic ? (
                    <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  )}
                  <span>
                    {scanValidation.isDynamic
                      ? 'QR Dinamis Kios Terdeteksi'
                      : 'Barcode Unit Kerja Terverifikasi'}
                  </span>
                </div>
                <span className="font-mono text-[11px] font-bold text-emerald-800">
                  {scanValidation.scannedCode}
                </span>
              </div>

              <div className="flex justify-center">
                <UnitBarcodeGraphic code={scanValidation.scannedCode} compact />
              </div>

              {!hasCheckedIn && (
                <p className="text-xs text-slate-700 text-center">
                  Status tercatat saat ini:{' '}
                  <strong
                    className={
                      predictedCheckInStatus === 'hadir' ? 'text-emerald-700' : 'text-amber-700'
                    }
                  >
                    {predictedCheckInStatus === 'hadir' ? 'Hadir Tepat Waktu' : 'Terlambat'}
                  </strong>{' '}
                  (batas {workStart} + {tolerance} menit).
                </p>
              )}

              {submitBusy && submitStage !== null && <ThoughtLine activeIndex={submitStage} />}

              <button
                type="button"
                disabled={submitBusy}
                onClick={handlePrimaryAbsen}
                aria-disabled={submitBusy}
                className="w-full min-h-[48px] rounded-xl bg-brand-600 hover:bg-brand-700 disabled:bg-slate-300 disabled:text-slate-500 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm shadow-brand-600/20 transition-colors"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {submitBusy
                    ? 'Menyimpan Presensi...'
                    : !hasCheckedIn
                    ? 'Absen Masuk Sekarang'
                    : 'Absen Pulang Sekarang'}
                </span>
              </button>
            </div>
          )}

          {scanValidation && !scanValidation.valid && (
            <div className="space-y-3">
              <div
                role="status"
                aria-live="polite"
                className="rounded-2xl bg-rose-50 border border-rose-200 p-3.5 space-y-1.5"
              >
                <div className="flex items-center gap-2 text-rose-800 font-bold text-xs">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>Kode Tidak Cocok ({scanValidation.scannedCode})</span>
                </div>
                <p className="text-xs text-rose-700 leading-relaxed">{scanValidation.reason}</p>
              </div>

              <button
                type="button"
                disabled
                className="w-full min-h-[48px] rounded-xl bg-slate-200 text-slate-500 font-bold text-sm cursor-not-allowed"
              >
                {!hasCheckedIn ? 'Absen Masuk (Scan Kode Wajib)' : 'Absen Pulang (Scan Kode Wajib)'}
              </button>

              {settings.allowManualAttendance ? (
                <div className="rounded-2xl border border-slate-200 p-4 space-y-2.5 bg-slate-50/70">
                  <label
                    htmlFor="manual-reason-input"
                    className="block text-xs font-bold text-slate-800"
                  >
                    Absen manual dengan alasan
                  </label>
                  <textarea
                    id="manual-reason-input"
                    rows={2}
                    value={manualReason}
                    onChange={(e) => {
                      setManualReason(e.target.value);
                      if (manualError) setManualError('');
                    }}
                    placeholder="Contoh: Layar kios unit sedang mati atau penugasan rapat kampus (min. 10 karakter)"
                    className="w-full p-3 rounded-xl bg-white border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-600"
                  />
                  {manualError && (
                    <p className="text-xs font-medium text-rose-600">{manualError}</p>
                  )}
                  {submitBusy && submitStage !== null && (
                    <ThoughtLine activeIndex={submitStage} />
                  )}
                  <button
                    type="button"
                    disabled={submitBusy}
                    onClick={handleManualSubmit}
                    aria-disabled={submitBusy}
                    className="w-full min-h-[48px] rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
                  >
                    {submitBusy
                      ? 'Mengirim...'
                      : !hasCheckedIn
                      ? 'Kirim Absen Masuk Manual'
                      : 'Kirim Absen Pulang Manual'}
                  </button>
                </div>
              ) : (
                <p className="text-xs text-slate-500 text-center">
                  Opsi absen manual saat ini dinonaktifkan oleh administrator kampus.
                </p>
              )}
            </div>
          )}

          {!scanValidation && (
            <button
              type="button"
              disabled
              className="w-full min-h-[48px] rounded-xl bg-slate-100 text-slate-500 font-semibold text-sm cursor-not-allowed"
            >
              {!hasCheckedIn
                ? 'Pindai QR Kios / barcode unit untuk Absen Masuk'
                : 'Pindai QR Kios / barcode unit untuk Absen Pulang'}
            </button>
          )}
        </div>
      )}
    </BottomSheet>
  );
}
