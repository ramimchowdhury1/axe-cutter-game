import type { LayoutDefinition, LayoutId, Peg } from './types';
import { WORLD_CX, WORLD_W } from './types';

// Helper to generate strictly symmetric peg rows centered on WORLD_CX (200)
function symRow(y: number, count: number, spacing: number, r = 6): Peg[] {
  const pegs: Peg[] = [];
  const halfSpan = ((count - 1) * spacing) / 2;
  for (let i = 0; i < count; i++) {
    pegs.push({
      x: WORLD_CX - halfSpan + i * spacing,
      y,
      r,
    });
  }
  return pegs;
}

function mirrorWall(x1: number, y1: number, x2: number, y2: number, color = '#D1E7DC') {
  return [
    { x1, y1, x2, y2, color },
    { x1: WORLD_W - x1, y1, x2: WORLD_W - x2, y2, color },
  ];
}

export const LAYOUT_ORDER: LayoutId[] = ['classic', 'pinball', 'vortex', 'whistle'];

export const LAYOUTS: Record<LayoutId, LayoutDefinition> = {
  classic: {
    id: 'classic',
    name: 'Classic Arena',
    subtitle: 'Twin spinners · 3 bumpers · portals',
    pegs: [
      ...symRow(124, 7, 54, 6),
      ...symRow(184, 6, 56, 6),
      ...symRow(310, 7, 54, 6),
      ...symRow(372, 6, 56, 6),
      ...symRow(432, 5, 62, 6),
    ],
    bumpers: [
      { x: WORLD_CX, y: 154, r: 15, power: 270 },
      { x: 96, y: 404, r: 14, power: 265 },
      { x: WORLD_W - 96, y: 404, r: 14, power: 265 },
    ],
    spinners: [
      { cx: 108, cy: 248, halfLen: 34, dir: 1, speed: 2.4, color: '#F59E0B' },
      { cx: WORLD_W - 108, cy: 248, halfLen: 34, dir: -1, speed: 2.4, color: '#F59E0B' },
      { cx: WORLD_CX, cy: 486, halfLen: 32, dir: 1, speed: 2.6, color: '#F5C438' },
    ],
    extraWalls: [],
    portalY1: 342,
    portalY2: 280,
  },

  pinball: {
    id: 'pinball',
    name: 'Pinball Gauntlet',
    subtitle: 'Diamond bumpers · chevron rails',
    pegs: [
      ...symRow(118, 7, 54, 6),
      ...symRow(176, 4, 92, 6),
      ...symRow(330, 5, 72, 6),
      ...symRow(400, 6, 56, 6),
    ],
    bumpers: [
      { x: WORLD_CX, y: 164, r: 15, power: 295 },
      { x: 132, y: 236, r: 15, power: 290 },
      { x: WORLD_W - 132, y: 236, r: 15, power: 290 },
      { x: WORLD_CX, y: 294, r: 16, power: 300 },
      { x: 86, y: 438, r: 13, power: 260 },
      { x: WORLD_W - 86, y: 438, r: 13, power: 260 },
    ],
    spinners: [
      { cx: 118, cy: 366, halfLen: 30, dir: 1, speed: 2.8, color: '#F59E0B' },
      { cx: WORLD_W - 118, cy: 366, halfLen: 30, dir: -1, speed: 2.8, color: '#F59E0B' },
      { cx: WORLD_CX, cy: 486, halfLen: 30, dir: 1, speed: 2.5, color: '#F5C438' },
    ],
    extraWalls: [
      ...mirrorWall(18, 250, 74, 294, '#9AE6B4'),
    ],
    portalY1: 312,
    portalY2: 204,
  },

  vortex: {
    id: 'vortex',
    name: 'Twin Vortex',
    subtitle: 'Pendulum gate · rapid portals',
    pegs: [
      ...symRow(116, 6, 58, 6),
      ...symRow(176, 7, 54, 6),
      ...symRow(296, 6, 58, 6),
      ...symRow(362, 7, 54, 6),
      ...symRow(426, 4, 86, 6),
    ],
    bumpers: [
      { x: 76, y: 236, r: 14, power: 280 },
      { x: WORLD_W - 76, y: 236, r: 14, power: 280 },
      { x: WORLD_CX, y: 396, r: 15, power: 275 },
    ],
    spinners: [
      { cx: WORLD_CX, cy: 144, halfLen: 32, dir: 1, speed: 2.9, color: '#F5C438' },
      { cx: 122, cy: 448, halfLen: 26, dir: -1, speed: 2.6, color: '#F59E0B' },
      { cx: WORLD_W - 122, cy: 448, halfLen: 26, dir: 1, speed: 2.6, color: '#F59E0B' },
    ],
    extraWalls: [
      ...mirrorWall(26, 332, 82, 356, '#93C5FD'),
    ],
    portalY1: 236,
    portalY2: 332,
    hasPendulum: true,
    pendulumY: 256,
  },

  whistle: {
    id: 'whistle',
    name: 'Final Whistle',
    subtitle: 'Cross-spinner · tight zig-zag',
    pegs: [
      ...symRow(114, 7, 52, 6),
      ...symRow(166, 6, 54, 6),
      ...symRow(218, 7, 52, 6),
      ...symRow(338, 6, 54, 6),
      ...symRow(392, 7, 52, 6),
      ...symRow(442, 4, 78, 6),
    ],
    bumpers: [
      { x: 100, y: 142, r: 13, power: 260 },
      { x: WORLD_W - 100, y: 142, r: 13, power: 260 },
      { x: 96, y: 364, r: 14, power: 270 },
      { x: WORLD_W - 96, y: 364, r: 14, power: 270 },
    ],
    spinners: [
      { cx: WORLD_CX, cy: 278, halfLen: 36, dir: 1, speed: 2.35, cross: true, color: '#F5C438' },
      { cx: 88, cy: 278, halfLen: 24, dir: -1, speed: 3.1, color: '#F59E0B' },
      { cx: WORLD_W - 88, cy: 278, halfLen: 24, dir: 1, speed: 3.1, color: '#F59E0B' },
      { cx: WORLD_CX, cy: 486, halfLen: 28, dir: -1, speed: 2.8, color: '#F5C438' },
    ],
    extraWalls: [],
    portalY1: 318,
    portalY2: 196,
  },
};

export function getLayoutById(id: LayoutId): LayoutDefinition {
  return LAYOUTS[id];
}
