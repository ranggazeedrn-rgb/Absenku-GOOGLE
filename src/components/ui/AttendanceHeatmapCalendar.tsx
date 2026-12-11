import { useMemo } from 'react';
import { CalendarDays } from 'lucide-react';
import type { AttendanceRecord, Holiday } from '../../types/absenku.js';
import { formatMonthYearIndonesian } from '../../utils/attendanceLogic.js';

const DAY_HEADERS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function getStatusCellStyle(
  record?: AttendanceRecord,
  holiday?: Holiday,
  isWeekend?: boolean
): { bg: string; dot: string; label: string } {
  if (record) {
    switch (record.status) {
      case 'hadir':
        return {
          bg: 'bg-emerald-50 border-emerald-200 text-emerald-900 hover:bg-emerald-100',
          dot: 'bg-emerald-500',
          label: 'Hadir',
        };
      case 'terlambat':
        return {
          bg: 'bg-amber-50 border-amber-200 text-amber-900 hover:bg-amber-100',
          dot: 'bg-amber-500',
          label: 'Terlambat',
        };
      case 'izin':
      case 'sakit':
        return {
          bg: 'bg-sky-50 border-sky-200 text-sky-900 hover:bg-sky-100',
          dot: 'bg-sky-500',
          label: record.status === 'sakit' ? 'Sakit' : 'Izin',
        };
      case 'alpa':
        return {
          bg: 'bg-rose-50 border-rose-200 text-rose-900 hover:bg-rose-100',
          dot: 'bg-rose-500',
          label: 'Alpa',
        };
    }
  }

  if (holiday) {
    return {
      bg: 'bg-slate-100 border-slate-200 text-slate-600',
      dot: 'bg-slate-400',
      label: holiday.name,
    };
  }

  if (isWeekend) {
    return {
      bg: 'bg-slate-50/70 border-slate-100 text-slate-400',
      dot: 'bg-transparent',
      label: 'Akhir pekan',
    };
  }

  return {
    bg: 'bg-white border-slate-100 text-slate-500',
    dot: 'bg-transparent',
    label: 'Belum tercatat',
  };
}

export function AttendanceHeatmapCalendar({
  month,
  records,
  holidays,
  todayIso,
  onSelectRecord,
}: {
  month: string;
  records: AttendanceRecord[];
  holidays: Holiday[];
  todayIso: string;
  onSelectRecord: (record: AttendanceRecord) => void;
}) {
  const calendarData = useMemo(() => {
    const [yearStr, monthStr] = month.split('-');
    const year = Number(yearStr);
    const monthNum = Number(monthStr);
    if (!Number.isFinite(year) || !Number.isFinite(monthNum) || monthNum < 1 || monthNum > 12) {
      return { leadingBlanks: 0, days: [] as Array<{ iso: string; day: number; isWeekend: boolean }> };
    }

    const firstDayDate = new Date(Date.UTC(year, monthNum - 1, 1));
    // Convert Sunday (0) -> 6, Monday (1) -> 0 ... Saturday (6) -> 5
    const leadingBlanks = (firstDayDate.getUTCDay() + 6) % 7;
    const daysInMonth = new Date(Date.UTC(year, monthNum, 0)).getUTCDate();

    const days: Array<{ iso: string; day: number; isWeekend: boolean }> = [];
    for (let d = 1; d <= daysInMonth; d++) {
      const dow = new Date(Date.UTC(year, monthNum - 1, d)).getUTCDay();
      days.push({
        iso: `${year}-${pad2(monthNum)}-${pad2(d)}`,
        day: d,
        isWeekend: dow === 0 || dow === 6,
      });
    }
    return { leadingBlanks, days };
  }, [month]);

  const recordMap = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    for (const r of records) {
      map.set(r.date, r);
    }
    return map;
  }, [records]);

  const holidayMap = useMemo(() => {
    const map = new Map<string, Holiday>();
    for (const h of holidays) {
      map.set(h.date, h);
    }
    return map;
  }, [holidays]);

  return (
    <section
      aria-label="Kalender Heatmap Kehadiran"
      className="bg-white rounded-2xl p-4 sm:p-5 shadow-xs border border-slate-200/70 space-y-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-brand-50 text-brand-700 flex items-center justify-center shrink-0">
            <CalendarDays className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Kalender Kehadiran · {formatMonthYearIndonesian(month)}
            </h2>
            <p className="text-[11px] text-slate-500">
              Ketuk tanggal berwarna untuk melihat detail presensi harian
            </p>
          </div>
        </div>
      </div>

      {/* Weekday headers */}
      <div className="grid grid-cols-7 gap-1.5 text-center">
        {DAY_HEADERS.map((label, idx) => (
          <div
            key={label}
            className={`text-[11px] font-bold py-1 ${
              idx >= 5 ? 'text-slate-400' : 'text-slate-600'
            }`}
          >
            {label}
          </div>
        ))}
      </div>

      {/* Calendar grid */}
      <div className="grid grid-cols-7 gap-1.5">
        {Array.from({ length: calendarData.leadingBlanks }).map((_, idx) => (
          <div key={`blank-${idx}`} className="h-11 sm:h-12" aria-hidden="true" />
        ))}

        {calendarData.days.map(({ iso, day, isWeekend }) => {
          const rec = recordMap.get(iso);
          const hol = holidayMap.get(iso);
          const isToday = iso === todayIso;
          const style = getStatusCellStyle(rec, hol, isWeekend);

          const baseClass = `relative h-11 sm:h-12 rounded-xl border flex flex-col items-center justify-center gap-0.5 text-xs font-bold tabular-nums transition-colors ${
            style.bg
          } ${isToday ? 'ring-2 ring-brand-600 ring-offset-1' : ''}`;

          if (rec) {
            return (
              <button
                key={iso}
                type="button"
                onClick={() => onSelectRecord(rec)}
                title={`${iso} · ${style.label}${rec.checkInTime ? ` (${rec.checkInTime})` : ''}`}
                aria-label={`Tanggal ${day}, status ${style.label}`}
                className={`${baseClass} cursor-pointer focus:outline-none focus:ring-2 focus:ring-brand-600`}
              >
                <span>{day}</span>
                <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} aria-hidden="true" />
              </button>
            );
          }

          return (
            <div
              key={iso}
              title={hol ? `${iso} · Libur: ${hol.name}` : `${iso} · ${style.label}`}
              className={baseClass}
            >
              <span>{day}</span>
              {hol && <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} aria-hidden="true" />}
            </div>
          );
        })}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2 border-t border-slate-100 text-[11px] font-medium text-slate-600">
        {[
          { label: 'Hadir', color: 'bg-emerald-500' },
          { label: 'Terlambat', color: 'bg-amber-500' },
          { label: 'Izin / Sakit', color: 'bg-sky-500' },
          { label: 'Alpa', color: 'bg-rose-500' },
          { label: 'Libur', color: 'bg-slate-400' },
        ].map((item) => (
          <span key={item.label} className="inline-flex items-center gap-1.5">
            <span className={`w-2.5 h-2.5 rounded-full ${item.color}`} aria-hidden="true" />
            {item.label}
          </span>
        ))}
      </div>
    </section>
  );
}
