import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  BASE_ORB_SPEED,
  EAT_MASS_RATIO,
  type LeaderboardRow,
} from './types';

/**
 * Convert orb mass to world-space visual & collision radius.
 * Scales smoothly as sqrt(mass) so area grows proportionally with mass eaten.
 */
export function massToRadius(mass: number): number {
  const safeMass = Math.max(1, mass);
  return Math.sqrt(safeMass) * 3.15 + 10;
}

/**
 * Convert orb mass to maximum movement speed.
 * Larger orbs move with satisfying weight while staying playable.
 */
export function massToSpeed(
  mass: number,
  baseSpeed: number = BASE_ORB_SPEED,
  isDashing: boolean = false
): number {
  const safeMass = Math.max(1, mass);
  const weightFactor = Math.pow(safeMass / 16, 0.22);
  const speed = Math.max(88, baseSpeed / Math.max(0.82, weightFactor));
  return isDashing ? speed * 2.18 : speed;
}

/**
 * Determine whether an attacker orb is large enough to swallow a defender orb.
 */
export function canConsumeOrb(attackerMass: number, defenderMass: number): boolean {
  if (attackerMass <= 0 || defenderMass <= 0) {
    return false;
  }
  return attackerMass >= defenderMass * EAT_MASS_RATIO;
}

/**
 * Determine if two orbs overlap deeply enough for the larger orb to swallow the smaller.
 */
export function isOrbOverlappingForEat(
  ax: number,
  ay: number,
  ar: number,
  bx: number,
  by: number,
  br: number
): boolean {
  const dx = ax - bx;
  const dy = ay - by;
  const eatDistance = Math.max(ar * 0.28, ar - br * 0.36);
  return dx * dx + dy * dy <= eatDistance * eatDistance;
}

/**
 * Determine if an orb overlaps a pellet/dewdrop to consume it.
 */
export function isPelletOverlappingForEat(
  ox: number,
  oy: number,
  or: number,
  px: number,
  py: number,
  pr: number
): boolean {
  const dx = ox - px;
  const dy = oy - py;
  const threshold = or + pr * 0.45;
  return dx * dx + dy * dy <= threshold * threshold;
}

/**
 * Compute bonus mass earned from consecutive quick pellet eats.
 */
export function computeComboBonus(comboCount: number, baseMass: number): number {
  if (comboCount < 4) {
    return 0;
  }
  const tier = Math.min(4, Math.floor(comboCount / 4));
  return Math.max(1, Math.round(baseMass * 0.25 * tier));
}

/**
 * Compute the resulting mass when an orb eats another orb.
 */
export function computeOrbAbsorbGain(defenderMass: number): number {
  return Math.max(4, Math.round(defenderMass * 0.82));
}

/**
 * Check if an orb collides with a spiky burster hazard and should burst.
 */
export function shouldBurstOnHazard(
  orbMass: number,
  hazardMass: number,
  ox: number,
  oy: number,
  or: number,
  hx: number,
  hy: number,
  hr: number
): boolean {
  if (orbMass < hazardMass * 1.15) {
    return false;
  }
  const dx = ox - hx;
  const dy = oy - hy;
  const triggerDist = or + hr * 0.35;
  return dx * dx + dy * dy <= triggerDist * triggerDist;
}

/**
 * Compute remaining mass and scattered pellet budget after hitting a spiky burster.
 */
export function computeHazardBurstSplit(orbMass: number): {
  remainingMass: number;
  scatteredMass: number;
  pelletCount: number;
} {
  const scatteredMass = Math.max(12, Math.round(orbMass * 0.28));
  const remainingMass = Math.max(18, orbMass - scatteredMass);
  const pelletCount = Math.min(18, Math.max(6, Math.round(scatteredMass / 4)));
  return { remainingMass, scatteredMass, pelletCount };
}

/**
 * Clamp an entity position so its body stays strictly inside the arena walls.
 */
export function clampToArena(
  x: number,
  y: number,
  radius: number,
  width: number = ARENA_WIDTH,
  height: number = ARENA_HEIGHT
): { x: number; y: number } {
  const minX = Math.min(radius, width * 0.5);
  const maxX = Math.max(radius, width - radius);
  const minY = Math.min(radius, height * 0.5);
  const maxY = Math.max(radius, height - radius);
  return {
    x: Math.min(maxX, Math.max(minX, x)),
    y: Math.min(maxY, Math.max(minY, y)),
  };
}

/**
 * Compute smooth dynamic camera zoom so growing orbs always have clear sightlines.
 */
export function computeCameraZoom(
  mass: number,
  viewportWidth: number,
  viewportHeight: number
): number {
  const minDim = Math.max(320, Math.min(viewportWidth, viewportHeight));
  const viewportScale = Math.min(1.22, Math.max(0.68, minDim / 780));
  const radius = massToRadius(mass);
  const growthZoom = 1 / Math.pow(radius / 24, 0.42);
  return Math.max(0.36, Math.min(1.24, growthZoom * viewportScale));
}

/**
 * Sort living orbs into a descending leaderboard with explicit 1-based ranks.
 */
export function evaluateLeaderboard(
  orbs: Array<{ id: string; name: string; mass: number; isPlayer: boolean; color: string; alive: boolean }>
): LeaderboardRow[] {
  const sorted = orbs
    .filter((o) => o.alive)
    .slice()
    .sort((a, b) => {
      if (b.mass !== a.mass) {
        return b.mass - a.mass;
      }
      if (a.isPlayer !== b.isPlayer) {
        return a.isPlayer ? -1 : 1;
      }
      return a.id.localeCompare(b.id);
    });

  return sorted.map((orb, idx) => ({
    id: orb.id,
    name: orb.name,
    mass: Math.round(orb.mass),
    isPlayer: orb.isPlayer,
    color: orb.color,
    rank: idx + 1,
  }));
}

/**
 * Format duration as M:SS for HUD and Game Over modals.
 */
export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

/**
 * Exponentially damp a value toward target independent of frame rate.
 */
export function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}
