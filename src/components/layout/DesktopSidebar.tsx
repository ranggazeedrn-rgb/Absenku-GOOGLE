import {
  BookOpen,
  Building2,
  CalendarClock,
  CalendarDays,
  CheckSquare,
  DatabaseBackup,
  FileSpreadsheet,
  GraduationCap,
  History,
  Home,
  LayoutDashboard,
  LogOut,
  MapPin,
  QrCode,
  ScanLine,
  Settings,
  ShieldCheck,
  UserCircle2,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import { motion } from 'motion/react';
import { useApp } from '../../context/AppContext.js';
import type { PermissionKey, UserRole } from '../../types/absenku.js';
import { getEffectiveRoleName } from '../../utils/rbac.js';
import { AbsenKuLogo } from '../ui/AbsenKuLogo.js';
import { SNAPPY_SPRING } from '../ui/MotionPrimitives.js';
import { getPendingResetSummary } from '../../utils/passwordResetTimer.js';
import { useNowTick } from '../ui/ResetCountdownBadge.js';

interface SidebarItem {
  id: string;
  label: string;
  Icon: typeof Home;
  permission?: PermissionKey;
  badgeCount?: number;
}

interface SidebarGroup {
  title: string;
  items: SidebarItem[];
}

export function DesktopSidebar({
  role,
  permissions,
  activeRoute,
  pendingVerificationCount = 0,
  pendingResetCount = 0,
  onSelectRoute,
  onOpenAbsenSheet,
}: {
  role: UserRole;
  permissions: Set<PermissionKey>;
  activeRoute: string;
  pendingVerificationCount?: number;
  pendingResetCount?: number;
  onSelectRoute: (routeId: string) => void;
  onOpenAbsenSheet: () => void;
}) {
  const { currentUser, roles, passwordResetRequests, logout } = useApp();
  const [hoveredItemId, setHoveredItemId] = useState<string | null>(null);
  const nowMs = useNowTick(pendingResetCount > 0);
  const pendingSummary =
    pendingResetCount > 0 ? getPendingResetSummary(passwordResetRequests, nowMs) : null;

  if (!currentUser) return null;

  const can = (perm?: PermissionKey) => !perm || permissions.has(perm);

  const groups: SidebarGroup[] = [];

  if (role === 'siswa') {
    const siswaItems: SidebarItem[] = [
      { id: 'siswa-beranda', label: 'Beranda', Icon: Home, permission: 'siswa-beranda' },
      { id: 'siswa-jurnal', label: 'Jurnal Kegiatan', Icon: BookOpen, permission: 'siswa-jurnal' },
      { id: 'siswa-riwayat', label: 'Riwayat Kehadiran', Icon: CalendarClock, permission: 'siswa-riwayat' },
      { id: 'siswa-izin', label: 'Izin & Sakit', Icon: FileSpreadsheet, permission: 'siswa-izin' },
    ];
    groups.push({
      title: 'Menu PKL',
      items: siswaItems.filter((it) => can(it.permission)),
    });
  } else if (role === 'pembimbing') {
    const pembimbingItems: SidebarItem[] = [
      { id: 'pembimbing-beranda', label: 'Beranda', Icon: Home, permission: 'pembimbing-beranda' },
      { id: 'pembimbing-siswa', label: 'Siswa & Penilaian', Icon: Users, permission: 'pembimbing-siswa' },
      {
        id: 'pembimbing-verifikasi',
        label: 'Verifikasi',
        Icon: CheckSquare,
        permission: 'pembimbing-verifikasi',
        badgeCount: pendingVerificationCount,
      },
      { id: 'pembimbing-qr', label: 'QR Absensi', Icon: QrCode, permission: 'pembimbing-qr' },
      { id: 'pembimbing-rekap', label: 'Rekap Kehadiran', Icon: FileSpreadsheet, permission: 'pembimbing-rekap' },
    ];
    groups.push({
      title: 'Bimbingan PKL',
      items: pembimbingItems.filter((it) => can(it.permission)),
    });
  }

  // Admin / elevated custom role groups
  const operasionalRaw: SidebarItem[] = [
    { id: 'admin-dasbor', label: 'Dasbor Admin', Icon: LayoutDashboard, permission: 'admin-dasbor' },
    {
      id: 'admin-pengguna',
      label: 'Kelola Pengguna',
      Icon: Users,
      permission: 'admin-pengguna',
      badgeCount: pendingResetCount,
    },
    { id: 'admin-lokasi', label: 'Unit Kerja & QR', Icon: Building2, permission: 'admin-lokasi' },
    { id: 'admin-laporan', label: 'Laporan Kehadiran', Icon: FileSpreadsheet, permission: 'admin-laporan' },
  ];
  const operasional = operasionalRaw.filter((it) => can(it.permission));

  const masterDataRaw: SidebarItem[] = [
    { id: 'admin-penempatan', label: 'Penempatan', Icon: MapPin, permission: 'admin-penempatan' },
    { id: 'admin-angkatan', label: 'Angkatan PKL', Icon: GraduationCap, permission: 'admin-angkatan' },
    { id: 'admin-libur', label: 'Hari Libur', Icon: CalendarDays, permission: 'admin-libur' },
  ];
  const masterData = masterDataRaw.filter((it) => can(it.permission));

  const sistemRaw: SidebarItem[] = [
    {
      id: 'admin-peran',
      label: 'Manajemen Peran',
      Icon: ShieldCheck,
      permission: permissions.has('action.manage_roles') ? undefined : 'admin-peran',
    },
    { id: 'admin-pengaturan', label: 'Pengaturan Sistem', Icon: Settings, permission: 'admin-pengaturan' },
    { id: 'admin-backup', label: 'Backup Data', Icon: DatabaseBackup, permission: 'admin-backup' },
    { id: 'admin-audit', label: 'Audit Log', Icon: History, permission: 'admin-audit' },
  ];
  const sistem = sistemRaw.filter((it) =>
    it.id === 'admin-peran'
      ? permissions.has('admin-peran') || permissions.has('action.manage_roles')
      : can(it.permission)
  );

  if (operasional.length > 0) {
    groups.push({ title: role === 'admin' ? 'Operasional' : 'Akses Tambahan', items: operasional });
  }
  if (masterData.length > 0) {
    groups.push({ title: 'Data Master', items: masterData });
  }
  if (sistem.length > 0) {
    groups.push({ title: 'Sistem & Keamanan', items: sistem });
  }

  const profileRoute = `${role}-profil`;

  return (
    <aside
      aria-label="Navigasi desktop"
      onMouseLeave={() => setHoveredItemId(null)}
      className="hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 lg:left-0 lg:w-[260px] desktop-glass-sidebar z-30"
    >
      {/* Brand Lockup */}
      <div className="h-16 px-5 flex items-center gap-3 border-b border-slate-200/45 shrink-0">
        <AbsenKuLogo size="sm" />
        <div className="min-w-0">
          <span className="text-base font-extrabold tracking-tight text-slate-900 block leading-none">
            AbsenKu
          </span>
          <span className="text-[11px] font-semibold text-brand-700 mt-1 block truncate">
            Universitas Mayasari Bakti
          </span>
        </div>
      </div>

      {/* Primary Action for Siswa */}
      {role === 'siswa' && permissions.has('siswa-absen') && (
        <div className="px-4 pt-4">
          <button
            type="button"
            onClick={onOpenAbsenSheet}
            className="w-full min-h-[44px] px-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-xs transition-colors whitespace-nowrap interactive-press"
          >
            <ScanLine className="w-4 h-4 shrink-0" />
            <span>Presensi QR / Barcode</span>
          </button>
        </div>
      )}

      {/* Navigation Groups */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {groups.map((group) => (
          <div key={group.title} className="space-y-1">
            <p className="px-3 text-[11px] font-semibold text-slate-500/80 tracking-wide">
              {group.title}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.Icon;
                const isActive = activeRoute === item.id;
                const isHovered = hoveredItemId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectRoute(item.id)}
                    onMouseEnter={() => setHoveredItemId(item.id)}
                    onFocus={() => setHoveredItemId(item.id)}
                    onBlur={() => setHoveredItemId(null)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`group relative w-full min-h-[42px] px-3 rounded-xl text-sm font-semibold flex items-center justify-between gap-2 transition-colors whitespace-nowrap interactive-press ${
                      isActive
                        ? 'text-brand-800'
                        : isHovered
                          ? 'text-brand-800'
                          : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="desktop-sidebar-active-bg"
                        animate={{ scale: isHovered ? 1.02 : 1 }}
                        transition={SNAPPY_SPRING}
                        aria-hidden="true"
                        className="absolute inset-0 rounded-xl clear-bubble-active overflow-hidden pointer-events-none"
                      >
                        <span className="absolute inset-x-2.5 top-0.5 h-2 rounded-full bg-gradient-to-b from-white/85 to-transparent" />
                      </motion.span>
                    )}
                    {!isActive && isHovered && (
                      <motion.span
                        layoutId="desktop-sidebar-hover-bubble"
                        data-testid="desktop-clear-bubble"
                        initial={{ opacity: 0.6, scale: 0.96 }}
                        animate={{ opacity: 1, scale: 1.02 }}
                        exit={{ opacity: 0, scale: 0.96 }}
                        transition={SNAPPY_SPRING}
                        aria-hidden="true"
                        className="absolute inset-0 rounded-xl clear-bubble-pill overflow-hidden pointer-events-none"
                      >
                        <span className="absolute inset-x-2.5 top-0.5 h-2.5 rounded-full bg-gradient-to-b from-white/90 via-white/45 to-transparent" />
                        <span className="absolute inset-x-4 bottom-0.5 h-0.5 rounded-full bg-gradient-to-r from-transparent via-emerald-200/70 to-transparent" />
                      </motion.span>
                    )}
                    <span className="relative z-10 flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-[18px] h-[18px] shrink-0 transition-transform duration-200 ${
                          isHovered ? 'scale-110 translate-x-0.5 text-brand-600' : isActive ? 'text-brand-600' : 'text-slate-400'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                      <span className="relative z-10 inline-flex items-center gap-1 shrink-0">
                        {item.id === 'admin-pengguna' && pendingSummary?.countdown && (
                          <span
                            data-testid="sidebar-reset-countdown"
                            className="px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-bold tabular-nums"
                          >
                            {pendingSummary.countdown.formatted}
                          </span>
                        )}
                        <span
                          className="min-w-[20px] h-5 px-1.5 rounded-full bg-amber-500 text-white text-[10px] font-extrabold inline-flex items-center justify-center tabular-nums shadow-2xs"
                        >
                          {item.badgeCount}
                        </span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Account Footer */}
      <div className="p-3 border-t border-slate-200/45 space-y-1 shrink-0">
        <button
          type="button"
          onClick={() => onSelectRoute(profileRoute)}
          onMouseEnter={() => setHoveredItemId(profileRoute)}
          aria-current={activeRoute === profileRoute ? 'page' : undefined}
          className={`relative w-full px-3 py-2.5 rounded-xl flex items-center gap-2.5 text-left transition-colors interactive-press ${
            activeRoute === profileRoute
              ? 'text-brand-800'
              : 'text-slate-800'
          }`}
        >
          {(activeRoute === profileRoute || hoveredItemId === profileRoute) && (
            <motion.span
              layoutId={
                activeRoute === profileRoute
                  ? 'desktop-sidebar-active-bg'
                  : 'desktop-sidebar-hover-bubble'
              }
              transition={SNAPPY_SPRING}
              aria-hidden="true"
              className={`absolute inset-0 rounded-xl pointer-events-none overflow-hidden ${
                activeRoute === profileRoute ? 'clear-bubble-active' : 'clear-bubble-pill'
              }`}
            >
              <span className="absolute inset-x-2.5 top-0.5 h-2 rounded-full bg-gradient-to-b from-white/85 to-transparent" />
            </motion.span>
          )}
          <span className="relative z-10 w-8 h-8 rounded-full bg-brand-600 text-white text-xs font-bold flex items-center justify-center shrink-0 shadow-xs">
            {currentUser.avatarInitials}
          </span>
          <div className="relative z-10 min-w-0 flex-1">
            <p className="text-xs font-bold text-slate-900 truncate">{currentUser.name}</p>
            <p className="text-[11px] text-slate-500 truncate">
              {getEffectiveRoleName(currentUser, roles)}
            </p>
          </div>
          <UserCircle2 className="relative z-10 w-4 h-4 text-slate-400 shrink-0" />
        </button>

        <button
          type="button"
          onClick={logout}
          onMouseEnter={() => setHoveredItemId('logout-action')}
          className="relative w-full min-h-[40px] px-3 rounded-xl text-xs font-semibold text-rose-600 flex items-center gap-2 transition-colors interactive-press"
        >
          {hoveredItemId === 'logout-action' && (
            <motion.span
              layoutId="desktop-sidebar-hover-bubble"
              transition={SNAPPY_SPRING}
              aria-hidden="true"
              className="absolute inset-0 rounded-xl clear-bubble-pill pointer-events-none"
            />
          )}
          <LogOut className="relative z-10 w-4 h-4 shrink-0" />
          <span className="relative z-10">Keluar dari Akun</span>
        </button>
      </div>
    </aside>
  );
}
