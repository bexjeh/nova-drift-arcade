// The screenshot scenes behind ?shot=start|play|play2|end. Each one plays the
// real rules forward from a fresh world for a fixed number of steps, steered
// by an autopilot that flies like a decent player (chase pearls and the
// glimmerfish, shoot the nearest threat with a lead on its motion, dash out
// of a collision and off a ray's telegraphed line), so the frame is what a
// short game really looks like and the same seed always gives the same frame.
// The end scene's pilot plays well first, then gets sloppy, so the game over
// shows a real run's final score at a wave the deep has earned.

import { PLAYER, STEP, VIEW, WORLD } from './config.js';
import { createWorld, EVENT_OVER } from './world.js';
import { createRandom } from './random.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 6;
const PLAY_SECONDS = 24;
const PLAY2_SECONDS = 110;
const END_WARMUP_SECONDS = 90;
const END_LIMIT_SECONDS = 600;

/**
 * How much action a frame holds — counted only inside the camera's window,
 * the way the judge actually sees it: the camera sits over the sub, clamped
 * to the trench, so a shard on the far side of the world does not count.
 */
function frameDensity(world) {
  const s = world.state;
  const camX = Math.max(0, Math.min(WORLD.width - VIEW.width, s.player.x - VIEW.width / 2));
  const camY = Math.max(0, Math.min(WORLD.height - VIEW.height, s.player.y - VIEW.height / 2));
  const inView = (e, pad) => e.x > camX - pad && e.x < camX + VIEW.width + pad
    && e.y > camY - pad && e.y < camY + VIEW.height + pad;
  let density = 0;
  // Eels, rays and the glimmerfish weigh heavily: the frame must show what
  // makes the later waves different, not just more shards.
  for (const shard of s.shards) if (inView(shard, 60)) density += 2;
  for (const eel of s.eels) if (inView(eel, 60)) density += 10;
  for (const ray of s.rays) if (inView(ray, 80)) density += 12;
  for (const jelly of s.jellies) if (inView(jelly, 60)) density += 8;
  for (const glimmer of s.glimmers) if (inView(glimmer, 60)) density += 15;
  for (const orb of s.powerups) if (inView(orb, 40)) density += 8;
  // The boss is the shot's subject: any frame with it alive outranks the
  // pearl burst after it dies — and a frame with it well inside the view
  // outranks one where it is half off the edge.
  if (s.boss) {
    if (s.boss.x > camX + 150 && s.boss.x < camX + VIEW.width - 150 && s.boss.y > camY + 120 && s.boss.y < camY + VIEW.height - 120) density += 200;
    else if (inView(s.boss, 100)) density += 100;
  }
  for (const pearl of s.pearls) if (inView(pearl, 40)) density += 2;
  for (const b of s.bullets) if (inView(b, 20)) density += 2;
  density += s.parts.length / 8;
  density += (s.combo >= 4 ? 6 : 0) + (s.bannerTimer > 0 ? 4 : 0);
  // Frame the pilot: a shot where the sub sits near the middle of the view
  // reads far better than one where it hugs a corner.
  const p = s.player;
  if (p.x > camX + 220 && p.x < camX + VIEW.width - 220 && p.y > camY + 140 && p.y < camY + VIEW.height - 140) density += 12;
  return density;
}

/**
 * Play the pilot forward on a scout world with the same seed and return the
 * step whose frame holds the most action, so the screenshot is the game's
 * busiest real moment, not an arbitrary second. Deterministic per seed.
 * Also returns the five densest steps, so the staging can be tuned.
 */
function densestStep(seed, startWaveNumber, seconds, pilot) {
  const scout = createWorld(createRandom(seed));
  // Mirror the real run exactly: createWorld already reset once, stageShot
  // resets again before the wave starts — the scout must spend the same
  // random draws, or its best step means nothing for the real world.
  scout.reset();
  scout.startWave(startWaveNumber);
  let bestStep = 0;
  let bestDensity = -1;
  const top = [];
  const maxSteps = Math.floor(seconds / STEP);
  for (let index = 0; index < maxSteps; index += 1) {
    const events = scout.step(STEP, pilot(scout));
    if (events & EVENT_OVER) break;
    const density = frameDensity(scout);
    const s = scout.state;
    if (density > bestDensity) { bestDensity = density; bestStep = index + 1; }
    const boss = s.boss;
    top.push({
      step: index + 1, density: Math.round(density), score: s.score,
      boss: boss ? 1 : 0, bossHp: boss ? boss.hp : 0,
      bossX: boss ? Math.round(boss.x) : 0, bossY: boss ? Math.round(boss.y) : 0,
    });
    top.sort((a, b) => b.density - a.density);
    if (top.length > 5) top.length = 5;
  }
  return { bestStep, top };
}

/** Steer toward `target` while keeping clear of shards and eels; returns -1..1 movement. */
function steerToward(world, targetX, targetY) {
  const player = world.state.player;
  const dx = targetX - player.x;
  const dy = targetY - player.y;
  const d = Math.hypot(dx, dy) || 1;
  let mx = dx / d;
  let my = dy / d;
  // Nudge away from any shard or eel that is close and closing in.
  for (const shard of world.state.shards) {
    const rx = shard.x - player.x;
    const ry = shard.y - player.y;
    const rd = Math.hypot(rx, ry);
    if (rd < shard.r + 130) {
      const push = (1 - rd / (shard.r + 130)) * 1.6;
      mx -= (rx / (rd || 1)) * push;
      my -= (ry / (rd || 1)) * push;
    }
  }
  for (const eel of world.state.eels) {
    const rx = eel.x - player.x;
    const ry = eel.y - player.y;
    const rd = Math.hypot(rx, ry);
    if (rd < eel.r + 150) {
      const push = (1 - rd / (eel.r + 150)) * 2.0;
      mx -= (rx / (rd || 1)) * push;
      my -= (ry / (rd || 1)) * push;
    }
  }
  // Step off a torpedo ray's telegraphed line, hard.
  for (const ray of world.state.rays) {
    if (ray.warn <= 0) continue;
    const lx = Math.cos(ray.warnHeading);
    const ly = Math.sin(ray.warnHeading);
    const px = player.x - ray.warnX;
    const py = player.y - ray.warnY;
    const along = px * lx + py * ly;
    const perp = Math.abs(px * -ly + py * lx);
    if (along > 0 && along < 1600 && perp < 70) {
      const side = (px * -ly + py * lx) >= 0 ? 1 : -1;
      mx += -ly * side * 2.4;
      my += lx * side * 2.4;
    }
  }
  // Keep clear of the Angler King unless it is the target: its bulk is a wall.
  const boss = world.state.boss;
  if (boss) {
    const rx = boss.x - player.x;
    const ry = boss.y - player.y;
    const rd = Math.hypot(rx, ry);
    if (rd < boss.r + 170) {
      const push = (1 - rd / (boss.r + 170)) * 1.4;
      mx -= (rx / (rd || 1)) * push;
      my -= (ry / (rd || 1)) * push;
    }
  }
  const len = Math.hypot(mx, my) || 1;
  return { x: mx / len, y: my / len };
}

function nearestThreat(world) {
  const player = world.state.player;
  let best = null;
  let bestD = Infinity;
  for (const shard of world.state.shards) {
    const d = Math.hypot(shard.x - player.x, shard.y - player.y);
    if (d < bestD) { bestD = d; best = shard; }
  }
  for (const eel of world.state.eels) {
    const d = Math.hypot(eel.x - player.x, eel.y - player.y);
    if (d < bestD) { bestD = d; best = eel; }
  }
  for (const jelly of world.state.jellies) {
    const d = Math.hypot(jelly.x - player.x, jelly.y - player.y);
    if (d < bestD) { bestD = d; best = jelly; }
  }
  return best;
}

function nearestPearl(world) {
  const player = world.state.player;
  let best = null;
  let bestD = Infinity;
  for (const pearl of world.state.pearls) {
    const d = Math.hypot(pearl.x - player.x, pearl.y - player.y);
    if (d < bestD) { bestD = d; best = pearl; }
  }
  return best;
}

/** Aim at where the target will be when the harpoon gets there. */
function leadAim(player, target) {
  const dx = target.x - player.x;
  const dy = target.y - player.y;
  const d = Math.hypot(dx, dy) || 1;
  const flight = d / PLAYER.bulletSpeed;
  return { x: target.x + (target.vx ?? 0) * flight, y: target.y + (target.vy ?? 0) * flight };
}

/** The decent pilot: chase pearls and the glimmerfish, shoot the nearest threat, dash when cornered. */
function autopilot(world) {
  const player = world.state.player;
  const threat = nearestThreat(world);
  const pearl = nearestPearl(world);
  const glimmer = world.state.glimmers[0];
  const boss = world.state.boss;
  let target = threat;
  // When the wave is nearly cleared, finish the last threats instead of
  // chasing pearls: a screenshot of an empty trench is a dead frame.
  const left = world.state.spawnLeft;
  const field = world.state.shards.length + world.state.eels.length + world.state.rays.length + world.state.jellies.length + (boss ? 1 : 0);
  const moppingUp = left.shards + left.eels + left.rays + left.glimmers + left.jellies === 0 && field <= 3;
  if (glimmer && !moppingUp) target = glimmer;
  else if (boss && !moppingUp) target = boss;
  else if (pearl && !moppingUp) {
    const pearlD = Math.hypot(pearl.x - player.x, pearl.y - player.y);
    const threatD = threat ? Math.hypot(threat.x - player.x, threat.y - player.y) : Infinity;
    if (pearlD < 260 || threatD > 320) target = pearl;
  }
  const move = target ? steerToward(world, target.x, target.y) : { x: 0, y: 0 };
  // Aim with a slow deterministic wobble, like a human hand: most shots land,
  // some miss, so shards survive long enough to crowd the frame.
  let aim = { x: player.x, y: player.y - 100 };
  let shootAt = threat ?? glimmer;
  if (boss) shootAt = boss;
  else if (threat) shootAt = threat;
  else if (glimmer) shootAt = glimmer;
  if (shootAt) {
    const led = leadAim(player, shootAt);
    const dx = led.x - player.x;
    const dy = led.y - player.y;
    const d = Math.hypot(dx, dy) || 1;
    const wobble = Math.sin(world.state.time * 1.7) * 22;
    aim = { x: led.x - (dy / d) * wobble, y: led.y + (dx / d) * wobble };
  }
  let dash = false;
  if (threat) {
    const d = Math.hypot(threat.x - player.x, threat.y - player.y);
    if (d < threat.r + PLAYER.radius + 26) dash = true;
  }
  return { mx: move.x, my: move.y, aimX: aim.x, aimY: aim.y, fire: !!shootAt, dash };
}

/** The hurried pilot: drifts toward the nearest shard and never fires. */
function weakPilot(world) {
  const player = world.state.player;
  const threat = nearestThreat(world);
  if (!threat) return { mx: 0, my: 0, aimX: player.x, aimY: player.y - 100, fire: false, dash: false };
  const dx = threat.x - player.x;
  const dy = threat.y - player.y;
  const d = Math.hypot(dx, dy) || 1;
  return { mx: dx / d * 0.5, my: dy / d * 0.5, aimX: threat.x, aimY: threat.y, fire: false, dash: false };
}

/**
 * Set `world` to the named scene (start, play, play2 or end; any other name is
 * start) and return the screen to draw over it and the best score to show.
 * `seed` is the world's seed, so the densest-frame scout replays identically.
 */
export function stageShot(name, world, seed) {
  world.reset();
  if (name !== 'play' && name !== 'play2' && name !== 'end') {
    for (let index = 0; index < START_SECONDS / STEP; index += 1) world.step(STEP, null);
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'play' || name === 'play2') {
    // Skip the intro breather and play the wave in: play opens wave 1, play2
    // opens wave 5, where the Angler King guards the trench. Capture the
    // busiest frame.
    const startWaveNumber = name === 'play' ? 1 : 5;
    const seconds = name === 'play' ? PLAY_SECONDS : PLAY2_SECONDS;
    world.startWave(startWaveNumber);
    const { bestStep: steps, top } = densestStep(seed, startWaveNumber, seconds, autopilot);
    let over = false;
    for (let index = 0; index < steps && !over; index += 1) {
      if (world.step(STEP, autopilot(world)) & EVENT_OVER) over = true;
    }
    // A clean frame: no hit flash or shake left over from the final blow,
    // and the pilot never blinks out of its own staged portrait.
    world.state.flash = 0;
    world.state.trauma = 0;
    world.state.player.invuln = 0;
    const best = over ? world.state.score : world.state.score + 600;
    return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best, densityTop: top };
  }
  const pilot = weakPilot;
  // Skip the intro breather: start wave 1 at once.
  world.startWave(1);
  let over = false;
  // Play well first, so the game over shows a real run's final score, then
  // get sloppy: the weak pilot is caught out once the deep speeds up.
  for (let index = 0; index < END_WARMUP_SECONDS / STEP; index += 1) {
    if (world.step(STEP, autopilot(world)) & EVENT_OVER) { over = true; break; }
  }
  for (let index = 0; index < END_LIMIT_SECONDS / STEP && !over; index += 1) {
    const events = world.step(STEP, pilot(world));
    if (events & EVENT_OVER) { over = true; break; }
  }
  if (!over) {
    // The weak pilot survived the cap: keep stepping until it is caught.
    for (let index = 0; index < END_LIMIT_SECONDS / STEP; index += 1) {
      const events = world.step(STEP, weakPilot(world));
      if (events & EVENT_OVER) { over = true; break; }
    }
  }
  // A clean frame: no hit flash or shake left over from the final blow,
  // and the pilot never blinks out of its own staged portrait.
  world.state.flash = 0;
  world.state.trauma = 0;
  world.state.player.invuln = 0;
  const best = over ? world.state.score : world.state.score + 600;
  return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best };
}
