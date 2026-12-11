import { useEffect, useMemo, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext.js';
import { ToastContainer } from './components/ui/ToastContainer.js';
import { EmptyState, ErrorBoundary } from './components/ui/StateViews.js';
import { FloatingNav, type NavTabId } from './components/layout/FloatingNav.js';
import { TopHeader } from './components/layout/TopHeader.js';
import { countPendingVerifications } from './utils/attendanceLogic.js';
import type { PermissionKey } from './types/absenku.js';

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
import { PembimbingRekap } from './pages/pembimbing/PembimbingRekap.js';

import { AdminDasbor } from './pages/admin/AdminDasbor.js';
import { AdminPengguna } from './pages/admin/AdminPengguna.js';
import { AdminLokasi } from './pages/admin/AdminLokasi.js';
import { AdminLaporan } from './pages/admin/AdminLaporan.js';
import { AdminPeran } from './pages/admin/AdminPeran.js';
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

function AppShell() {
  const { currentUser, journals, leaves, effectivePermissions, hasPermission } = useApp();

  const [activeRoute, setActiveRoute] = useState<string>('siswa-beranda');
  const [absenSheetOpen, setAbsenSheetOpen] = useState(false);
  const [adminMoreOpen, setAdminMoreOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  // Reset landing tab whenever role/user changes
  useEffect(() => {
    if (!currentUser) return;
    setActiveRoute(getFirstAllowedRoute(currentUser.role, hasPermission));
  }, [currentUser?.id, currentUser?.role, currentUser?.customRoleId]);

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
        <LoginPage />
        <ToastContainer />
      </>
    );
  }

  const openProfile = () => setActiveRoute(`${currentUser.role}-profil`);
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
          onAction={() => setActiveRoute(fallbackRoute)}
        />
      </main>
    </div>
  );

  const renderMainContent = () => {
    switch (activeRoute) {
      // Siswa routes
      case 'siswa-beranda':
        return hasPermission('siswa-beranda') ? (
          <SiswaBeranda onOpenNotifications={openNotifications} onOpenProfile={openProfile} />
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
            onGoToVerifikasi={() => setActiveRoute('pembimbing-verifikasi')}
            onGoToSiswa={() => setActiveRoute('pembimbing-siswa')}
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
            onNavigate={(page) => setActiveRoute(page)}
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
      {renderMainContent()}

      <FloatingNav
        role={currentUser.role}
        permissions={effectivePermissions}
        activeTab={activeRoute}
        pendingVerificationCount={pendingForSupervisor}
        onSelectTab={(tab: NavTabId) => setActiveRoute(tab)}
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
          onSelectSubpage={(page) => setActiveRoute(page)}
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
      <AppProvider>
        <AppShell />
      </AppProvider>
    </ErrorBoundary>
  );
}
