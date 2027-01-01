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
  | 'pembimbing-qr'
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
  | 'action.manage_roles'
  | 'action.manage_master_data';

export type QrDurationMode = '1_hour' | 'today' | 'dynamic_45s' | 'permanent';

export type QrTokenStatus =
  | 'aktif'
  | 'kedaluwarsa'
  | 'dicabut'
  | 'active'
  | 'expired'
  | 'revoked';

export interface UnitQrTokenItem {
  id: string;
  workUnitId: string;
  workUnitName: string;
  workUnitBarcode: string;
  token: string;
  label: string;
  durationMode: QrDurationMode;
  expiresAt: string | null;
  isActive: boolean;
  computedStatus: QrTokenStatus;
  status: QrTokenStatus;
  createdById: string;
  createdByName: string;
  createdByRole: 'admin' | 'pembimbing';
  revokedByName: string | null;
  createdAt: string;
}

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
  nis?: string;
  kelas?: string;
  jurusan?: string;
  fakultas?: string;
  jabatan?: string;
  programStudi?: string;
  schoolOrigin?: string;
  studentInfo?: string;
  phone: string;
  active: boolean;
  cohortId?: string;
  pembimbingId?: string;
  locationId?: string;
  avatarInitials: string;
}

export interface PklLocation {
  id: string;
  name: string;
  address: string;
  barcodeCode: string;
  lat: number;
  lng: number;
  radiusMeters: number;
  workStart: string;
  workEnd: string;
  toleranceMinutes: number;
  active: boolean;
}

export interface Cohort {
  id: string;
  name: string;
  academicYear: string;
  startDate: string;
  endDate: string;
  status: 'aktif' | 'arsip';
}

export type SchoolScheduleStatus = 'aktif' | 'selesai' | 'arsip';

export interface SchoolSchedule {
  id: string;
  schoolName: string;
  wave: number;
  startDate: string;
  endDate: string;
  status: SchoolScheduleStatus;
  notes?: string;
  aliases: string[];
}

export interface DailyUniform {
  id: string;
  dayOfWeek: number;
  label: string;
  uniform: string;
  notes?: string;
}

export interface Placement {
  id: string;
  studentId: string;
  locationId: string;
  pembimbingId: string;
  cohortId: string;
  startDate: string;
  endDate: string;
  active: boolean;
}

export interface Holiday {
  id: string;
  date: string;
  name: string;
  type: 'nasional' | 'kampus' | 'unit';
}

export interface AttendanceRecord {
  id: string;
  studentId: string;
  locationId: string;
  date: string;
  status: AttendanceStatus;
  checkInTime?: string;
  checkOutTime?: string;
  scannedBarcode?: string;
  checkOutBarcode?: string;
  isManual?: boolean;
  manualReason?: string;
  checkInLat?: number;
  checkInLng?: number;
  checkOutLat?: number;
  checkOutLng?: number;
  distanceMeters?: number;
  verificationMethod?: 'dynamic_qr' | 'unit_qr' | 'static_barcode' | 'manual';
}

export interface JournalEntry {
  id: string;
  studentId: string;
  pembimbingId: string;
  date: string;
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
  startDate: string;
  endDate: string;
  reason: string;
  attachmentName?: string;
  attachmentSizeBytes?: number;
  attachmentPreviewUrl?: string;
  status: 'menunggu' | 'disetujui' | 'ditolak' | 'dibatalkan';
  supervisorNote?: string;
  createdAt: string;
  reviewedAt?: string;
}

export interface PklEvaluation {
  id: string;
  studentId: string;
  pembimbingId: string;
  cohortId?: string;
  disciplineScore: number;
  attitudeScore: number;
  performanceScore: number;
  reportScore: number;
  finalScore: number;
  grade: string;
  notes?: string;
  status: 'draft' | 'final';
  updatedAt: string;
}

export interface PasswordResetRequestItem {
  id: string;
  userId: string;
  userName: string;
  email: string;
  role: UserRole;
  status: 'pending' | 'approved' | 'completed' | 'rejected';
  createdAt: string;
  expiresAt?: string;
  resolvedAt?: string;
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
  requireGeofence?: boolean;
  requireDynamicQr?: boolean;
  geofenceRadiusMeters: number;
  geofenceCenterLat: number;
  geofenceCenterLng: number;
  breakStart: string;
  breakEnd: string;
  workRules: string[];
}

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  message: string;
}
