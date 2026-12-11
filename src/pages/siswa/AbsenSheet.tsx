import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertCircle,
  Building2,
  Camera,
  CheckCircle2,
  LocateFixed,
  MapPin,
  QrCode,
  RefreshCw,
  ScanBarcode,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.js';
import type { BarcodeSimulationMode } from '../../types/absenku.js';
import { BottomSheet } from '../../components/ui/BottomSheet.js';
import { StatusBadge } from '../../components/ui/StatusBadge.js';
import { UnitBarcodeGraphic } from '../../components/ui/UnitBarcodeGraphic.js';
import {
  evaluateCheckInStatus,
  getWibTimeParts,
  validateScannedUnitBarcode,
} from '../../utils/attendanceLogic.js';
import {
  evaluateGeofence,
  parseDynamicQrPayload,
  type GeofenceCheckResult,
} from '../../utils/geofence.js';
import { parseManagedUnitQrPayload } from '../../utils/unitQr.js';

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
  const [isScanning, setIsScanning] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraNote, setCameraNote] = useState('');
  const [manualReason, setManualReason] = useState('');
  const [manualError, setManualError] = useState('');
  const [submitBusy, setSubmitBusy] = useState(false);
  const [submitError, setSubmitError] = useState('');

  // GPS Geofence state
  const [geoCoords, setGeoCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoMessage, setGeoMessage] = useState('');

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

  const requestGpsLocation = useCallback(() => {
    setGeoMessage('');
    if (!navigator.geolocation) {
      setGeoMessage('Browser tidak mendukung GPS. Koordinat unit dapat digunakan pada mode demo.');
      return;
    }
    setGeoLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoCoords({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        });
        setGeoLoading(false);
      },
      () => {
        setGeoLoading(false);
        setGeoMessage('Izin GPS belum aktif atau sinyal lokasi tidak tersedia.');
      },
      { enableHighAccuracy: true, timeout: 7000, maximumAge: 15000 }
    );
  }, []);

  useEffect(() => {
    if (!open) {
      stopCamera();
      setScannedCode(null);
      setIsScanning(false);
      setManualError('');
      setSubmitError('');
      setCameraNote('');
      setGeoMessage('');
    } else {
      requestGpsLocation();
    }
    return () => stopCamera();
  }, [open, stopCamera, requestGpsLocation]);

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

  const wib = getWibTimeParts();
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

  const geofenceResult: GeofenceCheckResult | null =
    geoCoords && unit
      ? evaluateGeofence(
          geoCoords.lat,
          geoCoords.lng,
          unit.lat,
          unit.lng,
          unit.radiusMeters
        )
      : null;

  const geofenceBlocked =
    Boolean(settings.requireGeofence) &&
    (!geofenceResult || !geofenceResult.withinRadius);

  const handleToggleCamera = async () => {
    if (cameraActive) {
      stopCamera();
      setCameraNote('');
      return;
    }
    setCameraNote('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraNote(
        'Kamera langsung tidak tersedia pada browser ini. Gunakan tombol Pindai Barcode / QR di bawah.'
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
        'Kamera perangkat tidak terdeteksi atau izin ditolak. Gunakan tombol Pindai Barcode Unit di bawah.'
      );
    }
  };

  const handleScanBarcode = () => {
    if (simMode === 'camera_denied') return;
    setIsScanning(true);
    setManualError('');
    setSubmitError('');
    setTimeout(() => {
      const code =
        simMode === 'valid_unit'
          ? unit?.barcodeCode ?? 'UMB-UNIT-TIPD-01'
          : otherUnit?.barcodeCode ?? 'UMB-UNIT-LAIN-99';
      setScannedCode(code);
      setIsScanning(false);
    }, 240);
  };

  const handleSelectMode = (mode: BarcodeSimulationMode) => {
    setSimMode(mode);
    setManualError('');
    setSubmitError('');
    if (mode === 'camera_denied') {
      stopCamera();
      setScannedCode(null);
    } else if (mode === 'wrong_unit') {
      setScannedCode(otherUnit?.barcodeCode ?? 'UMB-UNIT-BAAK-02');
    } else {
      setScannedCode(null);
    }
  };

  const handleUseDemoUnitGps = () => {
    if (!unit) return;
    setGeoCoords({ lat: unit.lat, lng: unit.lng });
    setGeoMessage('');
  };

  const handlePrimaryAbsen = async () => {
    if (!scanValidation?.valid || !scannedCode || geofenceBlocked) return;
    setSubmitBusy(true);
    setSubmitError('');
    try {
      const payload = {
        scannedBarcode: scannedCode,
        lat: geoCoords?.lat,
        lng: geoCoords?.lng,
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
      setSubmitBusy(false);
    }
  };

  const handleManualSubmit = async () => {
    setManualError('');
    setSubmitError('');
    if (manualReason.trim().length < 10) {
      setManualError('Alasan absen manual minimal 10 karakter.');
      return;
    }
    setSubmitBusy(true);
    try {
      const payload = {
        isManual: true,
        manualReason: manualReason.trim(),
        lat: geoCoords?.lat,
        lng: geoCoords?.lng,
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
      setSubmitBusy(false);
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

      {/* GPS Geofencing Status Panel */}
      <div className="rounded-2xl bg-white border border-slate-200/80 p-3.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
            <MapPin className="w-3.5 h-3.5 text-brand-600 shrink-0" />
            <span>
              Verifikasi Lokasi GPS
              {settings.requireGeofence ? ' (Wajib)' : ' (Opsional)'}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {!import.meta.env.PROD && unit && (
              <button
                type="button"
                onClick={handleUseDemoUnitGps}
                className="min-h-[30px] px-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold transition-colors"
              >
                Titik Unit
              </button>
            )}
            <button
              type="button"
              onClick={requestGpsLocation}
              disabled={geoLoading}
              aria-label="Perbarui koordinat GPS"
              className="min-h-[30px] px-2 rounded-lg bg-brand-50 hover:bg-brand-100 text-brand-700 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
            >
              <LocateFixed className={`w-3.5 h-3.5 ${geoLoading ? 'animate-spin' : ''}`} />
              <span>{geoLoading ? 'Mencari...' : 'Cek GPS'}</span>
            </button>
          </div>
        </div>

        {geofenceResult ? (
          <div
            className={`rounded-xl px-3 py-2 text-xs flex items-center justify-between gap-2 ${
              geofenceResult.withinRadius
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200/80'
                : 'bg-rose-50 text-rose-800 border border-rose-200/80'
            }`}
          >
            <span className="font-semibold">
              {geofenceResult.withinRadius ? 'Dalam radius unit kerja' : 'Di luar radius unit kerja'}
            </span>
            <span className="font-mono font-bold tabular-nums">
              {geofenceResult.distanceMeters} m / maks {geofenceResult.radiusMeters} m
            </span>
          </div>
        ) : (
          <p className="text-[11px] text-slate-500">
            {geoMessage ||
              `Radius geofence unit kerja: ${unit?.radiusMeters ?? 100} meter dari titik gedung.`}
          </p>
        )}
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
                onClick={() => handleSelectMode(opt.id)}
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
            onClick={() => handleSelectMode('valid_unit')}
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
              <button
                type="button"
                onClick={handleToggleCamera}
                className="min-h-[34px] px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>{cameraActive ? 'Matikan Kamera' : 'Buka Kamera QR'}</span>
              </button>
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
                    : isScanning
                    ? 'Membaca kode unit kerja...'
                    : scanValidation?.valid
                    ? `Terdeteksi: ${scanValidation.scannedCode}`
                    : 'Buka kamera atau pindai kode unit kerja'}
                </span>
              </div>
            </div>

            {cameraNote && (
              <p className="text-[11px] text-amber-200 leading-relaxed">{cameraNote}</p>
            )}

            <button
              type="button"
              onClick={handleScanBarcode}
              disabled={isScanning}
              className="w-full min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors"
            >
              <ScanBarcode className="w-4 h-4" />
              <span>
                {isScanning
                  ? 'Memindai Kode Unit...'
                  : scanValidation
                  ? 'Pindai Ulang Barcode Unit'
                  : 'Pindai Barcode Unit'}
              </span>
            </button>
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
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 space-y-3">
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

              {geofenceBlocked && (
                <p className="text-xs font-semibold text-rose-700 text-center">
                  Presensi memerlukan verifikasi GPS di dalam radius {unit?.radiusMeters ?? 100}m.
                </p>
              )}

              <button
                type="button"
                disabled={submitBusy || geofenceBlocked}
                onClick={handlePrimaryAbsen}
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
              <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3.5 space-y-1.5">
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
                  <button
                    type="button"
                    disabled={submitBusy}
                    onClick={handleManualSubmit}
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
