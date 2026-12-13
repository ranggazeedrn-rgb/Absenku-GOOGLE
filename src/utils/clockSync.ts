import { INDONESIAN_DAYS, INDONESIAN_MONTHS } from './attendanceLogic.js';

export interface SynchronizedWibTime {
  timestampMs: number;
  dateIso: string;
  hours: number;
  minutes: number;
  seconds: number;
  milliseconds: number;
  timeFormatted: string; // "14:25:36"
  timeWithMillis: string; // "14:25:36.782"
  millisFormatted: string; // "782"
  hmFormatted: string; // "14:25"
  fullDateIndonesian: string;
  offsetMs: number;
  rttMs: number;
  isSynchronized: boolean;
}

// Global clock offset state (client Date.now() + clockOffsetMs = server time)
let clockOffsetMs = 0;
let clockRttMs = 0;
let lastSyncTimestampMs = 0;
let isClockSynchronized = false;

export function setClockOffset(offsetMs: number, rttMs = 0): void {
  clockOffsetMs = Math.round(offsetMs);
  clockRttMs = Math.max(0, Math.round(rttMs));
  lastSyncTimestampMs = Date.now();
  isClockSynchronized = true;
}

export function getClockOffset(): number {
  return clockOffsetMs;
}

export function getClockRtt(): number {
  return clockRttMs;
}

export function isClockSynced(): boolean {
  return isClockSynchronized;
}

export function resetClockSync(): void {
  clockOffsetMs = 0;
  clockRttMs = 0;
  lastSyncTimestampMs = 0;
  isClockSynchronized = false;
}

/**
 * Returns current authoritative time in milliseconds (Date.now() + server offset).
 */
export function getSynchronizedNowMs(): number {
  return Date.now() + clockOffsetMs;
}

/**
 * Calculates clock offset using Cristian's algorithm:
 * offset = serverTimeMs + (rtt / 2) - clientReceiveMs
 */
export function calculateCristianOffset(
  clientSendMs: number,
  serverTimeMs: number,
  clientReceiveMs: number
): { offsetMs: number; rttMs: number } {
  const rttMs = Math.max(0, clientReceiveMs - clientSendMs);
  const estimatedServerNow = serverTimeMs + rttMs / 2;
  const offsetMs = Math.round(estimatedServerNow - clientReceiveMs);
  return { offsetMs, rttMs };
}

/**
 * Applies a server time ping timestamp (e.g. from SSE heartbeat)
 */
export function applyServerTimePing(serverTimestampMs: number): void {
  if (!Number.isFinite(serverTimestampMs) || serverTimestampMs <= 0) return;
  // If we already have a measured offset, gently smooth sudden drift
  const directOffset = serverTimestampMs - Date.now();
  if (!isClockSynchronized) {
    setClockOffset(directOffset, 20);
  } else {
    // Exponential smoothing with alpha = 0.2 to avoid jumps
    clockOffsetMs = Math.round(clockOffsetMs * 0.8 + directOffset * 0.2);
    lastSyncTimestampMs = Date.now();
  }
}

/**
 * Converts a UTC timestamp or Date to WIB (UTC+7) time parts with millisecond precision.
 */
export function getSynchronizedWibTime(
  source: Date | number = getSynchronizedNowMs()
): SynchronizedWibTime {
  const ms = typeof source === 'number' ? source : source.getTime();
  const dateObj = new Date(ms);

  const utcMs = dateObj.getTime() + dateObj.getTimezoneOffset() * 60_000;
  const wibDate = new Date(utcMs + 7 * 3_600_000);

  const year = wibDate.getFullYear();
  const monthIdx = wibDate.getMonth();
  const dayOfMonth = wibDate.getDate();
  const dayOfWeek = wibDate.getDay();
  const hours = wibDate.getHours();
  const minutes = wibDate.getMinutes();
  const seconds = wibDate.getSeconds();
  const milliseconds = wibDate.getMilliseconds();

  const pad2 = (n: number) => String(n).padStart(2, '0');
  const pad3 = (n: number) => String(n).padStart(3, '0');

  const dateIso = `${year}-${pad2(monthIdx + 1)}-${pad2(dayOfMonth)}`;
  const timeFormatted = `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
  const millisFormatted = pad3(milliseconds);
  const timeWithMillis = `${timeFormatted}.${millisFormatted}`;
  const hmFormatted = `${pad2(hours)}:${pad2(minutes)}`;
  const fullDateIndonesian = `${INDONESIAN_DAYS[dayOfWeek]}, ${dayOfMonth} ${INDONESIAN_MONTHS[monthIdx]} ${year}`;

  return {
    timestampMs: ms,
    dateIso,
    hours,
    minutes,
    seconds,
    milliseconds,
    timeFormatted,
    timeWithMillis,
    millisFormatted,
    hmFormatted,
    fullDateIndonesian,
    offsetMs: clockOffsetMs,
    rttMs: clockRttMs,
    isSynchronized: isClockSynchronized,
  };
}

/**
 * Performs NTP-style multi-sample handshake with `/api/time`
 */
export async function syncClockWithServer(
  customFetch: typeof fetch = fetch
): Promise<{ offsetMs: number; rttMs: number; serverTimeMs: number }> {
  const samples: Array<{ offsetMs: number; rttMs: number; serverTimeMs: number }> = [];

  // 2 samples to pick minimum network jitter
  for (let i = 0; i < 2; i++) {
    const t0 = Date.now();
    try {
      const res = await customFetch('/api/time', {
        headers: { 'Cache-Control': 'no-cache' },
      });
      const t1 = Date.now();
      if (res.ok) {
        const data = (await res.json()) as { serverTimeMs?: number };
        if (typeof data.serverTimeMs === 'number' && Number.isFinite(data.serverTimeMs)) {
          const { offsetMs, rttMs } = calculateCristianOffset(t0, data.serverTimeMs, t1);
          samples.push({ offsetMs, rttMs, serverTimeMs: data.serverTimeMs });
        }
      }
    } catch {
      // Continue to next sample or fallback
    }
  }

  if (samples.length === 0) {
    // If offline or endpoint failed, keep existing offset
    return { offsetMs: clockOffsetMs, rttMs: clockRttMs, serverTimeMs: getSynchronizedNowMs() };
  }

  // Sort by lowest RTT (most accurate)
  samples.sort((a, b) => a.rttMs - b.rttMs);
  const best = samples[0]!;
  setClockOffset(best.offsetMs, best.rttMs);
  return best;
}
