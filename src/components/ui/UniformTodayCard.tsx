import { useState } from 'react';
import { CheckCircle2, ChevronDown, Coffee, Shirt } from 'lucide-react';
import type { DailyUniform } from '../../types/absenku.js';
import { formatIndonesianDateWithDay } from '../../utils/attendanceLogic.js';
import { getUniformDayInfo, sortUniforms } from '../../utils/schoolSchedule.js';

export function UniformTodayCard({
  uniforms,
  todayIso,
  breakStart = '12:00',
  breakEnd = '13:00',
  workRules = [],
  className = '',
}: {
  uniforms: DailyUniform[];
  todayIso: string;
  breakStart?: string;
  breakEnd?: string;
  workRules?: string[];
  className?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const info = getUniformDayInfo(uniforms, todayIso);
  const weekly = sortUniforms(uniforms);

  const activeUniform = info.uniform;
  const highlightTone = info.isWeekend
    ? 'bg-slate-50 border-slate-200'
    : activeUniform
      ? 'bg-brand-50/70 border-brand-200'
      : 'bg-amber-50/70 border-amber-200';

  return (
    <section
      className={`bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-5 space-y-3.5 ${className}`}
      aria-label="Informasi seragam hari ini"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center shrink-0">
            <Shirt className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-900">Seragam Hari Ini</h2>
            <p className="text-xs text-slate-500 truncate">{formatIndonesianDateWithDay(todayIso)}</p>
          </div>
        </div>
        <span
          className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[10px] font-bold whitespace-nowrap ${
            info.isWeekend
              ? 'bg-slate-100 text-slate-700 border-slate-200'
              : 'bg-brand-600 text-white border-brand-600'
          }`}
        >
          {info.isWeekend ? 'Akhir Pekan' : info.dayLabel}
        </span>
      </div>

      <div className={`rounded-xl border px-3.5 py-3 ${highlightTone}`}>
        {info.isWeekend ? (
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            Tidak ada ketentuan seragam PKL pada hari Sabtu/Minggu. Selamat beristirahat.
          </p>
        ) : activeUniform ? (
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-brand-800">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              Wajib dipakai hari ini
            </span>
            <p className="text-sm sm:text-[15px] font-semibold text-slate-900 leading-relaxed">
              {activeUniform.uniform}
            </p>
            {activeUniform.notes && (
              <p className="text-[11px] text-slate-600 leading-relaxed">{activeUniform.notes}</p>
            )}
          </div>
        ) : (
          <p className="text-xs sm:text-sm text-amber-900 leading-relaxed">
            Ketentuan seragam untuk {info.dayLabel} belum diatur. Konfirmasi ke pembimbing atau
            admin PKL.
          </p>
        )}
      </div>

      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={expanded}
        aria-controls="jadwal-seragam-mingguan"
        className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center justify-between gap-2 transition-colors"
      >
        <span>Lihat Jadwal Seragam Seminggu &amp; Tata Tertib</span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {expanded && (
        <div id="jadwal-seragam-mingguan" className="space-y-3">
          <ul className="rounded-xl border border-slate-200/80 divide-y divide-slate-100 overflow-hidden">
            {weekly.length === 0 ? (
              <li className="px-3.5 py-3 text-xs text-slate-500">
                Belum ada jadwal seragam mingguan yang diatur admin.
              </li>
            ) : (
              weekly.map((item) => {
                const isToday = !info.isWeekend && item.dayOfWeek === info.dayOfWeek;
                return (
                  <li
                    key={item.id || item.dayOfWeek}
                    className={`px-3.5 py-2.5 flex items-start gap-3 ${
                      isToday ? 'bg-brand-50/60' : 'bg-white'
                    }`}
                  >
                    <span
                      className={`mt-0.5 inline-flex w-16 shrink-0 justify-center rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                        isToday ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {item.label}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs text-slate-800 leading-relaxed">{item.uniform}</p>
                      {item.notes && (
                        <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                          {item.notes}
                        </p>
                      )}
                    </div>
                  </li>
                );
              })
            )}
          </ul>

          <div className="rounded-xl border border-sky-200/80 bg-sky-50/70 px-3.5 py-2.5 flex items-center gap-2.5">
            <Coffee className="w-4 h-4 text-sky-700 shrink-0" aria-hidden="true" />
            <p className="text-xs text-sky-900">
              Jam istirahat <strong className="tabular-nums">{breakStart} – {breakEnd} WIB</strong>
            </p>
          </div>

          {workRules.length > 0 && (
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-3 space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                Tata Tertib Kampus
              </p>
              <ul className="space-y-1.5">
                {workRules.map((rule) => (
                  <li key={rule} className="flex items-start gap-2 text-xs text-slate-700 leading-relaxed">
                    <CheckCircle2
                      className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
