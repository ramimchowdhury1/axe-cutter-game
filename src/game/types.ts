export type Team = 0 | 1; // 0 = Messi (Blue), 1 = Ronaldo (Red)

export type GamePhase = 'title' | 'playing' | 'paused' | 'winner';

export type LayoutId = 'classic' | 'pinball' | 'vortex' | 'whistle';

export type LayoutMode = 'auto' | LayoutId;

export type SpeedMultiplier = 1 | 2 | 5 | 10;

export type CustomClipSlot =
  | 'messiGoal'
  | 'ronaldoGoal'
  | 'win'
  | 'goalHorn'
  | 'music';

export interface AudioSettings {
  muted: boolean;
  commentatorVol: number; // 0..1
  crowdVol: number; // 0..1
  sfxVol: number; // 0..1
  musicVol: number; // 0..1
  voiceURI: string; // '' = auto-pick male English voice
}

export interface MatchRecord {
  id: string;
  winner: Team;
  score: [number, number];
  target: number;
  bestStreak: [number, number];
  durationSec: number;
  completedAt: number;
}

export interface PersistedState {
  score: [number, number];
  matches: [number, number];
  target: number;
  speed: SpeedMultiplier;
  layoutMode: LayoutMode;
  recentDrops: Team[];
  streakTeam: Team | null;
  streakCount: number;
  bestStreak: [number, number];
  matchElapsedSec: number;
  history: MatchRecord[];
  audio: AudioSettings;
  names: [string, string];
  fairnessCounts: [number, number]; // total drops started left/right for transparency
}

export interface GameSnapshot {
  phase: GamePhase;
  score: [number, number];
  matches: [number, number];
  target: number;
  speed: SpeedMultiplier;
  layoutMode: LayoutMode;
  activeLayout: LayoutId;
  activeLayoutLabel: string;
  recentDrops: Team[];
  streakTeam: Team | null;
  streakCount: number;
  bestStreak: [number, number];
  winner: Team | null;
  autoRestartRemaining: number; // seconds
  isGoldenDrop: boolean;
  isSlowMo: boolean;
  caption: string;
  lastScorer: Team | null;
  lastPoints: number;
  lastGoalId: number;
  dropCount: number;
  fairnessCounts: [number, number];
  names: [string, string];
  history: MatchRecord[];
  matchElapsedSec: number;
}

export interface Peg {
  x: number;
  y: number;
  r: number;
  flash?: number;
}

export interface Bumper {
  x: number;
  y: number;
  r: number;
  power: number;
  flash?: number;
}

export interface SpinnerDef {
  cx: number;
  cy: number;
  halfLen: number;
  dir: 1 | -1;
  speed: number;
  cross?: boolean;
  color: string;
}

export interface StaticWall {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color?: string;
}

export interface LayoutDefinition {
  id: LayoutId;
  name: string;
  subtitle: string;
  pegs: Peg[];
  bumpers: Bumper[];
  spinners: SpinnerDef[];
  extraWalls: StaticWall[];
  portalY1: number;
  portalY2: number;
  hasPendulum?: boolean;
  pendulumY?: number;
}

export const TEAM_COLORS: readonly [string, string] = ['#29A8F2', '#EF3E3A'];
export const TEAM_DARK: readonly [string, string] = ['#0D4E78', '#7A1614'];
export const TEAM_LIGHT: readonly [string, string] = ['#8FD9FF', '#FF9C99'];
export const TEAM_DEFAULT_NAMES: readonly [string, string] = ['Messi', 'Ronaldo'];
export const WORLD_W = 400;
export const WORLD_H = 620;
export const WORLD_CX = WORLD_W / 2;
export const BALL_RADIUS = 12;
