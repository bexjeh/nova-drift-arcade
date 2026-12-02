// The whole simulation: the submersible, crystal shards, hunter eels, torpedo
// rays, glimmerfish, pearls, harpoons and particles, in one fixed-step world.
// Nothing here touches the DOM or the canvas; the renderer reads `state` and
// the audio hooks live on `events`.
//
// Scoring pays for risk: pearls are worth more the longer the pickup chain
// runs, diving into a shard cluster to grab them is where the points are, a
// graze pays for nerve, and a golden glimmerfish is worth chasing across the
// trench. Five phases escalate the descent: the shallows, the hunt, the
// surge, the swarm, the abyss.

import { BOSS, EEL, GLIMMER, GRAZE, JELLY, LIVES, MAX_COMBO_MULT, OVERDRIVE, PEARL, PLAYER, POOL, POWERUP, RAY, SHARD, STEP, WAVE, WORLD } from './config.js';
import { COMBO_WINDOW } from './config.js';
import { phaseForWave, waveBanner } from './phases.js';
import { makeBoss, stepBoss } from './boss.js';
import { makeJelly, makePowerup } from './enemies.js';
import { angle, int, pick, range } from './random.js';

export const EVENT_HIT = 1;
export const EVENT_OVER = 2;
export const EVENT_WAVE = 4;
export const EVENT_CLEAR = 8;
export const EVENT_PICKUP = 16;
export const EVENT_SHOOT = 32;
export const EVENT_BOOM = 64;
export const EVENT_DASH = 128;
export const EVENT_OVERDRIVE = 256;
export const EVENT_GRAZE = 512;
export const EVENT_BOSS = 1024;
export const EVENT_POWERUP = 2048;

const TWO_PI = Math.PI * 2;

function makeShard(random, size, x, y, speedMult) {
  const speed = SHARD.speed[size] * range(random, 0.7, 1.3) * (speedMult ?? 1);
  const heading = angle(random);
  const points = [];
  const bumps = 7;
  for (let i = 0; i < bumps; i += 1) points.push(range(random, 0.6, 1.15));
  return {
    kind: 'shard',
    size,
    x, y,
    vx: Math.cos(heading) * speed,
    vy: Math.sin(heading) * speed,
    r: SHARD.radius[size],
    hp: SHARD.hp[size],
    rot: angle(random),
    vr: range(random, -1.4, 1.4),
    points,
    flash: 0,
    grazed: false,
  };
}

function edgeSpawn(random, player) {
  for (let tries = 0; tries < 12; tries += 1) {
    const side = int(random, 0, 3);
    const margin = 60;
    let x;
    let y;
    if (side === 0) { x = range(random, 0, WORLD.width); y = margin; } else if (side === 1) { x = range(random, 0, WORLD.width); y = WORLD.height - margin; } else if (side === 2) { x = margin; y = range(random, 0, WORLD.height); } else { x = WORLD.width - margin; y = range(random, 0, WORLD.height); }
    const dx = x - player.x;
    const dy = y - player.y;
    if (dx * dx + dy * dy > 420 * 420) return { x, y };
  }
  return { x: WORLD.width / 2, y: 60 };
}

export function createWorld(random) {
  const state = {
    time: 0,
    score: 0,
    lives: LIVES,
    wave: 1,
    combo: 0,
    comboTimer: 0,
    mult: 1,
    waveState: 'intro',
    waveTimer: 1.2,
    spawnLeft: { shards: 0, eels: 0, rays: 0, glimmers: 0, jellies: 0 },
    spawnTimer: 0,
    banner: '',
    bannerTimer: 0,
    trauma: 0,
    flash: 0,
    hitStop: 0,
    kills: 0,
    pearlsGot: 0,
    grazes: 0,
    bossKills: 0,
    boss: null,
    bossTimer: 0,
    player: null,
    bullets: [],
    shards: [],
    eels: [],
    rays: [],
    glimmers: [],
    jellies: [],
    powerups: [],
    pearls: [],
    parts: [],
    floats: [],
    stars: [],
  };

  // The marine snow is fixed for the world's seed, so staged screenshots repeat.
  for (let i = 0; i < 220; i += 1) {
    state.stars.push({
      x: random() * WORLD.width,
      y: random() * WORLD.height,
      r: range(random, 0.6, 2.2),
      twinkle: range(random, 0, TWO_PI),
      speed: range(random, 0.4, 1.6),
    });
  }

  function resetPlayer() {
    state.player = {
      x: WORLD.width / 2,
      y: WORLD.height / 2,
      vx: 0,
      vy: 0,
      angle: -Math.PI / 2,
      r: PLAYER.radius,
      alive: true,
      thrust: 0,
      fireTimer: 0,
      dashTimer: 0,
      dashCooldown: 0,
      invuln: 0,
      shield: false,
      overdriveTimer: 0,
      tripleTimer: 0,
      afterTimer: 0,
    };
  }

  function addParticles(x, y, count, color, speed, life, size) {
    for (let i = 0; i < count; i += 1) {
      if (state.parts.length >= POOL.particles) state.parts.shift();
      const heading = angle(random);
      const v = range(random, speed * 0.25, speed);
      state.parts.push({
        x, y,
        vx: Math.cos(heading) * v,
        vy: Math.sin(heading) * v,
        life: range(random, life * 0.5, life),
        maxLife: life,
        size: range(random, size * 0.5, size),
        color,
        drag: 2.2,
      });
    }
  }

  function addRing(x, y, color, size) {
    if (state.parts.length >= POOL.particles) state.parts.shift();
    state.parts.push({ x, y, vx: 0, vy: 0, life: 0.4, maxLife: 0.4, size, color, ring: true, drag: 0 });
  }

  function addFloat(x, y, text, color, size) {
    // One message at a time: the same text twice in one spot refreshes the
    // one already there instead of stacking unreadably over it.
    for (const f of state.floats) {
      if (f.text === text && Math.abs(f.x - x) < 120 && Math.abs(f.y - y) < 60) {
        f.life = f.maxLife;
        return;
      }
    }
    if (state.floats.length >= POOL.floaters) state.floats.shift();
    state.floats.push({ x, y, text, color, life: 0.9, maxLife: 0.9, size: size ?? 18 });
  }

  function addScore(x, y, base, quiet) {
    const gained = base * state.mult;
    state.score += gained;
    if (!quiet) addFloat(x, y, `+${gained}`, '#ffe066', 17);
  }

  function spawnPearl(x, y) {
    state.pearls.push({
      x, y,
      vx: range(random, -40, 40),
      vy: range(random, -40, 40),
      r: PEARL.radius,
      life: PEARL.life,
      pulse: range(random, 0, TWO_PI),
    });
  }

  function burstShard(shard) {
    addParticles(shard.x, shard.y, 10 + shard.size * 6, '#d3c8ff', 260, 0.7, 4);
    addParticles(shard.x, shard.y, 6, '#8b7bff', 180, 0.5, 3);
    addRing(shard.x, shard.y, 'rgba(180, 160, 255, 0.8)', shard.r + 18);
    state.trauma = Math.min(1, state.trauma + 0.12 + shard.size * 0.05);
    state.hitStop = Math.max(state.hitStop, 0.035);
    if (shard.size > 1) {
      for (let i = 0; i < 2; i += 1) {
        const child = makeShard(random, shard.size - 1, shard.x + range(random, -12, 12), shard.y + range(random, -12, 12), phaseForWave(state.wave).shardSpeed);
        const heading = angle(random);
        child.vx = Math.cos(heading) * SHARD.speed[shard.size - 1] * range(random, 1, 1.4);
        child.vy = Math.sin(heading) * SHARD.speed[shard.size - 1] * range(random, 1, 1.4);
        state.shards.push(child);
      }
    }
    if (random() < (shard.size === 3 ? 1 : shard.size === 2 ? 0.85 : 0.6)) spawnPearl(shard.x, shard.y);
  }

  function dropPowerup(x, y, kind) {
    state.powerups.push(makePowerup(random, kind ?? pick(random, ['triple', 'aegis']), x, y));
  }

  function killEel(eel) {
    addParticles(eel.x, eel.y, 22, '#ff5d7a', 300, 0.8, 4);
    addParticles(eel.x, eel.y, 8, '#ffd166', 200, 0.5, 3);
    addRing(eel.x, eel.y, 'rgba(255, 93, 122, 0.8)', 52);
    state.trauma = Math.min(1, state.trauma + 0.2);
    state.hitStop = Math.max(state.hitStop, 0.04);
    if (random() < 0.5) spawnPearl(eel.x, eel.y);
    // A hunted eel sometimes drops a power-up: chasing eels pays twice.
    if (random() < POWERUP.eelDropChance) dropPowerup(eel.x, eel.y);
  }

  function killGlimmer(glimmer, events) {
    addParticles(glimmer.x, glimmer.y, 30, '#ffd94d', 340, 0.9, 4);
    addParticles(glimmer.x, glimmer.y, 10, '#ffffff', 220, 0.6, 3);
    addRing(glimmer.x, glimmer.y, 'rgba(255, 217, 77, 0.9)', 70);
    addFloat(glimmer.x, glimmer.y - 26, 'GLIMMER +500', '#ffd94d', 22);
    for (let i = 0; i < GLIMMER.pearls; i += 1) spawnPearl(glimmer.x + range(random, -20, 20), glimmer.y + range(random, -20, 20));
    dropPowerup(glimmer.x, glimmer.y, 'triple');
    state.trauma = Math.min(1, state.trauma + 0.25);
    state.hitStop = Math.max(state.hitStop, 0.05);
    events.value |= EVENT_BOOM;
  }

  function killBoss(boss, events) {
    state.bossKills += 1;
    addScore(boss.x, boss.y, BOSS.score);
    addFloat(boss.x, boss.y - boss.r - 30, 'ANGLER KING SUNK  +2000', '#ffd166', 24);
    addParticles(boss.x, boss.y, 60, '#6b4fa8', 420, 1.1, 5);
    addParticles(boss.x, boss.y, 30, '#ffd166', 320, 0.9, 4);
    addParticles(boss.x, boss.y, 20, '#ffffff', 260, 0.7, 3);
    addRing(boss.x, boss.y, 'rgba(255, 209, 102, 0.9)', 160);
    addRing(boss.x, boss.y, 'rgba(107, 79, 168, 0.9)', 120);
    for (let i = 0; i < BOSS.pearls; i += 1) spawnPearl(boss.x + range(random, -60, 60), boss.y + range(random, -60, 60));
    dropPowerup(boss.x, boss.y + 40, 'aegis');
    state.trauma = 1;
    state.hitStop = Math.max(state.hitStop, 0.12);
    state.boss = null;
    events.value |= EVENT_BOOM;
  }

  function startWave(wave) {
    state.wave = wave;
    state.waveState = 'fight';
    state.spawnLeft = { shards: WAVE.shards(wave), eels: WAVE.eels(wave), rays: WAVE.rays(wave), glimmers: WAVE.glimmers(wave), jellies: WAVE.jellies(wave) };
    state.spawnTimer = 0.4;
    state.bossTimer = WAVE.bossWave(wave) ? 1.0 : 0;
    state.banner = WAVE.bossWave(wave) ? `WAVE ${wave} — THE ANGLER KING` : waveBanner(wave);
    state.bannerTimer = WAVE.bossWave(wave) ? 2.2 : 1.6;
  }

  function reset() {
    state.time = 0;
    state.score = 0;
    state.lives = LIVES;
    state.combo = 0;
    state.comboTimer = 0;
    state.mult = 1;
    state.waveState = 'intro';
    state.waveTimer = 1.2;
    state.banner = waveBanner(1);
    state.bannerTimer = 1.6;
    state.trauma = 0;
    state.flash = 0;
    state.hitStop = 0;
    state.kills = 0;
    state.pearlsGot = 0;
    state.grazes = 0;
    state.bossKills = 0;
    state.boss = null;
    state.bossTimer = 0;
    state.bullets.length = 0;
    state.shards.length = 0;
    state.eels.length = 0;
    state.rays.length = 0;
    state.glimmers.length = 0;
    state.jellies.length = 0;
    state.powerups.length = 0;
    state.pearls.length = 0;
    state.parts.length = 0;
    state.floats.length = 0;
    resetPlayer();
    // A few drifting shards so the title screen already feels alive — plus a
    // glimmerfish and a hunter eel crossing the frame, so the cover shows
    // what the trench holds.
    for (let i = 0; i < 12; i += 1) {
      state.shards.push(makeShard(random, int(random, 1, 3), range(random, 80, WORLD.width - 80), range(random, 80, WORLD.height - 80), 1));
    }
    state.glimmers.push({
      x: WORLD.width * 0.25, y: WORLD.height * 0.3,
      vx: 130, vy: 20, r: GLIMMER.radius, pulse: 0,
    });
    state.eels.push({
      x: WORLD.width * 0.8, y: WORLD.height * 0.65, vx: -70, vy: 10,
      r: EEL.radius, hp: EEL.hp, pulse: 0, grazed: false,
    });
  }

  function damagePlayer(sourceX, sourceY) {
    const player = state.player;
    if (!player.alive || player.invuln > 0 || player.dashTimer > 0) return 0;
    if (player.shield) {
      player.shield = false;
      player.invuln = 1.2;
      addParticles(player.x, player.y, 26, '#7ab8ff', 320, 0.7, 4);
      addRing(player.x, player.y, 'rgba(122, 184, 255, 0.9)', 70);
      addFloat(player.x, player.y - 30, 'SHIELD DOWN', '#7ab8ff', 18);
      state.trauma = Math.min(1, state.trauma + 0.45);
      state.flash = 0.25;
      return EVENT_HIT;
    }
    state.lives -= 1;
    state.combo = 0;
    state.mult = 1;
    state.comboTimer = 0;
    player.invuln = PLAYER.invulnerableAfterHit;
    state.trauma = 1;
    state.flash = 0.5;
    state.hitStop = Math.max(state.hitStop, 0.09);
    addParticles(player.x, player.y, 40, '#ffd166', 380, 0.9, 5);
    addParticles(player.x, player.y, 20, '#ff5d5d', 300, 0.8, 4);
    addRing(player.x, player.y, 'rgba(255, 93, 93, 0.9)', 90);
    // Knock the sub away from what hit it, so the death always reads.
    const dx = player.x - sourceX;
    const dy = player.y - sourceY;
    const d = Math.hypot(dx, dy) || 1;
    player.vx = (dx / d) * 420;
    player.vy = (dy / d) * 420;
    if (state.lives <= 0) {
      player.alive = false;
      addParticles(player.x, player.y, 60, '#ffd166', 460, 1.2, 5);
      addParticles(player.x, player.y, 30, '#ffffff', 300, 0.8, 3);
      addRing(player.x, player.y, 'rgba(255, 209, 102, 0.9)', 130);
      return EVENT_HIT | EVENT_OVER;
    }
    return EVENT_HIT;
  }

  /** A near miss that pays: called when an enemy passes close without touching. */
  function grazeCheck(enemy, events) {
    const player = state.player;
    if (!player.alive || enemy.grazed) return;
    const dx = player.x - enemy.x;
    const dy = player.y - enemy.y;
    const d = Math.hypot(dx, dy);
    const touch = player.r * 0.82 + enemy.r * 0.9;
    if (d < touch + GRAZE.radius && d > touch) {
      enemy.grazed = true;
      state.grazes += 1;
      state.score += GRAZE.score;
      addFloat(player.x, player.y - 30, `GRAZE +${GRAZE.score}`, '#b8fff0', 16);
      addParticles(player.x, player.y, 4, '#b8fff0', 140, 0.3, 2.5);
      events.value |= EVENT_GRAZE;
    } else if (d > GRAZE.reset) {
      enemy.grazed = false;
    }
  }

  function stepPlayer(dt, ctrl, events) {
    const player = state.player;
    if (!player.alive) return;
    player.fireTimer -= dt;
    player.dashCooldown -= dt;
    player.invuln -= dt;
    player.overdriveTimer -= dt;
    player.tripleTimer -= dt;
    player.afterTimer -= dt;

    // Aim turns toward the mouse smoothly, never snapping.
    const aimAngle = Math.atan2(ctrl.aimY - player.y, ctrl.aimX - player.x);
    let diff = aimAngle - player.angle;
    while (diff > Math.PI) diff -= TWO_PI;
    while (diff < -Math.PI) diff += TWO_PI;
    player.angle += diff * Math.min(1, PLAYER.turnRate * dt);

    // Thrust accelerates gradually; letting go decays the same way, never a hard stop.
    const mx = ctrl.mx ?? 0;
    const my = ctrl.my ?? 0;
    const moving = mx !== 0 || my !== 0;
    player.thrust = moving ? Math.min(1, player.thrust + dt * 6) : Math.max(0, player.thrust - dt * 6);
    if (moving) {
      player.vx += mx * PLAYER.accel * dt;
      player.vy += my * PLAYER.accel * dt;
      const speed = Math.hypot(player.vx, player.vy);
      if (speed > PLAYER.maxSpeed) {
        player.vx = (player.vx / speed) * PLAYER.maxSpeed;
        player.vy = (player.vy / speed) * PLAYER.maxSpeed;
      }
    } else {
      const decay = Math.exp(-PLAYER.drag * dt);
      player.vx *= decay;
      player.vy *= decay;
    }

    if (ctrl.dash && player.dashCooldown <= 0 && player.dashTimer <= 0) {
      const dirX = moving ? mx : Math.cos(player.angle);
      const dirY = moving ? my : Math.sin(player.angle);
      const len = Math.hypot(dirX, dirY) || 1;
      player.vx = (dirX / len) * PLAYER.dashSpeed;
      player.vy = (dirY / len) * PLAYER.dashSpeed;
      player.dashTimer = PLAYER.dashTime;
      player.dashCooldown = PLAYER.dashCooldown;
      player.invuln = Math.max(player.invuln, PLAYER.dashTime + 0.1);
      player.afterTimer = 0;
      events.value |= EVENT_DASH;
    }

    if (player.dashTimer > 0) {
      player.dashTimer -= dt;
      if (player.afterTimer <= 0) {
        player.afterTimer = 0.03;
        if (state.parts.length < POOL.particles) {
          state.parts.push({
            x: player.x, y: player.y, vx: 0, vy: 0,
            life: 0.3, maxLife: 0.3, size: player.r, color: '#ffd166',
            ring: false, drag: 0, after: true, angle: player.angle,
          });
        }
      }
    }

    player.x += player.vx * dt;
    player.y += player.vy * dt;
    // Soft walls: the sub bounces gently instead of stopping dead.
    if (player.x < player.r) { player.x = player.r; player.vx = Math.abs(player.vx) * 0.5; }
    if (player.x > WORLD.width - player.r) { player.x = WORLD.width - player.r; player.vx = -Math.abs(player.vx) * 0.5; }
    if (player.y < player.r) { player.y = player.r; player.vy = Math.abs(player.vy) * 0.5; }
    if (player.y > WORLD.height - player.r) { player.y = WORLD.height - player.r; player.vy = -Math.abs(player.vy) * 0.5; }

    // Propeller bubbles while thrusting.
    if (moving && random() < 0.85) {
      const backX = player.x - Math.cos(player.angle) * (player.r + 4);
      const backY = player.y - Math.sin(player.angle) * (player.r + 4);
      if (state.parts.length < POOL.particles) {
        state.parts.push({
          x: backX + range(random, -3, 3), y: backY + range(random, -3, 3),
          vx: -player.vx * 0.12 + range(random, -30, 30),
          vy: -player.vy * 0.12 + range(random, -30, 30),
          life: range(random, 0.25, 0.45), maxLife: 0.45,
          size: range(random, 2, 4.5), color: pick(random, ['#b8fff0', '#ffd166', '#7ab8ff']),
          ring: false, drag: 1.5,
        });
      }
    }

    if (ctrl.fire && player.fireTimer <= 0 && state.bullets.length < POOL.bullets) {
      player.fireTimer = player.overdriveTimer > 0 ? PLAYER.overdriveInterval : PLAYER.fireInterval;
      const spread = range(random, -0.045, 0.045);
      const a = player.angle + spread;
      const angles = player.tripleTimer > 0 ? [a - 0.16, a, a + 0.16] : [a];
      for (const shot of angles) {
        if (state.bullets.length >= POOL.bullets) break;
        state.bullets.push({
          x: player.x + Math.cos(shot) * (player.r + 8),
          y: player.y + Math.sin(shot) * (player.r + 8),
          vx: Math.cos(shot) * PLAYER.bulletSpeed + player.vx * 0.35,
          vy: Math.sin(shot) * PLAYER.bulletSpeed + player.vy * 0.35,
          life: PLAYER.bulletLife,
          r: 4,
        });
      }
      // A touch of recoil, so every shot is felt.
      player.vx -= Math.cos(a) * 14;
      player.vy -= Math.sin(a) * 14;
      addParticles(player.x + Math.cos(a) * (player.r + 10), player.y + Math.sin(a) * (player.r + 10), 2, '#ffe066', 120, 0.15, 2.5);
      events.value |= EVENT_SHOOT;
    }
  }

  function stepBullets(dt) {
    for (let i = state.bullets.length - 1; i >= 0; i -= 1) {
      const b = state.bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0 || b.x < -20 || b.x > WORLD.width + 20 || b.y < -20 || b.y > WORLD.height + 20) {
        state.bullets.splice(i, 1);
      }
    }
  }

  function hitShard(bullet, shard, events) {
    shard.hp -= 1;
    shard.flash = 0.12;
    addParticles(bullet.x, bullet.y, 5, '#d3c8ff', 200, 0.35, 3);
    if (shard.hp > 0) return;
    state.kills += 1;
    addScore(shard.x, shard.y, SHARD.score[shard.size], shard.size === 1);
    burstShard(shard);
    events.value |= EVENT_BOOM;
  }

  function stepCombat(dt, events) {
    // Harpoons against the boss, shards, eels, rays, jellies and glimmerfish.
    for (let i = state.bullets.length - 1; i >= 0; i -= 1) {
      const b = state.bullets[i];
      let spent = false;
      const boss = state.boss;
      if (boss) {
        const dx = b.x - boss.x;
        const dy = b.y - boss.y;
        const rr = boss.r * 0.95 + b.r;
        if (dx * dx + dy * dy < rr * rr) {
          boss.hp -= 1;
          boss.flash = 0.08;
          addParticles(b.x, b.y, 5, '#6b4fa8', 220, 0.35, 3);
          if (boss.hp <= 0) {
            state.kills += 1;
            killBoss(boss, events);
          }
          spent = true;
        }
      }
      if (spent) { state.bullets.splice(i, 1); continue; }
      for (let j = state.shards.length - 1; j >= 0; j -= 1) {
        const shard = state.shards[j];
        const dx = b.x - shard.x;
        const dy = b.y - shard.y;
        const rr = shard.r + b.r;
        if (dx * dx + dy * dy < rr * rr) {
          // Read the hp BEFORE the hit: hitShard decrements it, and a shard
          // with 2 hp must survive its first harpoon.
          const hpBefore = shard.hp;
          hitShard(b, shard, events);
          if (hpBefore <= 1) state.shards.splice(j, 1);
          spent = true;
          break;
        }
      }
      if (spent) { state.bullets.splice(i, 1); continue; }
      for (let j = state.jellies.length - 1; j >= 0; j -= 1) {
        const jelly = state.jellies[j];
        const dx = b.x - jelly.x;
        const dy = b.y - jelly.y;
        const rr = jelly.r + b.r;
        if (dx * dx + dy * dy < rr * rr) {
          jelly.hp -= 1;
          jelly.flash = 0.1;
          addParticles(b.x, b.y, 5, '#ff8fd0', 200, 0.35, 3);
          if (jelly.hp <= 0) {
            state.kills += 1;
            addScore(jelly.x, jelly.y, JELLY.score[jelly.size]);
            addParticles(jelly.x, jelly.y, 18, '#ff8fd0', 260, 0.7, 4);
            addRing(jelly.x, jelly.y, 'rgba(255, 143, 208, 0.8)', jelly.r + 16);
            // A big bell splits into two small ones that drift apart.
            if (jelly.size === 'big') {
              for (let k = 0; k < 2; k += 1) {
                const small = makeJelly(random, 'small', jelly.x + range(random, -14, 14), jelly.y + range(random, -14, 14));
                const heading = angle(random);
                small.vx = Math.cos(heading) * JELLY.speed.small;
                small.vy = Math.sin(heading) * JELLY.speed.small;
                state.jellies.push(small);
              }
            }
            state.jellies.splice(j, 1);
            events.value |= EVENT_BOOM;
          }
          spent = true;
          break;
        }
      }
      if (spent) { state.bullets.splice(i, 1); continue; }
      for (let j = state.eels.length - 1; j >= 0; j -= 1) {
        const s = state.eels[j];
        const dx = b.x - s.x;
        const dy = b.y - s.y;
        const rr = s.r + b.r;
        if (dx * dx + dy * dy < rr * rr) {
          s.hp -= 1;
          addParticles(b.x, b.y, 5, '#ff5d7a', 200, 0.35, 3);
          if (s.hp <= 0) {
            state.kills += 1;
            addScore(s.x, s.y, EEL.score);
            killEel(s);
            state.eels.splice(j, 1);
            events.value |= EVENT_BOOM;
          }
          spent = true;
          break;
        }
      }
      if (spent) { state.bullets.splice(i, 1); continue; }
      for (let j = state.rays.length - 1; j >= 0; j -= 1) {
        const c = state.rays[j];
        if (c.warn > 0) continue;
        const dx = b.x - c.x;
        const dy = b.y - c.y;
        const rr = c.r + b.r;
        if (dx * dx + dy * dy < rr * rr) {
          c.hp -= 1;
          addParticles(b.x, b.y, 5, '#ff9f43', 220, 0.35, 3);
          if (c.hp <= 0) {
            state.kills += 1;
            addScore(c.x, c.y, RAY.score);
            addParticles(c.x, c.y, 26, '#ff9f43', 320, 0.8, 4);
            addRing(c.x, c.y, 'rgba(255, 159, 67, 0.9)', 70);
            state.rays.splice(j, 1);
            events.value |= EVENT_BOOM;
          }
          spent = true;
          break;
        }
      }
      if (spent) { state.bullets.splice(i, 1); continue; }
      for (let j = state.glimmers.length - 1; j >= 0; j -= 1) {
        const g = state.glimmers[j];
        const dx = b.x - g.x;
        const dy = b.y - g.y;
        const rr = g.r + b.r;
        if (dx * dx + dy * dy < rr * rr) {
          state.kills += 1;
          addScore(g.x, g.y, GLIMMER.score);
          killGlimmer(g, events);
          state.glimmers.splice(j, 1);
          spent = true;
          break;
        }
      }
      if (spent) state.bullets.splice(i, 1);
    }
  }

  function stepEnemies(dt, events) {
    const player = state.player;
    for (const shard of state.shards) {
      shard.x += shard.vx * dt;
      shard.y += shard.vy * dt;
      shard.rot += shard.vr * dt;
      shard.flash = Math.max(0, shard.flash - dt);
      if (shard.x < -shard.r - 20) shard.x = WORLD.width + shard.r + 10;
      if (shard.x > WORLD.width + shard.r + 20) shard.x = -shard.r - 10;
      if (shard.y < -shard.r - 20) shard.y = WORLD.height + shard.r + 10;
      if (shard.y > WORLD.height + shard.r + 20) shard.y = -shard.r - 10;
      if (player.alive && player.invuln <= 0 && player.dashTimer <= 0) {
        const dx = player.x - shard.x;
        const dy = player.y - shard.y;
        const rr = player.r * 0.82 + shard.r * 0.9;
        if (dx * dx + dy * dy < rr * rr) events.value |= damagePlayer(shard.x, shard.y);
        else grazeCheck(shard, events);
      }
    }
    for (let i = state.eels.length - 1; i >= 0; i -= 1) {
      const s = state.eels[i];
      s.pulse += dt * 6;
      if (player.alive) {
        const dx = player.x - s.x;
        const dy = player.y - s.y;
        const d = Math.hypot(dx, dy) || 1;
        s.vx += (dx / d) * EEL.accel * dt;
        s.vy += (dy / d) * EEL.accel * dt;
        const speed = Math.hypot(s.vx, s.vy);
        const max = (EEL.maxSpeed + state.wave * 6) * phaseForWave(state.wave).eelSpeed;
        if (speed > max) { s.vx = (s.vx / speed) * max; s.vy = (s.vy / speed) * max; }
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.x = Math.max(s.r, Math.min(WORLD.width - s.r, s.x));
      s.y = Math.max(s.r, Math.min(WORLD.height - s.r, s.y));
      if (player.alive && player.invuln <= 0 && player.dashTimer <= 0) {
        const dx = player.x - s.x;
        const dy = player.y - s.y;
        const rr = player.r * 0.82 + s.r * 0.9;
        if (dx * dx + dy * dy < rr * rr) {
          state.eels.splice(i, 1);
          addParticles(s.x, s.y, 22, '#ff5d7a', 300, 0.8, 4);
          events.value |= damagePlayer(s.x, s.y);
        } else grazeCheck(s, events);
      }
    }
    for (let i = state.rays.length - 1; i >= 0; i -= 1) {
      const c = state.rays[i];
      if (c.warn > 0) {
        c.warn -= dt;
        continue;
      }
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.trailTimer -= dt;
      if (c.trailTimer <= 0) {
        c.trailTimer = 0.02;
        if (state.parts.length < POOL.particles) {
          state.parts.push({
            x: c.x + range(random, -6, 6), y: c.y + range(random, -6, 6),
            vx: -c.vx * 0.08, vy: -c.vy * 0.08,
            life: 0.4, maxLife: 0.4, size: range(random, 2, 5),
            color: pick(random, ['#ff9f43', '#ffd166', '#ff5d5d']), ring: false, drag: 1,
          });
        }
      }
      if (c.x < -80 || c.x > WORLD.width + 80 || c.y < -80 || c.y > WORLD.height + 80) {
        state.rays.splice(i, 1);
        continue;
      }
      if (player.alive && player.invuln <= 0 && player.dashTimer <= 0) {
        const dx = player.x - c.x;
        const dy = player.y - c.y;
        const rr = player.r * 0.82 + c.r * 0.9;
        if (dx * dx + dy * dy < rr * rr) {
          state.rays.splice(i, 1);
          events.value |= damagePlayer(c.x, c.y);
        } else grazeCheck(c, events);
      }
    }
    for (let i = state.glimmers.length - 1; i >= 0; i -= 1) {
      const g = state.glimmers[i];
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      g.pulse += dt * 8;
      if (g.x < -60 || g.x > WORLD.width + 60 || g.y < -60 || g.y > WORLD.height + 60) {
        state.glimmers.splice(i, 1);
        continue;
      }
      if (player.alive && player.invuln <= 0 && player.dashTimer <= 0) {
        const dx = player.x - g.x;
        const dy = player.y - g.y;
        const rr = player.r * 0.82 + g.r * 0.9;
        if (dx * dx + dy * dy < rr * rr) {
          state.glimmers.splice(i, 1);
          events.value |= damagePlayer(g.x, g.y);
        }
      }
    }
    // Drift jellies: slow bells that sting on contact and never die from it.
    for (const jelly of state.jellies) {
      jelly.pulse += dt * 4;
      jelly.flash = Math.max(0, jelly.flash - dt);
      if (player.alive) {
        const dx = player.x - jelly.x;
        const dy = player.y - jelly.y;
        const d = Math.hypot(dx, dy) || 1;
        const speed = JELLY.speed[jelly.size];
        jelly.vx += (dx / d) * speed * 0.55 * dt;
        jelly.vy += (dy / d) * speed * 0.55 * dt;
        const wobble = Math.sin(jelly.pulse * 0.7 + jelly.wobble) * 26;
        jelly.vx += (-dy / d) * wobble * dt;
        jelly.vy += (dx / d) * wobble * dt;
        const v = Math.hypot(jelly.vx, jelly.vy);
        if (v > speed) { jelly.vx = (jelly.vx / v) * speed; jelly.vy = (jelly.vy / v) * speed; }
      }
      jelly.x += jelly.vx * dt;
      jelly.y += jelly.vy * dt;
      jelly.x = Math.max(jelly.r, Math.min(WORLD.width - jelly.r, jelly.x));
      jelly.y = Math.max(jelly.r, Math.min(WORLD.height - jelly.r, jelly.y));
      if (player.alive && player.invuln <= 0 && player.dashTimer <= 0) {
        const dx = player.x - jelly.x;
        const dy = player.y - jelly.y;
        const rr = player.r * 0.82 + jelly.r * 0.9;
        if (dx * dx + dy * dy < rr * rr) events.value |= damagePlayer(jelly.x, jelly.y);
        else grazeCheck(jelly, events);
      }
    }
    // The Angler King: hunt, charge, and mind its eels.
    const boss = state.boss;
    if (boss) {
      stepBoss(boss, player, dt, {
        random,
        addParticles,
        addRing,
        addFloat,
        spawnEel: (x, y) => {
          const alive = state.eels.filter((e) => e.bossBorn).length;
          if (alive >= BOSS.maxEels) return;
          state.eels.push({
            x, y, vx: 0, vy: 0, r: EEL.radius, hp: EEL.hp, pulse: 0, grazed: false, bossBorn: true,
          });
        },
      });
      if (player.alive && player.invuln <= 0 && player.dashTimer <= 0) {
        const dx = player.x - boss.x;
        const dy = player.y - boss.y;
        const rr = player.r * 0.82 + boss.r * 0.9;
        if (dx * dx + dy * dy < rr * rr) {
          events.value |= damagePlayer(boss.x, boss.y);
          // The King does not die from the bump: shove it back instead.
          const d = Math.hypot(dx, dy) || 1;
          boss.vx -= (dx / d) * 260;
          boss.vy -= (dy / d) * 260;
        } else grazeCheck(boss, events);
      }
    }
  }

  function stepPowerups(dt, events) {
    const player = state.player;
    for (let i = state.powerups.length - 1; i >= 0; i -= 1) {
      const orb = state.powerups[i];
      orb.life -= dt;
      orb.pulse += dt * 5;
      if (player.alive) {
        const dx = player.x - orb.x;
        const dy = player.y - orb.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < PLAYER.magnetRadius) {
          const pull = 620 * (1 - d / PLAYER.magnetRadius) + 120;
          orb.vx += (dx / d) * pull * dt;
          orb.vy += (dy / d) * pull * dt;
        }
      }
      orb.vx *= Math.exp(-1.2 * dt);
      orb.vy *= Math.exp(-1.2 * dt);
      orb.x += orb.vx * dt;
      orb.y += orb.vy * dt;
      if (orb.life <= 0) { state.powerups.splice(i, 1); continue; }
      if (player.alive) {
        const dx = player.x - orb.x;
        const dy = player.y - orb.y;
        const rr = PLAYER.collectRadius;
        if (dx * dx + dy * dy < rr * rr) {
          if (orb.power === 'triple') {
            player.tripleTimer = POWERUP.tripleDuration;
            addFloat(player.x, player.y - 34, 'TRIPLE HARPOON!', '#ffd166', 20);
          } else {
            player.shield = true;
            addFloat(player.x, player.y - 34, 'AEGIS UP!', '#7ab8ff', 20);
          }
          addParticles(orb.x, orb.y, 12, orb.power === 'triple' ? '#ffd166' : '#7ab8ff', 220, 0.5, 3);
          state.powerups.splice(i, 1);
          events.value |= EVENT_POWERUP;
        }
      }
    }
  }

  function stepPearls(dt, events) {
    const player = state.player;
    for (let i = state.pearls.length - 1; i >= 0; i -= 1) {
      const pearl = state.pearls[i];
      pearl.life -= dt;
      pearl.pulse += dt * 5;
      if (player.alive) {
        const dx = player.x - pearl.x;
        const dy = player.y - pearl.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < PLAYER.magnetRadius) {
          const pull = 620 * (1 - d / PLAYER.magnetRadius) + 120;
          pearl.vx += (dx / d) * pull * dt;
          pearl.vy += (dy / d) * pull * dt;
        }
      }
      pearl.vx *= Math.exp(-1.2 * dt);
      pearl.vy *= Math.exp(-1.2 * dt);
      pearl.x += pearl.vx * dt;
      pearl.y += pearl.vy * dt;
      if (pearl.life <= 0) { state.pearls.splice(i, 1); continue; }
      if (player.alive) {
        const dx = player.x - pearl.x;
        const dy = player.y - pearl.y;
        const rr = PLAYER.collectRadius;
        if (dx * dx + dy * dy < rr * rr) {
          state.pearlsGot += 1;
          state.combo += 1;
          state.comboTimer = COMBO_WINDOW;
          state.mult = 1 + Math.min(Math.floor(state.combo / 4), MAX_COMBO_MULT - 1);
          const gained = PEARL.value * state.mult;
          state.score += gained;
          if (gained >= 20) addFloat(pearl.x, pearl.y - 14, `+${gained}`, '#b8fff0', 16);
          if (state.combo > 0 && state.combo % 8 === 0) {
            addFloat(player.x, player.y - 34, `COMBO x${state.mult}`, '#ffd166', 22);
          }
          // Twenty pearls chained without a break: the harpoon gun overdrives.
          if (state.combo >= OVERDRIVE.comboNeeded && player.overdriveTimer <= 0) {
            player.overdriveTimer = OVERDRIVE.duration;
            addFloat(player.x, player.y - 56, 'OVERDRIVE!', '#ff9f43', 24);
            events.value |= EVENT_OVERDRIVE;
          }
          addParticles(pearl.x, pearl.y, 8, '#b8fff0', 180, 0.45, 3);
          state.pearls.splice(i, 1);
          events.value |= EVENT_PICKUP;
        }
      }
    }
  }

  function stepParticles(dt) {
    for (let i = state.parts.length - 1; i >= 0; i -= 1) {
      const p = state.parts[i];
      p.life -= dt;
      if (p.life <= 0) { state.parts.splice(i, 1); continue; }
      if (!p.ring && !p.after) {
        const decay = Math.exp(-(p.drag ?? 2) * dt);
        p.vx *= decay;
        p.vy *= decay;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
    }
    for (let i = state.floats.length - 1; i >= 0; i -= 1) {
      const f = state.floats[i];
      f.life -= dt;
      f.y -= 40 * dt;
      if (f.life <= 0) state.floats.splice(i, 1);
    }
  }

  function stepWaves(dt, events) {
    if (state.waveState === 'intro') {
      state.waveTimer -= dt;
      if (state.waveTimer <= 0) startWave(1);
      return;
    }
    if (state.waveState === 'clear') {
      state.waveTimer -= dt;
      if (state.waveTimer <= 0) {
        startWave(state.wave + 1);
        events.value |= EVENT_WAVE;
      }
      return;
    }
    // Fight: trickle the wave's creatures in, then wait for the trench to clear.
    const left = state.spawnLeft;
    // The Angler King rises a second into its wave.
    if (WAVE.bossWave(state.wave) && !state.boss && state.bossTimer > 0) {
      state.bossTimer -= dt;
      if (state.bossTimer <= 0) {
        state.boss = makeBoss(random);
        events.value |= EVENT_BOSS;
      }
    }
    if (left.shards + left.eels + left.rays + left.glimmers + left.jellies > 0) {
      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0) {
        state.spawnTimer = WAVE.spawnInterval(state.wave) * phaseForWave(state.wave).spawn;
        const player = state.player;
        const phase = phaseForWave(state.wave);
        if (left.shards > 0) {
          left.shards -= 1;
          const at = edgeSpawn(random, player);
          const size = pick(random, [3, 3, 2, 2, 1]);
          state.shards.push(makeShard(random, size, at.x, at.y, phase.shardSpeed));
          // Shards drift in clusters: a second one sometimes joins the first,
          // so the trench stays crowded and the frame stays busy.
          if (left.shards > 0 && random() < 0.55) {
            left.shards -= 1;
            state.shards.push(makeShard(random, size, at.x + range(random, -70, 70), at.y + range(random, -70, 70), phase.shardSpeed));
          }
          if (left.shards > 0 && random() < 0.2) {
            left.shards -= 1;
            state.shards.push(makeShard(random, size, at.x + range(random, -110, 110), at.y + range(random, -110, 110), phase.shardSpeed));
          }
        } else if (left.jellies > 0) {
          left.jellies -= 1;
          const at = edgeSpawn(random, player);
          state.jellies.push(makeJelly(random, 'big', at.x, at.y));
        } else if (left.eels > 0) {
          left.eels -= 1;
          const at = edgeSpawn(random, player);
          state.eels.push({
            x: at.x, y: at.y, vx: 0, vy: 0, r: EEL.radius, hp: EEL.hp, pulse: 0, grazed: false,
          });
        } else if (left.rays > 0) {
          left.rays -= 1;
          const fromLeft = random() < 0.5;
          const y = range(random, 100, WORLD.height - 100);
          const x = fromLeft ? -40 : WORLD.width + 40;
          const targetY = range(random, 60, WORLD.height - 60);
          const heading = Math.atan2(targetY - y, (fromLeft ? WORLD.width : 0) - x);
          state.rays.push({
            x, y,
            vx: Math.cos(heading) * RAY.speed,
            vy: Math.sin(heading) * RAY.speed,
            r: RAY.radius, hp: RAY.hp, warn: RAY.warnTime,
            warnX: x, warnY: y, warnHeading: heading, trailTimer: 0, grazed: false,
          });
          addFloat(x < 0 ? 90 : WORLD.width - 90, y, 'TORPEDO RAY INCOMING', '#ff9f43', 16);
        } else if (left.glimmers > 0) {
          left.glimmers -= 1;
          const fromLeft = random() < 0.5;
          const y = range(random, 120, WORLD.height - 120);
          const x = fromLeft ? -40 : WORLD.width + 40;
          const dir = fromLeft ? 1 : -1;
          state.glimmers.push({
            x, y,
            vx: dir * GLIMMER.speed,
            vy: range(random, -60, 60),
            r: GLIMMER.radius, pulse: 0,
          });
          addFloat(WORLD.width / 2, 120, 'A GLIMMERFISH DARTS BY — 500!', '#ffd94d', 18);
        }
      }
      return;
    }
    if (state.shards.length === 0 && state.eels.length === 0 && state.rays.length === 0 && state.glimmers.length === 0 && state.jellies.length === 0 && !state.boss) {
      const bonus = WAVE.clearBonus(state.wave);
      state.score += bonus;
      state.waveState = 'clear';
      state.waveTimer = WAVE.breather;
      state.banner = `WAVE ${state.wave} CLEAR  +${bonus}`;
      state.bannerTimer = WAVE.breather;
      // A breather gift: a shield when the player has none.
      if (state.player.alive && !state.player.shield && state.wave % 2 === 0) {
        state.player.shield = true;
        addFloat(state.player.x, state.player.y - 34, 'SHIELD UP', '#7ab8ff', 18);
      }
      events.value |= EVENT_CLEAR;
    }
  }

  function step(dt, ctrl) {
    const events = { value: 0 };
    state.time += dt;
    state.trauma = Math.max(0, state.trauma - dt * 1.6);
    state.flash = Math.max(0, state.flash - dt * 1.8);
    if (state.hitStop > 0) {
      state.hitStop -= dt;
      return events.value;
    }
    if (state.bannerTimer > 0) state.bannerTimer -= dt;
    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) {
        state.combo = 0;
        state.mult = 1;
      }
    }
    if (ctrl) {
      stepPlayer(dt, ctrl, events);
      stepBullets(dt);
      stepCombat(dt, events);
      stepEnemies(dt, events);
      stepPearls(dt, events);
      stepPowerups(dt, events);
      stepWaves(dt, events);
    } else {
      // Attract mode behind the title screen: shards drift, nothing hunts.
      for (const shard of state.shards) {
        shard.x += shard.vx * dt;
        shard.y += shard.vy * dt;
        shard.rot += shard.vr * dt;
        if (shard.x < -shard.r - 20) shard.x = WORLD.width + shard.r + 10;
        if (shard.x > WORLD.width + shard.r + 20) shard.x = -shard.r - 10;
        if (shard.y < -shard.r - 20) shard.y = WORLD.height + shard.r + 10;
        if (shard.y > WORLD.height + shard.r + 20) shard.y = -shard.r - 10;
      }
      // The title screen's eel and glimmerfish cross the frame too.
      for (const eel of state.eels) {
        eel.x += eel.vx * dt;
        eel.y += eel.vy * dt;
        eel.pulse += dt * 6;
        if (eel.x < -80) eel.x = WORLD.width + 60;
        if (eel.x > WORLD.width + 80) eel.x = -60;
      }
      for (const g of state.glimmers) {
        g.x += g.vx * dt;
        g.y += g.vy * dt;
        g.pulse += dt * 8;
        if (g.x < -80) g.x = WORLD.width + 60;
        if (g.x > WORLD.width + 80) g.x = -60;
      }
    }
    stepParticles(dt);
    return events.value;
  }

  reset();

  return { state, reset, step, startWave };
}
