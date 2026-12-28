export const LOGIN_HASH = '#/login';

export const ROUTE_TO_PATH: Record<string, string> = {
  login: LOGIN_HASH,

  // Siswa
  'siswa-beranda': '#/beranda',
  'siswa-absen': '#/absen',
  'siswa-jurnal': '#/jurnal',
  'siswa-riwayat': '#/riwayat',
  'siswa-izin': '#/izin',
  'siswa-profil': '#/profil',

  // Pembimbing
  'pembimbing-beranda': '#/pembimbing/beranda',
  'pembimbing-siswa': '#/pembimbing/siswa',
  'pembimbing-verifikasi': '#/pembimbing/verifikasi',
  'pembimbing-rekap': '#/pembimbing/rekap',
  'pembimbing-qr': '#/pembimbing/qr-absensi',
  'pembimbing-profil': '#/pembimbing/profil',

  // Admin
  'admin-dasbor': '#/admin/dasbor',
  'admin-pengguna': '#/admin/pengguna',
  'admin-lokasi': '#/admin/lokasi',
  'admin-laporan': '#/admin/laporan',
  'admin-peran': '#/admin/peran',
  'admin-penempatan': '#/admin/penempatan',
  'admin-angkatan': '#/admin/angkatan',
  'admin-jadwal-seragam': '#/admin/jadwal-seragam',
  'admin-libur': '#/admin/libur',
  'admin-pengaturan': '#/admin/pengaturan',
  'admin-backup': '#/admin/backup',
  'admin-audit': '#/admin/audit',
  'admin-profil': '#/admin/profil',
};

// Legacy path-based URLs kept readable so older bookmarks/links still resolve.
const LEGACY_ROUTE_PATHS: Record<string, string> = {
  '/siswa/beranda': 'siswa-beranda',
  '/siswa/absen': 'siswa-absen',
  '/siswa/jurnal': 'siswa-jurnal',
  '/siswa/riwayat': 'siswa-riwayat',
  '/siswa/izin': 'siswa-izin',
  '/siswa/profil': 'siswa-profil',
  '/pembimbing/beranda': 'pembimbing-beranda',
  '/pembimbing/siswa': 'pembimbing-siswa',
  '/pembimbing/verifikasi': 'pembimbing-verifikasi',
  '/pembimbing/rekap': 'pembimbing-rekap',
  '/pembimbing/qr-absensi': 'pembimbing-qr',
  '/pembimbing/profil': 'pembimbing-profil',
  '/admin/dasbor': 'admin-dasbor',
  '/admin/pengguna': 'admin-pengguna',
  '/admin/lokasi': 'admin-lokasi',
  '/admin/laporan': 'admin-laporan',
  '/admin/peran': 'admin-peran',
  '/admin/penempatan': 'admin-penempatan',
  '/admin/angkatan': 'admin-angkatan',
  '/admin/jadwal-seragam': 'admin-jadwal-seragam',
  '/admin/libur': 'admin-libur',
  '/admin/pengaturan': 'admin-pengaturan',
  '/admin/backup': 'admin-backup',
  '/admin/audit': 'admin-audit',
  '/admin/profil': 'admin-profil',
};

const PATH_TO_ROUTE: Record<string, string> = {
  ...Object.fromEntries(
    Object.entries(ROUTE_TO_PATH).map(([routeId, hash]) => [hash.slice(1), routeId])
  ),
  ...LEGACY_ROUTE_PATHS,
};

function normalizeRoutePath(input: string): string | null {
  let raw = input.trim();
  if (!raw) return null;

  // Accept absolute URLs such as https://host/#/admin/dasbor or legacy https://host/admin/dasbor
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(raw)) {
    try {
      const parsed = new URL(raw);
      raw = parsed.hash || parsed.pathname;
    } catch {
      return null;
    }
  }

  const hashIndex = raw.indexOf('#');
  if (hashIndex >= 0) {
    raw = raw.slice(hashIndex + 1);
  }

  const queryIndex = raw.indexOf('?');
  if (queryIndex >= 0) {
    raw = raw.slice(0, queryIndex);
  }

  if (!raw) return null;
  if (!raw.startsWith('/')) raw = `/${raw}`;
  const normalized = raw.replace(/\/+$/, '') || '/';
  return normalized === '/' ? null : normalized;
}

export function routeIdToPath(routeId: string): string {
  return ROUTE_TO_PATH[routeId] ?? '#/';
}

export function pathToRouteId(pathname: string): string | null {
  const normalized = normalizeRoutePath(pathname);
  if (!normalized) return null;
  return PATH_TO_ROUTE[normalized] ?? null;
}

export function locationToRouteId(hash: string, pathname: string): string | null {
  const fromHash = pathToRouteId(hash);
  if (fromHash) return fromHash;
  return pathToRouteId(pathname);
}

export function getRouteBreadcrumb(routeId: string): { section: string; label: string } {
  const map: Record<string, { section: string; label: string }> = {
    'siswa-beranda': { section: 'Mahasiswa PKL', label: 'Beranda' },
    'siswa-absen': { section: 'Mahasiswa PKL', label: 'Presensi' },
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
