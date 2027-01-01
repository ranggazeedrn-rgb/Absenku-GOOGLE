import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import {
  SSE_TICKET_TTL_MS,
  createSessionToken,
  createSseTicket,
  getSigningSecret,
  isSessionVersionValid,
  verifySseTicket,
} from './src/lib/security.js';
import {
  addAdminSseClient,
  addRealtimeClient,
  broadcastRealtimeEvent,
} from './src/lib/realtime.js';
import { getSynchronizedWibTime } from './src/utils/clockSync.js';
import { requireAuth, requirePermission, requireRole, type AuthRequest } from './src/middleware/auth.js';
import type { PermissionKey } from './src/types/absenku.js';
import {
  RepositoryError,
  mapDatabaseError,
  sanitizeAdminUserPayload,
} from './src/utils/userPayload.js';
import { isValidDurationMode } from './src/utils/unitQr.js';
import {
  adminDeleteCohort,
  adminDeleteHoliday,
  adminDeleteHolidays,
  adminDeleteLocation,
  adminDeletePlacement,
  adminDeleteRole,
  adminDeleteSchoolSchedule,
  adminDeleteUser,
  adminImportUsersBatch,
  adminResolvePasswordReset,
  adminSaveCohort,
  adminSaveHoliday,
  adminSaveHolidayRange,
  adminSaveLocation,
  adminSavePlacement,
  adminSaveRole,
  adminSaveSchoolSchedule,
  adminSaveUser,
  adminToggleCohortStatus,
  adminToggleLocationActive,
  adminTogglePlacementActive,
  adminToggleRoleActive,
  adminToggleUserActive,
  adminUpdateDailyUniforms,
  adminUpdateSettings,
  adminUpdateUserAccess,
  authenticateWithCredentials,
  bulkReviewStudentJournals,
  bumpUserTokenVersion,
  cancelStudentLeave,
  changeUserPassword,
  confirmPasswordReset,
  createStudentLeave,
  findUserForAuth,
  generateUnitQrForUser,
  getBootstrapForUser,
  getEffectivePermissionsForUser,
  getFileAttachmentForUser,
  getKioskQrForLocation,
  getUnitQrDataForUser,
  getUnitQrPayloadForUser,
  markAllUserNotificationsRead,
  markUserNotificationRead,
  recordCheckIn,
  recordCheckOut,
  requestPasswordReset,
  reviewStudentJournal,
  reviewStudentLeave,
  revokeUnitQrForUser,
  saveFileAttachment,
  savePklEvaluation,
  saveStudentJournal,
  sendAttendanceReminders,
  validateInlineAttachmentDataUrl,
  verifyPasswordResetOtp,
} from './src/db/repository.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function sanitizeAdminImportRows(rawRows: unknown): Array<{
  name: string;
  email: string;
  role: 'siswa' | 'pembimbing' | 'admin';
  nis?: string;
  kelas?: string;
  phone: string;
  schoolOrigin?: string;
  studentInfo?: string;
}> {
  if (!Array.isArray(rawRows) || rawRows.length === 0) {
    throw new RepositoryError(400, 'Tidak ada baris pengguna yang dikirim.');
  }
  if (rawRows.length > 500) {
    throw new RepositoryError(400, 'Maksimal 500 baris pengguna dalam satu kali impor.');
  }
  const seenEmails = new Set<string>();
  const seenNis = new Set<string>();

  return rawRows.map((rawRow, index) => {
    const rowNumber = index + 1;
    if (!rawRow || typeof rawRow !== 'object' || Array.isArray(rawRow)) {
      throw new RepositoryError(400, `Baris ${rowNumber}: format data pengguna tidak valid.`);
    }
    const row = rawRow as Record<string, unknown>;
    const name = typeof row.name === 'string' ? row.name.trim() : '';
    if (name.length < 3) {
      throw new RepositoryError(400, `Baris ${rowNumber}: nama minimal 3 karakter.`);
    }
    const email = typeof row.email === 'string' ? row.email.trim().toLowerCase() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new RepositoryError(400, `Baris ${rowNumber}: format email tidak valid.`);
    }
    if (seenEmails.has(email)) {
      throw new RepositoryError(400, `Baris ${rowNumber}: email ganda di dalam batch impor.`);
    }
    seenEmails.add(email);

    const role = row.role;
    if (role !== 'siswa' && role !== 'pembimbing' && role !== 'admin') {
      throw new RepositoryError(
        400,
        `Baris ${rowNumber}: peran harus siswa, pembimbing, atau admin.`
      );
    }

    let nis: string | undefined;
    if (role === 'siswa') {
      nis = typeof row.nis === 'string' ? row.nis.trim() : '';
      if (!/^\d{6,12}$/.test(nis)) {
        throw new RepositoryError(
          400,
          `Baris ${rowNumber}: NIM mahasiswa wajib 6-12 digit angka.`
        );
      }
      if (seenNis.has(nis)) {
        throw new RepositoryError(400, `Baris ${rowNumber}: NIM ganda di dalam batch impor.`);
      }
      seenNis.add(nis);
    }

    const phone = typeof row.phone === 'string' ? row.phone.trim() : '';
    if (phone.length > 30) {
      throw new RepositoryError(400, `Baris ${rowNumber}: nomor telepon terlalu panjang.`);
    }

    return {
      name,
      email,
      role,
      nis,
      kelas: role === 'siswa' && typeof row.kelas === 'string' ? row.kelas.trim() : undefined,
      phone,
      schoolOrigin:
        role === 'siswa' && typeof row.schoolOrigin === 'string'
          ? row.schoolOrigin.trim()
          : undefined,
      studentInfo:
        role === 'siswa' && typeof row.studentInfo === 'string'
          ? row.studentInfo.trim()
          : undefined,
    };
  });
}

if (process.env['NODE_ENV'] === 'production' || Boolean(process.env['VERCEL'])) {
  getSigningSecret();
}

const app = express();
app.set('trust proxy', 1);

app.use(
  helmet({
    // CSP is set at the edge (vercel.json) in production; the remaining
    // headers are enforced here too so non-Vercel deployments keep them.
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    frameguard: { action: 'sameorigin' },
    noSniff: true,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  })
);

function buildAllowedOrigins(): Set<string> {
  const origins = new Set<string>();
  const rawExtra = process.env['CORS_ALLOWED_ORIGINS'] ?? '';
  for (const part of rawExtra.split(',')) {
    const trimmed = part.trim().replace(/\/+$/, '');
    if (trimmed) origins.add(trimmed);
  }
  const appUrl = process.env['APP_URL']?.trim().replace(/\/+$/, '');
  if (appUrl) origins.add(appUrl);
  const vercelUrl = process.env['VERCEL_URL']?.trim().replace(/\/+$/, '');
  if (vercelUrl) {
    origins.add(vercelUrl.startsWith('http') ? vercelUrl : `https://${vercelUrl}`);
  }
  if (process.env['NODE_ENV'] !== 'production') {
    origins.add('http://localhost:3000');
    origins.add('http://127.0.0.1:3000');
    origins.add('http://localhost:5173');
    origins.add('http://127.0.0.1:5173');
  }
  return origins;
}

const allowedOrigins = buildAllowedOrigins();

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) {
        callback(null, true);
        return;
      }
      const normalized = origin.replace(/\/+$/, '');
      if (allowedOrigins.has(normalized)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type'],
    credentials: false,
    maxAge: 600,
  })
);

const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Terlalu banyak percobaan login. Silakan coba lagi dalam 15 menit.' },
});

const passwordResetRequestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Terlalu banyak permintaan reset kata sandi. Silakan coba lagi dalam 15 menit.',
  },
});

const passwordResetVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 12,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Terlalu banyak percobaan verifikasi kode. Silakan coba lagi dalam 15 menit.',
  },
});

// Mass reminder dispatch is a supervisor action: throttle per acting user,
// not per shared office IP, so one actor cannot flood supervised students.
const attendanceReminderLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => (req as AuthRequest).authUser?.id ?? req.ip ?? 'unknown',
  message: { error: 'Terlalu banyak pengingat presensi. Silakan coba lagi dalam 10 menit.' },
});

const passwordResetConfirmLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Terlalu banyak percobaan verifikasi kode reset. Silakan coba lagi dalam 15 menit.',
  },
});

app.use(express.json({ limit: '6mb' }));

// Health endpoint (does not probe DB at boot)
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Authentication routes
app.post('/api/auth/login', loginRateLimiter, async (req, res) => {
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

    const token = createSessionToken({
      userId: result.user.id,
      role: result.user.role,
      sessionVersion: result.tokenVersion,
    });
    const bootstrap = await getBootstrapForUser(result.user);
    res.json({ token, bootstrap });
  } catch (error) {
    console.error('Login route failed:', error);
    res.status(500).json({ error: 'Gagal memproses login. Silakan coba lagi.' });
  }
});

app.post('/api/auth/logout', requireAuth, async (req: AuthRequest, res) => {
  try {
    await bumpUserTokenVersion(req.authUser!.id);
    res.json({ ok: true });
  } catch (error) {
    console.error('Logout failed:', error);
    const mapped = mapDatabaseError(error, 'Gagal mengakhiri sesi.');
    res.status(mapped.statusCode).json({ error: mapped.message });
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
    if (!oldPassword || newPassword.length < 8) {
      res.status(400).json({ error: 'Kata sandi baru minimal 8 karakter.' });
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

// High-precision server authoritative clock synchronization
app.get('/api/time', (_req, res) => {
  const nowMs = Date.now();
  const wib = getSynchronizedWibTime(nowMs);
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.json({
    serverTimeMs: nowMs,
    serverTimeIso: new Date(nowMs).toISOString(),
    wib,
    timezone: 'Asia/Jakarta (WIB, UTC+7)',
  });
});

// Self-service password reset (public request + one-time code confirmation)
app.post('/api/auth/password-reset/request', passwordResetRequestLimiter, async (req, res) => {
  try {
    const identifier = typeof req.body?.identifier === 'string' ? req.body.identifier : '';
    const result = await requestPasswordReset(identifier);
    res.json(result);
  } catch (error) {
    console.error('Password reset request failed:', error);
    const mapped = mapDatabaseError(error, 'Gagal mengirim permintaan reset kata sandi.');
    res.status(mapped.statusCode).json({ error: mapped.message });
  }
});

app.post('/api/auth/password-reset/verify', passwordResetVerifyLimiter, async (req, res) => {
  try {
    const identifier = typeof req.body?.identifier === 'string' ? req.body.identifier : '';
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    const result = await verifyPasswordResetOtp(identifier, code);
    res.json(result);
  } catch (error) {
    console.error('Password reset OTP verification failed:', error);
    const mapped = mapDatabaseError(error, 'Gagal memverifikasi kode reset kata sandi.');
    res.status(mapped.statusCode).json({ error: mapped.message });
  }
});

app.post('/api/auth/password-reset/confirm', passwordResetConfirmLimiter, async (req, res) => {
  try {
    const identifier = typeof req.body?.identifier === 'string' ? req.body.identifier : '';
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    const resetToken = typeof req.body?.resetToken === 'string' ? req.body.resetToken : '';
    const result = await confirmPasswordReset(identifier, code, newPassword, resetToken);
    res.json(result);
  } catch (error) {
    console.error('Password reset confirm failed:', error);
    const mapped = mapDatabaseError(error, 'Gagal memperbarui kata sandi.');
    res.status(mapped.statusCode).json({ error: mapped.message });
  }
});

app.post(
  '/api/admin/password-resets/:id/resolve',
  requireAuth,
  requirePermission('action.manage_users'),
  async (req: AuthRequest, res) => {
    try {
      const action = req.body?.action === 'reject' ? 'reject' : 'approve';
      const result = await adminResolvePasswordReset(
        req.authUser!,
        String(req.params.id),
        action
      );
      res.json({ ok: true, ...result });
    } catch (error) {
      console.error('Admin resolve password reset failed:', error);
      const mapped = mapDatabaseError(error, 'Gagal memproses permintaan reset kata sandi.');
      res.status(mapped.statusCode).json({ error: mapped.message });
    }
  }
);

// Issue a short-lived, single-use SSE ticket so the main Bearer token never appears in URL query strings
app.post('/api/realtime/ticket', requireAuth, (req: AuthRequest, res) => {
  const user = req.authUser!;
  if (typeof req.authTokenVersion !== 'number') {
    res.status(401).json({ error: 'Sesi tidak valid. Silakan masuk ulang.' });
    return;
  }
  const ticket = createSseTicket(user.id, user.role, req.authTokenVersion);
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ticket, expiresInMs: SSE_TICKET_TTL_MS });
});

async function authenticateSseTicket(
  req: Request,
  res: Response
): Promise<{ user: NonNullable<AuthRequest['authUser']>; permissions: Set<PermissionKey> } | null> {
  const rawTicket = typeof req.query?.['ticket'] === 'string' ? req.query['ticket'].trim() : '';
  if (!rawTicket) {
    res.status(401).json({ error: 'Tiket koneksi realtime diperlukan.' });
    return null;
  }
  const verified = verifySseTicket(rawTicket);
  if (!verified) {
    res.status(401).json({ error: 'Tiket koneksi realtime tidak valid atau sudah kedaluwarsa.' });
    return null;
  }
  const authState = await findUserForAuth(verified.userId);
  if (
    !authState ||
    !authState.user.active ||
    !isSessionVersionValid(verified.sessionVersion, authState.tokenVersion)
  ) {
    res.status(401).json({ error: 'Akun pengguna tidak aktif atau tidak ditemukan.' });
    return null;
  }
  const permissions = await getEffectivePermissionsForUser(authState.user);
  return { user: authState.user, permissions };
}

app.get('/api/admin/events', async (req, res) => {
  try {
    const auth = await authenticateSseTicket(req, res);
    if (!auth) return;
    const canAccessAdminEvents =
      auth.user.id === 'adm-1' || auth.permissions.has('action.manage_users');
    if (!canAccessAdminEvents) {
      res.status(403).json({ error: 'Hak akses tidak diizinkan untuk stream admin.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    res.write(': connected\n\nevent: ready\ndata: {}\n\n');
    const removeClient = addAdminSseClient(res, auth.user, auth.permissions);

    const heartbeat = setInterval(() => {
      try {
        res.write(
          `: ping\n\nevent: time_sync\ndata: ${JSON.stringify({ type: 'time_sync', serverTimeMs: Date.now() })}\n\n`
        );
      } catch {
        clearInterval(heartbeat);
        removeClient();
      }
    }, 20000);

    req.on('close', () => {
      clearInterval(heartbeat);
      removeClient();
    });
  } catch (error) {
    console.error('Admin SSE auth failed:', error);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Gagal membuka koneksi realtime admin.' });
    }
  }
});

// Universal Real-Time SSE stream for all authenticated users (students, supervisors, admins)
app.get('/api/realtime/events', async (req, res) => {
  try {
    const auth = await authenticateSseTicket(req, res);
    if (!auth) return;

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const clientId = `client-${auth.user.id}-${Math.random().toString(36).slice(2, 9)}`;
    const nowMs = Date.now();
    res.write(
      `: connected\n\nevent: time_sync\ndata: ${JSON.stringify({ type: 'time_sync', serverTimeMs: nowMs })}\n\n`
    );

    const removeClient = addRealtimeClient(clientId, res, auth.user, auth.permissions);

    const heartbeat = setInterval(() => {
      try {
        res.write(
          `: ping\n\nevent: time_sync\ndata: ${JSON.stringify({ type: 'time_sync', serverTimeMs: Date.now() })}\n\n`
        );
      } catch {
        clearInterval(heartbeat);
        removeClient();
      }
    }, 15000);

    req.on('close', () => {
      clearInterval(heartbeat);
      removeClient();
    });
  } catch (error) {
    console.error('Realtime SSE auth failed:', error);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Gagal membuka koneksi realtime.' });
    }
  }
});

// Kiosk Dynamic QR endpoint
app.get('/api/kiosk/qr/:locationId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const data = await getKioskQrForLocation(req.authUser!, String(req.params.locationId));
    res.json(data);
  } catch (error) {
    console.error('Kiosk QR route failed:', error);
    const mapped = mapDatabaseError(error, 'Gagal memuat QR Dinamis unit kerja.');
    res.status(mapped.statusCode).json({ error: mapped.message });
  }
});

// Managed Unit QR Code Generator & Log (Admin & Pembimbing)
app.get('/api/qr-units', requireAuth, requirePermission('pembimbing-qr'), async (req: AuthRequest, res) => {
  try {
    const actor = req.authUser!;
    if (actor.role !== 'admin' && actor.role !== 'pembimbing') {
      res.status(403).json({
        error: 'Hanya Admin dan Pembimbing yang dapat mengakses Generator QR Unit Kerja.',
      });
      return;
    }
    const data = await getUnitQrDataForUser(actor);
    res.json(data);
  } catch (error) {
    console.error('Get QR units failed:', error);
    const mapped = mapDatabaseError(error, 'Gagal memuat daftar QR Unit Kerja.');
    res.status(mapped.statusCode).json({ error: mapped.message });
  }
});

app.get(
  '/api/qr-units/:id/payload',
  requireAuth,
  requirePermission('pembimbing-qr'),
  async (req: AuthRequest, res) => {
    try {
      const actor = req.authUser!;
      if (actor.role !== 'admin' && actor.role !== 'pembimbing') {
        res.status(403).json({
          error: 'Hanya Admin dan Pembimbing yang dapat memuat payload QR Unit Kerja.',
        });
        return;
      }
      const data = await getUnitQrPayloadForUser(actor, String(req.params.id));
      res.setHeader('Cache-Control', 'no-store');
      res.json(data);
    } catch (error) {
      console.error('Get QR unit payload failed:', error);
      const mapped = mapDatabaseError(error, 'Gagal memuat payload QR Unit Kerja.');
      res.status(mapped.statusCode).json({ error: mapped.message });
    }
  }
);

app.post('/api/qr-units/generate', requireAuth, requirePermission('pembimbing-qr'), async (req: AuthRequest, res) => {
  try {
    const actor = req.authUser!;
    if (actor.role !== 'admin' && actor.role !== 'pembimbing') {
      res.status(403).json({
        error: 'Hanya Admin dan Pembimbing yang dapat membuat QR Unit Kerja.',
      });
      return;
    }

    const workUnitId = typeof req.body?.workUnitId === 'string' ? req.body.workUnitId.trim() : '';
    const label = typeof req.body?.label === 'string' ? req.body.label : undefined;
    const durationMode = req.body?.durationMode;
    const deactivatePrevious = Boolean(req.body?.deactivatePrevious);

    if (!workUnitId) {
      res.status(400).json({ error: 'Pilih Unit Kerja terlebih dahulu.' });
      return;
    }
    if (!isValidDurationMode(durationMode)) {
      res.status(400).json({ error: 'Masa berlaku QR tidak valid.' });
      return;
    }

    const token = await generateUnitQrForUser(actor, {
      workUnitId,
      label,
      durationMode,
      deactivatePrevious,
    });
    res.json({ token });
  } catch (error) {
    console.error('Generate QR unit failed:', error);
    const mapped = mapDatabaseError(error, 'Gagal membuat QR Unit Kerja.');
    res.status(mapped.statusCode).json({ error: mapped.message });
  }
});

app.post('/api/qr-units/:id/revoke', requireAuth, requirePermission('pembimbing-qr'), async (req: AuthRequest, res) => {
  try {
    const actor = req.authUser!;
    if (actor.role !== 'admin' && actor.role !== 'pembimbing') {
      res.status(403).json({
        error: 'Hanya Admin dan Pembimbing yang dapat mencabut QR Unit Kerja.',
      });
      return;
    }
    const token = await revokeUnitQrForUser(actor, String(req.params.id));
    res.json({ token });
  } catch (error) {
    console.error('Revoke QR unit failed:', error);
    const mapped = mapDatabaseError(error, 'Gagal mencabut QR Unit Kerja.');
    res.status(mapped.statusCode).json({ error: mapped.message });
  }
});

// Student attendance (with Dynamic QR + GPS Geofencing)
app.post('/api/attendance/check-in', requireAuth, async (req: AuthRequest, res) => {
  try {
    const scannedBarcode =
      typeof req.body?.scannedBarcode === 'string' ? req.body.scannedBarcode : undefined;
    const isManual = Boolean(req.body?.isManual);
    const manualReason =
      typeof req.body?.manualReason === 'string' ? req.body.manualReason : undefined;
    const lat = typeof req.body?.lat === 'number' && Number.isFinite(req.body.lat) ? req.body.lat : undefined;
    const lng = typeof req.body?.lng === 'number' && Number.isFinite(req.body.lng) ? req.body.lng : undefined;

    const result = await recordCheckIn(req.authUser!, {
      scannedBarcode,
      isManual,
      manualReason,
      lat,
      lng,
    });
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    if (result.record) {
      broadcastRealtimeEvent({
        type: 'attendance_updated',
        record: result.record,
        studentId: result.record.studentId,
        pembimbingId: req.authUser?.pembimbingId,
        message: result.message,
        timestampMs: Date.now(),
      });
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
    const lat = typeof req.body?.lat === 'number' && Number.isFinite(req.body.lat) ? req.body.lat : undefined;
    const lng = typeof req.body?.lng === 'number' && Number.isFinite(req.body.lng) ? req.body.lng : undefined;

    const result = await recordCheckOut(req.authUser!, {
      scannedBarcode,
      isManual,
      manualReason,
      lat,
      lng,
    });
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    if (result.record) {
      broadcastRealtimeEvent({
        type: 'attendance_updated',
        record: result.record,
        studentId: result.record.studentId,
        pembimbingId: req.authUser?.pembimbingId,
        message: result.message,
        timestampMs: Date.now(),
      });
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

    const photoDataUrl =
      typeof req.body?.photoDataUrl === 'string' ? req.body.photoDataUrl : undefined;
    await validateInlineAttachmentDataUrl(photoDataUrl, 'foto jurnal', req.authUser!.id);
    const saved = await saveStudentJournal(req.authUser!, {
      id: typeof req.body?.id === 'string' ? req.body.id : undefined,
      date,
      activity,
      description,
      durationMinutes: Math.round(durationMinutes),
      photoDataUrl,
      photoName: typeof req.body?.photoName === 'string' ? req.body.photoName : undefined,
    });
    broadcastRealtimeEvent({
      type: 'journal_created',
      journal: saved.journal,
      studentId: saved.journal.studentId,
      pembimbingId: saved.journal.pembimbingId,
      message: saved.isEdit ? 'Jurnal kegiatan diperbarui.' : 'Jurnal kegiatan baru diajukan.',
      timestampMs: Date.now(),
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
  requirePermission('action.verify_submissions'),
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
      const updated = await reviewStudentJournal(req.authUser!, String(req.params.id), decision, note);
      broadcastRealtimeEvent({
        type: 'journal_updated',
        journal: updated,
        studentId: updated.studentId,
        pembimbingId: updated.pembimbingId,
        decision,
        message: decision === 'disetujui' ? 'Jurnal disetujui pembimbing.' : 'Jurnal perlu revisi.',
        timestampMs: Date.now(),
      });
      res.json({ ok: true, journal: updated });
    } catch (error) {
      console.error('Review journal failed:', error);
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Gagal memverifikasi jurnal.',
      });
    }
  }
);

app.post(
  '/api/journals/bulk-review',
  requireAuth,
  requirePermission('action.verify_submissions'),
  async (req: AuthRequest, res) => {
    try {
      const journalIds = Array.isArray(req.body?.journalIds) ? req.body.journalIds : [];
      const decision = req.body?.decision;
      const note = typeof req.body?.note === 'string' ? req.body.note : undefined;
      if (decision !== 'disetujui' && decision !== 'revisi') {
        res.status(400).json({ error: 'Keputusan verifikasi tidak valid.' });
        return;
      }
      const updated = await bulkReviewStudentJournals(req.authUser!, journalIds, decision, note);
      for (const j of updated) {
        broadcastRealtimeEvent({
          type: 'journal_updated',
          journal: j,
          studentId: j.studentId,
          pembimbingId: j.pembimbingId,
          decision,
          message: decision === 'disetujui' ? 'Jurnal disetujui secara massal.' : 'Jurnal perlu revisi massal.',
          timestampMs: Date.now(),
        });
      }
      res.json({ ok: true, journals: updated });
    } catch (error) {
      console.error('Bulk review journals failed:', error);
      const mapped = mapDatabaseError(error, 'Gagal memverifikasi jurnal secara massal.');
      res.status(mapped.statusCode).json({ error: mapped.message });
    }
  }
);

// PKL Final Evaluations
app.post('/api/evaluations', requireAuth, requirePermission('action.verify_submissions'), async (req: AuthRequest, res) => {
  try {
    const actor = req.authUser!;
    if (actor.role !== 'admin' && actor.role !== 'pembimbing') {
      res.status(403).json({ error: 'Hanya pembimbing atau administrator yang dapat menyimpan nilai PKL.' });
      return;
    }
    const body = req.body ?? {};
    const evaluation = await savePklEvaluation(actor, {
      studentId: String(body.studentId ?? ''),
      disciplineScore: Number(body.disciplineScore ?? 85),
      attitudeScore: Number(body.attitudeScore ?? 85),
      performanceScore: Number(body.performanceScore ?? 85),
      reportScore: Number(body.reportScore ?? 85),
      notes: typeof body.notes === 'string' ? body.notes : undefined,
      status: body.status === 'final' ? 'final' : 'draft',
    });
    broadcastRealtimeEvent({
      type: 'evaluation_updated',
      evaluation,
      studentId: evaluation.studentId,
      pembimbingId: evaluation.pembimbingId,
      timestampMs: Date.now(),
    });
    res.json({ evaluation });
  } catch (error) {
    console.error('Save evaluation failed:', error);
    const mapped = mapDatabaseError(error, 'Gagal menyimpan penilaian akhir PKL.');
    res.status(mapped.statusCode).json({ error: mapped.message });
  }
});

// Authenticated file attachment upload & download (journal photos & leave letters)
app.post('/api/uploads', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = req.body ?? {};
    const saved = await saveFileAttachment(req.authUser!, {
      category: body.category === 'leave' ? 'leave' : 'journal',
      fileName: typeof body.fileName === 'string' ? body.fileName : 'lampiran',
      mimeType: typeof body.mimeType === 'string' ? body.mimeType : '',
      dataUrl: typeof body.dataUrl === 'string' ? body.dataUrl : '',
    });
    res.json(saved);
  } catch (error) {
    console.error('File upload failed:', error);
    const mapped = mapDatabaseError(error, 'Gagal mengunggah file lampiran.');
    res.status(mapped.statusCode).json({ error: mapped.message });
  }
});

app.get('/api/uploads/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const file = await getFileAttachmentForUser(req.authUser!, String(req.params.id));
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${file.fileName.replace(/"/g, '')}"`
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(file.buffer);
  } catch (error) {
    console.error('File download failed:', error);
    const mapped = mapDatabaseError(error, 'Gagal memuat file lampiran.');
    res.status(mapped.statusCode).json({ error: mapped.message });
  }
});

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
    const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/;
    if (
      !isoDatePattern.test(startDate) ||
      !isoDatePattern.test(endDate) ||
      startDate > endDate
    ) {
      res.status(400).json({ error: 'Rentang tanggal izin/sakit tidak valid.' });
      return;
    }
    const attachmentPreviewUrl =
      typeof req.body?.attachmentPreviewUrl === 'string'
        ? req.body.attachmentPreviewUrl
        : undefined;
    await validateInlineAttachmentDataUrl(attachmentPreviewUrl, 'lampiran izin', req.authUser!.id);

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
      attachmentPreviewUrl,
    });
    broadcastRealtimeEvent({
      type: 'leave_created',
      leave: created,
      studentId: created.studentId,
      pembimbingId: created.pembimbingId,
      message: 'Pengajuan izin baru diajukan oleh mahasiswa.',
      timestampMs: Date.now(),
    });
    res.json({ leave: created });
  } catch (error) {
    console.error('Submit leave failed:', error);
    const mapped = mapDatabaseError(error, 'Gagal mengirim pengajuan izin.');
    res.status(mapped.statusCode).json({ error: mapped.message });
  }
});

app.post('/api/leaves/:id/cancel', requireAuth, async (req: AuthRequest, res) => {
  try {
    const cancelled = await cancelStudentLeave(req.authUser!, String(req.params.id));
    broadcastRealtimeEvent({
      type: 'data_invalidated',
      domain: 'leaves',
      targetUserIds: [cancelled.studentId, cancelled.pembimbingId],
      timestampMs: Date.now(),
    });
    res.json({ ok: true, leave: cancelled });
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
  requirePermission('action.verify_submissions'),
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
      const updatedLeave = await reviewStudentLeave(req.authUser!, String(req.params.id), decision, note);
      broadcastRealtimeEvent({
        type: 'leave_updated',
        leave: updatedLeave,
        studentId: updatedLeave.studentId,
        pembimbingId: updatedLeave.pembimbingId,
        decision,
        message: decision === 'disetujui' ? 'Pengajuan izin disetujui.' : 'Pengajuan izin ditolak.',
        timestampMs: Date.now(),
      });
      res.json({ ok: true, leave: updatedLeave });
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

// Attendance reminder dispatch (Admin & Pembimbing with the supervisor
// action permission; mass-sending arbitrary messages is never view-only).
app.post(
  '/api/attendance/remind',
  requireAuth,
  requirePermission('action.verify_submissions'),
  attendanceReminderLimiter,
  async (req: AuthRequest, res) => {
  try {
    const actor = req.authUser!;
    if (actor.role !== 'admin' && actor.role !== 'pembimbing') {
      res.status(403).json({ error: 'Hanya Admin atau Pembimbing yang dapat mengirim pengingat presensi.' });
      return;
    }
    const studentIds = Array.isArray(req.body?.studentIds)
      ? req.body.studentIds.map(String)
      : typeof req.body?.studentId === 'string'
      ? [req.body.studentId]
      : undefined;
    if (studentIds !== undefined && studentIds.length === 0) {
      res.json({ ok: true, count: 0, recipients: [] });
      return;
    }
    const customMessage = typeof req.body?.message === 'string' ? req.body.message : undefined;
    const type = req.body?.type === 'check_out' ? 'check_out' : 'check_in';

    const result = await sendAttendanceReminders(actor, {
      studentIds,
      customMessage,
      type,
    });
    res.json({ ok: true, count: result.count, recipients: result.recipients });
  } catch (error) {
    console.error('Send attendance reminders failed:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Gagal mengirim pengingat presensi.',
    });
  }
});

// Admin routes (enforced by granular RBAC permissions)
app.post(
  '/api/admin/users',
  requireAuth,
  requirePermission('action.manage_users'),
  async (req: AuthRequest, res) => {
    try {
      const sanitized = sanitizeAdminUserPayload(req.body);
      const saved = await adminSaveUser(req.authUser!, sanitized);
      res.json({ user: saved });
    } catch (error) {
      console.error('Admin save user failed:', error);
      const mapped = mapDatabaseError(error, 'Gagal menyimpan data pengguna.');
      res.status(mapped.statusCode).json({ error: mapped.message });
    }
  }
);

app.post(
  '/api/admin/users/import',
  requireAuth,
  requirePermission('action.manage_users'),
  async (req: AuthRequest, res) => {
    try {
      const rows = sanitizeAdminImportRows(req.body?.rows);
      const inserted = await adminImportUsersBatch(req.authUser!, rows);
      res.json({ users: inserted });
    } catch (error) {
      console.error('Admin import users failed:', error);
      const mapped = mapDatabaseError(error, 'Gagal mengimpor pengguna.');
      res.status(mapped.statusCode).json({ error: mapped.message });
    }
  }
);

app.post(
  '/api/admin/users/:id/toggle',
  requireAuth,
  requirePermission('action.manage_users'),
  async (req: AuthRequest, res) => {
    try {
      const user = await adminToggleUserActive(req.authUser!, String(req.params.id));
      res.json({ ok: true, user });
    } catch (error) {
      console.error('Admin toggle user failed:', error);
      const mapped = mapDatabaseError(error, 'Gagal mengubah status pengguna.');
      res.status(mapped.statusCode).json({ error: mapped.message });
    }
  }
);

app.delete(
  '/api/admin/users/:id',
  requireAuth,
  requirePermission('action.manage_users'),
  async (req: AuthRequest, res) => {
    try {
      const deletedId = await adminDeleteUser(req.authUser!, String(req.params.id));
      res.json({ ok: true, id: deletedId ?? String(req.params.id) });
    } catch (error) {
      console.error('Admin delete user failed:', error);
      const mapped = mapDatabaseError(error, 'Gagal menghapus pengguna.');
      res.status(mapped.statusCode).json({ error: mapped.message });
    }
  }
);

app.put(
  '/api/admin/users/:id/access',
  requireAuth,
  requirePermission('action.manage_roles'),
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
      const mapped = mapDatabaseError(error, 'Gagal memperbarui hak akses pengguna.');
      res.status(mapped.statusCode).json({ error: mapped.message });
    }
  }
);

app.post(
  '/api/admin/roles',
  requireAuth,
  requirePermission('action.manage_roles'),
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
  requirePermission('action.manage_roles'),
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
  requirePermission('action.manage_roles'),
  async (req: AuthRequest, res) => {
    try {
      const deletedId = await adminDeleteRole(req.authUser!, String(req.params.id));
      res.json({ ok: true, id: deletedId ?? String(req.params.id) });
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
  requirePermission('action.manage_master_data'),
  async (req: AuthRequest, res) => {
    try {
      const body = req.body ?? {};
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      const barcodeCode = typeof body.barcodeCode === 'string' ? body.barcodeCode.trim() : '';
      if (!name || !barcodeCode) {
        res.status(400).json({ error: 'Nama unit kerja dan kode barcode wajib diisi.' });
        return;
      }
      const saved = await adminSaveLocation(req.authUser!, {
        id: typeof body.id === 'string' && body.id.trim() ? body.id.trim() : undefined,
        name,
        address: typeof body.address === 'string' ? body.address.trim() : '',
        barcodeCode,
        lat: Number(body.lat ?? -7.3308),
        lng: Number(body.lng ?? 108.2236),
        radiusMeters: Number(body.radiusMeters),
        workStart: typeof body.workStart === 'string' ? body.workStart : '08:00',
        workEnd: typeof body.workEnd === 'string' ? body.workEnd : '16:00',
        toleranceMinutes: Number(body.toleranceMinutes ?? 15),
        active: body.active !== false,
      });
      res.json({ location: saved });
    } catch (error) {
      console.error('Admin save location failed:', error);
      const mapped = mapDatabaseError(error, 'Gagal menyimpan unit kerja.');
      res.status(mapped.statusCode).json({ error: mapped.message });
    }
  }
);

app.post(
  '/api/admin/locations/:id/toggle',
  requireAuth,
  requirePermission('action.manage_master_data'),
  async (req: AuthRequest, res) => {
    try {
      const location = await adminToggleLocationActive(req.authUser!, String(req.params.id));
      res.json({ ok: true, location });
    } catch (error) {
      console.error('Admin toggle location failed:', error);
      const mapped = mapDatabaseError(error, 'Gagal mengubah status unit kerja.');
      res.status(mapped.statusCode).json({ error: mapped.message });
    }
  }
);

app.delete(
  '/api/admin/locations/:id',
  requireAuth,
  requirePermission('action.manage_master_data'),
  async (req: AuthRequest, res) => {
    try {
      const deletedId = await adminDeleteLocation(req.authUser!, String(req.params.id));
      res.json({ ok: true, id: deletedId ?? String(req.params.id) });
    } catch (error) {
      console.error('Admin delete location failed:', error);
      const mapped = mapDatabaseError(error, 'Gagal menghapus unit kerja.');
      res.status(mapped.statusCode).json({ error: mapped.message });
    }
  }
);

app.post(
  '/api/admin/placements',
  requireAuth,
  requirePermission('action.manage_master_data'),
  async (req: AuthRequest, res) => {
    try {
      const body = req.body ?? {};
      const saved = await adminSavePlacement(req.authUser!, {
        id: typeof body.id === 'string' && body.id.trim() ? body.id.trim() : undefined,
        studentId: String(body.studentId ?? ''),
        locationId: String(body.locationId ?? ''),
        pembimbingId: String(body.pembimbingId ?? ''),
        cohortId: String(body.cohortId ?? ''),
        startDate: String(body.startDate ?? ''),
        endDate: String(body.endDate ?? ''),
        active: body.active !== false,
      });
      res.json({ placement: saved });
    } catch (error) {
      console.error('Admin save placement failed:', error);
      const mapped = mapDatabaseError(error, 'Gagal menyimpan penempatan.');
      res.status(mapped.statusCode).json({ error: mapped.message });
    }
  }
);

app.post(
  '/api/admin/placements/:id/toggle',
  requireAuth,
  requirePermission('action.manage_master_data'),
  async (req: AuthRequest, res) => {
    try {
      const placement = await adminTogglePlacementActive(req.authUser!, String(req.params.id));
      res.json({ ok: true, placement });
    } catch (error) {
      console.error('Admin toggle placement failed:', error);
      const mapped = mapDatabaseError(error, 'Gagal mengubah status penempatan.');
      res.status(mapped.statusCode).json({ error: mapped.message });
    }
  }
);

app.delete(
  '/api/admin/placements/:id',
  requireAuth,
  requirePermission('action.manage_master_data'),
  async (req: AuthRequest, res) => {
    try {
      const deletedId = await adminDeletePlacement(req.authUser!, String(req.params.id));
      res.json({ ok: true, id: deletedId ?? String(req.params.id) });
    } catch (error) {
      console.error('Admin delete placement failed:', error);
      const mapped = mapDatabaseError(error, 'Gagal menghapus penempatan.');
      res.status(mapped.statusCode).json({ error: mapped.message });
    }
  }
);

app.post(
  '/api/admin/cohorts',
  requireAuth,
  requirePermission('action.manage_master_data'),
  async (req: AuthRequest, res) => {
    try {
      const body = req.body ?? {};
      const saved = await adminSaveCohort(req.authUser!, {
        id: typeof body.id === 'string' && body.id.trim() ? body.id.trim() : undefined,
        name: String(body.name ?? ''),
        academicYear: String(body.academicYear ?? ''),
        startDate: String(body.startDate ?? ''),
        endDate: String(body.endDate ?? ''),
        status: body.status ?? 'aktif',
      });
      res.json({ cohort: saved });
    } catch (error) {
      console.error('Admin save cohort failed:', error);
      const mapped = mapDatabaseError(error, 'Gagal menyimpan angkatan.');
      res.status(mapped.statusCode).json({ error: mapped.message });
    }
  }
);

app.post(
  '/api/admin/cohorts/:id/toggle',
  requireAuth,
  requirePermission('action.manage_master_data'),
  async (req: AuthRequest, res) => {
    try {
      const cohort = await adminToggleCohortStatus(req.authUser!, String(req.params.id));
      res.json({ ok: true, cohort });
    } catch (error) {
      console.error('Admin toggle cohort failed:', error);
      const mapped = mapDatabaseError(error, 'Gagal mengubah status angkatan.');
      res.status(mapped.statusCode).json({ error: mapped.message });
    }
  }
);

app.delete(
  '/api/admin/cohorts/:id',
  requireAuth,
  requirePermission('action.manage_master_data'),
  async (req: AuthRequest, res) => {
    try {
      const deletedId = await adminDeleteCohort(req.authUser!, String(req.params.id));
      res.json({ ok: true, id: deletedId ?? String(req.params.id) });
    } catch (error) {
      console.error('Admin delete cohort failed:', error);
      const mapped = mapDatabaseError(error, 'Gagal menghapus angkatan.');
      res.status(mapped.statusCode).json({ error: mapped.message });
    }
  }
);

app.post(
  '/api/admin/school-schedules',
  requireAuth,
  requirePermission('action.manage_master_data'),
  async (req: AuthRequest, res) => {
    try {
      const body = req.body ?? {};
      const status =
        body.status === 'selesai' || body.status === 'arsip' ? body.status : 'aktif';
      const saved = await adminSaveSchoolSchedule(req.authUser!, {
        id: typeof body.id === 'string' && body.id.trim() ? body.id : undefined,
        schoolName: String(body.schoolName ?? ''),
        wave: Number(body.wave ?? 1),
        startDate: String(body.startDate ?? ''),
        endDate: String(body.endDate ?? ''),
        status,
        notes: typeof body.notes === 'string' ? body.notes : undefined,
        aliases: Array.isArray(body.aliases)
          ? body.aliases.map((alias: unknown) => String(alias))
          : [],
      });
      res.json({ schedule: saved });
    } catch (error) {
      console.error('Admin save school schedule failed:', error);
      const mapped = mapDatabaseError(error, 'Gagal menyimpan jadwal PKL per sekolah.');
      res.status(mapped.statusCode).json({ error: mapped.message });
    }
  }
);

app.delete(
  '/api/admin/school-schedules/:id',
  requireAuth,
  requirePermission('action.manage_master_data'),
  async (req: AuthRequest, res) => {
    try {
      const deletedId = await adminDeleteSchoolSchedule(req.authUser!, String(req.params.id));
      res.json({ ok: true, id: deletedId ?? String(req.params.id) });
    } catch (error) {
      console.error('Admin delete school schedule failed:', error);
      const mapped = mapDatabaseError(error, 'Gagal menghapus jadwal PKL per sekolah.');
      res.status(mapped.statusCode).json({ error: mapped.message });
    }
  }
);

app.put(
  '/api/admin/daily-uniforms',
  requireAuth,
  requirePermission('action.manage_master_data'),
  async (req: AuthRequest, res) => {
    try {
      const body = req.body ?? {};
      const items: Record<string, unknown>[] = Array.isArray(body.items) ? body.items : [];
      const saved = await adminUpdateDailyUniforms(
        req.authUser!,
        items.map((item) => ({
          id: typeof item['id'] === 'string' ? item['id'] : undefined,
          dayOfWeek: Number(item['dayOfWeek'] ?? 0),
          label: String(item['label'] ?? ''),
          uniform: String(item['uniform'] ?? ''),
          notes: typeof item['notes'] === 'string' ? item['notes'] : undefined,
        }))
      );
      res.json({ dailyUniforms: saved });
    } catch (error) {
      console.error('Admin update daily uniforms failed:', error);
      const mapped = mapDatabaseError(error, 'Gagal menyimpan ketentuan seragam harian.');
      res.status(mapped.statusCode).json({ error: mapped.message });
    }
  }
);

app.post(
  '/api/admin/holidays',
  requireAuth,
  requirePermission('action.manage_master_data'),
  async (req: AuthRequest, res) => {
    try {
      const body = req.body ?? {};
      const type = body.type ?? 'nasional';
      if (type !== 'nasional' && type !== 'kampus' && type !== 'unit') {
        res.status(400).json({ error: 'Jenis hari libur tidak valid.' });
        return;
      }
      const date = String(body.date ?? '');
      const endDate = typeof body.endDate === 'string' ? body.endDate.trim() : '';
      const holidayId =
        typeof body.id === 'string' && body.id.trim() ? body.id.trim() : undefined;
      if (!holidayId && endDate && endDate !== date) {
        const result = await adminSaveHolidayRange(req.authUser!, {
          startDate: date,
          endDate,
          name: String(body.name ?? ''),
          type,
        });
        res.json({
          holidays: result.holidays,
          added: result.added,
          updated: result.updated,
          total: result.holidays.length,
        });
        return;
      }
      const saved = await adminSaveHoliday(req.authUser!, {
        id: holidayId,
        date,
        name: String(body.name ?? ''),
        type,
      });
      res.json({ holiday: saved });
    } catch (error) {
      console.error('Admin save holiday failed:', error);
      const mapped = mapDatabaseError(error, 'Gagal menyimpan hari libur.');
      res.status(mapped.statusCode).json({ error: mapped.message });
    }
  }
);

app.post(
  '/api/admin/holidays/delete-range',
  requireAuth,
  requirePermission('action.manage_master_data'),
  async (req: AuthRequest, res) => {
    try {
      const ids = Array.isArray(req.body?.ids)
        ? req.body.ids.filter((id: unknown) => typeof id === 'string')
        : [];
      const deletedIds = await adminDeleteHolidays(req.authUser!, ids);
      res.json({ ok: true, ids: deletedIds, deletedCount: deletedIds.length });
    } catch (error) {
      console.error('Admin delete holiday range failed:', error);
      const mapped = mapDatabaseError(error, 'Gagal menghapus rentang hari libur.');
      res.status(mapped.statusCode).json({ error: mapped.message });
    }
  }
);

app.delete(
  '/api/admin/holidays/:id',
  requireAuth,
  requirePermission('action.manage_master_data'),
  async (req: AuthRequest, res) => {
    try {
      const deletedId = await adminDeleteHoliday(req.authUser!, String(req.params.id));
      res.json({ ok: true, id: deletedId ?? String(req.params.id) });
    } catch (error) {
      console.error('Admin delete holiday failed:', error);
      const mapped = mapDatabaseError(error, 'Gagal menghapus hari libur.');
      res.status(mapped.statusCode).json({ error: mapped.message });
    }
  }
);

app.put(
  '/api/admin/settings',
  requireAuth,
  requireRole('admin'),
  requirePermission('action.manage_master_data'),
  async (req: AuthRequest, res) => {
    try {
      const body = req.body ?? {};
      const saved = await adminUpdateSettings(req.authUser!, {
        allowManualAttendance: Boolean(body.allowManualAttendance),
        defaultWorkStart: String(body.defaultWorkStart ?? '08:00'),
        defaultWorkEnd: String(body.defaultWorkEnd ?? '16:00'),
        defaultToleranceMinutes: Number(body.defaultToleranceMinutes ?? 15),
        maxAttachmentMb: Number(body.maxAttachmentMb ?? 2),
        requireGeofence: Boolean(body.requireGeofence),
        requireDynamicQr: Boolean(body.requireDynamicQr),
        geofenceRadiusMeters: Number(body.geofenceRadiusMeters),
        geofenceCenterLat:
          body.geofenceCenterLat === undefined ||
          body.geofenceCenterLat === null ||
          (typeof body.geofenceCenterLat === 'string' && body.geofenceCenterLat.trim() === '')
            ? undefined
            : Number(body.geofenceCenterLat),
        geofenceCenterLng:
          body.geofenceCenterLng === undefined ||
          body.geofenceCenterLng === null ||
          (typeof body.geofenceCenterLng === 'string' && body.geofenceCenterLng.trim() === '')
            ? undefined
            : Number(body.geofenceCenterLng),
        breakStart: String(body.breakStart ?? '12:00'),
        breakEnd: String(body.breakEnd ?? '13:00'),
        workRules: Array.isArray(body.workRules)
          ? body.workRules.map((rule: unknown) => String(rule))
          : [],
      });
      res.json({ settings: saved });
    } catch (error) {
      console.error('Admin update settings failed:', error);
      const mapped = mapDatabaseError(error, 'Gagal menyimpan pengaturan.');
      res.status(mapped.statusCode).json({ error: mapped.message });
    }
  }
);

// Client-side audit log writes are disabled; audit logging is strictly server-side.
app.post('/api/audit-logs', requireAuth, (_req: AuthRequest, res) => {
  res.status(403).json({
    error: 'Pencatatan log audit hanya dilakukan secara otomatis oleh server.',
  });
});

// Centralized Express error-handling middleware (prevents stack trace leaks)
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (
    typeof err === 'object' &&
    err !== null &&
    'type' in err &&
    (err as { type?: unknown }).type === 'entity.parse.failed'
  ) {
    res.status(400).json({ error: 'Format JSON pada permintaan tidak valid.' });
    return;
  }
  console.error('Unhandled server error:', err);
  if (res.headersSent) return;
  res.status(500).json({ error: 'Terjadi kesalahan internal pada server.' });
});

async function startServer() {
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

  const port = Number(process.env['PORT'] ?? 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`AbsenKu server listening on http://0.0.0.0:${port}`);
  });
}

if (!process.env['VERCEL']) {
  startServer();
}

export default app;