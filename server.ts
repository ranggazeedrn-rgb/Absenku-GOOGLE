import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createSessionToken } from './src/lib/security.js';
import { requireAuth, requirePermission, type AuthRequest } from './src/middleware/auth.js';
import type { PermissionKey } from './src/types/absenku.js';
import {
  adminDeleteCohort,
  adminDeleteHoliday,
  adminDeleteLocation,
  adminDeletePlacement,
  adminDeleteRole,
  adminDeleteUser,
  adminImportUsersBatch,
  adminSaveCohort,
  adminSaveHoliday,
  adminSaveLocation,
  adminSavePlacement,
  adminSaveRole,
  adminToggleCohortStatus,
  adminToggleLocationActive,
  adminTogglePlacementActive,
  adminToggleRoleActive,
  adminToggleUserActive,
  adminUpdateSettings,
  adminUpdateUserAccess,
  authenticateWithCredentials,
  cancelStudentLeave,
  changeUserPassword,
  createStudentLeave,
  getBootstrapForUser,
  insertAuditLog,
  markAllUserNotificationsRead,
  markUserNotificationRead,
  recordCheckIn,
  recordCheckOut,
  reviewStudentJournal,
  reviewStudentLeave,
  saveStudentJournal,
} from './src/db/repository.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '6mb' }));

// Health endpoint (does not probe DB at boot)
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Authentication routes
app.post('/api/auth/login', async (req, res) => {
  try {
    const identifier = typeof req.body?.identifier === 'string' ? req.body.identifier : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!identifier.trim() || !password) {
      res.status(400).json({ error: 'Masukkan email/NIM dan kata sandi.' });
      return;
    }

    const result = await authenticateWithCredentials(identifier, password);
    if (!result.ok) {
      res.status(401).json({ error: result.error });
      return;
    }

    const token = createSessionToken({ userId: result.user.id, role: result.user.role });
    const bootstrap = await getBootstrapForUser(result.user);
    res.json({ token, bootstrap });
  } catch (error) {
    console.error('Login route failed:', error);
    res.status(500).json({ error: 'Gagal memproses login. Silakan coba lagi.' });
  }
});

app.get('/api/bootstrap', requireAuth, async (req: AuthRequest, res) => {
  try {
    const bootstrap = await getBootstrapForUser(req.authUser!);
    res.json(bootstrap);
  } catch (error) {
    console.error('Bootstrap route failed:', error);
    res.status(500).json({ error: 'Gagal memuat data aplikasi.' });
  }
});

app.post('/api/auth/change-password', requireAuth, async (req: AuthRequest, res) => {
  try {
    const oldPassword = typeof req.body?.oldPassword === 'string' ? req.body.oldPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (!oldPassword || newPassword.length < 6) {
      res.status(400).json({ error: 'Kata sandi baru minimal 6 karakter.' });
      return;
    }
    const result = await changeUserPassword(req.authUser!.id, oldPassword, newPassword);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('Change password failed:', error);
    res.status(500).json({ error: 'Gagal memperbarui kata sandi.' });
  }
});

// Student attendance
app.post('/api/attendance/check-in', requireAuth, async (req: AuthRequest, res) => {
  try {
    const scannedBarcode =
      typeof req.body?.scannedBarcode === 'string' ? req.body.scannedBarcode : undefined;
    const isManual = Boolean(req.body?.isManual);
    const manualReason =
      typeof req.body?.manualReason === 'string' ? req.body.manualReason : undefined;

    const result = await recordCheckIn(req.authUser!, {
      scannedBarcode,
      isManual,
      manualReason,
    });
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  } catch (error) {
    console.error('Check-in route failed:', error);
    res.status(500).json({ ok: false, message: 'Gagal menyimpan absen masuk.' });
  }
});

app.post('/api/attendance/check-out', requireAuth, async (req: AuthRequest, res) => {
  try {
    const scannedBarcode =
      typeof req.body?.scannedBarcode === 'string' ? req.body.scannedBarcode : undefined;
    const isManual = Boolean(req.body?.isManual);
    const manualReason =
      typeof req.body?.manualReason === 'string' ? req.body.manualReason : undefined;

    const result = await recordCheckOut(req.authUser!, {
      scannedBarcode,
      isManual,
      manualReason,
    });
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  } catch (error) {
    console.error('Check-out route failed:', error);
    res.status(500).json({ ok: false, message: 'Gagal menyimpan absen pulang.' });
  }
});

// Journals
app.post('/api/journals', requireAuth, async (req: AuthRequest, res) => {
  try {
    const date = typeof req.body?.date === 'string' ? req.body.date : '';
    const activity = typeof req.body?.activity === 'string' ? req.body.activity : '';
    const description = typeof req.body?.description === 'string' ? req.body.description : '';
    const durationMinutes = Number(req.body?.durationMinutes);
    if (!date || !activity.trim() || !description.trim() || !Number.isFinite(durationMinutes) || durationMinutes <= 0) {
      res.status(400).json({ error: 'Data jurnal belum lengkap atau durasi tidak valid.' });
      return;
    }

    const saved = await saveStudentJournal(req.authUser!, {
      id: typeof req.body?.id === 'string' ? req.body.id : undefined,
      date,
      activity,
      description,
      durationMinutes: Math.round(durationMinutes),
      photoDataUrl: typeof req.body?.photoDataUrl === 'string' ? req.body.photoDataUrl : undefined,
      photoName: typeof req.body?.photoName === 'string' ? req.body.photoName : undefined,
    });
    res.json(saved);
  } catch (error) {
    console.error('Save journal failed:', error);
    res.status(400).json({
      error: error instanceof Error ? error.message : 'Gagal menyimpan jurnal.',
    });
  }
});

app.post(
  '/api/journals/:id/review',
  requireAuth,
  requirePermission('pembimbing-verifikasi', 'action.verify_submissions'),
  async (req: AuthRequest, res) => {
    try {
      const decision = req.body?.decision;
      const note = typeof req.body?.note === 'string' ? req.body.note : undefined;
      if (decision !== 'disetujui' && decision !== 'revisi') {
        res.status(400).json({ error: 'Keputusan verifikasi tidak valid.' });
        return;
      }
      if (decision === 'revisi' && (!note || !note.trim())) {
        res.status(400).json({ error: 'Catatan revisi wajib diisi.' });
        return;
      }
      await reviewStudentJournal(req.authUser!, String(req.params.id), decision, note);
      res.json({ ok: true });
    } catch (error) {
      console.error('Review journal failed:', error);
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Gagal memverifikasi jurnal.',
      });
    }
  }
);

// Leave requests
app.post('/api/leaves', requireAuth, async (req: AuthRequest, res) => {
  try {
    const type = req.body?.type;
    const startDate = typeof req.body?.startDate === 'string' ? req.body.startDate : '';
    const endDate = typeof req.body?.endDate === 'string' ? req.body.endDate : '';
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : '';

    if ((type !== 'izin' && type !== 'sakit') || !startDate || !endDate || !reason.trim()) {
      res.status(400).json({ error: 'Lengkapi formulir pengajuan izin/sakit.' });
      return;
    }

    const created = await createStudentLeave(req.authUser!, {
      type,
      startDate,
      endDate,
      reason,
      attachmentName:
        typeof req.body?.attachmentName === 'string' ? req.body.attachmentName : undefined,
      attachmentSizeBytes:
        typeof req.body?.attachmentSizeBytes === 'number'
          ? req.body.attachmentSizeBytes
          : undefined,
      attachmentPreviewUrl:
        typeof req.body?.attachmentPreviewUrl === 'string'
          ? req.body.attachmentPreviewUrl
          : undefined,
    });
    res.json({ leave: created });
  } catch (error) {
    console.error('Submit leave failed:', error);
    res.status(500).json({ error: 'Gagal mengirim pengajuan izin.' });
  }
});

app.post('/api/leaves/:id/cancel', requireAuth, async (req: AuthRequest, res) => {
  try {
    await cancelStudentLeave(req.authUser!, String(req.params.id));
    res.json({ ok: true });
  } catch (error) {
    console.error('Cancel leave failed:', error);
    res.status(400).json({
      error: error instanceof Error ? error.message : 'Gagal membatalkan izin.',
    });
  }
});

app.post(
  '/api/leaves/:id/review',
  requireAuth,
  requirePermission('pembimbing-verifikasi', 'action.verify_submissions'),
  async (req: AuthRequest, res) => {
    try {
      const decision = req.body?.decision;
      const note = typeof req.body?.note === 'string' ? req.body.note : undefined;
      if (decision !== 'disetujui' && decision !== 'ditolak') {
        res.status(400).json({ error: 'Keputusan izin tidak valid.' });
        return;
      }
      if (decision === 'ditolak' && (!note || !note.trim())) {
        res.status(400).json({ error: 'Alasan penolakan wajib diisi.' });
        return;
      }
      await reviewStudentLeave(req.authUser!, String(req.params.id), decision, note);
      res.json({ ok: true });
    } catch (error) {
      console.error('Review leave failed:', error);
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Gagal memverifikasi pengajuan izin.',
      });
    }
  }
);

// Notifications
app.post('/api/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
  try {
    await markAllUserNotificationsRead(req.authUser!.id);
    res.json({ ok: true });
  } catch (error) {
    console.error('Mark all notifications read failed:', error);
    res.status(500).json({ error: 'Gagal memperbarui notifikasi.' });
  }
});

app.post('/api/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
  try {
    await markUserNotificationRead(req.authUser!.id, String(req.params.id));
    res.json({ ok: true });
  } catch (error) {
    console.error('Mark notification read failed:', error);
    res.status(500).json({ error: 'Gagal memperbarui notifikasi.' });
  }
});

// Admin routes (enforced by granular RBAC permissions)
app.post(
  '/api/admin/users',
  requireAuth,
  requirePermission('admin-pengguna', 'action.manage_users'),
  async (req: AuthRequest, res) => {
    try {
      const body = req.body ?? {};
      if (typeof body.name !== 'string' || !body.name.trim() || typeof body.email !== 'string' || !body.email.trim()) {
        res.status(400).json({ error: 'Nama dan email pengguna wajib diisi.' });
        return;
      }
      if (body.role !== 'siswa' && body.role !== 'pembimbing' && body.role !== 'admin') {
        res.status(400).json({ error: 'Peran pengguna tidak valid.' });
        return;
      }
      const saved = await adminSaveUser(req.authUser!, {
        id: typeof body.id === 'string' ? body.id : undefined,
        name: body.name.trim(),
        email: body.email.trim(),
        password: typeof body.password === 'string' ? body.password : undefined,
        role: body.role,
        customRoleId: typeof body.customRoleId === 'string' ? body.customRoleId : undefined,
        nis: typeof body.nis === 'string' ? body.nis : undefined,
        kelas: typeof body.kelas === 'string' ? body.kelas : undefined,
        jurusan: typeof body.jurusan === 'string' ? body.jurusan : undefined,
        schoolOrigin: typeof body.schoolOrigin === 'string' ? body.schoolOrigin : undefined,
        studentInfo: typeof body.studentInfo === 'string' ? body.studentInfo : undefined,
        phone: typeof body.phone === 'string' ? body.phone : '-',
        active: body.active !== false,
        cohortId: typeof body.cohortId === 'string' ? body.cohortId : undefined,
        pembimbingId: typeof body.pembimbingId === 'string' ? body.pembimbingId : undefined,
        locationId: typeof body.locationId === 'string' ? body.locationId : undefined,
      });
      res.json({ user: saved });
    } catch (error) {
      console.error('Admin save user failed:', error);
      res.status(500).json({ error: 'Gagal menyimpan data pengguna.' });
    }
  }
);

app.post(
  '/api/admin/users/import',
  requireAuth,
  requirePermission('admin-pengguna', 'action.manage_users'),
  async (req: AuthRequest, res) => {
    try {
      const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
      if (rows.length === 0) {
        res.status(400).json({ error: 'Tidak ada baris pengguna yang dikirim.' });
        return;
      }
      const inserted = await adminImportUsersBatch(req.authUser!, rows);
      res.json({ users: inserted });
    } catch (error) {
      console.error('Admin import users failed:', error);
      res.status(500).json({ error: 'Gagal mengimpor pengguna.' });
    }
  }
);

app.post(
  '/api/admin/users/:id/toggle',
  requireAuth,
  requirePermission('admin-pengguna', 'action.manage_users'),
  async (req: AuthRequest, res) => {
    try {
      await adminToggleUserActive(req.authUser!, String(req.params.id));
      res.json({ ok: true });
    } catch (error) {
      console.error('Admin toggle user failed:', error);
      res.status(500).json({ error: 'Gagal mengubah status pengguna.' });
    }
  }
);

app.delete(
  '/api/admin/users/:id',
  requireAuth,
  requirePermission('admin-pengguna', 'action.manage_users'),
  async (req: AuthRequest, res) => {
    try {
      await adminDeleteUser(req.authUser!, String(req.params.id));
      res.json({ ok: true });
    } catch (error) {
      console.error('Admin delete user failed:', error);
      res.status(500).json({ error: 'Gagal menghapus pengguna.' });
    }
  }
);

app.put(
  '/api/admin/users/:id/access',
  requireAuth,
  requirePermission('admin-peran', 'action.manage_roles'),
  async (req: AuthRequest, res) => {
    try {
      const body = req.body ?? {};
      const customRoleId = typeof body.customRoleId === 'string' ? body.customRoleId : undefined;
      const overrides =
        body.permissionOverrides && typeof body.permissionOverrides === 'object'
          ? {
              grant: Array.isArray(body.permissionOverrides.grant)
                ? (body.permissionOverrides.grant as PermissionKey[])
                : [],
              revoke: Array.isArray(body.permissionOverrides.revoke)
                ? (body.permissionOverrides.revoke as PermissionKey[])
                : [],
            }
          : undefined;
      const updatedUser = await adminUpdateUserAccess(req.authUser!, String(req.params.id), {
        customRoleId,
        permissionOverrides: overrides,
      });
      res.json({ user: updatedUser });
    } catch (error) {
      console.error('Admin update user access failed:', error);
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Gagal memperbarui hak akses pengguna.',
      });
    }
  }
);

app.post(
  '/api/admin/roles',
  requireAuth,
  requirePermission('admin-peran', 'action.manage_roles'),
  async (req: AuthRequest, res) => {
    try {
      const body = req.body ?? {};
      const name = typeof body.name === 'string' ? body.name : '';
      const description = typeof body.description === 'string' ? body.description : '';
      const baseRole = body.baseRole;
      if (baseRole !== 'siswa' && baseRole !== 'pembimbing' && baseRole !== 'admin') {
        res.status(400).json({ error: 'Peran dasar tidak valid.' });
        return;
      }
      const permissions = Array.isArray(body.permissions)
        ? (body.permissions as PermissionKey[])
        : [];
      const saved = await adminSaveRole(req.authUser!, {
        id: typeof body.id === 'string' ? body.id : undefined,
        name,
        description,
        baseRole,
        permissions,
        active: body.active !== false,
      });
      res.json({ role: saved });
    } catch (error) {
      console.error('Admin save role failed:', error);
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Gagal menyimpan peran.',
      });
    }
  }
);

app.post(
  '/api/admin/roles/:id/toggle',
  requireAuth,
  requirePermission('admin-peran', 'action.manage_roles'),
  async (req: AuthRequest, res) => {
    try {
      const role = await adminToggleRoleActive(req.authUser!, String(req.params.id));
      res.json({ role });
    } catch (error) {
      console.error('Admin toggle role failed:', error);
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Gagal mengubah status peran.',
      });
    }
  }
);

app.delete(
  '/api/admin/roles/:id',
  requireAuth,
  requirePermission('admin-peran', 'action.manage_roles'),
  async (req: AuthRequest, res) => {
    try {
      await adminDeleteRole(req.authUser!, String(req.params.id));
      res.json({ ok: true });
    } catch (error) {
      console.error('Admin delete role failed:', error);
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Gagal menghapus peran.',
      });
    }
  }
);

app.post(
  '/api/admin/locations',
  requireAuth,
  requirePermission('admin-lokasi'),
  async (req: AuthRequest, res) => {
    try {
      const body = req.body ?? {};
      if (typeof body.name !== 'string' || !body.name.trim() || typeof body.barcodeCode !== 'string' || !body.barcodeCode.trim()) {
        res.status(400).json({ error: 'Nama unit kerja dan kode barcode wajib diisi.' });
        return;
      }
      const saved = await adminSaveLocation(req.authUser!, {
        id: typeof body.id === 'string' ? body.id : undefined,
        name: body.name.trim(),
        address: typeof body.address === 'string' ? body.address.trim() : '',
        barcodeCode: body.barcodeCode.trim(),
        lat: Number(body.lat ?? -7.3308),
        lng: Number(body.lng ?? 108.2236),
        radiusMeters: Number(body.radiusMeters ?? 100),
        workStart: typeof body.workStart === 'string' ? body.workStart : '08:00',
        workEnd: typeof body.workEnd === 'string' ? body.workEnd : '16:00',
        toleranceMinutes: Number(body.toleranceMinutes ?? 15),
        active: body.active !== false,
      });
      res.json({ location: saved });
    } catch (error) {
      console.error('Admin save location failed:', error);
      res.status(500).json({ error: 'Gagal menyimpan unit kerja.' });
    }
  }
);

app.post(
  '/api/admin/locations/:id/toggle',
  requireAuth,
  requirePermission('admin-lokasi'),
  async (req: AuthRequest, res) => {
    try {
      await adminToggleLocationActive(req.authUser!, String(req.params.id));
      res.json({ ok: true });
    } catch (error) {
      console.error('Admin toggle location failed:', error);
      res.status(500).json({ error: 'Gagal mengubah status unit kerja.' });
    }
  }
);

app.delete(
  '/api/admin/locations/:id',
  requireAuth,
  requirePermission('admin-lokasi'),
  async (req: AuthRequest, res) => {
    try {
      await adminDeleteLocation(req.authUser!, String(req.params.id));
      res.json({ ok: true });
    } catch (error) {
      console.error('Admin delete location failed:', error);
      res.status(500).json({ error: 'Gagal menghapus unit kerja.' });
    }
  }
);

app.post(
  '/api/admin/placements',
  requireAuth,
  requirePermission('admin-penempatan'),
  async (req: AuthRequest, res) => {
    try {
      const body = req.body ?? {};
      const saved = await adminSavePlacement(req.authUser!, {
        id: typeof body.id === 'string' ? body.id : undefined,
        studentId: String(body.studentId),
        locationId: String(body.locationId),
        pembimbingId: String(body.pembimbingId),
        cohortId: String(body.cohortId),
        startDate: String(body.startDate),
        endDate: String(body.endDate),
        active: body.active !== false,
      });
      res.json({ placement: saved });
    } catch (error) {
      console.error('Admin save placement failed:', error);
      res.status(500).json({ error: 'Gagal menyimpan penempatan.' });
    }
  }
);

app.post(
  '/api/admin/placements/:id/toggle',
  requireAuth,
  requirePermission('admin-penempatan'),
  async (req: AuthRequest, res) => {
    try {
      await adminTogglePlacementActive(String(req.params.id));
      res.json({ ok: true });
    } catch (error) {
      console.error('Admin toggle placement failed:', error);
      res.status(500).json({ error: 'Gagal mengubah status penempatan.' });
    }
  }
);

app.delete(
  '/api/admin/placements/:id',
  requireAuth,
  requirePermission('admin-penempatan'),
  async (req: AuthRequest, res) => {
    try {
      await adminDeletePlacement(req.authUser!, String(req.params.id));
      res.json({ ok: true });
    } catch (error) {
      console.error('Admin delete placement failed:', error);
      res.status(500).json({ error: 'Gagal menghapus penempatan.' });
    }
  }
);

app.post(
  '/api/admin/cohorts',
  requireAuth,
  requirePermission('admin-angkatan'),
  async (req: AuthRequest, res) => {
    try {
      const body = req.body ?? {};
      const saved = await adminSaveCohort(req.authUser!, {
        id: typeof body.id === 'string' ? body.id : undefined,
        name: String(body.name ?? ''),
        academicYear: String(body.academicYear ?? ''),
        startDate: String(body.startDate ?? ''),
        endDate: String(body.endDate ?? ''),
        status: body.status === 'arsip' ? 'arsip' : 'aktif',
      });
      res.json({ cohort: saved });
    } catch (error) {
      console.error('Admin save cohort failed:', error);
      res.status(500).json({ error: 'Gagal menyimpan angkatan.' });
    }
  }
);

app.post(
  '/api/admin/cohorts/:id/toggle',
  requireAuth,
  requirePermission('admin-angkatan'),
  async (req: AuthRequest, res) => {
    try {
      await adminToggleCohortStatus(req.authUser!, String(req.params.id));
      res.json({ ok: true });
    } catch (error) {
      console.error('Admin toggle cohort failed:', error);
      res.status(500).json({ error: 'Gagal mengubah status angkatan.' });
    }
  }
);

app.delete(
  '/api/admin/cohorts/:id',
  requireAuth,
  requirePermission('admin-angkatan'),
  async (req: AuthRequest, res) => {
    try {
      await adminDeleteCohort(req.authUser!, String(req.params.id));
      res.json({ ok: true });
    } catch (error) {
      console.error('Admin delete cohort failed:', error);
      res.status(500).json({ error: 'Gagal menghapus angkatan.' });
    }
  }
);

app.post(
  '/api/admin/holidays',
  requireAuth,
  requirePermission('admin-libur'),
  async (req: AuthRequest, res) => {
    try {
      const body = req.body ?? {};
      const saved = await adminSaveHoliday(req.authUser!, {
        id: typeof body.id === 'string' ? body.id : undefined,
        date: String(body.date ?? ''),
        name: String(body.name ?? ''),
        type: body.type === 'kampus' || body.type === 'unit' ? body.type : 'nasional',
      });
      res.json({ holiday: saved });
    } catch (error) {
      console.error('Admin save holiday failed:', error);
      res.status(500).json({ error: 'Gagal menyimpan hari libur.' });
    }
  }
);

app.delete(
  '/api/admin/holidays/:id',
  requireAuth,
  requirePermission('admin-libur'),
  async (req: AuthRequest, res) => {
    try {
      await adminDeleteHoliday(req.authUser!, String(req.params.id));
      res.json({ ok: true });
    } catch (error) {
      console.error('Admin delete holiday failed:', error);
      res.status(500).json({ error: 'Gagal menghapus hari libur.' });
    }
  }
);

app.put(
  '/api/admin/settings',
  requireAuth,
  requirePermission('admin-pengaturan'),
  async (req: AuthRequest, res) => {
    try {
      const body = req.body ?? {};
      const saved = await adminUpdateSettings(req.authUser!, {
        allowManualAttendance: Boolean(body.allowManualAttendance),
        defaultWorkStart: String(body.defaultWorkStart ?? '08:00'),
        defaultWorkEnd: String(body.defaultWorkEnd ?? '16:00'),
        defaultToleranceMinutes: Number(body.defaultToleranceMinutes ?? 15),
        maxAttachmentMb: Number(body.maxAttachmentMb ?? 2),
      });
      res.json({ settings: saved });
    } catch (error) {
      console.error('Admin update settings failed:', error);
      res.status(500).json({ error: 'Gagal menyimpan pengaturan.' });
    }
  }
);

app.post('/api/audit-logs', requireAuth, async (req: AuthRequest, res) => {
  try {
    const action = typeof req.body?.action === 'string' ? req.body.action : '';
    const target = typeof req.body?.target === 'string' ? req.body.target : '';
    const detail = typeof req.body?.detail === 'string' ? req.body.detail : '';
    if (!action.trim()) {
      res.status(400).json({ error: 'Aksi log tidak boleh kosong.' });
      return;
    }
    const entry = await insertAuditLog(req.authUser!, action, target, detail);
    res.json({ log: entry });
  } catch (error) {
    console.error('Audit log insert failed:', error);
    res.status(500).json({ error: 'Gagal mencatat log audit.' });
  }
});

async function setupVite() {
  const isProd = process.env['NODE_ENV'] === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }
}

await setupVite();

if (!process.env.VERCEL) {
  const port = Number(process.env['PORT'] ?? 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`AbsenKu server listening on http://0.0.0.0:${port}`);
  });
}

export default app;