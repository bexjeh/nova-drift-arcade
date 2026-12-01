// The whole simulation: the ship, rocks, seekers, comets, cores, bullets and
// particles, in one fixed-step world. Nothing here touches the DOM or the
// canvas; the renderer reads `state` and the audio hooks live on `events`.
//
// Scoring pays for risk: cores are worth more the longer the pickup chain
// runs, and diving into a rock cluster to grab them is where the points are.

import { COMBO_WINDOW, COMET, CORE, LIVES, MAX_COMBO_MULT, PLAYER, POOL, ROCK, SEEKER, STEP, WAVE, WORLD } from './config.js';
import { angle, int, pick, range } from './random.js';

export const EVENT_HIT = 1;
export const EVENT_OVER = 2;
export const EVENT_WAVE = 4;
export const EVENT_CLEAR = 8;
export const EVENT_PICKUP = 16;
export const EVENT_SHOOT = 32;
export const EVENT_BOOM = 64;
export const EVENT_DASH = 128;

const TWO_PI = Math.PI * 2;

function makeRock(random, size, x, y) {
  const speed = ROCK.speed[size] * range(random, 0.7, 1.3);
  const heading = angle(random);
  const points = [];
  const bumps = 9;
  for (let i = 0; i < bumps; i += 1) points.push(range(random, 0.72, 1.08));
  return {
    kind: 'rock',
    size,
    x, y,
    vx: Math.cos(heading) * speed,
    vy: Math.sin(heading) * speed,
    r: ROCK.radius[size],
    hp: ROCK.hp[size],
    rot: angle(random),
    vr: range(random, -1.4, 1.4),
    points,
    flash: 0,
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
    spawnLeft: { rocks: 0, seekers: 0, comets: 0 },
    spawnTimer: 0,
    banner: '',
    bannerTimer: 0,
    trauma: 0,
    flash: 0,
    hitStop: 0,
    kills: 0,
    coresGot: 0,
    player: null,
    bullets: [],
    rocks: [],
    seekers: [],
    comets: [],
    cores: [],
    parts: [],
    floats: [],
    stars: [],
  };

  // The starfield is fixed for the world's seed, so staged screenshots repeat.
  for (let i = 0; i < 150; i += 1) {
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
    if (state.floats.length >= POOL.floaters) state.floats.shift();
    state.floats.push({ x, y, text, color, life: 1.1, maxLife: 1.1, size: size ?? 18 });
  }

  function addScore(x, y, base) {
    const gained = base * state.mult;
    state.score += gained;
    addFloat(x, y, `+${gained}`, '#ffe066', 17);
  }

  function spawnCore(x, y) {
    state.cores.push({
      x, y,
      vx: range(random, -40, 40),
      vy: range(random, -40, 40),
      r: CORE.radius,
      life: CORE.life,
      pulse: range(random, 0, TWO_PI),
    });
  }

  function explodeRock(rock) {
    addParticles(rock.x, rock.y, 10 + rock.size * 6, '#e8c9a0', 260, 0.7, 4);
    addParticles(rock.x, rock.y, 6, '#ff9f43', 180, 0.5, 3);
    addRing(rock.x, rock.y, 'rgba(255, 200, 120, 0.8)', rock.r + 18);
    state.trauma = Math.min(1, state.trauma + 0.12 + rock.size * 0.05);
    state.hitStop = Math.max(state.hitStop, 0.035);
    if (rock.size > 1) {
      for (let i = 0; i < 2; i += 1) {
        const child = makeRock(random, rock.size - 1, rock.x + range(random, -12, 12), rock.y + range(random, -12, 12));
        const heading = angle(random);
        child.vx = Math.cos(heading) * ROCK.speed[rock.size - 1] * range(random, 1, 1.4);
        child.vy = Math.sin(heading) * ROCK.speed[rock.size - 1] * range(random, 1, 1.4);
        state.rocks.push(child);
      }
    }
    if (random() < (rock.size === 3 ? 0.9 : rock.size === 2 ? 0.55 : 0.3)) spawnCore(rock.x, rock.y);
  }

  function killSeeker(seeker) {
    addParticles(seeker.x, seeker.y, 22, '#ff5d7a', 300, 0.8, 4);
    addParticles(seeker.x, seeker.y, 8, '#ffd166', 200, 0.5, 3);
    addRing(seeker.x, seeker.y, 'rgba(255, 93, 122, 0.8)', 52);
    state.trauma = Math.min(1, state.trauma + 0.2);
    state.hitStop = Math.max(state.hitStop, 0.04);
    if (random() < 0.5) spawnCore(seeker.x, seeker.y);
  }

  function startWave(wave) {
    state.wave = wave;
    state.waveState = 'fight';
    state.spawnLeft = { rocks: WAVE.rocks(wave), seekers: WAVE.seekers(wave), comets: WAVE.comets(wave) };
    state.spawnTimer = 0.4;
    state.banner = `WAVE ${wave}`;
    state.bannerTimer = 1.6;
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
    state.banner = 'WAVE 1';
    state.bannerTimer = 1.6;
    state.trauma = 0;
    state.flash = 0;
    state.hitStop = 0;
    state.kills = 0;
    state.coresGot = 0;
    state.bullets.length = 0;
    state.rocks.length = 0;
    state.seekers.length = 0;
    state.comets.length = 0;
    state.cores.length = 0;
    state.parts.length = 0;
    state.floats.length = 0;
    resetPlayer();
    // A few drifting rocks so the title screen already feels alive.
    for (let i = 0; i < 6; i += 1) {
      state.rocks.push(makeRock(random, int(random, 1, 3), range(random, 80, WORLD.width - 80), range(random, 80, WORLD.height - 80)));
    }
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
    addParticles(player.x, player.y, 40, '#5df2ff', 380, 0.9, 5);
    addParticles(player.x, player.y, 20, '#ff5d5d', 300, 0.8, 4);
    addRing(player.x, player.y, 'rgba(255, 93, 93, 0.9)', 90);
    // Knock the ship away from what hit it, so the death always reads.
    const dx = player.x - sourceX;
    const dy = player.y - sourceY;
    const d = Math.hypot(dx, dy) || 1;
    player.vx = (dx / d) * 420;
    player.vy = (dy / d) * 420;
    if (state.lives <= 0) {
      player.alive = false;
      addParticles(player.x, player.y, 60, '#5df2ff', 460, 1.2, 5);
      addParticles(player.x, player.y, 30, '#ffffff', 300, 0.8, 3);
      addRing(player.x, player.y, 'rgba(93, 242, 255, 0.9)', 130);
      return EVENT_HIT | EVENT_OVER;
    }
    return EVENT_HIT;
  }

  function stepPlayer(dt, ctrl, events) {
    const player = state.player;
    if (!player.alive) return;
    player.fireTimer -= dt;
    player.dashCooldown -= dt;
    player.invuln -= dt;
    player.overdriveTimer -= dt;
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
            life: 0.3, maxLife: 0.3, size: player.r, color: '#5df2ff',
            ring: false, drag: 0, after: true, angle: player.angle,
          });
        }
      }
    }

    player.x += player.vx * dt;
    player.y += player.vy * dt;
    // Soft walls: the ship bounces gently instead of stopping dead.
    if (player.x < player.r) { player.x = player.r; player.vx = Math.abs(player.vx) * 0.5; }
    if (player.x > WORLD.width - player.r) { player.x = WORLD.width - player.r; player.vx = -Math.abs(player.vx) * 0.5; }
    if (player.y < player.r) { player.y = player.r; player.vy = Math.abs(player.vy) * 0.5; }
    if (player.y > WORLD.height - player.r) { player.y = WORLD.height - player.r; player.vy = -Math.abs(player.vy) * 0.5; }

    // Engine trail while thrusting.
    if (moving && random() < 0.85) {
      const backX = player.x - Math.cos(player.angle) * (player.r + 4);
      const backY = player.y - Math.sin(player.angle) * (player.r + 4);
      if (state.parts.length < POOL.particles) {
        state.parts.push({
          x: backX + range(random, -3, 3), y: backY + range(random, -3, 3),
          vx: -player.vx * 0.12 + range(random, -30, 30),
          vy: -player.vy * 0.12 + range(random, -30, 30),
          life: range(random, 0.25, 0.45), maxLife: 0.45,
          size: range(random, 2, 4.5), color: pick(random, ['#5df2ff', '#ffd166', '#7ab8ff']),
          ring: false, drag: 1.5,
        });
      }
    }

    if (ctrl.fire && player.fireTimer <= 0 && state.bullets.length < POOL.bullets) {
      player.fireTimer = player.overdriveTimer > 0 ? PLAYER.overdriveInterval : PLAYER.fireInterval;
      const spread = range(random, -0.045, 0.045);
      const a = player.angle + spread;
      state.bullets.push({
        x: player.x + Math.cos(a) * (player.r + 8),
        y: player.y + Math.sin(a) * (player.r + 8),
        vx: Math.cos(a) * PLAYER.bulletSpeed + player.vx * 0.35,
        vy: Math.sin(a) * PLAYER.bulletSpeed + player.vy * 0.35,
        life: PLAYER.bulletLife,
        r: 4,
      });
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

  function hitRock(bullet, rock, events) {
    rock.hp -= 1;
    rock.flash = 0.12;
    addParticles(bullet.x, bullet.y, 5, '#e8c9a0', 200, 0.35, 3);
    if (rock.hp > 0) return;
    state.kills += 1;
    addScore(rock.x, rock.y, ROCK.score[rock.size]);
    explodeRock(rock);
    events.value |= EVENT_BOOM;
  }

  function stepCombat(dt, events) {
    // Bullets against rocks, seekers and comets.
    for (let i = state.bullets.length - 1; i >= 0; i -= 1) {
      const b = state.bullets[i];
      let spent = false;
      for (let j = state.rocks.length - 1; j >= 0; j -= 1) {
        const rock = state.rocks[j];
        const dx = b.x - rock.x;
        const dy = b.y - rock.y;
        const rr = rock.r + b.r;
        if (dx * dx + dy * dy < rr * rr) {
          const wasAlive = rock.hp > 1;
          hitRock(b, rock, events);
          if (!wasAlive) state.rocks.splice(j, 1);
          spent = true;
          break;
        }
      }
      if (spent) { state.bullets.splice(i, 1); continue; }
      for (let j = state.seekers.length - 1; j >= 0; j -= 1) {
        const s = state.seekers[j];
        const dx = b.x - s.x;
        const dy = b.y - s.y;
        const rr = s.r + b.r;
        if (dx * dx + dy * dy < rr * rr) {
          s.hp -= 1;
          addParticles(b.x, b.y, 5, '#ff5d7a', 200, 0.35, 3);
          if (s.hp <= 0) {
            state.kills += 1;
            addScore(s.x, s.y, SEEKER.score);
            killSeeker(s);
            state.seekers.splice(j, 1);
            events.value |= EVENT_BOOM;
          }
          spent = true;
          break;
        }
      }
      if (spent) { state.bullets.splice(i, 1); continue; }
      for (let j = state.comets.length - 1; j >= 0; j -= 1) {
        const c = state.comets[j];
        if (c.warn > 0) continue;
        const dx = b.x - c.x;
        const dy = b.y - c.y;
        const rr = c.r + b.r;
        if (dx * dx + dy * dy < rr * rr) {
          c.hp -= 1;
          addParticles(b.x, b.y, 5, '#ff9f43', 220, 0.35, 3);
          if (c.hp <= 0) {
            state.kills += 1;
            addScore(c.x, c.y, COMET.score);
            addParticles(c.x, c.y, 26, '#ff9f43', 320, 0.8, 4);
            addRing(c.x, c.y, 'rgba(255, 159, 67, 0.9)', 70);
            state.comets.splice(j, 1);
            events.value |= EVENT_BOOM;
          }
          spent = true;
          break;
        }
      }
      if (spent) state.bullets.splice(i, 1);
    }
  }

  function stepEnemies(dt, events) {
    const player = state.player;
    for (const rock of state.rocks) {
      rock.x += rock.vx * dt;
      rock.y += rock.vy * dt;
      rock.rot += rock.vr * dt;
      rock.flash = Math.max(0, rock.flash - dt);
      if (rock.x < -rock.r - 20) rock.x = WORLD.width + rock.r + 10;
      if (rock.x > WORLD.width + rock.r + 20) rock.x = -rock.r - 10;
      if (rock.y < -rock.r - 20) rock.y = WORLD.height + rock.r + 10;
      if (rock.y > WORLD.height + rock.r + 20) rock.y = -rock.r - 10;
      if (player.alive && player.invuln <= 0 && player.dashTimer <= 0) {
        const dx = player.x - rock.x;
        const dy = player.y - rock.y;
        const rr = player.r * 0.82 + rock.r * 0.9;
        if (dx * dx + dy * dy < rr * rr) events.value |= damagePlayer(rock.x, rock.y);
      }
    }
    for (let i = state.seekers.length - 1; i >= 0; i -= 1) {
      const s = state.seekers[i];
      s.pulse += dt * 6;
      if (player.alive) {
        const dx = player.x - s.x;
        const dy = player.y - s.y;
        const d = Math.hypot(dx, dy) || 1;
        s.vx += (dx / d) * SEEKER.accel * dt;
        s.vy += (dy / d) * SEEKER.accel * dt;
        const speed = Math.hypot(s.vx, s.vy);
        const max = SEEKER.maxSpeed + state.wave * 6;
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
          state.seekers.splice(i, 1);
          addParticles(s.x, s.y, 22, '#ff5d7a', 300, 0.8, 4);
          events.value |= damagePlayer(s.x, s.y);
        }
      }
    }
    for (let i = state.comets.length - 1; i >= 0; i -= 1) {
      const c = state.comets[i];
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
        state.comets.splice(i, 1);
        continue;
      }
      if (player.alive && player.invuln <= 0 && player.dashTimer <= 0) {
        const dx = player.x - c.x;
        const dy = player.y - c.y;
        const rr = player.r * 0.82 + c.r * 0.9;
        if (dx * dx + dy * dy < rr * rr) {
          state.comets.splice(i, 1);
          events.value |= damagePlayer(c.x, c.y);
        }
      }
    }
  }

  function stepCores(dt, events) {
    const player = state.player;
    for (let i = state.cores.length - 1; i >= 0; i -= 1) {
      const core = state.cores[i];
      core.life -= dt;
      core.pulse += dt * 5;
      if (player.alive) {
        const dx = player.x - core.x;
        const dy = player.y - core.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < PLAYER.magnetRadius) {
          const pull = 620 * (1 - d / PLAYER.magnetRadius) + 120;
          core.vx += (dx / d) * pull * dt;
          core.vy += (dy / d) * pull * dt;
        }
      }
      core.vx *= Math.exp(-1.2 * dt);
      core.vy *= Math.exp(-1.2 * dt);
      core.x += core.vx * dt;
      core.y += core.vy * dt;
      if (core.life <= 0) { state.cores.splice(i, 1); continue; }
      if (player.alive) {
        const dx = player.x - core.x;
        const dy = player.y - core.y;
        const rr = PLAYER.collectRadius;
        if (dx * dx + dy * dy < rr * rr) {
          state.coresGot += 1;
          state.combo += 1;
          state.comboTimer = COMBO_WINDOW;
          state.mult = 1 + Math.min(Math.floor(state.combo / 4), MAX_COMBO_MULT - 1);
          const gained = CORE.value * state.mult;
          state.score += gained;
          addFloat(core.x, core.y - 14, `+${gained}`, '#7dff9e', 16);
          if (state.combo > 0 && state.combo % 8 === 0) {
            addFloat(player.x, player.y - 34, `COMBO x${state.mult}`, '#ffd166', 22);
          }
          addParticles(core.x, core.y, 8, '#7dff9e', 180, 0.45, 3);
          state.cores.splice(i, 1);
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
      f.y -= 34 * dt;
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
    // Fight: trickle the wave's enemies in, then wait for the field to clear.
    const left = state.spawnLeft;
    if (left.rocks + left.seekers + left.comets > 0) {
      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0) {
        state.spawnTimer = WAVE.spawnInterval(state.wave);
        const player = state.player;
        if (left.rocks > 0) {
          left.rocks -= 1;
          const at = edgeSpawn(random, player);
          state.rocks.push(makeRock(random, pick(random, [3, 3, 2, 2, 1]), at.x, at.y));
        } else if (left.seekers > 0) {
          left.seekers -= 1;
          const at = edgeSpawn(random, player);
          state.seekers.push({
            x: at.x, y: at.y, vx: 0, vy: 0, r: SEEKER.radius, hp: SEEKER.hp, pulse: 0,
          });
        } else if (left.comets > 0) {
          left.comets -= 1;
          const fromLeft = random() < 0.5;
          const y = range(random, 100, WORLD.height - 100);
          const x = fromLeft ? -40 : WORLD.width + 40;
          const targetY = range(random, 60, WORLD.height - 60);
          const heading = Math.atan2(targetY - y, (fromLeft ? WORLD.width : 0) - x);
          state.comets.push({
            x, y,
            vx: Math.cos(heading) * COMET.speed,
            vy: Math.sin(heading) * COMET.speed,
            r: COMET.radius, hp: COMET.hp, warn: COMET.warnTime,
            warnX: x, warnY: y, warnHeading: heading, trailTimer: 0,
          });
          addFloat(x < 0 ? 90 : WORLD.width - 90, y, 'COMET INCOMING', '#ff9f43', 16);
        }
      }
      return;
    }
    if (state.rocks.length === 0 && state.seekers.length === 0 && state.comets.length === 0) {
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
      stepCores(dt, events);
      stepWaves(dt, events);
    } else {
      // Attract mode behind the title screen: rocks drift, nothing hunts.
      for (const rock of state.rocks) {
        rock.x += rock.vx * dt;
        rock.y += rock.vy * dt;
        rock.rot += rock.vr * dt;
        if (rock.x < -rock.r - 20) rock.x = WORLD.width + rock.r + 10;
        if (rock.x > WORLD.width + rock.r + 20) rock.x = -rock.r - 10;
        if (rock.y < -rock.r - 20) rock.y = WORLD.height + rock.r + 10;
        if (rock.y > WORLD.height + rock.r + 20) rock.y = -rock.r - 10;
      }
    }
    stepParticles(dt);
    return events.value;
  }

  reset();

  return { state, reset, step, startWave };
}
