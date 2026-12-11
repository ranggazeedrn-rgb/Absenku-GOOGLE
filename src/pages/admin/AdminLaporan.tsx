import { useMemo, useState } from 'react';
import { FileDown, FileSpreadsheet, Loader2, Search } from 'lucide-react';
import { useApp } from '../../context/AppContext.js';
import { formatIndonesianDate, summarizeAttendanceByStatus } from '../../utils/attendanceLogic.js';
import { exportAttendanceToExcel, exportAttendanceToPdf } from '../../utils/reportExport.js';
import { buildWorkingDatesBeforeToday } from '../../data/mockData.js';
import { TopHeader } from '../../components/layout/TopHeader.js';
import { StatusBadge } from '../../components/ui/StatusBadge.js';
import { ResponsiveTable } from '../../components/ui/ResponsiveTable.js';
import { EmptyState, SkeletonTable } from '../../components/ui/StateViews.js';
import { PaginationBar } from '../../components/ui/PaginationBar.js';

const PAGE_SIZE = 15;

export function AdminLaporan({
  onOpenNotifications,
  onOpenProfile,
}: {
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
}) {
  const {
    currentUser,
    users,
    locations,
    cohorts,
    attendance,
    todayIso,
    isSyncing,
    showToast,
    recordAuditLog,
  } = useApp();

  const defaultStart = useMemo(
    () => buildWorkingDatesBeforeToday(14, todayIso)[0] ?? todayIso,
    [todayIso]
  );

  const [query, setQuery] = useState('');
  const [cohortFilter, setCohortFilter] = useState('all');
  const [locationFilter, setLocationFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [startDate, setStartDate] = useState(defaultStart);
  const [endDate, setEndDate] = useState(todayIso);
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState<'pdf' | 'excel' | null>(null);

  const userMap = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return attendance
      .filter((r) => {
        const stu = userMap.get(r.studentId);
        if (cohortFilter !== 'all' && stu?.cohortId !== cohortFilter) return false;
        if (locationFilter !== 'all' && r.locationId !== locationFilter) return false;
        if (statusFilter !== 'all') {
          if (statusFilter === 'izin') {
            if (r.status !== 'izin' && r.status !== 'sakit') return false;
          } else if (r.status !== statusFilter) {
            return false;
          }
        }
        if (startDate && r.date < startDate) return false;
        if (endDate && r.date > endDate) return false;
        if (q) {
          const matchName = (stu?.name ?? '').toLowerCase().includes(q);
          const matchNis = (stu?.nis ?? '').toLowerCase().includes(q);
          if (!matchName && !matchNis) return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [attendance, userMap, cohortFilter, locationFilter, statusFilter, startDate, endDate, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedRecords = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const summary = useMemo(() => summarizeAttendanceByStatus(filtered), [filtered]);

  const handleExport = (kind: 'pdf' | 'excel') => {
    setExporting(kind);
    try {
      const unitLabel =
        locationFilter === 'all'
          ? 'Seluruh Unit Kerja Kampus UMB'
          : locations.find((l) => l.id === locationFilter)?.name ?? 'Unit Kerja';
      const periodLabel = `${formatIndonesianDate(startDate, true)} – ${formatIndonesianDate(endDate, true)}`;
      const ctx = {
        title: 'Laporan Rekapitulasi Kehadiran PKL',
        subtitle: 'Universitas Mayasari Bakti',
        periodLabel,
        unitLabel,
        signerLeftTitle: 'Mengetahui, Koordinator PKL',
        signerLeftName: 'Dr. H. Ahmad Fauzi, M.Pd.',
        signerRightTitle: 'Administrator Portal AbsenKu',
        signerRightName: currentUser?.name ?? 'Admin Kampus',
        records: filtered,
        users,
        locations,
      };
      const fileName =
        kind === 'excel' ? exportAttendanceToExcel(ctx) : exportAttendanceToPdf(ctx);
      void recordAuditLog(
        `Ekspor Laporan ${kind.toUpperCase()}`,
        unitLabel,
        `${filtered.length} baris · ${fileName}`
      );
      showToast(`File ${fileName} berhasil diunduh.`);
    } catch {
      showToast('Gagal mengekspor laporan.', 'error');
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="min-h-dvh pb-floating-nav">
      <TopHeader
        title="Laporan Kehadiran"
        subtitle="Filter gabungan lintas angkatan & unit kerja lalu unduh Excel atau PDF resmi"
        onOpenNotifications={onOpenNotifications}
        onOpenProfile={onOpenProfile}
      />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-5 space-y-4">
        <section className="bg-white rounded-2xl shadow-xs border border-slate-200/70 p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div className="relative">
              <label htmlFor="lap-search" className="block text-xs font-semibold text-slate-600 mb-1">
                Cari Mahasiswa / NIM
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="lap-search"
                  type="search"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Nama atau NIM..."
                  className="w-full min-h-[46px] pl-9 pr-3 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>
            </div>

            <div>
              <label htmlFor="lap-cohort" className="block text-xs font-semibold text-slate-600 mb-1">
                Angkatan PKL
              </label>
              <select
                id="lap-cohort"
                value={cohortFilter}
                onChange={(e) => {
                  setCohortFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full min-h-[46px] px-3 rounded-xl border border-slate-200 text-sm bg-white"
              >
                <option value="all">Semua Angkatan</option>
                {cohorts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="lap-loc" className="block text-xs font-semibold text-slate-600 mb-1">
                Unit Kerja
              </label>
              <select
                id="lap-loc"
                value={locationFilter}
                onChange={(e) => {
                  setLocationFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full min-h-[46px] px-3 rounded-xl border border-slate-200 text-sm bg-white"
              >
                <option value="all">Semua Unit Kerja</option>
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="lap-status" className="block text-xs font-semibold text-slate-600 mb-1">
                Status
              </label>
              <select
                id="lap-status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full min-h-[46px] px-3 rounded-xl border border-slate-200 text-sm bg-white"
              >
                <option value="all">Semua Status</option>
                <option value="hadir">Hadir</option>
                <option value="terlambat">Terlambat</option>
                <option value="izin">Izin / Sakit</option>
                <option value="alpa">Alpa</option>
              </select>
            </div>

            <div>
              <label htmlFor="lap-start" className="block text-xs font-semibold text-slate-600 mb-1">
                Dari Tanggal
              </label>
              <input
                id="lap-start"
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setPage(1);
                }}
                className="w-full min-h-[46px] px-3 rounded-xl border border-slate-200 text-sm"
              />
            </div>

            <div>
              <label htmlFor="lap-end" className="block text-xs font-semibold text-slate-600 mb-1">
                Sampai Tanggal
              </label>
              <input
                id="lap-end"
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setPage(1);
                }}
                className="w-full min-h-[46px] px-3 rounded-xl border border-slate-200 text-sm"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
            <span className="text-xs text-slate-500 tabular-nums">
              {filtered.length} catatan cocok · Tingkat kehadiran {summary.attendanceRate}%
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={exporting !== null}
                onClick={() => handleExport('pdf')}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold inline-flex items-center gap-2 transition-colors"
              >
                {exporting === 'pdf' ? (
                  <Loader2 className="w-4 h-4 animate-spin text-brand-600" />
                ) : (
                  <FileDown className="w-4 h-4 text-rose-600" />
                )}
                <span>Export PDF Resmi</span>
              </button>
              <button
                type="button"
                disabled={exporting !== null}
                onClick={() => handleExport('excel')}
                className="min-h-[44px] px-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
              >
                {exporting === 'excel' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileSpreadsheet className="w-4 h-4" />
                )}
                <span>Export Excel (.xlsx)</span>
              </button>
            </div>
          </div>
        </section>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {[
            { label: 'Hadir', value: summary.hadir, tone: 'text-emerald-700' },
            { label: 'Terlambat', value: summary.terlambat, tone: 'text-amber-700' },
            { label: 'Izin / Sakit', value: summary.izin, tone: 'text-sky-700' },
            { label: 'Alpa', value: summary.alpa, tone: 'text-rose-700' },
          ].map((item) => (
            <div
              key={item.label}
              className="bg-white rounded-2xl p-3.5 shadow-xs border border-slate-200/70"
            >
              <span className="text-xs font-medium text-slate-500 block">{item.label}</span>
              <span className={`text-2xl font-extrabold tabular-nums mt-0.5 block ${item.tone}`}>
                {item.value}
              </span>
            </div>
          ))}
        </div>

        {isSyncing && attendance.length === 0 ? (
          <SkeletonTable rows={6} />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={FileSpreadsheet}
            title="Tidak Ada Data Laporan"
            description="Sesuaikan filter unit kerja, angkatan, atau rentang tanggal untuk melihat catatan absensi."
          />
        ) : (
          <>
            <ResponsiveTable
              data={pagedRecords}
              keyExtractor={(r) => r.id}
              columns={[
                {
                  key: 'tanggal',
                  header: 'Tanggal',
                  render: (r) => (
                    <span className="whitespace-nowrap">{formatIndonesianDate(r.date, true)}</span>
                  ),
                },
                {
                  key: 'siswa',
                  header: 'Mahasiswa',
                  render: (r) => {
                    const stu = userMap.get(r.studentId);
                    return (
                      <div>
                        <div className="font-semibold text-slate-900">{stu?.name ?? '-'}</div>
                        <div className="text-xs text-slate-500 tabular-nums">
                          NIM {stu?.nis ?? '-'}
                        </div>
                      </div>
                    );
                  },
                },
                {
                  key: 'lokasi',
                  header: 'Unit Kerja',
                  render: (r) => locations.find((l) => l.id === r.locationId)?.name ?? '-',
                },
                {
                  key: 'jam',
                  header: 'Jam Masuk/Pulang',
                  render: (r) => (
                    <span className="tabular-nums text-xs">
                      {r.checkInTime ?? '-'} / {r.checkOutTime ?? '-'}
                    </span>
                  ),
                },
                {
                  key: 'status',
                  header: 'Status',
                  align: 'right',
                  render: (r) => <StatusBadge status={r.status} size="xs" />,
                },
              ]}
              renderMobileCard={(r) => {
                const stu = userMap.get(r.studentId);
                const loc = locations.find((l) => l.id === r.locationId);
                return (
                  <div className="bg-white rounded-2xl p-3.5 shadow-xs border border-slate-200/70 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">{stu?.name ?? '-'}</p>
                      <p className="text-xs text-slate-500 truncate">
                        {formatIndonesianDate(r.date, true)} · {loc?.name ?? '-'}
                      </p>
                    </div>
                    <StatusBadge status={r.status} size="xs" />
                  </div>
                );
              }}
            />

            <PaginationBar
              page={safePage}
              totalItems={filtered.length}
              pageSize={PAGE_SIZE}
              onPageChange={setPage}
            />
          </>
        )}
      </main>
    </div>
  );
}
