import { useState } from 'react';
import {
  Bell,
  BellRing,
  BookOpen,
  CalendarRange,
  CheckCheck,
  Info,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.js';
import { BottomSheet } from '../../components/ui/BottomSheet.js';
import { EmptyState } from '../../components/ui/StateViews.js';

type NotificationFilterCategory = 'semua' | 'absensi' | 'jurnal-izin';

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

  const [activeCategory, setActiveCategory] =
    useState<NotificationFilterCategory>('semua');

  const myNotifs = notifications.filter((n) => n.userId === currentUser?.id);
  const unreadCount = myNotifs.filter((n) => !n.read).length;

  const filteredNotifs = myNotifs.filter((n) => {
    if (activeCategory === 'absensi') return n.category === 'absensi';
    if (activeCategory === 'jurnal-izin')
      return n.category === 'jurnal' || n.category === 'izin';
    return true;
  });

  const absensiCount = myNotifs.filter((n) => n.category === 'absensi').length;
  const jurnalIzinCount = myNotifs.filter(
    (n) => n.category === 'jurnal' || n.category === 'izin'
  ).length;

  const getCategoryMeta = (category: string) => {
    switch (category) {
      case 'absensi':
        return {
          label: 'Presensi',
          Icon: BellRing,
          tone: 'text-amber-700 bg-amber-50 border-amber-200',
        };
      case 'jurnal':
        return {
          label: 'Jurnal Kegiatan',
          Icon: BookOpen,
          tone: 'text-brand-700 bg-brand-50 border-brand-200',
        };
      case 'izin':
        return {
          label: 'Izin & Sakit',
          Icon: CalendarRange,
          tone: 'text-sky-700 bg-sky-50 border-sky-200',
        };
      default:
        return {
          label: 'Sistem',
          Icon: Info,
          tone: 'text-slate-700 bg-slate-50 border-slate-200',
        };
    }
  };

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
            className="w-full min-h-[48px] rounded-xl bg-brand-50 hover:bg-brand-100 text-brand-700 font-semibold text-sm flex items-center justify-center gap-2 transition-colors interactive-press"
          >
            <CheckCheck className="w-4 h-4" />
            <span>Tandai semua dibaca</span>
          </button>
        ) : undefined
      }
    >
      {/* Category Filter Tabs */}
      {myNotifs.length > 0 && (
        <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl mb-3 overflow-x-auto scrollbar-none">
          <button
            type="button"
            onClick={() => setActiveCategory('semua')}
            className={`min-h-[32px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
              activeCategory === 'semua'
                ? 'bg-white text-brand-700 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Semua ({myNotifs.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveCategory('absensi')}
            className={`min-h-[32px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors inline-flex items-center gap-1.5 ${
              activeCategory === 'absensi'
                ? 'bg-white text-brand-700 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BellRing className="w-3.5 h-3.5" />
            <span>Presensi ({absensiCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveCategory('jurnal-izin')}
            className={`min-h-[32px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors inline-flex items-center gap-1.5 ${
              activeCategory === 'jurnal-izin'
                ? 'bg-white text-brand-700 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Jurnal & Izin ({jurnalIzinCount})</span>
          </button>
        </div>
      )}

      {filteredNotifs.length === 0 ? (
        <EmptyState
          icon={Bell}
          title={
            activeCategory === 'semua'
              ? 'Belum Ada Notifikasi'
              : 'Tidak Ada Notifikasi pada Kategori Ini'
          }
          description="Pemberitahuan mengenai pengingat absensi, jurnal kegiatan, dan permohonan izin akan muncul di sini."
        />
      ) : (
        <div className="space-y-2.5">
          {filteredNotifs.map((n) => {
            const meta = getCategoryMeta(n.category);
            const MetaIcon = meta.Icon;

            return (
              <button
                key={n.id}
                type="button"
                onClick={() => markNotificationRead(n.id)}
                className={`w-full text-left p-3.5 rounded-2xl border transition-colors interactive-press ${
                  n.read
                    ? 'bg-white border-slate-200/70 hover:bg-slate-50/80'
                    : 'bg-brand-50/60 border-brand-200 hover:bg-brand-50'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${meta.tone}`}
                  >
                    <MetaIcon className="w-4 h-4" />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-sm font-bold text-slate-900">{n.title}</span>
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600">
                          {meta.label}
                        </span>
                      </div>
                      {!n.read && (
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-brand-600 text-white shrink-0">
                          Baru
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{n.message}</p>
                    <p className="text-[11px] text-slate-400 mt-2 tabular-nums">{n.createdAt}</p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </BottomSheet>
  );
}
