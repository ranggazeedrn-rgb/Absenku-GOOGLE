import type { Response } from 'express';
import type {
  AttendanceRecord,
  JournalEntry,
  LeaveRequest,
  PasswordResetRequestItem,
  PermissionKey,
  PklEvaluation,
  User,
} from '../types/absenku.js';

export type RealtimeAppEvent =
  | {
      type: 'journal_updated';
      journal: JournalEntry;
      studentId: string;
      pembimbingId: string;
      decision: 'disetujui' | 'revisi';
      message: string;
      timestampMs: number;
    }
  | {
      type: 'journal_created';
      journal: JournalEntry;
      studentId: string;
      pembimbingId: string;
      message: string;
      timestampMs: number;
    }
  | {
      type: 'leave_updated';
      leave: LeaveRequest;
      studentId: string;
      pembimbingId: string;
      decision?: 'disetujui' | 'ditolak' | 'dibatalkan';
      message: string;
      timestampMs: number;
    }
  | {
      type: 'leave_created';
      leave: LeaveRequest;
      studentId: string;
      pembimbingId: string;
      message: string;
      timestampMs: number;
    }
  | {
      type: 'attendance_updated';
      record: AttendanceRecord;
      studentId: string;
      pembimbingId?: string;
      message: string;
      timestampMs: number;
    }
  | {
      type: 'evaluation_updated';
      evaluation: PklEvaluation;
      studentId: string;
      pembimbingId?: string;
      timestampMs: number;
    }
  | {
      type: 'password_reset_new';
      request: PasswordResetRequestItem;
      timestampMs: number;
    }
  | {
      type: 'password_reset_updated';
      requestId: string;
      status: PasswordResetRequestItem['status'];
      timestampMs: number;
    }
  | {
      type: 'data_invalidated';
      domain: 'journals' | 'leaves' | 'attendance' | 'users' | 'all';
      targetUserIds?: string[];
      adminOnly?: boolean;
      timestampMs: number;
    }
  | {
      type: 'time_sync';
      serverTimeMs: number;
    };

export type AdminRealtimeEvent =
  | {
      type: 'password_reset_new';
      request: PasswordResetRequestItem;
      timestampMs: number;
    }
  | {
      type: 'password_reset_updated';
      requestId: string;
      status: PasswordResetRequestItem['status'];
      timestampMs: number;
    };

export interface RealtimeRecipient {
  user: Pick<User, 'id' | 'role' | 'active'>;
  permissions?: Set<PermissionKey>;
}

interface ConnectedClient extends RealtimeRecipient {
  id: string;
  res: Response;
  connectedAtMs: number;
}

const connectedClients = new Map<string, ConnectedClient>();

function canManagePasswordResets(recipient: RealtimeRecipient): boolean {
  // Menu permission admin-pengguna is view-only; reset requests carry
  // account-recovery data, so only the action permission (or the primary
  // admin, whose effective permissions always include it) may receive them.
  return (
    recipient.user.id === 'adm-1' ||
    Boolean(recipient.permissions?.has('action.manage_users'))
  );
}

export function canClientReceiveRealtimeEvent(
  recipient: RealtimeRecipient,
  event: RealtimeAppEvent
): boolean {
  if (!recipient.user.active) {
    return false;
  }

  switch (event.type) {
    case 'time_sync':
      return true;

    case 'password_reset_new':
    case 'password_reset_updated':
      return canManagePasswordResets(recipient);

    case 'journal_updated':
    case 'journal_created':
    case 'leave_updated':
    case 'leave_created':
      return (
        canManagePasswordResets(recipient) ||
        recipient.user.id === event.studentId ||
        (recipient.user.role === 'pembimbing' && recipient.user.id === event.pembimbingId)
      );

    case 'attendance_updated':
      return (
        canManagePasswordResets(recipient) ||
        recipient.user.id === event.studentId ||
        (recipient.user.role === 'pembimbing' &&
          Boolean(event.pembimbingId) &&
          recipient.user.id === event.pembimbingId)
      );

    case 'evaluation_updated': {
      const targetPembimbingId = event.pembimbingId ?? event.evaluation.pembimbingId;
      if (recipient.user.id === event.studentId) {
        // Draft scores must never leak to the student; only final results.
        return event.evaluation.status === 'final';
      }
      return (
        canManagePasswordResets(recipient) ||
        (recipient.user.role === 'pembimbing' &&
          Boolean(targetPembimbingId) &&
          recipient.user.id === targetPembimbingId)
      );
    }

    case 'data_invalidated':
      if (event.adminOnly) {
        return canManagePasswordResets(recipient);
      }
      if (Array.isArray(event.targetUserIds) && event.targetUserIds.length > 0) {
        return (
          canManagePasswordResets(recipient) ||
          event.targetUserIds.includes(recipient.user.id)
        );
      }
      return canManagePasswordResets(recipient);
  }
}

export function addRealtimeClient(
  clientId: string,
  res: Response,
  user: User,
  permissions?: Set<PermissionKey>
): () => void {
  connectedClients.set(clientId, {
    id: clientId,
    res,
    user,
    permissions,
    connectedAtMs: Date.now(),
  });

  return () => {
    connectedClients.delete(clientId);
  };
}

export function broadcastRealtimeEvent(event: RealtimeAppEvent): void {
  if (connectedClients.size === 0) return;
  const payload = `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;

  for (const [id, client] of connectedClients.entries()) {
    if (!canClientReceiveRealtimeEvent(client, event)) {
      continue;
    }
    try {
      client.res.write(payload);
    } catch {
      connectedClients.delete(id);
    }
  }
}

// Backward-compatible alias for existing admin callers
export function addAdminSseClient(
  res: Response,
  adminUser?: User,
  permissions?: Set<PermissionKey>
): () => void {
  const user: User = adminUser ?? {
    id: 'legacy-admin',
    name: 'Admin',
    email: 'admin@system',
    role: 'admin',
    avatarInitials: 'AD',
    phone: '-',
    active: true,
  };
  return addRealtimeClient(
    `admin-${user.id}-${Math.random().toString(36).slice(2, 9)}`,
    res,
    user,
    permissions
  );
}

export function broadcastAdminRealtimeEvent(event: AdminRealtimeEvent): void {
  broadcastRealtimeEvent(event);
}

export function getConnectedClientCount(): number {
  return connectedClients.size;
}
