import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Building2,
  CalendarDays,
  CheckCircle2,
  Download,
  GraduationCap,
  Maximize2,
  Printer,
  QrCode,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.js';
import type { User } from '../../types/absenku.js';
import {
  buildStudentIdCardPayload,
  formatParticipantCardNumber,
  resolveParticipantPeriod,
} from '../../utils/studentIdCard.js';
import { exportStudentIdCardPdf } from '../../utils/reportExport.js';

interface StudentPklCardProps {
  student: User;
}

const STATUS_BADGE_CLASSES: Record<'aktif' | 'akan-datang' | 'selesai', string> = {
  aktif: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  'akan-datang': 'bg-amber-50 text-amber-800 border-amber-200',
  selesai: 'bg-slate-100 text-slate-700 border-slate-200',
};

export function StudentPklCard({ student }: StudentPklCardProps) {
  const {
    schoolSchedules,
    placements,
    cohorts,
    locations,
    users,
    todayIso,
    showToast,
  } = useApp();

  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrZoomOpen, setQrZoomOpen] = useState(false);

  const location = useMemo(
    () => locations.find((l) => l.id === student.locationId),
    [locations, student.locationId]
  );

  const supervisor = useMemo(
    () => users.find((u) => u.id === student.pembimbingId),
    [users, student.pembimbingId]
  );

  const periodInfo = useMemo(
    () =>
      resolveParticipantPeriod({
        student,
        schoolSchedules,
        placements,
        cohorts,
        todayIso,
      }),
    [student, schoolSchedules, placements, cohorts, todayIso]
  );

  const cardNumber = useMemo(
    () => formatParticipantCardNumber(student, periodInfo.startDate),
    [student, periodInfo.startDate]
  );

  const unitName = location?.name ?? 'Belum ditempatkan';
  const supervisorName = supervisor?.name ?? '-';

  const qrPayload = useMemo(
    () =>
      buildStudentIdCardPayload({
        student,
        cardNumber,
        unitName,
        supervisorName,
        periodLabel: periodInfo.periodLabel,
        waveLabel: periodInfo.waveLabel,
      }),
    [student, cardNumber, unitName, supervisorName, periodInfo.periodLabel, periodInfo.waveLabel]
  );

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(qrPayload, {
      width: 420,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#09090B',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [qrPayload]);

  useEffect(() => {
    if (!qrZoomOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setQrZoomOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [qrZoomOpen]);

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPdf = () => {
    if (!qrDataUrl) {
      showToast('Kode QR sedang disiapkan, coba beberapa saat lagi.', 'info');
      return;
    }
    const fileName = exportStudentIdCardPdf({
      student,
      cardNumber,
      unitName,
      supervisorName,
      waveLabel: periodInfo.waveLabel,
      periodLabel: periodInfo.periodLabel,
      statusLabel: periodInfo.statusLabel,
      qrDataUrl,
    });
    showToast(`Kartu peserta PKL berhasil diunduh (${fileName}).`, 'success');
  };

  return (
    <section
      aria-labelledby="pkl-card-heading"
      className="bg-white rounded-2xl shadow-xs border border-slate-200/80 p-4 sm:p-5 space-y-4"
    >
      {/* Toolbar (hidden during print) */}
      <div className="qr-no-print flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200/80 text-emerald-700 flex items-center justify-center shrink-0">
            <QrCode className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <h3 id="pkl-card-heading" className="text-sm font-bold text-slate-900">
              Kartu Tanda Peserta PKL Digital
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Tunjukkan QR ini untuk verifikasi identitas peserta PKL di lingkungan kampus.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={!qrDataUrl}
            className="flex-1 sm:flex-initial min-h-[40px] px-3.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Unduh PDF</span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="flex-1 sm:flex-initial min-h-[40px] px-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors shadow-2xs"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Cetak Kartu</span>
          </button>
        </div>
      </div>

      {/* Printable Digital ID Card Surface */}
      <div className="id-card-print-area rounded-2xl border border-emerald-200/80 bg-white overflow-hidden shadow-xs">
        {/* Institutional Header Band */}
        <div className="absenku-gradient px-4 sm:px-5 py-3.5 text-white flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-9 h-9 rounded-xl bg-white/95 text-emerald-700 flex items-center justify-center shrink-0 shadow-xs"
              aria-hidden="true"
            >
              <svg viewBox="0 0 256 256" fill="none" className="w-6 h-6">
                <path
                  fill="#047857"
                  d="M111.5 46 H144.5 L163.2 92.8 L139.4 116.6 L128 88 L80 208 H48 Z"
                />
                <path
                  fill="#047857"
                  d="M159.1 165.9 L182.9 142.1 L208 208 H176 Z"
                />
                <path
                  fill="#10b981"
                  d="M81.2 105.3 L124.0 148.1 L194.8 77.3 L213.2 95.7 L124.0 184.9 L62.8 123.7 Z"
                />
              </svg>
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-extrabold tracking-wider uppercase text-emerald-50 leading-tight">
                Kartu Peserta PKL Digital
              </p>
              <p className="text-[11px] sm:text-xs font-medium text-emerald-100/95 leading-tight mt-0.5">
                Universitas Mayasari Bakti · Portal AbsenKu
              </p>
            </div>
          </div>

          <span
            className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-bold ${STATUS_BADGE_CLASSES[periodInfo.statusTone]}`}
          >
            <CheckCircle2 className="w-3 h-3" />
            <span>{periodInfo.statusLabel}</span>
          </span>
        </div>

        {/* Card Content Body */}
        <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-12 gap-4 items-center bg-gradient-to-br from-white via-white to-emerald-50/40">
          {/* Student Details */}
          <div className="sm:col-span-8 space-y-3.5 min-w-0">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl absenku-gradient text-white text-base font-extrabold flex items-center justify-center shrink-0 shadow-2xs">
                {student.avatarInitials}
              </div>
              <div className="min-w-0">
                <h4 className="text-base font-extrabold text-slate-900 leading-tight">
                  {student.name}
                </h4>
                <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
                  NIS/NIM: <span className="font-semibold text-slate-800">{student.nis ?? '-'}</span>
                  {student.kelas ? ` · ${student.kelas}` : ''}
                </p>
              </div>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5 pt-2.5 border-t border-slate-100 text-xs">
              <div className="min-w-0">
                <dt className="text-[11px] text-slate-500 flex items-center gap-1">
                  <GraduationCap className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span>Asal Sekolah</span>
                </dt>
                <dd className="font-semibold text-slate-900 mt-0.5 leading-snug">
                  {student.schoolOrigin ?? '-'}
                </dd>
              </div>

              <div className="min-w-0">
                <dt className="text-[11px] text-slate-500 flex items-center gap-1">
                  <Building2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span>Unit Kerja Kampus</span>
                </dt>
                <dd className="font-semibold text-slate-900 mt-0.5 leading-snug">{unitName}</dd>
              </div>

              <div className="min-w-0">
                <dt className="text-[11px] text-slate-500 flex items-center gap-1">
                  <UserCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span>Pembimbing Unit</span>
                </dt>
                <dd className="font-semibold text-slate-900 mt-0.5 leading-snug">{supervisorName}</dd>
              </div>

              <div className="min-w-0">
                <dt className="text-[11px] text-slate-500 flex items-center gap-1">
                  <CalendarDays className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span>Periode ({periodInfo.waveLabel})</span>
                </dt>
                <dd className="font-semibold text-slate-900 mt-0.5 tabular-nums leading-snug">
                  {periodInfo.periodLabel}
                </dd>
              </div>
            </dl>
          </div>

          {/* QR Code Box */}
          <div className="sm:col-span-4 flex flex-col items-center justify-center rounded-xl border border-slate-200/90 bg-slate-50/70 p-3 text-center">
            {qrDataUrl ? (
              <button
                type="button"
                onClick={() => setQrZoomOpen(true)}
                aria-label="Perbesar QR Code Kartu Peserta PKL"
                className="group relative bg-white p-2 rounded-xl border border-slate-200 shadow-2xs hover:border-emerald-400 transition-colors"
              >
                <img
                  src={qrDataUrl}
                  alt={`QR Kartu Peserta PKL ${student.name}`}
                  className="w-28 h-28 sm:w-24 sm:h-24 object-contain block"
                />
                <span className="qr-no-print absolute bottom-1 right-1 w-6 h-6 rounded-md bg-slate-900/75 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                  <Maximize2 className="w-3 h-3" />
                </span>
              </button>
            ) : (
              <div className="w-28 h-28 sm:w-24 sm:h-24 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-[11px] text-slate-400">
                Memuat QR…
              </div>
            )}

            <p className="mt-2 font-mono text-[11px] font-bold text-slate-900 tracking-tight tabular-nums">
              {cardNumber}
            </p>

            <button
              type="button"
              onClick={() => setQrZoomOpen(true)}
              disabled={!qrDataUrl}
              className="qr-no-print mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 disabled:opacity-50"
            >
              <Maximize2 className="w-3 h-3" />
              <span>Perbesar QR</span>
            </button>
          </div>
        </div>

        {/* Footer verification bar */}
        <div className="px-4 sm:px-5 py-2.5 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            <span>Wajib ditunjukkan saat kegiatan PKL di Kampus UMB</span>
          </span>
          <span className="font-mono text-[10px] font-semibold text-slate-500">
            ID: {student.id.toUpperCase()}
          </span>
        </div>
      </div>

      {/* Zoom QR Modal for easy mobile scanning */}
      {qrZoomOpen && qrDataUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="qr-zoom-title"
          className="qr-no-print fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setQrZoomOpen(false)}
        >
          <div
            className="w-full max-w-sm bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="absenku-gradient px-4 py-3 text-white flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h4 id="qr-zoom-title" className="text-sm font-bold truncate">
                  QR Identitas Peserta PKL
                </h4>
                <p className="text-[11px] text-emerald-100 truncate">{student.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setQrZoomOpen(false)}
                aria-label="Tutup tampilan QR"
                className="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 flex flex-col items-center text-center space-y-3">
              <div className="p-3 rounded-2xl bg-white border border-slate-200 shadow-xs">
                <img
                  src={qrDataUrl}
                  alt={`QR Besar Peserta PKL ${student.name}`}
                  className="w-60 h-60 object-contain"
                />
              </div>
              <div className="space-y-0.5">
                <p className="font-mono text-xs font-bold text-slate-900">{cardNumber}</p>
                <p className="text-xs text-slate-600">
                  {unitName} · {student.schoolOrigin ?? 'Sekolah Mitra'}
                </p>
                <p className="text-[11px] text-slate-500 tabular-nums">{periodInfo.periodLabel}</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
