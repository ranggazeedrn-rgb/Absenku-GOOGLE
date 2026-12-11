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
import { motion } from 'motion/react';
import { useApp } from '../../context/AppContext.js';
import type { PermissionKey, UserRole } from '../../types/absenku.js';
import { getEffectiveRoleName } from '../../utils/rbac.js';
import { AbsenKuLogo } from '../ui/AbsenKuLogo.js';
import { SNAPPY_SPRING } from '../ui/MotionPrimitives.js';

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
  const { currentUser, roles, logout } = useApp();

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
      className="hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 lg:left-0 lg:w-[260px] bg-white border-r border-slate-200/80 z-30"
    >
      {/* Brand Lockup */}
      <div className="h-16 px-5 flex items-center gap-3 border-b border-slate-100 shrink-0">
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
            <p className="px-3 text-[11px] font-semibold text-slate-400 tracking-wide">
              {group.title}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.Icon;
                const isActive = activeRoute === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectRoute(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`relative w-full min-h-[42px] px-3 rounded-xl text-sm font-semibold flex items-center justify-between gap-2 transition-colors whitespace-nowrap interactive-press ${
                      isActive
                        ? 'text-brand-800'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="desktop-sidebar-active-bg"
                        transition={SNAPPY_SPRING}
                        aria-hidden="true"
                        className="absolute inset-0 rounded-xl bg-brand-50 border border-brand-200/60"
                      />
                    )}
                    <span className="relative z-10 flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-[18px] h-[18px] shrink-0 transition-colors ${
                          isActive ? 'text-brand-600' : 'text-slate-400'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                      <span className="relative z-10 text-[11px] font-bold text-brand-700 tabular-nums shrink-0">
                        {item.badgeCount}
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
      <div className="p-3 border-t border-slate-100 space-y-1 shrink-0">
        <button
          type="button"
          onClick={() => onSelectRoute(profileRoute)}
          aria-current={activeRoute === profileRoute ? 'page' : undefined}
          className={`w-full px-3 py-2.5 rounded-xl flex items-center gap-2.5 text-left transition-colors ${
            activeRoute === profileRoute
              ? 'bg-brand-50 text-brand-800'
              : 'hover:bg-slate-50 text-slate-800'
          }`}
        >
          <span className="w-8 h-8 rounded-full bg-brand-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
            {currentUser.avatarInitials}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-slate-900 truncate">{currentUser.name}</p>
            <p className="text-[11px] text-slate-500 truncate">
              {getEffectiveRoleName(currentUser, roles)}
            </p>
          </div>
          <UserCircle2 className="w-4 h-4 text-slate-400 shrink-0" />
        </button>

        <button
          type="button"
          onClick={logout}
          className="w-full min-h-[40px] px-3 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 flex items-center gap-2 transition-colors"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>Keluar dari Akun</span>
        </button>
      </div>
    </aside>
  );
}
