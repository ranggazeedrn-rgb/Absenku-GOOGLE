import { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { useApp } from '../../context/AppContext.js';
import { getWibTimeParts } from '../../utils/attendanceLogic.js';
import { AvatarMenu } from '../../components/layout/TopHeader.js';

export function SiswaBeranda({
  onOpenNotifications,
  onOpenProfile,
}: {
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
}) {
  const { currentUser, notifications } = useApp();
  const [wib, setWib] = useState(() => getWibTimeParts());

  useEffect(() => {
    const id = setInterval(() => {
      setWib(getWibTimeParts());
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const unreadCount = notifications.filter(
    (n) => n.userId === currentUser?.id && !n.read
  ).length;

  return (
    <div className="min-h-dvh flex flex-col justify-between pb-floating-nav">
      {/* Top-right corner: ONLY bell icon (with badge) and avatar */}
      <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 pt-4 flex items-center justify-end gap-1.5">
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

      {/* Center: ONLY large ticking WIB digital clock and full Indonesian date */}
      <main className="flex-1 flex flex-col items-center justify-center px-6 text-center select-none">
        <div
          data-testid="siswa-clock"
          className="tabular-nums font-extrabold tracking-tight text-slate-900 text-[clamp(3.25rem,13vw,6.25rem)] leading-none"
        >
          {wib.timeFormatted}
        </div>
        <div className="mt-2 text-base sm:text-lg font-bold tracking-wide text-brand-600">
          WIB
        </div>
        <p
          data-testid="siswa-date"
          className="mt-4 text-base sm:text-xl font-medium text-slate-600"
        >
          {wib.fullDateIndonesian}
        </p>
      </main>

      <div aria-hidden="true" className="h-6" />
    </div>
  );
}
