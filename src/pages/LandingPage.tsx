import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Building2,
  CalendarRange,
  ChevronDown,
  Clock,
  FileCheck2,
  GraduationCap,
  QrCode,
  Shirt,
  Users,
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
    title: 'Presensi GPS & QR Dinamis',
    description:
      'Check-in dan check-out tervalidasi radius lokasi kampus serta pemindaian kode QR unit kerja.',
    Icon: QrCode,
  },
  {
    title: 'Jurnal Kegiatan Harian',
    description:
      'Pencatatan log aktivitas praktik kerja harian lengkap dengan durasi dan persetujuan pembimbing.',
    Icon: BookOpen,
  },
  {
    title: 'Pengajuan Izin & Cuti',
    description:
      'Formulir izin sakit atau keperluan sekolah dengan unggah dokumen bukti secara digital.',
    Icon: FileCheck2,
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
      {/* Outer White Canvas Padding + Hero Rounded Container */}
      <div className="px-3 pt-3 sm:px-5 sm:pt-5">
        <section className="relative overflow-hidden rounded-2xl sm:rounded-[28px] border border-[#D1FAE5] bg-[linear-gradient(180deg,#ECFDF5_0%,#F0FDF4_45%,#FFFFFF_100%)]">
          {/* Layer 1: Architectural Campus Vector Backdrop */}
          <div
            aria-hidden="true"
            className="pointer-events-none select-none absolute inset-x-0 top-14 h-[340px] sm:top-auto sm:bottom-0 sm:h-[78%] opacity-[0.18] sm:opacity-[0.24]"
            style={{
              maskImage:
                'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.65) 35%, rgba(0,0,0,1) 85%, transparent 100%)',
              WebkitMaskImage:
                'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.65) 35%, rgba(0,0,0,1) 85%, transparent 100%)',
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

          {/* Layer 2: Central Legibility Radial Glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_42%,rgba(255,255,255,0.88)_0%,rgba(255,255,255,0.35)_60%,transparent_100%)]"
          />

          {/* Layer 3: Foreground Content */}
          <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-8 pt-4 sm:pt-6 pb-6 sm:pb-10">
            {/* Top Navbar */}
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

              {/* Desktop Floating Pill Nav */}
              <nav
                aria-label="Navigasi halaman utama"
                className="hidden lg:inline-flex items-center gap-1 rounded-full bg-white/90 backdrop-blur-md border border-[#E4E4E7] p-1 shadow-xs"
              >
                {[
                  { label: 'Beranda', id: 'beranda' },
                  { label: 'Fitur', id: 'fitur' },
                  { label: 'Unit', id: 'unit' },
                  { label: 'Jadwal', id: 'jadwal' },
                ].map((navItem) => (
                  <a
                    key={navItem.id}
                    href={`#${navItem.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      scrollToSection(navItem.id);
                    }}
                    className="px-4 py-1.5 rounded-full text-[13px] font-medium text-[#52525B] hover:text-[#09090B] hover:bg-[#F6F8F7] transition-colors"
                  >
                    {navItem.label}
                  </a>
                ))}
              </nav>

              <button
                type="button"
                onClick={onNavigateToLogin}
                className="min-h-[42px] px-5 py-2 rounded-full bg-[#09090B] hover:bg-[#047857] text-white text-[13px] font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857] interactive-press"
              >
                <span>Masuk</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </header>

            {/* Centered Hero Statement */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.42, ease: SMOOTH_EASE }}
              className="mt-10 sm:mt-14 lg:mt-16 text-center max-w-3xl mx-auto space-y-5"
            >
              {/* Role Badge Pill */}
              <div className="inline-flex items-center gap-2.5 rounded-full bg-white/95 border border-[#D1FAE5] pl-2 pr-4 py-1.5 shadow-xs">
                <span className="inline-flex -space-x-1.5" aria-hidden="true">
                  <span className="w-5 h-5 rounded-full bg-[#047857] text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-white">
                    S
                  </span>
                  <span className="w-5 h-5 rounded-full bg-[#09090B] text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-white">
                    D
                  </span>
                  <span className="w-5 h-5 rounded-full bg-emerald-200 text-[#047857] text-[10px] font-bold flex items-center justify-center ring-2 ring-white">
                    A
                  </span>
                </span>
                <span className="text-[13px] font-semibold text-[#047857]">
                  3 Peran Terintegrasi
                </span>
              </div>

              <h1 className="text-[clamp(2rem,4.5vw,3.5rem)] font-bold leading-[1.12] tracking-[-0.03em] text-[#09090B] text-balance">
                Kehadiran, jurnal, dan izin PKL dalam satu portal kampus
              </h1>

              <p className="text-[15px] sm:text-base text-[#52525B] leading-relaxed max-w-[62ch] mx-auto">
                Pantau presensi berbasis lokasi, laporan harian, dan jadwal gelombang PKL Universitas Mayasari Bakti.
              </p>

              <div className="pt-1 flex justify-center">
                <button
                  type="button"
                  onClick={onNavigateToLogin}
                  className="w-full sm:w-auto min-h-[50px] px-7 py-3 rounded-full bg-[#047857] hover:bg-[#065f46] text-white text-[15px] font-semibold inline-flex items-center justify-center gap-2.5 shadow-[0_20px_40px_-15px_rgba(4,120,87,0.3)] transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#047857] interactive-press"
                >
                  <span>Masuk ke Portal PKL</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </motion.div>

            {/* Floating Quick-Check Bar */}
            <motion.div
              id="jadwal"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.08, ease: SMOOTH_EASE }}
              className="mt-10 sm:mt-14 rounded-2xl bg-white/95 backdrop-blur-md border border-[#E4E4E7] p-4 sm:p-5 shadow-[0_20px_40px_-15px_rgba(4,120,87,0.12)]"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3.5 mb-3.5 border-b border-[#E4E4E7]">
                <div className="flex items-center gap-2">
                  <CalendarRange className="w-4 h-4 text-[#047857] shrink-0" aria-hidden="true" />
                  <h2 className="text-sm font-semibold text-[#09090B]">
                    Cek Jadwal PKL &amp; Seragam Hari Ini
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAllUniforms((prev) => !prev)}
                  aria-expanded={showAllUniforms}
                  className="self-start sm:self-auto inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#047857] hover:text-[#065f46] transition-colors cursor-pointer"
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

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
                {/* Asal Sekolah Dropdown */}
                <div className="lg:col-span-4 rounded-xl bg-[#F6F8F7] border border-[#E4E4E7] px-3.5 py-2.5 flex flex-col justify-center">
                  <label
                    htmlFor="landing-school-select"
                    className="text-[12px] font-medium text-[#52525B] mb-1"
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
                <div className="lg:col-span-3 rounded-xl bg-[#F6F8F7] border border-[#E4E4E7] px-3.5 py-2.5 flex flex-col justify-center">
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
                <div className="lg:col-span-3 rounded-xl bg-[#ECFDF5]/65 border border-[#D1FAE5] px-3.5 py-2.5 flex flex-col justify-center">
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

                {/* Tombol Aksi */}
                <div className="lg:col-span-2 flex">
                  <button
                    type="button"
                    onClick={onNavigateToLogin}
                    className="w-full min-h-[50px] px-4 py-2.5 rounded-xl bg-[#09090B] hover:bg-[#047857] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#09090B] interactive-press"
                  >
                    <span>Masuk Portal</span>
                    <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Expandable Weekly Uniform & Rules Drawer */}
              {showAllUniforms && (
                <div className="mt-4 pt-4 border-t border-[#E4E4E7] space-y-3">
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
        {/* Feature Split Grid (3 Cards + 1 Highlight Statement Block) */}
        <section id="fitur" className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-5 items-stretch">
            {FEATURES.map((feat) => {
              const Icon = feat.Icon;
              return (
                <article
                  key={feat.title}
                  className="lg:col-span-3 rounded-2xl border border-[#E4E4E7] bg-[#F6F8F7] p-6 flex flex-col justify-between gap-4 transition-colors hover:border-[#047857]/35"
                >
                  <div className="space-y-3.5">
                    <div className="w-10 h-10 rounded-xl bg-white border border-[#E4E4E7] text-[#047857] flex items-center justify-center">
                      <Icon className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <h2 className="text-[18px] font-semibold text-[#09090B] leading-snug">
                      {feat.title}
                    </h2>
                    <p className="text-[15px] text-[#52525B] leading-relaxed">
                      {feat.description}
                    </p>
                  </div>
                </article>
              );
            })}

            {/* Right Highlight Statement Block */}
            <aside className="lg:col-span-3 rounded-2xl border border-[#E4E4E7] bg-white p-6 flex flex-col justify-between gap-5">
              <div className="space-y-4">
                <span className="inline-block rounded-full bg-[#ECFDF5] border border-[#D1FAE5] px-3 py-1 text-[13px] font-medium text-[#047857]">
                  Sistem Terpadu UMB PKL
                </span>
                <p className="border-l-[3px] border-[#047857] pl-3.5 text-[15px] font-medium text-[#09090B] leading-relaxed">
                  Dirancang khusus untuk tata kelola presensi dan pembimbingan PKL di lingkungan Universitas Mayasari Bakti.
                </p>
              </div>
              <button
                type="button"
                onClick={onNavigateToLogin}
                className="self-start inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#047857] hover:text-[#065f46] transition-colors cursor-pointer"
              >
                <span>Masuk ke Portal</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </aside>
          </div>
        </section>

        {/* Ekosistem Kampus + Bento Grid 2x2 */}
        <section id="unit" className="max-w-6xl mx-auto px-4 sm:px-6 pb-14 sm:pb-20">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-8">
            <div className="space-y-3 max-w-xl">
              <span className="inline-block rounded-full bg-[#ECFDF5] border border-[#D1FAE5] px-3.5 py-1 text-[13px] font-medium text-[#047857]">
                Ekosistem Kampus
              </span>
              <h2 className="text-[clamp(1.5rem,3vw,2.25rem)] font-bold leading-[1.2] tracking-[-0.02em] text-[#09090B] text-balance">
                Unit Penempatan &amp; Standar Pelaksanaan PKL
              </h2>
            </div>
            <p className="text-[15px] text-[#52525B] max-w-[44ch] leading-relaxed">
              Menghubungkan siswa dengan unit kerja Universitas Mayasari Bakti secara terstruktur.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
            {/* Bento Card 1: 4 Fakultas & 9 Program Studi */}
            <article className="rounded-3xl bg-[#F6F8F7] border border-[#E4E4E7] p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div className="space-y-3">
                <div className="w-11 h-11 rounded-2xl bg-white border border-[#E4E4E7] text-[#047857] flex items-center justify-center">
                  <GraduationCap className="w-5 h-5" aria-hidden="true" />
                </div>
                <h3 className="text-[18px] font-semibold text-[#09090B]">
                  4 Fakultas &amp; 9 Program Studi
                </h3>
                <p className="text-[15px] text-[#52525B] leading-relaxed max-w-[62ch]">
                  Mencakup Fakultas Vokasi, Teknik, Ekonomi &amp; Bisnis, dan Hukum beserta jajaran Dekan serta Kaprodi.
                </p>
              </div>
              <div className="flex items-center justify-between gap-3 pt-2">
                <div className="flex flex-wrap gap-1.5">
                  {['Vokasi', 'Teknik', 'Ekonomi & Bisnis', 'Hukum'].map((item) => (
                    <span
                      key={item}
                      className="px-2.5 py-1 rounded-full bg-white border border-[#E4E4E7] text-[12px] font-medium text-[#52525B]"
                    >
                      {item}
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={onNavigateToLogin}
                  aria-label="Masuk untuk melihat data fakultas dan program studi"
                  className="w-9 h-9 rounded-full bg-white border border-[#E4E4E7] text-[#09090B] hover:border-[#047857] hover:text-[#047857] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                >
                  <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </article>

            {/* Bento Card 2 (Dark Obsidian Featured Card): Jam Kerja & Kedisiplinan */}
            <article className="rounded-3xl bg-[#09090B] text-white border border-[#09090B] p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div className="space-y-3">
                <div className="w-11 h-11 rounded-2xl bg-white/10 border border-white/15 text-[#34d399] flex items-center justify-center">
                  <Clock className="w-5 h-5" aria-hidden="true" />
                </div>
                <h3 className="text-[18px] font-semibold text-white">
                  Jam Kerja &amp; Kedisiplinan
                </h3>
                <p className="text-[15px] text-zinc-300 leading-relaxed max-w-[62ch]">
                  Jam operasional {workHours.defaultWorkStart} – {workHours.defaultWorkEnd} WIB (istirahat {workHours.breakStart} – {workHours.breakEnd}), wajib mengenakan name tag, serta larangan merokok, bermain game/TikTok, dan panggilan video pribadi saat jam kerja.
                </p>
              </div>
              <div className="flex items-center justify-between gap-3 pt-2">
                <div className="flex flex-wrap gap-1.5">
                  {[
                    `${workHours.defaultWorkStart}–${workHours.defaultWorkEnd} WIB`,
                    `Istirahat ${workHours.breakStart}–${workHours.breakEnd}`,
                    'Senin–Jumat',
                  ].map((item) => (
                    <span
                      key={item}
                      className="px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-[12px] font-medium text-zinc-200 tabular-nums"
                    >
                      {item}
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={onNavigateToLogin}
                  aria-label="Masuk untuk melihat tata tertib PKL"
                  className="w-9 h-9 rounded-full bg-white/10 border border-white/20 text-white hover:bg-[#047857] hover:border-[#047857] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                >
                  <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </article>

            {/* Bento Card 3: Unit Kerja & Laboratorium */}
            <article className="rounded-3xl bg-[#F6F8F7] border border-[#E4E4E7] p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div className="space-y-3">
                <div className="w-11 h-11 rounded-2xl bg-white border border-[#E4E4E7] text-[#047857] flex items-center justify-center">
                  <Building2 className="w-5 h-5" aria-hidden="true" />
                </div>
                <h3 className="text-[18px] font-semibold text-[#09090B]">
                  Unit Kerja &amp; Laboratorium
                </h3>
                <p className="text-[15px] text-[#52525B] leading-relaxed max-w-[62ch]">
                  Penempatan mahasiswa/siswa di TIPD, BAAK, LPPM, Perpustakaan, DKM Masjid, hingga Laboratorium Mekatronika &amp; Kelistrikan.
                </p>
              </div>
              <div className="flex items-center justify-between gap-3 pt-2">
                <div className="flex flex-wrap gap-1.5">
                  {['TIPD', 'BAAK', 'LPPM', 'Perpustakaan', 'Lab Mekatronika'].map((item) => (
                    <span
                      key={item}
                      className="px-2.5 py-1 rounded-full bg-white border border-[#E4E4E7] text-[12px] font-medium text-[#52525B]"
                    >
                      {item}
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={onNavigateToLogin}
                  aria-label="Masuk untuk melihat daftar unit kerja"
                  className="w-9 h-9 rounded-full bg-white border border-[#E4E4E7] text-[#09090B] hover:border-[#047857] hover:text-[#047857] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                >
                  <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </article>

            {/* Bento Card 4: Akses Terpadu 3 Peran */}
            <article className="rounded-3xl bg-[#F6F8F7] border border-[#E4E4E7] p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div className="space-y-3">
                <div className="w-11 h-11 rounded-2xl bg-white border border-[#E4E4E7] text-[#047857] flex items-center justify-center">
                  <Users className="w-5 h-5" aria-hidden="true" />
                </div>
                <h3 className="text-[18px] font-semibold text-[#09090B]">
                  Akses Terpadu 3 Peran
                </h3>
                <p className="text-[15px] text-[#52525B] leading-relaxed max-w-[62ch]">
                  Antarmuka khusus sesuai hak akses untuk Siswa/Mahasiswa PKL, Dosen Pembimbing/Kaprodi, dan Admin Kampus.
                </p>
              </div>
              <div className="flex items-center justify-between gap-3 pt-2">
                <div className="flex flex-wrap gap-1.5">
                  {['Siswa PKL', 'Dosen Pembimbing', 'Admin Kampus'].map((item) => (
                    <span
                      key={item}
                      className="px-2.5 py-1 rounded-full bg-white border border-[#E4E4E7] text-[12px] font-medium text-[#52525B]"
                    >
                      {item}
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={onNavigateToLogin}
                  aria-label="Masuk ke portal sesuai peran"
                  className="w-9 h-9 rounded-full bg-white border border-[#E4E4E7] text-[#09090B] hover:border-[#047857] hover:text-[#047857] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                >
                  <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </article>
          </div>
        </section>
      </main>

      {/* Quiet Institutional Footer */}
      <footer className="bg-white border-t border-[#E4E4E7] py-6">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-[13px] text-[#52525B]">
          <p className="font-medium text-[#09090B] text-center sm:text-left">
            Universitas Mayasari Bakti · Portal Presensi &amp; Monitoring PKL
          </p>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => scrollToSection('jadwal')}
              className="font-medium text-[#52525B] hover:text-[#09090B] transition-colors cursor-pointer"
            >
              Cek Jadwal
            </button>
            <button
              type="button"
              onClick={onNavigateToLogin}
              className="font-semibold text-[#047857] hover:text-[#065f46] transition-colors cursor-pointer"
            >
              Masuk ke Portal
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
