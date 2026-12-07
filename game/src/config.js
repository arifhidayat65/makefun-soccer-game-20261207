// Floodlight Derby — shared constants: the pitch, the two invented clubs, the formation,
// and the layout of the clickable title / full-time buttons (render draws them, main hit-tests).

export const VIEW = { width: 1280, height: 720 };

// The pitch in canvas coordinates. Goals sit on the left and right lines; the stands
// fill the bands above and below, so the whole ground is visible at once.
export const PITCH = {
  left: 96,
  right: 1184,
  top: 118,
  bottom: 632,
  get width() { return this.right - this.left; },
  get height() { return this.bottom - this.top; },
  get cx() { return (this.left + this.right) / 2; },
  get cy() { return (this.top + this.bottom) / 2; },
  goalHalf: 58, // half the goal mouth, in pixels
  goalDepth: 34,
  boxDepth: 150,
  boxHalf: 150,
  sixDepth: 56,
  sixHalf: 82,
  spotDist: 104,
  circleR: 84,
};

// Two original clubs. `dir` is the way a team attacks in the first half; the sides
// swap at half-time. Kit colours are chosen to read instantly at a glance.
export const TEAMS = [
  {
    id: 0,
    name: 'Crimson Comets',
    short: 'COM',
    dir: 1,
    kit: '#d7263d',
    kitDark: '#8f1428',
    stripe: '#ffd166',
    shorts: '#ffffff',
    socks: '#d7263d',
    gkKit: '#f4c542',
    crowd: ['#e4572e', '#d7263d', '#ffd166', '#f2f2f2', '#9b2226'],
  },
  {
    id: 1,
    name: 'Azure Waves',
    short: 'WAV',
    dir: -1,
    kit: '#1d6fd1',
    kitDark: '#0f3f7d',
    stripe: '#bde0fe',
    shorts: '#10243e',
    socks: '#1d6fd1',
    gkKit: '#2ec4b6',
    crowd: ['#1d6fd1', '#48cae4', '#bde0fe', '#f2f2f2', '#0f3f7d'],
  },
];

// 7-a-side: keeper, two defenders, two midfielders, two forwards.
// u runs from a team's own goal (0) to the goal it attacks (1); v runs across the pitch.
export const FORMATION = [
  { role: 'GK', num: 1, u: 0.035, v: 0.50, pace: 0.92 },
  { role: 'DF', num: 4, u: 0.21, v: 0.30, pace: 0.97 },
  { role: 'DF', num: 5, u: 0.21, v: 0.70, pace: 0.97 },
  { role: 'MF', num: 8, u: 0.38, v: 0.34, pace: 1.00 },
  { role: 'MF', num: 10, u: 0.41, v: 0.63, pace: 1.02 },
  { role: 'FW', num: 9, u: 0.55, v: 0.40, pace: 1.05 },
  { role: 'FW', num: 11, u: 0.55, v: 0.60, pace: 1.04 },
];

export const PLAYER_R = 13;
export const BALL_R = 7;

// Difficulty scales the Azure Waves: reaction, top speed and how eagerly they shoot.
export const DIFFICULTIES = [
  { id: 'amateur', label: 'Amateur', speed: 0.90, press: 0.75, shootRange: 250, error: 0.16 },
  { id: 'pro', label: 'Pro', speed: 1.03, press: 1.1, shootRange: 335, error: 0.08 },
  { id: 'legend', label: 'Legend', speed: 1.06, press: 1.25, shootRange: 360, error: 0.045 },
];

// Real seconds for the whole match; the on-screen clock always runs 0–90 minutes.
export const MATCH_LENGTHS = [60, 120, 180];

// Clickable buttons, in canvas coordinates. Render and hit-testing share these rects.
export const BUTTONS = {
  difficulty: [0, 1, 2].map((i) => ({ x: 430 + i * 150, y: 452, w: 132, h: 40 })),
  length: [0, 1, 2].map((i) => ({ x: 430 + i * 150, y: 512, w: 132, h: 40 })),
  kickOff: { x: 520, y: 578, w: 240, h: 52 },
  rematch: { x: 520, y: 548, w: 240, h: 52 },
};

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function dist(ax, ay, bx, by) { return Math.hypot(bx - ax, by - ay); }
export function angleTo(ax, ay, bx, by) { return Math.atan2(by - ay, bx - ax); }
// Smallest signed turn from angle a to angle b, in (-PI, PI].
export function angleDiff(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
