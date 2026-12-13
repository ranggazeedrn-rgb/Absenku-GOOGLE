import type { UserRole } from '../types/absenku.js';

export class RepositoryError extends Error {
  statusCode: number;
  pgCode?: string;

  constructor(statusCode: number, message: string, options?: { cause?: unknown; pgCode?: string }) {
    super(message, options?.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'RepositoryError';
    this.statusCode = statusCode;
    this.pgCode = options?.pgCode;
  }
}

/**
 * Converts empty strings, whitespace-only strings, null, or undefined into SQL `null`.
 */
export function toNullableString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Normalizes a non-empty string or falls back to a default value.
 */
export function toTrimmedOrFallback(value: unknown, fallback: string): string {
  const normalized = toNullableString(value);
  return normalized ?? fallback;
}

/**
 * Extracts PostgreSQL SQLSTATE error code from direct pg errors or Drizzle-wrapped `cause` chains.
 */
export function extractPgErrorCode(error: unknown): {
  code?: string;
  constraint?: string;
  detail?: string;
  column?: string;
} {
  let current: unknown = error;
  const visited = new Set<unknown>();

  while (current && typeof current === 'object' && !visited.has(current)) {
    visited.add(current);
    const rec = current as Record<string, unknown>;
    if (typeof rec['code'] === 'string' && /^[0-9A-Z]{5}$/.test(rec['code'])) {
      return {
        code: rec['code'],
        constraint: typeof rec['constraint'] === 'string' ? rec['constraint'] : undefined,
        detail: typeof rec['detail'] === 'string' ? rec['detail'] : undefined,
        column: typeof rec['column'] === 'string' ? rec['column'] : undefined,
      };
    }
    current = rec['cause'] ?? rec['originalError'] ?? rec['error'];
  }

  return {};
}

/**
 * Maps PostgreSQL error codes and RepositoryError instances into clear Indonesian user-facing messages.
 */
export function mapDatabaseError(
  error: unknown,
  fallbackMessage = 'Terjadi gangguan pada basis data. Silakan coba beberapa saat lagi.'
): { statusCode: number; message: string; pgCode?: string } {
  if (error instanceof RepositoryError) {
    return {
      statusCode: error.statusCode,
      message: error.message,
      pgCode: error.pgCode,
    };
  }

  const pg = extractPgErrorCode(error);
  if (pg.code === '23505') {
    const hint = `${pg.constraint ?? ''} ${pg.detail ?? ''}`.toLowerCase();
    if (hint.includes('email')) {
      return {
        statusCode: 409,
        message: 'Email sudah terdaftar pada pengguna lain.',
        pgCode: pg.code,
      };
    }
    if (hint.includes('nis') || hint.includes('nim') || hint.includes('identity')) {
      return {
        statusCode: 409,
        message: 'Nomor identitas (NIS/NIM) sudah terdaftar pada pengguna lain.',
        pgCode: pg.code,
      };
    }
    return {
      statusCode: 409,
      message: 'Email atau nomor identitas sudah terdaftar.',
      pgCode: pg.code,
    };
  }

  if (pg.code === '23503') {
    return {
      statusCode: 400,
      message: 'Data relasi (Peran / Angkatan / Penempatan / Unit Kerja) tidak valid.',
      pgCode: pg.code,
    };
  }

  if (pg.code === '23502') {
    return {
      statusCode: 400,
      message: pg.column
        ? `Kolom wajib (${pg.column}) belum lengkap.`
        : 'Kolom wajib belum lengkap.',
      pgCode: pg.code,
    };
  }

  if (pg.code === '22P02') {
    return {
      statusCode: 400,
      message: 'Format data yang dikirim tidak sesuai dengan tipe kolom database.',
      pgCode: pg.code,
    };
  }

  if (pg.code === '22001') {
    return {
      statusCode: 400,
      message: 'Panjang teks melebihi batas maksimum yang diizinkan.',
      pgCode: pg.code,
    };
  }

  return {
    statusCode: 500,
    message: fallbackMessage,
    pgCode: pg.code,
  };
}

export interface SanitizedAdminUserInput {
  id: string | null;
  name: string;
  email: string;
  password: string | null;
  role: UserRole;
  customRoleId: string | null;
  nis: string | null;
  kelas: string | null;
  jurusan: string | null;
  fakultas: string | null;
  jabatan: string | null;
  programStudi: string | null;
  schoolOrigin: string | null;
  studentInfo: string | null;
  phone: string;
  active: boolean;
  cohortId: string | null;
  pembimbingId: string | null;
  locationId: string | null;
}

/**
 * Sanitizes incoming POST /api/admin/users payload so empty strings become `null`
 * and field aliases (roleId, workUnitId, supervisorId) are consistently handled.
 */
export function sanitizeAdminUserPayload(raw: unknown): SanitizedAdminUserInput {
  const body = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;

  const name = toNullableString(body['name']);
  const emailRaw = toNullableString(body['email']);
  if (!name || name.length < 3) {
    throw new RepositoryError(400, 'Nama lengkap pengguna wajib diisi minimal 3 karakter.');
  }
  if (!emailRaw || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw)) {
    throw new RepositoryError(400, 'Format email pengguna tidak valid.');
  }

  const rawRole = body['role'];
  const role: UserRole =
    rawRole === 'siswa' || rawRole === 'pembimbing' || rawRole === 'admin' ? rawRole : 'siswa';
  if (rawRole !== undefined && rawRole !== 'siswa' && rawRole !== 'pembimbing' && rawRole !== 'admin') {
    throw new RepositoryError(400, 'Peran dasar pengguna tidak valid.');
  }

  const password = toNullableString(body['password']);
  if (password !== null && password.length < 6) {
    throw new RepositoryError(400, 'Kata sandi minimal 6 karakter.');
  }

  const customRoleId = toNullableString(body['customRoleId'] ?? body['roleId']);
  const isSiswa = role === 'siswa';

  return {
    id: toNullableString(body['id']),
    name,
    email: emailRaw.toLowerCase(),
    password,
    role,
    customRoleId,
    nis: isSiswa ? toNullableString(body['nis'] ?? body['nisn'] ?? body['nip']) : null,
    kelas: isSiswa ? toNullableString(body['kelas']) : null,
    jurusan: toNullableString(body['jurusan']),
    fakultas: isSiswa ? null : toNullableString(body['fakultas']),
    jabatan: isSiswa ? null : toNullableString(body['jabatan']),
    programStudi: isSiswa ? null : toNullableString(body['programStudi']),
    schoolOrigin: isSiswa ? toNullableString(body['schoolOrigin']) : null,
    studentInfo: isSiswa ? toNullableString(body['studentInfo']) : null,
    phone: toTrimmedOrFallback(body['phone'], '-'),
    active: body['active'] !== false,
    cohortId: isSiswa ? toNullableString(body['cohortId']) : null,
    pembimbingId: isSiswa ? toNullableString(body['pembimbingId'] ?? body['supervisorId']) : null,
    locationId: isSiswa
      ? toNullableString(body['locationId'] ?? body['workUnitId'] ?? body['placementId'])
      : null,
  };
}