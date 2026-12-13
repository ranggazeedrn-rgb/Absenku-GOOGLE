import React, { useMemo, useState } from 'react';
import {
  FileCheck2,
  FilePlus2,
  Loader2,
  Paperclip,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.js';
import { formatIndonesianDate } from '../../utils/attendanceLogic.js';
import { prepareAttachmentFile } from '../../utils/fileUpload.js';
import { TopHeader } from '../../components/layout/TopHeader.js';
import { StatusBadge } from '../../components/ui/StatusBadge.js';
import { Dialog } from '../../components/ui/Dialog.js';
import { EmptyState } from '../../components/ui/StateViews.js';
import { AuthenticatedMedia } from '../../components/ui/AuthenticatedMedia.js';

export function SiswaIzin({
  onOpenNotifications,
  onOpenProfile,
}: {
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
}) {
  const {
    currentUser,
    leaves,
    todayIso,
    submitLeave,
    cancelLeave,
    uploadAttachment,
  } = useApp();

  const [dateMode, setDateMode] = useState<'single' | 'range'>('single');
  const [type, setType] = useState<'izin' | 'sakit'>('izin');
  const [startDate, setStartDate] = useState(todayIso);
  const [endDate, setEndDate] = useState(todayIso);
  const [reason, setReason] = useState('');
  const [attachmentName, setAttachmentName] = useState<string | undefined>(undefined);
  const [attachmentSize, setAttachmentSize] = useState<number | undefined>(undefined);
  const [attachmentPreview, setAttachmentPreview] = useState<string | undefined>(undefined);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [cancelTargetId, setCancelTargetId] = useState<string | null>(null);

  const myLeaves = useMemo(
    () =>
      leaves
        .filter((l) => l.studentId === currentUser?.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [leaves, currentUser?.id]
  );

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingFile(true);
    setErrors((prev) => {
      const next = { ...prev };
      delete next.attachment;
      return next;
    });

    try {
      const prepared = await prepareAttachmentFile(file, { allowPdf: true, maxMb: 2 });
      const uploaded = await uploadAttachment({
        category: 'leave',
        fileName: prepared.fileName,
        mimeType: prepared.mimeType,
        dataUrl: prepared.dataUrl,
      });
      setAttachmentName(uploaded.fileName);
      setAttachmentSize(uploaded.sizeBytes);
      setAttachmentPreview(uploaded.url);
    } catch (err) {
      setErrors((prev) => ({
        ...prev,
        attachment: err instanceof Error ? err.message : 'Gagal mengunggah bukti pendukung.',
      }));
    } finally {
      setUploadingFile(false);
      e.target.value = '';
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (uploadingFile) return;
    const nextErr: Record<string, string> = {};
    const finalEnd = dateMode === 'single' ? startDate : endDate;

    if (!startDate) nextErr.startDate = 'Tanggal mulai wajib dipilih.';
    if (dateMode === 'range' && (!endDate || endDate < startDate)) {
      nextErr.endDate = 'Tanggal selesai tidak boleh lebih awal dari tanggal mulai.';
    }
    if (reason.trim().length < 10) {
      nextErr.reason = 'Alasan pengajuan minimal 10 karakter.';
    }
    if (errors.attachment) {
      nextErr.attachment = errors.attachment;
    }

    if (Object.keys(nextErr).length > 0) {
      setErrors(nextErr);
      return;
    }

    void submitLeave({
      type,
      startDate,
      endDate: finalEnd,
      reason,
      attachmentName,
      attachmentSizeBytes: attachmentSize,
      attachmentPreviewUrl: attachmentPreview,
    });

    setReason('');
    setAttachmentName(undefined);
    setAttachmentSize(undefined);
    setAttachmentPreview(undefined);
    setErrors({});
  };

  return (
    <div className="min-h-dvh pb-floating-nav">
      <TopHeader
        title="Pengajuan Izin & Sakit"
        subtitle="Ajukan ketidakhadiran beserta bukti fisik surat dokter atau keterangan"
        onOpenNotifications={onOpenNotifications}
        onOpenProfile={onOpenProfile}
      />

      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-5 space-y-6">
        {/* Form Card */}
        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-2xl shadow-xs border border-slate-200/70 p-5 space-y-4"
          noValidate
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">Buat Pengajuan Baru</h2>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100">
              {(
                [
                  { id: 'single', label: '1 Hari' },
                  { id: 'range', label: 'Rentang' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setDateMode(m.id)}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                    dateMode === m.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: 'izin', label: 'Izin' },
                { id: 'sakit', label: 'Sakit' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setType(opt.id)}
                className={`min-h-[48px] rounded-xl border text-sm font-semibold transition-colors ${
                  type === opt.id
                    ? 'bg-brand-50 border-brand-400 text-brand-800'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className={`grid gap-3 ${dateMode === 'range' ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
            <div>
              <label htmlFor="izin-start" className="block text-xs font-semibold text-slate-700 mb-1">
                {dateMode === 'range' ? 'Tanggal Mulai' : 'Tanggal'}
              </label>
              <input
                id="izin-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
              {errors.startDate && <p className="text-xs text-rose-600 mt-1">{errors.startDate}</p>}
            </div>

            {dateMode === 'range' && (
              <div>
                <label htmlFor="izin-end" className="block text-xs font-semibold text-slate-700 mb-1">
                  Tanggal Selesai
                </label>
                <input
                  id="izin-end"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
                {errors.endDate && <p className="text-xs text-rose-600 mt-1">{errors.endDate}</p>}
              </div>
            )}
          </div>

          <div>
            <label htmlFor="izin-reason" className="block text-xs font-semibold text-slate-700 mb-1">
              Alasan Pengajuan
            </label>
            <textarea
              id="izin-reason"
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Tuliskan alasan izin atau keterangan sakit secara jelas..."
              className="w-full p-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
            />
            {errors.reason && <p className="text-xs text-rose-600 mt-1">{errors.reason}</p>}
          </div>

          <div className="space-y-2">
            <label htmlFor="izin-file" className="block text-xs font-semibold text-slate-700">
              Bukti Pendukung (Surat Dokter / Keterangan Kampus, JPG/PNG/PDF maks. 2 MB)
            </label>
            <label
              htmlFor="izin-file"
              className="min-h-[48px] px-4 rounded-xl border border-dashed border-slate-300 hover:border-brand-400 bg-slate-50 flex items-center justify-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer transition-colors"
            >
              {uploadingFile ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-brand-600" />
                  <span>Mengunggah berkas lampiran...</span>
                </>
              ) : (
                <>
                  <Paperclip className="w-4 h-4 text-brand-600" />
                  <span>{attachmentName ?? 'Pilih file gambar atau PDF (maks. 2 MB)'}</span>
                </>
              )}
              <input
                id="izin-file"
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                disabled={uploadingFile}
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
            {errors.attachment && <p className="text-xs text-rose-600">{errors.attachment}</p>}
            {attachmentPreview && (
              <AuthenticatedMedia
                url={attachmentPreview}
                fileName={attachmentName}
                alt="Pratinjau bukti izin"
                className="w-full max-h-44 object-cover rounded-xl border border-slate-200"
              />
            )}
          </div>

          <button
            type="submit"
            disabled={uploadingFile}
            className="w-full min-h-[48px] rounded-xl bg-brand-600 hover:bg-brand-700 disabled:bg-brand-400 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
          >
            <FilePlus2 className="w-4 h-4" />
            <span>Kirim Pengajuan</span>
          </button>
        </form>

        {/* List of Submissions */}
        <section className="space-y-3">
          <h2 className="text-base font-bold text-slate-900">Daftar Pengajuan Anda</h2>
          {myLeaves.length === 0 ? (
            <EmptyState
              icon={FileCheck2}
              title="Belum Ada Pengajuan Izin"
              description="Riwayat permohonan izin atau sakit Anda akan tampil di sini."
            />
          ) : (
            <div className="space-y-3">
              {myLeaves.map((l) => (
                <div
                  key={l.id}
                  className="bg-white rounded-2xl shadow-xs border border-slate-200/70 p-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <StatusBadge status={l.type} size="xs" />
                        <span className="text-xs font-semibold text-slate-600 tabular-nums">
                          {l.startDate === l.endDate
                            ? formatIndonesianDate(l.startDate)
                            : `${formatIndonesianDate(l.startDate)} – ${formatIndonesianDate(l.endDate)}`}
                        </span>
                      </div>
                      <p className="text-sm text-slate-800 mt-1.5 leading-relaxed">{l.reason}</p>
                    </div>
                    <StatusBadge status={l.status} size="xs" />
                  </div>

                  {l.attachmentPreviewUrl ? (
                    <AuthenticatedMedia
                      url={l.attachmentPreviewUrl}
                      fileName={l.attachmentName}
                      alt={`Lampiran ${l.type}`}
                      className="w-full max-h-40 object-cover rounded-xl border border-slate-200"
                    />
                  ) : l.attachmentName ? (
                    <p className="text-xs text-slate-500 flex items-center gap-1.5">
                      <Paperclip className="w-3.5 h-3.5" />
                      <span className="truncate">{l.attachmentName}</span>
                    </p>
                  ) : null}

                  {l.supervisorNote && (
                    <p className="text-xs text-brand-700 font-medium">
                      Catatan pembimbing: {l.supervisorNote}
                    </p>
                  )}

                  {l.status === 'menunggu' && (
                    <div className="pt-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() => setCancelTargetId(l.id)}
                        className="min-h-[44px] px-3.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Batalkan Pengajuan</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      <Dialog
        open={Boolean(cancelTargetId)}
        onClose={() => setCancelTargetId(null)}
        onConfirm={() => {
          if (cancelTargetId) cancelLeave(cancelTargetId);
        }}
        title="Batalkan Pengajuan Izin?"
        description="Pengajuan yang dibatalkan tidak akan diproses oleh pembimbing."
        confirmLabel="Ya, Batalkan"
        cancelLabel="Kembali"
        tone="danger"
      />
    </div>
  );
}
