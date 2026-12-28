import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CalendarClock,
  CalendarDays,
  DatabaseBackup,
  Download,
  GraduationCap,
  History,
  Loader2,
  Search,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.js';
import { TopHeader } from '../../components/layout/TopHeader.js';
import { BottomSheet } from '../../components/ui/BottomSheet.js';
import { EmptyState } from '../../components/ui/StateViews.js';
import type { GeofenceRadiusMapProps } from '../../components/map/GeofenceRadiusMap.js';
import {
  DEFAULT_GEOFENCE_CENTER_LAT,
  DEFAULT_GEOFENCE_CENTER_LNG,
  GEOFENCE_RADIUS_MAX_METERS,
  GEOFENCE_RADIUS_MIN_METERS,
  clampGeofenceRadius,
} from '../../utils/geofence.js';

const GeofenceRadiusMap = lazy(() =>
  import('../../components/map/GeofenceRadiusMap.js').then((m) => ({
    default: m.GeofenceRadiusMap,
  }))
);

function GeofenceMapFallback() {
  return (
    <div className="h-[340px] sm:h-[420px] rounded-2xl border border-brand-100 bg-gradient-to-br from-brand-50 via-slate-50 to-emerald-100/70 flex flex-col items-center justify-center gap-2 text-center px-5">
      <Loader2 className="w-5 h-5 animate-spin text-[#047857]" aria-hidden="true" />
      <p className="text-xs font-semibold text-slate-600">Memuat peta interaktif...</p>
    </div>
  );
}

export type AdminSubpageId =
  | 'admin-peran'
  | 'admin-penempatan'
  | 'admin-angkatan'
  | 'admin-jadwal-seragam'
  | 'admin-libur'
  | 'admin-pengaturan'
  | 'admin-backup'
  | 'admin-audit';

/* ========================= ADMIN LAINNYA SHEET ========================= */
export function AdminMoreSheet({
  open,
  onClose,
  onSelectSubpage,
}: {
  open: boolean;
  onClose: () => void;
  onSelectSubpage: (page: AdminSubpageId) => void;
}) {
  const { hasPermission } = useApp();

  const menuItems = [
    {
      id: 'admin-peran' as const,
      label: 'Manajemen Peran',
      desc: 'Buat role baru, izin per menu & hak akses user',
      Icon: ShieldCheck,
      allowed: hasPermission('admin-peran') || hasPermission('action.manage_roles'),
    },
    {
      id: 'admin-penempatan' as const,
      label: 'Penempatan',
      desc: 'Atur unit kerja kampus & pembimbing mahasiswa',
      Icon: Building2,
      allowed: hasPermission('admin-penempatan'),
    },
    {
      id: 'admin-angkatan' as const,
      label: 'Angkatan',
      desc: 'Kelola periode PKL kampus aktif dan arsip',
      Icon: GraduationCap,
      allowed: hasPermission('admin-angkatan'),
    },
    {
      id: 'admin-jadwal-seragam' as const,
      label: 'Jadwal & Seragam',
      desc: 'Jadwal PKL per sekolah, jam kerja & pakaian harian',
      Icon: CalendarClock,
      allowed: hasPermission('admin-angkatan') || hasPermission('admin-pengaturan'),
    },
    {
      id: 'admin-libur' as const,
      label: 'Hari Libur',
      desc: 'Kalender libur nasional & dispensasi kampus UMB',
      Icon: CalendarDays,
      allowed: hasPermission('admin-libur'),
    },
    {
      id: 'admin-pengaturan' as const,
      label: 'Pengaturan',
      desc: 'Toggle absen manual, peta geofence & jam kerja',
      Icon: Settings,
      allowed: hasPermission('admin-pengaturan'),
    },
    {
      id: 'admin-backup' as const,
      label: 'Backup',
      desc: 'Unduh cadangan data operasional PKL',
      Icon: DatabaseBackup,
      allowed: hasPermission('admin-backup'),
    },
    {
      id: 'admin-audit' as const,
      label: 'Audit Log',
      desc: 'Riwayat aktivitas administrator & pembimbing',
      Icon: History,
      allowed: hasPermission('admin-audit'),
    },
  ].filter((item) => item.allowed);

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Menu Lainnya"
      subtitle="Manajemen peran, master data, pengaturan, dan keamanan sistem"
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {menuItems.map((item) => {
          const Icon = item.Icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onClose();
                onSelectSubpage(item.id);
              }}
              className="min-h-[64px] p-3.5 rounded-2xl border border-slate-200/80 hover:border-brand-300 hover:bg-brand-50/40 text-left flex items-center gap-3 transition-colors"
            >
              <div className="w-10 h-10 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center shrink-0">
                <Icon className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900">{item.label}</p>
                <p className="text-xs text-slate-500 truncate">{item.desc}</p>
              </div>
            </button>
          );
        })}
      </div>
    </BottomSheet>
  );
}

/* ========================= PENGATURAN ========================= */
export function AdminPengaturan({
  onOpenNotifications,
  onOpenProfile,
}: {
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
}) {
  const { settings, updateSettings, dailyUniforms, updateDailyUniforms } = useApp();
  const savedCenterLat = Number.isFinite(settings.geofenceCenterLat)
    ? settings.geofenceCenterLat
    : DEFAULT_GEOFENCE_CENTER_LAT;
  const savedCenterLng = Number.isFinite(settings.geofenceCenterLng)
    ? settings.geofenceCenterLng
    : DEFAULT_GEOFENCE_CENTER_LNG;

  const [allowManual, setAllowManual] = useState(settings.allowManualAttendance);
  const [requireGeofence, setRequireGeofence] = useState(Boolean(settings.requireGeofence));
  const [requireDynamicQr, setRequireDynamicQr] = useState(Boolean(settings.requireDynamicQr));
  const [geofenceRadiusInput, setGeofenceRadiusInput] = useState(
    String(settings.geofenceRadiusMeters)
  );
  const [geofenceRadiusMeters, setGeofenceRadiusMeters] = useState(() =>
    clampGeofenceRadius(settings.geofenceRadiusMeters)
  );
  const [geofenceCenterLat, setGeofenceCenterLat] = useState(savedCenterLat);
  const [geofenceCenterLng, setGeofenceCenterLng] = useState(savedCenterLng);
  const [recenterSignal, setRecenterSignal] = useState(0);
  const [radiusError, setRadiusError] = useState('');
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [workStart, setWorkStart] = useState(settings.defaultWorkStart);
  const [workEnd, setWorkEnd] = useState(settings.defaultWorkEnd);
  const [tolerance, setTolerance] = useState(String(settings.defaultToleranceMinutes));
  const [breakStart, setBreakStart] = useState(settings.breakStart || '12:00');
  const [breakEnd, setBreakEnd] = useState(settings.breakEnd || '13:00');
  const [workRulesText, setWorkRulesText] = useState((settings.workRules ?? []).join('\n'));
  const [uniformDrafts, setUniformDrafts] = useState(() =>
    dailyUniforms.map((uniform) => ({ ...uniform }))
  );

  useEffect(() => {
    setUniformDrafts(dailyUniforms.map((uniform) => ({ ...uniform })));
  }, [dailyUniforms]);

  useEffect(() => {
    setRequireGeofence(Boolean(settings.requireGeofence));
    setGeofenceRadiusInput(String(settings.geofenceRadiusMeters));
    setGeofenceRadiusMeters(clampGeofenceRadius(settings.geofenceRadiusMeters));
    setGeofenceCenterLat(
      Number.isFinite(settings.geofenceCenterLat)
        ? settings.geofenceCenterLat
        : DEFAULT_GEOFENCE_CENTER_LAT
    );
    setGeofenceCenterLng(
      Number.isFinite(settings.geofenceCenterLng)
        ? settings.geofenceCenterLng
        : DEFAULT_GEOFENCE_CENTER_LNG
    );
    setRecenterSignal((value) => value + 1);
    setRadiusError('');
  }, [settings]);

  const updateUniformDraft = (dayOfWeek: number, value: string) => {
    setUniformDrafts((prev) =>
      prev.map((draft) => (draft.dayOfWeek === dayOfWeek ? { ...draft, uniform: value } : draft))
    );
  };

  const handleRadiusInputChange = (value: string) => {
    setGeofenceRadiusInput(value);
    const parsed = Number(value);
    if (
      value.trim() === '' ||
      !Number.isInteger(parsed) ||
      parsed < GEOFENCE_RADIUS_MIN_METERS ||
      parsed > GEOFENCE_RADIUS_MAX_METERS
    ) {
      setRadiusError(
        `Radius absensi harus bilangan bulat antara ${GEOFENCE_RADIUS_MIN_METERS} dan ${GEOFENCE_RADIUS_MAX_METERS} meter.`
      );
      return;
    }
    setRadiusError('');
    setGeofenceRadiusMeters(parsed);
  };

  const handleRadiusSelect = (value: number) => {
    const next = clampGeofenceRadius(value);
    setGeofenceRadiusMeters(next);
    setGeofenceRadiusInput(String(next));
    setRadiusError('');
  };

  const handleCenterChange = (lat: number, lng: number) => {
    setGeofenceCenterLat(Math.round(lat * 1_000_000) / 1_000_000);
    setGeofenceCenterLng(Math.round(lng * 1_000_000) / 1_000_000);
  };

  const handleResetCenter = () => {
    setGeofenceCenterLat(savedCenterLat);
    setGeofenceCenterLng(savedCenterLng);
    setRecenterSignal((value) => value + 1);
  };

  const parsedRadius = Number(geofenceRadiusInput);
  const radiusDirty = parsedRadius !== settings.geofenceRadiusMeters;
  const centerDirty =
    Math.abs(geofenceCenterLat - savedCenterLat) > 0.0000005 ||
    Math.abs(geofenceCenterLng - savedCenterLng) > 0.0000005;
  const geofenceDirty = radiusDirty || centerDirty;

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const parsed = Number(geofenceRadiusInput);
    if (
      geofenceRadiusInput.trim() === '' ||
      !Number.isInteger(parsed) ||
      parsed < GEOFENCE_RADIUS_MIN_METERS ||
      parsed > GEOFENCE_RADIUS_MAX_METERS
    ) {
      setRadiusError(
        `Radius absensi harus bilangan bulat antara ${GEOFENCE_RADIUS_MIN_METERS} dan ${GEOFENCE_RADIUS_MAX_METERS} meter.`
      );
      return;
    }
    setRadiusError('');
    const workRules = workRulesText
      .split('\n')
      .map((rule) => rule.trim())
      .filter(Boolean);
    setIsSavingSettings(true);
    try {
      await Promise.all([
        updateSettings({
          ...settings,
          allowManualAttendance: allowManual,
          requireGeofence,
          requireDynamicQr,
          geofenceRadiusMeters: parsed,
          geofenceCenterLat: Math.round(geofenceCenterLat * 1_000_000) / 1_000_000,
          geofenceCenterLng: Math.round(geofenceCenterLng * 1_000_000) / 1_000_000,
          defaultWorkStart: workStart,
          defaultWorkEnd: workEnd,
          defaultToleranceMinutes: Number(tolerance) || 15,
          breakStart,
          breakEnd,
          workRules,
        }),
        updateDailyUniforms(
          uniformDrafts.map((draft) => ({
            id: draft.id,
            dayOfWeek: draft.dayOfWeek,
            label: draft.label,
            uniform: draft.uniform,
            notes: draft.notes,
          }))
        ),
      ]);
    } finally {
      setIsSavingSettings(false);
    }
  };

  const geofenceMapProps: GeofenceRadiusMapProps = {
    radiusInput: geofenceRadiusInput,
    radiusMeters: geofenceRadiusMeters,
    radiusError,
    centerLat: geofenceCenterLat,
    centerLng: geofenceCenterLng,
    savedCenterLat,
    savedCenterLng,
    recenterSignal,
    isDirty: geofenceDirty,
    isSaving: isSavingSettings,
    onRadiusInputChange: handleRadiusInputChange,
    onRadiusSelect: handleRadiusSelect,
    onCenterChange: handleCenterChange,
    onResetCenter: handleResetCenter,
    onSave: () => {
      void handleSave();
    },
  };

  return (
    <div className="min-h-dvh pb-floating-nav">
      <TopHeader
        title="Pengaturan Sistem"
        subtitle="Konfigurasi kebijakan presensi QR dinamis, peta radius, dan jam kerja default"
        onOpenNotifications={onOpenNotifications}
        onOpenProfile={onOpenProfile}
      />

      <main className="max-w-2xl mx-auto px-4 sm:px-6 py-5">
        <form
          onSubmit={handleSave}
          className="bg-white rounded-2xl shadow-xs border border-slate-200/70 p-5 space-y-5"
        >
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Izinkan Absen Manual dengan Alasan
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Jika aktif, mahasiswa yang terkendala pemindaian barcode unit dapat mengirim absensi manual dengan alasan minimal 10 karakter.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={allowManual}
              aria-label="Toggle absen manual"
              onClick={() => setAllowManual((v) => !v)}
              className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-brand-600 ${
                allowManual ? 'bg-brand-600' : 'bg-slate-300'
              }`}
            >
              <span
                className={`inline-block h-6 w-6 transform rounded-full bg-white shadow-xs transition-transform ${
                  allowManual ? 'translate-x-7' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Wajib Verifikasi Geofence Kampus
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Jika aktif, presensi masuk dan pulang hanya diterima ketika lokasi GPS berada dalam radius absensi kampus.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={requireGeofence}
              aria-label="Toggle wajib verifikasi geofence"
              onClick={() => setRequireGeofence((v) => !v)}
              className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-brand-600 ${
                requireGeofence ? 'bg-brand-600' : 'bg-slate-300'
              }`}
            >
              <span
                className={`inline-block h-6 w-6 transform rounded-full bg-white shadow-xs transition-transform ${
                  requireGeofence ? 'translate-x-7' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Wajib QR Dinamis Layar Kios (Anti Titip Absen)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Hanya menerima QR terenkripsi yang berotasi setiap 45 detik dari Layar Kios unit kerja (menonaktifkan stiker barcode statis).
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={requireDynamicQr}
              aria-label="Toggle wajib QR dinamis kios"
              onClick={() => setRequireDynamicQr((v) => !v)}
              className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-brand-600 ${
                requireDynamicQr ? 'bg-brand-600' : 'bg-slate-300'
              }`}
            >
              <span
                className={`inline-block h-6 w-6 transform rounded-full bg-white shadow-xs transition-transform ${
                  requireDynamicQr ? 'translate-x-7' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="pb-4 border-b border-slate-100 space-y-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Radius &amp; Titik Pusat Geofence Interaktif
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Atur radius dan titik pusat absensi kampus lewat peta vektor 2D/3D. Perubahan
                radius, slider, angka, dan lingkaran cakupan tersinkron secara real-time.
              </p>
            </div>
            <Suspense fallback={<GeofenceMapFallback />}>
              <GeofenceRadiusMap {...geofenceMapProps} />
            </Suspense>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="set-start" className="block text-xs font-semibold text-slate-700 mb-1">
                Jam Masuk Default
              </label>
              <input
                id="set-start"
                type="time"
                value={workStart}
                onChange={(e) => setWorkStart(e.target.value)}
                className="w-full min-h-[48px] px-3 rounded-xl border border-slate-200 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="set-end" className="block text-xs font-semibold text-slate-700 mb-1">
                Jam Pulang Default
              </label>
              <input
                id="set-end"
                type="time"
                value={workEnd}
                onChange={(e) => setWorkEnd(e.target.value)}
                className="w-full min-h-[48px] px-3 rounded-xl border border-slate-200 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="set-tol" className="block text-xs font-semibold text-slate-700 mb-1">
                Toleransi (menit)
              </label>
              <input
                id="set-tol"
                type="number"
                min={0}
                max={60}
                value={tolerance}
                onChange={(e) => setTolerance(e.target.value)}
                className="w-full min-h-[48px] px-3 rounded-xl border border-slate-200 text-sm tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="set-break-start"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Istirahat Mulai
              </label>
              <input
                id="set-break-start"
                type="time"
                value={breakStart}
                onChange={(e) => setBreakStart(e.target.value)}
                className="w-full min-h-[48px] px-3 rounded-xl border border-slate-200 text-sm tabular-nums"
              />
            </div>
            <div>
              <label
                htmlFor="set-break-end"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Istirahat Selesai
              </label>
              <input
                id="set-break-end"
                type="time"
                value={breakEnd}
                onChange={(e) => setBreakEnd(e.target.value)}
                className="w-full min-h-[48px] px-3 rounded-xl border border-slate-200 text-sm tabular-nums"
              />
            </div>
          </div>

          <div>
            <label htmlFor="set-rules" className="block text-xs font-semibold text-slate-700 mb-1">
              Tata Tertib Jam Kerja (satu aturan per baris)
            </label>
            <textarea
              id="set-rules"
              rows={5}
              value={workRulesText}
              onChange={(e) => setWorkRulesText(e.target.value)}
              placeholder="Wajib memakai name tag"
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm leading-relaxed"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Contoh: dilarang merokok, bermain game, atau panggilan video pribadi saat jam kerja.
            </p>
          </div>

          <div className="pt-4 border-t border-slate-100 space-y-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Ketentuan Seragam Harian</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Aturan pakaian Senin–Jumat yang berlaku selama pelaksanaan PKL.
              </p>
            </div>
            {uniformDrafts.length === 0 ? (
              <p className="text-xs text-slate-500">
                Belum ada ketentuan seragam. Muat ulang halaman setelah data tersimpan.
              </p>
            ) : (
              uniformDrafts.map((draft) => (
                <div key={draft.dayOfWeek}>
                  <label
                    htmlFor={`uniform-${draft.dayOfWeek}`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {draft.label}
                  </label>
                  <textarea
                    id={`uniform-${draft.dayOfWeek}`}
                    rows={2}
                    value={draft.uniform}
                    onChange={(e) => updateUniformDraft(draft.dayOfWeek, e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm leading-relaxed"
                  />
                </div>
              ))
            )}
          </div>

          <button
            type="submit"
            disabled={isSavingSettings}
            className="w-full sm:w-auto min-h-[48px] px-6 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-bold transition-colors disabled:opacity-60"
          >
            {isSavingSettings ? 'Menyimpan Pengaturan...' : 'Simpan Pengaturan'}
          </button>
        </form>
      </main>
    </div>
  );
}

/* ========================= BACKUP ========================= */
export function AdminBackup({
  onOpenNotifications,
  onOpenProfile,
}: {
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
}) {
  const {
    users,
    locations,
    cohorts,
    placements,
    attendance,
    journals,
    leaves,
    showToast,
    recordAuditLog,
  } = useApp();

  const handleDownloadBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      app: 'AbsenKu UMB',
      counts: {
        users: users.length,
        locations: locations.length,
        cohorts: cohorts.length,
        placements: placements.length,
        attendance: attendance.length,
        journals: journals.length,
        leaves: leaves.length,
      },
      data: { users, locations, cohorts, placements, attendance, journals, leaves },
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `absenku-umb-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);

    recordAuditLog('Unduh Backup', 'Seluruh Basis Data', 'Ekspor arsip JSON penuh');
    showToast('File backup berhasil diunduh.');
  };

  return (
    <div className="min-h-dvh pb-floating-nav">
      <TopHeader
        title="Backup Data"
        subtitle="Ekspor salinan data absensi, jurnal, dan unit kerja PKL"
        onOpenNotifications={onOpenNotifications}
        onOpenProfile={onOpenProfile}
      />

      <main className="max-w-2xl mx-auto px-4 sm:px-6 py-5">
        <div className="bg-white rounded-2xl shadow-xs border border-slate-200/70 p-6 space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-brand-50 text-brand-600 flex items-center justify-center">
            <DatabaseBackup className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Cadangkan Data Sistem</h2>
            <p className="text-sm text-slate-600 mt-1 leading-relaxed">
              Unduh seluruh arsip data pengguna, unit kerja kampus, riwayat presensi ({attendance.length}{' '}
              catatan), jurnal ({journals.length} entri), dan pengajuan izin dalam format JSON.
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="min-h-[48px] px-5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-bold inline-flex items-center gap-2 transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>Unduh backup</span>
          </button>
        </div>
      </main>
    </div>
  );
}

/* ========================= AUDIT LOG ========================= */
export function AdminAuditLog({
  onOpenNotifications,
  onOpenProfile,
}: {
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
}) {
  const { auditLogs } = useApp();
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'admin' | 'pembimbing' | 'siswa'>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (roleFilter !== 'all' && log.actorRole !== roleFilter) return false;
      if (!q) return true;
      return (
        log.actorName.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        log.target.toLowerCase().includes(q) ||
        log.detail.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, query, roleFilter]);

  return (
    <div className="min-h-dvh pb-floating-nav">
      <TopHeader
        title="Audit Log"
        subtitle="Jejak perubahan data dan tindakan pengguna"
        onOpenNotifications={onOpenNotifications}
        onOpenProfile={onOpenProfile}
      />

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-5 space-y-4">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              aria-label="Cari log aktivitas"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari pelaku, aksi, atau target..."
              className="w-full min-h-[48px] pl-10 pr-4 rounded-xl bg-white border border-slate-200 text-sm"
            />
          </div>
          <select
            aria-label="Filter peran pelaku"
            value={roleFilter}
            onChange={(e) =>
              setRoleFilter(e.target.value as 'all' | 'admin' | 'pembimbing' | 'siswa')
            }
            className="min-h-[48px] px-3.5 rounded-xl bg-white border border-slate-200 text-sm font-semibold"
          >
            <option value="all">Semua Peran</option>
            <option value="admin">Admin</option>
            <option value="pembimbing">Pembimbing</option>
            <option value="siswa">Mahasiswa</option>
          </select>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={History}
            title="Belum Ada Catatan Audit"
            description="Aktivitas perubahan data di sistem akan tercatat di sini secara berurutan."
          />
        ) : (
          <div className="bg-white rounded-2xl shadow-xs border border-slate-200/70 divide-y divide-slate-100 overflow-hidden">
            {filtered.map((log) => (
              <div key={log.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900">
                    {log.action} · <span className="text-brand-700">{log.target}</span>
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">{log.detail}</p>
                  <p className="text-[11px] text-slate-500 mt-1 capitalize">
                    Oleh {log.actorName} ({log.actorRole})
                  </p>
                </div>
                <span className="text-xs text-slate-500 tabular-nums shrink-0">
                  {log.timestamp}
                </span>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
