import { useMemo, useState } from 'react';
import { Building2, CalendarClock, ChevronRight, ScanBarcode } from 'lucide-react';
import { useApp } from '../../context/AppContext.js';
import type { AttendanceRecord } from '../../types/absenku.js';
import {
  formatIndonesianDateWithDay,
  formatMonthYearIndonesian,
  getDistinctMonthsFromRecords,
  summarizeAttendanceByStatus,
} from '../../utils/attendanceLogic.js';
import { TopHeader } from '../../components/layout/TopHeader.js';
import { StatusBadge } from '../../components/ui/StatusBadge.js';
import { BottomSheet } from '../../components/ui/BottomSheet.js';
import { EmptyState } from '../../components/ui/StateViews.js';
import { AttendanceHeatmapCalendar } from '../../components/ui/AttendanceHeatmapCalendar.js';

export function SiswaRiwayat({
  onOpenNotifications,
  onOpenProfile,
}: {
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
}) {
  const { currentUser, attendance, journals, locations, holidays, todayIso } = useApp();

  const myRecords = useMemo(
    () =>
      attendance
        .filter((a) => a.studentId === currentUser?.id)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [attendance, currentUser?.id]
  );

  const monthOptions = useMemo(
    () => getDistinctMonthsFromRecords(myRecords, journals, todayIso),
    [myRecords, journals, todayIso]
  );

  const [selectedMonth, setSelectedMonth] = useState(monthOptions[0] ?? todayIso.slice(0, 7));
  const [selectedRecord, setSelectedRecord] = useState<AttendanceRecord | null>(null);

  const monthRecords = useMemo(
    () => myRecords.filter((r) => r.date.startsWith(selectedMonth)),
    [myRecords, selectedMonth]
  );

  const summary = useMemo(() => summarizeAttendanceByStatus(monthRecords), [monthRecords]);

  const detailJournal = useMemo(() => {
    if (!selectedRecord) return undefined;
    return journals.find(
      (j) => j.studentId === currentUser?.id && j.date === selectedRecord.date
    );
  }, [selectedRecord, journals, currentUser?.id]);

  return (
    <div className="min-h-dvh pb-floating-nav">
      <TopHeader
        title="Riwayat Kehadiran"
        subtitle="Rekap presensi harian PKL Kampus UMB"
        onOpenNotifications={onOpenNotifications}
        onOpenProfile={onOpenProfile}
      />

      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <label htmlFor="riwayat-month" className="text-sm font-semibold text-slate-700">
            Periode Bulan
          </label>
          <select
            id="riwayat-month"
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

        {/* Summary Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {[
            { label: 'Hadir', value: summary.hadir, tone: 'text-emerald-700' },
            { label: 'Terlambat', value: summary.terlambat, tone: 'text-amber-700' },
            { label: 'Izin / Sakit', value: summary.izin, tone: 'text-sky-700' },
            { label: 'Alpa', value: summary.alpa, tone: 'text-rose-700' },
          ].map((stat) => (
            <div
              key={stat.label}
              className="bg-white rounded-2xl p-3.5 shadow-xs border border-slate-200/70"
            >
              <span className="text-xs font-medium text-slate-500 block">{stat.label}</span>
              <span className={`text-2xl font-extrabold tabular-nums mt-1 block ${stat.tone}`}>
                {stat.value}
              </span>
            </div>
          ))}
        </div>

        {/* Monthly Heatmap Calendar */}
        <AttendanceHeatmapCalendar
          month={selectedMonth}
          records={monthRecords}
          holidays={holidays}
          todayIso={todayIso}
          onSelectRecord={setSelectedRecord}
        />

        {/* Daily List */}
        {monthRecords.length === 0 ? (
          <EmptyState
            icon={CalendarClock}
            title="Belum Ada Catatan Presensi"
            description="Riwayat kehadiran harian Anda untuk bulan ini akan tercatat otomatis setelah scan barcode unit kerja."
          />
        ) : (
          <div className="bg-white rounded-2xl shadow-xs border border-slate-200/70 divide-y divide-slate-100 overflow-hidden">
            {monthRecords.map((rec) => (
              <button
                key={rec.id}
                type="button"
                onClick={() => setSelectedRecord(rec)}
                className="w-full min-h-[64px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50 text-left transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 truncate">
                    {formatIndonesianDateWithDay(rec.date)}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    {rec.checkInTime
                      ? `Masuk ${rec.checkInTime}${
                          rec.checkOutTime ? ` · Pulang ${rec.checkOutTime}` : ' · Belum pulang'
                        }`
                      : 'Tidak ada jam absensi'}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <StatusBadge status={rec.status} size="xs" />
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                </div>
              </button>
            ))}
          </div>
        )}
      </main>

      <BottomSheet
        open={Boolean(selectedRecord)}
        onClose={() => setSelectedRecord(null)}
        title="Detail Kehadiran Harian"
        subtitle={
          selectedRecord ? formatIndonesianDateWithDay(selectedRecord.date) : undefined
        }
      >
        {selectedRecord && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Status Presensi</span>
              <StatusBadge status={selectedRecord.status} />
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-2xl bg-slate-50 border border-slate-200/70 p-4 text-sm">
              <div>
                <span className="text-xs text-slate-500 block">Jam Masuk</span>
                <span className="font-bold text-slate-900 tabular-nums">
                  {selectedRecord.checkInTime ? `${selectedRecord.checkInTime} WIB` : '-'}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Jam Pulang</span>
                <span className="font-bold text-slate-900 tabular-nums">
                  {selectedRecord.checkOutTime ? `${selectedRecord.checkOutTime} WIB` : '-'}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Barcode Terpindai</span>
                <span className="font-mono font-bold text-slate-900 text-xs flex items-center gap-1 mt-0.5">
                  <ScanBarcode className="w-3.5 h-3.5 text-brand-600 shrink-0" />
                  <span className="truncate">
                    {selectedRecord.scannedBarcode ??
                      (selectedRecord.isManual ? 'Manual' : '-')}
                  </span>
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Unit Kerja</span>
                <span className="font-semibold text-slate-900 flex items-center gap-1 text-xs mt-0.5">
                  <Building2 className="w-3.5 h-3.5 text-brand-600 shrink-0" />
                  <span className="truncate">
                    {locations.find((l) => l.id === selectedRecord.locationId)?.name ?? '-'}
                  </span>
                </span>
              </div>
            </div>

            {selectedRecord.isManual && selectedRecord.manualReason && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
                <strong>Catatan Absen Manual:</strong> {selectedRecord.manualReason}
              </div>
            )}

            <div className="rounded-2xl border border-slate-200 p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700">Status Jurnal Tanggal Ini</span>
                {detailJournal ? (
                  <StatusBadge status={detailJournal.status} size="xs" />
                ) : (
                  <span className="text-xs text-slate-500">Belum ada jurnal</span>
                )}
              </div>
              {detailJournal && (
                <p className="text-xs text-slate-600">{detailJournal.activity}</p>
              )}
            </div>
          </div>
        )}
      </BottomSheet>
    </div>
  );
}
