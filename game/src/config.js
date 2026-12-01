// NOVA DRIFT — every tuning number and colour in one place. The world is a
// 1600x900 arena; the renderer shows a 1280x720 window of it through a camera
// that lerps after the ship, so no rule below depends on the screen size.

export const VIEW = { width: 1280, height: 720 };
export const WORLD = { width: 1600, height: 900 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const PLAYER = {
  radius: 16,
  accel: 1500,
  drag: 2.6,
  maxSpeed: 360,
  turnRate: 14,
  fireInterval: 0.13,
  overdriveInterval: 0.07,
  bulletSpeed: 760,
  bulletLife: 0.9,
  dashSpeed: 920,
  dashTime: 0.22,
  dashCooldown: 1.6,
  invulnerableAfterHit: 2.2,
  magnetRadius: 150,
  collectRadius: 30,
};

export const LIVES = 3;
export const COMBO_WINDOW = 3.0;
export const MAX_COMBO_MULT = 5;

/** Rock sizes: 3 large, 2 medium, 1 small. */
export const ROCK = {
  radius: { 3: 46, 2: 30, 1: 17 },
  score: { 3: 40, 2: 25, 1: 15 },
  speed: { 3: 55, 2: 85, 1: 125 },
  hp: { 3: 3, 2: 2, 1: 1 },
};

export const SEEKER = {
  radius: 17,
  hp: 2,
  score: 80,
  accel: 300,
  maxSpeed: 165,
};

export const COMET = {
  radius: 20,
  hp: 2,
  score: 120,
  speed: 720,
  warnTime: 0.9,
};

export const CORE = { radius: 9, value: 10, life: 9 };

/** Wave N fields this many rocks, plus seekers from wave 2 and comets from wave 3. */
export const WAVE = {
  rocks: (wave) => 7 + wave * 4,
  seekers: (wave) => (wave >= 2 ? wave - 1 : 0),
  comets: (wave) => (wave >= 3 ? Math.min(wave - 2, 4) : 0),
  spawnInterval: (wave) => Math.max(0.2, 0.62 - wave * 0.05),
  clearBonus: (wave) => 200 + wave * 100,
  breather: 2.6,
};

/** How many particles and floating texts can exist at once; the pools are capped, never grown. */
export const POOL = { particles: 420, floaters: 24, bullets: 96 };

export const PALETTE = {
  spaceTop: '#070b1d',
  spaceBottom: '#120a2e',
  nebulaA: '#2a1b5e',
  nebulaB: '#0e3a5c',
  nebulaC: '#5c1b3a',
  star: '#dfe8ff',
  grid: 'rgba(120, 160, 255, 0.05)',
  player: '#5df2ff',
  playerDark: '#1b7fa8',
  bullet: '#ffe066',
  rock: '#b08968',
  rockDark: '#6b4a35',
  rockEdge: '#e8c9a0',
  seeker: '#ff5d7a',
  seekerEye: '#ffd166',
  comet: '#ff9f43',
  core: '#7dff9e',
  coreGlow: '#2aff7a',
  shield: '#7ab8ff',
  text: '#eef3ff',
  muted: '#9aa7c7',
  danger: '#ff5d5d',
  gold: '#ffd166',
  panel: 'rgba(10, 16, 36, 0.72)',
  panelEdge: 'rgba(140, 180, 255, 0.35)',
};

export const FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';
export const FONT_DISPLAY = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'nova-drift.best';
