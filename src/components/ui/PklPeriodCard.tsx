import { CalendarDays, GraduationCap, Hourglass, School, Users } from 'lucide-react';
import type { SchoolSchedule, User } from '../../types/absenku.js';
import { formatIndonesianDate } from '../../utils/attendanceLogic.js';
import { calculatePklProgress } from '../../utils/pklEvaluation.js';
import {
  findSchoolScheduleForOrigin,
  getDaysBetween,
  getSchedulePeriodStatus,
  getWaveLabel,
  type SchedulePeriodStatus,
} from '../../utils/schoolSchedule.js';
import { StatusBadge } from './StatusBadge.js';

function statusBadge(status: SchedulePeriodStatus | null) {
  if (status === 'aktif') {
    return <StatusBadge status="aktif" customLabel="Sedang Aktif PKL" size="xs" />;
  }
  if (status === 'akan-datang') {
    return <StatusBadge status="akan-datang" customLabel="Menunggu Jadwal Masuk" size="xs" />;
  }
  if (status === 'selesai') {
    return <StatusBadge status="selesai" customLabel="Masa PKL Selesai" size="xs" />;
  }
  return <StatusBadge status="belum" customLabel="Jadwal Belum Diatur" size="xs" />;
}

export function PklPeriodCard({
  schoolName,
  schedule,
  fallbackStartDate,
  fallbackEndDate,
  todayIso,
  holidayDates = [],
  className = '',
}: {
  schoolName?: string;
  schedule?: SchoolSchedule;
  fallbackStartDate?: string;
  fallbackEndDate?: string;
  todayIso: string;
  holidayDates?: string[];
  className?: string;
}) {
  const startDate = schedule?.startDate ?? fallbackStartDate ?? '';
  const endDate = schedule?.endDate ?? fallbackEndDate ?? '';
  const status: SchedulePeriodStatus | null = schedule
    ? getSchedulePeriodStatus(schedule, todayIso)
    : startDate && endDate
      ? todayIso < startDate
        ? 'akan-datang'
        : todayIso > endDate
          ? 'selesai'
          : 'aktif'
      : null;

  const progress =
    startDate && endDate ? calculatePklProgress(startDate, endDate, todayIso, holidayDates) : null;
  const daysUntilStart = startDate ? Math.max(0, getDaysBetween(todayIso, startDate)) : 0;

  return (
    <section
      className={`bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-5 space-y-3.5 ${className}`}
      aria-label="Status periode PKL sekolah"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center shrink-0">
            <School className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-900">Periode PKL Sekolah</h2>
            <p className="text-xs text-slate-500 truncate">
              {schoolName || 'Asal sekolah belum diisi'}
            </p>
          </div>
        </div>
        {statusBadge(status)}
      </div>

      {startDate && endDate ? (
        <>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2.5">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 block">
                Tanggal Masuk
              </span>
              <span className="text-xs sm:text-sm font-bold text-slate-900 tabular-nums">
                {formatIndonesianDate(startDate)}
              </span>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2.5">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 block">
                Tanggal Selesai
              </span>
              <span className="text-xs sm:text-sm font-bold text-slate-900 tabular-nums">
                {formatIndonesianDate(endDate)}
              </span>
            </div>
          </div>

          {schedule && (
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-100 bg-brand-50 px-2 py-0.5 text-[10px] font-bold text-brand-700">
                <GraduationCap className="w-3 h-3" aria-hidden="true" />
                {getWaveLabel(schedule.wave, schedule.startDate)}
              </span>
            </div>
          )}

          {progress && progress.totalWorkingDays > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-600">
                <span>
                  Hari kerja ke-<strong className="text-slate-900">{progress.elapsedWorkingDays}</strong>{' '}
                  dari <strong className="text-slate-900">{progress.totalWorkingDays}</strong>
                </span>
                <span className="text-brand-700 tabular-nums">{progress.progressPercent}%</span>
              </div>
              <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    status === 'selesai' ? 'bg-emerald-600' : 'bg-brand-600'
                  }`}
                  style={{ width: `${progress.progressPercent}%` }}
                />
              </div>
              <p className="text-[11px] text-slate-500 tabular-nums">
                {status === 'selesai'
                  ? 'Seluruh hari kerja PKL telah terlewati.'
                  : `Sisa ${progress.remainingWorkingDays} hari kerja PKL.`}
              </p>
            </div>
          )}

          {status === 'akan-datang' && (
            <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2.5 flex items-start gap-2.5">
              <Hourglass className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
              <p className="text-xs text-amber-900 leading-relaxed">
                PKL dimulai <strong>{daysUntilStart} hari lagi</strong> pada{' '}
                {formatIndonesianDate(startDate)}. Absensi baru aktif saat tanggal masuk tiba.
              </p>
            </div>
          )}

          {!schedule && (
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Jadwal resmi sekolah belum diatur admin. Tanggal di atas mengikuti data penempatan
              PKL Anda.
            </p>
          )}
        </>
      ) : (
        <p className="text-xs text-slate-500 leading-relaxed">
          Admin belum mengatur jadwal masuk dan selesai PKL untuk sekolah ini.
        </p>
      )}
    </section>
  );
}

interface SchoolGroup {
  key: string;
  schoolName: string;
  schedule?: SchoolSchedule;
  studentCount: number;
  status: SchedulePeriodStatus | null;
}

export function SchoolPeriodOverviewCard({
  students,
  schedules,
  todayIso,
  className = '',
}: {
  students: User[];
  schedules: SchoolSchedule[];
  todayIso: string;
  className?: string;
}) {
  const groups = new Map<string, SchoolGroup>();
  for (const student of students) {
    const schedule = findSchoolScheduleForOrigin(student.schoolOrigin, schedules);
    const key = schedule?.id ?? student.schoolOrigin ?? 'unknown';
    const existing = groups.get(key);
    if (existing) {
      existing.studentCount += 1;
      continue;
    }
    groups.set(key, {
      key,
      schoolName: schedule?.schoolName ?? student.schoolOrigin ?? 'Sekolah belum diisi',
      schedule,
      studentCount: 1,
      status: schedule ? getSchedulePeriodStatus(schedule, todayIso) : null,
    });
  }
  const list = Array.from(groups.values()).sort((a, b) => {
    const rank = (status: SchedulePeriodStatus | null) =>
      status === 'aktif' ? 0 : status === 'akan-datang' ? 1 : status === 'selesai' ? 2 : 3;
    return rank(a.status) - rank(b.status) || a.schoolName.localeCompare(b.schoolName);
  });

  return (
    <section
      className={`bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-5 space-y-3 ${className}`}
      aria-label="Periode PKL sekolah bimbingan"
    >
      <div className="flex items-center gap-2.5">
        <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
          <CalendarDays className="w-5 h-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h2 className="text-sm sm:text-base font-bold text-slate-900">Periode PKL Sekolah</h2>
          <p className="text-xs text-slate-500">
            Ringkasan jadwal masuk &amp; selesai sekolah mahasiswa bimbingan
          </p>
        </div>
      </div>

      {list.length === 0 ? (
        <p className="text-xs text-slate-500">Belum ada mahasiswa bimbingan pada filter ini.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {list.map((group) => (
            <li key={group.key} className="py-2.5 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 truncate">{group.schoolName}</p>
                <p className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                  {group.schedule
                    ? `${formatIndonesianDate(group.schedule.startDate)} – ${formatIndonesianDate(group.schedule.endDate)}`
                    : 'Jadwal belum diatur admin'}
                </p>
                <p className="text-[11px] text-slate-500 inline-flex items-center gap-1 mt-0.5">
                  <Users className="w-3 h-3" aria-hidden="true" />
                  {group.studentCount} mahasiswa
                  {group.schedule ? ` · Gelombang ${group.schedule.wave}` : ''}
                </p>
              </div>
              <div className="shrink-0 pt-0.5">{statusBadge(group.status)}</div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
