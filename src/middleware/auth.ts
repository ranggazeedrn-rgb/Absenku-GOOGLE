import type { Request, Response, NextFunction } from 'express';
import { adminAuth } from '../lib/firebase-admin.js';
import { isSessionVersionValid, isThreePartJwt, verifySessionToken } from '../lib/security.js';
import {
  ensureDatabaseSeeded,
  findUserForAuth,
  getEffectivePermissionsForUser,
  upsertFirebaseUser,
} from '../db/repository.js';
import type { PermissionKey, User, UserRole } from '../types/absenku.js';
import { RepositoryError } from '../utils/userPayload.js';

export interface AuthRequest extends Request {
  authUser?: User;
  authTokenVersion?: number;
  permissions?: Set<PermissionKey>;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  let token = '';
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice('Bearer '.length).trim();
  }

  if (!token) {
    res.status(401).json({ error: 'Sesi tidak ditemukan atau token autentikasi kosong. Silakan masuk kembali.' });
    return;
  }

  try {
    await ensureDatabaseSeeded();

    const session = verifySessionToken(token);
    if (session) {
      const authState = await findUserForAuth(session.userId);
      if (!authState) {
        res.status(401).json({ error: 'Akun pengguna tidak ditemukan.' });
        return;
      }
      if (!isSessionVersionValid(session.sessionVersion, authState.tokenVersion)) {
        res.status(401).json({ error: 'Sesi telah dicabut atau kedaluwarsa. Silakan masuk ulang.' });
        return;
      }
      const dbUser = authState.user;
      if (!dbUser.active) {
        res.status(403).json({ error: 'Akun Anda sedang dinonaktifkan oleh administrator.' });
        return;
      }
      req.authUser = dbUser;
      req.authTokenVersion = authState.tokenVersion;
      req.permissions = await getEffectivePermissionsForUser(dbUser);
      next();
      return;
    }

    if (!isThreePartJwt(token)) {
      res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir. Silakan masuk ulang.' });
      return;
    }

    let decoded: Awaited<ReturnType<typeof adminAuth.verifyIdToken>>;
    try {
      decoded = await adminAuth.verifyIdToken(token);
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code)
          : '';
      const msg = error instanceof Error ? error.message : String(error);
      console.warn(`Firebase token verification rejected${code ? ` (${code})` : ''}: ${msg}`);
      res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir. Silakan masuk ulang.' });
      return;
    }
    const firebaseUser = await upsertFirebaseUser({
      uid: decoded.uid,
      email: decoded.email ?? '',
      name: decoded.name ?? decoded.email?.split('@')[0] ?? 'Pengguna UMB',
      emailVerified: decoded.email_verified === true,
    });
    if (!firebaseUser.active) {
      res.status(403).json({ error: 'Akun Anda sedang dinonaktifkan oleh administrator.' });
      return;
    }
    const authState = await findUserForAuth(firebaseUser.id);
    if (!authState) {
      res.status(401).json({ error: 'Akun pengguna tidak ditemukan.' });
      return;
    }
    req.authUser = authState.user;
    req.authTokenVersion = authState.tokenVersion;
    req.permissions = await getEffectivePermissionsForUser(authState.user);
    next();
  } catch (error) {
    console.error('Auth middleware failed:', error);
    if (error instanceof RepositoryError && error.statusCode < 500) {
      res.status(error.statusCode).json({ error: error.message });
      return;
    }
    res.status(500).json({ error: 'Terjadi gangguan pada server. Silakan coba beberapa saat lagi.' });
  }
};

export const requireRole = (...allowedRoles: UserRole[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Autentikasi diperlukan.' });
      return;
    }
    if (!allowedRoles.includes(req.authUser.role)) {
      res.status(403).json({ error: 'Anda tidak memiliki hak akses untuk tindakan ini.' });
      return;
    }
    next();
  };
};

export const requirePermission = (...requiredAny: PermissionKey[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser || !req.permissions) {
      res.status(401).json({ error: 'Autentikasi diperlukan.' });
      return;
    }
    const allowed = requiredAny.some((perm) => req.permissions!.has(perm));
    if (!allowed) {
      res.status(403).json({
        error: 'Hak akses menu atau tindakan ini tidak diizinkan untuk peran Anda.',
      });
      return;
    }
    next();
  };
};