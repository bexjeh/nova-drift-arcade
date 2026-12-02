// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between four screens: title,
// play, paused and game over. A hit-stop freezes the world for a few frames
// after a kill, so every explosion lands.
//
// ?seed=N fixes the falling pattern. ?shot=start|play|play2|end (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot. window.__nova exposes the live state
// for play-testing: screen, score, lives, wave, kills.

import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createAudio } from './audio.js';
import { createWorld, EVENT_BOOM, EVENT_BOSS, EVENT_CLEAR, EVENT_DASH, EVENT_GRAZE, EVENT_HIT, EVENT_OVER, EVENT_OVERDRIVE, EVENT_PICKUP, EVENT_POWERUP, EVENT_SHOOT, EVENT_WAVE } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world, seed);
  renderer.snapCamera(world.state);
  const s = world.state;
  window.__shotState = {
    screen: scene.screen, score: s.score, lives: s.lives, wave: s.wave, kills: s.kills,
    pearls: s.pearlsGot, grazes: s.grazes, bossKills: s.bossKills,
    densityTop: scene.densityTop ?? null,
    onScreen: {
      shards: s.shards.length, eels: s.eels.length, rays: s.rays.length,
      glimmers: s.glimmers.length, pearls: s.pearls.length, bullets: s.bullets.length,
      jellies: s.jellies.length, powerups: s.powerups.length, boss: s.boss ? 1 : 0,
      parts: s.parts.length, floats: s.floats.length,
    },
  };
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, STEP, world.state.time);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let elapsed = 0;

  // Screen readers (and anyone watching the page's text) hear the screen changes and each hit.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    audio.unlock();
    audio.click();
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce(`Playing. ${world.state.lives} lives. Wave 1.`);
  }

  function endGame() {
    screen = SCREEN_OVER;
    audio.gameOver();
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    announce(`Game over. Final score ${world.state.score}. Best ${best}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Muted.' : 'Sound on.');
    }
    if (actions & ACTION_RESTART && (screen === SCREEN_PLAY || screen === SCREEN_PAUSED || screen === SCREEN_OVER)) {
      startGame();
      return;
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function playEvents(events) {
    if (events & EVENT_SHOOT) audio.shoot();
    if (events & EVENT_BOOM) audio.boom(2);
    if (events & EVENT_PICKUP) audio.pickup(world.state.combo);
    if (events & EVENT_DASH) audio.dash();
    if (events & EVENT_WAVE) audio.wave();
    if (events & EVENT_CLEAR) audio.clear();
    if (events & EVENT_OVERDRIVE) audio.overdrive();
    if (events & EVENT_GRAZE) audio.graze();
    if (events & EVENT_BOSS) audio.boss();
    if (events & EVENT_POWERUP) audio.powerup();
    if (events & EVENT_HIT) {
      audio.hit();
      announce(world.state.lives === 1 ? 'Hit. 1 life left.' : `Hit. ${world.state.lives} lives left.`);
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, null);
      return;
    }
    const mouse = input.aim();
    const move = input.move();
    const ctrl = {
      mx: move.x,
      my: move.y,
      // Mouse aim is in screen pixels; the camera turns it into world coordinates.
      aimX: mouse.x + renderer.camera.x,
      aimY: mouse.y + renderer.camera.y,
      fire: input.firing(),
      dash: input.takeDash(),
    };
    const events = world.step(STEP, ctrl);
    playEvents(events);
    if (events & EVENT_OVER) endGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    elapsed += dt;
    input.tick(elapsed);
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      accumulator += dt;
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
      // Off the playfield the world stops, but the hit flash and the shake
      // must still fade: otherwise the game-over screen keeps its red wash
      // and keeps wobbling behind the final score forever.
      world.state.flash = Math.max(0, world.state.flash - dt * 1.8);
      world.state.trauma = Math.max(0, world.state.trauma - dt * 1.6);
    }
    renderer.draw(world.state, screen, best, dt, elapsed);
  }

  // Leaving the tab pauses a running game rather than letting shards drift unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  window.__nova = {
    get screen() { return screen; },
    get score() { return world.state.score; },
    get lives() { return world.state.lives; },
    get wave() { return world.state.wave; },
    get kills() { return world.state.kills; },
    get pearls() { return world.state.pearlsGot; },
    get grazes() { return world.state.grazes; },
    get combo() { return world.state.combo; },
    get boss() {
      const b = world.state.boss;
      return b ? { hp: b.hp, maxHp: b.maxHp, state: b.state } : null;
    },
    get jellies() { return world.state.jellies.length; },
    get powerups() { return world.state.powerups.length; },
    get player() {
      const p = world.state.player;
      return { x: Math.round(p.x), y: Math.round(p.y), alive: p.alive };
    },
  };

  announce('Trenchlight. Press Space or click to dive.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
