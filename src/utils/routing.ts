export const ROUTE_TO_PATH: Record<string, string> = {
  // Siswa
  'siswa-beranda': '/siswa/beranda',
  'siswa-jurnal': '/siswa/jurnal',
  'siswa-riwayat': '/siswa/riwayat',
  'siswa-izin': '/siswa/izin',
  'siswa-profil': '/siswa/profil',

  // Pembimbing
  'pembimbing-beranda': '/pembimbing/beranda',
  'pembimbing-siswa': '/pembimbing/siswa',
  'pembimbing-verifikasi': '/pembimbing/verifikasi',
  'pembimbing-rekap': '/pembimbing/rekap',
  'pembimbing-qr': '/pembimbing/qr-absensi',
  'pembimbing-profil': '/pembimbing/profil',

  // Admin
  'admin-dasbor': '/admin/dasbor',
  'admin-pengguna': '/admin/pengguna',
  'admin-lokasi': '/admin/lokasi',
  'admin-laporan': '/admin/laporan',
  'admin-peran': '/admin/peran',
  'admin-penempatan': '/admin/penempatan',
  'admin-angkatan': '/admin/angkatan',
  'admin-jadwal-seragam': '/admin/jadwal-seragam',
  'admin-libur': '/admin/libur',
  'admin-pengaturan': '/admin/pengaturan',
  'admin-backup': '/admin/backup',
  'admin-audit': '/admin/audit',
  'admin-profil': '/admin/profil',
};

const PATH_TO_ROUTE: Record<string, string> = Object.fromEntries(
  Object.entries(ROUTE_TO_PATH).map(([route, path]) => [path, route])
);

export function routeIdToPath(routeId: string): string {
  return ROUTE_TO_PATH[routeId] ?? '/';
}

export function pathToRouteId(pathname: string): string | null {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  return PATH_TO_ROUTE[normalized] ?? null;
}

export function getRouteBreadcrumb(routeId: string): { section: string; label: string } {
  const map: Record<string, { section: string; label: string }> = {
    'siswa-beranda': { section: 'Mahasiswa PKL', label: 'Beranda' },
    'siswa-jurnal': { section: 'Mahasiswa PKL', label: 'Jurnal Kegiatan' },
    'siswa-riwayat': { section: 'Mahasiswa PKL', label: 'Riwayat Kehadiran' },
    'siswa-izin': { section: 'Mahasiswa PKL', label: 'Izin & Sakit' },
    'siswa-profil': { section: 'Mahasiswa PKL', label: 'Profil' },
    'pembimbing-beranda': { section: 'Pembimbing', label: 'Beranda' },
    'pembimbing-siswa': { section: 'Pembimbing', label: 'Siswa Bimbingan' },
    'pembimbing-verifikasi': { section: 'Pembimbing', label: 'Verifikasi' },
    'pembimbing-rekap': { section: 'Pembimbing', label: 'Rekap Kehadiran' },
    'pembimbing-qr': { section: 'Pembimbing', label: 'QR Absensi' },
    'pembimbing-profil': { section: 'Pembimbing', label: 'Profil' },
    'admin-dasbor': { section: 'Operasional', label: 'Dasbor Admin' },
    'admin-pengguna': { section: 'Operasional', label: 'Kelola Pengguna' },
    'admin-lokasi': { section: 'Operasional', label: 'Unit Kerja & QR' },
    'admin-laporan': { section: 'Operasional', label: 'Laporan Kehadiran' },
    'admin-penempatan': { section: 'Data Master', label: 'Penempatan' },
    'admin-angkatan': { section: 'Data Master', label: 'Angkatan PKL' },
    'admin-jadwal-seragam': { section: 'Data Master', label: 'Jadwal & Seragam PKL' },
    'admin-libur': { section: 'Data Master', label: 'Hari Libur' },
    'admin-peran': { section: 'Sistem', label: 'Manajemen Peran' },
    'admin-pengaturan': { section: 'Sistem', label: 'Pengaturan Sistem' },
    'admin-backup': { section: 'Sistem', label: 'Backup Data' },
    'admin-audit': { section: 'Sistem', label: 'Audit Log' },
    'admin-profil': { section: 'Sistem', label: 'Profil Admin' },
  };
  return map[routeId] ?? { section: 'AbsenKu', label: 'Halaman' };
}
