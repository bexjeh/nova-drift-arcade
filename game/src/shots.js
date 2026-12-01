// The screenshot scenes behind ?shot=start|play|play2|end. Each one plays the
// real rules forward from a fresh world for a fixed number of steps, steered
// by an autopilot that flies like a decent player (chase cores, shoot the
// nearest rock, dash out of a collision), so the frame is what a short game
// really looks like and the same seed always gives the same frame. The end
// scene's pilot never fires and steers late, so it is caught out once the
// rocks speed up, as a hurried player is.

import { PLAYER, STEP } from './config.js';
import { EVENT_OVER } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 6;
const PLAY_SECONDS = 15;
const PLAY2_SECONDS = 58;
const END_WARMUP_SECONDS = 26;
const END_LIMIT_SECONDS = 600;

/** Steer toward `target` while keeping clear of rocks; returns -1..1 movement. */
function steerToward(world, targetX, targetY) {
  const player = world.state.player;
  const dx = targetX - player.x;
  const dy = targetY - player.y;
  const d = Math.hypot(dx, dy) || 1;
  let mx = dx / d;
  let my = dy / d;
  // Nudge away from any rock that is close and closing in.
  for (const rock of world.state.rocks) {
    const rx = rock.x - player.x;
    const ry = rock.y - player.y;
    const rd = Math.hypot(rx, ry);
    if (rd < rock.r + 130) {
      const push = (1 - rd / (rock.r + 130)) * 1.6;
      mx -= (rx / (rd || 1)) * push;
      my -= (ry / (rd || 1)) * push;
    }
  }
  const len = Math.hypot(mx, my) || 1;
  return { x: mx / len, y: my / len };
}

function nearestRock(world) {
  const player = world.state.player;
  let best = null;
  let bestD = Infinity;
  for (const rock of world.state.rocks) {
    const d = Math.hypot(rock.x - player.x, rock.y - player.y);
    if (d < bestD) { bestD = d; best = rock; }
  }
  for (const seeker of world.state.seekers) {
    const d = Math.hypot(seeker.x - player.x, seeker.y - player.y);
    if (d < bestD) { bestD = d; best = seeker; }
  }
  return best;
}

function nearestCore(world) {
  const player = world.state.player;
  let best = null;
  let bestD = Infinity;
  for (const core of world.state.cores) {
    const d = Math.hypot(core.x - player.x, core.y - player.y);
    if (d < bestD) { bestD = d; best = core; }
  }
  return best;
}

/** The decent pilot: chase cores, shoot the nearest threat, dash when cornered. */
function autopilot(world) {
  const player = world.state.player;
  const threat = nearestRock(world);
  const core = nearestCore(world);
  let target = threat;
  if (core) {
    const coreD = Math.hypot(core.x - player.x, core.y - player.y);
    const threatD = threat ? Math.hypot(threat.x - player.x, threat.y - player.y) : Infinity;
    if (coreD < 260 || threatD > 320) target = core;
  }
  const move = target ? steerToward(world, target.x, target.y) : { x: 0, y: 0 };
  // Aim with a slow deterministic wobble, like a human hand: most shots land,
  // some miss, so rocks survive long enough to crowd the frame.
  let aim = { x: player.x, y: player.y - 100 };
  if (threat) {
    const dx = threat.x - player.x;
    const dy = threat.y - player.y;
    const d = Math.hypot(dx, dy) || 1;
    const wobble = Math.sin(world.state.time * 1.7) * 26;
    aim = { x: threat.x - (dy / d) * wobble, y: threat.y + (dx / d) * wobble };
  }
  let dash = false;
  if (threat) {
    const d = Math.hypot(threat.x - player.x, threat.y - player.y);
    if (d < threat.r + PLAYER.radius + 26) dash = true;
  }
  return { mx: move.x, my: move.y, aimX: aim.x, aimY: aim.y, fire: !!threat, dash };
}

/** The hurried pilot: drifts toward the nearest rock and never fires. */
function weakPilot(world) {
  const player = world.state.player;
  const threat = nearestRock(world);
  if (!threat) return { mx: 0, my: 0, aimX: player.x, aimY: player.y - 100, fire: false, dash: false };
  const dx = threat.x - player.x;
  const dy = threat.y - player.y;
  const d = Math.hypot(dx, dy) || 1;
  return { mx: dx / d * 0.5, my: dy / d * 0.5, aimX: threat.x, aimY: threat.y, fire: false, dash: false };
}

/**
 * Set `world` to the named scene (start, play, play2 or end; any other name is
 * start) and return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'play2' && name !== 'end') {
    for (let index = 0; index < START_SECONDS / STEP; index += 1) world.step(STEP, null);
    return { screen: SCREEN_TITLE, best: 0 };
  }
  const seconds = name === 'play' ? PLAY_SECONDS : name === 'play2' ? PLAY2_SECONDS : END_LIMIT_SECONDS;
  const pilot = name === 'end' ? weakPilot : autopilot;
  // Skip the intro breather: start wave 1 at once.
  world.startWave(1);
  let over = false;
  if (name === 'end') {
    // Play well first, so the game over shows a real run's final score, then
    // get sloppy: the weak pilot is caught out once the rocks speed up.
    for (let index = 0; index < END_WARMUP_SECONDS / STEP; index += 1) {
      if (world.step(STEP, autopilot(world)) & EVENT_OVER) { over = true; break; }
    }
  }
  for (let index = 0; index < seconds / STEP && !over; index += 1) {
    const events = world.step(STEP, pilot(world));
    if (events & EVENT_OVER) { over = true; break; }
  }
  if (name === 'end' && !over) {
    // The weak pilot survived the cap: keep stepping until it is caught.
    for (let index = 0; index < END_LIMIT_SECONDS / STEP; index += 1) {
      const events = world.step(STEP, weakPilot(world));
      if (events & EVENT_OVER) { over = true; break; }
    }
  }
  // A clean frame: no hit flash or shake left over from the final blow.
  world.state.flash = 0;
  world.state.trauma = 0;
  const best = over ? world.state.score : world.state.score + 600;
  return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best };
}
