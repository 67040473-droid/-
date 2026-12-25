import { PLAYER_COLORS } from './types';

const STORAGE_KEYS = {
  bestMass: 'metto_best_mass_v1',
  playerName: 'metto_player_name_v1',
  colorId: 'metto_color_id_v1',
  muted: 'metto_muted_v1',
};

export function loadBestMass(): number {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.bestMass);
    const parsed = raw ? Number.parseInt(raw, 10) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export function saveBestMass(mass: number): void {
  try {
    window.localStorage.setItem(STORAGE_KEYS.bestMass, String(Math.round(mass)));
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

export function loadPlayerName(): string {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.playerName);
    const cleaned = raw ? raw.trim().slice(0, 16) : '';
    return cleaned || 'ผู้เล่น';
  } catch {
    return 'ผู้เล่น';
  }
}

export function savePlayerName(name: string): void {
  try {
    window.localStorage.setItem(STORAGE_KEYS.playerName, name.trim().slice(0, 16) || 'ผู้เล่น');
  } catch {
    // Ignore storage errors
  }
}

export function loadColorId(): string {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.colorId);
    if (raw && PLAYER_COLORS.some((c) => c.id === raw)) {
      return raw;
    }
    return PLAYER_COLORS[0].id;
  } catch {
    return PLAYER_COLORS[0].id;
  }
}

export function saveColorId(colorId: string): void {
  try {
    window.localStorage.setItem(STORAGE_KEYS.colorId, colorId);
  } catch {
    // Ignore storage errors
  }
}

export function loadMuted(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEYS.muted) === '1';
  } catch {
    return false;
  }
}

export function saveMuted(muted: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEYS.muted, muted ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}
