import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Bell,
  BellRing,
  Building2,
  CalendarRange,
  CheckCircle2,
  Clock,
  FileDown,
  QrCode,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.js';
import {
  formatIndonesianDate,
  getStudentLocationName,
  getWibTimeParts,
  summarizeAttendanceByStatus,
} from '../../utils/attendanceLogic.js';
import { calculatePklProgress, scoreToGrade } from '../../utils/pklEvaluation.js';
import { exportEvaluationPdf } from '../../utils/reportExport.js';
import { findSchoolScheduleForOrigin, getSchedulePeriodStatus } from '../../utils/schoolSchedule.js';
import { AvatarMenu } from '../../components/layout/TopHeader.js';
import { BrandLogo } from '../../components/ui/BrandLogo.js';
import { UniformTodayCard } from '../../components/ui/UniformTodayCard.js';
import { PklPeriodCard } from '../../components/ui/PklPeriodCard.js';

export function SiswaBeranda({
  onOpenNotifications,
  onOpenProfile,
  onOpenAbsenSheet,
}: {
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
  onOpenAbsenSheet?: () => void;
}) {
  const {
    currentUser,
    users,
    locations,
    cohorts,
    placements,
    holidays,
    attendance,
    leaves,
    evaluations,
    notifications,
    schoolSchedules,
    dailyUniforms,
    settings,
    todayIso,
    showToast,
    synchronizedClock,
    clockOffsetMs,
    isClockSynchronized,
  } = useApp();
  const wib = synchronizedClock;

  const unreadCount = notifications.filter(
    (n) => n.userId === currentUser?.id && !n.read
  ).length;

  const todayRecord = useMemo(
    () => attendance.find((a) => a.studentId === currentUser?.id && a.date === todayIso),
    [attendance, currentUser?.id, todayIso]
  );

  const todayLeave = useMemo(
    () =>
      leaves.find(
        (l) =>
          l.studentId === currentUser?.id &&
          todayIso >= l.startDate &&
          todayIso <= l.endDate &&
          (l.status === 'disetujui' || l.status === 'menunggu')
      ),
    [leaves, currentUser?.id, todayIso]
  );

  const mySchoolSchedule = useMemo(
    () => findSchoolScheduleForOrigin(currentUser?.schoolOrigin, schoolSchedules),
    [currentUser?.schoolOrigin, schoolSchedules]
  );

  const pklPeriodStatus = useMemo(
    () => (mySchoolSchedule ? getSchedulePeriodStatus(mySchoolSchedule, todayIso) : null),
    [mySchoolSchedule, todayIso]
  );

  const attendanceNudge = useMemo(() => {
    if (todayLeave) {
      return {
        type: 'leave' as const,
        tone: 'bg-sky-50 border-sky-200 text-sky-900',
        badgeTone: 'bg-sky-100 text-sky-800',
        badge: todayLeave.type.toUpperCase(),
        Icon: CalendarRange,
        title: `Pengajuan ${todayLeave.type.toUpperCase()} Hari Ini`,
        message: `Status kehadiran Anda hari ini terdata sebagai ${todayLeave.type}. ${
          todayLeave.status === 'menunggu'
            ? 'Menunggu persetujuan pembimbing lapangan.'
            : 'Telah disetujui oleh pembimbing.'
        }`,
        canAbsen: false,
      };
    }

    if (!todayRecord || (!todayRecord.checkInTime && todayRecord.status === 'alpa')) {
      const isLateWindow = wib.hours > 8 || (wib.hours === 8 && wib.minutes > 15);
      return {
        type: 'check_in_needed' as const,
        tone: isLateWindow
          ? 'bg-rose-50/90 border-rose-200/90 text-rose-950'
          : 'bg-amber-50/90 border-amber-200/90 text-amber-950',
        badgeTone: isLateWindow ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800',
        badge: isLateWindow ? 'Terlambat' : 'Belum Presensi Masuk',
        Icon: isLateWindow ? AlertTriangle : BellRing,
        title: isLateWindow
          ? 'Peringatan: Presensi Masuk Hari Ini'
          : 'Pengingat: Presensi Masuk Hari Ini',
        message: isLateWindow
          ? `Pukul ${wib.hmFormatted} WIB. Batas waktu toleransi kehadiran (08:15 WIB) telah terlewati. Segera scan QR unit kerja untuk mencatat presensi!`
          : `Pukul ${wib.hmFormatted} WIB. Lakukan presensi masuk sebelum 08:15 WIB di unit kerja Anda agar tercatat hadir tepat waktu.`,
        canAbsen: true,
        actionLabel: 'Presensi Masuk Sekarang',
      };
    }

    if (todayRecord.checkInTime && !todayRecord.checkOutTime) {
      const isAfterWork = wib.hours >= 16;
      return {
        type: 'check_out_needed' as const,
        tone: isAfterWork
          ? 'bg-brand-50/90 border-brand-200/90 text-brand-950'
          : 'bg-slate-50 border-slate-200/90 text-slate-900',
        badgeTone: isAfterWork ? 'bg-brand-100 text-brand-800' : 'bg-slate-200 text-slate-800',
        badge: isAfterWork ? 'Waktunya Pulang' : 'Tercatat Masuk',
        Icon: isAfterWork ? BellRing : Clock,
        title: isAfterWork
          ? 'Pengingat: Presensi Pulang'
          : 'Presensi Masuk Berhasil',
        message: isAfterWork
          ? `Masuk pukul ${todayRecord.checkInTime} WIB (${todayRecord.status}). Jam operasional selesai (16:00 WIB), silakan scan QR untuk presensi pulang.`
          : `Masuk tercatat pukul ${todayRecord.checkInTime} WIB (${todayRecord.status}). Presensi pulang dibuka mulai pukul 16:00 WIB.`,
        canAbsen: isAfterWork,
        actionLabel: isAfterWork ? 'Presensi Pulang Sekarang' : undefined,
      };
    }

    return {
      type: 'completed' as const,
      tone: 'bg-emerald-50/90 border-emerald-200/90 text-emerald-950',
      badgeTone: 'bg-emerald-100 text-emerald-800',
      badge: 'Presensi Selesai',
      Icon: CheckCircle2,
      title: 'Presensi Hari Ini Selesai',
      message: `Masuk: ${todayRecord.checkInTime} WIB · Pulang: ${todayRecord.checkOutTime} WIB. Terima kasih atas dedikasi dan kinerja Anda hari ini!`,
      canAbsen: false,
    };
  }, [todayLeave, todayRecord, wib.hours, wib.minutes, wib.hmFormatted]);

  const pklContext = useMemo(() => {
    if (!currentUser) return null;
    const placement = placements.find((p) => p.studentId === currentUser.id);
    const cohort =
      cohorts.find((c) => c.id === currentUser.cohortId) ??
      cohorts.find((c) => c.status === 'aktif') ??
      cohorts[0];

    const startDate = placement?.startDate ?? cohort?.startDate ?? '';
    const endDate = placement?.endDate ?? cohort?.endDate ?? '';
    const holidayDates = holidays.map((h) => h.date);
    const progress =
      startDate && endDate
        ? calculatePklProgress(startDate, endDate, todayIso, holidayDates)
        : null;

    const myEval = evaluations.find(
      (ev) => ev.studentId === currentUser.id && ev.status === 'final'
    );
    const myAttendance = attendance.filter((a) => a.studentId === currentUser.id);
    const attRate = summarizeAttendanceByStatus(myAttendance).attendanceRate;
    const supervisor = users.find((u) => u.id === currentUser.pembimbingId);
    const unitName = getStudentLocationName(currentUser, locations);

    return {
      cohortName: cohort?.name ?? 'Angkatan PKL Aktif',
      startDate,
      endDate,
      progress,
      evaluation: myEval,
      attRate,
      supervisorName: supervisor?.name ?? 'Pembimbing Lapangan',
      unitName,
    };
  }, [currentUser, placements, cohorts, holidays, evaluations, attendance, users, locations, todayIso]);

  const handleDownloadEvaluationPdf = () => {
    if (!currentUser || !pklContext?.evaluation) return;
    exportEvaluationPdf({
      student: currentUser,
      supervisorName: pklContext.supervisorName,
      unitName: pklContext.unitName,
      cohortName: pklContext.cohortName,
      evaluation: pklContext.evaluation,
      attendanceRate: pklContext.attRate,
    });
    showToast('Lembar Penilaian Akhir PKL (PDF) berhasil diunduh.');
  };

  return (
    <div className="min-h-dvh flex flex-col justify-between pb-floating-nav">
      {/* Top bar: BrandLogo on mobile left, bell icon and avatar on right */}
      <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 pt-4 flex items-center justify-between lg:justify-end gap-3">
        <div className="lg:hidden shrink-0">
          <BrandLogo variant="full" size="sm" showTagline />
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenNotifications}
            aria-label={
              unreadCount > 0
                ? `Notifikasi (${unreadCount} belum dibaca)`
                : 'Notifikasi'
            }
            className="relative min-w-[48px] min-h-[48px] rounded-full flex items-center justify-center text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 transition-colors focus-visible:outline-2 focus-visible:outline-brand-600"
          >
            <Bell className="w-5 h-5" />
            {unreadCount > 0 && (
              <span className="absolute top-2.5 right-2.5 min-w-[18px] h-[18px] px-1 rounded-full bg-brand-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                {unreadCount}
              </span>
            )}
          </button>
          <AvatarMenu onOpenProfile={onOpenProfile} compact />
        </div>
      </div>

      {/* Center: Large ticking WIB digital clock + full Indonesian date */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-6 space-y-6">
        <div className="text-center select-none">
          <div className="flex items-baseline justify-center gap-1 sm:gap-2">
            <span
              data-testid="siswa-clock"
              className="tabular-nums font-extrabold tracking-tight text-slate-900 text-[clamp(2.75rem,10vw,5.5rem)] leading-none"
            >
              {synchronizedClock.timeFormatted}
            </span>
            <span
              data-testid="siswa-millis"
              className="tabular-nums font-mono font-bold text-brand-600 text-[clamp(1.25rem,4vw,2.25rem)] leading-none select-none"
              title="Presisi sinkronisasi milidetik"
            >
              .{synchronizedClock.millisFormatted}
            </span>
          </div>

          <div className="mt-2.5 flex items-center justify-center gap-2 flex-wrap">
            <span className="text-xs sm:text-sm font-bold tracking-wider text-slate-700 uppercase">
              WIB (UTC+7)
            </span>
            <span
              data-testid="clock-sync-badge"
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200/80 text-emerald-800 text-[11px] font-bold select-none"
              title={`Waktu terverifikasi server kampus (Offset: ${clockOffsetMs}ms)`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 -ml-3" />
              <span>{isClockSynchronized ? `Sinkron Server ±${Math.abs(clockOffsetMs)}ms` : 'Menghubungkan Jam Server...'}</span>
            </span>
          </div>

          <p
            data-testid="siswa-date"
            className="mt-3 text-base sm:text-xl font-medium text-slate-600"
          >
            {synchronizedClock.fullDateIndonesian}
          </p>
        </div>

        {/* Attendance Reminder / Status Card */}
        {attendanceNudge && pklPeriodStatus !== 'akan-datang' && (
          <section
            aria-label="Pengingat dan status presensi hari ini"
            className={`w-full max-w-xl rounded-2xl border p-4 shadow-xs transition-colors ${attendanceNudge.tone}`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-white/80 shadow-2xs flex items-center justify-center shrink-0 mt-0.5">
                  <attendanceNudge.Icon className="w-5 h-5 text-current" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-sm font-bold truncate">{attendanceNudge.title}</h2>
                    {attendanceNudge.badge && (
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${attendanceNudge.badgeTone}`}>
                        {attendanceNudge.badge}
                      </span>
                    )}
                  </div>
                  <p className="text-xs leading-relaxed mt-1 opacity-90">{attendanceNudge.message}</p>
                </div>
              </div>
            </div>

            {attendanceNudge.canAbsen && attendanceNudge.actionLabel && onOpenAbsenSheet && (
              <div className="mt-3 pt-3 border-t border-black/5 flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onOpenAbsenSheet}
                  className="min-h-[38px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-2 shadow-xs transition-colors interactive-press"
                >
                  <QrCode className="w-4 h-4" />
                  <span>{attendanceNudge.actionLabel}</span>
                </button>
              </div>
            )}
          </section>
        )}

        {/* Uniform & PKL period widgets */}
        <div className="w-full max-w-xl space-y-3">
          <UniformTodayCard
            uniforms={dailyUniforms}
            todayIso={todayIso}
            breakStart={settings.breakStart}
            breakEnd={settings.breakEnd}
            workRules={settings.workRules}
          />
          <PklPeriodCard
            schoolName={currentUser?.schoolOrigin}
            schedule={mySchoolSchedule}
            fallbackStartDate={pklContext?.startDate}
            fallbackEndDate={pklContext?.endDate}
            todayIso={todayIso}
            holidayDates={holidays.map((holiday) => holiday.date)}
          />
        </div>

        {/* Compact PKL Progress & Final Evaluation Cards */}
        {pklContext && (
          <div className="w-full max-w-xl space-y-3">
            {pklContext.progress && pklContext.progress.totalWorkingDays > 0 && !mySchoolSchedule && (
              <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                    <CalendarRange className="w-4 h-4 text-brand-600 shrink-0" />
                    <span>Progres Masa PKL</span>
                  </div>
                  <span className="text-xs font-extrabold text-brand-700 tabular-nums">
                    {pklContext.progress.progressPercent}%
                  </span>
                </div>

                <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full bg-brand-600 rounded-full transition-[width] duration-500"
                    style={{ width: `${pklContext.progress.progressPercent}%` }}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-slate-600 tabular-nums">
                  <span>
                    Hari ke-<strong>{pklContext.progress.elapsedWorkingDays}</strong> dari{' '}
                    <strong>{pklContext.progress.totalWorkingDays}</strong> hari kerja
                  </span>
                  <span className="text-slate-500">
                    {pklContext.progress.isCompleted
                      ? 'Masa PKL selesai'
                      : `Sisa ${pklContext.progress.remainingWorkingDays} hari kerja`}
                  </span>
                </div>

                <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 truncate">
                    <Building2 className="w-3.5 h-3.5 text-brand-600 shrink-0" />
                    {pklContext.unitName}
                  </span>
                  {pklContext.startDate && pklContext.endDate && (
                    <span className="tabular-nums">
                      {formatIndonesianDate(pklContext.startDate, true)} –{' '}
                      {formatIndonesianDate(pklContext.endDate, true)}
                    </span>
                  )}
                </div>
              </section>
            )}

            {pklContext.evaluation && (
              <section className="bg-white rounded-2xl border border-emerald-200/80 shadow-xs p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                      <Award className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">Nilai Akhir PKL Terbit</h2>
                      <p className="text-xs text-slate-500">
                        Dinilai oleh {pklContext.supervisorName}
                      </p>
                    </div>
                  </div>
                  <div className="text-right tabular-nums">
                    <span className="text-2xl font-extrabold text-brand-700 leading-none block">
                      {pklContext.evaluation.finalScore.toFixed(1)}
                    </span>
                    <span className="text-[11px] font-bold text-emerald-700">
                      Predikat {pklContext.evaluation.grade} ·{' '}
                      {scoreToGrade(pklContext.evaluation.finalScore).predicate}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-2 text-center">
                  {[
                    { label: 'Disiplin', val: pklContext.evaluation.disciplineScore },
                    { label: 'Sikap', val: pklContext.evaluation.attitudeScore },
                    { label: 'Kinerja', val: pklContext.evaluation.performanceScore },
                    { label: 'Laporan', val: pklContext.evaluation.reportScore },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="rounded-xl bg-slate-50 border border-slate-200/70 py-2 px-1"
                    >
                      <span className="text-[10px] font-medium text-slate-500 block">
                        {item.label}
                      </span>
                      <span className="text-sm font-extrabold text-slate-900 tabular-nums">
                        {item.val}
                      </span>
                    </div>
                  ))}
                </div>

                {pklContext.evaluation.notes && (
                  <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 rounded-xl px-3 py-2">
                    &ldquo;{pklContext.evaluation.notes}&rdquo;
                  </p>
                )}

                <button
                  type="button"
                  onClick={handleDownloadEvaluationPdf}
                  className="w-full min-h-[42px] rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <FileDown className="w-4 h-4" />
                  <span>Unduh Lembar Nilai PKL (PDF)</span>
                </button>
              </section>
            )}
          </div>
        )}
      </main>

      <div aria-hidden="true" className="h-4" />
    </div>
  );
}
