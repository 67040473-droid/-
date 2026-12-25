import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canConsumeOrb,
  clampToArena,
  computeCameraZoom,
  computeComboBonus,
  computeHazardBurstSplit,
  computeOrbAbsorbGain,
  damp,
  evaluateLeaderboard,
  formatDuration,
  isOrbOverlappingForEat,
  isPelletOverlappingForEat,
  massToRadius,
  massToSpeed,
  shouldBurstOnHazard,
} from './rules';

test('massToRadius grows monotonically with mass', () => {
  const rSmall = massToRadius(10);
  const rMid = massToRadius(100);
  const rLarge = massToRadius(400);
  assert.ok(rSmall > 10);
  assert.ok(rMid > rSmall);
  assert.ok(rLarge > rMid);
  assert.ok(massToRadius(-5) >= 13);
});

test('massToSpeed slows down as orb gets larger and boosts when dashing', () => {
  const smallWalk = massToSpeed(18, 245, false);
  const bigWalk = massToSpeed(400, 245, false);
  const bigDash = massToSpeed(400, 245, true);
  assert.ok(smallWalk > bigWalk);
  assert.ok(bigDash > bigWalk * 2);
});

test('canConsumeOrb enforces mass ratio threshold', () => {
  assert.equal(canConsumeOrb(100, 80), true);
  assert.equal(canConsumeOrb(100, 95), false);
  assert.equal(canConsumeOrb(50, 50), false);
  assert.equal(canConsumeOrb(0, 10), false);
});

test('isOrbOverlappingForEat requires attacker to cover defender center area', () => {
  assert.equal(isOrbOverlappingForEat(0, 0, 50, 20, 0, 20), true);
  assert.equal(isOrbOverlappingForEat(0, 0, 50, 65, 0, 20), false);
});

test('isPelletOverlappingForEat detects edge contact properly', () => {
  assert.equal(isPelletOverlappingForEat(0, 0, 25, 27, 0, 6), true);
  assert.equal(isPelletOverlappingForEat(0, 0, 25, 40, 0, 6), false);
});

test('computeComboBonus rewards streaks without runaway inflation', () => {
  assert.equal(computeComboBonus(1, 2), 0);
  assert.equal(computeComboBonus(3, 2), 0);
  assert.ok(computeComboBonus(4, 4) >= 1);
  assert.ok(computeComboBonus(16, 4) > computeComboBonus(4, 4));
  assert.equal(computeComboBonus(100, 4), computeComboBonus(16, 4));
});

test('computeOrbAbsorbGain returns positive fraction of defender mass', () => {
  assert.equal(computeOrbAbsorbGain(100), 82);
  assert.equal(computeOrbAbsorbGain(1), 4);
});

test('shouldBurstOnHazard triggers only for orbs bigger than the burster', () => {
  assert.equal(shouldBurstOnHazard(40, 52, 0, 0, 30, 10, 0, 32), false);
  assert.equal(shouldBurstOnHazard(80, 52, 0, 0, 38, 25, 0, 32), true);
  assert.equal(shouldBurstOnHazard(80, 52, 0, 0, 38, 150, 0, 32), false);
});

test('computeHazardBurstSplit preserves minimum playable mass and scatters pellets', () => {
  const split = computeHazardBurstSplit(200);
  assert.equal(split.remainingMass + split.scatteredMass, 200);
  assert.ok(split.pelletCount >= 6);
  const tinySplit = computeHazardBurstSplit(25);
  assert.ok(tinySplit.remainingMass >= 18);
});

test('clampToArena keeps orb radius strictly inside walls', () => {
  const clamped = clampToArena(-50, 3000, 40, 2800, 2800);
  assert.equal(clamped.x, 40);
  assert.equal(clamped.y, 2760);
});

test('computeCameraZoom zooms out smoothly as orb grows', () => {
  const zSmall = computeCameraZoom(18, 1440, 900);
  const zHuge = computeCameraZoom(800, 1440, 900);
  assert.ok(zSmall > zHuge);
  assert.ok(zHuge >= 0.36);
});

test('evaluateLeaderboard sorts descending by mass and ignores dead orbs', () => {
  const board = evaluateLeaderboard([
    { id: 'b1', name: 'A', mass: 50, isPlayer: false, color: '#000', alive: true },
    { id: 'p', name: 'Player', mass: 120, isPlayer: true, color: '#111', alive: true },
    { id: 'b2', name: 'Dead', mass: 999, isPlayer: false, color: '#222', alive: false },
    { id: 'b3', name: 'B', mass: 80, isPlayer: false, color: '#333', alive: true },
  ]);
  assert.equal(board.length, 3);
  assert.equal(board[0].id, 'p');
  assert.equal(board[0].rank, 1);
  assert.equal(board[1].id, 'b3');
  assert.equal(board[1].rank, 2);
  assert.equal(board[2].id, 'b1');
  assert.equal(board[2].rank, 3);
});

test('formatDuration formats MM:SS cleanly', () => {
  assert.equal(formatDuration(0), '0:00');
  assert.equal(formatDuration(65), '1:05');
  assert.equal(formatDuration(125.9), '2:05');
});

test('damp moves monotonically toward target', () => {
  const mid = damp(0, 100, 5, 0.1);
  assert.ok(mid > 0 && mid < 100);
});
