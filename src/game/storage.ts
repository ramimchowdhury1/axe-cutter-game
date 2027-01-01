import type { AudioSettings, CustomClipSlot, PersistedState, SpeedMultiplier, Team } from './types';

const STATE_KEY = 'axeCutterBallDrop_v2';
const LEGACY_KEY = 'ballDrop';
const DB_NAME = 'axeCutterMediaDB';
const DB_VERSION = 1;
const MEDIA_STORE = 'media';

export const DEFAULT_AUDIO: AudioSettings = {
  muted: false,
  commentatorVol: 0.9,
  crowdVol: 0.45,
  sfxVol: 0.75,
  musicVol: 0.25,
  voiceURI: '',
};

export const DEFAULT_STATE: PersistedState = {
  score: [0, 0],
  matches: [0, 0],
  target: 1000,
  speed: 1,
  layoutMode: 'auto',
  recentDrops: [],
  streakTeam: null,
  streakCount: 0,
  bestStreak: [0, 0],
  matchElapsedSec: 0,
  history: [],
  audio: { ...DEFAULT_AUDIO },
  names: ['Messi', 'Ronaldo'],
  fairnessCounts: [0, 0],
};

function sanitizeSpeed(v: unknown): SpeedMultiplier {
  if (v === 1 || v === 2 || v === 5 || v === 10) return v;
  return 1;
}

function sanitizePair(v: unknown, fallback: [number, number]): [number, number] {
  if (Array.isArray(v) && v.length === 2) {
    const a = Number(v[0]);
    const b = Number(v[1]);
    if (Number.isFinite(a) && Number.isFinite(b) && a >= 0 && b >= 0) {
      return [Math.floor(a), Math.floor(b)];
    }
  }
  return fallback;
}

export function loadPersistedState(): PersistedState {
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      const target = Math.max(1, Math.min(99999, Math.floor(Number(parsed.target) || 1000)));
      const recentDrops = Array.isArray(parsed.recentDrops)
        ? parsed.recentDrops.filter((x): x is Team => x === 0 || x === 1).slice(-24)
        : [];
      const audio: AudioSettings = {
        muted: Boolean(parsed.audio?.muted),
        commentatorVol: clamp01(parsed.audio?.commentatorVol, DEFAULT_AUDIO.commentatorVol),
        crowdVol: clamp01(parsed.audio?.crowdVol, DEFAULT_AUDIO.crowdVol),
        sfxVol: clamp01(parsed.audio?.sfxVol, DEFAULT_AUDIO.sfxVol),
        musicVol: clamp01(parsed.audio?.musicVol, DEFAULT_AUDIO.musicVol),
        voiceURI: typeof parsed.audio?.voiceURI === 'string' ? parsed.audio.voiceURI : '',
      };
      const names: [string, string] =
        Array.isArray(parsed.names) && parsed.names.length === 2
          ? [
              String(parsed.names[0] || 'Messi').slice(0, 14),
              String(parsed.names[1] || 'Ronaldo').slice(0, 14),
            ]
          : ['Messi', 'Ronaldo'];

      return {
        score: sanitizePair(parsed.score, [0, 0]),
        matches: sanitizePair(parsed.matches, [0, 0]),
        target,
        speed: sanitizeSpeed(parsed.speed),
        layoutMode:
          parsed.layoutMode === 'classic' ||
          parsed.layoutMode === 'pinball' ||
          parsed.layoutMode === 'vortex' ||
          parsed.layoutMode === 'whistle' ||
          parsed.layoutMode === 'auto'
            ? parsed.layoutMode
            : 'auto',
        recentDrops,
        streakTeam: parsed.streakTeam === 0 || parsed.streakTeam === 1 ? parsed.streakTeam : null,
        streakCount: Math.max(0, Math.floor(Number(parsed.streakCount) || 0)),
        bestStreak: sanitizePair(parsed.bestStreak, [0, 0]),
        matchElapsedSec: Math.max(0, Number(parsed.matchElapsedSec) || 0),
        history: Array.isArray(parsed.history) ? parsed.history.slice(0, 50) : [],
        audio,
        names,
        fairnessCounts: sanitizePair(parsed.fairnessCounts, [0, 0]),
      };
    }

    // Seamless migration from prototype's localStorage key
    const legacyRaw = localStorage.getItem(LEGACY_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw);
      return {
        ...DEFAULT_STATE,
        score: sanitizePair(legacy?.score, [0, 0]),
        matches: sanitizePair(legacy?.matches, [0, 0]),
        target: Math.max(1, Math.min(99999, Math.floor(Number(legacy?.target) || 1000))),
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return { ...DEFAULT_STATE, audio: { ...DEFAULT_AUDIO } };
}

export function savePersistedState(state: PersistedState): void {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota errors
  }
}

function clamp01(val: unknown, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(1, n));
}

// ---------- IndexedDB for custom player photos & audio clips ----------

export type MediaKey = 'photo_0' | 'photo_1' | `clip_${CustomClipSlot}`;

export interface StoredMedia {
  blob: Blob;
  name: string;
  type: string;
}

function openMediaDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(MEDIA_STORE)) {
        db.createObjectStore(MEDIA_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveMediaFile(key: MediaKey, file: File): Promise<StoredMedia> {
  const entry: StoredMedia = {
    blob: file,
    name: file.name,
    type: file.type,
  };
  try {
    const db = await openMediaDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(MEDIA_STORE, 'readwrite');
      tx.objectStore(MEDIA_STORE).put(entry, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Proceed with in-memory URL even if IndexedDB is restricted
  }
  return entry;
}

export async function loadMediaFile(key: MediaKey): Promise<StoredMedia | null> {
  try {
    const db = await openMediaDB();
    const result = await new Promise<StoredMedia | null>((resolve, reject) => {
      const tx = db.transaction(MEDIA_STORE, 'readonly');
      const req = tx.objectStore(MEDIA_STORE).get(key);
      req.onsuccess = () => resolve((req.result as StoredMedia) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function deleteMediaFile(key: MediaKey): Promise<void> {
  try {
    const db = await openMediaDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(MEDIA_STORE, 'readwrite');
      tx.objectStore(MEDIA_STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore errors
  }
}
