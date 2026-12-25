import { SoundEngine } from './audio';
import {
  canConsumeOrb,
  clampToArena,
  computeCameraZoom,
  computeComboBonus,
  computeHazardBurstSplit,
  computeOrbAbsorbGain,
  damp,
  evaluateLeaderboard,
  isOrbOverlappingForEat,
  isPelletOverlappingForEat,
  massToRadius,
  massToSpeed,
  shouldBurstOnHazard,
} from './rules';
import { loadBestMass, loadMuted, saveBestMass, saveMuted } from './storage';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  BOT_NAMES,
  BOT_PALETTES,
  BURSTER_BASE_MASS,
  BURSTER_FED_THRESHOLD,
  COMBO_WINDOW_SECONDS,
  DASH_COOLDOWN_SECONDS,
  DASH_DURATION_SECONDS,
  EJECT_COST_MASS,
  INITIAL_PLAYER_MASS,
  MIN_EJECT_MASS,
  PELLET_PALETTE,
  PLAYER_COLORS,
  TARGET_BOTS,
  TARGET_GOLDEN_PELLETS,
  TARGET_HAZARDS,
  TARGET_PELLETS,
  type BotArchetype,
  type BursterHazard,
  type EndRunSnapshot,
  type GamePhase,
  type HudSnapshot,
  type MinimapBlip,
  type OrbEntity,
  type Pellet,
  type PlayerColorOption,
} from './types';

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  ring: boolean;
}

interface FloatingText {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  size: number;
}

const MAX_PARTICLES = 260;
const MAX_FLOATING_TEXTS = 48;

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onPhaseChange: (phase: GamePhase) => void;
}

export class GameEngine {
  private container: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private callbacks: EngineCallbacks;
  private sound: SoundEngine;
  private resizeObserver: ResizeObserver | null = null;

  private phase: GamePhase = 'title';
  private rafId: number = 0;
  private lastTimestamp: number = 0;
  private hudEmitAccum: number = 0;
  private worldTime: number = 0;
  private elapsedPlayTime: number = 0;
  private hitstopTimer: number = 0;
  private defeatBeatTimer: number = 0;
  private pendingGameOver: EndRunSnapshot | null = null;

  private viewportW: number = 1280;
  private viewportH: number = 720;
  private dpr: number = 1;

  private camX: number = ARENA_WIDTH * 0.5;
  private camY: number = ARENA_HEIGHT * 0.5;
  private camZoom: number = 0.9;
  private trauma: number = 0;

  private playerName: string = 'ผู้เล่น';
  private playerColor: PlayerColorOption = PLAYER_COLORS[0];
  private bestMass: number = 0;
  private peakMass: number = INITIAL_PLAYER_MASS;
  private bestRank: number = TARGET_BOTS + 1;
  private wasCrownHolder: boolean = false;
  private lastEatenBy: string | null = null;

  private nextPelletId: number = 1;
  private nextHazardId: number = 1;
  private nextBotId: number = 1;

  private orbs: OrbEntity[] = [];
  private pellets: Pellet[] = [];
  private hazards: BursterHazard[] = [];
  private particles: Particle[] = [];
  private particleCursor: number = 0;
  private floatingTexts: FloatingText[] = [];
  private textCursor: number = 0;

  private keysPressed: Set<string> = new Set();
  private usePointerControl: boolean = false;
  private pointerScreenX: number = 0;
  private pointerScreenY: number = 0;
  private pointerActive: boolean = false;
  private dashQueued: boolean = false;
  private ejectQueued: boolean = false;
  private isTouchDragging: boolean = false;
  private touchOriginX: number = 0;
  private touchOriginY: number = 0;
  private touchDirX: number = 0;
  private touchDirY: number = 0;

  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundMouseMove: (e: MouseEvent) => void;
  private boundMouseDown: (e: MouseEvent) => void;
  private boundContextMenu: (e: MouseEvent) => void;
  private boundTouchStart: (e: TouchEvent) => void;
  private boundTouchMove: (e: TouchEvent) => void;
  private boundTouchEnd: () => void;
  private boundBlur: () => void;
  private boundVisibility: () => void;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.sound = new SoundEngine(loadMuted());
    this.bestMass = loadBestMass();

    this.canvas = document.createElement('canvas');
    this.canvas.setAttribute('data-testid', 'game-canvas');
    this.canvas.setAttribute('aria-label', 'สนามเกมเม็ดโต');
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.tabIndex = 0;
    this.container.appendChild(this.canvas);

    const ctx = this.canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('Could not acquire 2D rendering context');
    }
    this.ctx = ctx;

    // Pre-allocate zero-GC pooled buffers
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        radius: 3,
        color: '#182026',
        alpha: 1,
        life: 0,
        maxLife: 0.4,
        ring: false,
      });
    }
    for (let i = 0; i < MAX_FLOATING_TEXTS; i++) {
      this.floatingTexts.push({
        active: false,
        x: 0,
        y: 0,
        vy: -40,
        text: '',
        color: '#182026',
        life: 0,
        maxLife: 0.8,
        size: 16,
      });
    }

    this.boundKeyDown = this.handleKeyDown.bind(this);
    this.boundKeyUp = this.handleKeyUp.bind(this);
    this.boundMouseMove = this.handleMouseMove.bind(this);
    this.boundMouseDown = this.handleMouseDown.bind(this);
    this.boundContextMenu = (e: MouseEvent) => e.preventDefault();
    this.boundTouchStart = this.handleTouchStart.bind(this);
    this.boundTouchMove = this.handleTouchMove.bind(this);
    this.boundTouchEnd = this.handleTouchEnd.bind(this);
    this.boundBlur = this.clearHeldInputs.bind(this);
    this.boundVisibility = () => {
      if (document.hidden) {
        this.clearHeldInputs();
      }
    };

    this.updateCanvasSize();
    this.resizeObserver = new ResizeObserver(() => this.updateCanvasSize());
    this.resizeObserver.observe(this.container);

    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('blur', this.boundBlur);
    document.addEventListener('visibilitychange', this.boundVisibility);
    this.canvas.addEventListener('mousemove', this.boundMouseMove);
    this.canvas.addEventListener('mousedown', this.boundMouseDown);
    this.canvas.addEventListener('contextmenu', this.boundContextMenu);
    this.canvas.addEventListener('touchstart', this.boundTouchStart, { passive: false });
    this.canvas.addEventListener('touchmove', this.boundTouchMove, { passive: false });
    this.canvas.addEventListener('touchend', this.boundTouchEnd);
    this.canvas.addEventListener('touchcancel', this.boundTouchEnd);

    this.initAmbientWorld();
    document.body.dataset.state = 'title';
    this.emitHud(true);

    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public setPlayerProfile(name: string, colorId: string): void {
    const cleaned = name.trim().slice(0, 16);
    this.playerName = cleaned || 'ผู้เล่น';
    const found = PLAYER_COLORS.find((c) => c.id === colorId);
    if (found) {
      this.playerColor = found;
    }
    const p = this.getPlayer();
    if (p) {
      p.name = this.playerName;
      p.color = this.playerColor.fill;
      p.highlightColor = this.playerColor.highlight;
      p.shadowColor = this.playerColor.shadow;
    }
    this.emitHud(true);
  }

  public startNewGame(): void {
    this.sound.unlock();
    this.clearHeldInputs();
    this.dashQueued = false;
    this.ejectQueued = false;
    this.hitstopTimer = 0;
    this.defeatBeatTimer = 0;
    this.pendingGameOver = null;
    this.elapsedPlayTime = 0;
    this.lastEatenBy = null;
    this.trauma = 0;
    this.peakMass = INITIAL_PLAYER_MASS;
    this.bestRank = TARGET_BOTS + 1;
    this.wasCrownHolder = false;

    this.pellets = [];
    this.hazards = [];
    this.orbs = [];
    this.clearPools();

    // Seed hazards first so player spawns cleanly away from them
    for (let i = 0; i < TARGET_HAZARDS; i++) {
      this.spawnHazard();
    }

    // Seed vibrant pellets across the petri dish
    for (let i = 0; i < TARGET_PELLETS; i++) {
      this.spawnPellet('normal');
    }
    for (let i = 0; i < TARGET_GOLDEN_PELLETS; i++) {
      this.spawnPellet('golden');
    }

    // Spawn player in open center space with gentle starter pellets nearby
    const playerSpawn = this.findSafeSpawn(massToRadius(INITIAL_PLAYER_MASS) + 120, true);
    const player: OrbEntity = {
      id: 'player',
      name: this.playerName,
      isPlayer: true,
      color: this.playerColor.fill,
      highlightColor: this.playerColor.highlight,
      shadowColor: this.playerColor.shadow,
      x: playerSpawn.x,
      y: playerSpawn.y,
      vx: 0,
      vy: 0,
      mass: INITIAL_PLAYER_MASS,
      targetAngle: 0,
      lookAngle: 0,
      dashCharge: 1,
      dashTimer: 0,
      dashCooldown: 0,
      ejectCooldown: 0,
      squashX: 1,
      squashY: 1,
      hitFlash: 0,
      alive: true,
      koTimer: 0,
      invulnTimer: 3.5,
      eatCount: 0,
      kills: 0,
      aiTimer: 0,
      aiWanderAngle: 0,
      comboCount: 0,
      comboTimer: 0,
      crownPulse: 0,
      lastDashX: playerSpawn.x,
      lastDashY: playerSpawn.y,
    };
    this.orbs.push(player);

    // Place a welcoming ring of nearby dots for instant gratifying first eats
    for (let i = 0; i < 10; i++) {
      const angle = (Math.PI * 2 * i) / 10;
      const dist = 78 + (i % 2) * 32;
      const pos = clampToArena(player.x + Math.cos(angle) * dist, player.y + Math.sin(angle) * dist, 18);
      const isStarterGolden = i === 0 || i === 5;
      this.pellets.push({
        id: this.nextPelletId++,
        x: pos.x,
        y: pos.y,
        vx: 0,
        vy: 0,
        mass: isStarterGolden ? 6 : 2,
        radius: isStarterGolden ? 10 : 7.5,
        color: isStarterGolden ? '#F59E0B' : PELLET_PALETTE[i % PELLET_PALETTE.length],
        kind: isStarterGolden ? 'golden' : 'normal',
        life: -1,
        phase: Math.random() * Math.PI * 2,
      });
    }

    // Spawn diverse AI bots at safe distances with approachable starting mass
    for (let i = 0; i < TARGET_BOTS; i++) {
      const startMass = i < 6 ? 12 + Math.random() * 12 : 18 + Math.random() * 20;
      this.spawnBot(startMass, true);
    }

    this.camX = player.x;
    this.camY = player.y;
    this.camZoom = computeCameraZoom(player.mass, this.viewportW, this.viewportH);

    this.setPhase('playing');
    this.canvas.focus({ preventScroll: true });
    this.emitHud(true);
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.clearHeldInputs();
      this.setPhase('paused');
      this.emitHud(true);
    } else if (this.phase === 'paused') {
      this.clearHeldInputs();
      this.setPhase('playing');
      this.canvas.focus({ preventScroll: true });
      this.emitHud(true);
    }
  }

  public returnToTitle(): void {
    this.clearHeldInputs();
    this.pendingGameOver = null;
    this.defeatBeatTimer = 0;
    this.initAmbientWorld();
    this.setPhase('title');
    this.emitHud(true);
  }

  public toggleMute(): void {
    const next = !this.sound.isMuted();
    this.sound.setMuted(next);
    saveMuted(next);
    this.emitHud(true);
  }

  public triggerDash(): void {
    this.sound.unlock();
    if (this.phase === 'playing') {
      this.dashQueued = true;
    }
  }

  public triggerEject(): void {
    this.sound.unlock();
    if (this.phase === 'playing') {
      this.ejectQueued = true;
    }
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('blur', this.boundBlur);
    document.removeEventListener('visibilitychange', this.boundVisibility);
    this.canvas.removeEventListener('mousemove', this.boundMouseMove);
    this.canvas.removeEventListener('mousedown', this.boundMouseDown);
    this.canvas.removeEventListener('contextmenu', this.boundContextMenu);
    this.canvas.removeEventListener('touchstart', this.boundTouchStart);
    this.canvas.removeEventListener('touchmove', this.boundTouchMove);
    this.canvas.removeEventListener('touchend', this.boundTouchEnd);
    this.canvas.removeEventListener('touchcancel', this.boundTouchEnd);
    if (this.canvas.parentElement === this.container) {
      this.container.removeChild(this.canvas);
    }
  }

  private setPhase(phase: GamePhase): void {
    this.phase = phase;
    document.body.dataset.state = phase;
    this.callbacks.onPhaseChange(phase);
  }

  private initAmbientWorld(): void {
    this.orbs = [];
    this.pellets = [];
    this.hazards = [];
    this.clearPools();
    for (let i = 0; i < TARGET_HAZARDS; i++) {
      this.spawnHazard();
    }
    for (let i = 0; i < TARGET_PELLETS; i++) {
      this.spawnPellet('normal');
    }
    for (let i = 0; i < TARGET_GOLDEN_PELLETS; i++) {
      this.spawnPellet('golden');
    }
    for (let i = 0; i < TARGET_BOTS + 1; i++) {
      this.spawnBot(20 + Math.random() * 95, false);
    }
    this.camX = ARENA_WIDTH * 0.5;
    this.camY = ARENA_HEIGHT * 0.5;
    this.camZoom = 0.72;
  }

  private updateCanvasSize(): void {
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(300, Math.floor(rect.width));
    const h = Math.max(200, Math.floor(rect.height));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.viewportW = w;
    this.viewportH = h;
    this.canvas.width = Math.floor(w * this.dpr);
    this.canvas.height = Math.floor(h * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  private screenToWorld(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
      x: this.camX + (sx - this.viewportW * 0.5) / this.camZoom,
      y: this.camY + (sy - this.viewportH * 0.5) / this.camZoom,
    };
  }

  private clearHeldInputs(): void {
    this.keysPressed.clear();
    this.isTouchDragging = false;
    this.touchDirX = 0;
    this.touchDirY = 0;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const target = e.target as HTMLElement | null;
    const isTyping = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');

    if (e.code === 'KeyM' && !isTyping) {
      e.preventDefault();
      this.toggleMute();
      return;
    }

    if (this.phase === 'title') {
      if (!isTyping && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        this.startNewGame();
      }
      return;
    }

    if (e.code === 'Escape' || e.code === 'KeyP') {
      e.preventDefault();
      this.togglePause();
      return;
    }

    if (e.code === 'KeyR' && !isTyping && (this.phase === 'playing' || this.phase === 'paused' || this.phase === 'gameover')) {
      e.preventDefault();
      this.startNewGame();
      return;
    }

    if (this.phase === 'gameover' && !isTyping && (e.code === 'Enter' || e.code === 'Space')) {
      e.preventDefault();
      this.startNewGame();
      return;
    }

    if (this.phase !== 'playing') {
      return;
    }

    const moveCodes = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
    if (moveCodes.includes(e.code)) {
      e.preventDefault();
      this.keysPressed.add(e.code);
      this.usePointerControl = false;
    }

    if (e.code === 'Space' && !e.repeat) {
      e.preventDefault();
      this.dashQueued = true;
    }

    if (e.code === 'KeyE' && !e.repeat) {
      e.preventDefault();
      this.ejectQueued = true;
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keysPressed.delete(e.code);
  }

  private handleMouseMove(e: MouseEvent): void {
    this.pointerScreenX = e.clientX;
    this.pointerScreenY = e.clientY;
    this.pointerActive = true;
    if (this.phase === 'playing') {
      this.usePointerControl = true;
    }
  }

  private handleMouseDown(e: MouseEvent): void {
    this.sound.unlock();
    if (this.phase !== 'playing') return;
    if (e.button === 0) {
      this.dashQueued = true;
    } else if (e.button === 2) {
      this.ejectQueued = true;
    }
  }

  private handleTouchStart(e: TouchEvent): void {
    this.sound.unlock();
    if (this.phase !== 'playing') return;
    if (e.touches.length > 0) {
      e.preventDefault();
      const t = e.touches[0];
      this.isTouchDragging = true;
      this.touchOriginX = t.clientX;
      this.touchOriginY = t.clientY;
      this.touchDirX = 0;
      this.touchDirY = 0;
      this.usePointerControl = false;
    }
  }

  private handleTouchMove(e: TouchEvent): void {
    if (!this.isTouchDragging || this.phase !== 'playing') return;
    if (e.touches.length > 0) {
      e.preventDefault();
      const t = e.touches[0];
      const dx = t.clientX - this.touchOriginX;
      const dy = t.clientY - this.touchOriginY;
      const len = Math.hypot(dx, dy);
      if (len > 8) {
        this.touchDirX = dx / len;
        this.touchDirY = dy / len;
      }
    }
  }

  private handleTouchEnd(): void {
    this.isTouchDragging = false;
    this.touchDirX = 0;
    this.touchDirY = 0;
  }

  private getPlayer(): OrbEntity | undefined {
    return this.orbs.find((o) => o.isPlayer && o.alive);
  }

  private findSafeSpawn(minClearance: number, preferCenter: boolean): { x: number; y: number } {
    for (let attempt = 0; attempt < 30; attempt++) {
      const margin = 180;
      let x: number;
      let y: number;
      if (preferCenter && attempt < 12) {
        x = ARENA_WIDTH * 0.5 + (Math.random() - 0.5) * 600;
        y = ARENA_HEIGHT * 0.5 + (Math.random() - 0.5) * 600;
      } else {
        x = margin + Math.random() * (ARENA_WIDTH - margin * 2);
        y = margin + Math.random() * (ARENA_HEIGHT - margin * 2);
      }

      let safe = true;
      for (let i = 0; i < this.hazards.length; i++) {
        const h = this.hazards[i];
        if (Math.hypot(x - h.x, y - h.y) < h.radius + minClearance) {
          safe = false;
          break;
        }
      }
      if (!safe) continue;
      for (let i = 0; i < this.orbs.length; i++) {
        const o = this.orbs[i];
        if (!o.alive) continue;
        if (Math.hypot(x - o.x, y - o.y) < massToRadius(o.mass) + minClearance) {
          safe = false;
          break;
        }
      }
      if (safe) return { x, y };
    }
    return { x: ARENA_WIDTH * 0.5, y: ARENA_HEIGHT * 0.5 };
  }

  private spawnPellet(kind: 'normal' | 'golden'): void {
    const margin = 60;
    const isGolden = kind === 'golden';
    this.pellets.push({
      id: this.nextPelletId++,
      x: margin + Math.random() * (ARENA_WIDTH - margin * 2),
      y: margin + Math.random() * (ARENA_HEIGHT - margin * 2),
      vx: 0,
      vy: 0,
      mass: isGolden ? 7 : 2,
      radius: isGolden ? 10.5 : 6 + Math.random() * 2.5,
      color: isGolden ? '#F59E0B' : PELLET_PALETTE[Math.floor(Math.random() * PELLET_PALETTE.length)],
      kind,
      life: -1,
      phase: Math.random() * Math.PI * 2,
    });
  }

  private spawnHazard(): void {
    const margin = 220;
    const x = margin + Math.random() * (ARENA_WIDTH - margin * 2);
    const y = margin + Math.random() * (ARENA_HEIGHT - margin * 2);
    const radius = massToRadius(BURSTER_BASE_MASS);
    this.hazards.push({
      id: this.nextHazardId++,
      x,
      y,
      vx: 0,
      vy: 0,
      mass: BURSTER_BASE_MASS,
      radius,
      spikes: 14,
      rotation: Math.random() * Math.PI * 2,
      fedCount: 0,
      pulseTimer: 0,
      cooldown: 0,
    });
  }

  private spawnBot(initialMass: number, keepAwayFromPlayer: boolean): void {
    const archetypes: BotArchetype[] = ['forager', 'hunter', 'skirmisher'];
    const archetype = archetypes[this.nextBotId % archetypes.length];
    const palette = BOT_PALETTES[this.nextBotId % BOT_PALETTES.length];
    const name = BOT_NAMES[this.nextBotId % BOT_NAMES.length];
    let pos = this.findSafeSpawn(massToRadius(initialMass) + 60, false);

    if (keepAwayFromPlayer) {
      const player = this.getPlayer();
      if (player) {
        for (let i = 0; i < 20 && Math.hypot(pos.x - player.x, pos.y - player.y) < 560; i++) {
          pos = this.findSafeSpawn(massToRadius(initialMass) + 60, false);
        }
      }
    }

    this.orbs.push({
      id: `bot-${this.nextBotId++}`,
      name,
      isPlayer: false,
      archetype,
      color: palette.fill,
      highlightColor: palette.highlight,
      shadowColor: palette.shadow,
      x: pos.x,
      y: pos.y,
      vx: 0,
      vy: 0,
      mass: initialMass,
      targetAngle: Math.random() * Math.PI * 2,
      lookAngle: 0,
      dashCharge: 1,
      dashTimer: 0,
      dashCooldown: 0,
      ejectCooldown: 0,
      squashX: 1,
      squashY: 1,
      hitFlash: 0,
      alive: true,
      koTimer: 0,
      invulnTimer: 1.0,
      eatCount: 0,
      kills: 0,
      aiTimer: Math.random() * 0.4,
      aiWanderAngle: Math.random() * Math.PI * 2,
      comboCount: 0,
      comboTimer: 0,
      crownPulse: 0,
      lastDashX: pos.x,
      lastDashY: pos.y,
    });
  }

  private clearPools(): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles[i].active = false;
    }
    for (let i = 0; i < MAX_FLOATING_TEXTS; i++) {
      this.floatingTexts[i].active = false;
    }
  }

  private spawnParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    radius: number,
    color: string,
    maxLife: number,
    ring: boolean = false
  ): void {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
    p.active = true;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.radius = radius;
    p.color = color;
    p.alpha = 1;
    p.life = 0;
    p.maxLife = maxLife;
    p.ring = ring;
  }

  private emitBurst(x: number, y: number, color: string, count: number, speed: number, radiusBase: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = speed * (0.45 + Math.random() * 0.75);
      this.spawnParticle(
        x,
        y,
        Math.cos(a) * spd,
        Math.sin(a) * spd,
        radiusBase * (0.6 + Math.random() * 0.7),
        color,
        0.28 + Math.random() * 0.25,
        false
      );
    }
  }

  private spawnRing(x: number, y: number, color: string, radius: number): void {
    this.spawnParticle(x, y, 0, 0, radius, color, 0.34, true);
  }

  private spawnFloatingText(x: number, y: number, text: string, color: string, size: number = 18): void {
    const ft = this.floatingTexts[this.textCursor];
    this.textCursor = (this.textCursor + 1) % MAX_FLOATING_TEXTS;
    ft.active = true;
    ft.x = x;
    ft.y = y;
    ft.vy = -52;
    ft.text = text;
    ft.color = color;
    ft.life = 0;
    ft.maxLife = 0.78;
    ft.size = size;
  }

  private loop = (timestamp: number): void => {
    const rawDt = (timestamp - this.lastTimestamp) / 1000;
    this.lastTimestamp = timestamp;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this.worldTime += dt;

    if (this.phase === 'title') {
      this.stepSimulation(dt, true);
      this.updateTitleCamera(dt);
    } else if (this.phase === 'playing') {
      if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
        this.updateEffects(dt);
      } else {
        this.stepSimulation(dt, false);
      }
      this.updatePlayCamera(dt);

      if (this.defeatBeatTimer > 0) {
        this.defeatBeatTimer -= dt;
        if (this.defeatBeatTimer <= 0 && this.pendingGameOver) {
          this.setPhase('gameover');
          this.emitHud(true);
        }
      }
    } else if (this.phase === 'gameover') {
      this.updateEffects(dt);
    }

    // Decay trauma
    this.trauma = Math.max(0, this.trauma - dt * 1.9);

    this.render();

    if (this.phase === 'playing') {
      this.hudEmitAccum += dt;
      if (this.hudEmitAccum >= 0.09) {
        this.hudEmitAccum = 0;
        this.emitHud(false);
      }
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  private updateTitleCamera(dt: number): void {
    const orbitX = ARENA_WIDTH * 0.5 + Math.cos(this.worldTime * 0.14) * 420;
    const orbitY = ARENA_HEIGHT * 0.5 + Math.sin(this.worldTime * 0.11) * 320;
    this.camX = damp(this.camX, orbitX, 1.8, dt);
    this.camY = damp(this.camY, orbitY, 1.8, dt);
    const targetZoom = Math.max(0.58, Math.min(0.84, Math.min(this.viewportW, this.viewportH) / 980));
    this.camZoom = damp(this.camZoom, targetZoom, 2, dt);
  }

  private updatePlayCamera(dt: number): void {
    const player = this.getPlayer();
    if (!player) return;
    // Slight look-ahead toward movement direction
    const leadX = player.vx * 0.12;
    const leadY = player.vy * 0.12;
    this.camX = damp(this.camX, player.x + leadX, 6.2, dt);
    this.camY = damp(this.camY, player.y + leadY, 6.2, dt);
    const targetZoom = computeCameraZoom(player.mass, this.viewportW, this.viewportH);
    this.camZoom = damp(this.camZoom, targetZoom, 3.2, dt);
  }

  private stepSimulation(dt: number, ambientOnly: boolean): void {
    if (!ambientOnly && this.pendingGameOver === null) {
      this.elapsedPlayTime += dt;
    }

    // Replenish pellets
    let normalCount = 0;
    let goldenCount = 0;
    for (let i = 0; i < this.pellets.length; i++) {
      const p = this.pellets[i];
      if (p.kind === 'normal') normalCount++;
      else if (p.kind === 'golden') goldenCount++;
    }
    while (normalCount < TARGET_PELLETS) {
      this.spawnPellet('normal');
      normalCount++;
    }
    while (goldenCount < TARGET_GOLDEN_PELLETS) {
      this.spawnPellet('golden');
      goldenCount++;
    }

    // Replenish hazards
    while (this.hazards.length < TARGET_HAZARDS) {
      this.spawnHazard();
    }

    // Replenish bots (keeping alive count stable)
    const aliveBots = this.orbs.filter((o) => !o.isPlayer && o.alive).length;
    if (aliveBots < TARGET_BOTS) {
      const player = this.getPlayer();
      const scaleMass = player ? Math.min(220, Math.max(16, player.mass * (0.35 + Math.random() * 0.75))) : 24 + Math.random() * 60;
      this.spawnBot(scaleMass, !ambientOnly);
    }

    // Update hazards
    for (let i = 0; i < this.hazards.length; i++) {
      const h = this.hazards[i];
      h.rotation += dt * 0.25;
      h.pulseTimer = Math.max(0, h.pulseTimer - dt);
      h.cooldown = Math.max(0, h.cooldown - dt);
      if (Math.hypot(h.vx, h.vy) > 1) {
        h.x += h.vx * dt;
        h.y += h.vy * dt;
        h.vx *= Math.exp(-3.4 * dt);
        h.vy *= Math.exp(-3.4 * dt);
        const clamped = clampToArena(h.x, h.y, h.radius + 16);
        h.x = clamped.x;
        h.y = clamped.y;
      }
    }

    // Update pellets (physics for ejected/remnants)
    for (let i = this.pellets.length - 1; i >= 0; i--) {
      const p = this.pellets[i];
      if (p.life > 0) {
        p.life -= dt;
        if (p.life <= 0) {
          this.pellets.splice(i, 1);
          continue;
        }
      }
      if (p.vx !== 0 || p.vy !== 0) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const drag = Math.exp(-4.2 * dt);
        p.vx *= drag;
        p.vy *= drag;
        if (Math.abs(p.vx) < 2) p.vx = 0;
        if (Math.abs(p.vy) < 2) p.vy = 0;
        const clamped = clampToArena(p.x, p.y, p.radius + 6);
        if (clamped.x !== p.x) p.vx *= -0.5;
        if (clamped.y !== p.y) p.vy *= -0.5;
        p.x = clamped.x;
        p.y = clamped.y;

        // Check if ejected pellet feeds a spiky burster
        if (p.kind === 'ejected') {
          for (let j = 0; j < this.hazards.length; j++) {
            const h = this.hazards[j];
            if (Math.hypot(p.x - h.x, p.y - h.y) < h.radius + p.radius) {
              h.fedCount += 1;
              h.pulseTimer = 0.28;
              const angle = Math.atan2(p.vy, p.vx);
              this.emitBurst(p.x, p.y, '#2D6A4F', 5, 110, 4);
              this.pellets.splice(i, 1);
              if (h.fedCount >= BURSTER_FED_THRESHOLD) {
                h.fedCount = 0;
                const cloneAngle = angle + (Math.random() - 0.5) * 0.2;
                h.vx += Math.cos(cloneAngle) * 320;
                h.vy += Math.sin(cloneAngle) * 320;
                this.spawnRing(h.x, h.y, '#2D6A4F', h.radius * 1.9);
                this.sound.playBurst();
              }
              break;
            }
          }
        }
      }
    }

    // Update orbs
    for (let i = 0; i < this.orbs.length; i++) {
      const orb = this.orbs[i];
      if (!orb.alive) {
        orb.koTimer = Math.max(0, orb.koTimer - dt);
        continue;
      }

      orb.invulnTimer = Math.max(0, orb.invulnTimer - dt);
      orb.hitFlash = Math.max(0, orb.hitFlash - dt);
      orb.dashCooldown = Math.max(0, orb.dashCooldown - dt);
      orb.ejectCooldown = Math.max(0, orb.ejectCooldown - dt);
      orb.dashCharge = Math.min(1, orb.dashCharge + dt * 0.36);

      if (orb.comboTimer > 0) {
        orb.comboTimer -= dt;
        if (orb.comboTimer <= 0) {
          orb.comboCount = 0;
        }
      }

      if (orb.dashTimer > 0) {
        orb.dashTimer = Math.max(0, orb.dashTimer - dt);
        if (Math.hypot(orb.x - orb.lastDashX, orb.y - orb.lastDashY) > 16) {
          this.spawnParticle(
            orb.x - Math.cos(orb.lookAngle) * massToRadius(orb.mass) * 0.65,
            orb.y - Math.sin(orb.lookAngle) * massToRadius(orb.mass) * 0.65,
            (Math.random() - 0.5) * 40,
            (Math.random() - 0.5) * 40,
            Math.max(4, massToRadius(orb.mass) * 0.22),
            orb.highlightColor,
            0.26,
            false
          );
          orb.lastDashX = orb.x;
          orb.lastDashY = orb.y;
        }
      }

      // Exponentially damp squash & stretch back to 1
      orb.squashX = damp(orb.squashX, 1, 10, dt);
      orb.squashY = damp(orb.squashY, 1, 10, dt);

      if (orb.isPlayer) {
        this.updatePlayerControl(orb, dt);
      } else {
        this.updateBotAI(orb, dt);
      }

      // Apply movement
      const r = massToRadius(orb.mass);
      const maxSpd = massToSpeed(orb.mass, undefined, orb.dashTimer > 0);
      const targetVx = Math.cos(orb.targetAngle) * maxSpd;
      const targetVy = Math.sin(orb.targetAngle) * maxSpd;
      const accelLambda = orb.dashTimer > 0 ? 18 : 9;

      // Player slows smoothly when standing still with no keys and close to cursor
      if (orb.isPlayer && !this.hasActivePlayerMoveInput(orb)) {
        orb.vx = damp(orb.vx, 0, 10, dt);
        orb.vy = damp(orb.vy, 0, 10, dt);
      } else {
        orb.vx = damp(orb.vx, targetVx, accelLambda, dt);
        orb.vy = damp(orb.vy, targetVy, accelLambda, dt);
      }

      orb.x += orb.vx * dt;
      orb.y += orb.vy * dt;

      const clamped = clampToArena(orb.x, orb.y, r);
      orb.x = clamped.x;
      orb.y = clamped.y;

      const spd = Math.hypot(orb.vx, orb.vy);
      if (spd > 12) {
        const desiredLook = Math.atan2(orb.vy, orb.vx);
        let diff = desiredLook - orb.lookAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        orb.lookAngle += diff * Math.min(1, dt * 12);
      }

      // Very gentle passive decay for huge titans so action stays brisk
      if (orb.mass > 420) {
        orb.mass = Math.max(420, orb.mass - orb.mass * 0.0022 * dt);
      }

      // Track player peaks
      if (orb.isPlayer && !ambientOnly) {
        if (orb.mass > this.peakMass) {
          this.peakMass = orb.mass;
        }
        if (orb.mass > this.bestMass) {
          this.bestMass = Math.round(orb.mass);
          saveBestMass(this.bestMass);
        }
      }
    }

    // Check pellet consumption
    for (let i = this.pellets.length - 1; i >= 0; i--) {
      const p = this.pellets[i];
      for (let j = 0; j < this.orbs.length; j++) {
        const orb = this.orbs[j];
        if (!orb.alive) continue;
        // Brief grace so ejected pellet doesn't instantly get swallowed by shooter
        if (p.kind === 'ejected' && p.life > 13.7 && orb.isPlayer) continue;
        const or = massToRadius(orb.mass);
        if (isPelletOverlappingForEat(orb.x, orb.y, or, p.x, p.y, p.radius)) {
          this.consumePellet(orb, p, ambientOnly);
          this.pellets.splice(i, 1);
          break;
        }
      }
    }

    // Check spiky burster hazard collisions
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      if (h.cooldown > 0) continue;
      for (let j = 0; j < this.orbs.length; j++) {
        const orb = this.orbs[j];
        if (!orb.alive || orb.invulnTimer > 0) continue;
        const or = massToRadius(orb.mass);
        if (shouldBurstOnHazard(orb.mass, h.mass, orb.x, orb.y, or, h.x, h.y, h.radius)) {
          this.triggerBursterHit(orb, h, ambientOnly);
          this.hazards.splice(i, 1);
          break;
        }
      }
    }

    // Check orb-vs-orb swallowing
    for (let i = 0; i < this.orbs.length; i++) {
      const a = this.orbs[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < this.orbs.length; j++) {
        const b = this.orbs[j];
        if (!b.alive) continue;
        const ar = massToRadius(a.mass);
        const br = massToRadius(b.mass);
        if (canConsumeOrb(a.mass, b.mass) && b.invulnTimer <= 0 && isOrbOverlappingForEat(a.x, a.y, ar, b.x, b.y, br)) {
          this.swallowOrb(a, b, ambientOnly);
        } else if (canConsumeOrb(b.mass, a.mass) && a.invulnTimer <= 0 && isOrbOverlappingForEat(b.x, b.y, br, a.x, a.y, ar)) {
          this.swallowOrb(b, a, ambientOnly);
        }
      }
    }

    // Prune dead bots after KO animation
    this.orbs = this.orbs.filter((o) => o.alive || o.isPlayer || o.koTimer > 0);

    // Crown check during active play
    if (!ambientOnly && this.phase === 'playing') {
      const board = evaluateLeaderboard(this.orbs);
      const playerRow = board.find((r) => r.isPlayer);
      if (playerRow) {
        if (playerRow.rank < this.bestRank) {
          this.bestRank = playerRow.rank;
        }
        const isCrown = playerRow.rank === 1 && board.length >= 2 && this.elapsedPlayTime > 2;
        if (isCrown && !this.wasCrownHolder) {
          this.wasCrownHolder = true;
          this.sound.playCrownFanfare();
          const p = this.getPlayer();
          if (p) {
            this.spawnFloatingText(p.x, p.y - massToRadius(p.mass) - 24, 'อันดับ 1!', '#D97706', 24);
          }
        } else if (!isCrown) {
          this.wasCrownHolder = false;
        }
      }
    }

    this.updateEffects(dt);
  }

  private hasActivePlayerMoveInput(player: OrbEntity): boolean {
    if (this.isTouchDragging && Math.hypot(this.touchDirX, this.touchDirY) > 0.1) {
      return true;
    }
    if (
      this.keysPressed.has('KeyW') ||
      this.keysPressed.has('KeyA') ||
      this.keysPressed.has('KeyS') ||
      this.keysPressed.has('KeyD') ||
      this.keysPressed.has('ArrowUp') ||
      this.keysPressed.has('ArrowDown') ||
      this.keysPressed.has('ArrowLeft') ||
      this.keysPressed.has('ArrowRight')
    ) {
      return true;
    }
    if (this.usePointerControl && this.pointerActive) {
      const w = this.screenToWorld(this.pointerScreenX, this.pointerScreenY);
      return Math.hypot(w.x - player.x, w.y - player.y) > 16;
    }
    return false;
  }

  private updatePlayerControl(player: OrbEntity, _dt: number): void {
    let dx = 0;
    let dy = 0;

    if (this.isTouchDragging && Math.hypot(this.touchDirX, this.touchDirY) > 0.1) {
      dx = this.touchDirX;
      dy = this.touchDirY;
    } else if (
      this.keysPressed.has('KeyW') ||
      this.keysPressed.has('KeyA') ||
      this.keysPressed.has('KeyS') ||
      this.keysPressed.has('KeyD') ||
      this.keysPressed.has('ArrowUp') ||
      this.keysPressed.has('ArrowDown') ||
      this.keysPressed.has('ArrowLeft') ||
      this.keysPressed.has('ArrowRight')
    ) {
      if (this.keysPressed.has('KeyW') || this.keysPressed.has('ArrowUp')) dy -= 1;
      if (this.keysPressed.has('KeyS') || this.keysPressed.has('ArrowDown')) dy += 1;
      if (this.keysPressed.has('KeyA') || this.keysPressed.has('ArrowLeft')) dx -= 1;
      if (this.keysPressed.has('KeyD') || this.keysPressed.has('ArrowRight')) dx += 1;
    } else if (this.usePointerControl && this.pointerActive) {
      const world = this.screenToWorld(this.pointerScreenX, this.pointerScreenY);
      dx = world.x - player.x;
      dy = world.y - player.y;
    }

    const len = Math.hypot(dx, dy);
    if (len > 0.01) {
      player.targetAngle = Math.atan2(dy, dx);
    }

    if (this.dashQueued) {
      this.dashQueued = false;
      this.tryDash(player);
    }
    if (this.ejectQueued) {
      this.ejectQueued = false;
      this.tryEject(player);
    }
  }

  private tryDash(orb: OrbEntity): void {
    if (orb.dashCharge < 0.99 || orb.dashCooldown > 0) return;
    orb.dashCharge = 0;
    orb.dashTimer = DASH_DURATION_SECONDS;
    orb.dashCooldown = DASH_COOLDOWN_SECONDS;
    orb.squashX = 1.28;
    orb.squashY = 0.78;
    orb.lastDashX = orb.x;
    orb.lastDashY = orb.y;

    const dashAngle = Math.hypot(orb.vx, orb.vy) > 10 ? orb.targetAngle : orb.lookAngle;
    const impulse = massToSpeed(orb.mass, undefined, true);
    orb.vx = Math.cos(dashAngle) * impulse;
    orb.vy = Math.sin(dashAngle) * impulse;

    this.spawnRing(orb.x, orb.y, orb.highlightColor, massToRadius(orb.mass) * 1.15);
    this.emitBurst(
      orb.x - Math.cos(dashAngle) * massToRadius(orb.mass) * 0.7,
      orb.y - Math.sin(dashAngle) * massToRadius(orb.mass) * 0.7,
      orb.highlightColor,
      8,
      140,
      5
    );

    if (orb.isPlayer) {
      this.trauma = Math.min(1, this.trauma + 0.14);
      this.sound.playDash();
    }
  }

  private tryEject(orb: OrbEntity): void {
    if (orb.mass < MIN_EJECT_MASS || orb.ejectCooldown > 0) return;
    orb.ejectCooldown = 0.16;
    orb.mass = Math.max(INITIAL_PLAYER_MASS, orb.mass - EJECT_COST_MASS);
    orb.squashX = 0.86;
    orb.squashY = 1.16;

    const angle = orb.lookAngle;
    const r = massToRadius(orb.mass);
    const spawnDist = r + 14;
    const pos = clampToArena(orb.x + Math.cos(angle) * spawnDist, orb.y + Math.sin(angle) * spawnDist, 12);
    this.pellets.push({
      id: this.nextPelletId++,
      x: pos.x,
      y: pos.y,
      vx: Math.cos(angle) * 520,
      vy: Math.sin(angle) * 520,
      mass: EJECT_COST_MASS - 1,
      radius: 9.5,
      color: orb.color,
      kind: 'ejected',
      life: 14,
      phase: 0,
    });

    this.emitBurst(pos.x, pos.y, orb.highlightColor, 4, 90, 3.5);
    if (orb.isPlayer) {
      this.sound.playEject();
    }
  }

  private updateBotAI(bot: OrbEntity, dt: number): void {
    bot.aiTimer -= dt;
    if (bot.aiTimer > 0) return;
    bot.aiTimer = 0.12 + Math.random() * 0.12;

    const r = massToRadius(bot.mass);
    let bestThreat: OrbEntity | null = null;
    let bestThreatDist = 360 + r;
    let bestPrey: OrbEntity | null = null;
    let bestPreyDist = bot.archetype === 'hunter' ? 460 + r : 280 + r;

    for (let i = 0; i < this.orbs.length; i++) {
      const other = this.orbs[i];
      if (!other.alive || other.id === bot.id) continue;
      const dist = Math.hypot(other.x - bot.x, other.y - bot.y);
      if (canConsumeOrb(other.mass, bot.mass) && dist < bestThreatDist) {
        bestThreatDist = dist;
        bestThreat = other;
      } else if (
        canConsumeOrb(bot.mass, other.mass) &&
        other.invulnTimer <= 0 &&
        !(other.isPlayer && this.elapsedPlayTime < 10) &&
        dist < bestPreyDist
      ) {
        bestPreyDist = dist;
        bestPrey = other;
      }
    }

    // Flee threats first
    if (bestThreat) {
      let fleeAngle = Math.atan2(bot.y - bestThreat.y, bot.x - bestThreat.x);
      if (bot.archetype === 'skirmisher') {
        fleeAngle += Math.sin(this.worldTime * 3 + bot.mass) * 0.55;
      }
      bot.targetAngle = fleeAngle;
      if (bestThreatDist < r + massToRadius(bestThreat.mass) + 75 && bot.dashCharge >= 1) {
        this.tryDash(bot);
      }
      return;
    }

    // Avoid spiky bursters when larger than them
    for (let i = 0; i < this.hazards.length; i++) {
      const h = this.hazards[i];
      if (bot.mass >= h.mass * 1.15) {
        const d = Math.hypot(bot.x - h.x, bot.y - h.y);
        if (d < r + h.radius + 58) {
          bot.targetAngle = Math.atan2(bot.y - h.y, bot.x - h.x);
          return;
        }
      }
    }

    // Hunter aggressively chases prey; other archetypes only chase close prey
    if (bestPrey && (bot.archetype === 'hunter' || bestPreyDist < r + 150)) {
      bot.targetAngle = Math.atan2(bestPrey.y - bot.y, bestPrey.x - bot.x);
      if (bot.archetype === 'hunter' && bestPreyDist < 220 && bot.dashCharge >= 1) {
        this.tryDash(bot);
      }
      return;
    }

    // Seek best nearby pellet (golden dewdrops weighted heavily)
    let bestPellet: Pellet | null = null;
    let bestScore = Infinity;
    for (let i = 0; i < this.pellets.length; i++) {
      const p = this.pellets[i];
      const d = Math.hypot(p.x - bot.x, p.y - bot.y);
      if (d > 520) continue;
      const weight = p.kind === 'golden' ? 0.38 : p.kind === 'remnant' ? 0.55 : 1;
      const score = d * weight;
      if (score < bestScore) {
        bestScore = score;
        bestPellet = p;
      }
    }

    if (bestPellet) {
      bot.targetAngle = Math.atan2(bestPellet.y - bot.y, bestPellet.x - bot.x);
    } else {
      // Gentle wander staying away from walls
      if (bot.x < 220) bot.aiWanderAngle = 0;
      else if (bot.x > ARENA_WIDTH - 220) bot.aiWanderAngle = Math.PI;
      else if (bot.y < 220) bot.aiWanderAngle = Math.PI * 0.5;
      else if (bot.y > ARENA_HEIGHT - 220) bot.aiWanderAngle = -Math.PI * 0.5;
      else bot.aiWanderAngle += (Math.random() - 0.5) * 0.6;
      bot.targetAngle = bot.aiWanderAngle;
    }
  }

  private consumePellet(orb: OrbEntity, pellet: Pellet, ambientOnly: boolean): void {
    orb.eatCount += 1;
    orb.comboCount += 1;
    orb.comboTimer = COMBO_WINDOW_SECONDS;

    const comboBonus = computeComboBonus(orb.comboCount, pellet.mass);
    const totalGain = pellet.mass + comboBonus;
    orb.mass += totalGain;
    orb.squashX = 1.12;
    orb.squashY = 0.9;

    const isGolden = pellet.kind === 'golden';
    this.emitBurst(pellet.x, pellet.y, pellet.color, isGolden ? 10 : 4, isGolden ? 130 : 80, isGolden ? 4.5 : 3);
    if (isGolden) {
      this.spawnRing(pellet.x, pellet.y, '#F59E0B', 26);
    }

    if (orb.isPlayer && !ambientOnly) {
      if (isGolden) {
        this.sound.playEatGolden();
        this.spawnFloatingText(pellet.x, pellet.y - 10, `+${totalGain}`, '#B45309', 20);
      } else {
        this.sound.playEatPellet(orb.comboCount);
        if (comboBonus > 0) {
          this.spawnFloatingText(pellet.x, pellet.y - 8, `+${totalGain}`, orb.color, 16);
        }
      }
    }
  }

  private triggerBursterHit(orb: OrbEntity, hazard: BursterHazard, ambientOnly: boolean): void {
    const split = computeHazardBurstSplit(orb.mass);
    orb.mass = split.remainingMass;
    orb.hitFlash = 0.24;
    orb.invulnTimer = 0.85;
    orb.squashX = 1.35;
    orb.squashY = 0.7;

    const perPellet = Math.max(2, Math.round(split.scatteredMass / split.pelletCount));
    for (let i = 0; i < split.pelletCount; i++) {
      const angle = (Math.PI * 2 * i) / split.pelletCount + (Math.random() - 0.5) * 0.2;
      const spd = 280 + Math.random() * 190;
      const pos = clampToArena(
        hazard.x + Math.cos(angle) * (hazard.radius + 14),
        hazard.y + Math.sin(angle) * (hazard.radius + 14),
        12
      );
      this.pellets.push({
        id: this.nextPelletId++,
        x: pos.x,
        y: pos.y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        mass: perPellet,
        radius: 8 + Math.random() * 2,
        color: i % 3 === 0 ? '#2D6A4F' : orb.color,
        kind: 'remnant',
        life: 16,
        phase: 0,
      });
    }

    this.emitBurst(hazard.x, hazard.y, '#2D6A4F', 20, 220, 6);
    this.spawnRing(hazard.x, hazard.y, '#182026', hazard.radius * 2.2);

    if (orb.isPlayer && !ambientOnly) {
      this.hitstopTimer = 0.055;
      this.trauma = Math.min(1, this.trauma + 0.55);
      this.sound.playBurst();
      this.spawnFloatingText(orb.x, orb.y - massToRadius(orb.mass) - 12, `-${split.scatteredMass}`, '#DC2626', 22);
    }
  }

  private swallowOrb(attacker: OrbEntity, defender: OrbEntity, ambientOnly: boolean): void {
    const gain = computeOrbAbsorbGain(defender.mass);
    attacker.mass += gain;
    attacker.kills += 1;
    attacker.squashX = 1.24;
    attacker.squashY = 0.8;
    attacker.hitFlash = 0.14;

    defender.alive = false;
    defender.koTimer = 0.35;

    this.emitBurst(defender.x, defender.y, defender.color, 24, 240, Math.min(10, Math.max(4, massToRadius(defender.mass) * 0.25)));
    this.spawnRing(defender.x, defender.y, attacker.color, massToRadius(defender.mass) * 2.1);

    if (!ambientOnly && attacker.isPlayer) {
      this.hitstopTimer = 0.06;
      this.trauma = Math.min(1, this.trauma + 0.42);
      this.sound.playSwallowOrb();
      this.spawnFloatingText(defender.x, defender.y - 16, `+${gain}`, '#182026', 24);
    }

    if (!ambientOnly && defender.isPlayer) {
      this.lastEatenBy = attacker.name;
      this.trauma = Math.min(1, this.trauma + 0.7);
      this.hitstopTimer = 0.07;
      this.sound.playGameOver();

      const finalMass = Math.round(defender.mass);
      const peakMass = Math.round(Math.max(this.peakMass, finalMass));
      const isNewBest = peakMass > this.bestMass;
      if (isNewBest) {
        this.bestMass = peakMass;
        saveBestMass(this.bestMass);
      }

      this.pendingGameOver = {
        finalMass,
        peakMass,
        bestMass: this.bestMass,
        isNewBest,
        dotsEaten: defender.eatCount,
        kills: defender.kills,
        timeSeconds: this.elapsedPlayTime,
        bestRank: this.bestRank,
        eatenBy: this.lastEatenBy,
      };
      this.defeatBeatTimer = 0.55;
    }
  }

  private updateEffects(dt: number): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }
      const t = p.life / p.maxLife;
      if (p.ring) {
        p.radius += dt * 140;
        p.alpha = 1 - t;
      } else {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= Math.exp(-4.8 * dt);
        p.vy *= Math.exp(-4.8 * dt);
        p.alpha = 1 - t;
      }
    }

    for (let i = 0; i < MAX_FLOATING_TEXTS; i++) {
      const ft = this.floatingTexts[i];
      if (!ft.active) continue;
      ft.life += dt;
      if (ft.life >= ft.maxLife) {
        ft.active = false;
        continue;
      }
      ft.y += ft.vy * dt;
      ft.vy *= Math.exp(-3.2 * dt);
    }
  }

  private emitHud(force: boolean): void {
    const board = evaluateLeaderboard(this.orbs);
    const player = this.getPlayer();
    const playerRow = board.find((r) => r.isPlayer);

    const blips: MinimapBlip[] = [];
    for (let i = 0; i < this.hazards.length; i++) {
      const h = this.hazards[i];
      blips.push({
        nx: h.x / ARENA_WIDTH,
        ny: h.y / ARENA_HEIGHT,
        nr: 2.2,
        kind: 'hazard',
        color: '#2D6A4F',
      });
    }
    for (let i = 0; i < this.pellets.length; i++) {
      const p = this.pellets[i];
      if (p.kind === 'golden') {
        blips.push({
          nx: p.x / ARENA_WIDTH,
          ny: p.y / ARENA_HEIGHT,
          nr: 1.7,
          kind: 'golden',
          color: '#D97706',
        });
      }
    }
    for (let i = 0; i < this.orbs.length; i++) {
      const o = this.orbs[i];
      if (!o.alive) continue;
      if (o.isPlayer) {
        blips.push({
          nx: o.x / ARENA_WIDTH,
          ny: o.y / ARENA_HEIGHT,
          nr: 3.6,
          kind: 'player',
          color: o.color,
        });
      } else {
        const isThreat = player ? canConsumeOrb(o.mass, player.mass) : false;
        blips.push({
          nx: o.x / ARENA_WIDTH,
          ny: o.y / ARENA_HEIGHT,
          nr: isThreat ? 3.0 : 2.1,
          kind: isThreat ? 'threat' : 'prey',
          color: isThreat ? '#DC2626' : '#64748B',
        });
      }
    }

    const displayMass = player
      ? Math.round(player.mass)
      : this.pendingGameOver
        ? this.pendingGameOver.peakMass
        : 0;

    if (!force && this.phase === 'title') {
      return;
    }

    this.callbacks.onHudUpdate({
      phase: this.phase,
      mass: displayMass,
      peakMass: Math.round(this.peakMass),
      bestMass: this.bestMass,
      rank: playerRow ? playerRow.rank : board.length,
      totalOrbs: Math.max(1, board.length),
      dotsEaten: player ? player.eatCount : this.pendingGameOver?.dotsEaten ?? 0,
      kills: player ? player.kills : this.pendingGameOver?.kills ?? 0,
      comboCount: player ? player.comboCount : 0,
      comboProgress: player ? Math.max(0, Math.min(1, player.comboTimer / COMBO_WINDOW_SECONDS)) : 0,
      dashCharge: player ? player.dashCharge : 0,
      canEject: player ? player.mass >= MIN_EJECT_MASS : false,
      isCrownHolder: Boolean(playerRow && playerRow.rank === 1 && board.length >= 2),
      muted: this.sound.isMuted(),
      elapsedSeconds: this.elapsedPlayTime,
      leaderboard: board.slice(0, 5),
      minimapBlips: blips,
      endRun: this.pendingGameOver,
    });
  }

  private render(): void {
    const ctx = this.ctx;
    const w = this.viewportW;
    const h = this.viewportH;

    // Outer table surface beyond petri dish walls
    ctx.fillStyle = '#E5E1D5';
    ctx.fillRect(0, 0, w, h);

    // Camera shake from decaying trauma^2
    const shake = this.trauma * this.trauma * 16;
    const shakeX = (Math.random() - 0.5) * 2 * shake;
    const shakeY = (Math.random() - 0.5) * 2 * shake;

    ctx.save();
    ctx.translate(w * 0.5 + shakeX, h * 0.5 + shakeY);
    ctx.scale(this.camZoom, this.camZoom);
    ctx.translate(-this.camX, -this.camY);

    // Arena warm paper surface
    ctx.fillStyle = '#F7F5EF';
    ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

    // Subtle botanical drafting graph grid (culled to viewport)
    const viewLeft = Math.max(0, this.camX - (w * 0.55) / this.camZoom);
    const viewRight = Math.min(ARENA_WIDTH, this.camX + (w * 0.55) / this.camZoom);
    const viewTop = Math.max(0, this.camY - (h * 0.55) / this.camZoom);
    const viewBottom = Math.min(ARENA_HEIGHT, this.camY + (h * 0.55) / this.camZoom);

    const gridStep = 64;
    const majorStep = 320;
    const startX = Math.floor(viewLeft / gridStep) * gridStep;
    const startY = Math.floor(viewTop / gridStep) * gridStep;

    ctx.beginPath();
    ctx.strokeStyle = '#E8E4D9';
    ctx.lineWidth = 1.25 / this.camZoom;
    for (let x = startX; x <= viewRight; x += gridStep) {
      ctx.moveTo(x, viewTop);
      ctx.lineTo(x, viewBottom);
    }
    for (let y = startY; y <= viewBottom; y += gridStep) {
      ctx.moveTo(viewLeft, y);
      ctx.lineTo(viewRight, y);
    }
    ctx.stroke();

    // Major crosshairs for spatial speed sense
    const mStartX = Math.floor(viewLeft / majorStep) * majorStep;
    const mStartY = Math.floor(viewTop / majorStep) * majorStep;
    ctx.beginPath();
    ctx.strokeStyle = '#D5CFC0';
    ctx.lineWidth = 1.8 / this.camZoom;
    for (let x = mStartX; x <= viewRight; x += majorStep) {
      ctx.moveTo(x, viewTop);
      ctx.lineTo(x, viewBottom);
    }
    for (let y = mStartY; y <= viewBottom; y += majorStep) {
      ctx.moveTo(viewLeft, y);
      ctx.lineTo(viewRight, y);
    }
    ctx.stroke();

    // Crisp double-line ink arena boundary
    ctx.strokeStyle = '#182026';
    ctx.lineWidth = 6;
    ctx.strokeRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
    ctx.strokeStyle = 'rgba(24, 32, 38, 0.25)';
    ctx.lineWidth = 2;
    ctx.strokeRect(18, 18, ARENA_WIDTH - 36, ARENA_HEIGHT - 36);

    // Draw pellets
    for (let i = 0; i < this.pellets.length; i++) {
      const p = this.pellets[i];
      if (p.x < viewLeft - 30 || p.x > viewRight + 30 || p.y < viewTop - 30 || p.y > viewBottom + 30) {
        continue;
      }
      this.drawPellet(ctx, p);
    }

    // Draw spiky bursters
    for (let i = 0; i < this.hazards.length; i++) {
      const hz = this.hazards[i];
      if (hz.x < viewLeft - 90 || hz.x > viewRight + 90 || hz.y < viewTop - 90 || hz.y > viewBottom + 90) {
        continue;
      }
      this.drawHazard(ctx, hz);
    }

    // Sort living orbs ascending by mass so big orbs render on top cleanly
    const leaderBoard = evaluateLeaderboard(this.orbs);
    const leaderId = leaderBoard.length > 0 ? leaderBoard[0].id : null;
    const renderOrbs = this.orbs
      .filter((o) => o.alive)
      .slice()
      .sort((a, b) => a.mass - b.mass);

    for (let i = 0; i < renderOrbs.length; i++) {
      const orb = renderOrbs[i];
      const r = massToRadius(orb.mass);
      if (orb.x < viewLeft - r - 60 || orb.x > viewRight + r + 60 || orb.y < viewTop - r - 60 || orb.y > viewBottom + r + 60) {
        continue;
      }
      this.drawOrb(ctx, orb, orb.id === leaderId && leaderBoard.length >= 2);
    }

    // Draw pooled particles
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.alpha);
      if (p.ring) {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.5, 4 * p.alpha);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1, p.radius * (0.45 + 0.55 * p.alpha)), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Draw floating score popups
    for (let i = 0; i < MAX_FLOATING_TEXTS; i++) {
      const ft = this.floatingTexts[i];
      if (!ft.active) continue;
      const alpha = Math.max(0, 1 - ft.life / ft.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `700 ${ft.size}px "Mitr", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#FFFDF8';
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }

    ctx.restore();
  }

  private drawPellet(ctx: CanvasRenderingContext2D, p: Pellet): void {
    const bob = p.kind === 'golden' ? 1 + Math.sin(this.worldTime * 4.5 + p.phase) * 0.14 : 1;
    const r = p.radius * bob;

    if (p.kind === 'golden') {
      ctx.save();
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r + 5 + Math.sin(this.worldTime * 4.5 + p.phase) * 2.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = p.color;
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#182026';
    ctx.stroke();

    // Tiny glossy dot highlight
    ctx.beginPath();
    ctx.arc(p.x - r * 0.3, p.y - r * 0.3, r * 0.28, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.fill();
  }

  private drawHazard(ctx: CanvasRenderingContext2D, h: BursterHazard): void {
    const pulse = h.pulseTimer > 0 ? 1 + Math.sin(h.pulseTimer * 28) * 0.1 : 1;
    const outerR = h.radius * 1.16 * pulse;
    const innerR = h.radius * 0.88 * pulse;
    const totalPoints = h.spikes * 2;

    ctx.save();
    ctx.translate(h.x, h.y);
    ctx.rotate(h.rotation);

    ctx.beginPath();
    for (let i = 0; i < totalPoints; i++) {
      const a = (Math.PI * 2 * i) / totalPoints;
      const rad = i % 2 === 0 ? outerR : innerR;
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = '#2D6A4F';
    ctx.fill();
    ctx.lineWidth = 2.8;
    ctx.strokeStyle = '#182026';
    ctx.stroke();

    // Inner core circle
    ctx.beginPath();
    ctx.arc(0, 0, innerR * 0.62, 0, Math.PI * 2);
    ctx.fillStyle = '#40916C';
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = '#182026';
    ctx.stroke();

    // Fed indicator pips around center
    if (h.fedCount > 0) {
      for (let k = 0; k < h.fedCount; k++) {
        const ka = (Math.PI * 2 * k) / BURSTER_FED_THRESHOLD;
        ctx.beginPath();
        ctx.arc(Math.cos(ka) * innerR * 0.34, Math.sin(ka) * innerR * 0.34, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = '#FBBF24';
        ctx.fill();
        ctx.strokeStyle = '#182026';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  private drawOrb(ctx: CanvasRenderingContext2D, orb: OrbEntity, isLeader: boolean): void {
    const r = massToRadius(orb.mass);
    const blinkHide = orb.invulnTimer > 0 && Math.floor(orb.invulnTimer * 12) % 2 === 0 && orb.isPlayer;

    ctx.save();
    ctx.translate(orb.x, orb.y);

    // Subtle ground contact shadow
    ctx.beginPath();
    ctx.ellipse(3, 5, r * orb.squashX, r * orb.squashY, orb.lookAngle, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(24, 32, 38, 0.14)';
    ctx.fill();

    // Player dash readiness arc right beneath the orb (high gaze routing!)
    if (orb.isPlayer && this.phase === 'playing') {
      const arcR = r + 8;
      ctx.beginPath();
      ctx.arc(0, 0, arcR, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * orb.dashCharge);
      ctx.strokeStyle = orb.dashCharge >= 0.99 ? '#182026' : 'rgba(24, 32, 38, 0.32)';
      ctx.lineWidth = orb.dashCharge >= 0.99 ? 2.8 : 2;
      ctx.stroke();
    }

    if (blinkHide) {
      ctx.globalAlpha = 0.72;
    }

    // Rotate along movement axis for crisp squash-and-stretch
    ctx.save();
    ctx.rotate(orb.lookAngle);
    ctx.scale(orb.squashX, orb.squashY);

    // Hunter subtle rear fin/crest silhouette for archetype clarity
    if (!orb.isPlayer && orb.archetype === 'hunter') {
      ctx.beginPath();
      ctx.moveTo(-r * 0.75, -r * 0.42);
      ctx.lineTo(-r * 1.24, 0);
      ctx.lineTo(-r * 0.75, r * 0.42);
      ctx.closePath();
      ctx.fillStyle = orb.shadowColor;
      ctx.fill();
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = '#182026';
      ctx.stroke();
    }

    // Main body
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = orb.hitFlash > 0 ? '#FFFDF8' : orb.color;
    ctx.fill();

    // Lower rim inner shadow
    if (orb.hitFlash <= 0) {
      ctx.save();
      ctx.clip();
      ctx.beginPath();
      ctx.arc(-r * 0.2, -r * 0.22, r * 1.05, 0, Math.PI * 2);
      ctx.fillStyle = orb.color;
      ctx.fill();

      // Inner band for Skirmisher archetype
      if (!orb.isPlayer && orb.archetype === 'skirmisher') {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.lineWidth = Math.max(3, r * 0.14);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.68, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Glossy top-left crescent highlight
      ctx.beginPath();
      ctx.ellipse(-r * 0.34, -r * 0.34, r * 0.36, r * 0.19, -Math.PI * 0.25, 0, Math.PI * 2);
      ctx.fillStyle = orb.highlightColor;
      ctx.globalAlpha = 0.75;
      ctx.fill();
      ctx.restore();
    }

    // Crisp outer ink outline
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.lineWidth = Math.max(2.4, Math.min(4.2, r * 0.08));
    ctx.strokeStyle = '#182026';
    ctx.stroke();

    // Expressive eyes looking forward along lookAngle
    const eyeOffsetX = r * 0.38;
    const eyeSpreadY = r * 0.28;
    const eyeR = Math.max(3.6, r * 0.16);
    const pupilR = eyeR * 0.54;

    for (const side of [-1, 1]) {
      const ex = eyeOffsetX;
      const ey = side * eyeSpreadY;
      ctx.beginPath();
      ctx.arc(ex, ey, eyeR, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFDF8';
      ctx.fill();
      ctx.lineWidth = Math.max(1.4, eyeR * 0.22);
      ctx.strokeStyle = '#182026';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(ex + eyeR * 0.28, ey, pupilR, 0, Math.PI * 2);
      ctx.fillStyle = '#182026';
      ctx.fill();

      // Hunter fierce brow
      if (!orb.isPlayer && orb.archetype === 'hunter') {
        ctx.beginPath();
        ctx.moveTo(ex + eyeR * 0.7, ey + side * eyeR * 1.15);
        ctx.lineTo(ex - eyeR * 0.65, ey + side * eyeR * 0.35);
        ctx.lineWidth = Math.max(1.8, r * 0.07);
        ctx.strokeStyle = '#182026';
        ctx.stroke();
      }
    }

    ctx.restore();

    // Golden crown for #1 leader
    if (isLeader) {
      const cw = Math.max(18, r * 0.62);
      const ch = cw * 0.58;
      const cy = -r - 6 - Math.sin(this.worldTime * 4) * 2.5;
      ctx.beginPath();
      ctx.moveTo(-cw * 0.5, cy);
      ctx.lineTo(-cw * 0.58, cy - ch);
      ctx.lineTo(-cw * 0.18, cy - ch * 0.48);
      ctx.lineTo(0, cy - ch * 1.12);
      ctx.lineTo(cw * 0.18, cy - ch * 0.48);
      ctx.lineTo(cw * 0.58, cy - ch);
      ctx.lineTo(cw * 0.5, cy);
      ctx.closePath();
      ctx.fillStyle = '#FBBF24';
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = '#182026';
      ctx.stroke();
    }

    // Crisp name label + mass integer below larger orbs
    const fontSize = Math.max(12, Math.min(22, r * 0.34));
    ctx.font = `600 ${fontSize}px "IBM Plex Sans Thai", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const labelY = r + (orb.isPlayer ? 12 : 6);
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(247, 245, 239, 0.92)';
    ctx.strokeText(orb.name, 0, labelY);
    ctx.fillStyle = '#182026';
    ctx.fillText(orb.name, 0, labelY);

    ctx.restore();
  }
}
