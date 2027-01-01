import type { CustomRole, PermissionKey, User, UserRole } from '../types/absenku.js';

export interface PermissionDefinition {
  key: PermissionKey;
  label: string;
  description: string;
  group: 'Menu Siswa PKL' | 'Menu Pembimbing' | 'Menu Admin & Master Data' | 'Kapabilitas Aksi';
}

export const PERMISSION_CATALOG: PermissionDefinition[] = [
  // Menu Siswa PKL
  {
    key: 'siswa-beranda',
    label: 'Beranda Jam WIB',
    description: 'Melihat jam digital WIB dan ringkasan tanggal pada beranda mahasiswa.',
    group: 'Menu Siswa PKL',
  },
  {
    key: 'siswa-absen',
    label: 'Presensi Barcode',
    description: 'Melakukan pemindaian barcode unit kerja atau absen manual.',
    group: 'Menu Siswa PKL',
  },
  {
    key: 'siswa-jurnal',
    label: 'Jurnal Kegiatan',
    description: 'Menulis, melihat, dan mengedit jurnal kegiatan PKL harian.',
    group: 'Menu Siswa PKL',
  },
  {
    key: 'siswa-riwayat',
    label: 'Riwayat Kehadiran',
    description: 'Melihat rekap dan rincian catatan kehadiran bulanan.',
    group: 'Menu Siswa PKL',
  },
  {
    key: 'siswa-izin',
    label: 'Pengajuan Izin & Sakit',
    description: 'Mengajukan serta membatalkan permohonan izin atau sakit.',
    group: 'Menu Siswa PKL',
  },

  // Menu Pembimbing
  {
    key: 'pembimbing-beranda',
    label: 'Beranda Pembimbing',
    description: 'Melihat ringkasan statistik dan tren kehadiran mahasiswa bimbingan.',
    group: 'Menu Pembimbing',
  },
  {
    key: 'pembimbing-siswa',
    label: 'Daftar Siswa Bimbingan',
    description: 'Melihat profil, asal sekolah, informasi siswa, dan progres bimbingan.',
    group: 'Menu Pembimbing',
  },
  {
    key: 'pembimbing-verifikasi',
    label: 'Verifikasi Jurnal & Izin',
    description: 'Membuka antrean jurnal dan pengajuan izin yang perlu ditinjau.',
    group: 'Menu Pembimbing',
  },
  {
    key: 'pembimbing-rekap',
    label: 'Rekap Pembimbing',
    description: 'Melihat dan menyaring rekap kehadiran mahasiswa bimbingan.',
    group: 'Menu Pembimbing',
  },
  {
    key: 'pembimbing-qr',
    label: 'QR Absensi Unit Kerja',
    description: 'Membuat QR Code presensi untuk unit kerja bimbingan serta memantau log QR.',
    group: 'Menu Pembimbing',
  },
  {
    key: 'pembimbing-profil',
    label: 'Profil Pembimbing',
    description: 'Mengakses halaman profil dan pengaturan kata sandi pembimbing.',
    group: 'Menu Pembimbing',
  },

  // Menu Admin & Master Data
  {
    key: 'admin-dasbor',
    label: 'Dasbor Admin',
    description: 'Melihat statistik kampus menyeluruh, grafik tren, dan pintasan cepat.',
    group: 'Menu Admin & Master Data',
  },
  {
    key: 'admin-pengguna',
    label: 'Kelola Pengguna',
    description: 'Melihat daftar akun mahasiswa, pembimbing, dan administrator.',
    group: 'Menu Admin & Master Data',
  },
  {
    key: 'admin-lokasi',
    label: 'Unit Kerja & Barcode',
    description: 'Mengelola daftar unit kerja kampus beserta kode barcode presensi.',
    group: 'Menu Admin & Master Data',
  },
  {
    key: 'admin-laporan',
    label: 'Laporan Kehadiran',
    description: 'Mengakses halaman laporan terpadu seluruh unit kerja kampus.',
    group: 'Menu Admin & Master Data',
  },
  {
    key: 'admin-penempatan',
    label: 'Penempatan Unit',
    description: 'Mengatur penempatan mahasiswa ke unit kerja dan pembimbing.',
    group: 'Menu Admin & Master Data',
  },
  {
    key: 'admin-angkatan',
    label: 'Angkatan PKL',
    description: 'Mengelola periode angkatan aktif dan arsip PKL kampus.',
    group: 'Menu Admin & Master Data',
  },
  {
    key: 'admin-libur',
    label: 'Hari Libur',
    description: 'Mengelola kalender libur nasional dan dispensasi kampus UMB.',
    group: 'Menu Admin & Master Data',
  },
  {
    key: 'admin-pengaturan',
    label: 'Pengaturan Sistem',
    description: 'Mengubah kebijakan absen manual dan jam kerja default kampus.',
    group: 'Menu Admin & Master Data',
  },
  {
    key: 'admin-backup',
    label: 'Backup Data',
    description: 'Mengunduh salinan penuh basis data operasional PKL.',
    group: 'Menu Admin & Master Data',
  },
  {
    key: 'admin-audit',
    label: 'Audit Log',
    description: 'Melihat jejak perubahan data dan aktivitas seluruh pengguna.',
    group: 'Menu Admin & Master Data',
  },
  {
    key: 'admin-peran',
    label: 'Manajemen Peran',
    description: 'Membuat role kustom, mengatur izin menu, dan mengelola hak akses user.',
    group: 'Menu Admin & Master Data',
  },

  // Kapabilitas Aksi
  {
    key: 'action.manage_users',
    label: 'Ubah Data Pengguna',
    description: 'Menambah, mengedit, mengimpor CSV, mengaktifkan, atau menghapus akun.',
    group: 'Kapabilitas Aksi',
  },
  {
    key: 'action.verify_submissions',
    label: 'Setujui / Tolak Verifikasi',
    description: 'Menyetujui, meminta revisi jurnal, atau menolak pengajuan izin.',
    group: 'Kapabilitas Aksi',
  },
  {
    key: 'action.export_reports',
    label: 'Ekspor Laporan & Backup',
    description: 'Mengunduh rekap PDF/Excel serta arsip backup JSON.',
    group: 'Kapabilitas Aksi',
  },
  {
    key: 'action.manage_roles',
    label: 'Kelola Peran & Hak Akses',
    description: 'Menambah/mengubah role dan menyesuaikan izin per pengguna.',
    group: 'Kapabilitas Aksi',
  },
  {
    key: 'action.manage_master_data',
    label: 'Ubah Master Data & Pengaturan',
    description:
      'Menambah, mengedit, atau menghapus unit kerja, penempatan, angkatan, jadwal sekolah, hari libur, seragam, dan pengaturan sistem. Izin menu admin saja hanya untuk melihat.',
    group: 'Kapabilitas Aksi',
  },
];

export const ALL_PERMISSION_KEYS: PermissionKey[] = PERMISSION_CATALOG.map((p) => p.key);

export const DEFAULT_ROLE_PERMISSIONS: Record<UserRole, PermissionKey[]> = {
  siswa: ['siswa-beranda', 'siswa-absen', 'siswa-jurnal', 'siswa-riwayat', 'siswa-izin'],
  pembimbing: [
    'pembimbing-beranda',
    'pembimbing-siswa',
    'pembimbing-verifikasi',
    'pembimbing-rekap',
    'pembimbing-qr',
    'pembimbing-profil',
    'action.verify_submissions',
    'action.export_reports',
  ],
  admin: [...ALL_PERMISSION_KEYS],
};

export const INITIAL_ROLES: CustomRole[] = [
  {
    id: 'role-siswa',
    name: 'Siswa PKL',
    description: 'Peran standar peserta PKL untuk presensi barcode, jurnal, riwayat, dan pengajuan izin.',
    baseRole: 'siswa',
    permissions: [...DEFAULT_ROLE_PERMISSIONS.siswa],
    isSystem: true,
    active: true,
  },
  {
    id: 'role-pembimbing',
    name: 'Dosen Pembimbing',
    description: 'Pembimbing lapangan/unit kerja untuk pemantauan dan verifikasi jurnal serta izin.',
    baseRole: 'pembimbing',
    permissions: [...DEFAULT_ROLE_PERMISSIONS.pembimbing],
    isSystem: true,
    active: true,
  },
  {
    id: 'role-admin',
    name: 'Admin Kampus',
    description: 'Administrator penuh pengelola master data, pengguna, unit kerja, dan hak akses.',
    baseRole: 'admin',
    permissions: [...DEFAULT_ROLE_PERMISSIONS.admin],
    isSystem: true,
    active: true,
  },
  {
    id: 'role-koordinator-unit',
    name: 'Koordinator Unit Kerja',
    description: 'Peran kustom pembimbing senior yang memantau unit kerja dan mengekspor laporan.',
    baseRole: 'pembimbing',
    permissions: [
      'pembimbing-beranda',
      'pembimbing-siswa',
      'pembimbing-verifikasi',
      'pembimbing-rekap',
      'pembimbing-qr',
      'pembimbing-profil',
      'admin-laporan',
      'action.verify_submissions',
      'action.export_reports',
    ],
    isSystem: false,
    active: true,
  },
];

export function getDefaultRoleIdForBase(baseRole: UserRole): string {
  if (baseRole === 'admin') return 'role-admin';
  if (baseRole === 'pembimbing') return 'role-pembimbing';
  return 'role-siswa';
}

export function getAssignedRole(user: User | null | undefined, roles: CustomRole[]): CustomRole | undefined {
  if (!user) return undefined;
  const targetId = user.customRoleId ?? getDefaultRoleIdForBase(user.role);
  return roles.find((r) => r.id === targetId && r.active) ?? roles.find((r) => r.id === getDefaultRoleIdForBase(user.role));
}

export function getEffectiveRoleName(user: User, roles: CustomRole[]): string {
  const assigned = getAssignedRole(user, roles);
  if (assigned) return assigned.name;
  if (user.role === 'siswa') return 'Siswa PKL';
  if (user.role === 'pembimbing') return 'Pembimbing';
  return 'Admin';
}

export function resolveEffectivePermissions(
  user: User | null | undefined,
  roles: CustomRole[]
): Set<PermissionKey> {
  if (!user) return new Set();
  const assigned = getAssignedRole(user, roles);
  const basePerms = assigned ? assigned.permissions : DEFAULT_ROLE_PERMISSIONS[user.role];
  const resolved = new Set<PermissionKey>(basePerms);

  // The system Admin role always carries the full catalog, including action
  // permissions added after the role row was seeded in the database.
  if (assigned?.id === 'role-admin') {
    for (const key of ALL_PERMISSION_KEYS) resolved.add(key);
  }

  // Ensure existing seeded supervisor roles automatically include newly added QR feature
  if (
    user.role === 'pembimbing' &&
    (!assigned || assigned.id === 'role-pembimbing' || assigned.id === 'role-koordinator-unit')
  ) {
    resolved.add('pembimbing-qr');
  }

  if (user.permissionOverrides) {
    for (const key of user.permissionOverrides.grant ?? []) {
      resolved.add(key);
    }
    for (const key of user.permissionOverrides.revoke ?? []) {
      resolved.delete(key);
    }
  }

  // Safeguard: the primary system admin always retains full access and can
  // never be locked out by role edits or per-user revokes.
  if (user.id === 'adm-1') {
    for (const key of ALL_PERMISSION_KEYS) resolved.add(key);
  }

  return resolved;
}

export function hasPermission(
  user: User | null | undefined,
  roles: CustomRole[],
  permission: PermissionKey
): boolean {
  return resolveEffectivePermissions(user, roles).has(permission);
}

export function hasAnyPermission(
  user: User | null | undefined,
  roles: CustomRole[],
  permissions: PermissionKey[]
): boolean {
  const effective = resolveEffectivePermissions(user, roles);
  return permissions.some((p) => effective.has(p));
}
