// TRENCHLIGHT — every tuning number and colour in one place. The world is a
// 1600x900 trench; the renderer shows a 1280x720 window of it through a camera
// that lerps after the submersible, so no rule below depends on the screen size.

export const VIEW = { width: 1280, height: 720 };
export const WORLD = { width: 1600, height: 900 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const PLAYER = {
  radius: 16,
  accel: 1500,
  drag: 2.6,
  maxSpeed: 380,
  turnRate: 14,
  fireInterval: 0.13,
  overdriveInterval: 0.07,
  bulletSpeed: 760,
  bulletLife: 0.9,
  dashSpeed: 920,
  dashTime: 0.22,
  dashCooldown: 1.6,
  invulnerableAfterHit: 2.2,
  magnetRadius: 160,
  collectRadius: 30,
};

export const LIVES = 3;
export const COMBO_WINDOW = 3.0;
export const MAX_COMBO_MULT = 5;

/** Shard sizes: 3 large, 2 medium, 1 small. A shattered shard splits in two. */
export const SHARD = {
  radius: { 3: 46, 2: 30, 1: 17 },
  score: { 3: 40, 2: 25, 1: 15 },
  speed: { 3: 55, 2: 85, 1: 125 },
  hp: { 3: 3, 2: 2, 1: 1 },
};

/** Hunter eels: they chase the submersible and die in two harpoons. */
export const EEL = {
  radius: 17,
  hp: 2,
  score: 80,
  accel: 300,
  maxSpeed: 165,
};

/** Torpedo rays: they telegraph a dashed line, then streak across it. */
export const RAY = {
  radius: 20,
  hp: 2,
  score: 120,
  speed: 720,
  warnTime: 0.9,
};

/** Drift jellies: slow bells that split into two small ones when shattered. */
export const JELLY = {
  radius: { big: 26, small: 14 },
  hp: { big: 2, small: 1 },
  score: { big: 60, small: 30 },
  speed: { big: 42, small: 95 },
};

/** The Angler King: the boss that guards every 5th wave. Big, slow to turn,
 * telegraphs a charge, spawns eels while it lives, worth 2,000 on the kill. */
export const BOSS = {
  radius: 64,
  hp: 30,
  score: 2000,
  pearls: 10,
  chaseSpeed: 95,
  chargeSpeed: 540,
  chargeTime: 0.7,
  telegraphTime: 0.8,
  recoverTime: 1.2,
  chargeEvery: 7,
  eelEvery: 6,
  maxEels: 2,
};

/** Power-up orbs: eels sometimes drop one, the glimmerfish always does. */
export const POWERUP = {
  radius: 13,
  life: 14,
  tripleDuration: 8,
  eelDropChance: 0.25,
};

/** Pearls: the glowing salvage shards drop when they shatter. */
export const PEARL = { radius: 9, value: 10, life: 12 };

/** Glimmerfish: one rare golden fish per wave from wave 2 — fast, worth 500, drops 3 pearls. */
export const GLIMMER = { radius: 14, score: 500, speed: 520, pearls: 3 };

/** Graze: a shard, eel or ray that passes close without touching pays for the nerve. */
export const GRAZE = { radius: 34, score: 25, reset: 260 };

/** Overdrive: chaining 20 pearls without a break fires the harpoon gun twice as fast for 4 s. */
export const OVERDRIVE = { comboNeeded: 20, duration: 4 };

/** Wave N fields this many shards, plus eels from phase 2, rays from phase 3,
 * jellies from wave 2, and the Angler King on every 5th wave. */
export const WAVE = {
  shards: (wave) => 12 + wave * 5,
  eels: (wave) => (wave >= 3 ? wave - 2 : 0),
  rays: (wave) => (wave >= 5 ? Math.min(wave - 4, 4) : 0),
  jellies: (wave) => (wave >= 2 ? Math.min(1 + Math.floor(wave / 3), 3) : 0),
  bossWave: (wave) => wave % 5 === 0,
  glimmers: (wave) => (wave >= 2 ? 1 : 0),
  spawnInterval: (wave) => Math.max(0.15, 0.45 - wave * 0.04),
  clearBonus: (wave) => 200 + wave * 100,
  breather: 2.6,
};

/** How many particles and floating texts can exist at once; the pools are capped, never grown. */
export const POOL = { particles: 420, floaters: 16, bullets: 96 };

export const PALETTE = {
  waterTop: '#0a4a6b',
  waterBottom: '#042a44',
  rayA: 'rgba(80, 190, 220, 0.28)',
  rayB: 'rgba(80, 220, 190, 0.20)',
  snow: '#cfe8ff',
  kelp: '#0d4a40',
  kelpEdge: '#1e8a76',
  coral: '#ff7a9e',
  coralEdge: '#d14a72',
  coralB: '#ff9f43',
  grid: 'rgba(120, 200, 255, 0.05)',
  player: '#ffd166',
  playerDark: '#a86f1b',
  playerDome: '#eafcff',
  lightCone: 'rgba(190, 240, 255, 0.13)',
  bullet: '#ffe066',
  shard: '#8b7bff',
  shardDark: '#4a3a8c',
  shardEdge: '#d3c8ff',
  shardCore: '#b7a6ff',
  eel: '#ff5d7a',
  eelEye: '#ffd166',
  ray: '#ff9f43',
  pearl: '#b8fff0',
  pearlGlow: '#2affc9',
  glimmer: '#ffd94d',
  shield: '#7ab8ff',
  jelly: '#ff8fd0',
  jellyDark: '#c94f9e',
  boss: '#3a2a5e',
  bossBelly: '#6b4fa8',
  bossLure: '#ffe066',
  text: '#eef3ff',
  muted: '#9aa7c7',
  danger: '#ff5d5d',
  gold: '#ffd166',
  panel: 'rgba(4, 18, 32, 0.72)',
  panelEdge: 'rgba(140, 200, 255, 0.35)',
};

export const FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';
export const FONT_DISPLAY = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'trenchlight.best';
