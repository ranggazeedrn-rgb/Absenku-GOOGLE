import { useMemo, useState } from 'react';
import { FileDown, FileSpreadsheet, Loader2 } from 'lucide-react';
import { useApp } from '../../context/AppContext.js';
import {
  formatIndonesianDate,
  getStudentLocationName,
  summarizeAttendanceByStatus,
} from '../../utils/attendanceLogic.js';
import { exportAttendanceToExcel, exportAttendanceToPdf } from '../../utils/reportExport.js';
import { buildWorkingDatesBeforeToday } from '../../data/mockData.js';
import { TopHeader } from '../../components/layout/TopHeader.js';
import { StatusBadge } from '../../components/ui/StatusBadge.js';
import { ResponsiveTable } from '../../components/ui/ResponsiveTable.js';
import { EmptyState, SkeletonTable } from '../../components/ui/StateViews.js';
import { PaginationBar } from '../../components/ui/PaginationBar.js';

const PAGE_SIZE = 15;

export function PembimbingRekap({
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
    attendance,
    todayIso,
    isSyncing,
    showToast,
    recordAuditLog,
  } = useApp();

  const myStudents = useMemo(
    () =>
      users.filter(
        (u) => u.role === 'siswa' && u.pembimbingId === currentUser?.id
      ),
    [users, currentUser?.id]
  );

  const defaultStart = useMemo(
    () => buildWorkingDatesBeforeToday(14, todayIso)[0] ?? todayIso,
    [todayIso]
  );

  const [studentFilter, setStudentFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [startDate, setStartDate] = useState(defaultStart);
  const [endDate, setEndDate] = useState(todayIso);
  const [page, setPage] = useState(1);
  const [exportingType, setExportingType] = useState<'pdf' | 'excel' | null>(null);

  const filteredRecords = useMemo(() => {
    const myIds = new Set(myStudents.map((s) => s.id));
    return attendance
      .filter((r) => {
        if (!myIds.has(r.studentId)) return false;
        if (studentFilter !== 'all' && r.studentId !== studentFilter) return false;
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
  }, [attendance, myStudents, studentFilter, statusFilter, startDate, endDate]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedRecords = filteredRecords.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const summary = useMemo(() => summarizeAttendanceByStatus(filteredRecords), [filteredRecords]);

  const handleExport = (kind: 'pdf' | 'excel') => {
    setExportingType(kind);
    try {
      const stuName =
        studentFilter === 'all'
          ? 'Seluruh Mahasiswa Bimbingan'
          : myStudents.find((s) => s.id === studentFilter)?.name ?? 'Mahasiswa Bimbingan';
      const periodLabel = `${formatIndonesianDate(startDate, true)} – ${formatIndonesianDate(endDate, true)}`;
      const ctx = {
        title: 'Rekap Kehadiran Mahasiswa Bimbingan PKL',
        subtitle: 'Universitas Mayasari Bakti',
        periodLabel,
        unitLabel: stuName,
        signerLeftTitle: 'Mengetahui, Koordinator PKL',
        signerLeftName: 'Dr. H. Ahmad Fauzi, M.Pd.',
        signerRightTitle: 'Dosen Pembimbing PKL',
        signerRightName: currentUser?.name ?? 'Pembimbing PKL',
        records: filteredRecords,
        users,
        locations,
      };
      const fileName =
        kind === 'excel' ? exportAttendanceToExcel(ctx) : exportAttendanceToPdf(ctx);
      void recordAuditLog(
        `Ekspor Rekap ${kind.toUpperCase()}`,
        stuName,
        `${filteredRecords.length} baris · ${fileName}`
      );
      showToast(`File ${fileName} berhasil diunduh.`);
    } catch {
      showToast('Gagal mengekspor rekap kehadiran.', 'error');
    } finally {
      setExportingType(null);
    }
  };

  const getStudent = (id: string) => users.find((u) => u.id === id);

  return (
    <div className="min-h-dvh pb-floating-nav">
      <TopHeader
        title="Rekap Presensi"
        subtitle="Filter dan unduh laporan Excel / PDF resmi mahasiswa bimbingan"
        onOpenNotifications={onOpenNotifications}
        onOpenProfile={onOpenProfile}
      />

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-5 space-y-4">
        {/* Filter Panel */}
        <section className="bg-white rounded-2xl shadow-xs border border-slate-200/70 p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label htmlFor="rekap-siswa" className="block text-xs font-semibold text-slate-600 mb-1">
                Mahasiswa
              </label>
              <select
                id="rekap-siswa"
                value={studentFilter}
                onChange={(e) => {
                  setStudentFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full min-h-[48px] px-3 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-600"
              >
                <option value="all">Semua Mahasiswa</option>
                {myStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="rekap-status" className="block text-xs font-semibold text-slate-600 mb-1">
                Status
              </label>
              <select
                id="rekap-status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full min-h-[48px] px-3 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-600"
              >
                <option value="all">Semua Status</option>
                <option value="hadir">Hadir</option>
                <option value="terlambat">Terlambat</option>
                <option value="izin">Izin / Sakit</option>
                <option value="alpa">Alpa</option>
              </select>
            </div>

            <div>
              <label htmlFor="rekap-start" className="block text-xs font-semibold text-slate-600 mb-1">
                Dari Tanggal
              </label>
              <input
                id="rekap-start"
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setPage(1);
                }}
                className="w-full min-h-[48px] px-3 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
            </div>

            <div>
              <label htmlFor="rekap-end" className="block text-xs font-semibold text-slate-600 mb-1">
                Sampai Tanggal
              </label>
              <input
                id="rekap-end"
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setPage(1);
                }}
                className="w-full min-h-[48px] px-3 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
            <span className="text-xs text-slate-500 tabular-nums">
              {filteredRecords.length} catatan · Tingkat kehadiran {summary.attendanceRate}%
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={exportingType !== null}
                onClick={() => handleExport('pdf')}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-60"
              >
                {exportingType === 'pdf' ? (
                  <Loader2 className="w-4 h-4 animate-spin text-brand-600" />
                ) : (
                  <FileDown className="w-4 h-4 text-rose-600" />
                )}
                <span>Export PDF Resmi</span>
              </button>
              <button
                type="button"
                disabled={exportingType !== null}
                onClick={() => handleExport('excel')}
                className="min-h-[44px] px-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-60"
              >
                {exportingType === 'excel' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileSpreadsheet className="w-4 h-4" />
                )}
                <span>Export Excel (.xlsx)</span>
              </button>
            </div>
          </div>
        </section>

        {/* Summary Numbers */}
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

        {/* Table */}
        {isSyncing && attendance.length === 0 ? (
          <SkeletonTable rows={6} />
        ) : filteredRecords.length === 0 ? (
          <EmptyState
            icon={FileSpreadsheet}
            title="Tidak Ada Data Rekap"
            description="Coba ubah filter mahasiswa, rentang tanggal, atau status presensi."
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
                    <span className="font-medium whitespace-nowrap">
                      {formatIndonesianDate(r.date, true)}
                    </span>
                  ),
                },
                {
                  key: 'siswa',
                  header: 'Mahasiswa & Unit Kerja',
                  render: (r) => {
                    const stu = getStudent(r.studentId);
                    return (
                      <div>
                        <div className="font-semibold text-slate-900">{stu?.name ?? '-'}</div>
                        <div className="text-xs text-slate-500">
                          NIM {stu?.nis ?? '-'} · {stu ? getStudentLocationName(stu, locations) : '-'}
                        </div>
                      </div>
                    );
                  },
                },
                {
                  key: 'jam',
                  header: 'Masuk / Pulang',
                  render: (r) => (
                    <span className="tabular-nums text-xs font-medium text-slate-700">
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
                const stu = getStudent(r.studentId);
                return (
                  <div className="bg-white rounded-2xl p-3.5 shadow-xs border border-slate-200/70 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">{stu?.name ?? '-'}</p>
                      <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        {formatIndonesianDate(r.date, true)} · {r.checkInTime ?? '-'} –{' '}
                        {r.checkOutTime ?? '-'}
                      </p>
                    </div>
                    <StatusBadge status={r.status} size="xs" />
                  </div>
                );
              }}
            />

            <PaginationBar
              page={safePage}
              totalItems={filteredRecords.length}
              pageSize={PAGE_SIZE}
              onPageChange={setPage}
            />
          </>
        )}
      </main>
    </div>
  );
}
