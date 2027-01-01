import crypto from 'node:crypto';
import {
  RepositoryError,
  extractPgErrorCode,
  mapDatabaseError,
  type SanitizedAdminUserInput,
} from '../utils/userPayload.js';
import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { db } from './index.js';
import {
  appSettings,
  attendanceRecords,
  auditLogs,
  cohorts,
  dailyUniforms,
  fileAttachments,
  holidays,
  journals,
  leaveRequests,
  notifications,
  passwordResetRequests,
  pklEvaluations,
  placements,
  roles,
  schoolSchedules,
  unitQrTokens,
  users,
  workUnits,
} from './schema.js';
import {
  INITIAL_COHORTS,
  INITIAL_DAILY_UNIFORMS,
  INITIAL_HOLIDAYS,
  INITIAL_LOCATIONS,
  INITIAL_SCHOOL_SCHEDULES,
  INITIAL_SETTINGS,
  createInitialAttendance,
  createInitialAuditLogs,
  createInitialJournals,
  createInitialLeaves,
  createInitialNotifications,
  createInitialPlacements,
  createInitialUsers,
} from '../data/mockData.js';
import {
  createPasswordResetVerificationToken,
  generateDynamicQrToken,
  generateManagedDynamicQrPayload,
  generateNumericResetCode,
  generateOneTimeResetCode,
  generateSignedUnitQrToken,
  hashPassword,
  hashResetCode,
  verifyDynamicQrToken,
  verifyManagedDynamicQrPayload,
  verifyPassword,
  verifyPasswordResetVerificationToken,
  verifyResetCode,
  verifySignedUnitQrTokenSignature,
} from '../lib/security.js';
import { isEmailDeliveryConfigured, sendPasswordResetOtpEmail } from '../lib/email.js';
import { broadcastAdminRealtimeEvent } from '../lib/realtime.js';
import {
  evaluateCheckInStatus,
  getWibTimeParts,
  timeStringToMinutes,
  validateScannedUnitBarcode,
} from '../utils/attendanceLogic.js';
import {
  DEFAULT_GEOFENCE_CENTER_LAT,
  DEFAULT_GEOFENCE_CENTER_LNG,
  GEOFENCE_RADIUS_MAX_METERS,
  GEOFENCE_RADIUS_MIN_METERS,
  evaluateGeofence,
  parseDynamicQrPayload,
} from '../utils/geofence.js';
import { clampScore, computeFinalScore, scoreToGrade } from '../utils/pklEvaluation.js';
import {
  QR_DURATION_LABELS,
  QR_PERMANENT_MAX_DAYS,
  buildDefaultQrLabel,
  computeQrExpiresAt,
  computeQrTokenStatus,
  isValidDurationMode,
  parseManagedUnitQrPayload,
  resolveAllowedQrWorkUnits,
} from '../utils/unitQr.js';
import {
  ALL_PERMISSION_KEYS,
  DEFAULT_ROLE_PERMISSIONS,
  INITIAL_ROLES,
  getDefaultRoleIdForBase,
  resolveEffectivePermissions,
} from '../utils/rbac.js';
import type {
  AppNotification,
  AppSettings,
  AttendanceRecord,
  AuditLogEntry,
  Cohort,
  CustomRole,
  DailyUniform,
  Holiday,
  JournalEntry,
  LeaveRequest,
  PasswordResetRequestItem,
  PermissionKey,
  PermissionOverrides,
  PklEvaluation,
  Placement,
  PklLocation,
  QrDurationMode,
  SchoolSchedule,
  SchoolScheduleStatus,
  UnitQrTokenItem,
  User,
  UserRole,
} from '../types/absenku.js';

function wrapDbError(context: string, error: unknown, fallbackMessage?: string): RepositoryError {
  if (error instanceof RepositoryError) return error;
  console.error(`[DB Error] ${context}:`, error);
  const mapped = mapDatabaseError(
    error,
    fallbackMessage ?? "Terjadi gangguan pada basis data. Silakan coba beberapa saat lagi."
  );
  return new RepositoryError(mapped.statusCode, mapped.message, {
    cause: error,
    pgCode: mapped.pgCode,
  });
}

function makeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'UM';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

const SCHOOL_SCHEDULE_STATUSES: SchoolScheduleStatus[] = ['aktif', 'selesai', 'arsip'];
const DAY_LABELS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat'];

function sanitizeIsoDate(value: unknown, label: string): string {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    throw new RepositoryError(400, `Format ${label} harus YYYY-MM-DD.`);
  }
  const [year, month, day] = raw.split('-').map(Number);
  const ms = Date.UTC(year, month - 1, day);
  if (new Date(ms).toISOString().slice(0, 10) !== raw) {
    throw new RepositoryError(400, `${label} tidak valid.`);
  }
  return raw;
}

function requireClock(value: unknown, label: string): string {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(raw)) {
    throw new RepositoryError(400, `Format ${label} harus HH:MM.`);
  }
  return raw;
}

function requireNumberInRange(
  value: unknown,
  label: string,
  min: number,
  max: number,
  options: { integer?: boolean } = {}
): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) {
    throw new RepositoryError(400, `${label} harus berupa angka yang valid.`);
  }
  if (options.integer && !Number.isInteger(parsed)) {
    throw new RepositoryError(400, `${label} harus berupa bilangan bulat.`);
  }
  if (parsed < min || parsed > max) {
    throw new RepositoryError(400, `${label} harus di antara ${min} dan ${max}.`);
  }
  return parsed;
}

function validateLeaveDateRange(
  startValue: unknown,
  endValue: unknown
): { startDate: string; endDate: string; dates: string[] } {
  const startDate = sanitizeIsoDate(startValue, 'tanggal mulai izin');
  const endDate = sanitizeIsoDate(endValue, 'tanggal selesai izin');
  const [startYear, startMonth, startDay] = startDate.split('-').map(Number);
  const [endYear, endMonth, endDay] = endDate.split('-').map(Number);
  const startMs = Date.UTC(startYear, startMonth - 1, startDay);
  const endMs = Date.UTC(endYear, endMonth - 1, endDay);
  if (
    new Date(startMs).toISOString().slice(0, 10) !== startDate ||
    new Date(endMs).toISOString().slice(0, 10) !== endDate
  ) {
    throw new RepositoryError(400, 'Tanggal izin tidak valid.');
  }
  if (endMs < startMs) {
    throw new RepositoryError(400, 'Tanggal selesai tidak boleh lebih awal dari tanggal mulai.');
  }
  const dayCount = Math.floor((endMs - startMs) / 86_400_000) + 1;
  if (dayCount > 366) {
    throw new RepositoryError(400, 'Rentang pengajuan izin maksimal 366 hari.');
  }
  const dates: string[] = [];
  for (let offset = 0; offset < dayCount; offset += 1) {
    dates.push(new Date(startMs + offset * 86_400_000).toISOString().slice(0, 10));
  }
  return { startDate, endDate, dates };
}

function sanitizeClock(value: unknown, fallback: string): string {
  const raw = typeof value === 'string' ? value.trim() : '';
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(raw) ? raw : fallback;
}

function sanitizeWorkRules(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter((item) => item.length > 0)
    .slice(0, 20)
    .map((item) => item.slice(0, 240));
}

function toSchoolSchedule(row: typeof schoolSchedules.$inferSelect): SchoolSchedule {
  const status = SCHOOL_SCHEDULE_STATUSES.includes(row.status as SchoolScheduleStatus)
    ? (row.status as SchoolScheduleStatus)
    : 'aktif';
  return {
    id: row.id,
    schoolName: row.schoolName,
    wave: row.wave,
    startDate: row.startDate,
    endDate: row.endDate,
    status,
    notes: row.notes ?? undefined,
    aliases: Array.isArray(row.aliases) ? row.aliases : [],
  };
}

function toDailyUniform(row: typeof dailyUniforms.$inferSelect): DailyUniform {
  return {
    id: row.id,
    dayOfWeek: row.dayOfWeek,
    label: row.label,
    uniform: row.uniform,
    notes: row.notes ?? undefined,
  };
}

function sanitizePermissionKeys(keys: unknown): PermissionKey[] {
  if (!Array.isArray(keys)) return [];
  const allowed = new Set<string>(ALL_PERMISSION_KEYS);
  const seen = new Set<PermissionKey>();
  for (const item of keys) {
    if (typeof item === 'string' && allowed.has(item)) {
      seen.add(item as PermissionKey);
    }
  }
  return Array.from(seen);
}

function toPublicUser(row: typeof users.$inferSelect): User {
  const grant = row.permissionOverrides?.grant
    ? sanitizePermissionKeys(row.permissionOverrides.grant)
    : [];
  const revoke = row.permissionOverrides?.revoke
    ? sanitizePermissionKeys(row.permissionOverrides.revoke)
    : [];
  const hasOverrides = grant.length > 0 || revoke.length > 0;

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role as UserRole,
    customRoleId: row.customRoleId ?? undefined,
    permissionOverrides: hasOverrides ? { grant, revoke } : undefined,
    nis: row.nis ?? undefined,
    kelas: row.kelas ?? undefined,
    jurusan: row.jurusan ?? undefined,
    fakultas: row.fakultas ?? undefined,
    jabatan: row.jabatan ?? undefined,
    programStudi: row.programStudi ?? undefined,
    schoolOrigin: row.schoolOrigin ?? undefined,
    studentInfo: row.studentInfo ?? undefined,
    phone: row.phone,
    active: row.active,
    cohortId: row.cohortId ?? undefined,
    pembimbingId: row.pembimbingId ?? undefined,
    locationId: row.locationId ?? undefined,
    avatarInitials: row.avatarInitials,
  };
}

function toCustomRole(row: typeof roles.$inferSelect): CustomRole {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    baseRole: row.baseRole as UserRole,
    permissions: sanitizePermissionKeys(row.permissions),
    isSystem: row.isSystem,
    active: row.active,
    createdAt: row.createdAt ? row.createdAt.toISOString() : undefined,
  };
}

async function ensureRolesSeeded(): Promise<void> {
  const existingRoles = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(roles);
  if ((existingRoles[0]?.count ?? 0) > 0) return;

  await db
    .insert(roles)
    .values(
      INITIAL_ROLES.map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
        baseRole: r.baseRole,
        permissions: r.permissions,
        isSystem: r.isSystem,
        active: r.active,
      }))
    )
    .onConflictDoNothing();
}

async function ensureSchedulesAndUniformsSeeded(): Promise<void> {
  const existingSchedules = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(schoolSchedules);
  if ((existingSchedules[0]?.count ?? 0) === 0) {
    await db
      .insert(schoolSchedules)
      .values(INITIAL_SCHOOL_SCHEDULES)
      .onConflictDoNothing();
  }

  const existingUniforms = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(dailyUniforms);
  if ((existingUniforms[0]?.count ?? 0) === 0) {
    await db
      .insert(dailyUniforms)
      .values(INITIAL_DAILY_UNIFORMS)
      .onConflictDoNothing();
  }

  const settingRows = await db.select().from(appSettings).where(eq(appSettings.id, 1)).limit(1);
  const mappedSettings = settingRows[0] ? mapSettingsRow(settingRows[0]) : null;
  if (
    mappedSettings &&
    mappedSettings.workRules.length === 0 &&
    INITIAL_SETTINGS.workRules &&
    INITIAL_SETTINGS.workRules.length > 0
  ) {
    await db
      .update(appSettings)
      .set({
        workRules: INITIAL_SETTINGS.workRules,
        breakStart: mappedSettings.breakStart || INITIAL_SETTINGS.breakStart || '12:00',
        breakEnd: mappedSettings.breakEnd || INITIAL_SETTINGS.breakEnd || '13:00',
      })
      .where(eq(appSettings.id, 1));
  }
}

// In-memory cache (TTL 60s) for rarely-changed attendance config: campus
// settings/geofence, work units, and holidays. Warm serverless instances
// (Vercel Hobby) skip re-querying Neon on every check-in/bootstrap.
// Invalidated below whenever an admin mutates any of these tables.
// shortcut: per-process TTL cache, up to 60s stale on other warm instances; upgrade: shared/versioned invalidation when multi-instance staleness actually bites.
const ATTENDANCE_CONFIG_TTL_MS = 60_000;

type AttendanceConfig = {
  settings: AppSettings;
  holidays: Holiday[];
  workUnits: PklLocation[];
};

let attendanceConfigCache: (AttendanceConfig & { expiresAt: number }) | null = null;
let attendanceConfigPromise: Promise<AttendanceConfig> | null = null;
// Bumped on every invalidation. A load that started before a mutation must
// not resurrect its pre-mutation snapshot into the cache when it finishes.
let attendanceConfigGeneration = 0;

export function invalidateAttendanceConfigCache(): void {
  attendanceConfigGeneration += 1;
  attendanceConfigCache = null;
  attendanceConfigPromise = null;
}

function mapSettingsRow(row: typeof appSettings.$inferSelect): AppSettings {
  return {
    allowManualAttendance: row.allowManualAttendance,
    defaultWorkStart: row.defaultWorkStart,
    defaultWorkEnd: row.defaultWorkEnd,
    defaultToleranceMinutes: row.defaultToleranceMinutes,
    maxAttachmentMb: row.maxAttachmentMb,
    requireGeofence: Boolean(row.requireGeofence),
    requireDynamicQr: Boolean(row.requireDynamicQr),
    geofenceRadiusMeters: row.geofenceRadiusMeters,
    geofenceCenterLat: row.geofenceCenterLat ?? DEFAULT_GEOFENCE_CENTER_LAT,
    geofenceCenterLng: row.geofenceCenterLng ?? DEFAULT_GEOFENCE_CENTER_LNG,
    breakStart: row.breakStart ?? '12:00',
    breakEnd: row.breakEnd ?? '13:00',
    workRules: Array.isArray(row.workRules) ? row.workRules : [],
  };
}

async function getCachedAttendanceConfig(): Promise<AttendanceConfig> {
  if (attendanceConfigCache && attendanceConfigCache.expiresAt > Date.now()) {
    return attendanceConfigCache;
  }
  if (attendanceConfigPromise) return attendanceConfigPromise;
  const generationAtLoadStart = attendanceConfigGeneration;
  const promise = (async (): Promise<AttendanceConfig> => {
    const [unitRows, holidayRows, settingsRows] = await Promise.all([
      db.select().from(workUnits),
      db.select().from(holidays),
      db.select().from(appSettings).where(eq(appSettings.id, 1)).limit(1),
    ]);
    const config: AttendanceConfig = {
      settings: settingsRows[0] ? mapSettingsRow(settingsRows[0]) : { ...INITIAL_SETTINGS },
      holidays: holidayRows as Holiday[],
      workUnits: unitRows as PklLocation[],
    };
    if (generationAtLoadStart === attendanceConfigGeneration) {
      attendanceConfigCache = { ...config, expiresAt: Date.now() + ATTENDANCE_CONFIG_TTL_MS };
    }
    return config;
  })();
  attendanceConfigPromise = promise;
  try {
    return await promise;
  } finally {
    if (attendanceConfigPromise === promise) attendanceConfigPromise = null;
  }
}

export async function getAllRoles(): Promise<CustomRole[]> {
  try {
    await ensureRolesSeeded();
    const rows = await db.select().from(roles);
    const mapped = rows.map(toCustomRole);
    return mapped.sort((a, b) => {
      if (a.isSystem !== b.isSystem) return a.isSystem ? -1 : 1;
      return a.name.localeCompare(b.name, 'id');
    });
  } catch (error) {
    throw wrapDbError('getAllRoles', error);
  }
}

export async function getEffectivePermissionsForUser(user: User): Promise<Set<PermissionKey>> {
  const allRoles = await getAllRoles();
  return resolveEffectivePermissions(user, allRoles);
}

/**
 * Defense-in-depth authorization for repository mutations. Route middleware
 * already checks the same action permission; repeating it here means a
 * future route that forgets the middleware cannot reopen view-only menu
 * permissions as mutation rights.
 */
async function assertActorPermission(
  actor: User,
  permission: PermissionKey
): Promise<Set<PermissionKey>> {
  const perms = await getEffectivePermissionsForUser(actor);
  if (!perms.has(permission)) {
    throw new RepositoryError(
      403,
      'Anda tidak memiliki izin aksi untuk melakukan perubahan ini.'
    );
  }
  return perms;
}

/** Anti-privilege-escalation: nobody may grant permissions they do not hold. */
function assertPermissionsSubset(
  actorPerms: Set<PermissionKey>,
  granted: Iterable<PermissionKey>,
  message = 'Anda tidak dapat memberikan izin melebihi izin yang Anda miliki sendiri.'
): void {
  for (const key of granted) {
    if (!actorPerms.has(key)) {
      throw new RepositoryError(403, message);
    }
  }
}

async function effectivePermissionsOfUserRow(
  row: typeof users.$inferSelect
): Promise<Set<PermissionKey>> {
  const allRoles = await getAllRoles();
  return resolveEffectivePermissions(toPublicUser(row), allRoles);
}

let seedPromise: Promise<void> | null = null;
let schemaExtrasPromise: Promise<void> | null = null;

export async function ensureExtendedSchema(): Promise<void> {
  if (schemaExtrasPromise) return schemaExtrasPromise;
  schemaExtrasPromise = (async () => {
    try {
      // Check if schema updates were already applied (e.g. via Drizzle push / Cloud SQL UpdateSchema)
      // so runtime read/write DB users without DDL privileges never fail.
      const checkRes = await db.execute(sql`
        SELECT
          (SELECT count(*)::int FROM information_schema.tables
            WHERE table_schema = 'public'
              AND table_name IN ('pkl_evaluations', 'file_attachments', 'password_reset_requests', 'unit_qr_tokens')) AS extra_tables,
          (SELECT count(*)::int FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name = 'app_settings'
              AND column_name IN (
                'require_geofence',
                'require_dynamic_qr',
                'geofence_radius_meters',
                'geofence_center_lat',
                'geofence_center_lng'
              )) AS setting_cols,
          (SELECT count(*)::int FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name = 'attendance_records'
              AND column_name IN ('check_in_lat', 'check_in_lng', 'check_out_lat', 'check_out_lng', 'distance_meters', 'verification_method')) AS att_cols,
          (SELECT count(*)::int FROM information_schema.tables
            WHERE table_schema = 'public'
              AND table_name IN ('school_schedules', 'daily_uniforms')) AS schedule_tables,
          (SELECT count(*)::int FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name = 'app_settings'
              AND column_name IN ('break_start', 'break_end', 'work_rules')) AS schedule_cols,
          (SELECT count(*)::int FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name = 'users'
              AND column_name = 'token_version') AS user_cols,
          (SELECT count(*)::int FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name = 'password_reset_requests'
              AND column_name = 'attempts') AS reset_attempts_cols
      `);
      const row = (checkRes.rows?.[0] ?? {}) as {
        extra_tables?: number;
        setting_cols?: number;
        att_cols?: number;
        schedule_tables?: number;
        schedule_cols?: number;
        user_cols?: number;
        reset_attempts_cols?: number;
      };
      if (
        Number(row.extra_tables ?? 0) >= 4 &&
        Number(row.setting_cols ?? 0) >= 5 &&
        Number(row.att_cols ?? 0) >= 6 &&
        Number(row.schedule_tables ?? 0) >= 2 &&
        Number(row.schedule_cols ?? 0) >= 3 &&
        Number(row.user_cols ?? 0) >= 1 &&
        Number(row.reset_attempts_cols ?? 0) >= 1
      ) {
        // One row per holiday date: drop pre-existing duplicates (keeping the
        // earliest physical row per date), then enforce it with a unique
        // index. Best-effort — runtime DB users may lack DDL rights, and the
        // app-level upserts below keep dates unique without it.
        try {
          await db.execute(sql`
            DELETE FROM holidays a
            USING holidays b
            WHERE a.date = b.date AND a.ctid > b.ctid
          `);
          await db.execute(sql`
            CREATE UNIQUE INDEX IF NOT EXISTS holidays_date_uidx ON holidays(date)
          `);
        } catch (indexError) {
          console.warn(
            'Holiday date unique index skipped:',
            indexError instanceof Error ? indexError.message : indexError
          );
        }
        try {
          await db.execute(sql`
            CREATE UNIQUE INDEX IF NOT EXISTS password_reset_requests_one_active_uidx
            ON password_reset_requests(user_id)
            WHERE status IN ('pending', 'approved')
          `);
        } catch (indexError) {
          console.warn(
            'Password-reset one-active index skipped:',
            indexError instanceof Error ? indexError.message : indexError
          );
        }
        return;
      }

      await db.execute(sql`
        ALTER TABLE users
          ADD COLUMN IF NOT EXISTS token_version integer NOT NULL DEFAULT 1
      `);
      await db.execute(sql`
        ALTER TABLE attendance_records
          ADD COLUMN IF NOT EXISTS check_in_lat double precision,
          ADD COLUMN IF NOT EXISTS check_in_lng double precision,
          ADD COLUMN IF NOT EXISTS check_out_lat double precision,
          ADD COLUMN IF NOT EXISTS check_out_lng double precision,
          ADD COLUMN IF NOT EXISTS distance_meters integer,
          ADD COLUMN IF NOT EXISTS verification_method text
      `);
      await db.execute(sql`
        ALTER TABLE app_settings
          ADD COLUMN IF NOT EXISTS require_geofence boolean NOT NULL DEFAULT true,
          ADD COLUMN IF NOT EXISTS require_dynamic_qr boolean NOT NULL DEFAULT true,
          ADD COLUMN IF NOT EXISTS geofence_radius_meters integer NOT NULL DEFAULT 100,
          ADD COLUMN IF NOT EXISTS geofence_center_lat double precision NOT NULL DEFAULT -7.3308,
          ADD COLUMN IF NOT EXISTS geofence_center_lng double precision NOT NULL DEFAULT 108.2236
      `);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS pkl_evaluations (
          id text PRIMARY KEY,
          student_id text NOT NULL UNIQUE,
          pembimbing_id text NOT NULL,
          cohort_id text,
          discipline_score integer NOT NULL,
          attitude_score integer NOT NULL,
          performance_score integer NOT NULL,
          report_score integer NOT NULL,
          final_score double precision NOT NULL,
          grade text NOT NULL,
          notes text,
          status text NOT NULL DEFAULT 'draft',
          updated_at text NOT NULL
        )
      `);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS file_attachments (
          id text PRIMARY KEY,
          owner_user_id text NOT NULL,
          category text NOT NULL,
          file_name text NOT NULL,
          mime_type text NOT NULL,
          size_bytes integer NOT NULL,
          data_base64 text NOT NULL,
          created_at text NOT NULL
        )
      `);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS password_reset_requests (
          id text PRIMARY KEY,
          user_id text NOT NULL,
          email text NOT NULL,
          token_hash text,
          attempts integer NOT NULL DEFAULT 0,
          status text NOT NULL DEFAULT 'pending',
          expires_at text,
          created_at text NOT NULL,
          resolved_by text,
          resolved_at text
        )
      `);
      await db.execute(sql`
        ALTER TABLE password_reset_requests
          ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 0
      `);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS unit_qr_tokens (
          id text PRIMARY KEY,
          work_unit_id text NOT NULL REFERENCES work_units(id) ON DELETE CASCADE,
          token text NOT NULL UNIQUE,
          label text NOT NULL,
          duration_mode text NOT NULL,
          expires_at text,
          is_active boolean NOT NULL DEFAULT true,
          created_by_id text NOT NULL,
          created_by_name text NOT NULL,
          created_by_role text NOT NULL,
          revoked_by_name text,
          created_at timestamp DEFAULT now()
        )
      `);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS school_schedules (
          id text PRIMARY KEY,
          school_name text NOT NULL,
          wave integer NOT NULL CHECK (wave BETWEEN 1 AND 4),
          start_date text NOT NULL CHECK (start_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
          end_date text NOT NULL CHECK (end_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
          status text NOT NULL DEFAULT 'aktif' CHECK (status IN ('aktif', 'selesai', 'arsip')),
          notes text,
          aliases jsonb NOT NULL DEFAULT '[]'::jsonb,
          CONSTRAINT school_schedules_date_order CHECK (start_date <= end_date)
        )
      `);
      await db.execute(sql`
        CREATE UNIQUE INDEX IF NOT EXISTS school_schedules_name_wave_uq
          ON school_schedules (school_name, wave)
      `);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS daily_uniforms (
          id text PRIMARY KEY,
          day_of_week integer NOT NULL UNIQUE CHECK (day_of_week BETWEEN 1 AND 5),
          label text NOT NULL,
          uniform text NOT NULL,
          notes text
        )
      `);
      await db.execute(sql`
        ALTER TABLE app_settings
          ADD COLUMN IF NOT EXISTS break_start text NOT NULL DEFAULT '12:00',
          ADD COLUMN IF NOT EXISTS break_end text NOT NULL DEFAULT '13:00',
          ADD COLUMN IF NOT EXISTS work_rules jsonb NOT NULL DEFAULT '[]'::jsonb
      `);
    } catch (error) {
      schemaExtrasPromise = null;
      throw wrapDbError('ensureExtendedSchema', error);
    }
  })();
  return schemaExtrasPromise;
}

export async function ensureDatabaseSeeded(): Promise<void> {
  await ensureExtendedSchema();
  if (seedPromise) {
    return seedPromise;
  }
  seedPromise = (async () => {
    try {
      await ensureRolesSeeded();
      await ensureSchedulesAndUniformsSeeded();

      const isDemoSeed = process.env['SEED_DEMO_DATA'] === 'true' && process.env['NODE_ENV'] !== 'production';
      if (!isDemoSeed) {
        return;
      }

      const existing = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(users);
      if ((existing[0]?.count ?? 0) > 0) {
        return;
      }

      const wib = getWibTimeParts();
      const seedUsers = createInitialUsers();
      const defaultHash = hashPassword('password');

      await db.transaction(async (tx) => {
        const recheck = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(users);
        if ((recheck[0]?.count ?? 0) > 0) return;

        await tx.insert(appSettings).values({
          id: 1,
          ...INITIAL_SETTINGS,
        });

        await tx.insert(workUnits).values(INITIAL_LOCATIONS);
        await tx.insert(cohorts).values(INITIAL_COHORTS);
        await tx.insert(schoolSchedules).values(INITIAL_SCHOOL_SCHEDULES);
        await tx.insert(dailyUniforms).values(INITIAL_DAILY_UNIFORMS);
        await tx.insert(holidays).values(INITIAL_HOLIDAYS);

        await tx.insert(users).values(
          seedUsers.map((u) => ({
            id: u.id,
            name: u.name,
            email: u.email,
            passwordHash: defaultHash,
            role: u.role,
            customRoleId: getDefaultRoleIdForBase(u.role),
            permissionOverrides: null,
            nis: u.nis ?? null,
            kelas: u.kelas ?? null,
            jurusan: u.jurusan ?? null,
            schoolOrigin: u.schoolOrigin ?? null,
            studentInfo: u.studentInfo ?? null,
            phone: u.phone,
            active: u.active,
            cohortId: u.cohortId ?? null,
            pembimbingId: u.pembimbingId ?? null,
            locationId: u.locationId ?? null,
            avatarInitials: u.avatarInitials,
          }))
        );

        await tx.insert(placements).values(createInitialPlacements(seedUsers));

        const initialAttendance = createInitialAttendance(seedUsers, wib.dateIso);
        if (initialAttendance.length > 0) {
          await tx.insert(attendanceRecords).values(
            initialAttendance.map((a) => ({
              id: a.id,
              studentId: a.studentId,
              locationId: a.locationId,
              date: a.date,
              status: a.status,
              checkInTime: a.checkInTime ?? null,
              checkOutTime: a.checkOutTime ?? null,
              scannedBarcode: a.scannedBarcode ?? null,
              checkOutBarcode: a.checkOutBarcode ?? null,
              isManual: a.isManual ?? false,
              manualReason: a.manualReason ?? null,
            }))
          );
        }

        const initialJournals = createInitialJournals(seedUsers, wib.dateIso);
        if (initialJournals.length > 0) {
          await tx.insert(journals).values(
            initialJournals.map((j) => ({
              id: j.id,
              studentId: j.studentId,
              pembimbingId: j.pembimbingId,
              date: j.date,
              activity: j.activity,
              description: j.description,
              durationMinutes: j.durationMinutes,
              photoDataUrl: j.photoDataUrl ?? null,
              photoName: j.photoName ?? null,
              status: j.status,
              supervisorNote: j.supervisorNote ?? null,
              createdAt: j.createdAt,
              reviewedAt: j.reviewedAt ?? null,
            }))
          );
        }

        const initialLeaves = createInitialLeaves(wib.dateIso);
        if (initialLeaves.length > 0) {
          await tx.insert(leaveRequests).values(
            initialLeaves.map((l) => ({
              id: l.id,
              studentId: l.studentId,
              pembimbingId: l.pembimbingId,
              type: l.type,
              startDate: l.startDate,
              endDate: l.endDate,
              reason: l.reason,
              attachmentName: l.attachmentName ?? null,
              attachmentSizeBytes: l.attachmentSizeBytes ?? null,
              attachmentPreviewUrl: l.attachmentPreviewUrl ?? null,
              status: l.status,
              supervisorNote: l.supervisorNote ?? null,
              createdAt: l.createdAt,
              reviewedAt: l.reviewedAt ?? null,
            }))
          );
        }

        const initialNotifs = createInitialNotifications(wib.dateIso);
        if (initialNotifs.length > 0) {
          await tx.insert(notifications).values(initialNotifs);
        }

        const initialLogs = createInitialAuditLogs(wib.dateIso);
        if (initialLogs.length > 0) {
          await tx.insert(auditLogs).values(initialLogs);
        }
      });
    } catch (error) {
      seedPromise = null;
      throw wrapDbError('ensureDatabaseSeeded', error);
    }
  })();
  return seedPromise;
}

export async function findUserById(userId: string): Promise<User | null> {
  try {
    const rows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    return rows[0] ? toPublicUser(rows[0]) : null;
  } catch (error) {
    throw wrapDbError('findUserById', error);
  }
}

export async function findUserForAuth(
  userId: string
): Promise<{ user: User; tokenVersion: number } | null> {
  try {
    const rows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    const row = rows[0];
    return row ? { user: toPublicUser(row), tokenVersion: row.tokenVersion } : null;
  } catch (error) {
    throw wrapDbError('findUserForAuth', error);
  }
}

export async function bumpUserTokenVersion(userId: string): Promise<number> {
  try {
    const rows = await db
      .update(users)
      .set({ tokenVersion: sql`${users.tokenVersion} + 1` })
      .where(eq(users.id, userId))
      .returning({ tokenVersion: users.tokenVersion });
    return rows[0]?.tokenVersion ?? 0;
  } catch (error) {
    throw wrapDbError('bumpUserTokenVersion', error);
  }
}

export async function authenticateWithCredentials(
  identifier: string,
  plainPassword: string
): Promise<{ ok: true; user: User; tokenVersion: number } | { ok: false; error: string }> {
  try {
    await ensureDatabaseSeeded();
    const trimmed = identifier.trim();
    const lower = trimmed.toLowerCase();

    const matched = await db
      .select()
      .from(users)
      .where(or(sql`lower(${users.email}) = ${lower}`, eq(users.nis, trimmed)))
      .limit(1);

    const row = matched[0];
    if (!row || !verifyPassword(plainPassword, row.passwordHash)) {
      return { ok: false, error: 'Email/NIS atau kata sandi tidak sesuai.' };
    }
    if (!row.active) {
      return {
        ok: false,
        error: 'Akun Anda sedang dinonaktifkan. Hubungi administrator kampus.',
      };
    }
    return { ok: true, user: toPublicUser(row), tokenVersion: row.tokenVersion };
  } catch (error) {
    throw wrapDbError('authenticateWithCredentials', error);
  }
}

export async function upsertFirebaseUser(input: {
  uid: string;
  email: string;
  name: string;
  emailVerified: boolean;
}): Promise<User> {
  try {
    const cleanEmail = input.email.trim().toLowerCase();
    // Link existing seeded/admin user if email matches, otherwise create new siswa record
    const existingByEmail = cleanEmail
      ? await db
          .select()
          .from(users)
          .where(sql`lower(${users.email}) = ${cleanEmail}`)
          .limit(1)
      : [];

    if (existingByEmail[0]) {
      const alreadyLinked = existingByEmail[0].firebaseUid === input.uid;
      if (!alreadyLinked && !input.emailVerified) {
        throw new RepositoryError(
          403,
          'Email akun Firebase belum diverifikasi. Verifikasi email terlebih dahulu sebelum menautkan akun.'
        );
      }
      // Linking a privileged account purely by matching email is opt-in:
      // an admin must enable it explicitly (or link the account first).
      if (
        !alreadyLinked &&
        existingByEmail[0].role !== 'siswa' &&
        process.env['ALLOW_FIREBASE_LINK_PRIVILEGED'] !== 'true'
      ) {
        throw new RepositoryError(
          403,
          'Akun pembimbing/admin tidak dapat ditautkan otomatis lewat email. Masuk dengan kata sandi atau hubungi administrator.'
        );
      }
      const updated = await db
        .update(users)
        .set({ firebaseUid: input.uid })
        .where(eq(users.id, existingByEmail[0].id))
        .returning();
      return toPublicUser(updated[0]);
    }

    if (!input.emailVerified || !cleanEmail) {
      throw new RepositoryError(
        400,
        'Email harus diverifikasi dan valid untuk membuat akun pengguna.'
      );
    }
    // Self-registration via Firebase is off unless explicitly enabled;
    // accounts are normally created/imported by an administrator.
    if (process.env['ALLOW_FIREBASE_AUTO_CREATE'] !== 'true') {
      throw new RepositoryError(
        403,
        'Akun Anda belum terdaftar. Hubungi administrator kampus untuk dibuatkan akun.'
      );
    }
    const generatedId = `usr-fb-${input.uid.slice(0, 12)}`;
    const result = await db
      .insert(users)
      .values({
        id: generatedId,
        firebaseUid: input.uid,
        name: input.name,
        email: cleanEmail,
        role: 'siswa',
        phone: '-',
        active: true,
        avatarInitials: makeInitials(input.name),
      })
      .onConflictDoUpdate({
        target: users.firebaseUid,
        set: {
          email: cleanEmail,
          name: input.name,
        },
      })
      .returning();

    return toPublicUser(result[0]);
  } catch (error) {
    throw wrapDbError('upsertFirebaseUser', error);
  }
}

export async function changeUserPassword(
  userId: string,
  oldPassword: string,
  newPassword: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const rows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    const row = rows[0];
    if (!row) return { ok: false, error: 'Sesi tidak ditemukan.' };
    if (!verifyPassword(oldPassword, row.passwordHash)) {
      return { ok: false, error: 'Kata sandi saat ini tidak cocok.' };
    }
    if (newPassword.length < 8) {
      return { ok: false, error: 'Kata sandi baru minimal 8 karakter.' };
    }
    await db
      .update(users)
      .set({
        passwordHash: hashPassword(newPassword),
        tokenVersion: sql`${users.tokenVersion} + 1`,
      })
      .where(eq(users.id, userId));
    return { ok: true };
  } catch (error) {
    throw wrapDbError('changeUserPassword', error);
  }
}

export async function getBootstrapForUser(authUser: User) {
  try {
    await ensureExtendedSchema();
    const wib = getWibTimeParts();
    const allRoles = await getAllRoles();
    const effectivePerms = resolveEffectivePermissions(authUser, allRoles);
    const canAudit = effectivePerms.has('admin-audit');
    // Password-reset requests are account-recovery data: action permission
    // only, never the view-only admin-pengguna menu.
    const canManageUsers = effectivePerms.has('action.manage_users');
    const canManageRoles =
      effectivePerms.has('admin-peran') || effectivePerms.has('action.manage_roles');
    // Full campus-wide data (backup/export source) requires being an admin,
    // or holding BOTH the backup menu and the export action. A single
    // admin-* menu permission (e.g. admin-laporan on a unit coordinator)
    // must never unlock every user's contact data, GPS, journals, leave
    // attachments, and evaluations.
    const hasFullDataAccess =
      ALL_PERMISSION_KEYS.every((key) => effectivePerms.has(key)) ||
      (effectivePerms.has('admin-backup') && effectivePerms.has('action.export_reports'));
    // Dashboard/report VIEW menus only unlock aggregate summaries. The
    // per-person directory and campus-wide attendance rows require a
    // management/export action (or full data access), never a view menu.
    const canViewUserDirectory =
      hasFullDataAccess ||
      effectivePerms.has('admin-pengguna') ||
      effectivePerms.has('action.manage_users') ||
      effectivePerms.has('admin-peran') ||
      effectivePerms.has('action.manage_roles') ||
      effectivePerms.has('admin-penempatan');
    const canViewCampusAttendance =
      hasFullDataAccess || effectivePerms.has('action.export_reports');
    const canViewCampusPlacements =
      hasFullDataAccess ||
      canViewCampusAttendance ||
      effectivePerms.has('admin-penempatan') ||
      effectivePerms.has('admin-pengguna') ||
      effectivePerms.has('action.manage_users');
    const isSupervisor = authUser.role === 'pembimbing';

    let supervisedStudentIds: string[] = [];
    if (isSupervisor) {
      const assignedRows = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.role, 'siswa'), eq(users.pembimbingId, authUser.id)));
      supervisedStudentIds = assignedRows.map((row) => row.id);
    }
    const supervisedSet = new Set(supervisedStudentIds);

    const usersQuery: PromiseLike<Array<typeof users.$inferSelect>> = canViewUserDirectory
      ? db.select().from(users)
      : isSupervisor
      ? db
          .select()
          .from(users)
          .where(
            or(
              eq(users.id, authUser.id),
              eq(users.role, 'pembimbing'),
              and(eq(users.role, 'siswa'), eq(users.pembimbingId, authUser.id))
            )
          )
      : db
          .select()
          .from(users)
          .where(
            authUser.pembimbingId
              ? or(eq(users.id, authUser.id), eq(users.id, authUser.pembimbingId))
              : eq(users.id, authUser.id)
          );

    const placementsQuery: PromiseLike<Array<typeof placements.$inferSelect>> =
      canViewCampusPlacements
        ? db.select().from(placements)
        : isSupervisor
        ? supervisedStudentIds.length > 0
          ? db.select().from(placements).where(inArray(placements.studentId, supervisedStudentIds))
          : Promise.resolve([])
        : db.select().from(placements).where(eq(placements.studentId, authUser.id));

    const attendanceQuery: PromiseLike<Array<typeof attendanceRecords.$inferSelect>> =
      canViewCampusAttendance
        ? db.select().from(attendanceRecords)
        : isSupervisor
        ? supervisedStudentIds.length > 0
          ? db
              .select()
              .from(attendanceRecords)
              .where(inArray(attendanceRecords.studentId, supervisedStudentIds))
          : Promise.resolve([])
        : db
            .select()
            .from(attendanceRecords)
            .where(eq(attendanceRecords.studentId, authUser.id));

    // Journals, leave requests (with attachments), and evaluations are
    // personal records: full access, the assigned supervisor, or the
    // student themself. Report/dashboard menus do not widen this scope.
    const journalsQuery: PromiseLike<Array<typeof journals.$inferSelect>> = hasFullDataAccess
      ? db.select().from(journals)
      : isSupervisor
      ? supervisedStudentIds.length > 0
        ? db
            .select()
            .from(journals)
            .where(
              or(
                eq(journals.pembimbingId, authUser.id),
                inArray(journals.studentId, supervisedStudentIds)
              )
            )
        : db.select().from(journals).where(eq(journals.pembimbingId, authUser.id))
      : db.select().from(journals).where(eq(journals.studentId, authUser.id));

    const leavesQuery: PromiseLike<Array<typeof leaveRequests.$inferSelect>> = hasFullDataAccess
      ? db.select().from(leaveRequests)
      : isSupervisor
      ? supervisedStudentIds.length > 0
        ? db
            .select()
            .from(leaveRequests)
            .where(
              or(
                eq(leaveRequests.pembimbingId, authUser.id),
                inArray(leaveRequests.studentId, supervisedStudentIds)
              )
            )
        : db.select().from(leaveRequests).where(eq(leaveRequests.pembimbingId, authUser.id))
      : db.select().from(leaveRequests).where(eq(leaveRequests.studentId, authUser.id));

    const evaluationsQuery: PromiseLike<Array<typeof pklEvaluations.$inferSelect>> =
      hasFullDataAccess
        ? db.select().from(pklEvaluations)
        : isSupervisor
        ? supervisedStudentIds.length > 0
          ? db
              .select()
              .from(pklEvaluations)
              .where(
                or(
                  eq(pklEvaluations.pembimbingId, authUser.id),
                  inArray(pklEvaluations.studentId, supervisedStudentIds)
                )
              )
          : db.select().from(pklEvaluations).where(eq(pklEvaluations.pembimbingId, authUser.id))
        : db
            .select()
            .from(pklEvaluations)
            .where(
              and(
                eq(pklEvaluations.studentId, authUser.id),
                eq(pklEvaluations.status, 'final')
              )
            );

    const [
      attendanceConfig,
      allCohorts,
      allSchoolSchedules,
      allDailyUniforms,
      scopedUsersRows,
      scopedPlacements,
      scopedAttendanceRows,
      scopedJournalsRows,
      scopedLeavesRows,
      scopedEvaluationRows,
      userNotifications,
      allAuditLogs,
      allResetRows,
    ] = await Promise.all([
      getCachedAttendanceConfig(),
      db.select().from(cohorts),
      db.select().from(schoolSchedules),
      db.select().from(dailyUniforms),
      usersQuery,
      placementsQuery,
      attendanceQuery,
      journalsQuery,
      leavesQuery,
      evaluationsQuery,
      db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, authUser.id))
        .orderBy(desc(notifications.createdAt))
        .limit(100),
      canAudit
        ? db.select().from(auditLogs).orderBy(desc(auditLogs.timestamp)).limit(200)
        : Promise.resolve([] as Array<typeof auditLogs.$inferSelect>),
      canManageUsers
        ? db
            .select()
            .from(passwordResetRequests)
            .orderBy(desc(passwordResetRequests.createdAt))
            .limit(100)
        : Promise.resolve([] as Array<typeof passwordResetRequests.$inferSelect>),
    ]);

    const settings: AppSettings = attendanceConfig.settings;

    // Field-level minimization on top of row scoping. The response shape is
    // unchanged; sensitive fields are blanked for viewers without a need.
    const canSeeEmails =
      hasFullDataAccess ||
      effectivePerms.has('admin-pengguna') ||
      effectivePerms.has('action.manage_users') ||
      canManageRoles;
    const canSeePhones = hasFullDataAccess || effectivePerms.has('action.manage_users');
    const publicUsers = scopedUsersRows.map((row) => {
      const user = toPublicUser(row);
      if (hasFullDataAccess || user.id === authUser.id) return user;
      const isSupervisedStudent = supervisedSet.has(user.id);
      return {
        ...user,
        email: canSeeEmails || isSupervisedStudent ? user.email : '',
        phone: canSeePhones || isSupervisedStudent ? user.phone : '-',
        studentInfo:
          canManageUsers || isSupervisedStudent ? user.studentInfo : undefined,
        permissionOverrides: canManageRoles ? user.permissionOverrides : undefined,
      };
    });
    const userById = new Map(publicUsers.map((u) => [u.id, u]));
    // shortcut: inline bootstrap row mapping kept local; upgrade: extract per-domain mappers when repository.ts splits by domain.
    const scopedPlacementsOut: Placement[] = scopedPlacements.map((row) => ({
      id: row.id,
      studentId: row.studentId,
      locationId: row.locationId,
      pembimbingId: row.pembimbingId,
      cohortId: row.cohortId,
      startDate: row.startDate,
      endDate: row.endDate,
      active: row.active,
    }));

    const scopedEvaluations: PklEvaluation[] = scopedEvaluationRows.map((ev) => ({
      id: ev.id,
      studentId: ev.studentId,
      pembimbingId: ev.pembimbingId,
      cohortId: ev.cohortId ?? undefined,
      disciplineScore: ev.disciplineScore,
      attitudeScore: ev.attitudeScore,
      performanceScore: ev.performanceScore,
      reportScore: ev.reportScore,
      finalScore: ev.finalScore,
      grade: ev.grade,
      notes: ev.notes ?? undefined,
      status: ev.status === 'final' ? 'final' : 'draft',
      updatedAt: ev.updatedAt,
    }));

    const resetItems: PasswordResetRequestItem[] = allResetRows.map((r) => {
      const u = userById.get(r.userId);
      return {
        id: r.id,
        userId: r.userId,
        userName: u?.name ?? r.email,
        email: r.email,
        role: (u?.role ?? 'siswa') as UserRole,
        status: r.status as PasswordResetRequestItem['status'],
        createdAt: r.createdAt,
        expiresAt: r.expiresAt ?? undefined,
        resolvedAt: r.resolvedAt ?? undefined,
      };
    });

    // Static unit barcode codes are attendance credentials: only QR/unit
    // managers receive them. Students and other roles get blank codes.
    const canSeeBarcodeCodes =
      effectivePerms.has('admin-lokasi') ||
      effectivePerms.has('action.manage_master_data') ||
      effectivePerms.has('pembimbing-qr');
    const locationsOut = attendanceConfig.workUnits.map((unit) =>
      canSeeBarcodeCodes ? unit : { ...unit, barcodeCode: '' }
    );

    return {
      todayIso: wib.dateIso,
      currentUser: authUser,
      roles: canManageRoles
        ? allRoles
        : allRoles
            .filter((r) => r.active || r.id === authUser.customRoleId)
            .map((r) =>
              r.id === (authUser.customRoleId ?? getDefaultRoleIdForBase(authUser.role))
                ? r
                : { ...r, permissions: [] }
            ),
      users: publicUsers,
      locations: locationsOut,
      cohorts: allCohorts as Cohort[],
      schoolSchedules: allSchoolSchedules.map(toSchoolSchedule),
      dailyUniforms: allDailyUniforms.map(toDailyUniform),
      placements: scopedPlacementsOut,
      holidays: attendanceConfig.holidays,
      attendance: scopedAttendanceRows.map((a) => {
        const isOwn = a.studentId === authUser.id;
        const isSupervised = supervisedSet.has(a.studentId);
        const canSeeGps = hasFullDataAccess || isOwn;
        const canSeeScanDetail = hasFullDataAccess || isOwn || isSupervised;
        return {
          ...a,
          checkInTime: a.checkInTime ?? undefined,
          checkOutTime: a.checkOutTime ?? undefined,
          scannedBarcode: canSeeScanDetail ? a.scannedBarcode ?? undefined : undefined,
          checkOutBarcode: canSeeScanDetail ? a.checkOutBarcode ?? undefined : undefined,
          isManual: a.isManual ?? undefined,
          manualReason: canSeeScanDetail ? a.manualReason ?? undefined : undefined,
          checkInLat: canSeeGps ? a.checkInLat ?? undefined : undefined,
          checkInLng: canSeeGps ? a.checkInLng ?? undefined : undefined,
          checkOutLat: canSeeGps ? a.checkOutLat ?? undefined : undefined,
          checkOutLng: canSeeGps ? a.checkOutLng ?? undefined : undefined,
          distanceMeters: a.distanceMeters ?? undefined,
          verificationMethod: (a.verificationMethod as AttendanceRecord['verificationMethod']) ?? undefined,
        };
      }),
      journals: scopedJournalsRows.map((j) => {
        const canSeePhoto =
          hasFullDataAccess || j.studentId === authUser.id || j.pembimbingId === authUser.id;
        return {
          ...j,
          photoDataUrl: canSeePhoto ? j.photoDataUrl ?? undefined : undefined,
          photoName: j.photoName ?? undefined,
          supervisorNote: j.supervisorNote ?? undefined,
          reviewedAt: j.reviewedAt ?? undefined,
        };
      }) as JournalEntry[],
      leaves: scopedLeavesRows.map((l) => {
        const canSeeAttachment =
          hasFullDataAccess || l.studentId === authUser.id || l.pembimbingId === authUser.id;
        return {
          ...l,
          attachmentName: l.attachmentName ?? undefined,
          attachmentSizeBytes: l.attachmentSizeBytes ?? undefined,
          attachmentPreviewUrl: canSeeAttachment
            ? l.attachmentPreviewUrl ?? undefined
            : undefined,
          supervisorNote: l.supervisorNote ?? undefined,
          reviewedAt: l.reviewedAt ?? undefined,
        };
      }) as LeaveRequest[],
      evaluations: scopedEvaluations,
      passwordResetRequests: resetItems,
      notifications: userNotifications as AppNotification[],
      auditLogs: allAuditLogs as AuditLogEntry[],
      settings,
    };
  } catch (error) {
    throw wrapDbError('getBootstrapForUser', error);
  }
}

async function validateScanAndGeofence(params: {
  rawScan: string;
  unit: PklLocation | undefined;
  allUnits: PklLocation[];
  requireDynamicQr: boolean;
  requireGeofence: boolean;
  radiusMeters: number;
  centerLat?: number;
  centerLng?: number;
  lat?: number;
  lng?: number;
}): Promise<{
  ok: boolean;
  reason?: string;
  scannedCode?: string;
  verificationMethod?: 'dynamic_qr' | 'unit_qr' | 'static_barcode';
  distanceMeters?: number;
}> {
  if (!params.unit) {
    return { ok: false, reason: 'Unit kerja penempatan belum ditentukan untuk akun Anda.' };
  }

  const trimmedRaw = params.rawScan.trim();
  const parsedManaged = parseManagedUnitQrPayload(trimmedRaw);
  const parsedDynamic = parseDynamicQrPayload(trimmedRaw);
  let verificationMethod: 'dynamic_qr' | 'unit_qr' | 'static_barcode' = 'static_barcode';
  let scannedCode = parsedDynamic.barcodeCode;

  if (parsedManaged.isManagedUnitQr) {
    if (parsedManaged.isDynamicSession) {
      // Rotating managed payload: UMB-QRDYN|CODE|NONCE|WINDOW|SIG. The
      // legacy 4-part static token is never scannable, so a screenshot of
      // the session token (or of an old QR) cannot be replayed.
      if (
        parsedManaged.windowIndex === undefined ||
        !parsedManaged.nonce ||
        !parsedManaged.signature
      ) {
        return {
          ok: false,
          reason:
            'QR dinamis lama tidak berlaku lagi. Pindai QR berputar terbaru dari layar unit kerja Anda.',
        };
      }
      if (parsedManaged.barcodeCode !== params.unit.barcodeCode.trim().toUpperCase()) {
        return {
          ok: false,
          reason: `QR Code ini bukan milik unit penempatan Anda (${params.unit.name}).`,
        };
      }
      const sessionRows = await db
        .select()
        .from(unitQrTokens)
        .where(
          and(
            eq(unitQrTokens.workUnitId, params.unit.id),
            eq(unitQrTokens.durationMode, 'dynamic_45s'),
            eq(unitQrTokens.isActive, true)
          )
        );
      const sessionRow = sessionRows.find(
        (row) => parseManagedUnitQrPayload(row.token).nonce === parsedManaged.nonce
      );
      if (!sessionRow) {
        return {
          ok: false,
          reason:
            'Sesi QR dinamis tidak dikenali atau sudah dicabut. Pindai QR resmi dari unit kerja Anda.',
        };
      }
      const sessionCreatedMs =
        sessionRow.createdAt instanceof Date
          ? sessionRow.createdAt.getTime()
          : new Date(sessionRow.createdAt ?? '').getTime();
      const sessionExpiryMs = sessionRow.expiresAt
        ? new Date(sessionRow.expiresAt).getTime()
        : Number.isFinite(sessionCreatedMs)
        ? sessionCreatedMs + 24 * 60 * 60 * 1000
        : null;
      if (sessionExpiryMs !== null && Date.now() > sessionExpiryMs) {
        return {
          ok: false,
          reason: `Sesi QR dinamis "${sessionRow.label}" sudah kedaluwarsa. Minta Admin atau Pembimbing menerbitkan QR baru.`,
        };
      }
      const windowCheck = verifyManagedDynamicQrPayload(
        params.unit.barcodeCode,
        parsedManaged.nonce,
        parsedManaged.windowIndex,
        parsedManaged.signature
      );
      if (!windowCheck.valid) {
        return {
          ok: false,
          reason: windowCheck.expired
            ? 'QR dinamis sudah kedaluwarsa. Pindai ulang kode terbaru di layar unit kerja.'
            : 'QR dinamis tidak valid. Pindai QR resmi dari unit kerja Anda.',
        };
      }
      verificationMethod = 'dynamic_qr';
      scannedCode = params.unit.barcodeCode;
    } else {
      const tokenRows = await db
        .select()
        .from(unitQrTokens)
        .where(eq(unitQrTokens.token, trimmedRaw))
        .limit(1);
      const tokenRow = tokenRows[0];

      if (!tokenRow || !verifySignedUnitQrTokenSignature(trimmedRaw)) {
        return {
          ok: false,
          reason: 'Token QR tidak dikenali atau tidak terdaftar. Pindai QR resmi dari unit kerja Anda.',
        };
      }

      if (tokenRow.workUnitId !== params.unit.id) {
        const otherUnit = params.allUnits.find((u) => u.id === tokenRow.workUnitId);
        return {
          ok: false,
          reason: `QR Code ini milik ${otherUnit?.name ?? 'unit kerja lain'}, bukan unit penempatan Anda (${params.unit.name}).`,
        };
      }

      if (!tokenRow.isActive) {
        return {
          ok: false,
          reason: `QR Code "${tokenRow.label}" sudah dicabut${
            tokenRow.revokedByName ? ` oleh ${tokenRow.revokedByName}` : ''
          }. Silakan pindai QR terbaru dari unit kerja.`,
        };
      }

      // Legacy 'permanent' tokens without an expiry are capped by age.
      const createdMs =
        tokenRow.createdAt instanceof Date
          ? tokenRow.createdAt.getTime()
          : new Date(tokenRow.createdAt ?? '').getTime();
      const permanentCapMs =
        tokenRow.durationMode === 'permanent' && Number.isFinite(createdMs)
          ? createdMs + QR_PERMANENT_MAX_DAYS * 24 * 60 * 60 * 1000
          : null;
      const effectiveExpiryMs = tokenRow.expiresAt
        ? new Date(tokenRow.expiresAt).getTime()
        : permanentCapMs;
      if (
        effectiveExpiryMs !== null &&
        Number.isFinite(effectiveExpiryMs) &&
        Date.now() > effectiveExpiryMs
      ) {
        return {
          ok: false,
          reason: `QR Code "${tokenRow.label}" sudah kedaluwarsa. Minta Admin atau Pembimbing menerbitkan QR baru.`,
        };
      }

      if (params.requireDynamicQr) {
        return {
          ok: false,
          reason: 'Kebijakan kampus mewajibkan QR mode dinamis 10 menit dari layar kios unit kerja.',
        };
      }

      verificationMethod = 'unit_qr';
      scannedCode = params.unit.barcodeCode;
    }
  } else if (parsedDynamic.isDynamic) {
    const dynCheck = verifyDynamicQrToken(trimmedRaw, params.unit.barcodeCode);
    if (!dynCheck.valid) {
      if (dynCheck.expired) {
        return {
          ok: false,
          reason: 'QR Dinamis sudah kedaluwarsa. Pindai ulang kode terbaru di layar kios unit kerja.',
        };
      }
      return {
        ok: false,
        reason: `QR Dinamis tidak cocok dengan unit kerja penempatan Anda (${params.unit.name}).`,
      };
    }
    verificationMethod = 'dynamic_qr';
    scannedCode = dynCheck.barcodeCode;
  } else {
    if (params.requireDynamicQr) {
      return {
        ok: false,
        reason: 'Kebijakan kampus mewajibkan pemindaian QR Dinamis dari layar kios unit kerja.',
      };
    }
    const validation = validateScannedUnitBarcode(trimmedRaw, params.unit, params.allUnits);
    if (!validation.valid) {
      return { ok: false, reason: validation.reason ?? 'Barcode unit kerja tidak sesuai.' };
    }
    scannedCode = validation.scannedCode;
  }

  const lat = typeof params.lat === 'number' && Number.isFinite(params.lat) ? params.lat : undefined;
  const lng = typeof params.lng === 'number' && Number.isFinite(params.lng) ? params.lng : undefined;
  if (
    (lat !== undefined && (lat < -90 || lat > 90)) ||
    (lng !== undefined && (lng < -180 || lng > 180))
  ) {
    return { ok: false, reason: 'Koordinat GPS tidak valid.' };
  }

  if (params.requireGeofence && (lat === undefined || lng === undefined)) {
    return {
      ok: false,
      reason: 'Lokasi GPS diperlukan untuk verifikasi geofence. Aktifkan izin lokasi lalu coba lagi.',
    };
  }

  let distanceMeters: number | undefined;
  if (lat !== undefined && lng !== undefined) {
    const geofence = evaluateGeofence(
      lat,
      lng,
      params.centerLat ?? params.unit.lat,
      params.centerLng ?? params.unit.lng,
      params.radiusMeters
    );
    distanceMeters = geofence.distanceMeters;
    if (params.requireGeofence && !geofence.withinRadius) {
      return {
        ok: false,
        reason: `Presensi ditolak: jarak Anda ${geofence.distanceMeters} m dari ${params.unit.name}, melebihi radius ${geofence.radiusMeters} m.`,
      };
    }
  }

  return {
    ok: true,
    scannedCode,
    verificationMethod,
    distanceMeters,
  };
}

const CHECK_IN_EARLIEST_MINUTES_BEFORE_START = 120;
const CHECK_IN_LATEST_MINUTES_AFTER_END = 60;
const CHECK_OUT_MINIMUM_MINUTES_AFTER_CHECK_IN = 30;

/**
 * Server-side attendance eligibility shared by check-in paths (QR, manual):
 * active placement covering today, not a holiday/weekend, and inside a
 * sane window around the unit's work hours. Returns an error message or
 * null when attendance may proceed.
 */
async function validateCheckInEligibility(params: {
  authUser: User;
  settings: AppSettings;
  holidays: Holiday[];
  unit: PklLocation | undefined;
  dateIso: string;
  nowMinutes: number;
}): Promise<string | null> {
  const { authUser, settings, holidays, unit, dateIso, nowMinutes } = params;

  const holiday = holidays.find((h) => h.date === dateIso);
  if (holiday) {
    return `Hari ini libur (${holiday.name}). Presensi tidak diperlukan.`;
  }
  const [year, month, day] = dateIso.split('-').map(Number);
  const dayOfWeek = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  if (dayOfWeek === 0 || dayOfWeek === 6) {
    return 'Presensi hanya dilakukan pada hari kerja (Senin-Jumat).';
  }

  const placementRows = await db
    .select()
    .from(placements)
    .where(eq(placements.studentId, authUser.id));
  if (placementRows.length > 0) {
    const activePlacement = placementRows.find(
      (p) =>
        p.active &&
        p.startDate <= dateIso &&
        p.endDate >= dateIso &&
        p.locationId === authUser.locationId
    );
    if (!activePlacement) {
      return 'Penempatan PKL Anda tidak aktif pada tanggal ini. Hubungi administrator kampus.';
    }
  }

  const workStart = unit?.workStart ?? settings.defaultWorkStart;
  const workEnd = unit?.workEnd ?? settings.defaultWorkEnd;
  const earliest = timeStringToMinutes(workStart) - CHECK_IN_EARLIEST_MINUTES_BEFORE_START;
  const latest = timeStringToMinutes(workEnd) + CHECK_IN_LATEST_MINUTES_AFTER_END;
  if (nowMinutes < earliest) {
    return `Presensi masuk belum dibuka. Silakan presensi mulai pukul ${workStart} WIB (paling awal 2 jam sebelumnya).`;
  }
  if (nowMinutes > latest) {
    return `Waktu presensi masuk hari ini sudah berakhir (jam kerja ${workStart}-${workEnd} WIB). Hubungi pembimbing Anda.`;
  }
  return null;
}

export async function recordCheckIn(
  authUser: User,
  params: {
    scannedBarcode?: string;
    isManual?: boolean;
    manualReason?: string;
    lat?: number;
    lng?: number;
  }
): Promise<{ ok: boolean; message: string; record?: AttendanceRecord }> {
  try {
    await ensureExtendedSchema();
    const wib = getWibTimeParts();
    const [{ settings, holidays, workUnits: allUnits }, todayRows] = await Promise.all([
      getCachedAttendanceConfig(),
      db
        .select()
        .from(attendanceRecords)
        .where(
          sql`${attendanceRecords.studentId} = ${authUser.id} AND ${attendanceRecords.date} = ${wib.dateIso}`
        )
        .limit(1),
    ]);

    if (!authUser.locationId) {
      return {
        ok: false,
        message:
          'Unit kerja penempatan Anda belum ditetapkan. Hubungi administrator sebelum melakukan presensi.',
      };
    }

    const existing = todayRows[0];

    if (existing?.checkInTime) {
      return { ok: false, message: 'Anda sudah melakukan absen masuk hari ini.' };
    }
    if (existing && (existing.status === 'izin' || existing.status === 'sakit')) {
      return {
        ok: false,
        message: 'Anda tercatat Izin/Sakit hari ini sehingga tidak perlu absen masuk.',
      };
    }

    const unit = allUnits.find((u) => u.id === authUser.locationId);
    if (unit && !unit.active) {
      return {
        ok: false,
        message: `Unit kerja penempatan Anda (${unit.name}) sedang nonaktif. Presensi tidak dapat dilakukan.`,
      };
    }
    const eligibilityError = await validateCheckInEligibility({
      authUser,
      settings,
      holidays,
      unit,
      dateIso: wib.dateIso,
      nowMinutes: wib.hours * 60 + wib.minutes,
    });
    if (eligibilityError) {
      return { ok: false, message: eligibilityError };
    }
    let validatedCode: string | undefined;
    let verificationMethod: 'dynamic_qr' | 'unit_qr' | 'static_barcode' | 'manual' = 'manual';
    let distanceMeters: number | undefined;

    if (params.isManual) {
      if (!settings.allowManualAttendance) {
        return {
          ok: false,
          message: 'Opsi absen manual saat ini dinonaktifkan oleh administrator kampus.',
        };
      }
      if (!params.manualReason || params.manualReason.trim().length < 10) {
        return { ok: false, message: 'Alasan absen manual minimal 10 karakter.' };
      }
      // Mandatory geofence also applies to manual attendance: omitting GPS
      // coordinates must not bypass it. The existing radius check below
      // still rejects coordinates outside the allowed radius.
      const manualCoordsValid =
        typeof params.lat === 'number' &&
        Number.isFinite(params.lat) &&
        params.lat >= -90 &&
        params.lat <= 90 &&
        typeof params.lng === 'number' &&
        Number.isFinite(params.lng) &&
        params.lng >= -180 &&
        params.lng <= 180;
      if (settings.requireGeofence && !manualCoordsValid) {
        return {
          ok: false,
          message:
            'Lokasi GPS wajib disertakan untuk absen manual karena verifikasi geofence aktif. Aktifkan izin lokasi lalu coba lagi.',
        };
      }
    } else {
      const scanCheck = await validateScanAndGeofence({
        rawScan: params.scannedBarcode ?? '',
        unit,
        allUnits,
        requireDynamicQr: Boolean(settings.requireDynamicQr),
        requireGeofence: Boolean(settings.requireGeofence),
        radiusMeters: settings.geofenceRadiusMeters,
        centerLat: settings.geofenceCenterLat,
        centerLng: settings.geofenceCenterLng,
        lat: params.lat,
        lng: params.lng,
      });
      if (!scanCheck.ok) {
        return { ok: false, message: scanCheck.reason ?? 'Verifikasi presensi gagal.' };
      }
      validatedCode = scanCheck.scannedCode;
      verificationMethod = scanCheck.verificationMethod ?? 'static_barcode';
      distanceMeters = scanCheck.distanceMeters;
    }

    const hasValidCoords =
      typeof params.lat === 'number' &&
      Number.isFinite(params.lat) &&
      params.lat >= -90 &&
      params.lat <= 90 &&
      typeof params.lng === 'number' &&
      Number.isFinite(params.lng) &&
      params.lng >= -180 &&
      params.lng <= 180;
    const checkInLat = hasValidCoords ? params.lat! : null;
    const checkInLng = hasValidCoords ? params.lng! : null;
    if (distanceMeters === undefined && hasValidCoords && unit) {
      distanceMeters = evaluateGeofence(
        checkInLat!,
        checkInLng!,
        settings.geofenceCenterLat ?? unit.lat,
        settings.geofenceCenterLng ?? unit.lng,
        settings.geofenceRadiusMeters
      ).distanceMeters;
    }

    if (
      params.isManual &&
      settings.requireGeofence &&
      hasValidCoords &&
      distanceMeters !== undefined &&
      distanceMeters > settings.geofenceRadiusMeters
    ) {
      return {
        ok: false,
        message: `Anda berada ${Math.round(distanceMeters)} m dari pusat unit kerja (radius izin ${settings.geofenceRadiusMeters} m). Absen manual di luar area tidak diterima.`,
      };
    }

    const workStart = unit?.workStart ?? settings.defaultWorkStart;
    const tolerance = unit?.toleranceMinutes ?? settings.defaultToleranceMinutes;
    const status = evaluateCheckInStatus(wib.hmFormatted, workStart, tolerance);

    const recordId = existing?.id ?? `att-${Date.now()}`;
    const payload = {
      id: recordId,
      studentId: authUser.id,
      locationId: authUser.locationId,
      date: wib.dateIso,
      status,
      checkInTime: wib.hmFormatted,
      checkOutTime: existing?.checkOutTime ?? null,
      scannedBarcode: validatedCode ?? null,
      checkOutBarcode: existing?.checkOutBarcode ?? null,
      isManual: Boolean(params.isManual),
      manualReason: params.isManual ? params.manualReason!.trim() : null,
      checkInLat,
      checkInLng,
      distanceMeters: distanceMeters ?? null,
      verificationMethod,
    };

    await db
      .insert(attendanceRecords)
      .values(payload)
      .onConflictDoUpdate({
        target: attendanceRecords.id,
        set: payload,
      });

    const statusText = status === 'hadir' ? 'Hadir tepat waktu' : 'Terlambat';
    const methodLabel =
      verificationMethod === 'dynamic_qr'
        ? 'QR Dinamis terverifikasi'
        : verificationMethod === 'unit_qr'
        ? 'QR Unit Kerja terverifikasi'
        : params.isManual
        ? 'Absen masuk manual'
        : 'Barcode unit terverifikasi';
    const message = `${methodLabel} · Masuk ${wib.hmFormatted} WIB (${statusText}).`;

    return {
      ok: true,
      message,
      record: {
        id: payload.id,
        studentId: payload.studentId,
        locationId: payload.locationId,
        date: payload.date,
        status,
        checkInTime: payload.checkInTime,
        scannedBarcode: payload.scannedBarcode ?? undefined,
        isManual: payload.isManual,
        manualReason: payload.manualReason ?? undefined,
        checkInLat: payload.checkInLat ?? undefined,
        checkInLng: payload.checkInLng ?? undefined,
        distanceMeters: payload.distanceMeters ?? undefined,
        verificationMethod,
      },
    };
  } catch (error) {
    const pg = extractPgErrorCode(error);
    const hint = `${pg.constraint ?? ''} ${pg.detail ?? ''}`.toLowerCase();
    if (pg.code === '23505' && hint.includes('attendance')) {
      return { ok: false, message: 'Anda sudah tercatat melakukan presensi hari ini.' };
    }
    throw wrapDbError('recordCheckIn', error);
  }
}

export async function recordCheckOut(
  authUser: User,
  params: {
    scannedBarcode?: string;
    isManual?: boolean;
    manualReason?: string;
    lat?: number;
    lng?: number;
  }
): Promise<{ ok: boolean; message: string; record?: AttendanceRecord }> {
  try {
    await ensureExtendedSchema();
    const wib = getWibTimeParts();
    const [{ settings, workUnits: allUnits }, todayRows] = await Promise.all([
      getCachedAttendanceConfig(),
      db
        .select()
        .from(attendanceRecords)
        .where(
          sql`${attendanceRecords.studentId} = ${authUser.id} AND ${attendanceRecords.date} = ${wib.dateIso}`
        )
        .limit(1),
    ]);
    const existing = todayRows[0];

    if (!existing || !existing.checkInTime) {
      return { ok: false, message: 'Anda belum melakukan absen masuk hari ini.' };
    }
    if (existing.checkOutTime) {
      return { ok: false, message: 'Anda sudah melakukan absen pulang hari ini.' };
    }
    const minutesSinceCheckIn =
      wib.hours * 60 + wib.minutes - timeStringToMinutes(existing.checkInTime);
    if (minutesSinceCheckIn < CHECK_OUT_MINIMUM_MINUTES_AFTER_CHECK_IN) {
      return {
        ok: false,
        message: `Absen pulang baru dapat dilakukan minimal ${CHECK_OUT_MINIMUM_MINUTES_AFTER_CHECK_IN} menit setelah absen masuk.`,
      };
    }

    const unit = allUnits.find((u) => u.id === authUser.locationId);
    if (unit && !unit.active) {
      return {
        ok: false,
        message: `Unit kerja penempatan Anda (${unit.name}) sedang nonaktif. Presensi tidak dapat dilakukan.`,
      };
    }
    let validatedCode: string | undefined;

    if (params.isManual) {
      if (!settings.allowManualAttendance) {
        return {
          ok: false,
          message: 'Opsi absen manual saat ini dinonaktifkan oleh administrator kampus.',
        };
      }
      if (!params.manualReason || params.manualReason.trim().length < 10) {
        return { ok: false, message: 'Alasan absen manual minimal 10 karakter.' };
      }
      // Mandatory geofence also applies to manual check-out (see check-in).
      const manualCoordsValid =
        typeof params.lat === 'number' &&
        Number.isFinite(params.lat) &&
        params.lat >= -90 &&
        params.lat <= 90 &&
        typeof params.lng === 'number' &&
        Number.isFinite(params.lng) &&
        params.lng >= -180 &&
        params.lng <= 180;
      if (settings.requireGeofence && !manualCoordsValid) {
        return {
          ok: false,
          message:
            'Lokasi GPS wajib disertakan untuk absen pulang manual karena verifikasi geofence aktif. Aktifkan izin lokasi lalu coba lagi.',
        };
      }
      if (settings.requireGeofence && manualCoordsValid && unit) {
        const distance = evaluateGeofence(
          params.lat!,
          params.lng!,
          settings.geofenceCenterLat ?? unit.lat,
          settings.geofenceCenterLng ?? unit.lng,
          settings.geofenceRadiusMeters
        ).distanceMeters;
        if (distance > settings.geofenceRadiusMeters) {
          return {
            ok: false,
            message: `Anda berada ${Math.round(distance)} m dari pusat unit kerja (radius izin ${settings.geofenceRadiusMeters} m). Absen pulang manual di luar area tidak diterima.`,
          };
        }
      }
    } else {
      const scanCheck = await validateScanAndGeofence({
        rawScan: params.scannedBarcode ?? '',
        unit,
        allUnits,
        requireDynamicQr: Boolean(settings.requireDynamicQr),
        requireGeofence: Boolean(settings.requireGeofence),
        radiusMeters: settings.geofenceRadiusMeters,
        centerLat: settings.geofenceCenterLat,
        centerLng: settings.geofenceCenterLng,
        lat: params.lat,
        lng: params.lng,
      });
      if (!scanCheck.ok) {
        return { ok: false, message: scanCheck.reason ?? 'Verifikasi presensi pulang gagal.' };
      }
      validatedCode = scanCheck.scannedCode;
    }

    const nextManualReason = params.manualReason
      ? `${existing.manualReason ? existing.manualReason + ' | ' : ''}Pulang: ${params.manualReason.trim()}`
      : existing.manualReason;
    const hasValidCoords =
      typeof params.lat === 'number' &&
      Number.isFinite(params.lat) &&
      params.lat >= -90 &&
      params.lat <= 90 &&
      typeof params.lng === 'number' &&
      Number.isFinite(params.lng) &&
      params.lng >= -180 &&
      params.lng <= 180;
    const checkOutLat = hasValidCoords ? params.lat! : null;
    const checkOutLng = hasValidCoords ? params.lng! : null;

    const updated = await db
      .update(attendanceRecords)
      .set({
        checkOutTime: wib.hmFormatted,
        checkOutBarcode: params.isManual ? existing.checkOutBarcode : (validatedCode ?? null),
        isManual: Boolean(existing.isManual || params.isManual),
        manualReason: nextManualReason ?? null,
        checkOutLat,
        checkOutLng,
      })
      .where(eq(attendanceRecords.id, existing.id))
      .returning();

    const row = updated[0];
    const message = params.isManual
      ? `Absen pulang manual dicatat pukul ${wib.hmFormatted} WIB.`
      : `Verifikasi berhasil · Absen pulang pukul ${wib.hmFormatted} WIB.`;

    return {
      ok: true,
      message,
      record: {
        id: row.id,
        studentId: row.studentId,
        locationId: row.locationId,
        date: row.date,
        status: row.status as AttendanceRecord['status'],
        checkInTime: row.checkInTime ?? undefined,
        checkOutTime: row.checkOutTime ?? undefined,
        scannedBarcode: row.scannedBarcode ?? undefined,
        checkOutBarcode: row.checkOutBarcode ?? undefined,
        isManual: row.isManual ?? undefined,
        manualReason: row.manualReason ?? undefined,
        checkInLat: row.checkInLat ?? undefined,
        checkInLng: row.checkInLng ?? undefined,
        checkOutLat: row.checkOutLat ?? undefined,
        checkOutLng: row.checkOutLng ?? undefined,
        distanceMeters: row.distanceMeters ?? undefined,
        verificationMethod: (row.verificationMethod as AttendanceRecord['verificationMethod']) ?? undefined,
      },
    };
  } catch (error) {
    throw wrapDbError('recordCheckOut', error);
  }
}

export async function saveStudentJournal(
  authUser: User,
  input: {
    id?: string;
    date: string;
    activity: string;
    description: string;
    durationMinutes: number;
    photoDataUrl?: string;
    photoName?: string;
  }
): Promise<{ journal: JournalEntry; isEdit: boolean }> {
  try {
    const wib = getWibTimeParts();
    if (input.id) {
      const existing = await db
        .select()
        .from(journals)
        .where(eq(journals.id, input.id))
        .limit(1);
      if (!existing[0] || existing[0].studentId !== authUser.id) {
        throw new Error('Jurnal tidak ditemukan.');
      }
      if (existing[0].status === 'disetujui') {
        throw new Error('Jurnal yang sudah disetujui tidak dapat diubah.');
      }
      const updated = await db
        .update(journals)
        .set({
          date: input.date,
          activity: input.activity.trim(),
          description: input.description.trim(),
          durationMinutes: input.durationMinutes,
          ...(input.photoDataUrl !== undefined
            ? {
                photoDataUrl: input.photoDataUrl,
                photoName: input.photoName ?? null,
              }
            : {}),
          status: 'menunggu',
          supervisorNote: null,
          reviewedAt: null,
        })
        .where(eq(journals.id, input.id))
        .returning();
      return {
        isEdit: true,
        journal: {
          ...updated[0],
          status: updated[0].status as JournalEntry['status'],
          photoDataUrl: updated[0].photoDataUrl ?? undefined,
          photoName: updated[0].photoName ?? undefined,
          supervisorNote: updated[0].supervisorNote ?? undefined,
          reviewedAt: updated[0].reviewedAt ?? undefined,
        },
      };
    }

    if (!authUser.pembimbingId) {
      throw new RepositoryError(
        400,
        'Akun Anda belum memiliki pembimbing yang ditetapkan. Hubungi administrator untuk mengatur penempatan.'
      );
    }
    const newJournal = {
      id: `jrn-${Date.now()}`,
      studentId: authUser.id,
      pembimbingId: authUser.pembimbingId,
      date: input.date,
      activity: input.activity.trim(),
      description: input.description.trim(),
      durationMinutes: input.durationMinutes,
      photoDataUrl: input.photoDataUrl ?? null,
      photoName: input.photoName ?? null,
      status: 'menunggu',
      supervisorNote: null,
      createdAt: `${wib.dateIso} ${wib.hmFormatted}`,
      reviewedAt: null,
    };

    await db.insert(journals).values(newJournal);
    await db.insert(notifications).values({
      id: `notif-${Date.now()}`,
      userId: authUser.pembimbingId,
      title: 'Jurnal Baru Masuk',
      message: `${authUser.name} mengirim jurnal "${newJournal.activity}".`,
      category: 'jurnal',
      createdAt: `${wib.dateIso} ${wib.hmFormatted}`,
      read: false,
    });

    return {
      isEdit: false,
      journal: {
        ...newJournal,
        status: 'menunggu',
        photoDataUrl: newJournal.photoDataUrl ?? undefined,
        photoName: newJournal.photoName ?? undefined,
        supervisorNote: undefined,
        reviewedAt: undefined,
      },
    };
  } catch (error) {
    if (error instanceof Error && error.message.includes('Jurnal')) throw error;
    throw wrapDbError('saveStudentJournal', error);
  }
}

export async function createStudentLeave(
  authUser: User,
  input: {
    type: 'izin' | 'sakit';
    startDate: string;
    endDate: string;
    reason: string;
    attachmentName?: string;
    attachmentSizeBytes?: number;
    attachmentPreviewUrl?: string;
  }
): Promise<LeaveRequest> {
  try {
    const wib = getWibTimeParts();
    const { startDate, endDate } = validateLeaveDateRange(input.startDate, input.endDate);

    if (!authUser.pembimbingId) {
      throw new RepositoryError(
        400,
        'Akun Anda belum memiliki pembimbing yang ditetapkan. Hubungi administrator untuk mengatur penempatan.'
      );
    }

    const newLeave = {
      id: `lve-${Date.now()}`,
      studentId: authUser.id,
      pembimbingId: authUser.pembimbingId,
      type: input.type,
      startDate,
      endDate,
      reason: input.reason.trim(),
      attachmentName: input.attachmentName ?? null,
      attachmentSizeBytes: input.attachmentSizeBytes ?? null,
      attachmentPreviewUrl: input.attachmentPreviewUrl ?? null,
      status: 'menunggu',
      supervisorNote: null,
      createdAt: `${wib.dateIso} ${wib.hmFormatted}`,
      reviewedAt: null,
    };

    await db.insert(leaveRequests).values(newLeave);
    await db.insert(notifications).values({
      id: `notif-${Date.now()}`,
      userId: authUser.pembimbingId,
      title: `Pengajuan ${input.type === 'sakit' ? 'Sakit' : 'Izin'} Baru`,
      message: `${authUser.name} mengajukan ${input.type} untuk tanggal ${startDate}${
        endDate !== startDate ? ` s.d. ${endDate}` : ''
      }.`,
      category: 'izin',
      createdAt: `${wib.dateIso} ${wib.hmFormatted}`,
      read: false,
    });

    return {
      ...newLeave,
      type: input.type,
      status: 'menunggu',
      attachmentName: newLeave.attachmentName ?? undefined,
      attachmentSizeBytes: newLeave.attachmentSizeBytes ?? undefined,
      attachmentPreviewUrl: newLeave.attachmentPreviewUrl ?? undefined,
      supervisorNote: undefined,
      reviewedAt: undefined,
    };
  } catch (error) {
    throw wrapDbError('createStudentLeave', error);
  }
}

export async function cancelStudentLeave(
  authUser: User,
  leaveId: string
): Promise<LeaveRequest> {
  try {
    const rows = await db
      .select()
      .from(leaveRequests)
      .where(eq(leaveRequests.id, leaveId))
      .limit(1);
    const existing = rows[0];
    if (!existing || existing.studentId !== authUser.id) {
      throw new Error('Pengajuan izin tidak ditemukan.');
    }
    if (existing.status !== 'menunggu') {
      throw new Error('Hanya pengajuan berstatus Menunggu yang dapat dibatalkan.');
    }
    const updated = await db
      .update(leaveRequests)
      .set({ status: 'dibatalkan' })
      .where(eq(leaveRequests.id, leaveId))
      .returning();
    const row = updated[0] ?? { ...existing, status: 'dibatalkan' };
    return {
      id: row.id,
      studentId: row.studentId,
      pembimbingId: row.pembimbingId,
      type: row.type as LeaveRequest['type'],
      startDate: row.startDate,
      endDate: row.endDate,
      reason: row.reason,
      attachmentName: row.attachmentName ?? undefined,
      attachmentSizeBytes: row.attachmentSizeBytes ?? undefined,
      attachmentPreviewUrl: row.attachmentPreviewUrl ?? undefined,
      status: (row.status as LeaveRequest['status']) ?? 'dibatalkan',
      supervisorNote: row.supervisorNote ?? undefined,
      createdAt: row.createdAt,
      reviewedAt: row.reviewedAt ?? undefined,
    };
  } catch (error) {
    if (error instanceof Error && error.message.includes('Pengajuan')) throw error;
    throw wrapDbError('cancelStudentLeave', error);
  }
}

export async function reviewStudentJournal(
  actor: User,
  journalId: string,
  decision: 'disetujui' | 'revisi',
  note?: string
): Promise<JournalEntry> {
  try {
    await assertActorPermission(actor, 'action.verify_submissions');
    const wib = getWibTimeParts();
    const rows = await db.select().from(journals).where(eq(journals.id, journalId)).limit(1);
    const target = rows[0];
    if (!target) throw new Error('Jurnal tidak ditemukan.');
    if (actor.role !== 'admin' && target.pembimbingId !== actor.id) {
      throw new Error('Anda tidak berwenang memverifikasi jurnal siswa ini.');
    }
    if (target.status !== 'menunggu' && actor.role !== 'admin') {
      throw new Error('Jurnal yang sudah diverifikasi tidak dapat diubah keputusannya.');
    }

    const reviewedAt = `${wib.dateIso} ${wib.hmFormatted}`;
    const supervisorNote = note?.trim() || target.supervisorNote;

    const updatedRows = await db
      .update(journals)
      .set({
        status: decision,
        supervisorNote,
        reviewedAt,
      })
      .where(eq(journals.id, journalId))
      .returning();

    const row = updatedRows[0] ?? {
      ...target,
      status: decision,
      supervisorNote,
      reviewedAt,
    };

    const updatedEntry: JournalEntry = {
      id: row.id,
      studentId: row.studentId,
      pembimbingId: row.pembimbingId,
      date: row.date,
      activity: row.activity,
      description: row.description,
      durationMinutes: row.durationMinutes,
      photoDataUrl: row.photoDataUrl ?? undefined,
      photoName: row.photoName ?? undefined,
      status: (row.status as JournalEntry['status']) ?? decision,
      supervisorNote: row.supervisorNote ?? undefined,
      reviewedAt: row.reviewedAt ?? undefined,
      createdAt: row.createdAt,
    };

    await db.insert(notifications).values({
      id: `notif-${Date.now()}`,
      userId: target.studentId,
      title: decision === 'disetujui' ? 'Jurnal Disetujui' : 'Jurnal Perlu Revisi',
      message:
        decision === 'disetujui'
          ? `Jurnal "${target.activity}" telah disetujui pembimbing.`
          : `Jurnal "${target.activity}" memerlukan revisi: ${note}`,
      category: 'jurnal',
      createdAt: `${wib.dateIso} ${wib.hmFormatted}`,
      read: false,
    });

    await insertAuditLog(
      actor,
      decision === 'disetujui' ? 'Setujui Jurnal' : 'Minta Revisi Jurnal',
      target.activity,
      note ? `Catatan: ${note}` : 'Disetujui oleh dosen pembimbing'
    );

    return updatedEntry;
  } catch (error) {
    if (error instanceof Error && error.message.includes('Jurnal')) throw error;
    throw wrapDbError('reviewStudentJournal', error);
  }
}

export async function reviewStudentLeave(
  actor: User,
  leaveId: string,
  decision: 'disetujui' | 'ditolak',
  note?: string
): Promise<LeaveRequest> {
  try {
    await assertActorPermission(actor, 'action.verify_submissions');
    const wib = getWibTimeParts();
    const rows = await db
      .select()
      .from(leaveRequests)
      .where(eq(leaveRequests.id, leaveId))
      .limit(1);
    const target = rows[0];
    if (!target) throw new Error('Pengajuan izin tidak ditemukan.');
    if (actor.role !== 'admin' && target.pembimbingId !== actor.id) {
      throw new Error('Anda tidak berwenang memverifikasi pengajuan izin siswa ini.');
    }
    if (target.status === 'dibatalkan') {
      throw new Error('Pengajuan izin yang dibatalkan tidak dapat diverifikasi.');
    }
    if (target.status !== 'menunggu' && actor.role !== 'admin') {
      throw new Error('Pengajuan izin yang sudah diverifikasi tidak dapat diubah keputusannya.');
    }

    const leaveDates =
      decision === 'disetujui' ? validateLeaveDateRange(target.startDate, target.endDate).dates : [];
    const reviewedAt = `${wib.dateIso} ${wib.hmFormatted}`;
    const supervisorNote = note?.trim() || target.supervisorNote;

    let approvedStudent: typeof users.$inferSelect | undefined;
    if (decision === 'disetujui') {
      const stuRows = await db
        .select()
        .from(users)
        .where(eq(users.id, target.studentId))
        .limit(1);
      approvedStudent = stuRows[0];
      if (!approvedStudent) {
        throw new RepositoryError(404, 'Siswa pengaju izin tidak ditemukan.');
      }
      if (!approvedStudent.locationId) {
        throw new RepositoryError(
          400,
          'Unit kerja siswa belum ditetapkan. Tetapkan penempatan sebelum menyetujui izin.'
        );
      }
    }

    const updatedRows = await db
      .update(leaveRequests)
      .set({
        status: decision,
        supervisorNote,
        reviewedAt,
      })
      .where(eq(leaveRequests.id, leaveId))
      .returning();

    const row = updatedRows[0] ?? {
      ...target,
      status: decision,
      supervisorNote,
      reviewedAt,
    };

    if (decision === 'disetujui' && approvedStudent?.locationId) {
      const studentLocationId = approvedStudent.locationId;
      const existingAtt = await db
        .select({ date: attendanceRecords.date })
        .from(attendanceRecords)
        .where(
          sql`${attendanceRecords.studentId} = ${target.studentId} AND ${attendanceRecords.date} >= ${target.startDate} AND ${attendanceRecords.date} <= ${target.endDate}`
        );
      const existingDates = new Set(existingAtt.map((row) => row.date));
      const missingRecords = leaveDates
        .filter((date) => !existingDates.has(date))
        .map((date) => ({
          id: `att-leave-${target.id}-${date}`,
          studentId: target.studentId,
          locationId: studentLocationId,
          date,
          status: target.type,
        }));
      if (missingRecords.length > 0) {
        await db.insert(attendanceRecords).values(missingRecords).onConflictDoNothing();
      }
    }

    await db.insert(notifications).values({
      id: `notif-${Date.now()}`,
      userId: target.studentId,
      title: decision === 'disetujui' ? 'Pengajuan Izin Disetujui' : 'Pengajuan Izin Ditolak',
      message:
        decision === 'disetujui'
          ? `Pengajuan ${target.type} tanggal ${target.startDate} telah disetujui.`
          : `Pengajuan ${target.type} tanggal ${target.startDate} ditolak: ${note}`,
      category: 'izin',
      createdAt: `${wib.dateIso} ${wib.hmFormatted}`,
      read: false,
    });

    await insertAuditLog(
      actor,
      decision === 'disetujui' ? 'Setujui Izin' : 'Tolak Izin',
      `Pengajuan ${target.type}`,
      note ? `Catatan: ${note}` : 'Disetujui pembimbing'
    );

    const updatedLeave: LeaveRequest = {
      id: row.id,
      studentId: row.studentId,
      pembimbingId: row.pembimbingId,
      type: row.type as LeaveRequest['type'],
      startDate: row.startDate,
      endDate: row.endDate,
      reason: row.reason,
      attachmentName: row.attachmentName ?? undefined,
      attachmentSizeBytes: row.attachmentSizeBytes ?? undefined,
      attachmentPreviewUrl: row.attachmentPreviewUrl ?? undefined,
      status: (row.status as LeaveRequest['status']) ?? decision,
      supervisorNote: row.supervisorNote ?? undefined,
      createdAt: row.createdAt,
      reviewedAt: row.reviewedAt ?? undefined,
    };

    return updatedLeave;
  } catch (error) {
    if (error instanceof Error && error.message.includes('Pengajuan')) throw error;
    throw wrapDbError('reviewStudentLeave', error);
  }
}

export async function markUserNotificationRead(userId: string, notifId: string): Promise<void> {
  try {
    await db
      .update(notifications)
      .set({ read: true })
      .where(sql`${notifications.id} = ${notifId} AND ${notifications.userId} = ${userId}`);
  } catch (error) {
    throw wrapDbError('markUserNotificationRead', error);
  }
}

export async function markAllUserNotificationsRead(userId: string): Promise<void> {
  try {
    await db
      .update(notifications)
      .set({ read: true })
      .where(eq(notifications.userId, userId));
  } catch (error) {
    throw wrapDbError('markAllUserNotificationsRead', error);
  }
}

export async function sendAttendanceReminders(
  actor: User,
  options: {
    studentIds?: string[];
    customMessage?: string;
    type?: 'check_in' | 'check_out';
  }
): Promise<{ count: number; recipients: string[] }> {
  try {
    if (actor.role !== 'admin' && actor.role !== 'pembimbing') {
      throw new Error('Hanya Admin dan Dosen Pembimbing yang dapat mengirim pengingat presensi.');
    }
    await assertActorPermission(actor, 'action.verify_submissions');

    const wib = getWibTimeParts();
    const todayIso = wib.dateIso;
    const type = options.type ?? 'check_in';

    // 1. Fetch eligible active students
    let targetStudents: Array<typeof users.$inferSelect> = [];
    if (options.studentIds !== undefined) {
      const idSet = new Set(options.studentIds);
      if (idSet.size === 0) {
        return { count: 0, recipients: [] };
      }
      const rows = await db
        .select()
        .from(users)
        .where(and(eq(users.role, 'siswa'), eq(users.active, true)));
      targetStudents = rows.filter((u) => idSet.has(u.id));
    } else {
      // Find all students who haven't checked in (or checked out) today
      const allActiveStudents = await db
        .select()
        .from(users)
        .where(and(eq(users.role, 'siswa'), eq(users.active, true)));

      const todayRecords = await db
        .select()
        .from(attendanceRecords)
        .where(eq(attendanceRecords.date, todayIso));

      const checkedInStudentIds = new Set(todayRecords.map((r) => r.studentId));
      const checkedOutStudentIds = new Set(
        todayRecords.filter((r) => Boolean(r.checkOutTime)).map((r) => r.studentId)
      );

      if (type === 'check_out') {
        // Students who checked in, but have NOT checked out
        targetStudents = allActiveStudents.filter(
          (u) => checkedInStudentIds.has(u.id) && !checkedOutStudentIds.has(u.id)
        );
      } else {
        // Students who haven't checked in at all today
        targetStudents = allActiveStudents.filter((u) => !checkedInStudentIds.has(u.id));
      }
    }

    // Supervisors can only remind their own supervised students (never all active students)
    if (actor.role === 'pembimbing') {
      targetStudents = targetStudents.filter((s) => s.pembimbingId === actor.id);
    }

    if (targetStudents.length === 0) {
      return { count: 0, recipients: [] };
    }

    const newNotifications: Array<typeof notifications.$inferInsert> = targetStudents.map((s) => {
      const title =
        type === 'check_out' ? 'Pengingat Presensi Pulang' : 'Pengingat Presensi Masuk';
      const defaultMessage =
        type === 'check_out'
          ? `Halo ${s.name}, waktu PKL hari ini telah selesai. Jangan lupa melakukan scan barcode di unit kerja untuk presensi pulang.`
          : `Halo ${s.name}, Anda belum tercatat presensi masuk hari ini. Silakan scan barcode di unit kerja penempatan sebelum batas toleransi (08:15 WIB).`;

      return {
        id: `notif-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`,
        userId: s.id,
        title,
        message: options.customMessage?.trim() || defaultMessage,
        category: 'absensi',
        createdAt: `${wib.dateIso} ${wib.hmFormatted}`,
        read: false,
      };
    });

    await db.insert(notifications).values(newNotifications);

    const recipientNames = targetStudents.map((s) => s.name);
    await insertAuditLog(
      actor,
      'Kirim Pengingat Presensi',
      `${targetStudents.length} Siswa`,
      `${actor.name} (${actor.role}) mengirim pengingat presensi ${
        type === 'check_out' ? 'pulang' : 'masuk'
      } kepada: ${recipientNames.slice(0, 3).join(', ')}${
        recipientNames.length > 3 ? ` dan ${recipientNames.length - 3} lainnya` : ''
      }.`
    );

    return { count: targetStudents.length, recipients: recipientNames };
  } catch (error) {
    throw wrapDbError('sendAttendanceReminders', error);
  }
}

function buildAuditLogEntry(
  actor: Pick<User, 'name' | 'role'>,
  action: string,
  target: string,
  detail: string
): AuditLogEntry {
  const wib = getWibTimeParts();
  return {
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    actorName: actor.name,
    actorRole: actor.role,
    action,
    target,
    detail,
    timestamp: `${wib.dateIso} ${wib.hmFormatted}`,
  };
}

export async function insertAuditLog(
  actor: Pick<User, 'name' | 'role'>,
  action: string,
  target: string,
  detail: string
): Promise<AuditLogEntry> {
  try {
    const entry = buildAuditLogEntry(actor, action, target, detail);
    await db.insert(auditLogs).values(entry);
    return entry;
  } catch (error) {
    throw wrapDbError('insertAuditLog', error);
  }
}

export async function adminSaveUser(
  actor: User,
  input: SanitizedAdminUserInput | (Omit<User, "id" | "avatarInitials"> & { id?: string | null; password?: string | null })
): Promise<User> {
  try {
    await ensureRolesSeeded();
    const actorPerms = await assertActorPermission(actor, 'action.manage_users');
    const userId = input.id && input.id.trim().length > 0 ? input.id.trim() : null;
    if (input.password && input.password.trim().length > 0 && input.password.trim().length < 8) {
      throw new RepositoryError(400, 'Kata sandi minimal 8 karakter.');
    }
    let existingTarget: typeof users.$inferSelect | undefined;
    if (userId) {
      const targetRows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      existingTarget = targetRows[0];
      if (!existingTarget) {
        throw new RepositoryError(404, 'Data pengguna tidak ditemukan.');
      }
    }
    const normalizedEmail = input.email.trim().toLowerCase();
    // The primary admin can only be changed by adm-1 themself — credentials,
    // role, status, and profile fields alike. A no-op save (values unchanged)
    // by another manager stays allowed so harmless form round-trips pass.
    if (userId === 'adm-1' && actor.id !== 'adm-1' && existingTarget) {
      const profileValue = (v: string | null | undefined) => (v ?? '').trim();
      const profileChange =
        profileValue(input.name) !== profileValue(existingTarget.name) ||
        profileValue(input.phone) !== profileValue(existingTarget.phone) ||
        profileValue(input.jabatan) !== profileValue(existingTarget.jabatan) ||
        profileValue(input.fakultas) !== profileValue(existingTarget.fakultas) ||
        profileValue(input.programStudi) !== profileValue(existingTarget.programStudi) ||
        profileValue(input.jurusan) !== profileValue(existingTarget.jurusan);
      const sensitiveChange =
        profileChange ||
        normalizedEmail !== existingTarget.email.toLowerCase() ||
        Boolean(input.password && input.password.trim().length > 0) ||
        input.role !== 'admin' ||
        input.active === false ||
        (input.customRoleId?.trim() || existingTarget.customRoleId || 'role-admin') !==
          (existingTarget.customRoleId ?? 'role-admin');
      if (sensitiveChange) {
        throw new RepositoryError(
          403,
          'Profil, email, kata sandi, peran, dan status administrator utama hanya dapat diubah oleh administrator utama sendiri.'
        );
      }
    }
    const initials = makeInitials(input.name);

    const existingEmailRows = await db
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.email}) = ${normalizedEmail}`)
      .limit(1);
    if (existingEmailRows[0] && existingEmailRows[0].id !== userId) {
      throw new RepositoryError(409, "Email sudah terdaftar pada pengguna lain.");
    }

    const candidateRoleId = input.customRoleId?.trim() || getDefaultRoleIdForBase(input.role);
    const roleRows = await db
      .select()
      .from(roles)
      .where(eq(roles.id, candidateRoleId))
      .limit(1);
    const resolvedRole = roleRows[0];
    if (userId === 'adm-1' && resolvedRole && resolvedRole.baseRole !== 'admin') {
      throw new RepositoryError(
        403,
        'Administrator utama sistem tidak dapat diturunkan dari peran dasar Admin.'
      );
    }
    const resolvedCustomRoleId = resolvedRole ? candidateRoleId : getDefaultRoleIdForBase(input.role);

    // Anti-escalation: creating a user or changing their role may only
    // grant permissions the actor personally holds (creating an admin
    // therefore requires holding the full catalog).
    const roleChanged =
      !existingTarget ||
      existingTarget.role !== input.role ||
      (existingTarget.customRoleId ?? getDefaultRoleIdForBase(existingTarget.role as UserRole)) !==
        resolvedCustomRoleId;
    if (roleChanged) {
      const grantedPerms =
        resolvedCustomRoleId === 'role-admin'
          ? [...ALL_PERMISSION_KEYS]
          : resolvedRole
          ? sanitizePermissionKeys(resolvedRole.permissions)
          : [...DEFAULT_ROLE_PERMISSIONS[input.role]];
      const overrideGrant =
        'permissionOverrides' in input
          ? sanitizePermissionKeys(input.permissionOverrides?.grant ?? [])
          : [];
      assertPermissionsSubset(actorPerms, [...grantedPerms, ...overrideGrant]);
    }
    // Changing another user's email/password is account takeover unless the
    // target's effective permissions are within the actor's own.
    if (
      existingTarget &&
      actor.id !== userId &&
      (Boolean(input.password && input.password.trim().length > 0) ||
        normalizedEmail !== existingTarget.email.toLowerCase())
    ) {
      assertPermissionsSubset(
        actorPerms,
        await effectivePermissionsOfUserRow(existingTarget),
        'Anda tidak dapat mengubah email/kata sandi pengguna dengan hak akses melebihi Anda.'
      );
    }

    const isSiswa = input.role === "siswa";
    const cohortId = isSiswa && input.cohortId?.trim() ? input.cohortId.trim() : null;
    const pembimbingId = isSiswa && input.pembimbingId?.trim() ? input.pembimbingId.trim() : null;
    const locationId = isSiswa && input.locationId?.trim() ? input.locationId.trim() : null;

    if (userId) {
      const updateSet: Partial<typeof users.$inferInsert> = {
        name: input.name.trim(),
        email: normalizedEmail,
        role: input.role,
        customRoleId: resolvedCustomRoleId,
        nis: isSiswa ? (input.nis?.trim() || null) : null,
        kelas: isSiswa ? (input.kelas?.trim() || null) : null,
        jurusan: input.jurusan?.trim() || null,
        fakultas: input.fakultas?.trim() || null,
        jabatan: input.jabatan?.trim() || null,
        programStudi: input.programStudi?.trim() || null,
        schoolOrigin: isSiswa ? (input.schoolOrigin?.trim() || null) : null,
        studentInfo: isSiswa ? (input.studentInfo?.trim() || null) : null,
        phone: input.phone?.trim() || "-",
        active: input.active,
        cohortId,
        pembimbingId,
        locationId,
        avatarInitials: initials,
      };
      if (input.password && input.password.trim().length > 0) {
        updateSet.passwordHash = hashPassword(input.password.trim());
      }
      const shouldBumpTokenVersion =
        (input.password && input.password.trim().length > 0) || input.active === false;
      const updated = await db
        .update(users)
        .set({
          ...updateSet,
          ...(shouldBumpTokenVersion
            ? { tokenVersion: sql`${users.tokenVersion} + 1` }
            : {}),
        })
        .where(eq(users.id, userId))
        .returning();
      if (!updated[0]) {
        throw new RepositoryError(404, "Data pengguna tidak ditemukan.");
      }
      await insertAuditLog(actor, "Perbarui Pengguna", input.name, `Peran: ${input.role}`);
      return toPublicUser(updated[0]);
    }

    const newPassword = input.password?.trim();
    if (!newPassword) {
      throw new RepositoryError(400, 'Kata sandi wajib diisi untuk pengguna baru.');
    }

    const newId = `usr-${Date.now()}`;
    const inserted = await db
      .insert(users)
      .values({
        id: newId,
        name: input.name.trim(),
        email: normalizedEmail,
        passwordHash: hashPassword(newPassword),
        role: input.role,
        customRoleId: resolvedCustomRoleId,
        permissionOverrides: "permissionOverrides" in input ? (input.permissionOverrides ?? null) : null,
        nis: isSiswa ? (input.nis?.trim() || null) : null,
        kelas: isSiswa ? (input.kelas?.trim() || null) : null,
        jurusan: input.jurusan?.trim() || null,
        fakultas: input.fakultas?.trim() || null,
        jabatan: input.jabatan?.trim() || null,
        programStudi: input.programStudi?.trim() || null,
        schoolOrigin: isSiswa ? (input.schoolOrigin?.trim() || null) : null,
        studentInfo: isSiswa ? (input.studentInfo?.trim() || null) : null,
        phone: input.phone?.trim() || "-",
        active: input.active,
        cohortId,
        pembimbingId,
        locationId,
        avatarInitials: initials,
      })
      .returning();
    await insertAuditLog(actor, "Tambah Pengguna", input.name, `Email: ${normalizedEmail}`);
    return toPublicUser(inserted[0]);
  } catch (error) {
    throw wrapDbError("adminSaveUser", error);
  }
}


export async function adminImportUsersBatch(
  actor: User,
  rows: Array<{
    name: string;
    email: string;
    role: UserRole;
    nis?: string;
    kelas?: string;
    phone: string;
    schoolOrigin?: string;
    studentInfo?: string;
  }>
): Promise<User[]> {
  try {
    if (!Array.isArray(rows) || rows.length === 0) {
      throw new RepositoryError(400, 'Tidak ada baris pengguna yang dikirim.');
    }
    if (rows.length > 500) {
      throw new RepositoryError(400, 'Maksimal 500 baris pengguna dalam satu kali impor.');
    }
    const actorPerms = await assertActorPermission(actor, 'action.manage_users');
    // Import may only create roles whose default permissions the actor
    // personally holds; importing an admin requires the full catalog.
    for (const row of rows) {
      if (row.role === 'siswa' || row.role === 'pembimbing' || row.role === 'admin') {
        assertPermissionsSubset(
          actorPerms,
          DEFAULT_ROLE_PERMISSIONS[row.role],
          `Anda tidak berwenang mengimpor pengguna berperan ${row.role} karena izinnya melebihi izin Anda.`
        );
      }
    }

    const seenEmails = new Set<string>();
    const seenNis = new Set<string>();
    const normalizedRows = rows.map((row, index) => {
      const rowNumber = index + 1;
      const raw = (row && typeof row === 'object' ? row : {}) as Record<string, unknown>;
      const name = typeof raw.name === 'string' ? raw.name.trim() : '';
      if (name.length < 3) {
        throw new RepositoryError(400, `Baris ${rowNumber}: nama minimal 3 karakter.`);
      }
      const email = typeof raw.email === 'string' ? raw.email.trim().toLowerCase() : '';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new RepositoryError(400, `Baris ${rowNumber}: format email tidak valid.`);
      }
      if (seenEmails.has(email)) {
        throw new RepositoryError(400, `Baris ${rowNumber}: email ganda di dalam batch impor.`);
      }
      seenEmails.add(email);

      const rawRole = raw.role;
      if (rawRole !== 'siswa' && rawRole !== 'pembimbing' && rawRole !== 'admin') {
        throw new RepositoryError(
          400,
          `Baris ${rowNumber}: peran harus siswa, pembimbing, atau admin.`
        );
      }
      const role = rawRole as UserRole;

      let nis: string | null = null;
      if (role === 'siswa') {
        const rawNis = typeof raw.nis === 'string' ? raw.nis.trim() : '';
        if (!/^\d{6,12}$/.test(rawNis)) {
          throw new RepositoryError(
            400,
            `Baris ${rowNumber}: NIS siswa wajib 6-12 digit angka.`
          );
        }
        if (seenNis.has(rawNis)) {
          throw new RepositoryError(400, `Baris ${rowNumber}: NIS ganda di dalam batch impor.`);
        }
        seenNis.add(rawNis);
        nis = rawNis;
      }

      const phoneRaw = typeof raw.phone === 'string' ? raw.phone.trim() : '';
      if (phoneRaw.length > 30) {
        throw new RepositoryError(400, `Baris ${rowNumber}: nomor telepon terlalu panjang.`);
      }
      const kelasRaw = typeof raw.kelas === 'string' ? raw.kelas.trim() : '';
      const schoolOriginRaw = typeof raw.schoolOrigin === 'string' ? raw.schoolOrigin.trim() : '';
      const studentInfoRaw = typeof raw.studentInfo === 'string' ? raw.studentInfo.trim() : '';

      return {
        name,
        email,
        role,
        nis,
        kelas: role === 'siswa' ? kelasRaw || null : null,
        schoolOrigin: role === 'siswa' ? schoolOriginRaw || null : null,
        studentInfo: role === 'siswa' ? studentInfoRaw || null : null,
        phone: phoneRaw,
      };
    });

    const existingEmailRows = await db
      .select({ email: users.email })
      .from(users)
      .where(inArray(users.email, Array.from(seenEmails)))
      .limit(1);
    if (existingEmailRows[0]) {
      throw new RepositoryError(
        409,
        `Email sudah terdaftar: ${existingEmailRows[0].email}`
      );
    }
    if (seenNis.size > 0) {
      const existingNisRows = await db
        .select({ nis: users.nis })
        .from(users)
        .where(inArray(users.nis, Array.from(seenNis)))
        .limit(1);
      if (existingNisRows[0]) {
        throw new RepositoryError(409, `NIS sudah terdaftar: ${existingNisRows[0].nis}`);
      }
    }

    const activeCohortRows = await db
      .select({ id: cohorts.id })
      .from(cohorts)
      .where(eq(cohorts.status, 'aktif'))
      .limit(1);
    const fallbackCohortRows = activeCohortRows[0]
      ? []
      : await db.select({ id: cohorts.id }).from(cohorts).limit(1);
    const defaultCohortId = (activeCohortRows[0] ?? fallbackCohortRows[0])?.id ?? null;

    const pembimbingRows = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.role, 'pembimbing'), eq(users.active, true)))
      .limit(1);
    const defaultPembimbingId = pembimbingRows[0]?.id ?? null;

    const unitRows = await db
      .select({ id: workUnits.id })
      .from(workUnits)
      .where(eq(workUnits.active, true))
      .limit(1);
    const defaultLocationId = unitRows[0]?.id ?? null;

    const baseStamp = Date.now();
    const values = normalizedRows.map((r, i) => ({
      id: `usr-imp-${baseStamp}-${i}`,
      name: r.name,
      email: r.email,
      passwordHash: hashPassword(crypto.randomBytes(32).toString('base64url')),
      role: r.role,
      nis: r.nis,
      kelas: r.kelas,
      jurusan: null,
      schoolOrigin: r.schoolOrigin,
      studentInfo: r.studentInfo,
      phone: r.phone,
      active: true,
      cohortId: r.role === 'siswa' ? defaultCohortId : null,
      pembimbingId: r.role === 'siswa' ? defaultPembimbingId : null,
      locationId: r.role === 'siswa' ? defaultLocationId : null,
      avatarInitials: makeInitials(r.name),
    }));

    let insertedRows: Array<typeof users.$inferSelect> = [];
    await db.transaction(async (tx) => {
      insertedRows = await tx.insert(users).values(values).returning();
      await tx.insert(auditLogs).values(
        buildAuditLogEntry(
          actor,
          'Impor CSV Pengguna',
          `${insertedRows.length} pengguna`,
          'Impor massal valid'
        )
      );
    });
    return insertedRows.map(toPublicUser);
  } catch (error) {
    throw wrapDbError('adminImportUsersBatch', error);
  }
}

export async function adminToggleUserActive(actor: User, userId: string): Promise<User | null> {
  try {
    const actorPerms = await assertActorPermission(actor, 'action.manage_users');
    const rows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    const target = rows[0];
    if (!target) return null;
    if (target.id === 'adm-1') {
      throw new RepositoryError(
        403,
        'Status administrator utama sistem tidak dapat diubah lewat menu pengguna.'
      );
    }
    if (actor.id !== userId) {
      assertPermissionsSubset(actorPerms, await effectivePermissionsOfUserRow(target));
    }
    const updated = target.active
      ? await db
          .update(users)
          .set({ active: false, tokenVersion: sql`${users.tokenVersion} + 1` })
          .where(eq(users.id, userId))
          .returning()
      : await db
          .update(users)
          .set({ active: true })
          .where(eq(users.id, userId))
          .returning();
    await insertAuditLog(
      actor,
      target.active ? 'Nonaktifkan Pengguna' : 'Aktifkan Pengguna',
      target.name,
      `Status diubah menjadi ${target.active ? 'Nonaktif' : 'Aktif'}`
    );
    return updated[0] ? toPublicUser(updated[0]) : null;
  } catch (error) {
    throw wrapDbError('adminToggleUserActive', error);
  }
}

export async function adminDeleteUser(actor: User, userId: string): Promise<string | null> {
  try {
    const actorPerms = await assertActorPermission(actor, 'action.manage_users');
    const rows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    const target = rows[0];
    if (!target) return null;
    if (target.id === 'adm-1') {
      throw new RepositoryError(403, 'Administrator utama sistem tidak dapat dihapus.');
    }
    if (actor.id !== userId) {
      assertPermissionsSubset(actorPerms, await effectivePermissionsOfUserRow(target));
    }

    await db.transaction(async (tx) => {
      await tx.update(users).set({ pembimbingId: null }).where(eq(users.pembimbingId, userId));
      await tx
        .delete(placements)
        .where(or(eq(placements.studentId, userId), eq(placements.pembimbingId, userId)));
      await tx.delete(attendanceRecords).where(eq(attendanceRecords.studentId, userId));
      await tx
        .delete(journals)
        .where(or(eq(journals.studentId, userId), eq(journals.pembimbingId, userId)));
      await tx
        .delete(leaveRequests)
        .where(or(eq(leaveRequests.studentId, userId), eq(leaveRequests.pembimbingId, userId)));
      await tx.delete(notifications).where(eq(notifications.userId, userId));
      await tx
        .delete(pklEvaluations)
        .where(
          or(eq(pklEvaluations.studentId, userId), eq(pklEvaluations.pembimbingId, userId))
        );
      await tx.delete(fileAttachments).where(eq(fileAttachments.ownerUserId, userId));
      await tx.delete(passwordResetRequests).where(eq(passwordResetRequests.userId, userId));
      await tx
        .update(passwordResetRequests)
        .set({ resolvedBy: null })
        .where(eq(passwordResetRequests.resolvedBy, userId));
      await tx.delete(unitQrTokens).where(eq(unitQrTokens.createdById, userId));
      await tx.delete(users).where(eq(users.id, userId));
      await tx
        .insert(auditLogs)
        .values(buildAuditLogEntry(actor, 'Hapus Pengguna', target.name, `Email: ${target.email}`));
    });
    return target.id;
  } catch (error) {
    throw wrapDbError('adminDeleteUser', error);
  }
}

export async function adminSaveLocation(
  actor: User,
  input: Omit<PklLocation, 'id'> & { id?: string }
): Promise<PklLocation> {
  try {
    await assertActorPermission(actor, 'action.manage_master_data');
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (name.length < 3) {
      throw new RepositoryError(400, 'Nama unit kerja minimal 3 karakter.');
    }
    const address = typeof input.address === 'string' ? input.address.trim() : '';
    if (address.length < 6) {
      throw new RepositoryError(400, 'Keterangan gedung/ruangan minimal 6 karakter.');
    }
    const barcodeCode = typeof input.barcodeCode === 'string' ? input.barcodeCode.trim().toUpperCase() : '';
    if (barcodeCode.length < 5) {
      throw new RepositoryError(400, 'Kode barcode minimal 5 karakter.');
    }
    const lat = requireNumberInRange(input.lat, 'Latitude unit kerja', -90, 90);
    const lng = requireNumberInRange(input.lng, 'Longitude unit kerja', -180, 180);
    const radiusMeters = requireNumberInRange(
      input.radiusMeters,
      'Radius geofence (meter)',
      GEOFENCE_RADIUS_MIN_METERS,
      GEOFENCE_RADIUS_MAX_METERS,
      { integer: true }
    );
    const workStart = requireClock(input.workStart, 'jam mulai kerja');
    const workEnd = requireClock(input.workEnd, 'jam selesai kerja');
    if (workEnd <= workStart) {
      throw new RepositoryError(400, 'Jam selesai kerja harus setelah jam mulai kerja.');
    }
    const toleranceMinutes = requireNumberInRange(
      input.toleranceMinutes,
      'Toleransi keterlambatan (menit)',
      0,
      240,
      { integer: true }
    );
    const payload = {
      name,
      address,
      barcodeCode,
      lat,
      lng,
      radiusMeters,
      workStart,
      workEnd,
      toleranceMinutes,
      active: input.active !== false,
    };

    if (input.id) {
      const updated = await db
        .update(workUnits)
        .set(payload)
        .where(eq(workUnits.id, input.id))
        .returning();
      if (!updated[0]) {
        throw new RepositoryError(404, 'Unit kerja tidak ditemukan.');
      }
      await insertAuditLog(
        actor,
        'Perbarui Unit Kerja',
        name,
        `Barcode ${barcodeCode} · Radius ${radiusMeters} m`
      );
      invalidateAttendanceConfigCache();
      return updated[0] as PklLocation;
    }
    const newLoc = { id: `unit-${Date.now()}`, ...payload };
    const inserted = await db.insert(workUnits).values(newLoc).returning();
    await insertAuditLog(
      actor,
      'Tambah Unit Kerja',
      newLoc.name,
      `Barcode ${newLoc.barcodeCode} · Radius ${newLoc.radiusMeters} m`
    );
    invalidateAttendanceConfigCache();
    return inserted[0] as PklLocation;
  } catch (error) {
    throw wrapDbError('adminSaveLocation', error);
  }
}

export async function adminToggleLocationActive(actor: User, locId: string): Promise<PklLocation | null> {
  try {
    await assertActorPermission(actor, 'action.manage_master_data');
    const rows = await db.select().from(workUnits).where(eq(workUnits.id, locId)).limit(1);
    const target = rows[0];
    if (!target) return null;
    const updated = await db
      .update(workUnits)
      .set({ active: !target.active })
      .where(eq(workUnits.id, locId))
      .returning();
    await insertAuditLog(
      actor,
      target.active ? 'Nonaktifkan Unit Kerja' : 'Aktifkan Unit Kerja',
      target.name,
      `Status operasional diubah menjadi ${target.active ? 'Nonaktif' : 'Aktif'}`
    );
    invalidateAttendanceConfigCache();
    return (updated[0] as PklLocation | undefined) ?? null;
  } catch (error) {
    throw wrapDbError('adminToggleLocationActive', error);
  }
}

export async function adminDeleteLocation(actor: User, locId: string): Promise<string | null> {
  try {
    await assertActorPermission(actor, 'action.manage_master_data');
    const rows = await db.select().from(workUnits).where(eq(workUnits.id, locId)).limit(1);
    const target = rows[0];
    if (!target) return null;
    await db.delete(workUnits).where(eq(workUnits.id, locId));
    invalidateAttendanceConfigCache();
    await insertAuditLog(actor, 'Hapus Unit Kerja', target.name, target.address);
    return target.id;
  } catch (error) {
    throw wrapDbError('adminDeleteLocation', error);
  }
}

export async function adminSavePlacement(
  actor: User,
  input: Omit<Placement, 'id'> & { id?: string }
): Promise<Placement> {
  try {
    await assertActorPermission(actor, 'action.manage_master_data');
    const studentId = typeof input.studentId === 'string' ? input.studentId.trim() : '';
    const locationId = typeof input.locationId === 'string' ? input.locationId.trim() : '';
    const pembimbingId = typeof input.pembimbingId === 'string' ? input.pembimbingId.trim() : '';
    const cohortId = typeof input.cohortId === 'string' ? input.cohortId.trim() : '';
    if (!studentId || !locationId || !pembimbingId || !cohortId) {
      throw new RepositoryError(
        400,
        'Siswa, unit kerja, pembimbing, dan angkatan penempatan wajib dipilih.'
      );
    }
    const startDate = sanitizeIsoDate(input.startDate, 'tanggal mulai penempatan');
    const endDate = sanitizeIsoDate(input.endDate, 'tanggal selesai penempatan');
    if (endDate < startDate) {
      throw new RepositoryError(
        400,
        'Tanggal selesai penempatan tidak boleh sebelum tanggal mulai.'
      );
    }
    const active = input.active !== false;

    const studentRows = await db
      .select({ id: users.id, name: users.name, role: users.role, active: users.active })
      .from(users)
      .where(eq(users.id, studentId))
      .limit(1);
    const student = studentRows[0];
    if (!student || student.role !== 'siswa') {
      throw new RepositoryError(400, 'Siswa yang dipilih tidak ditemukan.');
    }

    const locationRows = await db
      .select({ id: workUnits.id, name: workUnits.name, active: workUnits.active })
      .from(workUnits)
      .where(eq(workUnits.id, locationId))
      .limit(1);
    const location = locationRows[0];
    if (!location) {
      throw new RepositoryError(400, 'Unit kerja yang dipilih tidak ditemukan.');
    }

    const pembimbingRows = await db
      .select({ id: users.id, name: users.name, role: users.role, active: users.active })
      .from(users)
      .where(eq(users.id, pembimbingId))
      .limit(1);
    const pembimbing = pembimbingRows[0];
    if (!pembimbing || pembimbing.role !== 'pembimbing') {
      throw new RepositoryError(400, 'Pembimbing yang dipilih tidak ditemukan.');
    }

    const cohortRows = await db
      .select({ id: cohorts.id, name: cohorts.name, status: cohorts.status })
      .from(cohorts)
      .where(eq(cohorts.id, cohortId))
      .limit(1);
    const cohort = cohortRows[0];
    if (!cohort) {
      throw new RepositoryError(400, 'Angkatan yang dipilih tidak ditemukan.');
    }

    if (active) {
      if (!student.active) {
        throw new RepositoryError(400, 'Siswa yang dipilih berstatus nonaktif.');
      }
      if (!location.active) {
        throw new RepositoryError(400, 'Unit kerja yang dipilih berstatus nonaktif.');
      }
      if (!pembimbing.active) {
        throw new RepositoryError(400, 'Pembimbing yang dipilih berstatus nonaktif.');
      }
      if (cohort.status !== 'aktif') {
        throw new RepositoryError(400, 'Angkatan yang dipilih tidak berstatus aktif.');
      }
    }

    const payload = {
      studentId,
      locationId,
      pembimbingId,
      cohortId,
      startDate,
      endDate,
      active,
    };
    let saved = {} as Placement;
    await db.transaction(async (tx) => {
      if (input.id) {
        const updated = await tx
          .update(placements)
          .set(payload)
          .where(eq(placements.id, input.id))
          .returning();
        if (!updated[0]) {
          throw new RepositoryError(404, 'Data penempatan tidak ditemukan.');
        }
        saved = updated[0] as Placement;
      } else {
        const inserted = await tx
          .insert(placements)
          .values({ ...payload, id: `plc-${Date.now()}` })
          .returning();
        saved = inserted[0] as Placement;
      }

      await tx
        .update(users)
        .set({
          locationId,
          pembimbingId,
          cohortId,
        })
        .where(eq(users.id, studentId));

      await tx.insert(auditLogs).values(
        buildAuditLogEntry(
          actor,
          input.id ? 'Perbarui Penempatan' : 'Tambah Penempatan',
          student.name,
          `${location.name} · Pembimbing ${pembimbing.name} · Angkatan ${cohort.name}`
        )
      );
    });
    return saved;
  } catch (error) {
    throw wrapDbError('adminSavePlacement', error);
  }
}

export async function adminTogglePlacementActive(
  actor: User,
  plcId: string
): Promise<Placement | null> {
  try {
    await assertActorPermission(actor, 'action.manage_master_data');
    const rows = await db.select().from(placements).where(eq(placements.id, plcId)).limit(1);
    if (!rows[0]) return null;
    const updated = await db
      .update(placements)
      .set({ active: !rows[0].active })
      .where(eq(placements.id, plcId))
      .returning();
    const row = updated[0];
    if (!row) return null;
    return {
      id: row.id,
      studentId: row.studentId,
      locationId: row.locationId,
      pembimbingId: row.pembimbingId,
      cohortId: row.cohortId,
      startDate: row.startDate,
      endDate: row.endDate,
      active: row.active,
    };
  } catch (error) {
    throw wrapDbError('adminTogglePlacementActive', error);
  }
}

export async function adminDeletePlacement(actor: User, plcId: string): Promise<string | null> {
  try {
    await assertActorPermission(actor, 'action.manage_master_data');
    const rows = await db
      .select({ id: placements.id })
      .from(placements)
      .where(eq(placements.id, plcId))
      .limit(1);
    if (!rows[0]) return null;
    await db.delete(placements).where(eq(placements.id, plcId));
    await insertAuditLog(actor, 'Hapus Penempatan', plcId, 'Penempatan unit kerja dihapus');
    return rows[0].id;
  } catch (error) {
    throw wrapDbError('adminDeletePlacement', error);
  }
}

export async function adminSaveCohort(
  actor: User,
  input: Omit<Cohort, 'id'> & { id?: string }
): Promise<Cohort> {
  try {
    await assertActorPermission(actor, 'action.manage_master_data');
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (name.length < 4) {
      throw new RepositoryError(400, 'Nama angkatan minimal 4 karakter.');
    }
    const academicYear = typeof input.academicYear === 'string' ? input.academicYear.trim() : '';
    if (!academicYear) {
      throw new RepositoryError(400, 'Tahun ajaran wajib diisi.');
    }
    const startDate = sanitizeIsoDate(input.startDate, 'tanggal mulai angkatan');
    const endDate = sanitizeIsoDate(input.endDate, 'tanggal selesai angkatan');
    if (endDate < startDate) {
      throw new RepositoryError(400, 'Tanggal selesai angkatan tidak boleh sebelum tanggal mulai.');
    }
    if (input.status !== undefined && input.status !== 'aktif' && input.status !== 'arsip') {
      throw new RepositoryError(400, 'Status angkatan harus aktif atau arsip.');
    }
    const status = input.status === 'arsip' ? 'arsip' : 'aktif';
    const payload = { name, academicYear, startDate, endDate, status };

    if (input.id) {
      const updated = await db
        .update(cohorts)
        .set(payload)
        .where(eq(cohorts.id, input.id))
        .returning();
      if (!updated[0]) {
        throw new RepositoryError(404, 'Data angkatan tidak ditemukan.');
      }
      await insertAuditLog(
        actor,
        'Perbarui Angkatan',
        name,
        `${academicYear} · ${startDate} s.d. ${endDate}`
      );
      return updated[0] as Cohort;
    }
    const inserted = await db
      .insert(cohorts)
      .values({ ...payload, id: `coh-${Date.now()}` })
      .returning();
    await insertAuditLog(
      actor,
      'Tambah Angkatan',
      name,
      `${academicYear} · ${startDate} s.d. ${endDate}`
    );
    return inserted[0] as Cohort;
  } catch (error) {
    throw wrapDbError('adminSaveCohort', error);
  }
}

export async function adminToggleCohortStatus(actor: User, cohId: string): Promise<Cohort | null> {
  try {
    await assertActorPermission(actor, 'action.manage_master_data');
    const rows = await db.select().from(cohorts).where(eq(cohorts.id, cohId)).limit(1);
    const target = rows[0];
    if (!target) return null;
    const nextStatus = target.status === 'aktif' ? 'arsip' : 'aktif';
    const updated = await db
      .update(cohorts)
      .set({ status: nextStatus })
      .where(eq(cohorts.id, cohId))
      .returning();
    await insertAuditLog(
      actor,
      'Ubah Status Angkatan',
      target.name,
      `Menjadi ${nextStatus === 'aktif' ? 'Aktif' : 'Arsip'}`
    );
    return (updated[0] as Cohort | undefined) ?? null;
  } catch (error) {
    throw wrapDbError('adminToggleCohortStatus', error);
  }
}

export async function adminDeleteCohort(actor: User, cohId: string): Promise<string | null> {
  try {
    await assertActorPermission(actor, 'action.manage_master_data');
    const rows = await db.select().from(cohorts).where(eq(cohorts.id, cohId)).limit(1);
    const target = rows[0];
    if (!target) return null;
    await db.delete(cohorts).where(eq(cohorts.id, cohId));
    await insertAuditLog(actor, 'Hapus Angkatan', target.name, target.academicYear);
    return target.id;
  } catch (error) {
    throw wrapDbError('adminDeleteCohort', error);
  }
}

export async function adminSaveHoliday(
  actor: User,
  input: Omit<Holiday, 'id'> & { id?: string }
): Promise<Holiday> {
  try {
    await assertActorPermission(actor, 'action.manage_master_data');
    const date = sanitizeIsoDate(input.date, 'tanggal hari libur');
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (name.length < 3) {
      throw new RepositoryError(400, 'Nama hari libur minimal 3 karakter.');
    }
    if (input.type !== 'nasional' && input.type !== 'kampus' && input.type !== 'unit') {
      throw new RepositoryError(400, 'Jenis hari libur tidak valid.');
    }
    const type = input.type;
    const payload = { date, name, type };

    if (input.id) {
      const updated = await db
        .update(holidays)
        .set(payload)
        .where(eq(holidays.id, input.id))
        .returning();
      if (!updated[0]) {
        throw new RepositoryError(404, 'Data hari libur tidak ditemukan.');
      }
      invalidateAttendanceConfigCache();
      await insertAuditLog(actor, 'Perbarui Hari Libur', name, `${date} · ${type}`);
      return updated[0] as Holiday;
    }
    // One row per date: re-saving an existing date updates it in place
    // instead of inserting a duplicate.
    const existingByDate = await db
      .select()
      .from(holidays)
      .where(eq(holidays.date, date))
      .limit(1);
    if (existingByDate[0]) {
      const [row] = await db
        .update(holidays)
        .set({ name, type })
        .where(eq(holidays.id, existingByDate[0].id))
        .returning();
      invalidateAttendanceConfigCache();
      await insertAuditLog(actor, 'Perbarui Hari Libur', name, `${date} · ${type}`);
      return row as Holiday;
    }
    const inserted = await db
      .insert(holidays)
      .values({ ...payload, id: `hol-${Date.now()}` })
      .returning();
    invalidateAttendanceConfigCache();
    await insertAuditLog(actor, 'Tambah Hari Libur', name, `${date} · ${type}`);
    return inserted[0] as Holiday;
  } catch (error) {
    throw wrapDbError('adminSaveHoliday', error);
  }
}

export interface AdminSaveHolidayRangeResult {
  holidays: Holiday[];
  added: number;
  updated: number;
}

/**
 * Bulk-saves a date range as one row per date (the existing schema), so
 * alpa/heatmap/export logic that reads `holidays.date` sees every day.
 * Dates that already have a holiday row are updated in place, never duplicated.
 */
export async function adminSaveHolidayRange(
  actor: User,
  input: { startDate: string; endDate: string; name: string; type: Holiday['type'] }
): Promise<AdminSaveHolidayRangeResult> {
  try {
    await assertActorPermission(actor, 'action.manage_master_data');
    const startDate = sanitizeIsoDate(input.startDate, 'tanggal mulai hari libur');
    const endDate = sanitizeIsoDate(input.endDate, 'tanggal selesai hari libur');
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (name.length < 3) {
      throw new RepositoryError(400, 'Nama hari libur minimal 3 karakter.');
    }
    if (input.type !== 'nasional' && input.type !== 'kampus' && input.type !== 'unit') {
      throw new RepositoryError(400, 'Jenis hari libur tidak valid.');
    }
    if (endDate < startDate) {
      throw new RepositoryError(400, 'Tanggal Selesai harus setelah atau sama dengan Tanggal Mulai.');
    }
    const dates: string[] = [];
    for (
      let ms = Date.parse(`${startDate}T00:00:00Z`);
      ms <= Date.parse(`${endDate}T00:00:00Z`);
      ms += 86_400_000
    ) {
      dates.push(new Date(ms).toISOString().slice(0, 10));
      if (dates.length > 366) {
        throw new RepositoryError(400, 'Rentang hari libur maksimal 366 hari.');
      }
    }
    const type = input.type;
    const result = await db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(holidays)
        .where(inArray(holidays.date, dates));
      const existingByDate = new Map<string, (typeof existingRows)[number]>();
      for (const r of existingRows) {
        // Legacy duplicate rows for one date: keep the first, delete extras.
        if (existingByDate.has(r.date)) {
          await tx.delete(holidays).where(eq(holidays.id, r.id));
        } else {
          existingByDate.set(r.date, r);
        }
      }
      const saved: Holiday[] = [];
      let added = 0;
      let updated = 0;
      for (const [index, date] of dates.entries()) {
        const existing = existingByDate.get(date);
        if (existing) {
          const [row] = await tx
            .update(holidays)
            .set({ name, type })
            .where(eq(holidays.id, existing.id))
            .returning();
          saved.push(row as Holiday);
          updated += 1;
        } else {
          const [row] = await tx
            .insert(holidays)
            .values({ id: `hol-${Date.now()}-${index}`, date, name, type })
            .returning();
          saved.push(row as Holiday);
          added += 1;
        }
      }
      return { holidays: saved, added, updated };
    });
    invalidateAttendanceConfigCache();
    await insertAuditLog(
      actor,
      'Tambah Hari Libur (Rentang)',
      name,
      `${startDate} – ${endDate} · ${type} · ${result.added} baru, ${result.updated} diperbarui`
    );
    return result;
  } catch (error) {
    throw wrapDbError('adminSaveHolidayRange', error);
  }
}

export async function adminDeleteHolidays(actor: User, holIds: string[]): Promise<string[]> {
  try {
    await assertActorPermission(actor, 'action.manage_master_data');
    const ids = [...new Set(holIds.filter((id) => typeof id === 'string' && id.trim()))];
    if (ids.length === 0) return [];
    const rows = (
      await db.select().from(holidays).where(inArray(holidays.id, ids))
    ).sort((a, b) => a.date.localeCompare(b.date));
    if (rows.length === 0) return [];
    await db.delete(holidays).where(inArray(holidays.id, ids));
    invalidateAttendanceConfigCache();
    await insertAuditLog(
      actor,
      ids.length > 1 ? 'Hapus Rentang Hari Libur' : 'Hapus Hari Libur',
      rows[0].name,
      rows.length > 1
        ? `${rows.length} tanggal (${rows[0].date} – ${rows[rows.length - 1].date})`
        : rows[0].date
    );
    return rows.map((r) => r.id);
  } catch (error) {
    throw wrapDbError('adminDeleteHolidays', error);
  }
}

export async function adminDeleteHoliday(actor: User, holId: string): Promise<string | null> {
  try {
    await assertActorPermission(actor, 'action.manage_master_data');
    const rows = await db.select().from(holidays).where(eq(holidays.id, holId)).limit(1);
    const target = rows[0];
    if (!target) return null;
    await db.delete(holidays).where(eq(holidays.id, holId));
    invalidateAttendanceConfigCache();
    await insertAuditLog(actor, 'Hapus Hari Libur', target.name, target.date);
    return target.id;
  } catch (error) {
    throw wrapDbError('adminDeleteHoliday', error);
  }
}

type AdminSettingsInput = Omit<
  AppSettings,
  'geofenceCenterLat' | 'geofenceCenterLng'
> & {
  geofenceCenterLat?: number;
  geofenceCenterLng?: number;
};

export async function adminUpdateSettings(
  actor: User,
  next: AdminSettingsInput
): Promise<AppSettings> {
  try {
    if (actor.role !== 'admin') {
      throw new RepositoryError(403, 'Hanya Admin yang dapat mengubah pengaturan sistem.');
    }
    await assertActorPermission(actor, 'action.manage_master_data');
    await ensureExtendedSchema();
    const radiusMeters = requireNumberInRange(
      next.geofenceRadiusMeters,
      'Radius Absensi (meter)',
      GEOFENCE_RADIUS_MIN_METERS,
      GEOFENCE_RADIUS_MAX_METERS,
      { integer: true }
    );
    const existingRows = await db
      .select()
      .from(appSettings)
      .where(eq(appSettings.id, 1))
      .limit(1);
    const existingCenterLat = existingRows[0]?.geofenceCenterLat ?? DEFAULT_GEOFENCE_CENTER_LAT;
    const existingCenterLng = existingRows[0]?.geofenceCenterLng ?? DEFAULT_GEOFENCE_CENTER_LNG;
    const centerLat =
      next.geofenceCenterLat === undefined || next.geofenceCenterLat === null
        ? existingCenterLat
        : requireNumberInRange(next.geofenceCenterLat, 'Latitude pusat absensi', -90, 90);
    const centerLng =
      next.geofenceCenterLng === undefined || next.geofenceCenterLng === null
        ? existingCenterLng
        : requireNumberInRange(next.geofenceCenterLng, 'Longitude pusat absensi', -180, 180);
    const payload: AppSettings = {
      allowManualAttendance: Boolean(next.allowManualAttendance),
      defaultWorkStart: next.defaultWorkStart,
      defaultWorkEnd: next.defaultWorkEnd,
      defaultToleranceMinutes: Number(next.defaultToleranceMinutes) || 15,
      maxAttachmentMb: Number(next.maxAttachmentMb) || 2,
      requireGeofence: Boolean(next.requireGeofence),
      requireDynamicQr: Boolean(next.requireDynamicQr),
      geofenceRadiusMeters: radiusMeters,
      geofenceCenterLat: centerLat,
      geofenceCenterLng: centerLng,
      breakStart: sanitizeClock(next.breakStart, '12:00'),
      breakEnd: sanitizeClock(next.breakEnd, '13:00'),
      workRules: sanitizeWorkRules(next.workRules),
    };
    const auditEntry = buildAuditLogEntry(
      actor,
      'Perbarui Pengaturan',
      'Sistem AbsenKu UMB',
      `Absen manual: ${payload.allowManualAttendance ? 'Aktif' : 'Nonaktif'}, Geofence: ${
        payload.requireGeofence ? 'Wajib' : 'Opsional'
      } · Radius ${radiusMeters} m · Pusat ${centerLat.toFixed(6)}, ${centerLng.toFixed(6)}, QR Dinamis: ${
        payload.requireDynamicQr ? 'Wajib' : 'Opsional'
      }`
    );
    await db.transaction(async (tx) => {
      await tx
        .insert(appSettings)
        .values({ id: 1, ...payload })
        .onConflictDoUpdate({
          target: appSettings.id,
          set: payload,
        });
      // Keep every unit's geofence metadata aligned with the campus-wide map setting.
      await tx
        .update(workUnits)
        .set({ radiusMeters, lat: centerLat, lng: centerLng });
      await tx.insert(auditLogs).values(auditEntry);
    });
    invalidateAttendanceConfigCache();
    return payload;
  } catch (error) {
    throw wrapDbError('adminUpdateSettings', error);
  }
}

export async function adminSaveSchoolSchedule(
  actor: User,
  input: Omit<SchoolSchedule, 'id'> & { id?: string }
): Promise<SchoolSchedule> {
  try {
    await assertActorPermission(actor, 'action.manage_master_data');
    const schoolName = input.schoolName.trim();
    if (schoolName.length < 3) {
      throw new RepositoryError(400, 'Nama sekolah minimal 3 karakter.');
    }
    const wave = Number(input.wave);
    if (!Number.isInteger(wave) || wave < 1 || wave > 4) {
      throw new RepositoryError(400, 'Gelombang PKL harus bernilai 1 sampai 4.');
    }
    const startDate = sanitizeIsoDate(input.startDate, 'tanggal mulai');
    const endDate = sanitizeIsoDate(input.endDate, 'tanggal selesai');
    if (endDate < startDate) {
      throw new RepositoryError(400, 'Tanggal selesai tidak boleh sebelum tanggal mulai.');
    }
    const status = SCHOOL_SCHEDULE_STATUSES.includes(input.status) ? input.status : 'aktif';
    const aliases = Array.from(
      new Set(
        (Array.isArray(input.aliases) ? input.aliases : [])
          .map((alias) => alias.trim())
          .filter(
            (alias) => alias.length > 0 && alias.toLowerCase() !== schoolName.toLowerCase()
          )
      )
    )
      .slice(0, 10)
      .map((alias) => alias.slice(0, 160));
    const payload = {
      schoolName,
      wave,
      startDate,
      endDate,
      status,
      notes: input.notes?.trim() || null,
      aliases,
    };
    if (input.id) {
      const updated = await db
        .update(schoolSchedules)
        .set(payload)
        .where(eq(schoolSchedules.id, input.id))
        .returning();
      if (!updated[0]) {
        throw new RepositoryError(404, 'Jadwal PKL tidak ditemukan.');
      }
      await insertAuditLog(
        actor,
        'Perbarui Jadwal PKL',
        schoolName,
        `Gelombang ${wave} · ${startDate} s.d. ${endDate}`
      );
      return toSchoolSchedule(updated[0]);
    }
    const inserted = await db
      .insert(schoolSchedules)
      .values({ id: `sch-${Date.now()}`, ...payload })
      .returning();
    await insertAuditLog(
      actor,
      'Tambah Jadwal PKL',
      schoolName,
      `Gelombang ${wave} · ${startDate} s.d. ${endDate}`
    );
    return toSchoolSchedule(inserted[0]);
  } catch (error) {
    throw wrapDbError('adminSaveSchoolSchedule', error);
  }
}

export async function adminDeleteSchoolSchedule(actor: User, scheduleId: string): Promise<string | null> {
  try {
    await assertActorPermission(actor, 'action.manage_master_data');
    const rows = await db
      .select()
      .from(schoolSchedules)
      .where(eq(schoolSchedules.id, scheduleId))
      .limit(1);
    const target = rows[0];
    if (!target) return null;
    await db.delete(schoolSchedules).where(eq(schoolSchedules.id, scheduleId));
    await insertAuditLog(actor, 'Hapus Jadwal PKL', target.schoolName, `Gelombang ${target.wave}`);
    return target.id;
  } catch (error) {
    throw wrapDbError('adminDeleteSchoolSchedule', error);
  }
}

export async function adminUpdateDailyUniforms(
  actor: User,
  items: Array<Omit<DailyUniform, 'id'> & { id?: string }>
): Promise<DailyUniform[]> {
  try {
    await assertActorPermission(actor, 'action.manage_master_data');
    if (!Array.isArray(items) || items.length === 0) {
      throw new RepositoryError(400, 'Minimal satu ketentuan seragam harus dikirim.');
    }
    const payload = items.map((item) => {
      const dayOfWeek = Number(item.dayOfWeek);
      if (!Number.isInteger(dayOfWeek) || dayOfWeek < 1 || dayOfWeek > 5) {
        throw new RepositoryError(400, 'Hari seragam harus 1 (Senin) sampai 5 (Jumat).');
      }
      const uniform = item.uniform.trim();
      if (uniform.length < 3) {
        throw new RepositoryError(400, 'Ketentuan seragam minimal 3 karakter.');
      }
      return {
        id: item.id?.trim() || `uni-${dayOfWeek}`,
        dayOfWeek,
        label: item.label?.trim() || DAY_LABELS[dayOfWeek - 1] || `Hari ${dayOfWeek}`,
        uniform: uniform.slice(0, 400),
        notes: item.notes?.trim() || null,
      };
    });
    for (const row of payload) {
      await db
        .insert(dailyUniforms)
        .values(row)
        .onConflictDoUpdate({
          target: dailyUniforms.dayOfWeek,
          set: { label: row.label, uniform: row.uniform, notes: row.notes },
        });
    }
    await insertAuditLog(
      actor,
      'Perbarui Seragam Harian',
      'Ketentuan Seragam & Jam Kerja',
      `${payload.length} hari diperbarui`
    );
    const rows = await db.select().from(dailyUniforms);
    return rows.sort((a, b) => a.dayOfWeek - b.dayOfWeek).map(toDailyUniform);
  } catch (error) {
    throw wrapDbError('adminUpdateDailyUniforms', error);
  }
}

export async function adminSaveRole(
  actor: User,
  input: {
    id?: string;
    name: string;
    description: string;
    baseRole: UserRole;
    permissions: PermissionKey[];
    active?: boolean;
  }
): Promise<CustomRole> {
  try {
    await ensureRolesSeeded();
    const actorPerms = await assertActorPermission(actor, 'action.manage_roles');
    const cleanName = input.name.trim();
    const cleanDesc = input.description.trim() || `Peran kustom berbasis ${input.baseRole}`;
    if (cleanName.length < 3) {
      throw new Error('Nama peran minimal 3 karakter.');
    }

    let cleanPerms = sanitizePermissionKeys(input.permissions);
    if (input.id === 'role-admin') {
      const mustHave: PermissionKey[] = ['admin-dasbor', 'admin-peran', 'action.manage_roles'];
      cleanPerms = Array.from(new Set([...cleanPerms, ...mustHave]));
    }
    // A role may only contain permissions the actor personally holds.
    assertPermissionsSubset(
      actorPerms,
      cleanPerms.length > 0 ? cleanPerms : DEFAULT_ROLE_PERMISSIONS[input.baseRole]
    );

    const existingAll = await db.select().from(roles);
    const duplicate = existingAll.find(
      (r) => r.name.toLowerCase() === cleanName.toLowerCase() && r.id !== input.id
    );
    if (duplicate) {
      throw new Error('Nama peran sudah digunakan. Pilih nama peran lain.');
    }

    if (input.id) {
      const target = existingAll.find((r) => r.id === input.id);
      if (!target) {
        throw new Error('Peran tidak ditemukan.');
      }
      if (
        target.isSystem &&
        actor.id !== 'adm-1' &&
        actorPerms.size < ALL_PERMISSION_KEYS.length
      ) {
        throw new RepositoryError(
          403,
          'Peran bawaan sistem hanya dapat diubah oleh administrator utama.'
        );
      }
      const nextBaseRole = target.isSystem ? (target.baseRole as UserRole) : input.baseRole;
      const nextActive = target.isSystem ? true : input.active ?? target.active;
      const updated = await db
        .update(roles)
        .set({
          name: cleanName,
          description: cleanDesc,
          baseRole: nextBaseRole,
          permissions: cleanPerms,
          active: nextActive,
        })
        .where(eq(roles.id, input.id))
        .returning();

      await insertAuditLog(
        actor,
        'Perbarui Peran',
        cleanName,
        `${cleanPerms.length} izin menu & aksi dikonfigurasi`
      );
      return toCustomRole(updated[0]);
    }

    const slug = cleanName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 24);
    const newId = `role-${slug || 'kustom'}-${Date.now().toString(36).slice(-4)}`;

    const inserted = await db
      .insert(roles)
      .values({
        id: newId,
        name: cleanName,
        description: cleanDesc,
        baseRole: input.baseRole,
        permissions: cleanPerms.length > 0 ? cleanPerms : [...DEFAULT_ROLE_PERMISSIONS[input.baseRole]],
        isSystem: false,
        active: input.active !== false,
      })
      .returning();

    await insertAuditLog(
      actor,
      'Buat Peran Baru',
      cleanName,
      `Basis ${input.baseRole} · ${cleanPerms.length} izin aktif`
    );
    return toCustomRole(inserted[0]);
  } catch (error) {
    if (error instanceof Error && !error.message.includes('gangguan koneksi')) {
      throw error;
    }
    throw wrapDbError('adminSaveRole', error);
  }
}

export async function adminToggleRoleActive(actor: User, roleId: string): Promise<CustomRole> {
  try {
    await ensureRolesSeeded();
    const actorPerms = await assertActorPermission(actor, 'action.manage_roles');
    const rows = await db.select().from(roles).where(eq(roles.id, roleId)).limit(1);
    const target = rows[0];
    if (!target) {
      throw new Error('Peran tidak ditemukan.');
    }
    if (target.isSystem) {
      throw new Error('Peran bawaan sistem tidak dapat dinonaktifkan.');
    }
    assertPermissionsSubset(actorPerms, sanitizePermissionKeys(target.permissions));
    const updated = await db
      .update(roles)
      .set({ active: !target.active })
      .where(eq(roles.id, roleId))
      .returning();

    await insertAuditLog(
      actor,
      target.active ? 'Nonaktifkan Peran' : 'Aktifkan Peran',
      target.name,
      `Status peran diubah menjadi ${target.active ? 'Nonaktif' : 'Aktif'}`
    );
    return toCustomRole(updated[0]);
  } catch (error) {
    if (error instanceof Error && !error.message.includes('gangguan koneksi')) {
      throw error;
    }
    throw wrapDbError('adminToggleRoleActive', error);
  }
}

export async function adminDeleteRole(actor: User, roleId: string): Promise<string | null> {
  try {
    await ensureRolesSeeded();
    const actorPerms = await assertActorPermission(actor, 'action.manage_roles');
    const rows = await db.select().from(roles).where(eq(roles.id, roleId)).limit(1);
    const target = rows[0];
    if (!target) {
      throw new Error('Peran tidak ditemukan.');
    }
    if (target.isSystem) {
      throw new Error('Peran bawaan sistem tidak dapat dihapus.');
    }
    assertPermissionsSubset(actorPerms, sanitizePermissionKeys(target.permissions));

    const fallbackRoleId = getDefaultRoleIdForBase(target.baseRole as UserRole);
    await db
      .update(users)
      .set({ customRoleId: fallbackRoleId })
      .where(eq(users.customRoleId, roleId));

    await db.delete(roles).where(eq(roles.id, roleId));
    await insertAuditLog(
      actor,
      'Hapus Peran',
      target.name,
      `Pengguna terdampak dikembalikan ke peran bawaan (${target.baseRole})`
    );
    return target.id;
  } catch (error) {
    if (error instanceof Error && !error.message.includes('gangguan koneksi')) {
      throw error;
    }
    throw wrapDbError('adminDeleteRole', error);
  }
}

export async function adminUpdateUserAccess(
  actor: User,
  userId: string,
  input: {
    customRoleId?: string;
    permissionOverrides?: PermissionOverrides;
  }
): Promise<User> {
  try {
    await ensureRolesSeeded();
    const actorPerms = await assertActorPermission(actor, 'action.manage_roles');
    const userRows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    const targetUser = userRows[0];
    if (!targetUser) {
      throw new RepositoryError(404, 'Pengguna tidak ditemukan.');
    }

    let nextRole = targetUser.role as UserRole;
    let nextCustomRoleId = input.customRoleId ?? targetUser.customRoleId ?? getDefaultRoleIdForBase(nextRole);

    if (input.customRoleId) {
      const roleRows = await db
        .select()
        .from(roles)
        .where(eq(roles.id, input.customRoleId))
        .limit(1);
      const assignedRole = roleRows[0];
      if (!assignedRole) {
        throw new RepositoryError(400, 'Peran yang dipilih tidak ditemukan.');
      }
      if (targetUser.id === 'adm-1' && assignedRole.baseRole !== 'admin') {
        throw new RepositoryError(
          403,
          'Administrator utama sistem tidak dapat diturunkan dari peran dasar Admin.'
        );
      }
      nextRole = assignedRole.baseRole as UserRole;
      nextCustomRoleId = assignedRole.id;
    }

    const grantSet = new Set(sanitizePermissionKeys(input.permissionOverrides?.grant ?? []));
    let revokeList = sanitizePermissionKeys(input.permissionOverrides?.revoke ?? []).filter(
      (k) => !grantSet.has(k)
    );

    if (targetUser.id === 'adm-1') {
      const protectedKeys = new Set<PermissionKey>(['admin-dasbor', 'admin-peran', 'action.manage_roles']);
      revokeList = revokeList.filter((k) => !protectedKeys.has(k));
    }

    if (targetUser.id === 'adm-1' && actor.id !== 'adm-1') {
      throw new RepositoryError(
        403,
        'Hak akses administrator utama hanya dapat diubah oleh administrator utama sendiri.'
      );
    }
    // Resulting effective permissions (role + grants - revokes) may not
    // exceed the actor's own, including when editing oneself.
    const nextRoleRows = await db
      .select()
      .from(roles)
      .where(eq(roles.id, nextCustomRoleId))
      .limit(1);
    const nextEffective = new Set<PermissionKey>(
      nextCustomRoleId === 'role-admin'
        ? ALL_PERMISSION_KEYS
        : nextRoleRows[0]
        ? sanitizePermissionKeys(nextRoleRows[0].permissions)
        : DEFAULT_ROLE_PERMISSIONS[nextRole]
    );
    for (const key of grantSet) nextEffective.add(key);
    for (const key of revokeList) nextEffective.delete(key);
    assertPermissionsSubset(actorPerms, nextEffective);

    const grantList = Array.from(grantSet);
    const cleanedOverrides: PermissionOverrides | null =
      grantList.length > 0 || revokeList.length > 0
        ? { grant: grantList, revoke: revokeList }
        : null;

    const updated = await db
      .update(users)
      .set({
        role: nextRole,
        customRoleId: nextCustomRoleId,
        permissionOverrides: cleanedOverrides,
      })
      .where(eq(users.id, userId))
      .returning();

    await insertAuditLog(
      actor,
      'Atur Hak Akses Pengguna',
      targetUser.name,
      `Role ID: ${nextCustomRoleId} · +${grantList.length} izin khusus, -${revokeList.length} pencabutan`
    );
    return toPublicUser(updated[0]);
  } catch (error) {
    if (error instanceof Error && !error.message.includes('gangguan koneksi')) {
      throw error;
    }
    throw wrapDbError('adminUpdateUserAccess', error);
  }
}

// Kiosk Dynamic QR Token & Live Feed
export async function getKioskQrForLocation(actor: User, locationId: string) {
  try {
    await ensureExtendedSchema();
    const wib = getWibTimeParts();

    const perms = await getEffectivePermissionsForUser(actor);
    if (!perms.has('pembimbing-qr')) {
      throw new RepositoryError(
        403,
        'Hanya Admin dan Pembimbing berizin QR yang dapat mengakses QR kiosk unit kerja.'
      );
    }

    const unitRows = await db
      .select()
      .from(workUnits)
      .where(eq(workUnits.id, locationId))
      .limit(1);
    const unit = unitRows[0];
    if (!unit) {
      throw new RepositoryError(404, 'Unit kerja tidak ditemukan.');
    }

    if (actor.role === 'pembimbing') {
      const [supervisedStudents, supervisedPlacements] = await Promise.all([
        db
          .select({ locationId: users.locationId })
          .from(users)
          .where(
            and(
              eq(users.role, 'siswa'),
              eq(users.pembimbingId, actor.id),
              eq(users.active, true)
            )
          ),
        db
          .select({ locationId: placements.locationId })
          .from(placements)
          .where(and(eq(placements.pembimbingId, actor.id), eq(placements.active, true))),
      ]);
      const boundUnitIds = new Set<string>();
      for (const row of supervisedStudents) {
        if (row.locationId) boundUnitIds.add(row.locationId);
      }
      for (const row of supervisedPlacements) {
        if (row.locationId) boundUnitIds.add(row.locationId);
      }
      if (!boundUnitIds.has(unit.id)) {
        throw new RepositoryError(
          403,
          'Anda hanya dapat mengakses QR kiosk untuk unit kerja siswa bimbingan Anda.'
        );
      }
    }

    const token = generateDynamicQrToken(unit.barcodeCode);
    const todayRecs = await db
      .select()
      .from(attendanceRecords)
      .where(
        sql`${attendanceRecords.locationId} = ${unit.id} AND ${attendanceRecords.date} = ${wib.dateIso}`
      );
    const allUsersRows = await db.select().from(users);
    const userMap = new Map(allUsersRows.map((u) => [u.id, u]));

    const recentCheckIns = todayRecs
      .filter((r) => Boolean(r.checkInTime))
      .map((r) => ({
        id: r.id,
        studentName: userMap.get(r.studentId)?.name ?? 'Siswa',
        nis: userMap.get(r.studentId)?.nis ?? '-',
        checkInTime: r.checkInTime ?? '-',
        checkOutTime: r.checkOutTime ?? undefined,
        status: r.status,
        verificationMethod: r.verificationMethod ?? undefined,
      }))
      .sort((a, b) => (b.checkInTime ?? '').localeCompare(a.checkInTime ?? ''));

    return {
      unit,
      qr: token,
      todayIso: wib.dateIso,
      recentCheckIns,
    };
  } catch (error) {
    throw wrapDbError('getKioskQrForLocation', error);
  }
}

// Bulk Journal Review (Pembimbing / Admin)
export async function bulkReviewStudentJournals(
  actor: User,
  journalIds: string[],
  decision: 'disetujui' | 'revisi',
  note?: string
): Promise<JournalEntry[]> {
  try {
    const cleanIds = Array.from(new Set(journalIds.filter((id) => typeof id === 'string' && id.trim())));
    if (cleanIds.length === 0) {
      throw new RepositoryError(400, 'Pilih minimal satu jurnal untuk diproses.');
    }
    if (decision === 'revisi' && (!note || note.trim().length < 5)) {
      throw new RepositoryError(400, 'Catatan minimal 5 karakter wajib diisi saat meminta revisi massal.');
    }

    const wib = getWibTimeParts();
    const targetRows = await db
      .select()
      .from(journals)
      .where(inArray(journals.id, cleanIds));

    await assertActorPermission(actor, 'action.verify_submissions');
    const eligible = targetRows.filter(
      (j) =>
        (actor.role === 'admin' || j.pembimbingId === actor.id) &&
        (j.status === 'menunggu' || actor.role === 'admin')
    );
    if (eligible.length === 0) {
      throw new RepositoryError(403, 'Tidak ada jurnal yang berhak Anda verifikasi.');
    }

    const updatedEntries: JournalEntry[] = [];
    const trimmedNote = note?.trim() || null;
    const reviewedAt = `${wib.dateIso} ${wib.hmFormatted}`;

    await db.transaction(async (tx) => {
      for (const j of eligible) {
        const res = await tx
          .update(journals)
          .set({
            status: decision,
            supervisorNote: trimmedNote,
            reviewedAt,
          })
          .where(eq(journals.id, j.id))
          .returning();
        const row = res[0];
        if (row) {
          updatedEntries.push({
            id: row.id,
            studentId: row.studentId,
            pembimbingId: row.pembimbingId,
            date: row.date,
            activity: row.activity,
            description: row.description,
            durationMinutes: row.durationMinutes,
            photoDataUrl: row.photoDataUrl ?? undefined,
            photoName: row.photoName ?? undefined,
            status: row.status as JournalEntry['status'],
            supervisorNote: row.supervisorNote ?? undefined,
            createdAt: row.createdAt,
            reviewedAt: row.reviewedAt ?? undefined,
          });
          await tx.insert(notifications).values({
            id: `notif-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`,
            userId: row.studentId,
            title: decision === 'disetujui' ? 'Jurnal Disetujui' : 'Jurnal Perlu Revisi',
            message:
              decision === 'disetujui'
                ? `Jurnal "${row.activity}" telah disetujui oleh ${actor.name}.`
                : `Jurnal "${row.activity}" diminta revisi oleh ${actor.name}: ${trimmedNote ?? ''}`,
            category: 'jurnal',
            createdAt: reviewedAt,
            read: false,
          });
        }
      }
    });

    await insertAuditLog(
      actor,
      decision === 'disetujui' ? 'Setujui Jurnal Massal' : 'Minta Revisi Jurnal Massal',
      `${updatedEntries.length} jurnal`,
      trimmedNote ?? 'Verifikasi massal pembimbing'
    );

    return updatedEntries;
  } catch (error) {
    throw wrapDbError('bulkReviewStudentJournals', error);
  }
}

// PKL Final Evaluation (Penilaian Akhir PKL)
export async function savePklEvaluation(
  actor: User,
  input: {
    studentId: string;
    disciplineScore: number;
    attitudeScore: number;
    performanceScore: number;
    reportScore: number;
    notes?: string;
    status: 'draft' | 'final';
  }
): Promise<PklEvaluation> {
  try {
    await assertActorPermission(actor, 'action.verify_submissions');
    await ensureExtendedSchema();
    const stuRows = await db
      .select()
      .from(users)
      .where(eq(users.id, input.studentId))
      .limit(1);
    const student = stuRows[0];
    if (!student || student.role !== 'siswa') {
      throw new RepositoryError(404, 'Siswa PKL tidak ditemukan.');
    }
    if (actor.role !== 'admin' && student.pembimbingId !== actor.id) {
      throw new RepositoryError(403, 'Anda hanya dapat menilai siswa bimbingan Anda sendiri.');
    }

    const disciplineScore = clampScore(input.disciplineScore);
    const attitudeScore = clampScore(input.attitudeScore);
    const performanceScore = clampScore(input.performanceScore);
    const reportScore = clampScore(input.reportScore);
    const finalScore = computeFinalScore({
      disciplineScore,
      attitudeScore,
      performanceScore,
      reportScore,
    });
    const { grade } = scoreToGrade(finalScore);
    const wib = getWibTimeParts();
    const updatedAt = `${wib.dateIso} ${wib.hmFormatted}`;

    const existing = await db
      .select()
      .from(pklEvaluations)
      .where(eq(pklEvaluations.studentId, student.id))
      .limit(1);

    const recordId = existing[0]?.id ?? `eval-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`;
    const payload = {
      id: recordId,
      studentId: student.id,
      pembimbingId: student.pembimbingId ?? actor.id,
      cohortId: student.cohortId ?? null,
      disciplineScore,
      attitudeScore,
      performanceScore,
      reportScore,
      finalScore,
      grade,
      notes: input.notes?.trim() ? input.notes.trim() : null,
      status: input.status === 'final' ? 'final' : 'draft',
      updatedAt,
    };

    await db
      .insert(pklEvaluations)
      .values(payload)
      .onConflictDoUpdate({
        target: pklEvaluations.studentId,
        set: {
          pembimbingId: payload.pembimbingId,
          cohortId: payload.cohortId,
          disciplineScore: payload.disciplineScore,
          attitudeScore: payload.attitudeScore,
          performanceScore: payload.performanceScore,
          reportScore: payload.reportScore,
          finalScore: payload.finalScore,
          grade: payload.grade,
          notes: payload.notes,
          status: payload.status,
          updatedAt: payload.updatedAt,
        },
      });

    if (payload.status === 'final') {
      await db.insert(notifications).values({
        id: `notif-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`,
        userId: student.id,
        title: 'Nilai Akhir PKL Dipublikasikan',
        message: `${actor.name} telah mempublikasikan penilaian akhir PKL Anda (${finalScore.toFixed(1)} · Predikat ${grade}).`,
        category: 'sistem',
        createdAt: updatedAt,
        read: false,
      });
    }

    await insertAuditLog(
      actor,
      payload.status === 'final' ? 'Publikasi Nilai Akhir PKL' : 'Simpan Draf Nilai PKL',
      student.name,
      `Skor ${finalScore.toFixed(1)} (${grade})`
    );

    return {
      id: payload.id,
      studentId: payload.studentId,
      pembimbingId: payload.pembimbingId,
      cohortId: payload.cohortId ?? undefined,
      disciplineScore: payload.disciplineScore,
      attitudeScore: payload.attitudeScore,
      performanceScore: payload.performanceScore,
      reportScore: payload.reportScore,
      finalScore: payload.finalScore,
      grade: payload.grade,
      notes: payload.notes ?? undefined,
      status: payload.status as 'draft' | 'final',
      updatedAt: payload.updatedAt,
    };
  } catch (error) {
    throw wrapDbError('savePklEvaluation', error);
  }
}

// Real File Attachment Storage (PostgreSQL, Vercel-Safe)
const ALLOWED_UPLOAD_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

function assertAttachmentMagicBytes(mime: string, buffer: Buffer): void {
  const startsWith = (bytes: number[], offset = 0) =>
    bytes.every((byte, index) => buffer[offset + index] === byte);
  const ascii = (text: string, offset = 0) =>
    buffer.subarray(offset, offset + text.length).toString('ascii') === text;
  const valid =
    (mime === 'image/jpeg' && startsWith([0xff, 0xd8, 0xff])) ||
    (mime === 'image/png' &&
      startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ||
    (mime === 'image/webp' && ascii('RIFF') && ascii('WEBP', 8)) ||
    (mime === 'application/pdf' && ascii('%PDF-'));
  if (!valid) {
    throw new RepositoryError(
      400,
      'Isi file tidak sesuai format yang dinyatakan. Gunakan JPG, PNG, WebP, atau PDF asli.'
    );
  }
}

export async function validateInlineAttachmentDataUrl(
  dataUrl: string | undefined,
  label = 'Lampiran',
  ownerUserId?: string
): Promise<void> {
  const trimmed = dataUrl?.trim();
  if (!trimmed) return;
  if (!trimmed.startsWith('data:')) {
    if (!trimmed.startsWith('/api/uploads/')) {
      throw new RepositoryError(400, `URL ${label} tidak valid.`);
    }
    // A referenced upload must belong to the submitter; attaching another
    // user's file would expose it through the review flow.
    const attachmentId = trimmed.slice('/api/uploads/'.length).split(/[?#]/)[0];
    if (!attachmentId || !ownerUserId) {
      throw new RepositoryError(400, `URL ${label} tidak valid.`);
    }
    const rows = await db
      .select({ ownerUserId: fileAttachments.ownerUserId })
      .from(fileAttachments)
      .where(eq(fileAttachments.id, attachmentId))
      .limit(1);
    if (!rows[0] || rows[0].ownerUserId !== ownerUserId) {
      throw new RepositoryError(403, 'Lampiran yang dirujuk bukan milik Anda.');
    }
    return;
  }

  const base64Match = /^data:([^;]+);base64,([A-Za-z0-9+/=]+)$/.exec(trimmed);
  if (!base64Match) {
    throw new RepositoryError(400, `Format ${label} tidak valid.`);
  }
  const mime = base64Match[1].trim().toLowerCase();
  if (!ALLOWED_UPLOAD_MIMES.has(mime)) {
    throw new RepositoryError(400, 'Format file tidak didukung. Gunakan JPG, PNG, WebP, atau PDF.');
  }
  assertAttachmentMagicBytes(
    mime,
    Buffer.from(base64Match[2].slice(0, 64), 'base64')
  );
  const sizeBytes = Math.ceil((base64Match[2].length * 3) / 4);
  const settingsRows = await db
    .select({ maxAttachmentMb: appSettings.maxAttachmentMb })
    .from(appSettings)
    .where(eq(appSettings.id, 1))
    .limit(1);
  const maxMb = settingsRows[0]?.maxAttachmentMb ?? 2;
  if (sizeBytes > maxMb * 1024 * 1024 + 65536) {
    throw new RepositoryError(400, `Ukuran file melebihi batas maksimal ${maxMb} MB.`);
  }
}

export async function saveFileAttachment(
  actor: User,
  input: {
    category: 'journal' | 'leave';
    fileName: string;
    mimeType: string;
    dataUrl: string;
  }
): Promise<{ id: string; url: string; fileName: string; mimeType: string; sizeBytes: number }> {
  try {
    await ensureExtendedSchema();
    const mime = input.mimeType.trim().toLowerCase();
    if (!ALLOWED_UPLOAD_MIMES.has(mime)) {
      throw new RepositoryError(400, 'Format file tidak didukung. Gunakan JPG, PNG, WebP, atau PDF.');
    }

    const base64Match = /^data:([^;]+);base64,([A-Za-z0-9+/=]+)$/.exec(input.dataUrl.trim());
    if (!base64Match || base64Match[1].trim().toLowerCase() !== mime) {
      throw new RepositoryError(400, 'Format unggahan file tidak valid.');
    }

    const dataBase64 = base64Match[2];
    assertAttachmentMagicBytes(mime, Buffer.from(dataBase64.slice(0, 64), 'base64'));
    const sizeBytes = Math.ceil((dataBase64.length * 3) / 4);
    const settingsRows = await db.select().from(appSettings).where(eq(appSettings.id, 1)).limit(1);
    const maxMb = settingsRows[0]?.maxAttachmentMb ?? 2;
    if (sizeBytes > maxMb * 1024 * 1024 + 65536) {
      throw new RepositoryError(400, `Ukuran file melebihi batas maksimal ${maxMb} MB.`);
    }

    const safeFileName = input.fileName.replace(/[^\w.\-\s()]/g, '_').slice(0, 120) || 'lampiran';
    const wib = getWibTimeParts();
    const id = `attf-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;

    await db.insert(fileAttachments).values({
      id,
      ownerUserId: actor.id,
      category: input.category === 'leave' ? 'leave' : 'journal',
      fileName: safeFileName,
      mimeType: mime,
      sizeBytes,
      dataBase64,
      createdAt: `${wib.dateIso} ${wib.hmFormatted}`,
    });

    return {
      id,
      url: `/api/uploads/${id}`,
      fileName: safeFileName,
      mimeType: mime,
      sizeBytes,
    };
  } catch (error) {
    throw wrapDbError('saveFileAttachment', error);
  }
}

export async function getFileAttachmentForUser(
  actor: User,
  attachmentId: string
): Promise<{ fileName: string; mimeType: string; buffer: Buffer }> {
  try {
    await ensureExtendedSchema();
    const rows = await db
      .select()
      .from(fileAttachments)
      .where(eq(fileAttachments.id, attachmentId))
      .limit(1);
    const row = rows[0];
    if (!row) {
      throw new RepositoryError(404, 'Lampiran tidak ditemukan.');
    }

    // Access check: owner, assigned supervisor, or a full user manager.
    const actorPerms = await getEffectivePermissionsForUser(actor);
    if (!actorPerms.has('action.manage_users') && row.ownerUserId !== actor.id) {
      const ownerRows = await db
        .select()
        .from(users)
        .where(eq(users.id, row.ownerUserId))
        .limit(1);
      const owner = ownerRows[0];
      if (!owner || owner.pembimbingId !== actor.id) {
        throw new RepositoryError(403, 'Anda tidak memiliki izin melihat lampiran ini.');
      }
    }

    return {
      fileName: row.fileName,
      mimeType: row.mimeType,
      buffer: Buffer.from(row.dataBase64, 'base64'),
    };
  } catch (error) {
    throw wrapDbError('getFileAttachmentForUser', error);
  }
}

// Self-Service Password Reset Flow
// Direct OTP via Resend (when configured) with Admin approval fallback
const PASSWORD_RESET_OTP_TTL_MS = 15 * 60 * 1000;
const PASSWORD_RESET_OTP_COOLDOWN_MS = 60 * 1000;
const PASSWORD_RESET_VERIFY_TOKEN_TTL_MS = 10 * 60 * 1000;
const PASSWORD_RESET_OTP_MAX_ATTEMPTS = 5;
const PASSWORD_RESET_NEUTRAL_MESSAGE =
  'Jika akun terdaftar dan aktif, kode reset kata sandi telah dikirim ke email terdaftar atau diteruskan ke Administrator Kampus. Masukkan kode sekali pakai pada langkah verifikasi kode.';

export async function requestPasswordReset(
  identifier: string
): Promise<{ ok: true; message: string }> {
  try {
    await ensureDatabaseSeeded();
    const trimmed = identifier.trim();
    const lower = trimmed.toLowerCase();
    if (!trimmed) {
      throw new RepositoryError(400, 'Masukkan email kampus atau NIS Anda.');
    }

    const matched = await db
      .select()
      .from(users)
      .where(or(sql`lower(${users.email}) = ${lower}`, eq(users.nis, trimmed)))
      .limit(1);

    const target = matched[0];
    if (!target || !target.active) {
      return { ok: true, message: PASSWORD_RESET_NEUTRAL_MESSAGE };
    }

    const nowMs = Date.now();
    const wib = getWibTimeParts();
    const createdAt = `${wib.dateIso} ${wib.hmFormatted}`;

    const emailConfigured = isEmailDeliveryConfigured();
    const expiresAtIso = new Date(nowMs + PASSWORD_RESET_OTP_TTL_MS).toISOString();

    // Cooldown (all modes) + supersede + insert run under a per-user row
    // lock, so parallel requests for one account serialize instead of each
    // minting its own request (and its own OTP attempt budget). The email
    // send itself stays outside the transaction.
    type ResetPlan =
      | { kind: 'cooldown' }
      | { kind: 'otp'; otp: string; otpReqId: string; expiresAt: string }
      | { kind: 'pending'; reqId: string; expiresAt: string };
    const createRequest = async (withOtp: boolean): Promise<ResetPlan> =>
      db.transaction(async (tx) => {
        await tx.select({ id: users.id }).from(users).where(eq(users.id, target.id)).for('update');
        const activeRequests = await tx
          .select()
          .from(passwordResetRequests)
          .where(
            sql`${passwordResetRequests.userId} = ${target.id} AND ${passwordResetRequests.status} IN ('pending', 'approved')`
          );
        const cooldownCutoffMs =
          PASSWORD_RESET_OTP_TTL_MS - PASSWORD_RESET_OTP_COOLDOWN_MS;
        const recent = activeRequests.find((row) => {
          if (!row.expiresAt) return false;
          const expiresAtMs = new Date(row.expiresAt).getTime();
          if (!Number.isFinite(expiresAtMs) || expiresAtMs <= nowMs) return false;
          return expiresAtMs - nowMs > cooldownCutoffMs;
        });
        if (recent) return { kind: 'cooldown' } as ResetPlan;

        if (activeRequests.length > 0) {
          await tx
            .update(passwordResetRequests)
            .set({ status: 'rejected', resolvedAt: createdAt })
            .where(
              sql`${passwordResetRequests.userId} = ${target.id} AND ${passwordResetRequests.status} IN ('pending', 'approved')`
            );
        }
        if (withOtp) {
          const otp = generateNumericResetCode(6);
          const otpReqId = `pwr-${nowMs}-otp-${crypto.randomUUID().slice(0, 6)}`;
          await tx.insert(passwordResetRequests).values({
            id: otpReqId,
            userId: target.id,
            email: target.email,
            tokenHash: hashResetCode(otp),
            status: 'approved',
            expiresAt: expiresAtIso,
            createdAt,
            resolvedBy: null,
            resolvedAt: null,
          });
          return { kind: 'otp', otp, otpReqId, expiresAt: expiresAtIso } as ResetPlan;
        }
        const reqId = `pwr-${nowMs}-${crypto.randomUUID().slice(0, 6)}`;
        await tx.insert(passwordResetRequests).values({
          id: reqId,
          userId: target.id,
          email: target.email,
          tokenHash: null,
          status: 'pending',
          expiresAt: expiresAtIso,
          createdAt,
          resolvedBy: null,
          resolvedAt: null,
        });
        return { kind: 'pending', reqId, expiresAt: expiresAtIso } as ResetPlan;
      });

    const notifyAdminsOfPending = async (reqId: string, expiresAt: string) => {
      const admins = await db
        .select()
        .from(users)
        .where(sql`${users.role} = 'admin' AND ${users.active} = true`);
      for (const adm of admins) {
        await db.insert(notifications).values({
          id: `notif-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`,
          userId: adm.id,
          title: 'Permintaan Reset Kata Sandi',
          message: `${target.name} (${target.email}) mengajukan reset kata sandi. Tinjau di menu Kelola Pengguna.`,
          category: 'sistem',
          createdAt,
          read: false,
        });
      }
      broadcastAdminRealtimeEvent({
        type: 'password_reset_new',
        timestampMs: nowMs,
        request: {
          id: reqId,
          userId: target.id,
          userName: target.name,
          email: target.email,
          role: target.role as UserRole,
          status: 'pending',
          createdAt,
          expiresAt,
        },
      });
    };

    let plan = await createRequest(emailConfigured);
    if (plan.kind === 'cooldown') {
      return { ok: true, message: PASSWORD_RESET_NEUTRAL_MESSAGE };
    }
    if (plan.kind === 'pending') {
      await notifyAdminsOfPending(plan.reqId, plan.expiresAt);
      return { ok: true, message: PASSWORD_RESET_NEUTRAL_MESSAGE };
    }

    const delivery = await sendPasswordResetOtpEmail({
      to: target.email,
      name: target.name,
      code: plan.otp,
      expiresInMinutes: Math.round(PASSWORD_RESET_OTP_TTL_MS / 60_000),
    });
    if (!delivery.ok) {
      console.error(
        'Password reset email delivery failed, falling back to admin approval:',
        delivery.error
      );
      await db
        .update(passwordResetRequests)
        .set({ status: 'rejected', tokenHash: null, resolvedAt: createdAt })
        .where(eq(passwordResetRequests.id, plan.otpReqId));
      plan = await createRequest(false);
      if (plan.kind === 'pending') {
        await notifyAdminsOfPending(plan.reqId, plan.expiresAt);
      }
    }

    return { ok: true, message: PASSWORD_RESET_NEUTRAL_MESSAGE };
  } catch (error) {
    throw wrapDbError('requestPasswordReset', error);
  }
}

export async function adminResolvePasswordReset(
  actor: User,
  requestId: string,
  action: 'approve' | 'reject'
): Promise<{ request: PasswordResetRequestItem; oneTimeCode?: string }> {
  try {
    await ensureExtendedSchema();
    const actorPerms = await assertActorPermission(actor, 'action.manage_users');
    const rows = await db
      .select()
      .from(passwordResetRequests)
      .where(eq(passwordResetRequests.id, requestId))
      .limit(1);
    const reqRow = rows[0];
    if (!reqRow) {
      throw new RepositoryError(404, 'Permintaan reset kata sandi tidak ditemukan.');
    }
    if (reqRow.status !== 'pending') {
      throw new RepositoryError(400, 'Permintaan reset kata sandi sudah diproses.');
    }

    const userRows = await db.select().from(users).where(eq(users.id, reqRow.userId)).limit(1);
    const targetUser = userRows[0];
    if (reqRow.userId === 'adm-1' && actor.id !== 'adm-1') {
      throw new RepositoryError(
        403,
        'Reset kata sandi administrator utama hanya dapat diproses oleh administrator utama sendiri.'
      );
    }
    if (targetUser && actor.id !== targetUser.id) {
      assertPermissionsSubset(
        actorPerms,
        await effectivePermissionsOfUserRow(targetUser),
        'Anda tidak dapat memproses reset kata sandi pengguna dengan hak akses melebihi Anda.'
      );
    }
    const wib = getWibTimeParts();
    const resolvedAt = `${wib.dateIso} ${wib.hmFormatted}`;

    if (action === 'reject') {
      await db
        .update(passwordResetRequests)
        .set({
          status: 'rejected',
          tokenHash: null,
          resolvedBy: actor.id,
          resolvedAt,
        })
        .where(eq(passwordResetRequests.id, requestId));

      await insertAuditLog(
        actor,
        'Tolak Reset Kata Sandi',
        targetUser?.name ?? reqRow.email,
        'Permintaan reset ditolak administrator'
      );

      broadcastAdminRealtimeEvent({
        type: 'password_reset_updated',
        requestId: reqRow.id,
        status: 'rejected',
        timestampMs: Date.now(),
      });

      return {
        request: {
          id: reqRow.id,
          userId: reqRow.userId,
          userName: targetUser?.name ?? reqRow.email,
          email: reqRow.email,
          role: (targetUser?.role ?? 'siswa') as UserRole,
          status: 'rejected',
          createdAt: reqRow.createdAt,
          resolvedAt,
        },
      };
    }

    const oneTimeCode = generateOneTimeResetCode();
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

    await db
      .update(passwordResetRequests)
      .set({
        status: 'approved',
        tokenHash: hashResetCode(oneTimeCode),
        attempts: 0,
        expiresAt,
        resolvedBy: actor.id,
        resolvedAt,
      })
      .where(eq(passwordResetRequests.id, requestId));

    await insertAuditLog(
      actor,
      'Terbitkan Kode Reset Kata Sandi',
      targetUser?.name ?? reqRow.email,
      'Kode sekali pakai berlaku 30 menit'
    );

    broadcastAdminRealtimeEvent({
      type: 'password_reset_updated',
      requestId: reqRow.id,
      status: 'approved',
      timestampMs: Date.now(),
    });

    return {
      oneTimeCode,
      request: {
        id: reqRow.id,
        userId: reqRow.userId,
        userName: targetUser?.name ?? reqRow.email,
        email: reqRow.email,
        role: (targetUser?.role ?? 'siswa') as UserRole,
        status: 'approved',
        createdAt: reqRow.createdAt,
        expiresAt,
        resolvedAt,
      },
    };
  } catch (error) {
    throw wrapDbError('adminResolvePasswordReset', error);
  }
}

/**
 * Atomically records a failed OTP/code attempt in the database (shared
 * across serverless instances) and locks the request at the attempt cap.
 * Returns true when the request has just been locked.
 */
async function registerPasswordResetFailure(requestId: string): Promise<boolean> {
  const rows = await db
    .update(passwordResetRequests)
    .set({ attempts: sql`${passwordResetRequests.attempts} + 1` })
    .where(eq(passwordResetRequests.id, requestId))
    .returning({ attempts: passwordResetRequests.attempts });
  const attempts = rows[0]?.attempts ?? PASSWORD_RESET_OTP_MAX_ATTEMPTS;
  if (attempts >= PASSWORD_RESET_OTP_MAX_ATTEMPTS) {
    const wib = getWibTimeParts();
    await db
      .update(passwordResetRequests)
      .set({
        status: 'rejected',
        tokenHash: null,
        resolvedAt: `${wib.dateIso} ${wib.hmFormatted}`,
      })
      .where(eq(passwordResetRequests.id, requestId));
    return true;
  }
  return false;
}

export async function verifyPasswordResetOtp(
  identifier: string,
  code: string
): Promise<{ ok: true; resetToken: string; expiresInSeconds: number; message: string }> {
  try {
    await ensureExtendedSchema();
    const trimmed = identifier.trim();
    const lower = trimmed.toLowerCase();
    const trimmedCode = code.trim();
    if (!trimmed || !trimmedCode) {
      throw new RepositoryError(400, 'Email/NIS dan kode verifikasi wajib diisi.');
    }

    const matched = await db
      .select()
      .from(users)
      .where(or(sql`lower(${users.email}) = ${lower}`, eq(users.nis, trimmed)))
      .limit(1);
    const targetUser = matched[0];
    if (!targetUser) {
      throw new RepositoryError(400, 'Kode verifikasi tidak valid atau sudah kedaluwarsa.');
    }
    if (!targetUser.active) {
      throw new RepositoryError(403, 'Akun Anda sedang dinonaktifkan oleh administrator.');
    }

    const reqRows = await db
      .select()
      .from(passwordResetRequests)
      .where(
        sql`${passwordResetRequests.userId} = ${targetUser.id} AND ${passwordResetRequests.status} = 'approved'`
      )
      .orderBy(desc(passwordResetRequests.createdAt))
      .limit(1);
    const activeReq = reqRows[0];
    if (!activeReq || !activeReq.tokenHash || !activeReq.expiresAt) {
      throw new RepositoryError(400, 'Belum ada kode verifikasi aktif untuk akun ini.');
    }

    const nowMs = Date.now();
    if (nowMs > new Date(activeReq.expiresAt).getTime()) {
      const wib = getWibTimeParts();
      await db
        .update(passwordResetRequests)
        .set({
          status: 'rejected',
          tokenHash: null,
          resolvedAt: `${wib.dateIso} ${wib.hmFormatted}`,
        })
        .where(eq(passwordResetRequests.id, activeReq.id));
      throw new RepositoryError(
        400,
        'Kode verifikasi telah kedaluwarsa. Silakan ajukan permintaan baru.'
      );
    }

    if ((activeReq.attempts ?? 0) >= PASSWORD_RESET_OTP_MAX_ATTEMPTS) {
      throw new RepositoryError(
        400,
        'Terlalu banyak percobaan kode verifikasi. Silakan ajukan permintaan reset baru.'
      );
    }

    if (!verifyResetCode(trimmedCode, activeReq.tokenHash)) {
      const locked = await registerPasswordResetFailure(activeReq.id);
      throw new RepositoryError(
        400,
        locked
          ? 'Terlalu banyak percobaan kode verifikasi. Silakan ajukan permintaan reset baru.'
          : 'Kode verifikasi tidak valid. Silakan coba lagi.'
      );
    }

    const expiresInMs = new Date(activeReq.expiresAt).getTime() - nowMs;
    const tokenTtlMs = Math.min(
      PASSWORD_RESET_VERIFY_TOKEN_TTL_MS,
      Math.max(30_000, expiresInMs)
    );
    const resetToken = createPasswordResetVerificationToken(
      { requestId: activeReq.id, userId: targetUser.id },
      tokenTtlMs
    );

    return {
      ok: true,
      resetToken,
      expiresInSeconds: Math.ceil(tokenTtlMs / 1000),
      message: 'Kode verifikasi berhasil. Lanjutkan untuk membuat kata sandi baru.',
    };
  } catch (error) {
    throw wrapDbError('verifyPasswordResetOtp', error);
  }
}

export async function confirmPasswordReset(
  identifier: string,
  code: string,
  newPassword: string,
  resetToken = ''
): Promise<{ ok: true; message: string }> {
  try {
    await ensureExtendedSchema();
    const trimmed = identifier.trim();
    const lower = trimmed.toLowerCase();
    const trimmedToken = resetToken.trim();
    if (!trimmed || !code.trim()) {
      throw new RepositoryError(400, 'Email/NIS dan kode reset wajib diisi.');
    }
    if (newPassword.length < 8) {
      throw new RepositoryError(400, 'Kata sandi baru minimal 8 karakter.');
    }

    const matched = await db
      .select()
      .from(users)
      .where(or(sql`lower(${users.email}) = ${lower}`, eq(users.nis, trimmed)))
      .limit(1);
    const targetUser = matched[0];
    if (!targetUser) {
      throw new RepositoryError(400, 'Kode reset tidak valid atau sudah kedaluwarsa.');
    }
    if (!targetUser.active) {
      throw new RepositoryError(403, 'Akun Anda sedang dinonaktifkan oleh administrator.');
    }

    const verifiedToken = trimmedToken
      ? verifyPasswordResetVerificationToken(trimmedToken)
      : null;
    if (trimmedToken && !verifiedToken) {
      throw new RepositoryError(
        400,
        'Sesi verifikasi kode telah berakhir. Silakan verifikasi kode kembali.'
      );
    }
    if (verifiedToken && verifiedToken.userId !== targetUser.id) {
      throw new RepositoryError(
        400,
        'Token verifikasi tidak sesuai dengan akun ini. Silakan verifikasi ulang.'
      );
    }

    let activeReq: typeof passwordResetRequests.$inferSelect | undefined;
    if (verifiedToken) {
      const tokenRows = await db
        .select()
        .from(passwordResetRequests)
        .where(eq(passwordResetRequests.id, verifiedToken.requestId))
        .limit(1);
      const candidate = tokenRows[0];
      if (
        !candidate ||
        candidate.userId !== targetUser.id ||
        candidate.status !== 'approved' ||
        !candidate.tokenHash ||
        !candidate.expiresAt
      ) {
        throw new RepositoryError(
          400,
          'Sesi verifikasi kode tidak berlaku lagi. Silakan verifikasi kode kembali.'
        );
      }
      activeReq = candidate;
    } else {
      const reqRows = await db
        .select()
        .from(passwordResetRequests)
        .where(
          sql`${passwordResetRequests.userId} = ${targetUser.id} AND ${passwordResetRequests.status} = 'approved'`
        )
        .orderBy(desc(passwordResetRequests.createdAt))
        .limit(1);
      activeReq = reqRows[0];
      if (!activeReq || !activeReq.tokenHash || !activeReq.expiresAt) {
        throw new RepositoryError(400, 'Belum ada kode reset aktif untuk akun ini.');
      }
    }

    const activeRequest = activeReq;
    if (!activeRequest || !activeRequest.tokenHash || !activeRequest.expiresAt) {
      throw new RepositoryError(400, 'Belum ada kode reset aktif untuk akun ini.');
    }

    if (Date.now() > new Date(activeRequest.expiresAt).getTime()) {
      await db
        .update(passwordResetRequests)
        .set({ status: 'rejected', tokenHash: null })
        .where(eq(passwordResetRequests.id, activeRequest.id));
        throw new RepositoryError(400, 'Kode reset telah kedaluwarsa. Silakan ajukan permintaan baru.');
    }
    if ((activeRequest.attempts ?? 0) >= PASSWORD_RESET_OTP_MAX_ATTEMPTS) {
      throw new RepositoryError(
        400,
        'Terlalu banyak percobaan kode reset. Silakan ajukan permintaan reset baru.'
      );
    }
    if (!verifyResetCode(code, activeRequest.tokenHash)) {
      const locked = await registerPasswordResetFailure(activeRequest.id);
      throw new RepositoryError(
        400,
        locked
          ? 'Terlalu banyak percobaan kode reset. Silakan ajukan permintaan reset baru.'
          : 'Kode reset tidak sesuai. Periksa kembali kode yang Anda terima.'
      );
    }

    const wib = getWibTimeParts();
    const completedAt = `${wib.dateIso} ${wib.hmFormatted}`;

    await db.transaction(async (tx) => {
      const consumed = await tx
        .update(passwordResetRequests)
        .set({ status: 'completed', tokenHash: null, resolvedAt: completedAt })
        .where(
          sql`${passwordResetRequests.id} = ${activeRequest.id} AND ${passwordResetRequests.status} = 'approved'`
        )
        .returning({ id: passwordResetRequests.id });
      if (consumed.length === 0) {
        throw new RepositoryError(
          400,
          'Kode reset sudah digunakan atau tidak berlaku lagi. Silakan ajukan permintaan baru.'
        );
      }
      await tx
        .update(users)
        .set({
          passwordHash: hashPassword(newPassword),
          tokenVersion: sql`${users.tokenVersion} + 1`,
        })
        .where(eq(users.id, targetUser.id));
    });


    await insertAuditLog(
      toPublicUser(targetUser),
      'Reset Kata Sandi Mandiri',
      targetUser.name,
      'Kata sandi diperbarui menggunakan kode reset sekali pakai'
    );

    broadcastAdminRealtimeEvent({
      type: 'password_reset_updated',
      requestId: activeRequest.id,
      status: 'completed',
      timestampMs: Date.now(),
    });

    return {
      ok: true,
      message: 'Kata sandi berhasil diperbarui. Silakan masuk dengan kata sandi baru Anda.',
    };
  } catch (error) {
    throw wrapDbError('confirmPasswordReset', error);
  }
}

// Managed Unit QR Code Generator & Log (Admin & Pembimbing)
function mapUnitQrTokenRow(
  row: typeof unitQrTokens.$inferSelect,
  unitMap: Map<string, PklLocation>
): UnitQrTokenItem {
  const unit = unitMap.get(row.workUnitId);
  const createdIso =
    row.createdAt instanceof Date
      ? row.createdAt.toISOString()
      : typeof row.createdAt === 'string'
      ? row.createdAt
      : new Date().toISOString();

  return {
    id: row.id,
    workUnitId: row.workUnitId,
    workUnitName: unit?.name ?? row.workUnitId,
    workUnitBarcode: unit?.barcodeCode ?? '-',
    token: row.token,
    label: row.label,
    durationMode: (isValidDurationMode(row.durationMode)
      ? row.durationMode
      : 'today') as QrDurationMode,
    expiresAt: row.expiresAt ?? null,
    isActive: row.isActive,
    computedStatus: computeQrTokenStatus({
      isActive: row.isActive,
      expiresAt: row.expiresAt ?? null,
    }),
    status: computeQrTokenStatus({
      isActive: row.isActive,
      expiresAt: row.expiresAt ?? null,
    }),
    createdById: row.createdById,
    createdByName: row.createdByName,
    createdByRole: row.createdByRole === 'admin' ? 'admin' : 'pembimbing',
    revokedByName: row.revokedByName ?? null,
    createdAt: createdIso,
  };
}

async function getAuthorizedUnitsForQr(actor: User): Promise<{
  allUnits: PklLocation[];
  allowedUnits: PklLocation[];
}> {
  if (actor.role !== 'admin' && actor.role !== 'pembimbing') {
    throw new RepositoryError(
      403,
      'Hanya Admin dan Pembimbing yang dapat mengakses Generator QR Unit Kerja.'
    );
  }
  await assertActorPermission(actor, 'pembimbing-qr');
  const [allUnitsRaw, allUsersRaw, allPlacementsRaw] = await Promise.all([
    db.select().from(workUnits),
    actor.role === 'pembimbing' ? db.select().from(users) : Promise.resolve([]),
    actor.role === 'pembimbing' ? db.select().from(placements) : Promise.resolve([]),
  ]);
  const allUnits = allUnitsRaw as PklLocation[];
  const allowedUnits = resolveAllowedQrWorkUnits(
    actor,
    allUnits,
    allUsersRaw.map((u) => ({
      role: u.role as UserRole,
      active: u.active,
      pembimbingId: u.pembimbingId ?? undefined,
      locationId: u.locationId ?? undefined,
    })),
    allPlacementsRaw.map((p) => ({
      pembimbingId: p.pembimbingId,
      locationId: p.locationId,
      active: p.active,
    }))
  );
  return { allUnits, allowedUnits };
}

export async function getUnitQrDataForUser(
  actor: User
): Promise<{ units: PklLocation[]; tokens: UnitQrTokenItem[] }> {
  try {
    await ensureDatabaseSeeded();
    const { allUnits, allowedUnits } = await getAuthorizedUnitsForQr(actor);
    const unitMap = new Map(allUnits.map((u) => [u.id, u]));
    const allowedIds = allowedUnits.map((u) => u.id);

    let rows: Array<typeof unitQrTokens.$inferSelect> = [];
    if (actor.role === 'admin') {
      rows = await db
        .select()
        .from(unitQrTokens)
        .orderBy(desc(unitQrTokens.createdAt))
        .limit(120);
    } else if (allowedIds.length > 0) {
      rows = await db
        .select()
        .from(unitQrTokens)
        .where(
          or(
            inArray(unitQrTokens.workUnitId, allowedIds),
            eq(unitQrTokens.createdById, actor.id)
          )
        )
        .orderBy(desc(unitQrTokens.createdAt))
        .limit(120);
    } else {
      rows = await db
        .select()
        .from(unitQrTokens)
        .where(eq(unitQrTokens.createdById, actor.id))
        .orderBy(desc(unitQrTokens.createdAt))
        .limit(120);
    }

    return {
      units: allowedUnits,
      tokens: rows.map((row) => mapUnitQrTokenRow(row, unitMap)),
    };
  } catch (error) {
    throw wrapDbError('getUnitQrDataForUser', error);
  }
}

export async function getUnitQrPayloadForUser(
  actor: User,
  tokenId: string
): Promise<{
  payload: string;
  windowIndex: number;
  expiresAtMs: number;
  remainingSeconds: number;
  windowSeconds: number;
}> {
  try {
    await ensureDatabaseSeeded();
    const { allUnits, allowedUnits } = await getAuthorizedUnitsForQr(actor);
    const rows = await db
      .select()
      .from(unitQrTokens)
      .where(eq(unitQrTokens.id, tokenId))
      .limit(1);
    const tokenRow = rows[0];
    if (!tokenRow) {
      throw new RepositoryError(404, 'Data QR Code tidak ditemukan.');
    }
    if (
      actor.role !== 'admin' &&
      !allowedUnits.some((u) => u.id === tokenRow.workUnitId) &&
      tokenRow.createdById !== actor.id
    ) {
      throw new RepositoryError(403, 'Anda tidak memiliki izin memuat QR unit kerja ini.');
    }
    if (tokenRow.durationMode !== 'dynamic_45s') {
      throw new RepositoryError(400, 'Payload berputar hanya untuk QR mode dinamis 10 menit.');
    }
    if (!tokenRow.isActive) {
      throw new RepositoryError(400, 'Sesi QR dinamis sudah dicabut.');
    }
    const sessionCreatedMs =
      tokenRow.createdAt instanceof Date
        ? tokenRow.createdAt.getTime()
        : new Date(tokenRow.createdAt ?? '').getTime();
    const sessionExpiryMs = tokenRow.expiresAt
      ? new Date(tokenRow.expiresAt).getTime()
      : Number.isFinite(sessionCreatedMs)
      ? sessionCreatedMs + 24 * 60 * 60 * 1000
      : null;
    if (sessionExpiryMs !== null && Date.now() > sessionExpiryMs) {
      throw new RepositoryError(400, 'Sesi QR dinamis sudah kedaluwarsa. Terbitkan QR baru.');
    }
    const unit = allUnits.find((u) => u.id === tokenRow.workUnitId);
    const parsed = parseManagedUnitQrPayload(tokenRow.token);
    if (!unit || !parsed.nonce) {
      throw new RepositoryError(400, 'Sesi QR dinamis tidak valid. Terbitkan QR baru.');
    }
    return generateManagedDynamicQrPayload(unit.barcodeCode, parsed.nonce);
  } catch (error) {
    throw wrapDbError('getUnitQrPayloadForUser', error);
  }
}

export async function generateUnitQrForUser(
  actor: User,
  input: {
    workUnitId: string;
    label?: string;
    durationMode: QrDurationMode;
    deactivatePrevious?: boolean;
  }
): Promise<UnitQrTokenItem> {
  try {
    await ensureDatabaseSeeded();
    const { allUnits, allowedUnits } = await getAuthorizedUnitsForQr(actor);

    if (!isValidDurationMode(input.durationMode)) {
      throw new RepositoryError(400, 'Masa berlaku QR tidak valid.');
    }

    const targetUnit = allowedUnits.find((u) => u.id === input.workUnitId);
    if (!targetUnit) {
      const exists = allUnits.some((u) => u.id === input.workUnitId);
      if (!exists) {
        throw new RepositoryError(404, 'Unit kerja tidak ditemukan.');
      }
      throw new RepositoryError(
        403,
        'Anda tidak memiliki izin untuk membuat QR pada unit kerja tersebut.'
      );
    }

    const cleanLabel =
      typeof input.label === 'string' && input.label.trim().length > 0
        ? input.label.trim().slice(0, 120)
        : buildDefaultQrLabel(targetUnit.name);

    const tokenValue = generateSignedUnitQrToken(targetUnit.barcodeCode, input.durationMode);
    const expiresAt = computeQrExpiresAt(input.durationMode);
    const id = `uqr-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`;
    const creatorRole: 'admin' | 'pembimbing' =
      actor.role === 'admin' ? 'admin' : 'pembimbing';

    const inserted = await db.transaction(async (tx) => {
      if (input.deactivatePrevious) {
        await tx
          .update(unitQrTokens)
          .set({
            isActive: false,
            revokedByName: actor.name,
          })
          .where(
            sql`${unitQrTokens.workUnitId} = ${targetUnit.id} AND ${unitQrTokens.isActive} = true`
          );
      }

      const rows = await tx
        .insert(unitQrTokens)
        .values({
          id,
          workUnitId: targetUnit.id,
          token: tokenValue,
          label: cleanLabel,
          durationMode: input.durationMode,
          expiresAt,
          isActive: true,
          createdById: actor.id,
          createdByName: actor.name,
          createdByRole: creatorRole,
          revokedByName: null,
        })
        .returning();
      return rows[0];
    });

    await insertAuditLog(
      actor,
      'Generate QR Unit Kerja',
      targetUnit.name,
      `Label: ${cleanLabel} · Mode: ${QR_DURATION_LABELS[input.durationMode]}${
        input.deactivatePrevious ? ' (QR lama dinonaktifkan)' : ''
      }`
    );

    const unitMap = new Map(allUnits.map((u) => [u.id, u]));
    return mapUnitQrTokenRow(inserted, unitMap);
  } catch (error) {
    throw wrapDbError('generateUnitQrForUser', error);
  }
}

export async function revokeUnitQrForUser(
  actor: User,
  tokenId: string
): Promise<UnitQrTokenItem> {
  try {
    await ensureDatabaseSeeded();
    const { allUnits, allowedUnits } = await getAuthorizedUnitsForQr(actor);
    const allowedIds = new Set(allowedUnits.map((u) => u.id));

    const existingRows = await db
      .select()
      .from(unitQrTokens)
      .where(eq(unitQrTokens.id, tokenId))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) {
      throw new RepositoryError(404, 'Data QR Code tidak ditemukan.');
    }

    if (
      actor.role !== 'admin' &&
      !allowedIds.has(existing.workUnitId) &&
      existing.createdById !== actor.id
    ) {
      throw new RepositoryError(403, 'Anda tidak memiliki izin mencabut QR unit kerja ini.');
    }

    const updatedRows = await db
      .update(unitQrTokens)
      .set({
        isActive: false,
        revokedByName: actor.name,
      })
      .where(eq(unitQrTokens.id, tokenId))
      .returning();

    const unitMap = new Map(allUnits.map((u) => [u.id, u]));
    const unitName = unitMap.get(existing.workUnitId)?.name ?? existing.workUnitId;

    await insertAuditLog(
      actor,
      'Cabut QR Unit Kerja',
      unitName,
      `QR "${existing.label}" dinonaktifkan oleh ${actor.name}`
    );

    return mapUnitQrTokenRow(updatedRows[0], unitMap);
  } catch (error) {
    throw wrapDbError('revokeUnitQrForUser', error);
  }
}


