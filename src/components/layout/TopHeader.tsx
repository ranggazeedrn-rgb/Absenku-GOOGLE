import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bell,
  ChevronDown,
  LogOut,
  User as UserIcon,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.js';
import { getEffectiveRoleName } from '../../utils/rbac.js';
import { BrandLogo } from '../ui/BrandLogo.js';
import { SMOOTH_EASE } from '../ui/MotionPrimitives.js';

export function AvatarMenu({
  onOpenProfile,
  compact = false,
}: {
  onOpenProfile: () => void;
  compact?: boolean;
}) {
  const { currentUser, roles, logout } = useApp();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [open]);

  if (!currentUser) return null;

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Menu akun ${currentUser.name}`}
        className="min-h-[48px] min-w-[48px] flex items-center justify-center gap-2 rounded-full pl-1 pr-1 sm:pr-2.5 py-1 border border-transparent hover:border-white/85 hover:bg-white/55 hover:shadow-[0_4px_14px_rgba(10,122,90,0.1),inset_0_1.5px_1px_rgba(255,255,255,0.95)] transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-brand-600 interactive-press"
      >
        <span className="w-9 h-9 rounded-full bg-brand-600 text-white text-xs font-bold flex items-center justify-center shrink-0 shadow-xs">
          {currentUser.avatarInitials}
        </span>
        {!compact && (
          <span className="hidden sm:flex items-center gap-1 text-left">
            <span
              className="text-xs font-semibold text-slate-800 max-w-[180px] truncate"
              title={currentUser.name}
            >
              {currentUser.name}
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-slate-500 transition-transform duration-180 ${
                open ? 'rotate-180' : ''
              }`}
            />
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.97 }}
            transition={{ duration: 0.16, ease: SMOOTH_EASE }}
            role="menu"
            className="absolute right-0 mt-1.5 w-52 bg-white rounded-2xl shadow-xl border border-slate-200/80 py-1.5 z-50 origin-top-right"
          >
            <div className="px-3.5 py-2 border-b border-slate-100">
              <p className="text-xs font-bold text-slate-900 truncate">{currentUser.name}</p>
              <p className="text-[11px] text-slate-500 truncate">
                {getEffectiveRoleName(currentUser, roles)} · {currentUser.email}
              </p>
            </div>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onOpenProfile();
              }}
              className="w-full min-h-[44px] px-3.5 flex items-center gap-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <UserIcon className="w-4 h-4 text-slate-500" />
              <span>Profil</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                logout();
              }}
              className="w-full min-h-[44px] px-3.5 flex items-center gap-2.5 text-sm font-medium text-rose-600 hover:bg-rose-50 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span>Keluar</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function TopHeader({
  title,
  subtitle,
  onOpenNotifications,
  onOpenProfile,
  showBell = true,
  rightSlot,
}: {
  title: string;
  subtitle?: string;
  onOpenNotifications?: () => void;
  onOpenProfile: () => void;
  showBell?: boolean;
  rightSlot?: React.ReactNode;
}) {
  const {
    currentUser,
    notifications,
    isSyncing,
    refreshData,
    synchronizedClock,
    clockOffsetMs,
  } = useApp();
  const unreadCount = notifications.filter(
    (n) => n.userId === currentUser?.id && !n.read
  ).length;

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/70">
      {isSyncing && (
        <div
          aria-hidden="true"
          className="h-0.5 w-full bg-brand-100 overflow-hidden absolute top-0 left-0"
        >
          <div className="h-full w-1/3 bg-brand-600 animate-pulse" />
        </div>
      )}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="lg:hidden shrink-0">
            <BrandLogo variant="icon" size="sm" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 truncate">{title}</h1>
            {subtitle && (
              <p className="text-xs text-slate-500 truncate">{subtitle}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Synchronized Server Time with Milliseconds Badge */}
          <div
            data-testid="header-sync-clock"
            className="hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/80 border border-slate-200/80 text-xs font-bold text-slate-800 tabular-nums select-none shadow-2xs"
            title={`Jam Server Kampus (WIB) tersinkronisasi presisi milidetik (Offset: ${clockOffsetMs}ms)`}
          >
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
            <span>{synchronizedClock.timeFormatted}</span>
            <span className="text-[11px] font-mono text-brand-600 font-semibold">
              .{synchronizedClock.millisFormatted}
            </span>
            <span className="text-[10px] text-slate-400 font-medium ml-0.5">WIB</span>
          </div>

          {rightSlot}
          <button
            type="button"
            onClick={() => void refreshData()}
            disabled={isSyncing}
            aria-label="Segarkan data dari server"
            title="Segarkan data"
            className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-slate-500 border border-transparent hover:border-white/85 hover:bg-white/55 hover:text-brand-700 hover:shadow-[0_4px_14px_rgba(10,122,90,0.1),inset_0_1.5px_1px_rgba(255,255,255,0.95)] transition-colors duration-200 disabled:opacity-50"
          >
            <svg
              className={`w-4 h-4 ${isSyncing ? 'animate-spin text-brand-600' : ''}`}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
              <path d="M3 3v5h5" />
              <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
              <path d="M16 16h5v5" />
            </svg>
          </button>
          {showBell && onOpenNotifications && (
            <button
              type="button"
              onClick={onOpenNotifications}
              aria-label={
                unreadCount > 0
                  ? `Notifikasi (${unreadCount} belum dibaca)`
                  : 'Notifikasi'
              }
              className="relative min-w-[48px] min-h-[48px] rounded-full flex items-center justify-center text-slate-600 border border-transparent hover:border-white/85 hover:bg-white/55 hover:text-brand-700 hover:shadow-[0_4px_14px_rgba(10,122,90,0.1),inset_0_1.5px_1px_rgba(255,255,255,0.95)] transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-brand-600"
            >
              <Bell className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute top-2.5 right-2.5 min-w-[18px] h-[18px] px-1 rounded-full bg-brand-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>
          )}
          <AvatarMenu onOpenProfile={onOpenProfile} />
        </div>
      </div>
    </header>
  );
}
