import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, ShieldAlert } from 'lucide-react';
import { MotionConfig } from 'motion/react';
import { AppProvider, useApp } from './context/AppContext.js';
import { ToastContainer } from './components/ui/ToastContainer.js';
import { EmptyState, ErrorBoundary } from './components/ui/StateViews.js';
import { PageTransition } from './components/ui/MotionPrimitives.js';
import { DesktopSidebar } from './components/layout/DesktopSidebar.js';
import { FloatingNav, type NavTabId } from './components/layout/FloatingNav.js';
import { TopHeader } from './components/layout/TopHeader.js';
import { countPendingVerifications } from './utils/attendanceLogic.js';
import { locationToRouteId, pathToRouteId, routeIdToPath, LOGIN_HASH } from './utils/routing.js';
import type { PermissionKey } from './types/absenku.js';

import { LoginPage } from './pages/LoginPage.js';
import { NotificationsSheet } from './pages/shared/NotificationsSheet.js';

// Heavy routes are code-split so initial login/beranda loads stay lean.
const ProfileView = lazy(() =>
  import('./pages/shared/ProfileView.js').then((m) => ({ default: m.ProfileView }))
);
const SiswaBeranda = lazy(() =>
  import('./pages/siswa/SiswaBeranda.js').then((m) => ({ default: m.SiswaBeranda }))
);
const AbsenSheet = lazy(() =>
  import('./pages/siswa/AbsenSheet.js').then((m) => ({ default: m.AbsenSheet }))
);
const SiswaJurnal = lazy(() =>
  import('./pages/siswa/SiswaJurnal.js').then((m) => ({ default: m.SiswaJurnal }))
);
const SiswaRiwayat = lazy(() =>
  import('./pages/siswa/SiswaRiwayat.js').then((m) => ({ default: m.SiswaRiwayat }))
);
const SiswaIzin = lazy(() =>
  import('./pages/siswa/SiswaIzin.js').then((m) => ({ default: m.SiswaIzin }))
);

const PembimbingBeranda = lazy(() =>
  import('./pages/pembimbing/PembimbingBeranda.js').then((m) => ({
    default: m.PembimbingBeranda,
  }))
);
const PembimbingSiswa = lazy(() =>
  import('./pages/pembimbing/PembimbingSiswa.js').then((m) => ({
    default: m.PembimbingSiswa,
  }))
);
const PembimbingVerifikasi = lazy(() =>
  import('./pages/pembimbing/PembimbingVerifikasi.js').then((m) => ({
    default: m.PembimbingVerifikasi,
  }))
);
const PembimbingQrAbsensi = lazy(() =>
  import('./pages/pembimbing/PembimbingQrAbsensi.js').then((m) => ({
    default: m.PembimbingQrAbsensi,
  }))
);
const PembimbingRekap = lazy(() =>
  import('./pages/pembimbing/PembimbingRekap.js').then((m) => ({
    default: m.PembimbingRekap,
  }))
);

const AdminDasbor = lazy(() =>
  import('./pages/admin/AdminDasbor.js').then((m) => ({ default: m.AdminDasbor }))
);
const AdminPengguna = lazy(() =>
  import('./pages/admin/AdminPengguna.js').then((m) => ({ default: m.AdminPengguna }))
);
const AdminLokasi = lazy(() =>
  import('./pages/admin/AdminLokasi.js').then((m) => ({ default: m.AdminLokasi }))
);
const AdminLaporan = lazy(() =>
  import('./pages/admin/AdminLaporan.js').then((m) => ({ default: m.AdminLaporan }))
);
const AdminPeran = lazy(() =>
  import('./pages/admin/AdminPeran.js').then((m) => ({ default: m.AdminPeran }))
);
const AdminJadwalSeragam = lazy(() =>
  import('./pages/admin/AdminJadwalSeragam.js').then((m) => ({
    default: m.AdminJadwalSeragam,
  }))
);
const AdminPenempatan = lazy(() =>
  import('./pages/admin/AdminMasterPages.js').then((m) => ({
    default: m.AdminPenempatan,
  }))
);
const AdminAngkatan = lazy(() =>
  import('./pages/admin/AdminMasterPages.js').then((m) => ({
    default: m.AdminAngkatan,
  }))
);
const AdminHariLibur = lazy(() =>
  import('./pages/admin/AdminMasterPages.js').then((m) => ({
    default: m.AdminHariLibur,
  }))
);
const AdminAuditLog = lazy(() =>
  import('./pages/admin/AdminSystemPages.js').then((m) => ({
    default: m.AdminAuditLog,
  }))
);
const AdminBackup = lazy(() =>
  import('./pages/admin/AdminSystemPages.js').then((m) => ({
    default: m.AdminBackup,
  }))
);
const AdminMoreSheet = lazy(() =>
  import('./pages/admin/AdminSystemPages.js').then((m) => ({
    default: m.AdminMoreSheet,
  }))
);
const AdminPengaturan = lazy(() =>
  import('./pages/admin/AdminSystemPages.js').then((m) => ({
    default: m.AdminPengaturan,
  }))
);

function PageLoading() {
  return (
    <div className="min-h-dvh flex items-center justify-center" role="status" aria-live="polite">
      <Loader2 className="w-6 h-6 animate-spin text-brand-600" aria-hidden="true" />
      <span className="sr-only">Memuat halaman...</span>
    </div>
  );
}

function BootstrapSplash() {
  return (
    <div className="min-h-dvh flex flex-col items-center justify-center bg-slate-50 text-slate-700 gap-3">
      <Loader2 className="w-8 h-8 animate-spin text-brand-600" aria-hidden="true" />
      <p className="text-sm font-medium">Memuat sesi Anda...</p>
    </div>
  );
}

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
    isBootstrapping,
    bootstrapError,
    retryBootstrap,
    logout,
  } = useApp();

  const [activeRoute, setActiveRoute] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return locationToRouteId(window.location.hash, window.location.pathname) ?? 'siswa-beranda';
    }
    return 'siswa-beranda';
  });
  const [adminMoreOpen, setAdminMoreOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const buildHashUrl = useCallback((targetPath: string) => {
    if (typeof window === 'undefined') return targetPath;
    const pathname = window.location.pathname;
    const normalizedPathname = pathname.replace(/\/+$/, '') || '/';
    const isLegacyPath =
      normalizedPathname === '/login' || pathToRouteId(pathname) !== null;
    const basePathname = isLegacyPath ? '/' : pathname;
    return `${basePathname}${window.location.search}${targetPath}`;
  }, []);

  const navigateTo = useCallback(
    (routeId: string, replace = false) => {
      setActiveRoute(routeId);
      if (typeof window !== 'undefined') {
        const targetPath = routeIdToPath(routeId);
        const targetUrl = buildHashUrl(targetPath);
        if (window.location.hash !== targetPath || window.location.pathname !== new URL(targetUrl, window.location.origin).pathname) {
          if (replace) {
            window.history.replaceState({ routeId }, '', targetUrl);
          } else {
            window.history.pushState({ routeId }, '', targetUrl);
          }
        }
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      }
    },
    [buildHashUrl]
  );

  // Resolve initial URL or redirect to login whenever role/user changes
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!currentUser) {
      if (!isBootstrapping && !bootstrapError) {
        const targetUrl = buildHashUrl(LOGIN_HASH);
        const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
        if (window.location.hash !== LOGIN_HASH || currentUrl !== targetUrl) {
          window.history.replaceState({ routeId: 'login' }, '', targetUrl);
        }
      }
      return;
    }

    const fromLocation = locationToRouteId(window.location.hash, window.location.pathname);
    if (
      fromLocation &&
      fromLocation !== 'login' &&
      isRouteAllowedForUser(fromLocation, currentUser.role, hasPermission)
    ) {
      navigateTo(fromLocation, true);
    } else {
      navigateTo(getFirstAllowedRoute(currentUser.role, hasPermission), true);
    }
  }, [
    bootstrapError,
    buildHashUrl,
    currentUser?.id,
    currentUser?.role,
    currentUser?.customRoleId,
    hasPermission,
    isBootstrapping,
    navigateTo,
  ]);

  // Listen to browser Back/Forward buttons and manual hash edits
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleLocationChange = () => {
      if (!currentUser) {
        if (!isBootstrapping && !bootstrapError) {
          if (window.location.hash !== LOGIN_HASH) {
            window.history.replaceState({ routeId: 'login' }, '', buildHashUrl(LOGIN_HASH));
          }
        }
        return;
      }
      const parsed = locationToRouteId(window.location.hash, window.location.pathname);
      if (
        parsed &&
        parsed !== 'login' &&
        isRouteAllowedForUser(parsed, currentUser.role, hasPermission)
      ) {
        setActiveRoute(parsed);
      } else {
        navigateTo(getFirstAllowedRoute(currentUser.role, hasPermission), true);
      }
    };
    window.addEventListener('popstate', handleLocationChange);
    window.addEventListener('hashchange', handleLocationChange);
    return () => {
      window.removeEventListener('popstate', handleLocationChange);
      window.removeEventListener('hashchange', handleLocationChange);
    };
  }, [
    bootstrapError,
    buildHashUrl,
    currentUser,
    currentUser?.id,
    currentUser?.role,
    hasPermission,
    isBootstrapping,
    navigateTo,
  ]);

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
    if (isBootstrapping) {
      return <BootstrapSplash />;
    }
    if (bootstrapError) {
      return (
        <div className="min-h-dvh flex flex-col items-center justify-center bg-slate-50 px-4">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-xs border border-rose-200 p-6 text-center">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-3">
              <ShieldAlert className="w-6 h-6" aria-hidden="true" />
            </div>
            <h1 className="text-base font-bold text-slate-900">Gagal Memuat Data Aplikasi</h1>
            <p className="text-sm text-slate-600 mt-1">{bootstrapError}</p>
            <div className="mt-4 flex flex-col sm:flex-row gap-2 justify-center">
              <button
                type="button"
                onClick={() => void retryBootstrap()}
                className="min-h-[48px] px-5 rounded-xl bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700 transition-colors"
              >
                Coba Lagi
              </button>
              <button
                type="button"
                onClick={() => logout()}
                className="min-h-[48px] px-5 rounded-xl border border-slate-200 text-slate-700 text-sm font-semibold hover:bg-slate-50 transition-colors"
              >
                Keluar
              </button>
            </div>
          </div>
          <ToastContainer />
        </div>
      );
    }
    return (
      <>
        <LoginPage />
        <ToastContainer />
      </>
    );
  }

  const openProfile = () => navigateTo(`${currentUser.role}-profil`);
  const openNotifications = () => setNotifOpen(true);
  const fallbackRoute = getFirstAllowedRoute(currentUser.role, hasPermission);
  const effectiveRoute = activeRoute === 'siswa-absen' ? 'siswa-beranda' : activeRoute;
  const absenSheetOpen =
    currentUser.role === 'siswa' &&
    activeRoute === 'siswa-absen' &&
    hasPermission('siswa-absen');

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
    switch (effectiveRoute) {
      // Siswa routes
      case 'siswa-beranda':
        return hasPermission('siswa-beranda') ? (
          <SiswaBeranda
            onOpenNotifications={openNotifications}
            onOpenProfile={openProfile}
            onOpenAbsenSheet={() => navigateTo('siswa-absen')}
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
        activeRoute={effectiveRoute}
        pendingVerificationCount={pendingForSupervisor}
        onSelectRoute={(route) => navigateTo(route)}
        onOpenAbsenSheet={() => navigateTo('siswa-absen')}
      />

      <div className="lg:pl-[260px] min-w-0">
        <PageTransition routeKey={effectiveRoute}>
          <Suspense fallback={<PageLoading />}>{renderMainContent()}</Suspense>
        </PageTransition>
      </div>

      <FloatingNav
        role={currentUser.role}
        permissions={effectivePermissions}
        activeTab={effectiveRoute as NavTabId}
        pendingVerificationCount={pendingForSupervisor}
        onSelectTab={(tab: NavTabId) => navigateTo(tab)}
        onOpenAbsenSheet={() => navigateTo('siswa-absen')}
        onOpenAdminMoreSheet={() => setAdminMoreOpen(true)}
      />

      {absenSheetOpen && (
        <Suspense fallback={null}>
          <AbsenSheet open onClose={() => navigateTo('siswa-beranda', true)} />
        </Suspense>
      )}

      {(currentUser.role === 'admin' || hasAnyAdminMoreAccess) && adminMoreOpen && (
        <Suspense fallback={null}>
          <AdminMoreSheet
            open
            onClose={() => setAdminMoreOpen(false)}
            onSelectSubpage={(page) => navigateTo(page)}
          />
        </Suspense>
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
