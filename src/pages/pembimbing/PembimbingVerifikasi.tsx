import { useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  CheckSquare,
  Clock,
  FileCheck,
  RotateCcw,
  Square,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.js';
import type { JournalEntry, LeaveRequest } from '../../types/absenku.js';
import { formatIndonesianDate } from '../../utils/attendanceLogic.js';
import { TopHeader } from '../../components/layout/TopHeader.js';
import { StatusBadge } from '../../components/ui/StatusBadge.js';
import { BottomSheet } from '../../components/ui/BottomSheet.js';
import { Dialog } from '../../components/ui/Dialog.js';
import { EmptyState } from '../../components/ui/StateViews.js';
import { AuthenticatedMedia } from '../../components/ui/AuthenticatedMedia.js';

export function PembimbingVerifikasi({
  onOpenNotifications,
  onOpenProfile,
}: {
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
}) {
  const {
    currentUser,
    users,
    journals,
    leaves,
    reviewJournal,
    bulkReviewJournals,
    reviewLeave,
  } = useApp();

  const [activeTab, setActiveTab] = useState<'jurnal' | 'izin'>('jurnal');
  const [selectedJournal, setSelectedJournal] = useState<JournalEntry | null>(null);
  const [selectedLeave, setSelectedLeave] = useState<LeaveRequest | null>(null);
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState('');

  // Bulk selection state for pending journals
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkReviseOpen, setBulkReviseOpen] = useState(false);
  const [bulkNote, setBulkNote] = useState('');
  const [bulkNoteError, setBulkNoteError] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);

  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    description: string;
    tone: 'primary' | 'danger';
    action: () => void;
  } | null>(null);

  const myJournals = useMemo(
    () =>
      journals
        .filter((j) => j.pembimbingId === currentUser?.id)
        .sort((a, b) => {
          if (a.status === 'menunggu' && b.status !== 'menunggu') return -1;
          if (a.status !== 'menunggu' && b.status === 'menunggu') return 1;
          return b.date.localeCompare(a.date);
        }),
    [journals, currentUser?.id]
  );

  const pendingJournals = useMemo(
    () => myJournals.filter((j) => j.status === 'menunggu'),
    [myJournals]
  );

  const validSelectedIds = useMemo(() => {
    const pendingSet = new Set(pendingJournals.map((j) => j.id));
    return selectedIds.filter((id) => pendingSet.has(id));
  }, [selectedIds, pendingJournals]);

  const allPendingSelected =
    pendingJournals.length > 0 && validSelectedIds.length === pendingJournals.length;

  const myLeaves = useMemo(
    () =>
      leaves
        .filter((l) => l.pembimbingId === currentUser?.id && l.status !== 'dibatalkan')
        .sort((a, b) => {
          if (a.status === 'menunggu' && b.status !== 'menunggu') return -1;
          if (a.status !== 'menunggu' && b.status === 'menunggu') return 1;
          return b.createdAt.localeCompare(a.createdAt);
        }),
    [leaves, currentUser?.id]
  );

  const pendingJurnalCount = pendingJournals.length;
  const pendingIzinCount = myLeaves.filter((l) => l.status === 'menunggu').length;

  const getStudent = (id: string) => users.find((u) => u.id === id);

  const toggleSelectJournal = (journalId: string) => {
    setSelectedIds((prev) =>
      prev.includes(journalId) ? prev.filter((id) => id !== journalId) : [...prev, journalId]
    );
  };

  const toggleSelectAllPending = () => {
    if (allPendingSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(pendingJournals.map((j) => j.id));
    }
  };

  const handleBulkApprove = () => {
    if (validSelectedIds.length === 0) return;
    setConfirmState({
      open: true,
      title: `Setujui ${validSelectedIds.length} Jurnal Sekaligus?`,
      description:
        'Semua jurnal menunggu yang Anda pilih akan diubah menjadi Disetujui dan mahasiswa terkait akan menerima notifikasi.',
      tone: 'primary',
      action: async () => {
        setBulkBusy(true);
        try {
          const ok = await bulkReviewJournals(validSelectedIds, 'disetujui');
          if (ok) setSelectedIds([]);
        } finally {
          setBulkBusy(false);
        }
      },
    });
  };

  const handleBulkReviseSubmit = async () => {
    if (validSelectedIds.length === 0) return;
    if (bulkNote.trim().length < 5) {
      setBulkNoteError('Catatan revisi wajib diisi minimal 5 karakter.');
      return;
    }
    setBulkNoteError('');
    setBulkBusy(true);
    try {
      const ok = await bulkReviewJournals(validSelectedIds, 'revisi', bulkNote.trim());
      if (ok) {
        setSelectedIds([]);
        setBulkNote('');
        setBulkReviseOpen(false);
      }
    } finally {
      setBulkBusy(false);
    }
  };

  const handleOpenJournal = (j: JournalEntry) => {
    setSelectedJournal(j);
    setNote(j.supervisorNote ?? '');
    setNoteError('');
  };

  const handleOpenLeave = (l: LeaveRequest) => {
    setSelectedLeave(l);
    setNote(l.supervisorNote ?? '');
    setNoteError('');
  };

  const triggerJournalDecision = (decision: 'disetujui' | 'revisi') => {
    if (!selectedJournal) return;
    if (decision === 'revisi' && note.trim().length < 5) {
      setNoteError('Catatan wajib diisi (minimal 5 karakter) saat meminta revisi.');
      return;
    }
    setNoteError('');
    setConfirmState({
      open: true,
      title: decision === 'disetujui' ? 'Setujui Jurnal Ini?' : 'Minta Revisi Jurnal?',
      description:
        decision === 'disetujui'
          ? 'Status jurnal akan berubah menjadi Disetujui dan siswa akan menerima notifikasi.'
          : 'Siswa akan diminta memperbaiki jurnal sesuai catatan yang Anda tulis.',
      tone: decision === 'disetujui' ? 'primary' : 'danger',
      action: () => {
        void reviewJournal(selectedJournal.id, decision, note);
        setSelectedJournal(null);
      },
    });
  };

  const triggerLeaveDecision = (decision: 'disetujui' | 'ditolak') => {
    if (!selectedLeave) return;
    if (decision === 'ditolak' && note.trim().length < 5) {
      setNoteError('Catatan wajib diisi (minimal 5 karakter) saat menolak pengajuan.');
      return;
    }
    setNoteError('');
    setConfirmState({
      open: true,
      title: decision === 'disetujui' ? 'Setujui Pengajuan Izin?' : 'Tolak Pengajuan Izin?',
      description:
        decision === 'disetujui'
          ? 'Siswa akan tercatat Izin/Sakit pada tanggal pengajuan secara otomatis.'
          : 'Pengajuan akan ditolak beserta alasan penolakan Anda.',
      tone: decision === 'disetujui' ? 'primary' : 'danger',
      action: () => {
        void reviewLeave(selectedLeave.id, decision, note);
        setSelectedLeave(null);
      },
    });
  };

  return (
    <div className="min-h-dvh pb-floating-nav">
      <TopHeader
        title="Verifikasi Pembimbing"
        subtitle="Tinjau jurnal kegiatan dan pengajuan izin mahasiswa PKL"
        onOpenNotifications={onOpenNotifications}
        onOpenProfile={onOpenProfile}
      />

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-5 space-y-4">
        {/* Segmented Tabs */}
        <div className="grid grid-cols-2 gap-1 p-1.5 rounded-2xl bg-slate-200/70">
          <button
            type="button"
            onClick={() => setActiveTab('jurnal')}
            className={`min-h-[44px] rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition-colors ${
              activeTab === 'jurnal'
                ? 'bg-white text-brand-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>Jurnal</span>
            {pendingJurnalCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-brand-100 text-brand-700 text-xs tabular-nums">
                {pendingJurnalCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('izin')}
            className={`min-h-[44px] rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition-colors ${
              activeTab === 'izin'
                ? 'bg-white text-brand-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>Izin</span>
            {pendingIzinCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-brand-100 text-brand-700 text-xs tabular-nums">
                {pendingIzinCount}
              </span>
            )}
          </button>
        </div>

        {/* Bulk Action Toolbar for Pending Journals */}
        {activeTab === 'jurnal' && pendingJournals.length > 0 && (
          <div className="bg-white rounded-2xl p-3 sm:p-3.5 shadow-xs border border-slate-200/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <button
              type="button"
              onClick={toggleSelectAllPending}
              className="min-h-[40px] px-2.5 rounded-xl hover:bg-slate-50 inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-700 self-start sm:self-auto"
            >
              {allPendingSelected ? (
                <CheckSquare className="w-4 h-4 text-brand-600 shrink-0" />
              ) : (
                <Square className="w-4 h-4 text-slate-400 shrink-0" />
              )}
              <span>
                Pilih Semua Menunggu ({pendingJournals.length})
              </span>
            </button>

            {validSelectedIds.length > 0 ? (
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-semibold text-brand-700 bg-brand-50 px-2.5 py-1 rounded-lg tabular-nums">
                  {validSelectedIds.length} dipilih
                </span>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => {
                    setBulkNote('');
                    setBulkNoteError('');
                    setBulkReviseOpen(true);
                  }}
                  className="min-h-[40px] px-3.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Minta Revisi ({validSelectedIds.length})</span>
                </button>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={handleBulkApprove}
                  className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Setujui Terpilih ({validSelectedIds.length})</span>
                </button>
              </div>
            ) : (
              <span className="text-xs text-slate-500 px-1">
                Centang jurnal berstatus menunggu untuk verifikasi massal
              </span>
            )}
          </div>
        )}

        {/* List */}
        {activeTab === 'jurnal' ? (
          myJournals.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title="Belum Ada Jurnal Masuk"
              description="Jurnal kegiatan mahasiswa bimbingan Anda akan muncul di sini untuk diverifikasi."
            />
          ) : (
            <div className="space-y-3">
              {myJournals.map((j) => {
                const stu = getStudent(j.studentId);
                const isPending = j.status === 'menunggu';
                const isChecked = validSelectedIds.includes(j.id);
                return (
                  <div
                    key={j.id}
                    className={`bg-white rounded-2xl shadow-xs border transition-colors flex items-stretch overflow-hidden ${
                      isChecked
                        ? 'border-brand-400 bg-brand-50/20'
                        : 'border-slate-200/70 hover:border-brand-300'
                    }`}
                  >
                    {isPending && (
                      <button
                        type="button"
                        onClick={() => toggleSelectJournal(j.id)}
                        aria-label={`Pilih jurnal ${j.activity} milik ${stu?.name ?? 'Mahasiswa'}`}
                        aria-pressed={isChecked}
                        className="w-12 shrink-0 flex items-center justify-center border-r border-slate-100 hover:bg-slate-50 transition-colors"
                      >
                        {isChecked ? (
                          <CheckSquare className="w-5 h-5 text-brand-600" />
                        ) : (
                          <Square className="w-5 h-5 text-slate-400" />
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleOpenJournal(j)}
                      className="flex-1 min-w-0 text-left p-4 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-brand-700 truncate">
                            {stu?.name ?? 'Mahasiswa'} · {stu?.kelas ?? ''}
                          </p>
                          <h3 className="text-sm sm:text-base font-bold text-slate-900 mt-0.5">
                            {j.activity}
                          </h3>
                        </div>
                        <StatusBadge status={j.status} size="xs" />
                      </div>
                      <p className="text-xs text-slate-600 line-clamp-2">{j.description}</p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {formatIndonesianDate(j.date)} · {j.durationMinutes} menit
                        {j.photoName ? ` · Lampiran: ${j.photoName}` : ''}
                      </p>
                    </button>
                  </div>
                );
              })}
            </div>
          )
        ) : myLeaves.length === 0 ? (
          <EmptyState
            icon={FileCheck}
            title="Belum Ada Pengajuan Izin"
            description="Permohonan izin atau sakit dari mahasiswa bimbingan Anda akan muncul di sini."
          />
        ) : (
          <div className="space-y-3">
            {myLeaves.map((l) => {
              const stu = getStudent(l.studentId);
              return (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => handleOpenLeave(l)}
                  className="w-full text-left bg-white rounded-2xl p-4 shadow-xs border border-slate-200/70 hover:border-brand-300 transition-colors space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-brand-700 truncate">
                        {stu?.name ?? 'Mahasiswa'} · {stu?.kelas ?? ''}
                      </p>
                      <div className="flex items-center gap-2 mt-1">
                        <StatusBadge status={l.type} size="xs" />
                        <span className="text-xs font-semibold text-slate-600 tabular-nums">
                          {formatIndonesianDate(l.startDate)}
                          {l.endDate !== l.startDate ? ` – ${formatIndonesianDate(l.endDate)}` : ''}
                        </span>
                      </div>
                    </div>
                    <StatusBadge status={l.status} size="xs" />
                  </div>
                  <p className="text-xs sm:text-sm text-slate-700 line-clamp-2">{l.reason}</p>
                </button>
              );
            })}
          </div>
        )}
      </main>

      {/* Bulk Revision Note Sheet */}
      <BottomSheet
        open={bulkReviseOpen}
        onClose={() => {
          if (!bulkBusy) setBulkReviseOpen(false);
        }}
        title={`Minta Revisi (${validSelectedIds.length} Jurnal)`}
        subtitle="Catatan ini akan dikirim ke seluruh mahasiswa pada jurnal terpilih"
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="bulk-revise-note" className="block text-xs font-bold text-slate-700">
              Catatan Revisi Bersama (minimal 5 karakter)
            </label>
            <textarea
              id="bulk-revise-note"
              rows={3}
              value={bulkNote}
              onChange={(e) => {
                setBulkNote(e.target.value);
                if (bulkNoteError) setBulkNoteError('');
              }}
              placeholder="Contoh: Mohon lengkapi rincian langkah kerja dan lampirkan dokumentasi kegiatan."
              className="w-full p-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
            />
            {bulkNoteError && <p className="text-xs font-medium text-rose-600">{bulkNoteError}</p>}
          </div>

          <button
            type="button"
            disabled={bulkBusy}
            onClick={() => void handleBulkReviseSubmit()}
            className="w-full min-h-[48px] rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-sm font-bold transition-colors"
          >
            {bulkBusy ? 'Memproses...' : `Kirim Permintaan Revisi (${validSelectedIds.length})`}
          </button>
        </div>
      </BottomSheet>

      {/* Journal Detail Sheet */}
      <BottomSheet
        open={Boolean(selectedJournal)}
        onClose={() => setSelectedJournal(null)}
        title="Verifikasi Jurnal Mahasiswa"
        subtitle={
          selectedJournal
            ? `${getStudent(selectedJournal.studentId)?.name ?? ''} · ${formatIndonesianDate(
                selectedJournal.date
              )}`
            : undefined
        }
      >
        {selectedJournal && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <StatusBadge status={selectedJournal.status} />
              <span className="text-xs font-semibold text-slate-500 flex items-center gap-1 tabular-nums">
                <Clock className="w-3.5 h-3.5" /> {selectedJournal.durationMinutes} menit
              </span>
            </div>

            <div>
              <h4 className="text-base font-bold text-slate-900">{selectedJournal.activity}</h4>
              <p className="text-sm text-slate-700 mt-1.5 leading-relaxed whitespace-pre-line">
                {selectedJournal.description}
              </p>
            </div>

            {selectedJournal.photoDataUrl && (
              <AuthenticatedMedia
                url={selectedJournal.photoDataUrl}
                fileName={selectedJournal.photoName}
                alt={selectedJournal.activity}
              />
            )}

            <div className="space-y-1.5">
              <label htmlFor="verif-jurnal-note" className="block text-xs font-bold text-slate-700">
                Catatan Pembimbing (wajib jika meminta revisi)
              </label>
              <textarea
                id="verif-jurnal-note"
                rows={3}
                value={note}
                onChange={(e) => {
                  setNote(e.target.value);
                  if (noteError) setNoteError('');
                }}
                placeholder="Tulis apresiasi atau arahan revisi untuk siswa..."
                className="w-full p-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
              {noteError && <p className="text-xs font-medium text-rose-600">{noteError}</p>}
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => triggerJournalDecision('revisi')}
                className="min-h-[48px] px-4 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-sm font-bold transition-colors"
              >
                Minta Revisi
              </button>
              <button
                type="button"
                onClick={() => triggerJournalDecision('disetujui')}
                className="min-h-[48px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Setujui</span>
              </button>
            </div>
          </div>
        )}
      </BottomSheet>

      {/* Leave Detail Sheet */}
      <BottomSheet
        open={Boolean(selectedLeave)}
        onClose={() => setSelectedLeave(null)}
        title="Verifikasi Pengajuan Izin"
        subtitle={
          selectedLeave ? getStudent(selectedLeave.studentId)?.name ?? '' : undefined
        }
      >
        {selectedLeave && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <StatusBadge status={selectedLeave.type} />
              <StatusBadge status={selectedLeave.status} />
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-1.5">
              <p className="text-xs font-semibold text-slate-500">
                Tanggal:{' '}
                <span className="text-slate-900">
                  {formatIndonesianDate(selectedLeave.startDate)}
                  {selectedLeave.endDate !== selectedLeave.startDate
                    ? ` – ${formatIndonesianDate(selectedLeave.endDate)}`
                    : ''}
                </span>
              </p>
              <p className="text-sm text-slate-800 leading-relaxed">{selectedLeave.reason}</p>
              {selectedLeave.attachmentName && (
                <p className="text-xs text-brand-700 font-medium pt-1">
                  Lampiran: {selectedLeave.attachmentName}
                </p>
              )}
            </div>

            {selectedLeave.attachmentPreviewUrl && (
              <AuthenticatedMedia
                url={selectedLeave.attachmentPreviewUrl}
                fileName={selectedLeave.attachmentName}
                alt="Bukti pengajuan izin"
              />
            )}

            <div className="space-y-1.5">
              <label htmlFor="verif-izin-note" className="block text-xs font-bold text-slate-700">
                Catatan Pembimbing (wajib jika menolak)
              </label>
              <textarea
                id="verif-izin-note"
                rows={3}
                value={note}
                onChange={(e) => {
                  setNote(e.target.value);
                  if (noteError) setNoteError('');
                }}
                placeholder="Tulis catatan persetujuan atau alasan penolakan..."
                className="w-full p-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
              {noteError && <p className="text-xs font-medium text-rose-600">{noteError}</p>}
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => triggerLeaveDecision('ditolak')}
                className="min-h-[48px] px-4 rounded-xl border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-800 text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <XCircle className="w-4 h-4" />
                <span>Tolak</span>
              </button>
              <button
                type="button"
                onClick={() => triggerLeaveDecision('disetujui')}
                className="min-h-[48px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Setujui</span>
              </button>
            </div>
          </div>
        )}
      </BottomSheet>

      {confirmState && (
        <Dialog
          open={confirmState.open}
          onClose={() => setConfirmState(null)}
          onConfirm={confirmState.action}
          title={confirmState.title}
          description={confirmState.description}
          tone={confirmState.tone}
          confirmLabel="Ya, Konfirmasi"
        />
      )}
    </div>
  );
}
