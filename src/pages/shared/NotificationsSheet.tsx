import { Bell, CheckCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext.js';
import { BottomSheet } from '../../components/ui/BottomSheet.js';
import { EmptyState } from '../../components/ui/StateViews.js';

export function NotificationsSheet({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const {
    currentUser,
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
  } = useApp();

  const myNotifs = notifications.filter((n) => n.userId === currentUser?.id);
  const unreadCount = myNotifs.filter((n) => !n.read).length;

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Notifikasi"
      subtitle={
        unreadCount > 0
          ? `${unreadCount} pemberitahuan belum dibaca`
          : 'Semua pemberitahuan sudah dibaca'
      }
      footer={
        myNotifs.length > 0 && unreadCount > 0 ? (
          <button
            type="button"
            onClick={markAllNotificationsRead}
            className="w-full min-h-[48px] rounded-xl bg-brand-50 hover:bg-brand-100 text-brand-700 font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            <CheckCheck className="w-4 h-4" />
            <span>Tandai semua dibaca</span>
          </button>
        ) : undefined
      }
    >
      {myNotifs.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="Belum Ada Notifikasi"
          description="Pemberitahuan mengenai absensi, jurnal kegiatan, dan izin akan muncul di sini."
        />
      ) : (
        <div className="space-y-2.5">
          {myNotifs.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => markNotificationRead(n.id)}
              className={`w-full text-left p-3.5 rounded-2xl border transition-colors ${
                n.read
                  ? 'bg-white border-slate-200/70'
                  : 'bg-brand-50/60 border-brand-200'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-sm font-bold text-slate-900">{n.title}</span>
                {!n.read && (
                  <span className="text-[11px] font-semibold text-brand-700 shrink-0">
                    Baru
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">{n.message}</p>
              <p className="text-[11px] text-slate-400 mt-2">{n.createdAt}</p>
            </button>
          ))}
        </div>
      )}
    </BottomSheet>
  );
}
