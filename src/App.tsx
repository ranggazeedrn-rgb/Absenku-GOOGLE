import { useEffect, useMemo, useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { ToastContainer } from './components/ui/ToastContainer';
import { ErrorBoundary } from './components/ui/StateViews';
import { FloatingNav, type NavTabId } from './components/layout/FloatingNav';
import { TopHeader } from './components/layout/TopHeader';
import { countPendingVerifications } from './utils/attendanceLogic';

import { LoginPage } from './pages/LoginPage';
import { NotificationsSheet } from './pages/shared/NotificationsSheet';
import { ProfileView } from './pages/shared/ProfileView';

import { SiswaBeranda } from './pages/siswa/SiswaBeranda';
import { AbsenSheet } from './pages/siswa/AbsenSheet';
import { SiswaJurnal } from './pages/siswa/SiswaJurnal';
import { SiswaRiwayat } from './pages/siswa/SiswaRiwayat';
import { SiswaIzin } from './pages/siswa/SiswaIzin';

import { PembimbingBeranda } from './pages/pembimbing/PembimbingBeranda';
import { PembimbingSiswa } from './pages/pembimbing/PembimbingSiswa';
import { PembimbingVerifikasi } from './pages/pembimbing/PembimbingVerifikasi';
import { PembimbingRekap } from './pages/pembimbing/PembimbingRekap';

import { AdminDasbor } from './pages/admin/AdminDasbor';
import { AdminPengguna } from './pages/admin/AdminPengguna';
import { AdminLokasi } from './pages/admin/AdminLokasi';
import { AdminLaporan } from './pages/admin/AdminLaporan';
import {
  AdminAngkatan,
  AdminHariLibur,
  AdminPenempatan,
} from './pages/admin/AdminMasterPages';
import {
  AdminAuditLog,
  AdminBackup,
  AdminMoreSheet,
  AdminPengaturan,
} from './pages/admin/AdminSystemPages';

function AppShell() {
  const { currentUser, journals, leaves } = useApp();

  const [activeRoute, setActiveRoute] = useState<string>('siswa-beranda');
  const [absenSheetOpen, setAbsenSheetOpen] = useState(false);
  const [adminMoreOpen, setAdminMoreOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  // Reset landing tab whenever role/user changes
  useEffect(() => {
    if (!currentUser) return;
    if (currentUser.role === 'siswa') setActiveRoute('siswa-beranda');
    else if (currentUser.role === 'pembimbing') setActiveRoute('pembimbing-beranda');
    else setActiveRoute('admin-dasbor');
  }, [currentUser?.id, currentUser?.role]);

  const pendingForSupervisor = useMemo(() => {
    if (currentUser?.role !== 'pembimbing') return 0;
    return countPendingVerifications(journals, leaves, currentUser.id).total;
  }, [currentUser?.id, currentUser?.role, journals, leaves]);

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

  const renderMainContent = () => {
    if (currentUser.role === 'siswa') {
      switch (activeRoute) {
        case 'siswa-beranda':
          return (
            <SiswaBeranda
              onOpenNotifications={openNotifications}
              onOpenProfile={openProfile}
            />
          );
        case 'siswa-jurnal':
          return (
            <SiswaJurnal
              onOpenNotifications={openNotifications}
              onOpenProfile={openProfile}
            />
          );
        case 'siswa-riwayat':
          return (
            <SiswaRiwayat
              onOpenNotifications={openNotifications}
              onOpenProfile={openProfile}
            />
          );
        case 'siswa-izin':
          return (
            <SiswaIzin
              onOpenNotifications={openNotifications}
              onOpenProfile={openProfile}
            />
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
        default:
          return (
            <SiswaBeranda
              onOpenNotifications={openNotifications}
              onOpenProfile={openProfile}
            />
          );
      }
    }

    if (currentUser.role === 'pembimbing') {
      switch (activeRoute) {
        case 'pembimbing-beranda':
          return (
            <PembimbingBeranda
              onOpenNotifications={openNotifications}
              onOpenProfile={openProfile}
              onGoToVerifikasi={() => setActiveRoute('pembimbing-verifikasi')}
              onGoToSiswa={() => setActiveRoute('pembimbing-siswa')}
            />
          );
        case 'pembimbing-siswa':
          return (
            <PembimbingSiswa
              onOpenNotifications={openNotifications}
              onOpenProfile={openProfile}
            />
          );
        case 'pembimbing-verifikasi':
          return (
            <PembimbingVerifikasi
              onOpenNotifications={openNotifications}
              onOpenProfile={openProfile}
            />
          );
        case 'pembimbing-rekap':
          return (
            <PembimbingRekap
              onOpenNotifications={openNotifications}
              onOpenProfile={openProfile}
            />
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
        default:
          return (
            <PembimbingBeranda
              onOpenNotifications={openNotifications}
              onOpenProfile={openProfile}
              onGoToVerifikasi={() => setActiveRoute('pembimbing-verifikasi')}
              onGoToSiswa={() => setActiveRoute('pembimbing-siswa')}
            />
          );
      }
    }

    // Admin role
    switch (activeRoute) {
      case 'admin-dasbor':
        return (
          <AdminDasbor
            onOpenNotifications={openNotifications}
            onOpenProfile={openProfile}
            onNavigate={(page) => setActiveRoute(page)}
          />
        );
      case 'admin-pengguna':
        return (
          <AdminPengguna
            onOpenNotifications={openNotifications}
            onOpenProfile={openProfile}
          />
        );
      case 'admin-lokasi':
        return (
          <AdminLokasi
            onOpenNotifications={openNotifications}
            onOpenProfile={openProfile}
          />
        );
      case 'admin-laporan':
        return (
          <AdminLaporan
            onOpenNotifications={openNotifications}
            onOpenProfile={openProfile}
          />
        );
      case 'admin-penempatan':
        return (
          <AdminPenempatan
            onOpenNotifications={openNotifications}
            onOpenProfile={openProfile}
          />
        );
      case 'admin-angkatan':
        return (
          <AdminAngkatan
            onOpenNotifications={openNotifications}
            onOpenProfile={openProfile}
          />
        );
      case 'admin-libur':
        return (
          <AdminHariLibur
            onOpenNotifications={openNotifications}
            onOpenProfile={openProfile}
          />
        );
      case 'admin-pengaturan':
        return (
          <AdminPengaturan
            onOpenNotifications={openNotifications}
            onOpenProfile={openProfile}
          />
        );
      case 'admin-backup':
        return (
          <AdminBackup
            onOpenNotifications={openNotifications}
            onOpenProfile={openProfile}
          />
        );
      case 'admin-audit':
        return (
          <AdminAuditLog
            onOpenNotifications={openNotifications}
            onOpenProfile={openProfile}
          />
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
        return (
          <AdminDasbor
            onOpenNotifications={openNotifications}
            onOpenProfile={openProfile}
            onNavigate={(page) => setActiveRoute(page)}
          />
        );
    }
  };

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900">
      {renderMainContent()}

      <FloatingNav
        role={currentUser.role}
        activeTab={activeRoute}
        pendingVerificationCount={pendingForSupervisor}
        onSelectTab={(tab: NavTabId) => setActiveRoute(tab)}
        onOpenAbsenSheet={() => setAbsenSheetOpen(true)}
        onOpenAdminMoreSheet={() => setAdminMoreOpen(true)}
      />

      {currentUser.role === 'siswa' && (
        <AbsenSheet open={absenSheetOpen} onClose={() => setAbsenSheetOpen(false)} />
      )}

      {currentUser.role === 'admin' && (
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
