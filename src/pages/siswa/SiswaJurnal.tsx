import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Calendar,
  Clock,
  ImagePlus,
  Loader2,
  Pencil,
  Plus,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.js';
import type { JournalEntry } from '../../types/absenku.js';
import {
  formatIndonesianDateWithDay,
  formatMonthYearIndonesian,
  getDistinctMonthsFromRecords,
} from '../../utils/attendanceLogic.js';
import { prepareAttachmentFile } from '../../utils/fileUpload.js';
import { TopHeader } from '../../components/layout/TopHeader.js';
import { StatusBadge } from '../../components/ui/StatusBadge.js';
import { BottomSheet } from '../../components/ui/BottomSheet.js';
import { EmptyState } from '../../components/ui/StateViews.js';
import { AuthenticatedMedia } from '../../components/ui/AuthenticatedMedia.js';

export function SiswaJurnal({
  onOpenNotifications,
  onOpenProfile,
}: {
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
}) {
  const {
    currentUser,
    journals,
    attendance,
    todayIso,
    submitJournal,
    uploadAttachment,
  } = useApp();

  const myJournals = useMemo(
    () =>
      journals
        .filter((j) => j.studentId === currentUser?.id)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [journals, currentUser?.id]
  );

  const monthOptions = useMemo(
    () => getDistinctMonthsFromRecords(attendance, myJournals, todayIso),
    [attendance, myJournals, todayIso]
  );

  const [selectedMonth, setSelectedMonth] = useState(monthOptions[0] ?? todayIso.slice(0, 7));
  const [formOpen, setFormOpen] = useState(false);
  const [detailJournal, setDetailJournal] = useState<JournalEntry | null>(null);

  // Form state
  const [editId, setEditId] = useState<string | undefined>(undefined);
  const [date, setDate] = useState(todayIso);
  const [activity, setActivity] = useState('');
  const [description, setDescription] = useState('');
  const [duration, setDuration] = useState('360');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | undefined>(undefined);
  const [photoName, setPhotoName] = useState<string | undefined>(undefined);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const filteredJournals = useMemo(
    () => myJournals.filter((j) => j.date.startsWith(selectedMonth)),
    [myJournals, selectedMonth]
  );

  const openCreateForm = () => {
    setEditId(undefined);
    setDate(todayIso);
    setActivity('');
    setDescription('');
    setDuration('360');
    setPhotoDataUrl(undefined);
    setPhotoName(undefined);
    setErrors({});
    setFormOpen(true);
  };

  const openEditForm = (j: JournalEntry) => {
    setEditId(j.id);
    setDate(j.date);
    setActivity(j.activity);
    setDescription(j.description);
    setDuration(String(j.durationMinutes));
    setPhotoDataUrl(j.photoDataUrl);
    setPhotoName(j.photoName);
    setErrors({});
    setDetailJournal(null);
    setFormOpen(true);
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    setErrors((prev) => {
      const next = { ...prev };
      delete next.photo;
      return next;
    });
    try {
      const prepared = await prepareAttachmentFile(file, { allowPdf: false, maxMb: 2 });
      const uploaded = await uploadAttachment({
        category: 'journal',
        fileName: prepared.fileName,
        mimeType: prepared.mimeType,
        dataUrl: prepared.dataUrl,
      });
      setPhotoDataUrl(uploaded.url);
      setPhotoName(uploaded.fileName);
    } catch (err) {
      setErrors((prev) => ({
        ...prev,
        photo: err instanceof Error ? err.message : 'Gagal mengunggah foto dokumentasi.',
      }));
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (uploadingPhoto) return;
    const nextErr: Record<string, string> = {};
    if (!date) nextErr.date = 'Tanggal wajib diisi.';
    if (activity.trim().length < 5) nextErr.activity = 'Judul kegiatan minimal 5 karakter.';
    if (description.trim().length < 15) nextErr.description = 'Uraian kegiatan minimal 15 karakter.';
    const durNum = Number(duration);
    if (!durNum || durNum < 15 || durNum > 720) {
      nextErr.duration = 'Durasi harus antara 15 hingga 720 menit.';
    }

    if (Object.keys(nextErr).length > 0) {
      setErrors(nextErr);
      return;
    }

    void submitJournal({
      id: editId,
      date,
      activity,
      description,
      durationMinutes: durNum,
      photoDataUrl,
      photoName,
    });
    setFormOpen(false);
  };

  return (
    <div className="min-h-dvh pb-floating-nav">
      <TopHeader
        title="Jurnal PKL"
        subtitle="Catatan kegiatan harian praktik kerja"
        onOpenNotifications={onOpenNotifications}
        onOpenProfile={onOpenProfile}
      />

      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-5 space-y-4">
        {/* Toolbar: Month filter + Add button */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <label htmlFor="jurnal-month-filter" className="sr-only">
              Filter bulan jurnal
            </label>
            <select
              id="jurnal-month-filter"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="min-h-[48px] px-3.5 rounded-xl bg-white border border-slate-200 text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-600"
            >
              {monthOptions.map((m) => (
                <option key={m} value={m}>
                  {formatMonthYearIndonesian(m)}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={openCreateForm}
            className="min-h-[48px] px-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold inline-flex items-center gap-2 shadow-xs transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Jurnal</span>
          </button>
        </div>

        {/* List */}
        {filteredJournals.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="Belum Ada Jurnal di Bulan Ini"
            description="Catat aktivitas PKL harian Anda agar pembimbing dapat memantau progres dan memberikan umpan balik."
            actionLabel="Tulis Jurnal Pertama"
            onAction={openCreateForm}
          />
        ) : (
          <div className="space-y-3">
            {filteredJournals.map((j) => (
              <button
                key={j.id}
                type="button"
                onClick={() => setDetailJournal(j)}
                className="w-full text-left bg-white rounded-2xl p-4 shadow-xs border border-slate-200/70 hover:border-brand-200 transition-colors space-y-2"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5" />
                      <span>{formatIndonesianDateWithDay(j.date)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{j.durationMinutes} mnt</span>
                    </p>
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 mt-1">
                      {j.activity}
                    </h3>
                  </div>
                  <StatusBadge status={j.status} size="xs" />
                </div>
                <p className="text-xs sm:text-sm text-slate-600 line-clamp-2 leading-relaxed">
                  {j.description}
                </p>
                {j.supervisorNote && (
                  <p className="text-xs text-brand-700 font-medium pt-1">
                    Catatan pembimbing: {j.supervisorNote}
                  </p>
                )}
              </button>
            ))}
          </div>
        )}
      </main>

      {/* Detail Sheet */}
      <BottomSheet
        open={Boolean(detailJournal)}
        onClose={() => setDetailJournal(null)}
        title="Detail Jurnal Kegiatan"
        subtitle={detailJournal ? formatIndonesianDateWithDay(detailJournal.date) : undefined}
        footer={
          detailJournal && detailJournal.status !== 'disetujui' ? (
            <button
              type="button"
              onClick={() => openEditForm(detailJournal)}
              className="w-full min-h-[48px] rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <Pencil className="w-4 h-4" />
              <span>Edit Jurnal</span>
            </button>
          ) : undefined
        }
      >
        {detailJournal && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <StatusBadge status={detailJournal.status} />
              <span className="text-xs font-semibold text-slate-600 flex items-center gap-1 tabular-nums">
                <Clock className="w-3.5 h-3.5" /> {detailJournal.durationMinutes} menit
              </span>
            </div>

            <div>
              <h4 className="text-base font-bold text-slate-900">{detailJournal.activity}</h4>
              <p className="text-sm text-slate-700 mt-2 leading-relaxed whitespace-pre-line">
                {detailJournal.description}
              </p>
            </div>

            {detailJournal.photoDataUrl && (
              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-slate-500 block">
                  Dokumentasi Kegiatan
                </span>
                <AuthenticatedMedia
                  url={detailJournal.photoDataUrl}
                  fileName={detailJournal.photoName}
                  alt={detailJournal.activity}
                  className="w-full max-h-56 object-cover rounded-2xl border border-slate-200"
                />
              </div>
            )}

            {detailJournal.supervisorNote && (
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 space-y-1">
                <span className="text-xs font-bold text-slate-800 block">
                  Catatan Pembimbing
                </span>
                <p className="text-sm text-slate-700">{detailJournal.supervisorNote}</p>
              </div>
            )}
          </div>
        )}
      </BottomSheet>

      {/* Add / Edit Form Sheet */}
      <BottomSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editId ? 'Edit Jurnal Kegiatan' : 'Tambah Jurnal Kegiatan'}
        subtitle="Isi uraian aktivitas PKL dan unggah bukti foto kegiatan"
      >
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="jrn-date" className="block text-xs font-semibold text-slate-700 mb-1">
                Tanggal
              </label>
              <input
                id="jrn-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
              {errors.date && <p className="text-xs text-rose-600 mt-1">{errors.date}</p>}
            </div>
            <div>
              <label htmlFor="jrn-duration" className="block text-xs font-semibold text-slate-700 mb-1">
                Durasi (menit)
              </label>
              <input
                id="jrn-duration"
                type="number"
                min={15}
                max={720}
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
              {errors.duration && <p className="text-xs text-rose-600 mt-1">{errors.duration}</p>}
            </div>
          </div>

          <div>
            <label htmlFor="jrn-activity" className="block text-xs font-semibold text-slate-700 mb-1">
              Judul Kegiatan
            </label>
            <input
              id="jrn-activity"
              type="text"
              value={activity}
              onChange={(e) => setActivity(e.target.value)}
              placeholder="Contoh: Implementasi halaman dashboard laporan"
              className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
            />
            {errors.activity && <p className="text-xs text-rose-600 mt-1">{errors.activity}</p>}
          </div>

          <div>
            <label htmlFor="jrn-desc" className="block text-xs font-semibold text-slate-700 mb-1">
              Uraian Kegiatan
            </label>
            <textarea
              id="jrn-desc"
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Jelaskan langkah kerja, hasil yang dicapai, atau kendala..."
              className="w-full p-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
            />
            {errors.description && (
              <p className="text-xs text-rose-600 mt-1">{errors.description}</p>
            )}
          </div>

          <div className="space-y-2">
            <label htmlFor="jrn-photo" className="block text-xs font-semibold text-slate-700">
              Foto Dokumentasi (opsional, dikompres otomatis maks. 2 MB)
            </label>
            <label
              htmlFor="jrn-photo"
              className="min-h-[48px] px-4 rounded-xl border border-dashed border-slate-300 hover:border-brand-400 bg-slate-50 flex items-center justify-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer transition-colors"
            >
              {uploadingPhoto ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-brand-600" />
                  <span>Mengompres & mengunggah foto...</span>
                </>
              ) : (
                <>
                  <ImagePlus className="w-4 h-4 text-brand-600" />
                  <span>{photoName ? `Ganti foto (${photoName})` : 'Pilih foto kegiatan (JPG/PNG)'}</span>
                </>
              )}
              <input
                id="jrn-photo"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={uploadingPhoto}
                onChange={handlePhotoChange}
                className="sr-only"
              />
            </label>
            {errors.photo && <p className="text-xs text-rose-600">{errors.photo}</p>}
            {photoDataUrl && (
              <AuthenticatedMedia
                url={photoDataUrl}
                fileName={photoName}
                alt="Pratinjau dokumentasi"
                className="w-full max-h-44 object-cover rounded-xl border border-slate-200"
              />
            )}
          </div>

          <button
            type="submit"
            disabled={uploadingPhoto}
            className="w-full min-h-[48px] rounded-xl bg-brand-600 hover:bg-brand-700 disabled:bg-brand-400 text-white text-sm font-bold transition-colors"
          >
            {editId ? 'Simpan Perubahan' : 'Kirim Jurnal'}
          </button>
        </form>
      </BottomSheet>
    </div>
  );
}
