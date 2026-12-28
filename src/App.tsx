import { useCallback, useEffect, useMemo, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { MotionConfig } from 'motion/react';
import { AppProvider, useApp } from './context/AppContext.js';
import { ToastContainer } from './components/ui/ToastContainer.js';
import { EmptyState, ErrorBoundary } from './components/ui/StateViews.js';
import { PageTransition } from './components/ui/MotionPrimitives.js';
import { DesktopSidebar } from './components/layout/DesktopSidebar.js';
import { FloatingNav, type NavTabId } from './components/layout/FloatingNav.js';
import { TopHeader } from './components/layout/TopHeader.js';
import { countPendingVerifications } from './utils/attendanceLogic.js';
import { pathToRouteId, routeIdToPath } from './utils/routing.js';
import type { PermissionKey } from './types/absenku.js';

import { LandingPage } from './pages/LandingPage.js';
import { LoginPage } from './pages/LoginPage.js';
import { NotificationsSheet } from './pages/shared/NotificationsSheet.js';
import { ProfileView } from './pages/shared/ProfileView.js';

import { SiswaBeranda } from './pages/siswa/SiswaBeranda.js';
import { AbsenSheet } from './pages/siswa/AbsenSheet.js';
import { SiswaJurnal } from './pages/siswa/SiswaJurnal.js';
import { SiswaRiwayat } from './pages/siswa/SiswaRiwayat.js';
import { SiswaIzin } from './pages/siswa/SiswaIzin.js';

import { PembimbingBeranda } from './pages/pembimbing/PembimbingBeranda.js';
import { PembimbingSiswa } from './pages/pembimbing/PembimbingSiswa.js';
import { PembimbingVerifikasi } from './pages/pembimbing/PembimbingVerifikasi.js';
import { PembimbingQrAbsensi } from './pages/pembimbing/PembimbingQrAbsensi.js';
import { PembimbingRekap } from './pages/pembimbing/PembimbingRekap.js';

import { AdminDasbor } from './pages/admin/AdminDasbor.js';
import { AdminPengguna } from './pages/admin/AdminPengguna.js';
import { AdminLokasi } from './pages/admin/AdminLokasi.js';
import { AdminLaporan } from './pages/admin/AdminLaporan.js';
import { AdminPeran } from './pages/admin/AdminPeran.js';
import { AdminJadwalSeragam } from './pages/admin/AdminJadwalSeragam.js';
import {
  AdminAngkatan,
  AdminHariLibur,
  AdminPenempatan,
} from './pages/admin/AdminMasterPages.js';
import {
  AdminAuditLog,
  AdminBackup,
  AdminMoreSheet,
  AdminPengaturan,
} from './pages/admin/AdminSystemPages.js';

function getFirstAllowedRoute(
  role: 'siswa' | 'pembimbing' | 'admin',
  hasPermission: (p: PermissionKey) => boolean
): string {
  const candidates: PermissionKey[] =
    role === 'siswa'
      ? ['siswa-beranda', 'siswa-jurnal', 'siswa-riwayat', 'siswa-izin']
      : role === 'pembimbing'
      ? [
          'pembimbing-beranda',
          'pembimbing-siswa',
          'pembimbing-verifikasi',
          'pembimbing-qr',
          'pembimbing-rekap',
          'admin-laporan',
          'pembimbing-profil',
        ]
      : [
          'admin-dasbor',
          'admin-pengguna',
          'admin-lokasi',
          'admin-laporan',
          'admin-peran',
          'admin-penempatan',
          'admin-angkatan',
          'admin-libur',
          'admin-pengaturan',
          'admin-backup',
          'admin-audit',
        ];

  const found = candidates.find((p) => hasPermission(p));
  return found ?? `${role}-profil`;
}

function isRouteAllowedForUser(
  routeId: string,
  role: 'siswa' | 'pembimbing' | 'admin',
  hasPermission: (p: PermissionKey) => boolean
): boolean {
  if (routeId === `${role}-profil`) return true;
  if (routeId === 'admin-peran') {
    return hasPermission('admin-peran') || hasPermission('action.manage_roles');
  }
  if (routeId === 'admin-jadwal-seragam') {
    return hasPermission('admin-angkatan') || hasPermission('admin-pengaturan');
  }
  return hasPermission(routeId as PermissionKey);
}

function AppShell() {
  const {
    currentUser,
    journals,
    leaves,
    effectivePermissions,
    hasPermission,
  } = useApp();

  const [publicPage, setPublicPage] = useState<'landing' | 'login'>(() => {
    if (typeof window !== 'undefined' && window.location.pathname.replace(/\/+$/, '') === '/login') {
      return 'login';
    }
    return 'landing';
  });

  const [activeRoute, setActiveRoute] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return pathToRouteId(window.location.pathname) ?? 'siswa-beranda';
    }
    return 'siswa-beranda';
  });
  const [absenSheetOpen, setAbsenSheetOpen] = useState(false);
  const [adminMoreOpen, setAdminMoreOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const goToLogin = useCallback(() => {
    setPublicPage('login');
    if (typeof window !== 'undefined') {
      if (window.location.pathname !== '/login') {
        window.history.pushState({ publicPage: 'login' }, '', '/login');
      }
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, []);

  const goToLanding = useCallback(() => {
    setPublicPage('landing');
    if (typeof window !== 'undefined') {
      if (window.location.pathname !== '/') {
        window.history.pushState({ publicPage: 'landing' }, '', '/');
      }
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, []);

  const navigateTo = useCallback((routeId: string, replace = false) => {
    setActiveRoute(routeId);
    if (typeof window !== 'undefined') {
      const targetPath = routeIdToPath(routeId);
      if (window.location.pathname !== targetPath) {
        if (replace) {
          window.history.replaceState({ routeId }, '', targetPath);
        } else {
          window.history.pushState({ routeId }, '', targetPath);
        }
      }
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, []);

  // Resolve initial URL or reset landing tab whenever role/user changes
  useEffect(() => {
    if (!currentUser) {
      if (typeof window !== 'undefined') {
        const normalized = window.location.pathname.replace(/\/+$/, '') || '/';
        if (normalized === '/login') {
          setPublicPage('login');
        } else {
          setPublicPage('landing');
          if (normalized !== '/') {
            window.history.replaceState(null, '', '/');
          }
        }
      }
      return;
    }

    const fromPath =
      typeof window !== 'undefined' ? pathToRouteId(window.location.pathname) : null;
    if (fromPath && isRouteAllowedForUser(fromPath, currentUser.role, hasPermission)) {
      navigateTo(fromPath, true);
    } else {
      navigateTo(getFirstAllowedRoute(currentUser.role, hasPermission), true);
    }
  }, [currentUser?.id, currentUser?.role, currentUser?.customRoleId]);

  // Listen to browser Back/Forward buttons
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      if (!currentUser) {
        const normalized = window.location.pathname.replace(/\/+$/, '') || '/';
        setPublicPage(normalized === '/login' ? 'login' : 'landing');
        return;
      }
      const parsed = pathToRouteId(window.location.pathname);
      if (parsed && isRouteAllowedForUser(parsed, currentUser.role, hasPermission)) {
        setActiveRoute(parsed);
      } else {
        setActiveRoute(getFirstAllowedRoute(currentUser.role, hasPermission));
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [currentUser, currentUser?.id, currentUser?.role, hasPermission]);

  const pendingForSupervisor = useMemo(() => {
    if (currentUser?.role !== 'pembimbing' || !hasPermission('pembimbing-verifikasi')) return 0;
    return countPendingVerifications(journals, leaves, currentUser.id).total;
  }, [currentUser?.id, currentUser?.role, journals, leaves, hasPermission]);

  const hasAnyAdminMoreAccess = useMemo(
    () =>
      hasPermission('admin-peran') ||
      hasPermission('action.manage_roles') ||
      hasPermission('admin-penempatan') ||
      hasPermission('admin-angkatan') ||
      hasPermission('admin-libur') ||
      hasPermission('admin-pengaturan') ||
      hasPermission('admin-backup') ||
      hasPermission('admin-audit'),
    [hasPermission]
  );

  if (!currentUser) {
    return (
      <>
        {publicPage === 'login' ? (
          <LoginPage onBackToHome={goToLanding} />
        ) : (
          <LandingPage onNavigateToLogin={goToLogin} />
        )}
        <ToastContainer />
      </>
    );
  }

  const openProfile = () => navigateTo(`${currentUser.role}-profil`);
  const openNotifications = () => setNotifOpen(true);
  const fallbackRoute = getFirstAllowedRoute(currentUser.role, hasPermission);

  const renderRestrictedView = (menuLabel: string) => (
    <div className="min-h-dvh pb-floating-nav">
      <TopHeader
        title="Akses Menu Dibatasi"
        subtitle="Hak akses menu ini tidak diaktifkan untuk peran Anda"
        onOpenNotifications={openNotifications}
        onOpenProfile={openProfile}
      />
      <main className="max-w-lg mx-auto px-4 py-10">
        <EmptyState
          icon={ShieldAlert}
          title={`Menu ${menuLabel} Tidak Diizinkan`}
          description="Administrator belum memberikan izin akses ke menu ini pada peran atau akun Anda."
          actionLabel="Kembali ke Menu Tersedia"
          onAction={() => navigateTo(fallbackRoute)}
        />
      </main>
    </div>
  );

  const renderMainContent = () => {
    switch (activeRoute) {
      // Siswa routes
      case 'siswa-beranda':
        return hasPermission('siswa-beranda') ? (
          <SiswaBeranda
            onOpenNotifications={openNotifications}
            onOpenProfile={openProfile}
            onOpenAbsenSheet={() => setAbsenSheetOpen(true)}
          />
        ) : (
          renderRestrictedView('Beranda')
        );
      case 'siswa-jurnal':
        return hasPermission('siswa-jurnal') ? (
          <SiswaJurnal onOpenNotifications={openNotifications} onOpenProfile={openProfile} />
        ) : (
          renderRestrictedView('Jurnal')
        );
      case 'siswa-riwayat':
        return hasPermission('siswa-riwayat') ? (
          <SiswaRiwayat onOpenNotifications={openNotifications} onOpenProfile={openProfile} />
        ) : (
          renderRestrictedView('Riwayat')
        );
      case 'siswa-izin':
        return hasPermission('siswa-izin') ? (
          <SiswaIzin onOpenNotifications={openNotifications} onOpenProfile={openProfile} />
        ) : (
          renderRestrictedView('Izin & Sakit')
        );
      case 'siswa-profil':
        return (
          <div className="min-h-dvh pb-floating-nav">
            <TopHeader
              title="Profil Mahasiswa"
              subtitle="Informasi akun dan pengaturan kata sandi"
              onOpenNotifications={openNotifications}
              onOpenProfile={openProfile}
            />
            <main className="px-4 sm:px-6 py-5">
              <ProfileView />
            </main>
          </div>
        );

      // Pembimbing routes
      case 'pembimbing-beranda':
        return hasPermission('pembimbing-beranda') ? (
          <PembimbingBeranda
            onOpenNotifications={openNotifications}
            onOpenProfile={openProfile}
            onGoToVerifikasi={() => navigateTo('pembimbing-verifikasi')}
            onGoToSiswa={() => navigateTo('pembimbing-siswa')}
            onGoToQr={() => navigateTo('pembimbing-qr')}
          />
        ) : (
          renderRestrictedView('Beranda Pembimbing')
        );
      case 'pembimbing-siswa':
        return hasPermission('pembimbing-siswa') ? (
          <PembimbingSiswa onOpenNotifications={openNotifications} onOpenProfile={openProfile} />
        ) : (
          renderRestrictedView('Siswa Bimbingan')
        );
      case 'pembimbing-verifikasi':
        return hasPermission('pembimbing-verifikasi') ? (
          <PembimbingVerifikasi
            onOpenNotifications={openNotifications}
            onOpenProfile={openProfile}
          />
        ) : (
          renderRestrictedView('Verifikasi')
        );
      case 'pembimbing-qr':
        return hasPermission('pembimbing-qr') ? (
          <PembimbingQrAbsensi
            onOpenNotifications={openNotifications}
            onOpenProfile={openProfile}
          />
        ) : (
          renderRestrictedView('QR Absensi')
        );
      case 'pembimbing-rekap':
        return hasPermission('pembimbing-rekap') ? (
          <PembimbingRekap onOpenNotifications={openNotifications} onOpenProfile={openProfile} />
        ) : (
          renderRestrictedView('Rekap Kehadiran')
        );
      case 'pembimbing-profil':
        return (
          <div className="min-h-dvh pb-floating-nav">
            <TopHeader
              title="Profil Pembimbing"
              subtitle="Informasi akun dan pengaturan kata sandi"
              onOpenNotifications={openNotifications}
              onOpenProfile={openProfile}
            />
            <main className="px-4 sm:px-6 py-5">
              <ProfileView />
            </main>
          </div>
        );

      // Admin & Master routes
      case 'admin-dasbor':
        return hasPermission('admin-dasbor') ? (
          <AdminDasbor
            onOpenNotifications={openNotifications}
            onOpenProfile={openProfile}
            onNavigate={(page) => navigateTo(page)}
          />
        ) : (
          renderRestrictedView('Dasbor Admin')
        );
      case 'admin-pengguna':
        return hasPermission('admin-pengguna') ? (
          <AdminPengguna onOpenNotifications={openNotifications} onOpenProfile={openProfile} />
        ) : (
          renderRestrictedView('Kelola Pengguna')
        );
      case 'admin-lokasi':
        return hasPermission('admin-lokasi') ? (
          <AdminLokasi onOpenNotifications={openNotifications} onOpenProfile={openProfile} />
        ) : (
          renderRestrictedView('Unit Kerja')
        );
      case 'admin-laporan':
        return hasPermission('admin-laporan') ? (
          <AdminLaporan onOpenNotifications={openNotifications} onOpenProfile={openProfile} />
        ) : (
          renderRestrictedView('Laporan')
        );
      case 'admin-peran':
        return hasPermission('admin-peran') || hasPermission('action.manage_roles') ? (
          <AdminPeran onOpenNotifications={openNotifications} onOpenProfile={openProfile} />
        ) : (
          renderRestrictedView('Manajemen Peran')
        );
      case 'admin-penempatan':
        return hasPermission('admin-penempatan') ? (
          <AdminPenempatan onOpenNotifications={openNotifications} onOpenProfile={openProfile} />
        ) : (
          renderRestrictedView('Penempatan')
        );
      case 'admin-angkatan':
        return hasPermission('admin-angkatan') ? (
          <AdminAngkatan onOpenNotifications={openNotifications} onOpenProfile={openProfile} />
        ) : (
          renderRestrictedView('Angkatan')
        );
      case 'admin-jadwal-seragam':
        return hasPermission('admin-angkatan') || hasPermission('admin-pengaturan') ? (
          <AdminJadwalSeragam
            onOpenNotifications={openNotifications}
            onOpenProfile={openProfile}
          />
        ) : (
          renderRestrictedView('Jadwal & Seragam PKL')
        );
      case 'admin-libur':
        return hasPermission('admin-libur') ? (
          <AdminHariLibur onOpenNotifications={openNotifications} onOpenProfile={openProfile} />
        ) : (
          renderRestrictedView('Hari Libur')
        );
      case 'admin-pengaturan':
        return hasPermission('admin-pengaturan') ? (
          <AdminPengaturan onOpenNotifications={openNotifications} onOpenProfile={openProfile} />
        ) : (
          renderRestrictedView('Pengaturan')
        );
      case 'admin-backup':
        return hasPermission('admin-backup') ? (
          <AdminBackup onOpenNotifications={openNotifications} onOpenProfile={openProfile} />
        ) : (
          renderRestrictedView('Backup Data')
        );
      case 'admin-audit':
        return hasPermission('admin-audit') ? (
          <AdminAuditLog onOpenNotifications={openNotifications} onOpenProfile={openProfile} />
        ) : (
          renderRestrictedView('Audit Log')
        );
      case 'admin-profil':
        return (
          <div className="min-h-dvh pb-floating-nav">
            <TopHeader
              title="Profil Administrator"
              subtitle="Informasi akun dan pengaturan kata sandi"
              onOpenNotifications={openNotifications}
              onOpenProfile={openProfile}
            />
            <main className="px-4 sm:px-6 py-5">
              <ProfileView />
            </main>
          </div>
        );
      default:
        return renderRestrictedView('Halaman');
    }
  };

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900">
      <DesktopSidebar
        role={currentUser.role}
        permissions={effectivePermissions}
        activeRoute={activeRoute}
        pendingVerificationCount={pendingForSupervisor}
        onSelectRoute={(route) => navigateTo(route)}
        onOpenAbsenSheet={() => setAbsenSheetOpen(true)}
      />

      <div className="lg:pl-[260px] min-w-0">
        <PageTransition routeKey={activeRoute}>{renderMainContent()}</PageTransition>
      </div>

      <FloatingNav
        role={currentUser.role}
        permissions={effectivePermissions}
        activeTab={activeRoute}
        pendingVerificationCount={pendingForSupervisor}
        onSelectTab={(tab: NavTabId) => navigateTo(tab)}
        onOpenAbsenSheet={() => setAbsenSheetOpen(true)}
        onOpenAdminMoreSheet={() => setAdminMoreOpen(true)}
      />

      {currentUser.role === 'siswa' && hasPermission('siswa-absen') && (
        <AbsenSheet open={absenSheetOpen} onClose={() => setAbsenSheetOpen(false)} />
      )}

      {(currentUser.role === 'admin' || hasAnyAdminMoreAccess) && (
        <AdminMoreSheet
          open={adminMoreOpen}
          onClose={() => setAdminMoreOpen(false)}
          onSelectSubpage={(page) => navigateTo(page)}
        />
      )}

      <NotificationsSheet open={notifOpen} onClose={() => setNotifOpen(false)} />
      <ToastContainer />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <AppProvider>
          <AppShell />
        </AppProvider>
      </MotionConfig>
    </ErrorBoundary>
  );
}
