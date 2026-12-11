import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const roles = pgTable('roles', {
  id: text('id').primaryKey(),
  name: text('name').notNull().unique(),
  description: text('description').notNull(),
  baseRole: text('base_role').notNull(), // 'siswa' | 'pembimbing' | 'admin'
  permissions: jsonb('permissions').$type<string[]>().notNull(),
  isSystem: boolean('is_system').notNull().default(false),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow(),
});

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  firebaseUid: text('firebase_uid').unique(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash'),
  role: text('role').notNull(), // 'siswa' | 'pembimbing' | 'admin'
  customRoleId: text('custom_role_id'),
  permissionOverrides: jsonb('permission_overrides').$type<{
    grant: string[];
    revoke: string[];
  }>(),
  nis: text('nis'),
  kelas: text('kelas'),
  jurusan: text('jurusan'),
  schoolOrigin: text('school_origin'),
  studentInfo: text('student_info'),
  phone: text('phone').notNull(),
  active: boolean('active').notNull().default(true),
  cohortId: text('cohort_id'),
  pembimbingId: text('pembimbing_id'),
  locationId: text('location_id'),
  avatarInitials: text('avatar_initials').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const workUnits = pgTable('work_units', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  address: text('address').notNull(),
  barcodeCode: text('barcode_code').notNull(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  radiusMeters: integer('radius_meters').notNull().default(100),
  workStart: text('work_start').notNull().default('08:00'),
  workEnd: text('work_end').notNull().default('16:00'),
  toleranceMinutes: integer('tolerance_minutes').notNull().default(15),
  active: boolean('active').notNull().default(true),
});

export const cohorts = pgTable('cohorts', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  academicYear: text('academic_year').notNull(),
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  status: text('status').notNull().default('aktif'), // 'aktif' | 'arsip'
});

export const placements = pgTable('placements', {
  id: text('id').primaryKey(),
  studentId: text('student_id').notNull(),
  locationId: text('location_id').notNull(),
  pembimbingId: text('pembimbing_id').notNull(),
  cohortId: text('cohort_id').notNull(),
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  active: boolean('active').notNull().default(true),
});

export const holidays = pgTable('holidays', {
  id: text('id').primaryKey(),
  date: text('date').notNull(),
  name: text('name').notNull(),
  type: text('type').notNull(), // 'nasional' | 'kampus' | 'unit'
});

export const attendanceRecords = pgTable('attendance_records', {
  id: text('id').primaryKey(),
  studentId: text('student_id').notNull(),
  locationId: text('location_id').notNull(),
  date: text('date').notNull(),
  status: text('status').notNull(), // 'hadir' | 'terlambat' | 'izin' | 'sakit' | 'alpa'
  checkInTime: text('check_in_time'),
  checkOutTime: text('check_out_time'),
  scannedBarcode: text('scanned_barcode'),
  checkOutBarcode: text('check_out_barcode'),
  isManual: boolean('is_manual').default(false),
  manualReason: text('manual_reason'),
});

export const journals = pgTable('journals', {
  id: text('id').primaryKey(),
  studentId: text('student_id').notNull(),
  pembimbingId: text('pembimbing_id').notNull(),
  date: text('date').notNull(),
  activity: text('activity').notNull(),
  description: text('description').notNull(),
  durationMinutes: integer('duration_minutes').notNull(),
  photoDataUrl: text('photo_data_url'),
  photoName: text('photo_name'),
  status: text('status').notNull().default('menunggu'), // 'menunggu' | 'disetujui' | 'revisi'
  supervisorNote: text('supervisor_note'),
  createdAt: text('created_at').notNull(),
  reviewedAt: text('reviewed_at'),
});

export const leaveRequests = pgTable('leave_requests', {
  id: text('id').primaryKey(),
  studentId: text('student_id').notNull(),
  pembimbingId: text('pembimbing_id').notNull(),
  type: text('type').notNull(), // 'izin' | 'sakit'
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  reason: text('reason').notNull(),
  attachmentName: text('attachment_name'),
  attachmentSizeBytes: integer('attachment_size_bytes'),
  attachmentPreviewUrl: text('attachment_preview_url'),
  status: text('status').notNull().default('menunggu'), // 'menunggu' | 'disetujui' | 'ditolak' | 'dibatalkan'
  supervisorNote: text('supervisor_note'),
  createdAt: text('created_at').notNull(),
  reviewedAt: text('reviewed_at'),
});

export const notifications = pgTable('notifications', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  category: text('category').notNull(), // 'absensi' | 'jurnal' | 'izin' | 'sistem'
  createdAt: text('created_at').notNull(),
  read: boolean('read').notNull().default(false),
});

export const auditLogs = pgTable('audit_logs', {
  id: text('id').primaryKey(),
  actorName: text('actor_name').notNull(),
  actorRole: text('actor_role').notNull(),
  action: text('action').notNull(),
  target: text('target').notNull(),
  detail: text('detail').notNull(),
  timestamp: text('timestamp').notNull(),
});

export const appSettings = pgTable('app_settings', {
  id: integer('id').primaryKey(),
  allowManualAttendance: boolean('allow_manual_attendance').notNull().default(true),
  defaultWorkStart: text('default_work_start').notNull().default('08:00'),
  defaultWorkEnd: text('default_work_end').notNull().default('16:00'),
  defaultToleranceMinutes: integer('default_tolerance_minutes').notNull().default(15),
  maxAttachmentMb: integer('max_attachment_mb').notNull().default(2),
});
