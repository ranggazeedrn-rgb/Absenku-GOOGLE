import type { Response } from 'express';
import type {
  AttendanceRecord,
  JournalEntry,
  LeaveRequest,
  PasswordResetRequestItem,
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
      message: string;
      timestampMs: number;
    }
  | {
      type: 'evaluation_updated';
      evaluation: PklEvaluation;
      studentId: string;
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

interface ConnectedClient {
  id: string;
  res: Response;
  user: User;
  connectedAtMs: number;
}

const connectedClients = new Map<string, ConnectedClient>();

export function addRealtimeClient(
  clientId: string,
  res: Response,
  user: User
): () => void {
  connectedClients.set(clientId, {
    id: clientId,
    res,
    user,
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
    try {
      client.res.write(payload);
    } catch {
      connectedClients.delete(id);
    }
  }
}

// Backward-compatible alias for existing admin callers
export function addAdminSseClient(res: Response): () => void {
  const dummyUser: User = {
    id: 'legacy-admin',
    name: 'Admin',
    email: 'admin@system',
    role: 'admin',
    avatarInitials: 'AD',
    phone: '-',
    active: true,
  };
  return addRealtimeClient(`admin-${Math.random().toString(36).slice(2, 9)}`, res, dummyUser);
}

export function broadcastAdminRealtimeEvent(event: AdminRealtimeEvent): void {
  broadcastRealtimeEvent(event);
}

export function getConnectedClientCount(): number {
  return connectedClients.size;
}
