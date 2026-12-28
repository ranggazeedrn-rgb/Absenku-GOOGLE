import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, ChevronDown, Shirt } from 'lucide-react';
import { motion, useInView, useReducedMotion, useScroll } from 'motion/react';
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

interface StoryStep {
  num: string;
  label: string;
  tags: string[];
  description: string;
  dark?: boolean;
}

const STORY_STEPS: StoryStep[] = [
  {
    num: '01',
    label: 'Presensi',
    tags: ['QR unit', 'Geofence'],
    description:
      'Check-in dan check-out dengan memindai kode QR unit kerja, tervalidasi radius lokasi kampus.',
  },
  {
    num: '02',
    label: 'Jurnal',
    tags: ['Harian', 'Persetujuan'],
    description:
      'Kegiatan harian dicatat lengkap dengan waktu dan lampiran, lalu ditinjau oleh pembimbing.',
  },
  {
    num: '03',
    label: 'Validasi',
    tags: ['Verifikasi', 'Koreksi'],
    description:
      'Pembimbing memverifikasi presensi dan jurnal; koreksi tercatat rapi pada data yang sama.',
    dark: true,
  },
  {
    num: '04',
    label: 'Nilai',
    tags: ['Rekap', 'Evaluasi'],
    description:
      'Rekap kehadiran dan jurnal menjadi dasar penilaian evaluasi PKL di akhir periode.',
  },
];

/** Subtle viewport reveal: opacity + thin blur + translateY, once per element. */
function Reveal({
  children,
  delay = 0,
  className = '',
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  const reduceMotion = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduceMotion ? false : { opacity: 0, y: 20, filter: 'blur(6px)' }}
      whileInView={reduceMotion ? undefined : { opacity: 1, y: 0, filter: 'blur(0px)' }}
      viewport={{ once: true, margin: '0px 0px -10% 0px' }}
      transition={{ duration: 0.65, delay, ease: SMOOTH_EASE }}
    >
      {children}
    </motion.div>
  );
}

function StoryChapter({
  step,
  index,
  onActive,
}: {
  step: StoryStep;
  index: number;
  onActive: (index: number) => void;
}) {
  const ref = useRef<HTMLElement | null>(null);
  const inView = useInView(ref, { margin: '-45% 0px -45% 0px' });
  const isDark = Boolean(step.dark);

  useEffect(() => {
    if (inView) onActive(index);
  }, [inView, index, onActive]);

  return (
    <article
      ref={ref}
      id={`alur-${step.num}`}
      className={`relative scroll-mt-16 border-t ${
        isDark
          ? 'overflow-hidden border-[#04392B] bg-[#04392B] text-[#F5F2E9]'
          : 'border-[#09090B]/10'
      }`}
    >
      {isDark && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage:
                'radial-gradient(65% 85% at 12% 0%, rgba(16,185,129,0.20) 0%, rgba(16,185,129,0) 62%), radial-gradient(50% 75% at 94% 100%, rgba(217,119,6,0.18) 0%, rgba(217,119,6,0) 68%)',
            }}
          />
          <div
            aria-hidden="true"
            className="landing-grain pointer-events-none absolute inset-0 opacity-[0.14] mix-blend-soft-light"
          />
        </>
      )}

      <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 lg:py-16">
        <Reveal>
          <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 sm:gap-x-7">
            <span
              className={`font-display text-[clamp(4.5rem,10vw,8.25rem)] leading-[0.85] tracking-[-0.02em] ${
                isDark ? 'text-[#F5F2E9]' : 'text-[#047857]'
              }`}
            >
              {step.num}
            </span>
            <h3
              className={`font-display text-[clamp(2.25rem,5vw,4.25rem)] leading-[0.95] tracking-[-0.01em] ${
                isDark ? 'text-[#F5F2E9]' : 'text-[#09090B]'
              }`}
            >
              {step.label}
            </h3>
          </div>

          <p
            className={`mt-5 max-w-[50ch] text-[15px] sm:text-base leading-relaxed ${
              isDark ? 'text-[#D5E2DA]' : 'text-[#52525B]'
            }`}
          >
            {step.description}
          </p>

          <p
            className={`mt-5 font-label text-[10.5px] sm:text-[11px] font-medium uppercase tracking-[0.14em] ${
              isDark ? 'text-[#FBBF24]' : 'text-[#047857]'
            }`}
          >
            {step.tags.map((tag, i) => (
              <span key={tag}>
                {i > 0 && (
                  <span
                    aria-hidden="true"
                    className={isDark ? 'mx-2 text-[#F5F2E9]/40' : 'mx-2 text-[#D97706]'}
                  >
                    /
                  </span>
                )}
                {tag}
              </span>
            ))}
          </p>
        </Reveal>
      </div>
    </article>
  );
}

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

  const reduceMotion = useReducedMotion();

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    }
  };

  // Scroll-storytelling state: active chapter + progress bars
  const [activeStep, setActiveStep] = useState(0);
  const storyRef = useRef<HTMLElement | null>(null);
  const storyInView = useInView(storyRef, { margin: '-30% 0px -30% 0px' });
  const { scrollYProgress: pageProgress } = useScroll();
  const { scrollYProgress: storyProgress } = useScroll({
    target: storyRef,
    offset: ['start start', 'end end'],
  });

  const activeStory = STORY_STEPS[activeStep] ?? STORY_STEPS[0];
  const year = new Date().getFullYear();

  return (
    <div id="beranda" className="min-h-dvh flex flex-col bg-white text-[#09090B]">
      {/* Thin page-scroll progress */}
      <motion.div
        aria-hidden="true"
        style={{ scaleX: pageProgress }}
        className="fixed inset-x-0 top-0 z-50 h-[2px] origin-left bg-[#047857]"
      />

      {/* Hero: layered atmosphere, editorial serif, clean paper surface */}
      <section className="relative isolate overflow-hidden bg-[#FAFAF7] border-b border-[#09090B]/10">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              'radial-gradient(70% 60% at 82% -5%, rgba(4,120,87,0.17) 0%, rgba(4,120,87,0) 60%), radial-gradient(55% 50% at -5% 32%, rgba(6,78,59,0.10) 0%, rgba(6,78,59,0) 62%), radial-gradient(65% 45% at 50% 112%, rgba(4,120,87,0.20) 0%, rgba(4,120,87,0) 68%), radial-gradient(38% 34% at 90% 84%, rgba(217,119,6,0.13) 0%, rgba(217,119,6,0) 70%)',
          }}
        />

        {/* Campus vector, treated as a quiet etching */}
        <div
          aria-hidden="true"
          className="pointer-events-none select-none absolute inset-x-0 bottom-0 h-[280px] opacity-[0.2] sm:h-[380px] sm:opacity-[0.26]"
          style={{
            maskImage:
              'linear-gradient(to top, rgba(0,0,0,0.95) 18%, rgba(0,0,0,0.5) 58%, transparent 100%)',
            WebkitMaskImage:
              'linear-gradient(to top, rgba(0,0,0,0.95) 18%, rgba(0,0,0,0.5) 58%, transparent 100%)',
          }}
        >
          <CampusBuildingVector
            ariaHidden
            variant="desktop"
            preserveAspectRatio="xMidYMax slice"
            className="hidden sm:block w-full h-full grayscale"
          />
          <CampusBuildingVector
            ariaHidden
            variant="mobile"
            preserveAspectRatio="xMidYMax meet"
            className="sm:hidden w-full h-full grayscale"
          />
        </div>

        {/* Static grain */}
        <div
          aria-hidden="true"
          className="landing-grain pointer-events-none absolute inset-0 opacity-[0.055] mix-blend-multiply"
        />

        <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 sm:pt-7 pb-14 sm:pb-20 lg:pb-24">
          {/* Minimal navbar */}
          <header className="flex items-center justify-between gap-3">
            <a
              href="#beranda"
              onClick={(e) => {
                e.preventDefault();
                window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
              }}
              className="inline-flex items-center shrink-0 rounded-xl focus-visible:outline-2 focus-visible:outline-[#047857]"
            >
              <BrandLogo variant="full" size="sm" showTagline />
            </a>

            <button
              type="button"
              onClick={onNavigateToLogin}
              className="min-h-[44px] shrink-0 whitespace-nowrap rounded-full border border-[#047857]/25 bg-white/60 px-5 text-[13px] font-semibold text-[#0A2A22] transition-colors hover:border-[#047857]/50 hover:bg-white hover:text-[#047857] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857] interactive-press"
            >
              Masuk
            </button>
          </header>

          <div className="mt-12 sm:mt-16 lg:mt-24 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-10 items-end">
            <div className="lg:col-span-8">
              <Reveal>
                <h1 className="max-w-[15ch] sm:max-w-[17ch] font-display text-[clamp(2.35rem,8.2vw,5rem)] leading-[1.05] tracking-[-0.012em] text-[#09090B] text-balance">
                  Kehadiran, jurnal, dan izin PKL dalam{' '}
                  <em className="italic text-[#047857]">satu alur.</em>
                </h1>
              </Reveal>

              <Reveal delay={0.08}>
                <p className="mt-5 sm:mt-6 max-w-[52ch] text-[15px] sm:text-[17px] leading-relaxed text-[#52525B]">
                  Presensi berbasis lokasi, jurnal harian, dan rekap penilaian yang rapi untuk siswa
                  PKL, dosen pembimbing, dan admin.
                </p>
              </Reveal>

              <Reveal delay={0.14}>
                <div className="mt-7 sm:mt-9">
                  <button
                    type="button"
                    onClick={onNavigateToLogin}
                    className="w-full sm:w-auto min-h-[48px] px-6 sm:px-7 rounded-full bg-[#047857] hover:bg-[#065f46] text-white text-[15px] font-semibold inline-flex items-center justify-center gap-2 shadow-[0_14px_30px_-16px_rgba(4,120,87,0.6)] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857] interactive-press"
                  >
                    <span>Masuk ke Portal PKL</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </Reveal>
            </div>

            {/* Editorial index of the PKL stages (desktop) */}
            <aside className="hidden lg:block lg:col-span-4" aria-label="Tahap alur PKL">
              <Reveal delay={0.18} className="border-l border-[#09090B]/10 pl-7">
                <div className="mb-3 flex items-center justify-between font-label text-[10px] font-medium uppercase tracking-[0.16em] text-[#52525B]">
                  <span>Alur PKL</span>
                  <span className="text-[#B45309]">01 — 04</span>
                </div>
                <ul>
                  {STORY_STEPS.map((step) => (
                    <li
                      key={step.num}
                      className="border-t border-[#09090B]/10 last:border-b last:border-[#09090B]/10"
                    >
                      <button
                        type="button"
                        onClick={() => scrollToSection(`alur-${step.num}`)}
                        className="group flex w-full items-baseline gap-4 py-3 text-left rounded-sm cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857]"
                      >
                        <span className="font-label text-[10.5px] font-medium tracking-[0.1em] text-[#B45309]">
                          {step.num}
                        </span>
                        <span className="font-display text-[1.65rem] leading-none text-[#09090B] transition-colors group-hover:text-[#047857]">
                          {step.label}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </Reveal>
            </aside>
          </div>
        </div>
      </section>

      {/* Interactive schedule & uniform check */}
      <section id="jadwal" className="bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 lg:py-20">
          <Reveal>
            <div className="mb-5 flex items-center gap-4">
              <span className="font-label text-[10px] sm:text-[10.5px] font-medium uppercase tracking-[0.18em] text-[#52525B]">
                Jadwal &amp; Seragam
              </span>
              <span aria-hidden="true" className="h-px flex-1 bg-[#09090B]/10" />
              <span className="font-label text-[10px] sm:text-[10.5px] font-medium uppercase tracking-[0.18em] text-[#B45309]">
                Hari ini
              </span>
            </div>
          </Reveal>

          <Reveal delay={0.06}>
            <div className="rounded-2xl border border-[#E4E4E7] bg-white p-4 sm:p-5 lg:p-6 shadow-[0_18px_40px_-28px_rgba(9,9,11,0.25)]">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 pb-3.5 mb-3.5 border-b border-[#E4E4E7]">
                <h2 className="font-display text-[1.35rem] sm:text-[1.6rem] leading-[1.15] text-[#09090B]">
                  Cek Jadwal PKL &amp; Seragam Hari Ini
                </h2>
                <button
                  type="button"
                  onClick={() => setShowAllUniforms((prev) => !prev)}
                  aria-expanded={showAllUniforms}
                  className="ml-auto shrink-0 inline-flex min-h-[40px] items-center gap-1.5 rounded-md text-[13px] font-semibold text-[#047857] hover:text-[#065f46] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857]"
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
                <div className="lg:col-span-5 rounded-xl bg-[#FAFAF7] border border-[#E4E4E7] px-3.5 py-2.5 flex flex-col justify-center">
                  <label
                    htmlFor="landing-school-select"
                    className="font-label text-[10px] font-medium uppercase tracking-[0.12em] text-[#52525B] mb-1"
                  >
                    Asal sekolah
                  </label>
                  <select
                    id="landing-school-select"
                    value={selectedSchedule?.id ?? ''}
                    onChange={(e) => setSelectedSchoolId(e.target.value)}
                    className="w-full bg-transparent text-sm font-semibold text-[#09090B] rounded-sm cursor-pointer focus-visible:outline-2 focus-visible:outline-[#047857] focus-visible:outline-offset-2"
                  >
                    {schedules.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.schoolName}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Gelombang & Periode */}
                <div className="lg:col-span-4 rounded-xl bg-[#FAFAF7] border border-[#E4E4E7] px-3.5 py-2.5 flex flex-col justify-center">
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mb-1">
                    <span className="font-label text-[10px] font-medium uppercase tracking-[0.1em] text-[#52525B]">
                      {selectedSchedule
                        ? getWaveLabel(selectedSchedule.wave, selectedSchedule.startDate)
                        : 'Gelombang 1'}
                    </span>
                    <span
                      className={`font-label text-[9.5px] font-medium uppercase tracking-[0.08em] px-2 py-0.5 rounded-full ring-1 ring-inset ${
                        scheduleStatus === 'aktif'
                          ? 'bg-[#ECFDF5] text-[#047857] ring-[#047857]/15'
                          : scheduleStatus === 'akan-datang'
                          ? 'bg-[#FEF3C7] text-[#B45309] ring-[#D97706]/20'
                          : 'bg-zinc-100 text-[#52525B] ring-zinc-200'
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
                <div className="lg:col-span-3 rounded-xl bg-[#ECFDF5]/70 border border-[#D1FAE5] px-3.5 py-2.5 flex flex-col justify-center">
                  <div className="flex items-center gap-1.5 mb-1">
                    <Shirt className="w-3.5 h-3.5 text-[#047857] shrink-0" aria-hidden="true" />
                    <span className="font-label text-[10px] font-semibold uppercase tracking-[0.1em] text-[#047857]">
                      Seragam {todayUniformInfo.dayLabel}
                      {todayUniformInfo.isWeekendFallback ? ' · awal pekan' : ''}
                    </span>
                  </div>
                  <p className="text-[12.5px] sm:text-[13px] font-medium text-[#09090B] leading-snug">
                    {todayUniformInfo.uniformText}
                  </p>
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
                              : 'bg-[#FAFAF7] border-[#E4E4E7]'
                          }`}
                        >
                          <p
                            className={`font-label text-[10px] font-semibold uppercase tracking-[0.1em] mb-1 ${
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
            </div>
          </Reveal>
        </div>
      </section>

      {/* Scroll-storytelling: PKL stages 01–04 */}
      <section
        id="alur"
        ref={storyRef}
        className="relative bg-[#FAFAF7] border-t border-[#09090B]/10"
      >
        {/* Sticky stage indicator (mobile – small desktop) */}
        <div className="sticky top-0 z-30 2xl:hidden border-b border-[#09090B]/10 bg-[#FAFAF7]/90 backdrop-blur-md">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 h-10 flex items-center justify-between gap-3">
            <div className="flex items-baseline gap-2.5 min-w-0">
              <span className="font-label text-[10px] font-medium uppercase tracking-[0.14em] text-[#B45309] whitespace-nowrap">
                Tahap {activeStory.num}
              </span>
              <span className="font-display text-[1.2rem] leading-none text-[#09090B] truncate">
                {activeStory.label}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0" aria-hidden="true">
              {STORY_STEPS.map((step, i) => (
                <span
                  key={step.num}
                  className={`h-[2px] w-5 rounded-full transition-colors ${
                    i <= activeStep ? 'bg-[#047857]' : 'bg-[#09090B]/15'
                  }`}
                />
              ))}
            </div>
          </div>
          <motion.div
            aria-hidden="true"
            style={{ scaleX: storyProgress }}
            className="h-[2px] origin-left bg-[#D97706]"
          />
        </div>

        {/* Fixed vertical stage rail (large desktop) */}
        <nav
          aria-label="Tahap alur PKL"
          className={`hidden 2xl:flex fixed right-6 top-1/2 -translate-y-1/2 z-30 flex-col gap-0.5 transition-opacity duration-300 ${
            storyInView ? 'opacity-100' : 'pointer-events-none opacity-0'
          }`}
        >
          {STORY_STEPS.map((step, i) => {
            const isActive = i === activeStep;
            return (
              <button
                key={step.num}
                type="button"
                onClick={() => scrollToSection(`alur-${step.num}`)}
                aria-current={isActive ? 'true' : undefined}
                className="group flex items-center justify-end gap-2.5 py-2 text-right rounded-md cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857]"
              >
                <span
                  className={`font-label text-[10px] font-medium tracking-[0.12em] transition-colors ${
                    isActive
                      ? 'text-[#B45309]'
                      : 'text-[#52525B] group-hover:text-[#09090B]'
                  }`}
                >
                  {step.num}
                </span>
                <span
                  className={`h-px transition-all duration-300 ${
                    isActive
                      ? 'w-7 bg-[#047857]'
                      : 'w-3.5 bg-[#09090B]/25 group-hover:w-5 group-hover:bg-[#09090B]/50'
                  }`}
                />
                <span
                  className={`w-[76px] text-left text-[12.5px] transition-colors ${
                    isActive
                      ? 'font-semibold text-[#047857]'
                      : 'text-[#52525B] group-hover:text-[#09090B]'
                  }`}
                >
                  {step.label}
                </span>
              </button>
            );
          })}
        </nav>

        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 sm:pt-16 lg:pt-20 pb-8 sm:pb-10">
          <Reveal>
            <p className="font-label text-[10px] sm:text-[11px] font-medium uppercase tracking-[0.18em] text-[#B45309]">
              Alur PKL · 01 — 04
            </p>
            <h2 className="mt-3 max-w-[18ch] font-display text-[clamp(2.35rem,5.4vw,4.25rem)] leading-[1.02] tracking-[-0.015em] text-[#09090B] text-balance">
              Dari presensi pagi hingga <em className="italic text-[#047857]">nilai akhir.</em>
            </h2>
            <p className="mt-4 sm:mt-5 max-w-[52ch] text-[15px] sm:text-base leading-relaxed text-[#52525B]">
              Empat tahap yang saling terhubung: data yang sama mengalir dari siswa ke pembimbing,
              tanpa catatan ganda.
            </p>
          </Reveal>
        </div>

        <div className="relative">
          {STORY_STEPS.map((step, index) => (
            <StoryChapter key={step.num} step={step} index={index} onActive={setActiveStep} />
          ))}
        </div>
      </section>

      {/* Minimal institutional footer */}
      <footer className="border-t border-[#09090B]/10 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 flex flex-col sm:flex-row sm:items-end justify-between gap-6">
          <div className="space-y-3">
            <BrandLogo variant="wordmark" size="sm" />
            <p className="text-[13px] leading-relaxed text-[#52525B]">
              Universitas Mayasari Bakti · Portal Presensi &amp; Monitoring PKL
            </p>
          </div>
          <div className="flex flex-col items-start sm:items-end gap-1">
            <button
              type="button"
              onClick={onNavigateToLogin}
              className="inline-flex min-h-[44px] items-center text-[13px] font-semibold text-[#047857] transition-colors hover:text-[#065f46] cursor-pointer rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857]"
            >
              Masuk ke Portal
            </button>
            <p className="font-label text-[10px] font-medium uppercase tracking-[0.14em] text-[#52525B]">
              © {year} AbsenKu
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
