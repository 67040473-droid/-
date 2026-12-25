export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type BotArchetype = 'forager' | 'hunter' | 'skirmisher';

export interface PlayerColorOption {
  id: string;
  label: string;
  fill: string;
  highlight: string;
  shadow: string;
}

export interface OrbEntity {
  id: string;
  name: string;
  isPlayer: boolean;
  archetype?: BotArchetype;
  color: string;
  highlightColor: string;
  shadowColor: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  mass: number;
  targetAngle: number;
  lookAngle: number;
  dashCharge: number; // 0..1
  dashTimer: number; // remaining active dash seconds
  dashCooldown: number;
  ejectCooldown: number;
  squashX: number;
  squashY: number;
  hitFlash: number;
  alive: boolean;
  koTimer: number;
  invulnTimer: number;
  eatCount: number;
  kills: number;
  aiTimer: number;
  aiWanderAngle: number;
  comboCount: number;
  comboTimer: number;
  crownPulse: number;
  lastDashX: number;
  lastDashY: number;
}

export interface Pellet {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  mass: number;
  radius: number;
  color: string;
  kind: 'normal' | 'golden' | 'ejected' | 'remnant';
  life: number; // -1 for infinite
  phase: number;
}

export interface BursterHazard {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  mass: number;
  radius: number;
  spikes: number;
  rotation: number;
  fedCount: number;
  pulseTimer: number;
  cooldown: number;
}

export interface LeaderboardRow {
  id: string;
  name: string;
  mass: number;
  isPlayer: boolean;
  color: string;
  rank: number;
}

export interface EndRunSnapshot {
  finalMass: number;
  peakMass: number;
  bestMass: number;
  isNewBest: boolean;
  dotsEaten: number;
  kills: number;
  timeSeconds: number;
  bestRank: number;
  eatenBy: string | null;
}

export interface MinimapBlip {
  nx: number; // 0..1
  ny: number; // 0..1
  nr: number; // normalized radius
  kind: 'player' | 'threat' | 'prey' | 'golden' | 'hazard';
  color: string;
}

export interface HudSnapshot {
  phase: GamePhase;
  mass: number;
  peakMass: number;
  bestMass: number;
  rank: number;
  totalOrbs: number;
  dotsEaten: number;
  kills: number;
  comboCount: number;
  comboProgress: number; // 0..1
  dashCharge: number; // 0..1
  canEject: boolean;
  isCrownHolder: boolean;
  muted: boolean;
  elapsedSeconds: number;
  leaderboard: LeaderboardRow[];
  minimapBlips: MinimapBlip[];
  endRun: EndRunSnapshot | null;
}

export const ARENA_WIDTH = 2800;
export const ARENA_HEIGHT = 2800;
export const INITIAL_PLAYER_MASS = 18;
export const MIN_EJECT_MASS = 32;
export const EJECT_COST_MASS = 8;
export const BURSTER_BASE_MASS = 52;
export const BURSTER_FED_THRESHOLD = 4;
export const EAT_MASS_RATIO = 1.15;
export const TARGET_PELLETS = 260;
export const TARGET_GOLDEN_PELLETS = 14;
export const TARGET_BOTS = 11;
export const TARGET_HAZARDS = 9;
export const COMBO_WINDOW_SECONDS = 2.4;
export const DASH_DURATION_SECONDS = 0.24;
export const DASH_COOLDOWN_SECONDS = 0.35;
export const BASE_ORB_SPEED = 245;

export const PLAYER_COLORS: PlayerColorOption[] = [
  {
    id: 'jade',
    label: 'เขียวหยก',
    fill: '#149B6B',
    highlight: '#52D1A0',
    shadow: '#0B6B49',
  },
  {
    id: 'terracotta',
    label: 'ส้มอิฐ',
    fill: '#E65A2E',
    highlight: '#FF926E',
    shadow: '#A83815',
  },
  {
    id: 'cobalt',
    label: 'น้ำเงินโคบอลต์',
    fill: '#2463EB',
    highlight: '#70A1FF',
    shadow: '#163F9E',
  },
  {
    id: 'plum',
    label: 'ม่วงพลัม',
    fill: '#7C3AED',
    highlight: '#B488FF',
    shadow: '#521FA8',
  },
  {
    id: 'amber',
    label: 'ทองอำพัน',
    fill: '#D97706',
    highlight: '#FBBF24',
    shadow: '#92400E',
  },
];

export const PELLET_PALETTE: string[] = [
  '#E63946',
  '#F77F00',
  '#2A9D8F',
  '#2463EB',
  '#8B5CF6',
  '#EC4899',
  '#10B981',
  '#F59E0B',
];

export const BOT_NAMES: string[] = [
  'น้องกลม',
  'ปุ๊กปิ๊ก',
  'เจ้าเม็ด',
  'บ๊อบบี้',
  'ส้มจี๊ด',
  'ไข่ต้ม',
  'หมูเด้ง',
  'ใบเตย',
  'ชาเขียว',
  'ลูกชิ้น',
  'กะทิ',
  'โมจิ',
  'บัวลอย',
  'เฉาก๊วย',
  'มะพร้าว',
  'ข้าวเหนียว',
];

export const BOT_PALETTES: Array<{ fill: string; highlight: string; shadow: string }> = [
  { fill: '#DC2626', highlight: '#F87171', shadow: '#991B1B' },
  { fill: '#0D9488', highlight: '#5EEAD4', shadow: '#115E59' },
  { fill: '#EA580C', highlight: '#FDBA74', shadow: '#9A3412' },
  { fill: '#4F46E5', highlight: '#A5B4FC', shadow: '#3730A3' },
  { fill: '#BE185D', highlight: '#F472B6', shadow: '#831843' },
  { fill: '#0284C7', highlight: '#7DD3FC', shadow: '#075985' },
  { fill: '#65A30D', highlight: '#BEF264', shadow: '#3F6212' },
  { fill: '#9333EA', highlight: '#D8B4FE', shadow: '#581C87' },
];
