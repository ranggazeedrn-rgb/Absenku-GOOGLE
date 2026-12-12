const SOUND_PREF_KEY = 'absenku_admin_reset_sound_enabled';

let sharedAudioCtx: AudioContext | null = null;
let audioUnlockAttached = false;

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

function ensureAudioContext(): AudioContext | null {
  const Ctor = getAudioContextConstructor();
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  return sharedAudioCtx;
}

export function getResetSoundEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(SOUND_PREF_KEY);
    return raw !== 'false';
  } catch {
    return true;
  }
}

export function setResetSoundEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SOUND_PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

export function attachResetAudioUnlock(): () => void {
  if (typeof window === 'undefined' || audioUnlockAttached) {
    return () => {};
  }
  audioUnlockAttached = true;

  const unlock = () => {
    const ctx = ensureAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  };

  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });

  return () => {
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
    audioUnlockAttached = false;
  };
}

/**
 * Plays a pleasant, crisp three-note notification chime via Web Audio API.
 * Safe in headless browsers and when autoplay policies restrict AudioContext.
 */
export async function playResetAlertChime(force = false): Promise<boolean> {
  if (!force && !getResetSoundEnabled()) {
    return false;
  }

  const ctx = ensureAudioContext();
  if (!ctx) return false;

  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (ctx.state !== 'running') {
      return false;
    }

    const now = ctx.currentTime;
    // Three-note crisp chime: A5 -> C#6 -> E6
    const notes = [
      { freq: 880, offset: 0, duration: 0.16, peak: 0.12 },
      { freq: 1108.73, offset: 0.11, duration: 0.18, peak: 0.14 },
      { freq: 1318.51, offset: 0.23, duration: 0.32, peak: 0.16 },
    ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, now + note.offset);

      gain.gain.setValueAtTime(0.0001, now + note.offset);
      gain.gain.exponentialRampToValueAtTime(note.peak, now + note.offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + note.offset + note.duration);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + note.offset);
      osc.stop(now + note.offset + note.duration + 0.02);
    }

    return true;
  } catch {
    return false;
  }
}
