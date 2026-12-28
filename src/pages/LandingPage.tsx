import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarRange,
  ChevronDown,
  ClipboardCheck,
  NotebookPen,
  QrCode,
  Shirt,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useApp } from '../context/AppContext.js';
import {
  INITIAL_DAILY_UNIFORMS,
  INITIAL_SCHOOL_SCHEDULES,
  INITIAL_SETTINGS,
} from '../data/mockData.js';
import type { DailyUniform, SchoolSchedule } from '../types/absenku.js';
import {
  getSchedulePeriodStatus,
  getUniformDayInfo,
  getWaveLabel,
  sortUniforms,
} from '../utils/schoolSchedule.js';
import { BrandLogo } from '../components/ui/BrandLogo.js';
import { CampusBuildingVector } from '../components/ui/CampusBuildingVector.js';
import { SMOOTH_EASE } from '../components/ui/MotionPrimitives.js';

interface LandingPageProps {
  onNavigateToLogin: () => void;
}

interface PublicWorkHours {
  defaultWorkStart: string;
  defaultWorkEnd: string;
  breakStart: string;
  breakEnd: string;
  workRules: string[];
}

const SHORT_MONTHS_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

function formatCompactIndoDate(dateIso: string): string {
  const parts = dateIso.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateIso;
  const [year, month, day] = parts;
  const monthLabel = SHORT_MONTHS_ID[month - 1] ?? '';
  return `${day} ${monthLabel} ${year}`;
}

const FEATURES = [
  {
    title: 'Presensi QR & Geofence',
    description:
      'Check-in dan check-out tervalidasi radius lokasi kampus serta pemindaian kode QR unit kerja.',
    Icon: QrCode,
  },
  {
    title: 'Jurnal Harian',
    description:
      'Pencatatan log aktivitas praktik kerja harian lengkap dengan durasi dan persetujuan pembimbing.',
    Icon: NotebookPen,
  },
  {
    title: 'Monitoring & Penilaian',
    description:
      'Rekap kehadiran, jurnal, dan evaluasi PKL dipantau pembimbing maupun admin secara langsung.',
    Icon: ClipboardCheck,
  },
];

export function LandingPage({ onNavigateToLogin }: LandingPageProps) {
  const {
    schoolSchedules: ctxSchedules,
    dailyUniforms: ctxUniforms,
    settings: ctxSettings,
    todayIso: ctxTodayIso,
  } = useApp();

  const [publicInfo, setPublicInfo] = useState<{
    todayIso?: string;
    schoolSchedules?: SchoolSchedule[];
    dailyUniforms?: DailyUniform[];
    workHours?: PublicWorkHours;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/public/landing-info')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data && typeof data === 'object') {
          setPublicInfo(data);
        }
      })
      .catch(() => {
        // Fallback to static INITIAL_* defaults seamlessly
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const schedules = useMemo<SchoolSchedule[]>(() => {
    const source =
      ctxSchedules.length > 0
        ? ctxSchedules
        : publicInfo?.schoolSchedules && publicInfo.schoolSchedules.length > 0
        ? publicInfo.schoolSchedules
        : INITIAL_SCHOOL_SCHEDULES;
    return source
      .filter((s) => s.status !== 'arsip')
      .sort((a, b) => a.wave - b.wave || a.schoolName.localeCompare(b.schoolName, 'id'));
  }, [ctxSchedules, publicInfo?.schoolSchedules]);

  const uniforms = useMemo<DailyUniform[]>(() => {
    const source =
      ctxUniforms.length > 0
        ? ctxUniforms
        : publicInfo?.dailyUniforms && publicInfo.dailyUniforms.length > 0
        ? publicInfo.dailyUniforms
        : INITIAL_DAILY_UNIFORMS;
    return sortUniforms(source);
  }, [ctxUniforms, publicInfo?.dailyUniforms]);

  const workHours = useMemo<PublicWorkHours>(() => {
    if (ctxSchedules.length > 0 || ctxUniforms.length > 0) {
      return {
        defaultWorkStart: ctxSettings.defaultWorkStart,
        defaultWorkEnd: ctxSettings.defaultWorkEnd,
        breakStart: ctxSettings.breakStart ?? INITIAL_SETTINGS.breakStart ?? '12:00',
        breakEnd: ctxSettings.breakEnd ?? INITIAL_SETTINGS.breakEnd ?? '13:00',
        workRules:
          ctxSettings.workRules && ctxSettings.workRules.length > 0
            ? ctxSettings.workRules
            : INITIAL_SETTINGS.workRules ?? [],
      };
    }
    return (
      publicInfo?.workHours ?? {
        defaultWorkStart: INITIAL_SETTINGS.defaultWorkStart,
        defaultWorkEnd: INITIAL_SETTINGS.defaultWorkEnd,
        breakStart: INITIAL_SETTINGS.breakStart ?? '12:00',
        breakEnd: INITIAL_SETTINGS.breakEnd ?? '13:00',
        workRules: INITIAL_SETTINGS.workRules ?? [],
      }
    );
  }, [ctxSchedules.length, ctxUniforms.length, ctxSettings, publicInfo?.workHours]);

  const effectiveTodayIso = publicInfo?.todayIso ?? ctxTodayIso;

  const [selectedSchoolId, setSelectedSchoolId] = useState<string>(() => schedules[0]?.id ?? 'sch-1');
  const [showAllUniforms, setShowAllUniforms] = useState(false);

  const selectedSchedule = useMemo(
    () => schedules.find((s) => s.id === selectedSchoolId) ?? schedules[0],
    [schedules, selectedSchoolId]
  );

  const scheduleStatus = useMemo(
    () => (selectedSchedule ? getSchedulePeriodStatus(selectedSchedule, effectiveTodayIso) : 'aktif'),
    [selectedSchedule, effectiveTodayIso]
  );

  const todayUniformInfo = useMemo(() => {
    const info = getUniformDayInfo(uniforms, effectiveTodayIso);
    if (info.isWeekend) {
      const mondayUniform = uniforms.find((u) => u.dayOfWeek === 1) ?? uniforms[0];
      return {
        dayLabel: 'Senin',
        isWeekendFallback: true,
        uniformText:
          mondayUniform?.uniform ??
          'Kemeja putih, dasi hitam, celana/rok kain hitam (non-jeans), kerudung hitam (perempuan).',
      };
    }
    return {
      dayLabel: info.dayLabel || 'Senin',
      isWeekendFallback: false,
      uniformText:
        info.uniform?.uniform ??
        'Kemeja putih, dasi hitam, celana/rok kain hitam (non-jeans), kerudung hitam (perempuan).',
    };
  }, [uniforms, effectiveTodayIso]);

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div id="beranda" className="min-h-dvh flex flex-col bg-white text-[#09090B]">
      {/* Framed Hero Canvas */}
      <div className="px-3 pt-3 sm:px-5 sm:pt-5">
        <section className="relative overflow-hidden rounded-2xl sm:rounded-[28px] border border-[#E4E4E7] bg-white">
          {/* Geometric accent: faint concentric rings anchored top-right */}
          <div
            aria-hidden="true"
            className="pointer-events-none select-none absolute -top-28 -right-28 h-80 w-80 rounded-full border border-[#047857]/10"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none select-none absolute -top-14 -right-14 h-44 w-44 rounded-full border border-[#047857]/[0.08]"
          />

          {/* Architectural Campus Vector Backdrop */}
          <div
            aria-hidden="true"
            className="pointer-events-none select-none absolute inset-x-0 top-16 h-[300px] opacity-20 sm:top-auto sm:bottom-0 sm:h-[72%] sm:opacity-30"
            style={{
              maskImage:
                'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.6) 35%, rgba(0,0,0,1) 85%, transparent 100%)',
              WebkitMaskImage:
                'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.6) 35%, rgba(0,0,0,1) 85%, transparent 100%)',
            }}
          >
            <CampusBuildingVector
              ariaHidden
              variant="desktop"
              preserveAspectRatio="xMidYMax slice"
              className="hidden sm:block w-full h-full"
            />
            <CampusBuildingVector
              ariaHidden
              variant="mobile"
              preserveAspectRatio="xMidYMax meet"
              className="sm:hidden w-full h-full"
            />
          </div>

          {/* Legibility wash so the vector never fights the copy */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_42%,rgba(255,255,255,0.92)_0%,rgba(255,255,255,0.45)_60%,transparent_100%)]"
          />

          {/* Foreground Content */}
          <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-8 pt-4 sm:pt-6 pb-6 sm:pb-10">
            {/* Navbar: logo, quiet section links, ghost sign-in */}
            <header className="flex items-center justify-between gap-3">
              <a
                href="#beranda"
                onClick={(e) => {
                  e.preventDefault();
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="inline-flex items-center shrink-0 focus-visible:outline-2 focus-visible:outline-[#047857] rounded-xl"
              >
                <BrandLogo variant="full" size="sm" showTagline />
              </a>

              <nav
                aria-label="Navigasi halaman utama"
                className="hidden lg:flex items-center gap-7"
              >
                {[
                  { label: 'Beranda', id: 'beranda' },
                  { label: 'Fitur', id: 'fitur' },
                  { label: 'Jadwal', id: 'jadwal' },
                ].map((navItem) => (
                  <a
                    key={navItem.id}
                    href={`#${navItem.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      scrollToSection(navItem.id);
                    }}
                    className="text-[13px] font-medium text-[#52525B] hover:text-[#09090B] transition-colors"
                  >
                    {navItem.label}
                  </a>
                ))}
              </nav>

              <button
                type="button"
                onClick={onNavigateToLogin}
                className="min-h-[44px] shrink-0 whitespace-nowrap rounded-full border border-[#E4E4E7] bg-white/80 px-5 text-[13px] font-semibold text-[#3F3F46] transition-colors hover:border-[#047857]/40 hover:bg-[#ECFDF5]/60 hover:text-[#047857] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857] interactive-press"
              >
                Masuk
              </button>
            </header>

            {/* Hero Statement */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.42, ease: SMOOTH_EASE }}
              className="mt-10 sm:mt-14 lg:mt-16 text-center max-w-3xl mx-auto space-y-5"
            >
              {/* Clean role badge */}
              <div className="inline-flex items-center rounded-full border border-[#D1FAE5] bg-[#ECFDF5]/70 px-4 py-1.5">
                <span className="text-[12.5px] font-medium text-[#047857]">
                  Untuk Siswa PKL, Dosen Pembimbing &amp; Admin
                </span>
              </div>

              <h1 className="mx-auto max-w-[26ch] text-[clamp(1.875rem,4.2vw,3.125rem)] font-semibold leading-[1.15] tracking-[-0.02em] text-balance text-[#09090B]">
                Kehadiran, jurnal, dan izin PKL dalam satu portal kampus
              </h1>

              <p className="mx-auto max-w-[58ch] text-[15px] sm:text-base text-[#52525B] leading-relaxed">
                Pantau presensi berbasis lokasi, laporan harian, dan jadwal gelombang PKL secara terpadu.
              </p>

              <div className="pt-1 flex justify-center">
                <button
                  type="button"
                  onClick={onNavigateToLogin}
                  className="w-full sm:w-auto min-h-[46px] px-6 rounded-full bg-[#047857] hover:bg-[#065f46] text-white text-[15px] font-semibold inline-flex items-center justify-center gap-2 shadow-[0_12px_28px_-14px_rgba(4,120,87,0.5)] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857] interactive-press"
                >
                  <span>Masuk ke Portal PKL</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </motion.div>

            {/* Quick-Check Card: schedules & uniform, compact blocks */}
            <motion.div
              id="jadwal"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.08, ease: SMOOTH_EASE }}
              className="mt-10 sm:mt-14 rounded-2xl bg-white border border-[#E4E4E7] p-4 sm:p-5 shadow-[0_16px_36px_-24px_rgba(9,9,11,0.25)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 pb-3 mb-3 border-b border-[#E4E4E7]">
                <div className="flex min-w-0 items-center gap-2">
                  <CalendarRange className="w-4 h-4 text-[#047857] shrink-0" aria-hidden="true" />
                  <h2 className="text-sm font-semibold text-[#09090B]">
                    Cek Jadwal PKL &amp; Seragam Hari Ini
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAllUniforms((prev) => !prev)}
                  aria-expanded={showAllUniforms}
                  className="ml-auto shrink-0 inline-flex items-center gap-1.5 py-2 rounded-md text-[13px] font-semibold text-[#047857] hover:text-[#065f46] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857]"
                >
                  <span>Lihat Aturan Seragam</span>
                  <ChevronDown
                    className={`w-4 h-4 transition-transform duration-200 ${
                      showAllUniforms ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-stretch">
                {/* Asal Sekolah Dropdown */}
                <div className="lg:col-span-4 rounded-xl bg-[#F6F8F7]/70 border border-[#E4E4E7] px-3.5 py-2 flex flex-col justify-center">
                  <label
                    htmlFor="landing-school-select"
                    className="text-[12px] font-medium text-[#52525B] mb-0.5"
                  >
                    Asal sekolah
                  </label>
                  <select
                    id="landing-school-select"
                    value={selectedSchedule?.id ?? ''}
                    onChange={(e) => setSelectedSchoolId(e.target.value)}
                    className="w-full bg-transparent text-sm font-semibold text-[#09090B] focus:outline-none cursor-pointer"
                  >
                    {schedules.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.schoolName}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Gelombang & Periode */}
                <div className="lg:col-span-3 rounded-xl bg-[#F6F8F7]/70 border border-[#E4E4E7] px-3.5 py-2 flex flex-col justify-center">
                  <div className="flex items-center justify-between gap-2 mb-0.5">
                    <span className="text-[12px] font-medium text-[#52525B]">
                      {selectedSchedule
                        ? getWaveLabel(selectedSchedule.wave, selectedSchedule.startDate)
                        : 'Gelombang 1'}
                    </span>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                        scheduleStatus === 'aktif'
                          ? 'bg-[#ECFDF5] text-[#047857]'
                          : scheduleStatus === 'akan-datang'
                          ? 'bg-amber-50 text-amber-800'
                          : 'bg-zinc-200 text-[#52525B]'
                      }`}
                    >
                      {scheduleStatus === 'aktif'
                        ? 'Aktif'
                        : scheduleStatus === 'akan-datang'
                        ? 'Akan datang'
                        : 'Selesai'}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-[#09090B] tabular-nums">
                    {selectedSchedule
                      ? `${formatCompactIndoDate(selectedSchedule.startDate)} – ${formatCompactIndoDate(
                          selectedSchedule.endDate
                        )}`
                      : '7 Des 2026 – 7 Apr 2027'}
                  </p>
                </div>

                {/* Seragam Hari Ini */}
                <div className="lg:col-span-3 rounded-xl bg-[#ECFDF5]/60 border border-[#D1FAE5] px-3.5 py-2 flex flex-col justify-center">
                  <div className="flex items-center gap-1.5 mb-0.5">
                    <Shirt className="w-3.5 h-3.5 text-[#047857] shrink-0" aria-hidden="true" />
                    <span className="text-[12px] font-semibold text-[#047857]">
                      Seragam {todayUniformInfo.dayLabel}
                      {todayUniformInfo.isWeekendFallback ? ' (Jadwal awal pekan)' : ''}
                    </span>
                  </div>
                  <p className="text-[12.5px] sm:text-[13px] font-medium text-[#09090B] leading-snug">
                    {todayUniformInfo.uniformText}
                  </p>
                </div>

                {/* Tombol Aksi Sekunder */}
                <div className="lg:col-span-2 flex">
                  <button
                    type="button"
                    onClick={onNavigateToLogin}
                    className="w-full min-h-[46px] px-4 rounded-xl border border-[#047857]/30 bg-white text-[#047857] hover:border-[#047857]/50 hover:bg-[#ECFDF5]/70 text-sm font-semibold inline-flex items-center justify-center transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857] interactive-press"
                  >
                    Masuk Portal
                  </button>
                </div>
              </div>

              {/* Expandable Weekly Uniform & Rules Drawer */}
              {showAllUniforms && (
                <div className="mt-3.5 pt-3.5 border-t border-[#E4E4E7] space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                    {uniforms.map((item) => {
                      const isHighlighted = item.label === todayUniformInfo.dayLabel;
                      return (
                        <div
                          key={item.id}
                          className={`rounded-xl p-3 border text-left ${
                            isHighlighted
                              ? 'bg-[#ECFDF5] border-[#047857]/35'
                              : 'bg-[#F6F8F7] border-[#E4E4E7]'
                          }`}
                        >
                          <p
                            className={`text-[13px] font-semibold mb-1 ${
                              isHighlighted ? 'text-[#047857]' : 'text-[#09090B]'
                            }`}
                          >
                            {item.label}
                          </p>
                          <p className="text-xs text-[#52525B] leading-relaxed">{item.uniform}</p>
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#52525B] pt-1">
                    <span>
                      Jam kerja kampus:{' '}
                      <strong className="text-[#09090B] tabular-nums">
                        {workHours.defaultWorkStart} – {workHours.defaultWorkEnd} WIB
                      </strong>{' '}
                      (istirahat {workHours.breakStart} – {workHours.breakEnd} WIB)
                    </span>
                    <span>Wajib memakai name tag peserta PKL selama di area kampus.</span>
                  </div>
                </div>
              )}
            </motion.div>
          </div>
        </section>
      </div>

      <main className="flex-1">
        {/* Core Features: one quiet band, three consistent thin icons */}
        <section
          id="fitur"
          className="mt-10 sm:mt-14 border-y border-[#E4E4E7] bg-[#F6F8F7]/45"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
            <div className="max-w-xl space-y-2.5 mb-8 sm:mb-10">
              <h2 className="text-[clamp(1.375rem,2.6vw,1.75rem)] font-semibold leading-snug tracking-[-0.02em] text-balance text-[#09090B]">
                Dari presensi sampai penilaian
              </h2>
              <p className="text-[15px] text-[#52525B] leading-relaxed">
                Alur PKL yang utuh: siswa mencatat kehadiran dan jurnal harian, pembimbing serta
                admin memantau dan menilai dari data yang sama.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-7 md:grid-cols-3 md:gap-8 lg:gap-0 lg:divide-x lg:divide-[#E4E4E7]">
              {FEATURES.map((feat) => {
                const Icon = feat.Icon;
                return (
                  <article
                    key={feat.title}
                    className="flex flex-col gap-3 lg:px-7 lg:first:pl-0 lg:last:pr-0"
                  >
                    <span className="w-10 h-10 rounded-lg bg-[#ECFDF5]/60 border border-[#D1FAE5] text-[#047857] flex items-center justify-center">
                      <Icon className="w-5 h-5" strokeWidth={1.5} aria-hidden="true" />
                    </span>
                    <h3 className="text-base font-semibold text-[#09090B]">{feat.title}</h3>
                    <p className="max-w-[42ch] text-sm text-[#52525B] leading-relaxed">
                      {feat.description}
                    </p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      {/* Minimal Institutional Footer */}
      <footer className="bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-[13px] text-[#52525B] text-center sm:text-left">
            © {new Date().getFullYear()} Universitas Mayasari Bakti · Portal Presensi &amp;
            Monitoring PKL
          </p>
          <button
            type="button"
            onClick={onNavigateToLogin}
            className="rounded-sm text-[13px] font-semibold text-[#047857] hover:text-[#065f46] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857]"
          >
            Masuk ke Portal
          </button>
        </div>
      </footer>
    </div>
  );
}
