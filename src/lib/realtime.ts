import type { Response } from 'express';
import type { PasswordResetRequestItem } from '../types/absenku.js';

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

const adminSseClients = new Set<Response>();

export function addAdminSseClient(res: Response): () => void {
  adminSseClients.add(res);
  return () => {
    adminSseClients.delete(res);
  };
}

export function broadcastAdminRealtimeEvent(event: AdminRealtimeEvent): void {
  if (adminSseClients.size === 0) return;
  const payload = `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
  for (const client of adminSseClients) {
    try {
      client.write(payload);
    } catch {
      adminSseClients.delete(client);
    }
  }
}
