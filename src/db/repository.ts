import { RepositoryError, mapDatabaseError, type SanitizedAdminUserInput } from "../utils/userPayload.js";
import { desc, eq, or, sql } from 'drizzle-orm';
import { db } from './index.js';
import {
  appSettings,
  attendanceRecords,
  auditLogs,
  cohorts,
  holidays,
  journals,
  leaveRequests,
  notifications,
  placements,
  roles,
  users,
  workUnits,
} from './schema.js';
import {
  INITIAL_COHORTS,
  INITIAL_HOLIDAYS,
  INITIAL_LOCATIONS,
  INITIAL_SETTINGS,
  createInitialAttendance,
  createInitialAuditLogs,
  createInitialJournals,
  createInitialLeaves,
  createInitialNotifications,
  createInitialPlacements,
  createInitialUsers,
} from '../data/mockData.js';
import { hashPassword, verifyPassword } from '../lib/security.js';
import {
  evaluateCheckInStatus,
  getWibTimeParts,
  validateScannedUnitBarcode,
} from '../utils/attendanceLogic.js';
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
  Holiday,
  JournalEntry,
  LeaveRequest,
  PermissionKey,
  PermissionOverrides,
  Placement,
  PklLocation,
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

let seedPromise: Promise<void> | null = null;

export async function ensureDatabaseSeeded(): Promise<void> {
  if (seedPromise) {
    return seedPromise;
  }
  seedPromise = (async () => {
    try {
      await ensureRolesSeeded();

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

export async function authenticateWithCredentials(
  identifier: string,
  plainPassword: string
): Promise<{ ok: true; user: User } | { ok: false; error: string }> {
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
      return { ok: false, error: 'Email/NIM atau kata sandi tidak sesuai.' };
    }
    if (!row.active) {
      return {
        ok: false,
        error: 'Akun Anda sedang dinonaktifkan. Hubungi administrator kampus.',
      };
    }
    return { ok: true, user: toPublicUser(row) };
  } catch (error) {
    throw wrapDbError('authenticateWithCredentials', error);
  }
}

export async function upsertFirebaseUser(input: {
  uid: string;
  email: string;
  name: string;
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
      const updated = await db
        .update(users)
        .set({ firebaseUid: input.uid })
        .where(eq(users.id, existingByEmail[0].id))
        .returning();
      return toPublicUser(updated[0]);
    }

    const fallbackId = `usr-fb-${input.uid.slice(0, 12)}`;
    const result = await db
      .insert(users)
      .values({
        id: fallbackId,
        firebaseUid: input.uid,
        name: input.name,
        email: cleanEmail || `${input.uid}@absenku.test`,
        role: 'siswa',
        phone: '-',
        active: true,
        cohortId: 'coh-1',
        pembimbingId: 'pem-1',
        locationId: 'unit-1',
        avatarInitials: makeInitials(input.name),
      })
      .onConflictDoUpdate({
        target: users.firebaseUid,
        set: {
          email: cleanEmail || `${input.uid}@absenku.test`,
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
    await db
      .update(users)
      .set({ passwordHash: hashPassword(newPassword) })
      .where(eq(users.id, userId));
    return { ok: true };
  } catch (error) {
    throw wrapDbError('changeUserPassword', error);
  }
}

export async function getBootstrapForUser(authUser: User) {
  try {
    const wib = getWibTimeParts();
    const allRoles = await getAllRoles();
    const effectivePerms = resolveEffectivePermissions(authUser, allRoles);
    const canAudit = authUser.role === 'admin' || effectivePerms.has('admin-audit');

    const [
      allLocations,
      allCohorts,
      allHolidays,
      settingsRows,
      allUsersRows,
      allPlacements,
      allAttendance,
      allJournals,
      allLeaves,
      userNotifications,
      allAuditLogs,
    ] = await Promise.all([
      db.select().from(workUnits),
      db.select().from(cohorts),
      db.select().from(holidays),
      db.select().from(appSettings).where(eq(appSettings.id, 1)).limit(1),
      db.select().from(users),
      db.select().from(placements),
      db.select().from(attendanceRecords),
      db.select().from(journals),
      db.select().from(leaveRequests),
      db.select().from(notifications).where(eq(notifications.userId, authUser.id)),
      canAudit
        ? db.select().from(auditLogs).orderBy(desc(auditLogs.timestamp))
        : Promise.resolve([]),
    ]);

    const settings: AppSettings = settingsRows[0]
      ? {
          allowManualAttendance: settingsRows[0].allowManualAttendance,
          defaultWorkStart: settingsRows[0].defaultWorkStart,
          defaultWorkEnd: settingsRows[0].defaultWorkEnd,
          defaultToleranceMinutes: settingsRows[0].defaultToleranceMinutes,
          maxAttachmentMb: settingsRows[0].maxAttachmentMb,
        }
      : INITIAL_SETTINGS;

    const publicUsers = allUsersRows.map(toPublicUser);
    const hasCampusWideDataAccess =
      authUser.role === 'admin' ||
      effectivePerms.has('admin-dasbor') ||
      effectivePerms.has('admin-pengguna') ||
      effectivePerms.has('admin-laporan') ||
      effectivePerms.has('admin-penempatan') ||
      effectivePerms.has('admin-backup') ||
      effectivePerms.has('admin-peran') ||
      effectivePerms.has('action.manage_roles');

    let scopedUsers: User[];
    let scopedAttendance: AttendanceRecord[];
    let scopedJournals: JournalEntry[];
    let scopedLeaves: LeaveRequest[];
    let scopedPlacements: Placement[];

    if (hasCampusWideDataAccess) {
      scopedUsers = publicUsers;
      scopedAttendance = allAttendance as AttendanceRecord[];
      scopedJournals = allJournals as JournalEntry[];
      scopedLeaves = allLeaves as LeaveRequest[];
      scopedPlacements = allPlacements;
    } else if (authUser.role === 'pembimbing' || effectivePerms.has('pembimbing-beranda')) {
      const assignedStudents = new Set(
        publicUsers
          .filter((u) => u.role === 'siswa' && u.pembimbingId === authUser.id)
          .map((u) => u.id)
      );
      scopedUsers = publicUsers.filter(
        (u) => u.id === authUser.id || u.role === 'pembimbing' || assignedStudents.has(u.id)
      );
      scopedAttendance = (allAttendance as AttendanceRecord[]).filter((a) =>
        assignedStudents.has(a.studentId)
      );
      scopedJournals = (allJournals as JournalEntry[]).filter(
        (j) => j.pembimbingId === authUser.id || assignedStudents.has(j.studentId)
      );
      scopedLeaves = (allLeaves as LeaveRequest[]).filter(
        (l) => l.pembimbingId === authUser.id || assignedStudents.has(l.studentId)
      );
      scopedPlacements = allPlacements.filter((p) => assignedStudents.has(p.studentId));
    } else {
      scopedUsers = publicUsers.filter(
        (u) => u.id === authUser.id || u.id === authUser.pembimbingId
      );
      scopedAttendance = (allAttendance as AttendanceRecord[]).filter(
        (a) => a.studentId === authUser.id
      );
      scopedJournals = (allJournals as JournalEntry[]).filter(
        (j) => j.studentId === authUser.id
      );
      scopedLeaves = (allLeaves as LeaveRequest[]).filter((l) => l.studentId === authUser.id);
      scopedPlacements = allPlacements.filter((p) => p.studentId === authUser.id);
    }

    const canManageRoles =
      effectivePerms.has('admin-peran') ||
      effectivePerms.has('action.manage_roles') ||
      effectivePerms.has('admin-pengguna') ||
      authUser.role === 'admin';

    return {
      todayIso: wib.dateIso,
      currentUser: authUser,
      roles: canManageRoles
        ? allRoles
        : allRoles.filter((r) => r.active || r.id === authUser.customRoleId),
      users: scopedUsers,
      locations: allLocations as PklLocation[],
      cohorts: allCohorts as Cohort[],
      placements: scopedPlacements,
      holidays: allHolidays as Holiday[],
      attendance: scopedAttendance.map((a) => ({
        ...a,
        checkInTime: a.checkInTime ?? undefined,
        checkOutTime: a.checkOutTime ?? undefined,
        scannedBarcode: a.scannedBarcode ?? undefined,
        checkOutBarcode: a.checkOutBarcode ?? undefined,
        isManual: a.isManual ?? undefined,
        manualReason: a.manualReason ?? undefined,
      })),
      journals: scopedJournals.map((j) => ({
        ...j,
        photoDataUrl: j.photoDataUrl ?? undefined,
        photoName: j.photoName ?? undefined,
        supervisorNote: j.supervisorNote ?? undefined,
        reviewedAt: j.reviewedAt ?? undefined,
      })),
      leaves: scopedLeaves.map((l) => ({
        ...l,
        attachmentName: l.attachmentName ?? undefined,
        attachmentSizeBytes: l.attachmentSizeBytes ?? undefined,
        attachmentPreviewUrl: l.attachmentPreviewUrl ?? undefined,
        supervisorNote: l.supervisorNote ?? undefined,
        reviewedAt: l.reviewedAt ?? undefined,
      })),
      notifications: userNotifications as AppNotification[],
      auditLogs: allAuditLogs as AuditLogEntry[],
      settings,
    };
  } catch (error) {
    throw wrapDbError('getBootstrapForUser', error);
  }
}

export async function recordCheckIn(
  authUser: User,
  params: { scannedBarcode?: string; isManual?: boolean; manualReason?: string }
): Promise<{ ok: boolean; message: string; record?: AttendanceRecord }> {
  try {
    const wib = getWibTimeParts();
    const allUnits = (await db.select().from(workUnits)) as PklLocation[];
    const settingsRows = await db.select().from(appSettings).where(eq(appSettings.id, 1)).limit(1);
    const settings = settingsRows[0] ?? INITIAL_SETTINGS;

    const todayRows = await db
      .select()
      .from(attendanceRecords)
      .where(
        sql`${attendanceRecords.studentId} = ${authUser.id} AND ${attendanceRecords.date} = ${wib.dateIso}`
      )
      .limit(1);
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
    } else {
      const validation = validateScannedUnitBarcode(params.scannedBarcode ?? '', unit, allUnits);
      if (!validation.valid) {
        return { ok: false, message: validation.reason ?? 'Barcode unit kerja tidak sesuai.' };
      }
      validatedCode = validation.scannedCode;
    }

    const workStart = unit?.workStart ?? settings.defaultWorkStart;
    const tolerance = unit?.toleranceMinutes ?? settings.defaultToleranceMinutes;
    const status = evaluateCheckInStatus(wib.hmFormatted, workStart, tolerance);

    const recordId = existing?.id ?? `att-${Date.now()}`;
    const payload = {
      id: recordId,
      studentId: authUser.id,
      locationId: authUser.locationId ?? 'unit-1',
      date: wib.dateIso,
      status,
      checkInTime: wib.hmFormatted,
      checkOutTime: existing?.checkOutTime ?? null,
      scannedBarcode: validatedCode ?? null,
      checkOutBarcode: existing?.checkOutBarcode ?? null,
      isManual: Boolean(params.isManual),
      manualReason: params.isManual ? params.manualReason!.trim() : null,
    };

    await db
      .insert(attendanceRecords)
      .values(payload)
      .onConflictDoUpdate({
        target: attendanceRecords.id,
        set: payload,
      });

    const statusText = status === 'hadir' ? 'Hadir tepat waktu' : 'Terlambat';
    const message = params.isManual
      ? `Absen masuk manual berhasil dicatat (${wib.hmFormatted} WIB · ${statusText}).`
      : `Scan barcode berhasil · Absen masuk ${wib.hmFormatted} WIB (${statusText}).`;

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
      },
    };
  } catch (error) {
    throw wrapDbError('recordCheckIn', error);
  }
}

export async function recordCheckOut(
  authUser: User,
  params: { scannedBarcode?: string; isManual?: boolean; manualReason?: string }
): Promise<{ ok: boolean; message: string; record?: AttendanceRecord }> {
  try {
    const wib = getWibTimeParts();
    const allUnits = (await db.select().from(workUnits)) as PklLocation[];
    const settingsRows = await db.select().from(appSettings).where(eq(appSettings.id, 1)).limit(1);
    const settings = settingsRows[0] ?? INITIAL_SETTINGS;

    const todayRows = await db
      .select()
      .from(attendanceRecords)
      .where(
        sql`${attendanceRecords.studentId} = ${authUser.id} AND ${attendanceRecords.date} = ${wib.dateIso}`
      )
      .limit(1);
    const existing = todayRows[0];

    if (!existing || !existing.checkInTime) {
      return { ok: false, message: 'Anda belum melakukan absen masuk hari ini.' };
    }
    if (existing.checkOutTime) {
      return { ok: false, message: 'Anda sudah melakukan absen pulang hari ini.' };
    }

    const unit = allUnits.find((u) => u.id === authUser.locationId);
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
    } else {
      const validation = validateScannedUnitBarcode(params.scannedBarcode ?? '', unit, allUnits);
      if (!validation.valid) {
        return { ok: false, message: validation.reason ?? 'Barcode unit kerja tidak sesuai.' };
      }
      validatedCode = validation.scannedCode;
    }

    const nextManualReason = params.manualReason
      ? `${existing.manualReason ? existing.manualReason + ' | ' : ''}Pulang: ${params.manualReason.trim()}`
      : existing.manualReason;

    const updated = await db
      .update(attendanceRecords)
      .set({
        checkOutTime: wib.hmFormatted,
        checkOutBarcode: params.isManual ? existing.checkOutBarcode : (validatedCode ?? null),
        isManual: Boolean(existing.isManual || params.isManual),
        manualReason: nextManualReason ?? null,
      })
      .where(eq(attendanceRecords.id, existing.id))
      .returning();

    const row = updated[0];
    const message = params.isManual
      ? `Absen pulang manual dicatat pukul ${wib.hmFormatted} WIB.`
      : `Scan barcode berhasil · Absen pulang pukul ${wib.hmFormatted} WIB.`;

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
          photoDataUrl: input.photoDataUrl ?? null,
          photoName: input.photoName ?? null,
          status: 'menunggu',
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

    const newJournal = {
      id: `jrn-${Date.now()}`,
      studentId: authUser.id,
      pembimbingId: authUser.pembimbingId ?? 'pem-1',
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
      userId: authUser.pembimbingId ?? 'pem-1',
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
    const newLeave = {
      id: `lve-${Date.now()}`,
      studentId: authUser.id,
      pembimbingId: authUser.pembimbingId ?? 'pem-1',
      type: input.type,
      startDate: input.startDate,
      endDate: input.endDate,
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
      userId: authUser.pembimbingId ?? 'pem-1',
      title: `Pengajuan ${input.type === 'sakit' ? 'Sakit' : 'Izin'} Baru`,
      message: `${authUser.name} mengajukan ${input.type} untuk tanggal ${input.startDate}.`,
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

export async function cancelStudentLeave(authUser: User, leaveId: string): Promise<void> {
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
    await db
      .update(leaveRequests)
      .set({ status: 'dibatalkan' })
      .where(eq(leaveRequests.id, leaveId));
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
): Promise<void> {
  try {
    const wib = getWibTimeParts();
    const rows = await db.select().from(journals).where(eq(journals.id, journalId)).limit(1);
    const target = rows[0];
    if (!target) throw new Error('Jurnal tidak ditemukan.');
    if (actor.role === 'pembimbing' && target.pembimbingId !== actor.id) {
      throw new Error('Anda tidak berwenang memverifikasi jurnal mahasiswa ini.');
    }

    await db
      .update(journals)
      .set({
        status: decision,
        supervisorNote: note?.trim() || target.supervisorNote,
        reviewedAt: `${wib.dateIso} ${wib.hmFormatted}`,
      })
      .where(eq(journals.id, journalId));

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
): Promise<void> {
  try {
    const wib = getWibTimeParts();
    const rows = await db
      .select()
      .from(leaveRequests)
      .where(eq(leaveRequests.id, leaveId))
      .limit(1);
    const target = rows[0];
    if (!target) throw new Error('Pengajuan izin tidak ditemukan.');
    if (actor.role === 'pembimbing' && target.pembimbingId !== actor.id) {
      throw new Error('Anda tidak berwenang memverifikasi pengajuan izin mahasiswa ini.');
    }

    await db
      .update(leaveRequests)
      .set({
        status: decision,
        supervisorNote: note?.trim() || target.supervisorNote,
        reviewedAt: `${wib.dateIso} ${wib.hmFormatted}`,
      })
      .where(eq(leaveRequests.id, leaveId));

    if (decision === 'disetujui') {
      const stuRows = await db
        .select()
        .from(users)
        .where(eq(users.id, target.studentId))
        .limit(1);
      const stu = stuRows[0];

      const existingAtt = await db
        .select()
        .from(attendanceRecords)
        .where(
          sql`${attendanceRecords.studentId} = ${target.studentId} AND ${attendanceRecords.date} = ${target.startDate}`
        )
        .limit(1);

      if (existingAtt[0]) {
        await db
          .update(attendanceRecords)
          .set({ status: target.type })
          .where(eq(attendanceRecords.id, existingAtt[0].id));
      } else {
        await db.insert(attendanceRecords).values({
          id: `att-${Date.now()}`,
          studentId: target.studentId,
          locationId: stu?.locationId ?? 'unit-1',
          date: target.startDate,
          status: target.type,
        });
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

export async function insertAuditLog(
  actor: Pick<User, 'name' | 'role'>,
  action: string,
  target: string,
  detail: string
): Promise<AuditLogEntry> {
  try {
    const wib = getWibTimeParts();
    const entry: AuditLogEntry = {
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      actorName: actor.name,
      actorRole: actor.role,
      action,
      target,
      detail,
      timestamp: `${wib.dateIso} ${wib.hmFormatted}`,
    };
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
    const userId = input.id && input.id.trim().length > 0 ? input.id.trim() : null;
    const normalizedEmail = input.email.trim().toLowerCase();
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
    const roleRows = await db.select({ id: roles.id }).from(roles).where(eq(roles.id, candidateRoleId)).limit(1);
    const resolvedCustomRoleId = roleRows[0] ? candidateRoleId : getDefaultRoleIdForBase(input.role);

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
      const updated = await db
        .update(users)
        .set(updateSet)
        .where(eq(users.id, userId))
        .returning();
      if (!updated[0]) {
        throw new RepositoryError(404, "Data pengguna tidak ditemukan.");
      }
      await insertAuditLog(actor, "Perbarui Pengguna", input.name, `Peran: ${input.role}`);
      return toPublicUser(updated[0]);
    }

    const newId = `usr-${Date.now()}`;
    const inserted = await db
      .insert(users)
      .values({
        id: newId,
        name: input.name.trim(),
        email: normalizedEmail,
        passwordHash: hashPassword(input.password?.trim() || "password"),
        role: input.role,
        customRoleId: resolvedCustomRoleId,
        permissionOverrides: "permissionOverrides" in input ? (input.permissionOverrides ?? null) : null,
        nis: isSiswa ? (input.nis?.trim() || null) : null,
        kelas: isSiswa ? (input.kelas?.trim() || null) : null,
        jurusan: input.jurusan?.trim() || null,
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
    const defaultHash = hashPassword('password');
    const values = rows.map((r, i) => ({
      id: `usr-imp-${Date.now()}-${i}`,
      name: r.name,
      email: r.email.trim().toLowerCase(),
      passwordHash: defaultHash,
      role: r.role,
      nis: r.role === 'siswa' ? (r.nis ?? null) : null,
      kelas: r.role === 'siswa' ? r.kelas || 'XII RPL 1' : null,
      jurusan: r.role === 'siswa' ? 'Rekayasa Perangkat Lunak' : null,
      schoolOrigin: r.role === 'siswa' ? r.schoolOrigin || 'SMK Mitra UMB' : null,
      studentInfo: r.role === 'siswa' ? (r.studentInfo ?? null) : null,
      phone: r.phone,
      active: true,
      cohortId: r.role === 'siswa' ? 'coh-1' : null,
      pembimbingId: r.role === 'siswa' ? 'pem-1' : null,
      locationId: r.role === 'siswa' ? 'unit-1' : null,
      avatarInitials: makeInitials(r.name),
    }));
    const inserted = await db.insert(users).values(values).returning();
    await insertAuditLog(
      actor,
      'Impor CSV Pengguna',
      `${inserted.length} pengguna`,
      'Impor massal valid'
    );
    return inserted.map(toPublicUser);
  } catch (error) {
    throw wrapDbError('adminImportUsersBatch', error);
  }
}

export async function adminToggleUserActive(actor: User, userId: string): Promise<void> {
  try {
    const rows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    const target = rows[0];
    if (!target) return;
    await db.update(users).set({ active: !target.active }).where(eq(users.id, userId));
    await insertAuditLog(
      actor,
      target.active ? 'Nonaktifkan Pengguna' : 'Aktifkan Pengguna',
      target.name,
      `Status diubah menjadi ${target.active ? 'Nonaktif' : 'Aktif'}`
    );
  } catch (error) {
    throw wrapDbError('adminToggleUserActive', error);
  }
}

export async function adminDeleteUser(actor: User, userId: string): Promise<void> {
  try {
    const rows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    const target = rows[0];
    if (!target) return;
    await db.delete(placements).where(eq(placements.studentId, userId));
    await db.delete(users).where(eq(users.id, userId));
    await insertAuditLog(actor, 'Hapus Pengguna', target.name, `Email: ${target.email}`);
  } catch (error) {
    throw wrapDbError('adminDeleteUser', error);
  }
}

export async function adminSaveLocation(
  actor: User,
  input: Omit<PklLocation, 'id'> & { id?: string }
): Promise<PklLocation> {
  try {
    if (input.id) {
      const updated = await db
        .update(workUnits)
        .set({ ...input })
        .where(eq(workUnits.id, input.id))
        .returning();
      await insertAuditLog(
        actor,
        'Perbarui Unit Kerja',
        input.name,
        `Kode barcode ${input.barcodeCode}`
      );
      return updated[0] as PklLocation;
    }
    const newLoc: PklLocation = { ...input, id: `unit-${Date.now()}` };
    const inserted = await db.insert(workUnits).values(newLoc).returning();
    await insertAuditLog(actor, 'Tambah Unit Kerja', newLoc.name, `Barcode ${newLoc.barcodeCode}`);
    return inserted[0] as PklLocation;
  } catch (error) {
    throw wrapDbError('adminSaveLocation', error);
  }
}

export async function adminToggleLocationActive(actor: User, locId: string): Promise<void> {
  try {
    const rows = await db.select().from(workUnits).where(eq(workUnits.id, locId)).limit(1);
    const target = rows[0];
    if (!target) return;
    await db.update(workUnits).set({ active: !target.active }).where(eq(workUnits.id, locId));
    await insertAuditLog(
      actor,
      target.active ? 'Nonaktifkan Unit Kerja' : 'Aktifkan Unit Kerja',
      target.name,
      'Status operasional unit kerja diperbarui'
    );
  } catch (error) {
    throw wrapDbError('adminToggleLocationActive', error);
  }
}

export async function adminDeleteLocation(actor: User, locId: string): Promise<void> {
  try {
    const rows = await db.select().from(workUnits).where(eq(workUnits.id, locId)).limit(1);
    const target = rows[0];
    if (!target) return;
    await db.delete(workUnits).where(eq(workUnits.id, locId));
    await insertAuditLog(actor, 'Hapus Unit Kerja', target.name, target.address);
  } catch (error) {
    throw wrapDbError('adminDeleteLocation', error);
  }
}

export async function adminSavePlacement(
  actor: User,
  input: Omit<Placement, 'id'> & { id?: string }
): Promise<Placement> {
  try {
    let saved: Placement;
    if (input.id) {
      const updated = await db
        .update(placements)
        .set({ ...input })
        .where(eq(placements.id, input.id))
        .returning();
      saved = updated[0];
    } else {
      const inserted = await db
        .insert(placements)
        .values({ ...input, id: `plc-${Date.now()}` })
        .returning();
      saved = inserted[0];
    }

    await db
      .update(users)
      .set({
        locationId: input.locationId,
        pembimbingId: input.pembimbingId,
        cohortId: input.cohortId,
      })
      .where(eq(users.id, input.studentId));

    const stuRows = await db.select().from(users).where(eq(users.id, input.studentId)).limit(1);
    const stuName = stuRows[0]?.name ?? input.studentId;
    await insertAuditLog(
      actor,
      input.id ? 'Perbarui Penempatan' : 'Tambah Penempatan',
      stuName,
      'Penempatan unit kerja kampus & pembimbing diperbarui'
    );
    return saved;
  } catch (error) {
    throw wrapDbError('adminSavePlacement', error);
  }
}

export async function adminTogglePlacementActive(plcId: string): Promise<void> {
  try {
    const rows = await db.select().from(placements).where(eq(placements.id, plcId)).limit(1);
    if (!rows[0]) return;
    await db
      .update(placements)
      .set({ active: !rows[0].active })
      .where(eq(placements.id, plcId));
  } catch (error) {
    throw wrapDbError('adminTogglePlacementActive', error);
  }
}

export async function adminDeletePlacement(actor: User, plcId: string): Promise<void> {
  try {
    await db.delete(placements).where(eq(placements.id, plcId));
    await insertAuditLog(actor, 'Hapus Penempatan', plcId, 'Penempatan unit kerja dihapus');
  } catch (error) {
    throw wrapDbError('adminDeletePlacement', error);
  }
}

export async function adminSaveCohort(
  actor: User,
  input: Omit<Cohort, 'id'> & { id?: string }
): Promise<Cohort> {
  try {
    if (input.id) {
      const updated = await db
        .update(cohorts)
        .set({ ...input })
        .where(eq(cohorts.id, input.id))
        .returning();
      await insertAuditLog(actor, 'Perbarui Angkatan', input.name, input.academicYear);
      return updated[0] as Cohort;
    }
    const inserted = await db
      .insert(cohorts)
      .values({ ...input, id: `coh-${Date.now()}` })
      .returning();
    await insertAuditLog(actor, 'Tambah Angkatan', input.name, input.academicYear);
    return inserted[0] as Cohort;
  } catch (error) {
    throw wrapDbError('adminSaveCohort', error);
  }
}

export async function adminToggleCohortStatus(actor: User, cohId: string): Promise<void> {
  try {
    const rows = await db.select().from(cohorts).where(eq(cohorts.id, cohId)).limit(1);
    const target = rows[0];
    if (!target) return;
    const nextStatus = target.status === 'aktif' ? 'arsip' : 'aktif';
    await db.update(cohorts).set({ status: nextStatus }).where(eq(cohorts.id, cohId));
    await insertAuditLog(
      actor,
      'Ubah Status Angkatan',
      target.name,
      `Menjadi ${nextStatus === 'aktif' ? 'Aktif' : 'Arsip'}`
    );
  } catch (error) {
    throw wrapDbError('adminToggleCohortStatus', error);
  }
}

export async function adminDeleteCohort(actor: User, cohId: string): Promise<void> {
  try {
    const rows = await db.select().from(cohorts).where(eq(cohorts.id, cohId)).limit(1);
    const target = rows[0];
    if (!target) return;
    await db.delete(cohorts).where(eq(cohorts.id, cohId));
    await insertAuditLog(actor, 'Hapus Angkatan', target.name, target.academicYear);
  } catch (error) {
    throw wrapDbError('adminDeleteCohort', error);
  }
}

export async function adminSaveHoliday(
  actor: User,
  input: Omit<Holiday, 'id'> & { id?: string }
): Promise<Holiday> {
  try {
    if (input.id) {
      const updated = await db
        .update(holidays)
        .set({ ...input })
        .where(eq(holidays.id, input.id))
        .returning();
      await insertAuditLog(actor, 'Perbarui Hari Libur', input.name, input.date);
      return updated[0] as Holiday;
    }
    const inserted = await db
      .insert(holidays)
      .values({ ...input, id: `hol-${Date.now()}` })
      .returning();
    await insertAuditLog(actor, 'Tambah Hari Libur', input.name, input.date);
    return inserted[0] as Holiday;
  } catch (error) {
    throw wrapDbError('adminSaveHoliday', error);
  }
}

export async function adminDeleteHoliday(actor: User, holId: string): Promise<void> {
  try {
    const rows = await db.select().from(holidays).where(eq(holidays.id, holId)).limit(1);
    const target = rows[0];
    if (!target) return;
    await db.delete(holidays).where(eq(holidays.id, holId));
    await insertAuditLog(actor, 'Hapus Hari Libur', target.name, target.date);
  } catch (error) {
    throw wrapDbError('adminDeleteHoliday', error);
  }
}

export async function adminUpdateSettings(actor: User, next: AppSettings): Promise<AppSettings> {
  try {
    await db
      .insert(appSettings)
      .values({ id: 1, ...next })
      .onConflictDoUpdate({
        target: appSettings.id,
        set: { ...next },
      });
    await insertAuditLog(
      actor,
      'Perbarui Pengaturan',
      'Sistem AbsenKu UMB',
      `Absen manual: ${next.allowManualAttendance ? 'Aktif' : 'Nonaktif'}, Jam masuk ${next.defaultWorkStart}`
    );
    return next;
  } catch (error) {
    throw wrapDbError('adminUpdateSettings', error);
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
    const rows = await db.select().from(roles).where(eq(roles.id, roleId)).limit(1);
    const target = rows[0];
    if (!target) {
      throw new Error('Peran tidak ditemukan.');
    }
    if (target.isSystem) {
      throw new Error('Peran bawaan sistem tidak dapat dinonaktifkan.');
    }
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

export async function adminDeleteRole(actor: User, roleId: string): Promise<void> {
  try {
    await ensureRolesSeeded();
    const rows = await db.select().from(roles).where(eq(roles.id, roleId)).limit(1);
    const target = rows[0];
    if (!target) {
      throw new Error('Peran tidak ditemukan.');
    }
    if (target.isSystem) {
      throw new Error('Peran bawaan sistem tidak dapat dihapus.');
    }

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
    const userRows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    const targetUser = userRows[0];
    if (!targetUser) {
      throw new Error('Pengguna tidak ditemukan.');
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
        throw new Error('Peran yang dipilih tidak ditemukan.');
      }
      if (targetUser.id === 'adm-1' && assignedRole.baseRole !== 'admin') {
        throw new Error('Administrator utama sistem tidak dapat diturunkan dari peran dasar Admin.');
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
