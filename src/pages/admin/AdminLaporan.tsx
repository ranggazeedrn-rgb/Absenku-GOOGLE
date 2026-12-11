import { useMemo, useState } from 'react';
import { FileDown, FileSpreadsheet, Loader2 } from 'lucide-react';
import { useApp } from '../../context/AppContext.js';
import { formatIndonesianDate, summarizeAttendanceByStatus } from '../../utils/attendanceLogic.js';
import { buildWorkingDatesBeforeToday } from '../../data/mockData.js';
import { TopHeader } from '../../components/layout/TopHeader.js';
import { StatusBadge } from '../../components/ui/StatusBadge.js';
import { ResponsiveTable } from '../../components/ui/ResponsiveTable.js';
import { EmptyState } from '../../components/ui/StateViews.js';

export function AdminLaporan({
  onOpenNotifications,
  onOpenProfile,
}: {
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
}) {
  const { users, locations, attendance, todayIso, showToast } = useApp();

  const defaultStart = useMemo(
    () => buildWorkingDatesBeforeToday(14, todayIso)[0] ?? todayIso,
    [todayIso]
  );

  const [locationFilter, setLocationFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [startDate, setStartDate] = useState(defaultStart);
  const [endDate, setEndDate] = useState(todayIso);
  const [exporting, setExporting] = useState<'pdf' | 'excel' | null>(null);

  const filtered = useMemo(() => {
    return attendance
      .filter((r) => {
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
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [attendance, locationFilter, statusFilter, startDate, endDate]);

  const summary = useMemo(() => summarizeAttendanceByStatus(filtered), [filtered]);

  const handleExport = (kind: 'pdf' | 'excel') => {
    setExporting(kind);
    setTimeout(() => {
      setExporting(null);
      showToast('Berhasil diunduh');
    }, 600);
  };

  return (
    <div className="min-h-dvh pb-floating-nav">
      <TopHeader
        title="Laporan Kehadiran"
        subtitle="Filter lintas unit kerja kampus dan unduh laporan PKL"
        onOpenNotifications={onOpenNotifications}
        onOpenProfile={onOpenProfile}
      />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-5 space-y-4">
        <section className="bg-white rounded-2xl shadow-xs border border-slate-200/70 p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label htmlFor="lap-loc" className="block text-xs font-semibold text-slate-600 mb-1">
                Unit Kerja
              </label>
              <select
                id="lap-loc"
                value={locationFilter}
                onChange={(e) => setLocationFilter(e.target.value)}
                className="w-full min-h-[48px] px-3 rounded-xl border border-slate-200 text-sm bg-white"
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
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full min-h-[48px] px-3 rounded-xl border border-slate-200 text-sm bg-white"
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
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full min-h-[48px] px-3 rounded-xl border border-slate-200 text-sm"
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
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full min-h-[48px] px-3 rounded-xl border border-slate-200 text-sm"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={exporting !== null}
              onClick={() => handleExport('pdf')}
              className="min-h-[48px] px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold inline-flex items-center gap-2"
            >
              {exporting === 'pdf' ? (
                <Loader2 className="w-4 h-4 animate-spin text-brand-600" />
              ) : (
                <FileDown className="w-4 h-4 text-rose-600" />
              )}
              <span>Export PDF</span>
            </button>
            <button
              type="button"
              disabled={exporting !== null}
              onClick={() => handleExport('excel')}
              className="min-h-[48px] px-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold inline-flex items-center gap-2"
            >
              {exporting === 'excel' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileSpreadsheet className="w-4 h-4" />
              )}
              <span>Export Excel</span>
            </button>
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

        {filtered.length === 0 ? (
          <EmptyState
            icon={FileSpreadsheet}
            title="Tidak Ada Data Laporan"
            description="Sesuaikan filter unit kerja atau rentang tanggal untuk melihat catatan absensi."
          />
        ) : (
          <ResponsiveTable
            data={filtered.slice(0, 60)}
            keyExtractor={(r) => r.id}
            columns={[
              {
                key: 'tanggal',
                header: 'Tanggal',
                render: (r) => formatIndonesianDate(r.date, true),
              },
              {
                key: 'siswa',
                header: 'Mahasiswa',
                render: (r) => {
                  const stu = users.find((u) => u.id === r.studentId);
                  return (
                    <div>
                      <div className="font-semibold text-slate-900">{stu?.name ?? '-'}</div>
                      <div className="text-xs text-slate-500">NIM {stu?.nis ?? '-'}</div>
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
              const stu = users.find((u) => u.id === r.studentId);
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
        )}
      </main>
    </div>
  );
}
