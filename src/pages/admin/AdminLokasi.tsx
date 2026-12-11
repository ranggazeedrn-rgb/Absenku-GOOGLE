import React, { useMemo, useState } from 'react';
import { Building2, MapPin, Pencil, Plus, Power, QrCode, RefreshCw, Search, Sparkles, Trash2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useApp } from '../../context/AppContext.js';
import type { PklLocation } from '../../types/absenku.js';
import { TopHeader } from '../../components/layout/TopHeader.js';
import { StatusBadge } from '../../components/ui/StatusBadge.js';
import { ResponsiveTable } from '../../components/ui/ResponsiveTable.js';
import { BottomSheet } from '../../components/ui/BottomSheet.js';
import { Dialog } from '../../components/ui/Dialog.js';
import { EmptyState } from '../../components/ui/StateViews.js';
import { UnitBarcodeGraphic } from '../../components/ui/UnitBarcodeGraphic.js';
import { KioskQrModal } from '../../components/ui/KioskQrModal.js';
import { PaginationBar } from '../../components/ui/PaginationBar.js';
import { UnitQrManager } from '../../components/ui/UnitQrManager.js';
import { SMOOTH_EASE } from '../../components/ui/MotionPrimitives.js';

const PAGE_SIZE = 6;

function generateUnitBarcode(unitName: string): string {
  const token =
    unitName
      .replace(/[^a-zA-Z0-9\s]/g, '')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w.slice(0, 4).toUpperCase())
      .join('-') || 'UNIT';
  const suffix = String(Math.floor(10 + Math.random() * 89));
  return `UMB-UNIT-${token}-${suffix}`;
}

export function AdminLokasi({
  onOpenNotifications,
  onOpenProfile,
}: {
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
}) {
  const { locations, saveLocation, toggleLocationActive, deleteLocation } = useApp();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'aktif' | 'nonaktif'>('all');
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [barcodeCode, setBarcodeCode] = useState('UMB-UNIT-BARU-01');
  const [workStart, setWorkStart] = useState('08:00');
  const [workEnd, setWorkEnd] = useState('16:00');
  const [tolerance, setTolerance] = useState('15');
  const [lat, setLat] = useState('-7.3308');
  const [lng, setLng] = useState('108.2236');
  const [radiusMeters, setRadiusMeters] = useState('100');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [deleteTarget, setDeleteTarget] = useState<PklLocation | null>(null);
  const [kioskLocation, setKioskLocation] = useState<PklLocation | null>(null);
  const [activeTab, setActiveTab] = useState<'units' | 'qr'>('units');
  const [qrTargetUnitId, setQrTargetUnitId] = useState<string | undefined>(undefined);

  const openQrGeneratorForUnit = (unitId: string) => {
    setQrTargetUnitId(unitId);
    setActiveTab('qr');
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return locations.filter((l) => {
      if (statusFilter === 'aktif' && !l.active) return false;
      if (statusFilter === 'nonaktif' && l.active) return false;
      if (!q) return true;
      return (
        l.name.toLowerCase().includes(q) ||
        l.address.toLowerCase().includes(q) ||
        l.barcodeCode.toLowerCase().includes(q)
      );
    });
  }, [locations, query, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedLocations = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const openAdd = () => {
    setEditId(undefined);
    setName('');
    setAddress('Gedung Rektorat Kampus Universitas Mayasari Bakti');
    setBarcodeCode(`UMB-UNIT-${String(locations.length + 1).padStart(2, '0')}`);
    setWorkStart('08:00');
    setWorkEnd('16:00');
    setTolerance('15');
    setLat('-7.3308');
    setLng('108.2236');
    setRadiusMeters('100');
    setErrors({});
    setFormOpen(true);
  };

  const openEdit = (loc: PklLocation) => {
    setEditId(loc.id);
    setName(loc.name);
    setAddress(loc.address);
    setBarcodeCode(loc.barcodeCode);
    setWorkStart(loc.workStart);
    setWorkEnd(loc.workEnd);
    setTolerance(String(loc.toleranceMinutes));
    setLat(String(loc.lat));
    setLng(String(loc.lng));
    setRadiusMeters(String(loc.radiusMeters));
    setErrors({});
    setFormOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const nextErr: Record<string, string> = {};
    if (name.trim().length < 3) nextErr.name = 'Nama unit kerja minimal 3 karakter.';
    if (address.trim().length < 6) nextErr.address = 'Keterangan gedung / ruangan minimal 6 karakter.';
    if (barcodeCode.trim().length < 5) nextErr.barcodeCode = 'Kode barcode minimal 5 karakter.';

    const parsedLat = Number(lat);
    const parsedLng = Number(lng);
    const parsedRadius = Number(radiusMeters);
    if (!Number.isFinite(parsedLat) || parsedLat < -90 || parsedLat > 90) {
      nextErr.lat = 'Latitude tidak valid (-90 s.d. 90).';
    }
    if (!Number.isFinite(parsedLng) || parsedLng < -180 || parsedLng > 180) {
      nextErr.lng = 'Longitude tidak valid (-180 s.d. 180).';
    }
    if (!Number.isFinite(parsedRadius) || parsedRadius < 15 || parsedRadius > 5000) {
      nextErr.radiusMeters = 'Radius GPS harus antara 15 hingga 5000 meter.';
    }

    if (Object.keys(nextErr).length > 0) {
      setErrors(nextErr);
      return;
    }

    const existing = editId ? locations.find((l) => l.id === editId) : undefined;
    void saveLocation({
      id: editId,
      name: name.trim(),
      address: address.trim(),
      barcodeCode: barcodeCode.trim().toUpperCase(),
      lat: parsedLat,
      lng: parsedLng,
      radiusMeters: Math.round(parsedRadius),
      workStart,
      workEnd,
      toleranceMinutes: Number(tolerance) || 15,
      active: existing?.active ?? true,
    });
    setFormOpen(false);
  };

  return (
    <div className="min-h-dvh pb-floating-nav">
      <TopHeader
        title="Unit Kerja & QR Absensi"
        subtitle="Kelola unit penempatan PKL, radius GPS geofence, generator QR, dan log penerbitan"
        onOpenNotifications={onOpenNotifications}
        onOpenProfile={onOpenProfile}
      />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-5 space-y-4">
        {/* Segmented Tab Switcher */}
        <div
          role="tablist"
          aria-label="Navigasi halaman unit kerja"
          className="inline-flex rounded-2xl bg-white p-1.5 shadow-xs border border-slate-200/80 gap-1 qr-no-print"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'units'}
            onClick={() => setActiveTab('units')}
            className={`min-h-[40px] px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-colors interactive-press ${
              activeTab === 'units'
                ? 'bg-brand-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <Building2 className="w-4 h-4" />
            <span>Daftar Unit Kerja</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'qr'}
            onClick={() => setActiveTab('qr')}
            className={`min-h-[40px] px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-colors interactive-press ${
              activeTab === 'qr'
                ? 'bg-brand-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <QrCode className="w-4 h-4" />
            <span>Generator &amp; Log QR</span>
          </button>
        </div>

        <AnimatePresence mode="wait">
          {activeTab === 'qr' ? (
            <motion.div
              key="qr-tab"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: SMOOTH_EASE }}
            >
              <UnitQrManager initialUnitId={qrTargetUnitId} />
            </motion.div>
          ) : (
            <motion.div
              key="units-tab"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: SMOOTH_EASE }}
              className="space-y-4"
            >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <label htmlFor="loc-search" className="sr-only">
                Cari unit kerja atau kode barcode
              </label>
              <input
                id="loc-search"
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Cari nama unit kerja, gedung, atau barcode..."
                className="w-full min-h-[48px] pl-10 pr-4 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
            </div>

            <select
              aria-label="Filter status unit kerja"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as 'all' | 'aktif' | 'nonaktif');
                setPage(1);
              }}
              className="min-h-[48px] px-3.5 rounded-xl bg-white border border-slate-200 text-sm font-semibold text-slate-800"
            >
              <option value="all">Semua Status</option>
              <option value="aktif">Aktif</option>
              <option value="nonaktif">Nonaktif</option>
            </select>
          </div>

          <button
            type="button"
            onClick={openAdd}
            className="min-h-[48px] px-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Unit Kerja</span>
          </button>
        </div>

        {pagedLocations.length === 0 ? (
          <EmptyState
            icon={Building2}
            title="Unit Kerja Tidak Ditemukan"
            description="Tambahkan unit kerja kampus baru atau ubah kata kunci pencarian Anda."
            actionLabel="Tambah Unit Kerja"
            onAction={openAdd}
          />
        ) : (
          <ResponsiveTable
            data={pagedLocations}
            keyExtractor={(l) => l.id}
            columns={[
              {
                key: 'nama',
                header: 'Unit Kerja & Gedung',
                render: (l) => (
                  <div>
                    <div className="font-bold text-slate-900">{l.name}</div>
                    <div className="text-xs text-slate-500">{l.address}</div>
                  </div>
                ),
              },
              {
                key: 'barcode',
                header: 'Barcode, Jam & Geofence',
                render: (l) => (
                  <div className="text-xs tabular-nums space-y-0.5">
                    <div className="font-mono font-bold text-brand-700">{l.barcodeCode}</div>
                    <div className="text-slate-500">
                      {l.workStart}–{l.workEnd} WIB (+{l.toleranceMinutes}m) · Radius {l.radiusMeters}m
                    </div>
                  </div>
                ),
              },
              {
                key: 'status',
                header: 'Status',
                render: (l) => (
                  <StatusBadge status={l.active ? 'aktif' : 'nonaktif'} size="xs" />
                ),
              },
              {
                key: 'aksi',
                header: 'Aksi',
                align: 'right',
                render: (l) => (
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openQrGeneratorForUnit(l.id)}
                      aria-label={`Buat QR untuk ${l.name}`}
                      className="min-h-[38px] px-2.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap interactive-press"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Buat QR</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setKioskLocation(l)}
                      aria-label={`Buka layar Kios QR ${l.name}`}
                      className="min-h-[38px] px-2.5 rounded-lg bg-brand-50 hover:bg-brand-100 text-brand-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      <span>QR Kios</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(l)}
                      aria-label={`Edit ${l.name}`}
                      className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100 hover:text-brand-700"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleLocationActive(l.id)}
                      aria-label={
                        l.active ? `Nonaktifkan ${l.name}` : `Aktifkan ${l.name}`
                      }
                      className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-slate-600 hover:bg-slate-100 hover:text-amber-700"
                    >
                      <Power className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(l)}
                      aria-label={`Hapus ${l.name}`}
                      className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-slate-600 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ),
              },
            ]}
            renderMobileCard={(l) => (
              <div className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200/70 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900">{l.name}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{l.address}</p>
                    <p className="text-xs font-mono font-bold text-brand-700 mt-1 tabular-nums">
                      {l.barcodeCode} · {l.workStart}–{l.workEnd} WIB · {l.radiusMeters}m
                    </p>
                  </div>
                  <StatusBadge status={l.active ? 'aktif' : 'nonaktif'} size="xs" />
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => openQrGeneratorForUnit(l.id)}
                    className="min-h-[42px] px-3 rounded-xl bg-brand-600 text-xs font-bold text-white inline-flex items-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Buat QR</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setKioskLocation(l)}
                    className="min-h-[42px] px-3 rounded-xl bg-brand-50 border border-brand-200 text-xs font-bold text-brand-700 inline-flex items-center gap-1.5"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>QR Kios</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(l)}
                    className="min-h-[42px] px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleLocationActive(l.id)}
                    className="min-h-[42px] px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700"
                  >
                    {l.active ? 'Nonaktifkan' : 'Aktifkan'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(l)}
                    className="min-h-[42px] px-3 rounded-xl border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-700"
                  >
                    Hapus
                  </button>
                </div>
              </div>
            )}
          />
        )}

        <PaginationBar
          page={safePage}
          totalItems={filtered.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
        />
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      <BottomSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editId ? 'Edit Unit Kerja Kampus' : 'Tambah Unit Kerja Kampus'}
        subtitle="Atur ruangan, kode barcode meja unit kerja, koordinat GPS, dan jam presensi"
      >
        <form onSubmit={handleSave} className="space-y-3.5" noValidate>
          <div>
            <label htmlFor="loc-name" className="block text-xs font-semibold text-slate-700 mb-1">
              Nama Unit Kerja
            </label>
            <input
              id="loc-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Biro Keuangan & Umum"
              className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
            />
            {errors.name && <p className="text-xs text-rose-600 mt-1">{errors.name}</p>}
          </div>

          <div>
            <label htmlFor="loc-addr" className="block text-xs font-semibold text-slate-700 mb-1">
              Gedung / Lantai / Ruangan (Kampus UMB)
            </label>
            <textarea
              id="loc-addr"
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full p-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
            />
            {errors.address && <p className="text-xs text-rose-600 mt-1">{errors.address}</p>}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="loc-barcode" className="block text-xs font-semibold text-slate-700">
                Kode Barcode Unit Kerja
              </label>
              <button
                type="button"
                onClick={() => setBarcodeCode(generateUnitBarcode(name))}
                className="min-h-[36px] px-3 rounded-xl bg-brand-50 hover:bg-brand-100 text-brand-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Buat Kode</span>
              </button>
            </div>
            <input
              id="loc-barcode"
              type="text"
              value={barcodeCode}
              onChange={(e) => setBarcodeCode(e.target.value.toUpperCase())}
              className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 font-mono text-sm font-bold uppercase focus:outline-none focus:ring-2 focus:ring-brand-600"
            />
            {errors.barcodeCode && (
              <p className="text-xs text-rose-600">{errors.barcodeCode}</p>
            )}

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 flex flex-col items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-500">
                Pratinjau Barcode Meja Unit Kerja
              </span>
              <UnitBarcodeGraphic code={barcodeCode} compact />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label htmlFor="loc-ws" className="block text-xs font-semibold text-slate-700 mb-1">
                Jam Masuk
              </label>
              <input
                id="loc-ws"
                type="time"
                value={workStart}
                onChange={(e) => setWorkStart(e.target.value)}
                className="w-full min-h-[48px] px-2.5 rounded-xl border border-slate-200 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="loc-we" className="block text-xs font-semibold text-slate-700 mb-1">
                Jam Pulang
              </label>
              <input
                id="loc-we"
                type="time"
                value={workEnd}
                onChange={(e) => setWorkEnd(e.target.value)}
                className="w-full min-h-[48px] px-2.5 rounded-xl border border-slate-200 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="loc-tol" className="block text-xs font-semibold text-slate-700 mb-1">
                Toleransi (mnt)
              </label>
              <input
                id="loc-tol"
                type="number"
                value={tolerance}
                onChange={(e) => setTolerance(e.target.value)}
                className="w-full min-h-[48px] px-2.5 rounded-xl border border-slate-200 text-sm tabular-nums"
              />
            </div>
          </div>

          {/* GPS Geofence Coordinates */}
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <MapPin className="w-3.5 h-3.5 text-brand-600" />
              <span>Koordinat GPS & Radius Geofence</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label htmlFor="loc-lat" className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Latitude
                </label>
                <input
                  id="loc-lat"
                  type="number"
                  step="0.0001"
                  value={lat}
                  onChange={(e) => setLat(e.target.value)}
                  className="w-full min-h-[42px] px-2.5 rounded-lg bg-white border border-slate-200 text-xs tabular-nums"
                />
                {errors.lat && <p className="text-[11px] text-rose-600 mt-0.5">{errors.lat}</p>}
              </div>
              <div>
                <label htmlFor="loc-lng" className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Longitude
                </label>
                <input
                  id="loc-lng"
                  type="number"
                  step="0.0001"
                  value={lng}
                  onChange={(e) => setLng(e.target.value)}
                  className="w-full min-h-[42px] px-2.5 rounded-lg bg-white border border-slate-200 text-xs tabular-nums"
                />
                {errors.lng && <p className="text-[11px] text-rose-600 mt-0.5">{errors.lng}</p>}
              </div>
              <div>
                <label htmlFor="loc-rad" className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Radius (m)
                </label>
                <input
                  id="loc-rad"
                  type="number"
                  min={15}
                  max={5000}
                  value={radiusMeters}
                  onChange={(e) => setRadiusMeters(e.target.value)}
                  className="w-full min-h-[42px] px-2.5 rounded-lg bg-white border border-slate-200 text-xs tabular-nums"
                />
                {errors.radiusMeters && (
                  <p className="text-[11px] text-rose-600 mt-0.5">{errors.radiusMeters}</p>
                )}
              </div>
            </div>
          </div>

          <button
            type="submit"
            className="w-full min-h-[48px] rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-bold transition-colors"
          >
            {editId ? 'Simpan Perubahan Unit Kerja' : 'Simpan Unit Kerja'}
          </button>
        </form>
      </BottomSheet>

      <KioskQrModal location={kioskLocation} onClose={() => setKioskLocation(null)} />

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteLocation(deleteTarget.id);
        }}
        title="Hapus Unit Kerja?"
        description={`Unit kerja ${deleteTarget?.name ?? ''} akan dihapus dari daftar penempatan kampus.`}
        confirmLabel="Ya, Hapus"
        tone="danger"
      />
    </div>
  );
}
