import { StadiumAudioEngine } from './audio';
import { getLayoutById, LAYOUT_ORDER } from './layouts';
import { loadPersistedState, savePersistedState } from './storage';
import type {
  AudioSettings,
  Bumper,
  GamePhase,
  GameSnapshot,
  LayoutDefinition,
  LayoutId,
  LayoutMode,
  MatchRecord,
  Peg,
  PersistedState,
  SpeedMultiplier,
  Team,
} from './types';
import {
  BALL_RADIUS,
  TEAM_COLORS,
  TEAM_DARK,
  TEAM_LIGHT,
  WORLD_CX,
  WORLD_H,
  WORLD_W,
} from './types';

interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  omega: number;
  team: Team;
  isGolden: boolean;
  trail: Array<{ x: number; y: number }>;
  stuckTimer: number;
  lastProgressY: number;
  warpCooldown: number;
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vrot: number;
  life: number;
  maxLife: number;
  color: string;
  shape: 'confetti' | 'spark' | 'ring';
}

interface FloatingText {
  text: string;
  subtext?: string;
  x: number;
  y: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface GoldOrb {
  active: boolean;
  x: number;
  y: number;
  r: number;
  phase: number;
}

const MAX_PARTICLES = 260;
const FIXED_DT = 1 / 120;
const HOLE_Y = 568;
const FUNNEL_TOP_Y = 472;
const FUNNEL_BOT_Y = 566;
const AUTO_RESTART_SEC = 10;

function cryptoCoin(): boolean {
  try {
    const arr = new Uint8Array(1);
    crypto.getRandomValues(arr);
    return (arr[0] & 1) === 1;
  } catch {
    return Math.random() < 0.5;
  }
}

export class BallDropEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private bgCanvas: HTMLCanvasElement;
  private bgCtx: CanvasRenderingContext2D;

  private audio: StadiumAudioEngine;
  private onSnapshot: (snap: GameSnapshot) => void;

  private rafId: number | null = null;
  private lastFrameTime = 0;
  private accumulator = 0;
  private dpr = 1;

  // Persisted / game state
  private phase: GamePhase = 'title';
  private score: [number, number] = [0, 0];
  private matches: [number, number] = [0, 0];
  private target = 1000;
  private speed: SpeedMultiplier = 1;
  private layoutMode: LayoutMode = 'auto';
  private activeLayoutId: LayoutId = 'classic';
  private layout: LayoutDefinition = getLayoutById('classic');
  private recentDrops: Team[] = [];
  private streakTeam: Team | null = null;
  private streakCount = 0;
  private bestStreak: [number, number] = [0, 0];
  private matchElapsedSec = 0;
  private history: MatchRecord[] = [];
  private names: [string, string] = ['Messi', 'Ronaldo'];
  private fairnessCounts: [number, number] = [0, 0];

  // Dynamic simulation state
  private balls: Ball[] = [];
  private pegs: Peg[] = [];
  private bumpers: Bumper[] = [];
  private clock = 0;
  private born = 0;
  private spinAngle = 0;
  private centerSpinSign: 1 | -1 = 1;
  private holeX = WORLD_CX;
  private spawnDelay = 0;
  private dropCount = 0;
  private startFlip = cryptoCoin();
  private isGoldenDrop = false;
  private goldOrb: GoldOrb = { active: false, x: WORLD_CX, y: 290, r: 12, phase: 0 };

  // Juice / FX
  private slowMoFactor = 1;
  private isSlowMo = false;
  private hitstopTimer = 0;
  private shakeAmp = 0;
  private netRipple = 0;
  private goalFlashTimer = 0;
  private goalFlashTeam: Team = 0;
  private goalFlashPts = 1;
  private layoutBannerTimer = 0;
  private autoRestartTimer = AUTO_RESTART_SEC;
  private winner: Team | null = null;
  private caption = '';
  private captionTimer = 0;
  private lastGoalId = 0;
  private lastPoints = 1;
  private lastScorer: Team | null = null;
  private lastSnapPush = 0;
  private lastSaveTime = 0;

  // Player custom photos rendered inside balls
  private playerImages: [HTMLImageElement | null, HTMLImageElement | null] = [null, null];

  // Pooled particles & floating callouts
  private particles: Particle[] = [];
  private floaters: FloatingText[] = [];
  private crowdOffsets: number[] = [];

  constructor(
    canvas: HTMLCanvasElement,
    audio: StadiumAudioEngine,
    onSnapshot: (snap: GameSnapshot) => void
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Could not acquire 2D canvas context');
    this.ctx = context;

    this.bgCanvas = document.createElement('canvas');
    this.bgCanvas.width = WORLD_W;
    this.bgCanvas.height = WORLD_H;
    const bgc = this.bgCanvas.getContext('2d');
    if (!bgc) throw new Error('Could not acquire offscreen canvas context');
    this.bgCtx = bgc;

    this.audio = audio;
    this.onSnapshot = onSnapshot;
    this.audio.setCaptionHandler((text) => {
      this.caption = text;
      this.captionTimer = 4.2;
      this.pushSnapshot(true);
    });

    // Initialize particle pool
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 5,
        rot: 0,
        vrot: 0,
        life: 0,
        maxLife: 1,
        color: '#fff',
        shape: 'confetti',
      });
    }

    // Initialize crowd bob offsets
    for (let i = 0; i < 48; i++) {
      this.crowdOffsets.push(Math.random() * Math.PI * 2);
    }

    // Load saved progress
    const saved = loadPersistedState();
    this.score = [...saved.score] as [number, number];
    this.matches = [...saved.matches] as [number, number];
    this.target = saved.target;
    this.speed = saved.speed;
    this.layoutMode = saved.layoutMode;
    this.recentDrops = [...saved.recentDrops];
    this.streakTeam = saved.streakTeam;
    this.streakCount = saved.streakCount;
    this.bestStreak = [...saved.bestStreak] as [number, number];
    this.matchElapsedSec = saved.matchElapsedSec;
    this.history = [...saved.history];
    this.names = [...saved.names] as [string, string];
    this.fairnessCounts = [...saved.fairnessCounts] as [number, number];

    this.syncLayoutFromProgress();
    this.buildStadiumBackdrop();
    this.spawnDemoBalls();
    this.resize();
    this.pushSnapshot(true);
  }

  public startLoop(): void {
    if (this.rafId !== null) return;
    this.lastFrameTime = performance.now();
    const tick = (now: number) => {
      const rawDt = Math.min(0.05, Math.max(0, (now - this.lastFrameTime) / 1000));
      this.lastFrameTime = now;
      this.update(rawDt, now);
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    // Cap DPR at 2 for silky 60fps on low-end Android phones
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(rect.width * this.dpr);
    const h = Math.round(rect.height * this.dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  public setPlayerImage(team: Team, url: string | null): void {
    if (!url) {
      this.playerImages[team] = null;
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      this.playerImages[team] = img;
    };
    img.src = url;
  }

  public setNames(names: [string, string]): void {
    this.names = [
      (names[0].trim() || 'Messi').slice(0, 14),
      (names[1].trim() || 'Ronaldo').slice(0, 14),
    ];
    this.persist();
    this.pushSnapshot(true);
  }

  public setTarget(nextTarget: number): void {
    this.target = Math.max(1, Math.min(99999, Math.floor(nextTarget) || 1000));
    this.persist();
    this.pushSnapshot(true);
  }

  public setSpeed(next: SpeedMultiplier): void {
    this.speed = next;
    this.persist();
    this.pushSnapshot(true);
  }

  public cycleSpeed(): void {
    const map: Record<SpeedMultiplier, SpeedMultiplier> = { 1: 2, 2: 5, 5: 10, 10: 1 };
    this.setSpeed(map[this.speed]);
  }

  public setLayoutMode(mode: LayoutMode): void {
    this.layoutMode = mode;
    if (mode !== 'auto') {
      this.applyLayout(mode, true);
    } else {
      this.syncLayoutFromProgress();
    }
    this.persist();
    this.pushSnapshot(true);
  }

  public updateAudioSettings(next: AudioSettings): void {
    this.audio.updateSettings(next);
    this.persist(next);
  }

  public startOrToggle(): void {
    this.audio.unlock();
    if (this.phase === 'title') {
      this.phase = 'playing';
      this.winner = null;
      this.balls = [];
      this.spawnDelay = 0.25;
      this.audio.playStartWhistle();
      this.audio.setMusicPlaying(true);
      this.audio.speak(`Welcome to Axe Cutter Live! ${this.names[0]} versus ${this.names[1]}. Let's drop!`, true);
      this.pushSnapshot(true);
      return;
    }

    if (this.phase === 'winner') {
      this.startNextMatch(true);
      return;
    }

    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.audio.setMusicPlaying(false);
      this.audio.setCrowdExcitement(0);
      this.pushSnapshot(true);
      return;
    }

    if (this.phase === 'paused') {
      this.phase = 'playing';
      this.audio.setMusicPlaying(true);
      this.pushSnapshot(true);
    }
  }

  public pause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.audio.setMusicPlaying(false);
      this.audio.setCrowdExcitement(0);
      this.pushSnapshot(true);
    }
  }

  public resume(): void {
    if (this.phase === 'paused') {
      this.audio.unlock();
      this.phase = 'playing';
      this.audio.setMusicPlaying(true);
      this.pushSnapshot(true);
    }
  }

  public startNextMatch(playWhistle = false): void {
    this.score = [0, 0];
    this.recentDrops = [];
    this.streakTeam = null;
    this.streakCount = 0;
    this.bestStreak = [0, 0];
    this.matchElapsedSec = 0;
    this.winner = null;
    this.balls = [];
    this.spawnDelay = 0.35;
    this.autoRestartTimer = AUTO_RESTART_SEC;
    this.phase = 'playing';
    this.goalFlashTimer = 0;
    this.isSlowMo = false;
    this.slowMoFactor = 1;
    this.syncLayoutFromProgress();
    if (playWhistle) {
      this.audio.unlock();
      this.audio.playStartWhistle();
      this.audio.speak(`New match! First to ${this.target}!`, true);
    }
    this.audio.setMusicPlaying(true);
    this.persist();
    this.pushSnapshot(true);
  }

  public hardReset(): void {
    this.score = [0, 0];
    this.matches = [0, 0];
    this.recentDrops = [];
    this.streakTeam = null;
    this.streakCount = 0;
    this.bestStreak = [0, 0];
    this.matchElapsedSec = 0;
    this.fairnessCounts = [0, 0];
    this.winner = null;
    this.balls = [];
    this.spawnDelay = 0.15;
    this.dropCount = 0;
    this.autoRestartTimer = AUTO_RESTART_SEC;
    this.goalFlashTimer = 0;
    this.isSlowMo = false;
    this.slowMoFactor = 1;
    this.phase = 'paused';
    this.audio.setMusicPlaying(false);
    this.audio.setCrowdExcitement(0);
    this.syncLayoutFromProgress();
    this.persist();
    this.pushSnapshot(true);
  }

  public clearHistory(): void {
    this.history = [];
    this.persist();
    this.pushSnapshot(true);
  }

  public getPersistedState(audioOverride?: AudioSettings): PersistedState {
    const base = loadPersistedState();
    return {
      score: [...this.score] as [number, number],
      matches: [...this.matches] as [number, number],
      target: this.target,
      speed: this.speed,
      layoutMode: this.layoutMode,
      recentDrops: [...this.recentDrops.slice(-24)],
      streakTeam: this.streakTeam,
      streakCount: this.streakCount,
      bestStreak: [...this.bestStreak] as [number, number],
      matchElapsedSec: this.matchElapsedSec,
      history: [...this.history.slice(0, 50)],
      audio: audioOverride ? { ...audioOverride } : base.audio,
      names: [...this.names] as [string, string],
      fairnessCounts: [...this.fairnessCounts] as [number, number],
    };
  }

  private persist(audioOverride?: AudioSettings): void {
    savePersistedState(this.getPersistedState(audioOverride));
    this.lastSaveTime = performance.now();
  }

  private syncLayoutFromProgress(): void {
    if (this.layoutMode !== 'auto') {
      this.applyLayout(this.layoutMode, false);
      return;
    }
    const total = this.score[0] + this.score[1];
    const idx = Math.floor(total / 10) % LAYOUT_ORDER.length;
    const nextId = LAYOUT_ORDER[idx];
    if (nextId !== this.activeLayoutId || !this.pegs.length) {
      this.applyLayout(nextId, total > 0);
    }
  }

  private applyLayout(id: LayoutId, announce: boolean): void {
    this.activeLayoutId = id;
    this.layout = getLayoutById(id);
    this.pegs = this.layout.pegs.map((p) => ({ ...p, flash: 0 }));
    this.bumpers = this.layout.bumpers.map((b) => ({ ...b, flash: 0 }));
    if (announce) {
      this.layoutBannerTimer = 2.2;
      this.addFloater(this.layout.name.toUpperCase(), 'NEW ARENA', WORLD_CX, 220, '#F5C438', 24);
    }
  }

  private spawnDemoBalls(): void {
    // Live animated title background: two ambient balls gently bouncing through the stadium
    this.born = this.clock;
    this.balls = [
      {
        x: 112,
        y: 66,
        vx: 38,
        vy: 0,
        angle: 0,
        omega: 0,
        team: 0,
        isGolden: false,
        trail: [],
        stuckTimer: 0,
        lastProgressY: 66,
        warpCooldown: 0,
      },
      {
        x: WORLD_W - 112,
        y: 66,
        vx: -38,
        vy: 0,
        angle: 0,
        omega: 0,
        team: 1,
        isGolden: false,
        trail: [],
        stuckTimer: 0,
        lastProgressY: 66,
        warpCooldown: 0,
      },
    ];
  }

  private dropPair(): void {
    this.born = this.clock;
    this.dropCount++;
    // Strictly fair alternating left/right lane assignment + random initial flip
    const blueOnLeft = ((this.dropCount + (this.startFlip ? 1 : 0)) % 2) === 0;
    this.centerSpinSign = this.dropCount % 2 === 0 ? 1 : -1;

    // Record lane parity for transparency
    if (blueOnLeft) this.fairnessCounts[0]++;
    else this.fairnessCounts[1]++;

    // Every 8th drop is an exciting Golden Bonus Round (both balls worth +3)
    this.isGoldenDrop = this.dropCount % 8 === 0;

    // Spawn the floating symmetric Golden Bonus Orb (turns first ball to hit it into +5 GOLD!)
    this.goldOrb = {
      active: !this.isGoldenDrop && this.dropCount % 3 === 0,
      x: WORLD_CX,
      y: 294,
      r: 12,
      phase: Math.random() * Math.PI * 2,
    };

    const offset = (Math.random() - 0.5) * 26;
    const vxBase = (Math.random() - 0.5) * 70;
    const leftX = 96 + offset;
    const rightX = WORLD_W - leftX;

    this.balls = [0, 1].map((team) => {
      const isLeft = team === 0 ? blueOnLeft : !blueOnLeft;
      const startX = isLeft ? leftX : rightX;
      return {
        x: startX,
        y: 62,
        vx: isLeft ? vxBase : -vxBase,
        vy: 0,
        angle: 0,
        omega: 0,
        team: team as Team,
        isGolden: this.isGoldenDrop,
        trail: [],
        stuckTimer: 0,
        lastProgressY: 62,
        warpCooldown: 0,
      };
    });

    if (this.isGoldenDrop) {
      this.addFloater('GOLDEN DROP', 'WORTH +3 PTS', WORLD_CX, 200, '#F5C438', 26);
      this.audio.playGoldenPickup();
    }
    this.pushSnapshot(true);
  }

  private holeHalfGap(): number {
    const elapsed = this.clock - this.born;
    // Small moving hole for high tension, gently widening if a drop goes past 16s
    if (elapsed < 16) return 21;
    if (elapsed < 26) return 27;
    return 34;
  }

  private isShutterClosed(): boolean {
    const elapsed = this.clock - this.born;
    // Rhythmic moving shutter protects the hole early in each drop
    if (elapsed >= 22) return false;
    return (this.clock % 4.2) < 2.25;
  }

  private portalLeftX(): number {
    return WORLD_CX + Math.sin(this.clock * 1.35) * 144;
  }

  private update(rawDt: number, now: number): void {
    // Decay FX timers in real time
    if (this.goalFlashTimer > 0) this.goalFlashTimer = Math.max(0, this.goalFlashTimer - rawDt);
    if (this.layoutBannerTimer > 0) this.layoutBannerTimer = Math.max(0, this.layoutBannerTimer - rawDt);
    if (this.captionTimer > 0) {
      this.captionTimer = Math.max(0, this.captionTimer - rawDt);
      if (this.captionTimer === 0) {
        this.caption = '';
        this.pushSnapshot(true);
      }
    }
    if (this.shakeAmp > 0) this.shakeAmp = Math.max(0, this.shakeAmp - rawDt * 34);
    if (this.netRipple > 0) this.netRipple = Math.max(0, this.netRipple - rawDt * 2.2);

    // Update particles & floating texts
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life -= rawDt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      if (p.shape === 'ring') {
        p.size += rawDt * 180;
      } else {
        p.x += p.vx * rawDt;
        p.y += p.vy * rawDt;
        p.vy += (p.shape === 'confetti' ? 320 : 480) * rawDt;
        if (p.shape === 'confetti') {
          p.vx *= 0.985;
          p.x += Math.sin(this.clock * 8 + p.rot) * 18 * rawDt;
        }
        p.rot += p.vrot * rawDt;
      }
    }

    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.life -= rawDt;
      f.y += f.vy * rawDt;
      f.vy *= 0.94;
      if (f.life <= 0) this.floaters.splice(i, 1);
    }

    // Decay peg & bumper hit flashes
    for (const p of this.pegs) {
      if (p.flash && p.flash > 0) p.flash = Math.max(0, p.flash - rawDt * 5);
    }
    for (const b of this.bumpers) {
      if (b.flash && b.flash > 0) b.flash = Math.max(0, b.flash - rawDt * 4.5);
    }

    // Winner celebration auto-restart countdown
    if (this.phase === 'winner') {
      this.spinAngle += rawDt * 1.4;
      this.holeX = WORLD_CX + Math.sin(this.clock * 1.2) * 52;
      this.clock += rawDt;
      if (Math.random() < 0.35) {
        this.spawnConfetti(
          WORLD_W * (0.15 + Math.random() * 0.7),
          -10,
          this.winner !== null ? TEAM_COLORS[this.winner] : '#F5C438',
          2
        );
      }
      const prevSec = Math.ceil(this.autoRestartTimer);
      this.autoRestartTimer = Math.max(0, this.autoRestartTimer - rawDt);
      if (Math.ceil(this.autoRestartTimer) !== prevSec) {
        this.pushSnapshot(true);
      }
      if (this.autoRestartTimer <= 0) {
        this.startNextMatch(true);
      }
      return;
    }

    // Hitstop freeze frame on big goals
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - rawDt);
      return;
    }

    // Title screen runs gentle live ambient simulation
    if (this.phase === 'title') {
      this.accumulator += rawDt * 0.78;
      let steps = 0;
      while (this.accumulator >= FIXED_DT && steps < 6) {
        this.stepPhysics(FIXED_DT, true);
        this.accumulator -= FIXED_DT;
        steps++;
      }
      return;
    }

    if (this.phase !== 'playing') return;

    this.matchElapsedSec += rawDt;

    // Slow-motion detection when a ball enters the final danger zone near the hole (1x & 2x only)
    let nearHole = false;
    if (this.speed <= 2) {
      for (const b of this.balls) {
        const dx = Math.abs(b.x - this.holeX);
        if (b.y > 492 && dx < 62 && b.y < HOLE_Y + 4) {
          nearHole = true;
          break;
        }
      }
    }
    const targetSlow = nearHole ? 0.38 : 1;
    this.slowMoFactor += (targetSlow - this.slowMoFactor) * Math.min(1, rawDt * 12);
    const nextSlowState = this.slowMoFactor < 0.72;
    if (nextSlowState !== this.isSlowMo) {
      this.isSlowMo = nextSlowState;
      this.pushSnapshot(true);
    }

    // Crowd excitement rises smoothly as balls get closer to the hole
    let maxY = 0;
    for (const b of this.balls) {
      if (b.y > maxY) maxY = b.y;
    }
    const excitement = this.balls.length ? Math.max(0, Math.min(1, (maxY - 260) / 310)) : 0.1;
    this.audio.setCrowdExcitement(nearHole ? 1 : excitement);

    // Fixed-timestep sub-stepping for tunneling-free physics even at 10x speed
    const simScale = this.speed * this.slowMoFactor;
    this.accumulator += rawDt * simScale;
    const maxSubSteps = Math.max(8, this.speed * 10);
    let steps = 0;
    while (this.accumulator >= FIXED_DT && steps < maxSubSteps) {
      this.stepPhysics(FIXED_DT, false);
      this.accumulator -= FIXED_DT;
      steps++;
    }
    // Clamp runaway accumulator on tab resume
    if (this.accumulator > FIXED_DT * 6) {
      this.accumulator = 0;
    }

    // Periodic save every 5 seconds while playing
    if (now - this.lastSaveTime > 5000) {
      this.persist();
    }
    // Throttled snapshot refresh
    if (now - this.lastSnapPush > 350) {
      this.pushSnapshot(false);
    }
  }

  private stepPhysics(dt: number, demoMode: boolean): void {
    this.clock += dt;
    this.spinAngle += 2.3 * dt;

    // Smooth moving goal hole
    this.holeX = WORLD_CX + Math.sin(this.clock * 1.45) * 56 + Math.sin(this.clock * 2.85) * 20;

    // Animate Golden Bonus Orb symmetrically around center
    if (this.goldOrb.active) {
      this.goldOrb.phase += dt * 1.9;
      this.goldOrb.x = WORLD_CX + Math.sin(this.goldOrb.phase) * 92;
      this.goldOrb.y = 294 + Math.cos(this.goldOrb.phase * 2) * 14;
    }

    if (!this.balls.length) {
      this.spawnDelay -= dt;
      if (this.spawnDelay <= 0) {
        if (demoMode) this.spawnDemoBalls();
        else this.dropPair();
      }
      return;
    }

    const gap = this.holeHalfGap();
    const shutterClosed = !demoMode && this.isShutterClosed();
    const pxLeft = this.portalLeftX();
    const pxRight = WORLD_W - pxLeft;
    const portalsActive = this.clock - this.born < 17;

    // Symmetric funnel walls sloping toward the moving hole
    const funnelWalls: Array<[number, number, number, number]> = [
      [0, FUNNEL_TOP_Y, this.holeX - gap, FUNNEL_BOT_Y],
      [WORLD_W, FUNNEL_TOP_Y, this.holeX + gap, FUNNEL_BOT_Y],
    ];

    for (const b of this.balls) {
      // Gentle suspenseful fall gravity + soft air drag
      b.vy += 205 * dt;
      // Subtle symmetric alternating breeze so drops dance unpredictably
      b.vx += Math.sin(this.clock * 0.9) * 22 * dt;
      // Gentle drag for smooth realistic feel
      b.vx *= Math.pow(0.92, dt);
      b.vy = Math.min(180, b.vy);
      if (b.warpCooldown > 0) b.warpCooldown -= dt;

      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.angle += b.omega * dt;
      b.omega *= Math.pow(0.75, dt);

      // Record light motion trail (every ~3rd step visually via deduped dist)
      const lastPt = b.trail[b.trail.length - 1];
      if (!lastPt || Math.hypot(b.x - lastPt.x, b.y - lastPt.y) > 4.5) {
        b.trail.push({ x: b.x, y: b.y });
        if (b.trail.length > (b.isGolden ? 14 : 8)) b.trail.shift();
      }

      // Arena side walls
      if (b.x < BALL_RADIUS + 4) {
        b.x = BALL_RADIUS + 4;
        b.vx = Math.abs(b.vx) * 0.72 + 12;
        b.omega = b.vy / BALL_RADIUS;
      } else if (b.x > WORLD_W - BALL_RADIUS - 4) {
        b.x = WORLD_W - BALL_RADIUS - 4;
        b.vx = -Math.abs(b.vx) * 0.72 - 12;
        b.omega = -b.vy / BALL_RADIUS;
      }

      // Top ceiling bounce
      if (b.y < BALL_RADIUS + 26) {
        b.y = BALL_RADIUS + 26;
        b.vy = Math.abs(b.vy) * 0.5 + 15;
      }

      // Golden Bonus Orb collision
      if (!demoMode && this.goldOrb.active) {
        const dx = b.x - this.goldOrb.x;
        const dy = b.y - this.goldOrb.y;
        if (dx * dx + dy * dy < (BALL_RADIUS + this.goldOrb.r) ** 2) {
          this.goldOrb.active = false;
          b.isGolden = true;
          this.audio.playGoldenPickup();
          this.spawnSparks(b.x, b.y, '#F5C438', 16);
          this.addFloater('GOLD ×5!', this.names[b.team].toUpperCase(), b.x, b.y - 16, '#F5C438', 22);
        }
      }

      // Peg collisions
      for (const p of this.pegs) {
        const hitV = this.collideCircle(b, p.x, p.y, p.r, 0, 0, 0.72);
        if (hitV > 36) {
          p.flash = 1;
          if (!demoMode && this.speed <= 2) {
            this.audio.playPegHit(Math.min(1, hitV / 180));
          }
          if (hitV > 90) this.spawnSparks(p.x, p.y, '#E2F5EB', 3);
        }
      }

      // Bumpers (pinball bounce)
      for (const bm of this.bumpers) {
        const dx = b.x - bm.x;
        const dy = b.y - bm.y;
        const d = Math.hypot(dx, dy);
        const minDist = BALL_RADIUS + bm.r;
        if (d < minDist && d > 0.001) {
          const nx = dx / d;
          const ny = dy / d;
          b.x = bm.x + nx * minDist;
          b.y = bm.y + ny * minDist;
          b.vx = nx * bm.power + (Math.random() - 0.5) * 18;
          b.vy = ny * bm.power;
          b.omega = (Math.random() - 0.5) * 14;
          bm.flash = 1;
          if (!demoMode) {
            this.audio.playBumperHit();
            if (this.speed <= 2) this.shakeAmp = Math.max(this.shakeAmp, 2.2);
          }
          this.spawnSparks(bm.x + nx * bm.r, bm.y + ny * bm.r, '#FF5C8D', 7);
          this.spawnRing(bm.x, bm.y, '#FF5C8D');
        }
      }

      // Extra static walls for current layout
      for (const w of this.layout.extraWalls) {
        this.collideSegment(b, w.x1, w.y1, w.x2, w.y2, 4, 0, 0, 0.72);
      }

      // Rotating spinners
      for (const sp of this.layout.spinners) {
        const isCenter = Math.abs(sp.cx - WORLD_CX) < 2;
        const dir = isCenter ? this.centerSpinSign : sp.dir;
        const ang = this.spinAngle * dir * (sp.speed / 2.4);
        const omegaBar = 2.3 * dir * (sp.speed / 2.4);
        const c = Math.cos(ang) * sp.halfLen;
        const s = Math.sin(ang) * sp.halfLen;
        this.collideSegment(b, sp.cx - c, sp.cy - s, sp.cx + c, sp.cy + s, 4.5, sp.cx, sp.cy, 0.78, omegaBar);
        if (sp.cross) {
          const c2 = Math.cos(ang + Math.PI / 2) * sp.halfLen;
          const s2 = Math.sin(ang + Math.PI / 2) * sp.halfLen;
          this.collideSegment(
            b,
            sp.cx - c2,
            sp.cy - s2,
            sp.cx + c2,
            sp.cy + s2,
            4.5,
            sp.cx,
            sp.cy,
            0.78,
            omegaBar
          );
        }
      }

      // Swinging pendulum gate (Twin Vortex layout)
      if (this.layout.hasPendulum && this.layout.pendulumY) {
        const px = WORLD_CX + Math.sin(this.clock * 2.1) * 86;
        const py = this.layout.pendulumY;
        const pVx = Math.cos(this.clock * 2.1) * 86 * 2.1;
        this.collideSegment(b, px - 26, py, px + 26, py, 5, px, py, 0.85, 0, pVx, 0);
      }

      // Moving twin portals
      if (portalsActive && b.warpCooldown <= 0) {
        const d1 = Math.hypot(b.x - pxLeft, b.y - this.layout.portalY1);
        const d2 = Math.hypot(b.x - pxRight, b.y - this.layout.portalY2);
        if (d1 < BALL_RADIUS + 11 || d2 < BALL_RADIUS + 11) {
          const fromX = d1 < d2 ? pxLeft : pxRight;
          const fromY = d1 < d2 ? this.layout.portalY1 : this.layout.portalY2;
          this.spawnRing(fromX, fromY, '#A855F7');
          this.spawnSparks(fromX, fromY, '#C084FC', 10);
          // Symmetrically warp back near top
          const side = cryptoCoin() ? 1 : -1;
          b.x = WORLD_CX + side * (36 + Math.random() * 110);
          b.y = 66;
          b.vx = -side * (20 + Math.random() * 50);
          b.vy = 10;
          b.trail = [];
          b.warpCooldown = 1.6;
          this.spawnRing(b.x, b.y, '#C084FC');
          if (!demoMode) this.audio.playPortalWarp();
        }
      }

      // Funnel walls
      for (const [x1, y1, x2, y2] of funnelWalls) {
        this.collideSegment(b, x1, y1, x2, y2, 4.5, 0, 0, 0.65);
      }

      // Moving hole shutter
      if (shutterClosed) {
        const hitV = this.collideSegment(
          b,
          this.holeX - gap - 8,
          FUNNEL_BOT_Y - 12,
          this.holeX + gap + 8,
          FUNNEL_BOT_Y - 12,
          4.5,
          0,
          0,
          0.72
        );
        if (hitV > 45 && !demoMode) this.audio.playShutterHit();
      }

      // Anti-stuck safeguard (never deadlock on top of a peg during live stream)
      if (Math.abs(b.y - b.lastProgressY) > 12) {
        b.lastProgressY = b.y;
        b.stuckTimer = 0;
      } else {
        b.stuckTimer += dt;
        if (b.stuckTimer > 2.4) {
          b.stuckTimer = 0;
          b.vx += (cryptoCoin() ? 1 : -1) * 95;
          b.vy -= 85;
        }
      }
    }

    // Ball-to-ball elastic collision
    if (this.balls.length === 2) {
      const a = this.balls[0];
      const b = this.balls[1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const minD = BALL_RADIUS * 2;
      if (d < minD && d > 0.001) {
        const nx = dx / d;
        const ny = dy / d;
        const overlap = (minD - d) * 0.5;
        a.x -= nx * overlap;
        a.y -= ny * overlap;
        b.x += nx * overlap;
        b.y += ny * overlap;
        const rvx = b.vx - a.vx;
        const rvy = b.vy - a.vy;
        const vn = rvx * nx + rvy * ny;
        if (vn < 0) {
          const impulse = -0.92 * vn;
          a.vx -= impulse * nx;
          a.vy -= impulse * ny;
          b.vx += impulse * nx;
          b.vy += impulse * ny;
          if (!demoMode && -vn > 45 && this.speed <= 2) {
            this.audio.playPegHit(0.75);
          }
          if (-vn > 70) {
            this.spawnSparks((a.x + b.x) / 2, (a.y + b.y) / 2, '#FFFFFF', 4);
          }
        }
      }
    }

    // Check goal hole scoring
    let scoredBall: Ball | null = null;
    for (const b of this.balls) {
      if (b.y > HOLE_Y + 28) {
        scoredBall = b;
        break;
      }
    }

    if (scoredBall) {
      if (demoMode) {
        this.netRipple = 1;
        this.spawnConfetti(this.holeX, HOLE_Y, TEAM_COLORS[scoredBall.team], 14);
        this.balls = [];
        this.spawnDelay = 0.7;
        return;
      }
      this.handleGoal(scoredBall);
    }
  }

  private handleGoal(ball: Ball): void {
    const team = ball.team;
    const pts = ball.isGolden ? (this.isGoldenDrop ? 3 : 5) : 1;

    this.score[team] += pts;
    this.recentDrops.push(team);
    if (this.recentDrops.length > 24) this.recentDrops.shift();

    if (this.streakTeam === team) {
      this.streakCount++;
    } else {
      this.streakTeam = team;
      this.streakCount = 1;
    }
    if (this.streakCount > this.bestStreak[team]) {
      this.bestStreak[team] = this.streakCount;
    }

    this.lastScorer = team;
    this.lastPoints = pts;
    this.lastGoalId++;
    this.goalFlashTeam = team;
    this.goalFlashPts = pts;
    this.goalFlashTimer = pts > 1 ? 1.85 : 1.35;
    this.netRipple = 1;
    this.balls = [];
    this.spawnDelay = this.speed >= 5 ? 0.35 : 0.9;
    this.isSlowMo = false;
    this.slowMoFactor = 1;

    // Visual celebration
    const color = pts > 1 ? '#F5C438' : TEAM_COLORS[team];
    this.spawnConfetti(this.holeX, HOLE_Y - 12, TEAM_COLORS[team], pts > 1 ? 52 : 30);
    if (pts > 1) {
      this.spawnConfetti(this.holeX, HOLE_Y - 16, '#F5C438', 24);
      this.spawnRing(this.holeX, HOLE_Y, '#F5C438');
      this.hitstopTimer = 0.05;
      this.shakeAmp = 7;
    } else {
      this.spawnRing(this.holeX, HOLE_Y, TEAM_COLORS[team]);
      this.hitstopTimer = this.speed <= 2 ? 0.032 : 0;
      this.shakeAmp = this.speed <= 2 ? 4.2 : 1.5;
    }

    const label =
      pts > 1
        ? `GOLD +${pts}!`
        : this.streakCount >= 3
          ? `${this.streakCount}× STREAK!`
          : `${this.names[team].toUpperCase()} +1`;
    this.addFloater(
      label,
      pts > 1 ? `${this.names[team].toUpperCase()} BONUS` : undefined,
      WORLD_CX,
      250,
      color,
      pts > 1 ? 34 : 28
    );

    // Check for match winner
    const isWinner = this.score[team] >= this.target;
    if (isWinner) {
      this.winner = team;
      this.matches[team]++;
      this.phase = 'winner';
      this.autoRestartTimer = AUTO_RESTART_SEC;
      this.hitstopTimer = 0.06;
      this.shakeAmp = 9;
      this.audio.setMusicPlaying(false);
      this.audio.setCrowdExcitement(1);
      // Save match history entry
      this.history.unshift({
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        winner: team,
        score: [...this.score] as [number, number],
        target: this.target,
        bestStreak: [...this.bestStreak] as [number, number],
        durationSec: Math.max(1, Math.round(this.matchElapsedSec)),
        completedAt: Date.now(),
      });
      if (this.history.length > 50) this.history.length = 50;
      // Huge victory confetti shower
      this.spawnConfetti(WORLD_CX - 80, 120, TEAM_COLORS[team], 45);
      this.spawnConfetti(WORLD_CX + 80, 120, '#F5C438', 45);
    } else {
      if (this.speed <= 2 || pts > 1) {
        this.audio.playGoalHorn(pts > 1);
        this.audio.playCrowdRoar(pts > 1 ? 1.5 : 1.0);
      } else {
        this.audio.playPegHit(0.9);
      }
      // Change arena layout every 10 goals in Auto mode
      this.syncLayoutFromProgress();
    }

    this.audio.commentGoal(
      team,
      this.score,
      this.names,
      pts,
      this.streakCount,
      isWinner,
      this.target,
      this.speed
    );
    this.persist();
    this.pushSnapshot(true);
  }

  private collideCircle(
    b: Ball,
    px: number,
    py: number,
    pr: number,
    pvx: number,
    pvy: number,
    restitution: number
  ): number {
    const dx = b.x - px;
    const dy = b.y - py;
    const d = Math.hypot(dx, dy);
    const minD = BALL_RADIUS + pr;
    if (d >= minD || d < 0.0001) return 0;

    const nx = dx / d;
    const ny = dy / d;
    b.x = px + nx * minD;
    b.y = py + ny * minD;

    const rvx = b.vx - pvx;
    const rvy = b.vy - pvy;
    const vn = rvx * nx + rvy * ny;
    if (vn < 0) {
      b.vx -= (1 + restitution) * vn * nx;
      b.vy -= (1 + restitution) * vn * ny;
      // Tangential friction imparts realistic spin
      const tx = -ny;
      const ty = nx;
      const vt = rvx * tx + rvy * ty;
      b.omega = vt / BALL_RADIUS;
      return -vn;
    }
    return 0;
  }

  private collideSegment(
    b: Ball,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    thickness: number,
    pivotX: number,
    pivotY: number,
    restitution: number,
    omegaBar = 0,
    linVx = 0,
    linVy = 0
  ): number {
    const sx = x2 - x1;
    const sy = y2 - y1;
    const lenSq = sx * sx + sy * sy;
    const t = lenSq > 0 ? Math.max(0, Math.min(1, ((b.x - x1) * sx + (b.y - y1) * sy) / lenSq)) : 0;
    const cx = x1 + sx * t;
    const cy = y1 + sy * t;
    const pvx = linVx + (omegaBar ? -(cy - pivotY) * omegaBar : 0);
    const pvy = linVy + (omegaBar ? (cx - pivotX) * omegaBar : 0);
    return this.collideCircle(b, cx, cy, thickness, pvx, pvy, restitution);
  }

  private spawnConfetti(x: number, y: number, primary: string, count: number): void {
    const palette = [primary, '#F5C438', '#FFFFFF', primary];
    let spawned = 0;
    for (const p of this.particles) {
      if (p.active) continue;
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 18;
      p.y = y + (Math.random() - 0.5) * 10;
      p.vx = (Math.random() - 0.5) * 290;
      p.vy = -120 - Math.random() * 260;
      p.size = 4 + Math.random() * 5;
      p.rot = Math.random() * Math.PI * 2;
      p.vrot = (Math.random() - 0.5) * 14;
      p.life = 0.9 + Math.random() * 0.9;
      p.maxLife = p.life;
      p.color = palette[spawned % palette.length];
      p.shape = 'confetti';
      spawned++;
      if (spawned >= count) return;
    }
  }

  private spawnSparks(x: number, y: number, color: string, count: number): void {
    let spawned = 0;
    for (const p of this.particles) {
      if (p.active) continue;
      p.active = true;
      p.x = x;
      p.y = y;
      const a = Math.random() * Math.PI * 2;
      const sp = 60 + Math.random() * 140;
      p.vx = Math.cos(a) * sp;
      p.vy = Math.sin(a) * sp - 30;
      p.size = 2 + Math.random() * 2.5;
      p.rot = 0;
      p.vrot = 0;
      p.life = 0.22 + Math.random() * 0.22;
      p.maxLife = p.life;
      p.color = color;
      p.shape = 'spark';
      spawned++;
      if (spawned >= count) return;
    }
  }

  private spawnRing(x: number, y: number, color: string): void {
    for (const p of this.particles) {
      if (p.active) continue;
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = 0;
      p.vy = 0;
      p.size = 12;
      p.rot = 0;
      p.vrot = 0;
      p.life = 0.42;
      p.maxLife = 0.42;
      p.color = color;
      p.shape = 'ring';
      return;
    }
  }

  private addFloater(
    text: string,
    subtext: string | undefined,
    x: number,
    y: number,
    color: string,
    size: number
  ): void {
    this.floaters.push({
      text,
      subtext,
      x,
      y,
      vy: -38,
      life: 1.35,
      maxLife: 1.35,
      color,
      size,
    });
    if (this.floaters.length > 6) this.floaters.shift();
  }

  // ---------- Pre-rendered stadium pitch backdrop for crisp 60fps ----------

  private buildStadiumBackdrop(): void {
    const g = this.bgCtx;

    // Deep floodlit emerald turf gradient
    const baseGrad = g.createLinearGradient(0, 0, 0, WORLD_H);
    baseGrad.addColorStop(0, '#071E14');
    baseGrad.addColorStop(0.11, '#0C3E25');
    baseGrad.addColorStop(0.55, '#0F4B2C');
    baseGrad.addColorStop(1, '#072415');
    g.fillStyle = baseGrad;
    g.fillRect(0, 0, WORLD_W, WORLD_H);

    // Alternating mowed grass stripes
    const stripeCount = 11;
    const stripeH = (WORLD_H - 52) / stripeCount;
    for (let i = 0; i < stripeCount; i++) {
      g.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.032)' : 'rgba(0,0,0,0.045)';
      g.fillRect(0, 52 + i * stripeH, WORLD_W, stripeH);
    }

    // Upper stadium grandstand tier silhouette
    const standGrad = g.createLinearGradient(0, 0, 0, 56);
    standGrad.addColorStop(0, '#05100C');
    standGrad.addColorStop(1, '#0B2318');
    g.fillStyle = standGrad;
    g.fillRect(0, 0, WORLD_W, 52);

    // Subtle LED advertising board strip
    const ledGrad = g.createLinearGradient(0, 48, WORLD_W, 48);
    ledGrad.addColorStop(0, '#29A8F2');
    ledGrad.addColorStop(0.5, '#F5C438');
    ledGrad.addColorStop(1, '#EF3E3A');
    g.fillStyle = ledGrad;
    g.globalAlpha = 0.55;
    g.fillRect(0, 49, WORLD_W, 3);
    g.globalAlpha = 1;

    // Crisp white stadium pitch chalk markings
    g.strokeStyle = 'rgba(241, 245, 249, 0.16)';
    g.lineWidth = 2;
    g.strokeRect(14, 62, WORLD_W - 28, WORLD_H - 76);

    // Halfway line
    g.beginPath();
    g.moveTo(14, 294);
    g.lineTo(WORLD_W - 14, 294);
    g.stroke();

    // Center circle & spot
    g.beginPath();
    g.arc(WORLD_CX, 294, 58, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = 'rgba(241, 245, 249, 0.2)';
    g.beginPath();
    g.arc(WORLD_CX, 294, 4, 0, Math.PI * 2);
    g.fill();

    // Bottom penalty box & goal arc framing the moving hole
    g.strokeRect(78, 492, WORLD_W - 156, 114);
    g.beginPath();
    g.arc(WORLD_CX, 492, 46, Math.PI, Math.PI * 2);
    g.stroke();

    // Subtle upper corner floodlight halos
    const addGlow = (cx: number, cy: number, r: number, alpha: number) => {
      const grad = g.createRadialGradient(cx, cy, 4, cx, cy, r);
      grad.addColorStop(0, `rgba(255, 248, 220, ${alpha})`);
      grad.addColorStop(0.5, `rgba(200, 240, 215, ${alpha * 0.25})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.fillRect(cx - r, cy - r, r * 2, r * 2);
    };
    addGlow(28, 36, 170, 0.2);
    addGlow(WORLD_W - 28, 36, 170, 0.2);
    addGlow(WORLD_CX, 294, 220, 0.08);
  }

  // ---------- Frame Render ----------

  private render(): void {
    const ctx = this.ctx;
    const cw = this.canvas.width;
    const ch = this.canvas.height;

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#050E0A';
    ctx.fillRect(0, 0, cw, ch);

    // Uniform scale preserving aspect ratio (cover-fit gently on tall 9:16 phones)
    const scale = Math.min(cw / WORLD_W, ch / WORLD_H);
    const offsetX = (cw - WORLD_W * scale) / 2;
    const offsetY = (ch - WORLD_H * scale) / 2;
    const sx = this.shakeAmp > 0 ? (Math.random() - 0.5) * this.shakeAmp * 2 : 0;
    const sy = this.shakeAmp > 0 ? (Math.random() - 0.5) * this.shakeAmp * 2 : 0;

    ctx.translate(offsetX + sx * scale, offsetY + sy * scale);
    ctx.scale(scale, scale);

    // 1. Pre-rendered stadium pitch
    ctx.drawImage(this.bgCanvas, 0, 0);

    // 2. Subtle animated stadium crowd silhouettes in upper stand
    this.drawCrowd(ctx);

    // 3. Slow-mo golden spotlight vignette over the hole
    if (this.isSlowMo) {
      const grad = ctx.createRadialGradient(this.holeX, HOLE_Y - 26, 20, this.holeX, HOLE_Y - 26, 165);
      grad.addColorStop(0, 'rgba(245, 196, 56, 0.16)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0.32)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    }

    // 4. Goal flash tint
    if (this.goalFlashTimer > 0) {
      const a = Math.min(0.24, this.goalFlashTimer * 0.18);
      ctx.fillStyle = this.goalFlashPts > 1 ? '#F5C438' : TEAM_COLORS[this.goalFlashTeam];
      ctx.globalAlpha = a;
      ctx.fillRect(0, 0, WORLD_W, WORLD_H);
      ctx.globalAlpha = 1;
    }

    // 5. Moving Goal Hole & rippled net
    this.drawGoalHole(ctx);

    // 6. Warp Portals
    if (this.clock - this.born < 17) {
      const pxL = this.portalLeftX();
      this.drawPortal(ctx, pxL, this.layout.portalY1);
      this.drawPortal(ctx, WORLD_W - pxL, this.layout.portalY2);
    }

    // 7. Golden Bonus Orb
    if (this.goldOrb.active) {
      this.drawGoldOrb(ctx, this.goldOrb.x, this.goldOrb.y, this.goldOrb.r);
    }

    // 8. Static extra walls & funnel walls
    const gap = this.holeHalfGap();
    for (const w of this.layout.extraWalls) {
      this.drawRail(ctx, w.x1, w.y1, w.x2, w.y2, w.color || '#D1E7DC');
    }
    this.drawRail(ctx, 0, FUNNEL_TOP_Y, this.holeX - gap, FUNNEL_BOT_Y, '#E2F5EB');
    this.drawRail(ctx, WORLD_W, FUNNEL_TOP_Y, this.holeX + gap, FUNNEL_BOT_Y, '#E2F5EB');

    // 9. Pegs
    for (const p of this.pegs) {
      const flash = p.flash || 0;
      if (flash > 0.05) {
        ctx.fillStyle = `rgba(245, 196, 56, ${flash * 0.45})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r + 5 * flash, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(0,0,0,0.38)';
      ctx.beginPath();
      ctx.arc(p.x + 1.5, p.y + 2.5, p.r, 0, Math.PI * 2);
      ctx.fill();

      const pg = ctx.createRadialGradient(p.x - 2, p.y - 2, 1, p.x, p.y, p.r);
      pg.addColorStop(0, flash > 0.2 ? '#FFF3B0' : '#FFFFFF');
      pg.addColorStop(1, flash > 0.2 ? '#F5C438' : '#8AA398');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 10. Bumpers
    for (const bm of this.bumpers) {
      const flash = bm.flash || 0;
      const rr = bm.r + flash * 3.5;
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.arc(bm.x, bm.y + 3, rr, 0, Math.PI * 2);
      ctx.fill();

      const bg = ctx.createRadialGradient(bm.x - 4, bm.y - 4, 2, bm.x, bm.y, rr);
      bg.addColorStop(0, flash > 0.2 ? '#FFFFFF' : '#FF9EC2');
      bg.addColorStop(0.55, '#EC4899');
      bg.addColorStop(1, '#831843');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(bm.x, bm.y, rr, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = flash > 0.2 ? '#FFF3B0' : 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(bm.x, bm.y, rr - 4, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 11. Spinners & Pendulum
    for (const sp of this.layout.spinners) {
      const isCenter = Math.abs(sp.cx - WORLD_CX) < 2;
      const dir = isCenter ? this.centerSpinSign : sp.dir;
      const ang = this.spinAngle * dir * (sp.speed / 2.4);
      const c = Math.cos(ang) * sp.halfLen;
      const s = Math.sin(ang) * sp.halfLen;
      this.drawSpinnerBar(ctx, sp.cx - c, sp.cy - s, sp.cx + c, sp.cy + s, sp.color);
      if (sp.cross) {
        const c2 = Math.cos(ang + Math.PI / 2) * sp.halfLen;
        const s2 = Math.sin(ang + Math.PI / 2) * sp.halfLen;
        this.drawSpinnerBar(ctx, sp.cx - c2, sp.cy - s2, sp.cx + c2, sp.cy + s2, sp.color);
      }
      // Pivot bolt
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(sp.cx, sp.cy, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.arc(sp.cx, sp.cy, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    if (this.layout.hasPendulum && this.layout.pendulumY) {
      const px = WORLD_CX + Math.sin(this.clock * 2.1) * 86;
      const py = this.layout.pendulumY;
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(WORLD_CX, py - 48);
      ctx.lineTo(px, py);
      ctx.stroke();
      this.drawSpinnerBar(ctx, px - 26, py, px + 26, py, '#38BDF8');
    }

    // 12. Moving shutter barrier
    if (this.phase !== 'title' && this.isShutterClosed()) {
      const y = FUNNEL_BOT_Y - 12;
      const x1 = this.holeX - gap - 8;
      const x2 = this.holeX + gap + 8;
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.32)';
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x1, y);
      ctx.lineTo(x2, y);
      ctx.stroke();
      this.drawRail(ctx, x1, y, x2, y, '#FF453A');
    }

    // 13. Balls & motion trails
    for (const b of this.balls) {
      this.drawBallTrail(ctx, b);
      this.drawBall(ctx, b);
    }

    // 14. Pooled particles & confetti
    for (const p of this.particles) {
      if (!p.active) continue;
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      if (p.shape === 'ring') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3 * alpha;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.shape === 'spark') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size * 0.32, p.size, p.size * 0.64);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;

    // 15. Subtle arena name kicker in bottom corner (quiet, low occlusion)
    if (this.phase === 'playing') {
      ctx.font = '700 10px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(241, 245, 249, 0.38)';
      ctx.fillText(this.layout.name.toUpperCase(), WORLD_CX, WORLD_H - 12);
    }

    // 16. Slow-motion subtle tag
    if (this.isSlowMo && this.phase === 'playing') {
      ctx.font = '800 13px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#F5C438';
      ctx.fillText('SLOW MOTION', WORLD_CX, 466);
    }

    // 17. Floating goal & bonus callouts
    for (const f of this.floaters) {
      const alpha = Math.min(1, (f.life / f.maxLife) * 1.6);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.textAlign = 'center';
      ctx.font = `800 ${f.size}px "Barlow Condensed", system-ui, sans-serif`;
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(4, 15, 10, 0.85)';
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      if (f.subtext) {
        ctx.font = '700 12px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.strokeText(f.subtext, f.x, f.y + 18);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(f.subtext, f.x, f.y + 18);
      }
      ctx.restore();
    }

    // Subtle crisp frame hairline on desktop
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, WORLD_W - 2, WORLD_H - 2);

    ctx.restore();
  }

  private drawCrowd(ctx: CanvasRenderingContext2D): void {
    const bounce = this.phase === 'winner' ? 5.5 : 1.5 + (this.isSlowMo ? 2.5 : 0);
    const speed = this.phase === 'winner' ? 9 : 3.2;
    for (let i = 0; i < this.crowdOffsets.length; i++) {
      const cx = (i / this.crowdOffsets.length) * WORLD_W + 4;
      const row = i % 2;
      const phase = this.crowdOffsets[i];
      const by = 22 + row * 12 + Math.sin(this.clock * speed + phase) * bounce;
      const isBlueSide = i < this.crowdOffsets.length / 2;
      ctx.fillStyle =
        i % 5 === 0
          ? isBlueSide
            ? 'rgba(41, 168, 242, 0.45)'
            : 'rgba(239, 62, 58, 0.45)'
          : 'rgba(220, 238, 228, 0.16)';
      ctx.beginPath();
      ctx.arc(cx, by, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(cx - 4.2, by + 3, 8.4, 10);
    }
  }

  private drawGoalHole(ctx: CanvasRenderingContext2D): void {
    const gap = this.holeHalfGap();
    const r = gap + 4;
    const rippleOffset = Math.sin(this.netRipple * Math.PI * 5) * this.netRipple * 5;

    // Outer metallic rim glow
    ctx.strokeStyle = this.goalFlashTimer > 0 ? TEAM_COLORS[this.goalFlashTeam] : 'rgba(245, 196, 56, 0.55)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(this.holeX, HOLE_Y, r + 3, 0, Math.PI * 2);
    ctx.stroke();

    // Dark goal pit
    const pitGrad = ctx.createRadialGradient(this.holeX, HOLE_Y - 4, 2, this.holeX, HOLE_Y, r);
    pitGrad.addColorStop(0, '#010604');
    pitGrad.addColorStop(1, '#061B11');
    ctx.fillStyle = pitGrad;
    ctx.beginPath();
    ctx.arc(this.holeX, HOLE_Y, r, 0, Math.PI * 2);
    ctx.fill();

    // Crisp goal net diamond mesh inside pit
    ctx.save();
    ctx.beginPath();
    ctx.arc(this.holeX, HOLE_Y, r - 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = 'rgba(241, 245, 249, 0.22)';
    ctx.lineWidth = 1;
    for (let i = -r; i <= r; i += 7) {
      ctx.beginPath();
      ctx.moveTo(this.holeX + i + rippleOffset, HOLE_Y - r);
      ctx.lineTo(this.holeX + i - rippleOffset, HOLE_Y + r);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(this.holeX - r, HOLE_Y + i + rippleOffset * 0.5);
      ctx.lineTo(this.holeX + r, HOLE_Y + i - rippleOffset * 0.5);
      ctx.stroke();
    }
    ctx.restore();

    // Tiny GOAL indicator below pit
    ctx.font = '800 10px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(245, 196, 56, 0.78)';
    ctx.fillText('GOAL', this.holeX, HOLE_Y + r + 14);
  }

  private drawPortal(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    const pulse = 1 + Math.sin(this.clock * 7) * 0.1;
    const outer = 15 * pulse;
    const grad = ctx.createRadialGradient(x, y, 2, x, y, outer);
    grad.addColorStop(0, '#1E1B4B');
    grad.addColorStop(0.55, '#7E22CE');
    grad.addColorStop(0.85, '#C084FC');
    grad.addColorStop(1, 'rgba(168, 85, 247, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, outer + 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#E9D5FF';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 9.5, this.clock * 4, this.clock * 4 + Math.PI * 1.35);
    ctx.stroke();
  }

  private drawGoldOrb(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
    const pulse = 1 + Math.sin(this.clock * 8) * 0.12;
    const halo = ctx.createRadialGradient(x, y, 2, x, y, r * 2.2 * pulse);
    halo.addColorStop(0, 'rgba(245, 196, 56, 0.65)');
    halo.addColorStop(1, 'rgba(245, 196, 56, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y, r * 2.2 * pulse, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#F5C438';
    ctx.beginPath();
    ctx.arc(x, y, r * pulse, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#FFF9DB';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, r * 0.72 * pulse, 0, Math.PI * 2);
    ctx.stroke();

    ctx.font = '800 9px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#422006';
    ctx.fillText('×5', x, y + 0.5);
    ctx.textBaseline = 'alphabetic';
  }

  private drawRail(
    ctx: CanvasRenderingContext2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: string
  ): void {
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(x1, y1 + 2.5);
    ctx.lineTo(x2, y2 + 2.5);
    ctx.stroke();

    ctx.strokeStyle = color;
    ctx.lineWidth = 8.5;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.42)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x1, y1 - 1.2);
    ctx.lineTo(x2, y2 - 1.2);
    ctx.stroke();
  }

  private drawSpinnerBar(
    ctx: CanvasRenderingContext2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: string
  ): void {
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,0.42)';
    ctx.lineWidth = 9.5;
    ctx.beginPath();
    ctx.moveTo(x1, y1 + 3);
    ctx.lineTo(x2, y2 + 3);
    ctx.stroke();

    ctx.strokeStyle = color;
    ctx.lineWidth = 8.5;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x1, y1 - 1);
    ctx.lineTo(x2, y2 - 1);
    ctx.stroke();
  }

  private drawBallTrail(ctx: CanvasRenderingContext2D, b: Ball): void {
    const n = b.trail.length;
    if (n < 2) return;
    const baseColor = b.isGolden ? '#F5C438' : TEAM_COLORS[b.team];
    for (let i = 0; i < n; i++) {
      const p = b.trail[i];
      const frac = (i + 1) / n;
      ctx.globalAlpha = frac * (b.isGolden ? 0.42 : 0.25);
      ctx.fillStyle = baseColor;
      ctx.beginPath();
      ctx.arc(p.x, p.y, BALL_RADIUS * frac * 0.78, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawBall(ctx: CanvasRenderingContext2D, b: Ball): void {
    const r = BALL_RADIUS;

    // Grounded drop shadow
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath();
    ctx.arc(b.x + 1.5, b.y + 3.5, r, 0, Math.PI * 2);
    ctx.fill();

    // Golden bonus aura
    if (b.isGolden) {
      const aura = ctx.createRadialGradient(b.x, b.y, r * 0.6, b.x, b.y, r * 1.7);
      aura.addColorStop(0, 'rgba(245, 196, 56, 0.72)');
      aura.addColorStop(1, 'rgba(245, 196, 56, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(b.x, b.y, r * 1.7, 0, Math.PI * 2);
      ctx.fill();
    }

    const customImg = this.playerImages[b.team];

    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.angle);

    // Clip to sphere
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.clip();

    if (customImg) {
      ctx.drawImage(customImg, -r, -r, r * 2, r * 2);
    } else {
      // Crisp metallic team ball with jersey number crest (#10 vs #7)
      const bg = ctx.createRadialGradient(-3.5, -4, 1.5, 0, 0, r);
      if (b.isGolden) {
        bg.addColorStop(0, '#FFF5B8');
        bg.addColorStop(0.6, '#F5C438');
        bg.addColorStop(1, '#92400E');
      } else {
        bg.addColorStop(0, TEAM_LIGHT[b.team]);
        bg.addColorStop(0.45, TEAM_COLORS[b.team]);
        bg.addColorStop(1, TEAM_DARK[b.team]);
      }
      ctx.fillStyle = bg;
      ctx.fillRect(-r, -r, r * 2, r * 2);

      // Center jersey stripe + number
      ctx.fillStyle = b.team === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.16)';
      ctx.fillRect(-4.5, -r, 9, r * 2);
      ctx.fillStyle = b.isGolden ? '#422006' : '#FFFFFF';
      ctx.font = '800 11px "Barlow Condensed", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.team === 0 ? '10' : '7', 0, 0.8);
    }
    ctx.restore();

    // Glossy specular glass rim & team ring
    ctx.strokeStyle = b.isGolden ? '#F5C438' : TEAM_COLORS[b.team];
    ctx.lineWidth = customImg ? 2.4 : 1.4;
    ctx.beginPath();
    ctx.arc(b.x, b.y, r - 0.5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath();
    ctx.ellipse(b.x - 3.6, b.y - 4.2, 3.6, 2.1, -0.55, 0, Math.PI * 2);
    ctx.fill();
  }

  private pushSnapshot(force: boolean): void {
    const now = performance.now();
    if (!force && now - this.lastSnapPush < 120) return;
    this.lastSnapPush = now;
    this.onSnapshot({
      phase: this.phase,
      score: [...this.score] as [number, number],
      matches: [...this.matches] as [number, number],
      target: this.target,
      speed: this.speed,
      layoutMode: this.layoutMode,
      activeLayout: this.activeLayoutId,
      activeLayoutLabel: this.layout.name,
      recentDrops: [...this.recentDrops],
      streakTeam: this.streakTeam,
      streakCount: this.streakCount,
      bestStreak: [...this.bestStreak] as [number, number],
      winner: this.winner,
      autoRestartRemaining: Math.ceil(this.autoRestartTimer),
      isGoldenDrop: this.isGoldenDrop,
      isSlowMo: this.isSlowMo,
      caption: this.caption,
      lastScorer: this.lastScorer,
      lastPoints: this.lastPoints,
      lastGoalId: this.lastGoalId,
      dropCount: this.dropCount,
      fairnessCounts: [...this.fairnessCounts] as [number, number],
      names: [...this.names] as [string, string],
      history: [...this.history],
      matchElapsedSec: this.matchElapsedSec,
    });
  }
}
