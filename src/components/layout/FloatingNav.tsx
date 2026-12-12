import React, { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Building2,
  CalendarClock,
  CheckSquare,
  FileSpreadsheet,
  Home,
  LayoutDashboard,
  MoreHorizontal,
  QrCode,
  ScanLine,
  Users,
} from 'lucide-react';
import { MotionConfig, motion } from 'motion/react';
import type { PermissionKey, UserRole } from '../../types/absenku.js';

export type NavTabId =
  // Siswa PKL
  | 'siswa-beranda'
  | 'siswa-jurnal'
  | 'siswa-absen'
  | 'siswa-riwayat'
  | 'siswa-izin'
  // Pembimbing
  | 'pembimbing-beranda'
  | 'pembimbing-siswa'
  | 'pembimbing-verifikasi'
  | 'pembimbing-qr'
  | 'pembimbing-rekap'
  | 'pembimbing-profil'
  // Admin
  | 'admin-dasbor'
  | 'admin-pengguna'
  | 'admin-lokasi'
  | 'admin-laporan'
  | 'admin-lainnya';

interface FloatingNavProps {
  role: UserRole;
  permissions?: Set<PermissionKey>;
  activeTab: string;
  pendingVerificationCount?: number;
  pendingResetCount?: number;
  onSelectTab: (tab: NavTabId) => void;
  onOpenAbsenSheet?: () => void;
  onOpenAdminMoreSheet?: () => void;
}

interface NavItemDef {
  id: NavTabId;
  label: string;
  Icon: typeof Home;
  isCenterAction?: boolean;
  badgeCount?: number;
}

// Ultra-smooth liquid spring physics
const LIQUID_SPRING = {
  type: 'spring' as const,
  stiffness: 280,
  damping: 25,
  mass: 0.95,
};

const DRAG_SPRING = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 28,
  mass: 0.7,
};

export function FloatingNav({
  role,
  permissions,
  activeTab,
  pendingVerificationCount = 0,
  pendingResetCount = 0,
  onSelectTab,
  onOpenAbsenSheet,
  onOpenAdminMoreSheet,
}: FloatingNavProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const dragStartXRef = useRef<number | null>(null);
  const lastDragXRef = useRef<number>(0);
  const didDragRef = useRef(false);

  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [isPressing, setIsPressing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [dragLeftPx, setDragLeftPx] = useState<number | null>(null);
  const [liquidStretch, setLiquidStretch] = useState(0);

  const hasAnyAdminSubpage = useMemo(() => {
    if (!permissions) return role === 'admin';
    return (
      permissions.has('admin-peran') ||
      permissions.has('action.manage_roles') ||
      permissions.has('admin-penempatan') ||
      permissions.has('admin-angkatan') ||
      permissions.has('admin-libur') ||
      permissions.has('admin-pengaturan') ||
      permissions.has('admin-backup') ||
      permissions.has('admin-audit')
    );
  }, [permissions, role]);

  const items: NavItemDef[] = useMemo(() => {
    const can = (perm: PermissionKey) => !permissions || permissions.has(perm);

    const extraAdminTabs: NavItemDef[] = (
      [
        { id: 'admin-dasbor', label: 'Dasbor', Icon: LayoutDashboard },
        { id: 'admin-pengguna', label: 'Pengguna', Icon: Users, badgeCount: pendingResetCount },
        { id: 'admin-lokasi', label: 'Unit Kerja', Icon: Building2 },
        { id: 'admin-laporan', label: 'Laporan', Icon: FileSpreadsheet },
      ] as NavItemDef[]
    ).filter((it) => can(it.id as PermissionKey));

    if (role === 'siswa') {
      const base: NavItemDef[] = [
        { id: 'siswa-beranda', label: 'Beranda', Icon: Home },
        { id: 'siswa-jurnal', label: 'Jurnal', Icon: BookOpen },
        { id: 'siswa-absen', label: 'Absen', Icon: ScanLine, isCenterAction: true },
        { id: 'siswa-riwayat', label: 'Riwayat', Icon: CalendarClock },
        { id: 'siswa-izin', label: 'Izin', Icon: FileSpreadsheet },
      ];
      const filtered = base.filter((it) => can(it.id as PermissionKey));
      for (const extra of extraAdminTabs) {
        if (filtered.length < 6 && !filtered.some((it) => it.id === extra.id)) {
          filtered.push(extra);
        }
      }
      if (hasAnyAdminSubpage && filtered.length < 6) {
        filtered.push({ id: 'admin-lainnya', label: 'Lainnya', Icon: MoreHorizontal });
      }
      return filtered.length > 0 ? filtered : [base[0]];
    }

    if (role === 'pembimbing') {
      const base: NavItemDef[] = [
        { id: 'pembimbing-beranda', label: 'Beranda', Icon: Home },
        { id: 'pembimbing-siswa', label: 'Siswa', Icon: Users },
        {
          id: 'pembimbing-verifikasi',
          label: 'Verifikasi',
          Icon: CheckSquare,
          badgeCount: pendingVerificationCount,
        },
        { id: 'pembimbing-qr', label: 'QR Absen', Icon: QrCode },
        { id: 'pembimbing-rekap', label: 'Rekap', Icon: FileSpreadsheet },
      ];
      const filtered = base.filter((it) => can(it.id as PermissionKey));
      for (const extra of extraAdminTabs) {
        if (filtered.length < 6 && !filtered.some((it) => it.id === extra.id)) {
          filtered.push(extra);
        }
      }
      if (hasAnyAdminSubpage && filtered.length < 6) {
        filtered.push({ id: 'admin-lainnya', label: 'Lainnya', Icon: MoreHorizontal });
      }
      return filtered.length > 0 ? filtered : [base[0]];
    }

    const adminCandidates: NavItemDef[] = [
      { id: 'admin-dasbor', label: 'Dasbor', Icon: LayoutDashboard },
      { id: 'admin-pengguna', label: 'Pengguna', Icon: Users, badgeCount: pendingResetCount },
      { id: 'admin-lokasi', label: 'Unit Kerja', Icon: Building2 },
      { id: 'admin-laporan', label: 'Laporan', Icon: FileSpreadsheet },
    ];
    const adminBase: NavItemDef[] = adminCandidates.filter((it) =>
      can(it.id as PermissionKey)
    );

    if (hasAnyAdminSubpage) {
      adminBase.push({ id: 'admin-lainnya', label: 'Lainnya', Icon: MoreHorizontal });
    }
    return adminBase.length > 0
      ? adminBase
      : [{ id: 'admin-dasbor', label: 'Dasbor', Icon: LayoutDashboard }];
  }, [role, permissions, pendingVerificationCount, pendingResetCount, hasAnyAdminSubpage]);

  const isAdminMoreSubpage = [
    'admin-peran',
    'admin-penempatan',
    'admin-angkatan',
    'admin-libur',
    'admin-pengaturan',
    'admin-backup',
    'admin-audit',
  ].includes(activeTab);

  const activeIndex = useMemo(() => {
    const idx = items.findIndex(
      (item) =>
        item.id === activeTab || (item.id === 'admin-lainnya' && isAdminMoreSubpage)
    );
    return idx >= 0 ? idx : 0;
  }, [items, activeTab, isAdminMoreSubpage]);

  const triggerItem = (item: NavItemDef) => {
    if (item.isCenterAction && onOpenAbsenSheet) {
      onOpenAbsenSheet();
    } else if (item.id === 'admin-lainnya' && onOpenAdminMoreSheet) {
      onOpenAdminMoreSheet();
    } else {
      onSelectTab(item.id);
    }
  };

  const getIndexFromClientX = (clientX: number): { index: number; localX: number; slotWidth: number } | null => {
    const el = trackRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return null;
    const slotWidth = rect.width / items.length;
    const clampedLocal = Math.max(slotWidth * 0.5, Math.min(rect.width - slotWidth * 0.5, clientX - rect.left));
    const index = Math.max(0, Math.min(items.length - 1, Math.floor((clientX - rect.left) / slotWidth)));
    return { index, localX: clampedLocal, slotWidth };
  };

  const activePointerIdRef = useRef<number | null>(null);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const metrics = getIndexFromClientX(e.clientX);
    if (!metrics) return;
    dragStartXRef.current = e.clientX;
    lastDragXRef.current = e.clientX;
    activePointerIdRef.current = e.pointerId;
    didDragRef.current = false;
    setIsPressing(true);
    setHoveredIndex(metrics.index);
    setDragLeftPx(metrics.localX - metrics.slotWidth / 2);
    setLiquidStretch(0);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const metrics = getIndexFromClientX(e.clientX);
    if (!metrics) return;

    if (!isPressing) {
      if (e.pointerType === 'mouse') {
        setHoveredIndex(metrics.index);
      }
      return;
    }

    const startX = dragStartXRef.current ?? e.clientX;
    const distFromStart = Math.abs(e.clientX - startX);
    const deltaX = Math.abs(e.clientX - lastDragXRef.current);
    lastDragXRef.current = e.clientX;

    if (distFromStart > 6) {
      if (!didDragRef.current) {
        didDragRef.current = true;
        setIsDragging(true);
        try {
          if (activePointerIdRef.current !== null) {
            e.currentTarget.setPointerCapture(activePointerIdRef.current);
          }
        } catch {
          // ignore
        }
      }
    }

    setHoveredIndex(metrics.index);
    setDragLeftPx(metrics.localX - metrics.slotWidth / 2);
    // Dynamic liquid stretch proportional to velocity/delta
    const stretch = Math.min(0.14, deltaX * 0.012);
    setLiquidStretch(stretch);
  };

  const finishPointerInteraction = (e: React.PointerEvent<HTMLDivElement>, commitSelection: boolean) => {
    if (!isPressing) return;
    const metrics = getIndexFromClientX(e.clientX);
    const wasDragged = didDragRef.current;

    if (commitSelection && wasDragged && metrics) {
      const targetItem = items[metrics.index];
      if (targetItem) {
        triggerItem(targetItem);
      }
    }

    setIsPressing(false);
    setIsDragging(false);
    setDragLeftPx(null);
    setLiquidStretch(0);
    if (e.pointerType !== 'mouse') {
      setHoveredIndex(null);
    }
    dragStartXRef.current = null;
    activePointerIdRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    setTimeout(() => {
      didDragRef.current = false;
    }, 60);
  };

  const targetIndex = hoveredIndex ?? activeIndex;
  const slotPercent = 100 / items.length;
  const isHovering = hoveredIndex !== null;
  const isExpanded = isPressing || isDragging || isHovering;
  const lensLeftStyle =
    isDragging && dragLeftPx !== null
      ? `${dragLeftPx}px`
      : `${targetIndex * slotPercent}%`;

  const lensScaleX = isDragging
    ? 1.13 + liquidStretch
    : isPressing
      ? 1.14
      : isHovering
        ? 1.09
        : 1;
  const lensScaleY = isDragging
    ? Math.max(1.03, 1.13 - liquidStretch * 0.45)
    : isPressing
      ? 1.14
      : isHovering
        ? 1.09
        : 1;
  const isTargetCenter = Boolean(items[targetIndex]?.isCenterAction);
  const showLensOnCenter = !isTargetCenter || isDragging;

  return (
    <MotionConfig reducedMotion="user">
      <nav
        aria-label="Navigasi utama"
        className="lg:hidden fixed left-1/2 -translate-x-1/2 z-40 floating-nav-bottom w-[calc(100%-1.5rem)] max-w-[28rem] select-none touch-none"
      >
        <div className="liquid-glass-nav rounded-full px-1.5 py-1.5 relative shadow-2xl">
          {/* Inner track with pointer hold + drag detection */}
          <div
            ref={trackRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={(e) => finishPointerInteraction(e, true)}
            onPointerCancel={(e) => finishPointerInteraction(e, false)}
            onPointerLeave={() => {
              if (!isPressing) setHoveredIndex(null);
            }}
            style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
            className="relative grid items-center gap-0.5"
          >
            {/* Moving Clear Liquid Bubble Pill with Specular Refraction */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-full"
            >
              <motion.div
                data-testid="liquid-nav-bubble"
                style={{ width: `${slotPercent}%` }}
                className={`liquid-glass-lens absolute top-0 bottom-0 rounded-full overflow-hidden transition-shadow duration-200 ${
                  isExpanded
                    ? 'shadow-[0_10px_28px_rgba(10,122,90,0.18)] ring-1 ring-white/95'
                    : 'shadow-md'
                }`}
                animate={{
                  left: lensLeftStyle,
                  scaleX: lensScaleX,
                  scaleY: lensScaleY,
                  opacity: showLensOnCenter ? 1 : 0.25,
                }}
                transition={
                  isDragging
                    ? {
                        left: DRAG_SPRING,
                        scaleX: LIQUID_SPRING,
                        scaleY: LIQUID_SPRING,
                        opacity: { duration: 0.15 },
                      }
                    : LIQUID_SPRING
                }
              >
                {/* Top specular droplet highlight arc */}
                <div
                  className={`absolute inset-x-2 top-0.5 rounded-full bg-gradient-to-b from-white/90 via-white/45 to-transparent transition-all duration-200 ${
                    isExpanded ? 'h-3 opacity-100' : 'h-2.5 opacity-80'
                  }`}
                />
                {/* Bottom caustic refraction rim */}
                <div
                  className={`absolute inset-x-3 bottom-0.5 h-1 rounded-full bg-gradient-to-r from-transparent via-emerald-200/60 to-transparent transition-opacity duration-200 ${
                    isExpanded ? 'opacity-100' : 'opacity-65'
                  }`}
                />
              </motion.div>
            </div>

            {items.map((item, idx) => {
              const Icon = item.Icon;
              const isActive =
                item.id === activeTab || (item.id === 'admin-lainnya' && isAdminMoreSubpage);
              const isHighlighted =
                hoveredIndex === idx || (hoveredIndex === null && isActive);

              if (item.isCenterAction) {
                return (
                  <div
                    key={item.id}
                    className="relative z-10 min-w-0 flex flex-col items-center justify-end"
                  >
                    <motion.button
                      type="button"
                      onClick={() => {
                        if (didDragRef.current) return;
                        triggerItem(item);
                      }}
                      whileHover={{ scale: 1.08 }}
                      whileTap={{ scale: 0.92 }}
                      transition={LIQUID_SPRING}
                      aria-label="Absen"
                      className="-mt-6 w-14 h-14 rounded-full bg-brand-600 text-white shadow-xl shadow-brand-600/40 hover:bg-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 flex items-center justify-center border-2 border-white/90"
                    >
                      <Icon className="w-6 h-6" strokeWidth={2.2} />
                    </motion.button>
                    <span className="text-[11px] font-semibold text-brand-700 leading-tight mt-0.5 truncate max-w-full">
                      {item.label}
                    </span>
                  </div>
                );
              }

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (didDragRef.current) return;
                    triggerItem(item);
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative z-10 min-w-0 min-h-[48px] px-0.5 py-1 rounded-full flex flex-col items-center justify-center transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-brand-600 ${
                    isHighlighted
                      ? 'text-brand-700'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <motion.div
                    className="relative flex items-center justify-center"
                    animate={{
                      y: isHighlighted && (hoveredIndex === idx || isPressing) ? -2 : 0,
                      scale: isHighlighted && isPressing && hoveredIndex === idx ? 1.1 : 1,
                    }}
                    transition={LIQUID_SPRING}
                  >
                    <Icon
                      className="w-[22px] h-[22px] shrink-0"
                      strokeWidth={isActive || hoveredIndex === idx ? 2.35 : 1.8}
                      aria-hidden="true"
                    />
                    {item.badgeCount !== undefined && item.badgeCount > 0 && (
                      <span
                        data-testid="verifikasi-badge"
                        className="absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums shadow-xs"
                      >
                        {item.badgeCount > 99 ? '99+' : item.badgeCount}
                      </span>
                    )}
                  </motion.div>
                  <span
                    className={`text-[10.5px] sm:text-[11px] leading-tight mt-0.5 truncate max-w-full ${
                      isActive || hoveredIndex === idx ? 'font-bold' : 'font-medium'
                    }`}
                  >
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </nav>
    </MotionConfig>
  );
}
