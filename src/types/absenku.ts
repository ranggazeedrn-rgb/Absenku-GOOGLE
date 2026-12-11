export type UserRole = 'siswa' | 'pembimbing' | 'admin';

export type AttendanceStatus = 'hadir' | 'terlambat' | 'izin' | 'sakit' | 'alpa';

export type VerificationStatus = 'menunggu' | 'disetujui' | 'revisi' | 'ditolak';

export type BarcodeSimulationMode =
  | 'valid_unit'
  | 'wrong_unit'
  | 'camera_denied';

export type PermissionKey =
  | 'siswa-beranda'
  | 'siswa-absen'
  | 'siswa-jurnal'
  | 'siswa-riwayat'
  | 'siswa-izin'
  | 'pembimbing-beranda'
  | 'pembimbing-siswa'
  | 'pembimbing-verifikasi'
  | 'pembimbing-rekap'
  | 'pembimbing-profil'
  | 'admin-dasbor'
  | 'admin-pengguna'
  | 'admin-lokasi'
  | 'admin-laporan'
  | 'admin-penempatan'
  | 'admin-angkatan'
  | 'admin-libur'
  | 'admin-pengaturan'
  | 'admin-backup'
  | 'admin-audit'
  | 'admin-peran'
  | 'action.manage_users'
  | 'action.verify_submissions'
  | 'action.export_reports'
  | 'action.manage_roles';

export interface PermissionOverrides {
  grant: PermissionKey[];
  revoke: PermissionKey[];
}

export interface CustomRole {
  id: string;
  name: string;
  description: string;
  baseRole: UserRole;
  permissions: PermissionKey[];
  isSystem: boolean;
  active: boolean;
  createdAt?: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  password?: string;
  role: UserRole;
  customRoleId?: string;
  permissionOverrides?: PermissionOverrides;
  nis?: string; // NIS / Nomor Induk Siswa PKL
  kelas?: string; // Kelas / Tingkat
  jurusan?: string; // Jurusan / Kompetensi Keahlian
  schoolOrigin?: string; // Asal Sekolah / Institusi pengirim PKL
  studentInfo?: string; // Informasi profil, minat keahlian, & catatan siswa
  phone: string;
  active: boolean;
  cohortId?: string;
  pembimbingId?: string;
  locationId?: string; // ID Unit Kerja Kampus UMB
  avatarInitials: string;
}

export interface PklLocation {
  id: string;
  name: string; // Nama Unit Kerja di Kampus UMB
  address: string; // Gedung / Lantai / Ruangan di Kampus UMB
  barcodeCode: string; // Kode unik barcode/QR meja unit kerja
  lat: number;
  lng: number;
  radiusMeters: number;
  workStart: string; // HH:mm
  workEnd: string;   // HH:mm
  toleranceMinutes: number;
  active: boolean;
}

export interface Cohort {
  id: string;
  name: string;
  academicYear: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  status: 'aktif' | 'arsip';
}

export interface Placement {
  id: string;
  studentId: string;
  locationId: string; // ID Unit Kerja
  pembimbingId: string;
  cohortId: string;
  startDate: string;
  endDate: string;
  active: boolean;
}

export interface Holiday {
  id: string;
  date: string; // YYYY-MM-DD
  name: string;
  type: 'nasional' | 'kampus' | 'unit';
}

export interface AttendanceRecord {
  id: string;
  studentId: string;
  locationId: string; // ID Unit Kerja
  date: string; // YYYY-MM-DD
  status: AttendanceStatus;
  checkInTime?: string; // HH:mm
  checkOutTime?: string; // HH:mm
  scannedBarcode?: string;
  checkOutBarcode?: string;
  isManual?: boolean;
  manualReason?: string;
}

export interface JournalEntry {
  id: string;
  studentId: string;
  pembimbingId: string;
  date: string; // YYYY-MM-DD
  activity: string;
  description: string;
  durationMinutes: number;
  photoDataUrl?: string;
  photoName?: string;
  status: 'menunggu' | 'disetujui' | 'revisi';
  supervisorNote?: string;
  createdAt: string;
  reviewedAt?: string;
}

export interface LeaveRequest {
  id: string;
  studentId: string;
  pembimbingId: string;
  type: 'izin' | 'sakit';
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  reason: string;
  attachmentName?: string;
  attachmentSizeBytes?: number;
  attachmentPreviewUrl?: string;
  status: 'menunggu' | 'disetujui' | 'ditolak' | 'dibatalkan';
  supervisorNote?: string;
  createdAt: string;
  reviewedAt?: string;
}

export interface AppNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  category: 'absensi' | 'jurnal' | 'izin' | 'sistem';
  createdAt: string;
  read: boolean;
}

export interface AuditLogEntry {
  id: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  target: string;
  detail: string;
  timestamp: string;
}

export interface AppSettings {
  allowManualAttendance: boolean;
  defaultWorkStart: string;
  defaultWorkEnd: string;
  defaultToleranceMinutes: number;
  maxAttachmentMb: number;
}

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  message: string;
}
