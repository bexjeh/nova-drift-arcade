// The Angler King: the boss that guards every 5th wave. One big anglerfish
// with a glowing lure, slow to turn, that telegraphs a charge, streaks across
// the trench, and spawns hunter eels while it lives. Thirty harpoons sink it
// for 2,000 points and a burst of pearls. The world drives it through
// makeBoss / stepBoss and draws it with drawBoss; nothing here touches the
// DOM or the canvas directly except through the ctx it is handed.

import { BOSS, WORLD } from './config.js';
import { range } from './random.js';

const TWO_PI = Math.PI * 2;

/** A fresh Angler King, entering from the top of the trench. */
export function makeBoss(random) {
  void random;
  return {
    kind: 'boss',
    x: WORLD.width / 2,
    y: 200,
    vx: 0,
    vy: 0,
    r: BOSS.radius,
    hp: BOSS.hp,
    maxHp: BOSS.hp,
    state: 'enter',
    timer: 1.0,
    chargeX: 0,
    chargeY: 0,
    eelTimer: BOSS.eelEvery,
    lure: 0,
    flash: 0,
    grazed: false,
  };
}

/**
 * Advance the boss one fixed step. `hooks` is the world's toolbox: damage the
 * player, spawn an eel, throw particles, draw a ring, float text. Returns 0;
 * the world reads the boss's state and the hooks' results itself.
 */
export function stepBoss(boss, player, dt, hooks) {
  boss.lure += dt * 5;
  boss.flash = Math.max(0, boss.flash - dt);
  boss.eelTimer -= dt;
  if (boss.eelTimer <= 0) {
    boss.eelTimer = BOSS.eelEvery;
    hooks.spawnEel(boss.x + range(hooks.random, -50, 50), boss.y + range(hooks.random, -30, 30));
  }

  if (boss.state === 'enter') {
    boss.vy += 140 * dt;
    boss.timer -= dt;
    if (boss.timer <= 0) {
      boss.state = 'chase';
      boss.timer = BOSS.chargeEvery;
    }
  } else if (boss.state === 'chase') {
    const dx = player.x - boss.x;
    const dy = player.y - boss.y;
    const d = Math.hypot(dx, dy) || 1;
    boss.vx += (dx / d) * 170 * dt;
    boss.vy += (dy / d) * 170 * dt;
    const speed = Math.hypot(boss.vx, boss.vy);
    if (speed > BOSS.chaseSpeed) {
      boss.vx = (boss.vx / speed) * BOSS.chaseSpeed;
      boss.vy = (boss.vy / speed) * BOSS.chaseSpeed;
    }
    boss.timer -= dt;
    if (boss.timer <= 0 && player.alive) {
      boss.state = 'telegraph';
      boss.timer = BOSS.telegraphTime;
      boss.chargeX = player.x;
      boss.chargeY = player.y;
      hooks.addFloat(boss.x, boss.y - boss.r - 16, 'THE ANGLER KING CHARGES!', '#ff5d5d', 18);
    }
  } else if (boss.state === 'telegraph') {
    // Track the player until the last moment, so the charge is a real threat.
    boss.chargeX = player.x;
    boss.chargeY = player.y;
    boss.vx *= Math.exp(-3 * dt);
    boss.vy *= Math.exp(-3 * dt);
    boss.timer -= dt;
    if (boss.timer <= 0) {
      const dx = boss.chargeX - boss.x;
      const dy = boss.chargeY - boss.y;
      const d = Math.hypot(dx, dy) || 1;
      boss.vx = (dx / d) * BOSS.chargeSpeed;
      boss.vy = (dy / d) * BOSS.chargeSpeed;
      boss.state = 'charge';
      boss.timer = BOSS.chargeTime;
      hooks.addParticles(boss.x, boss.y, 14, '#ff9f43', 260, 0.5, 4);
    }
  } else if (boss.state === 'charge') {
    boss.timer -= dt;
    if (boss.timer <= 0) {
      boss.state = 'recover';
      boss.timer = BOSS.recoverTime;
    }
  } else {
    boss.vx *= Math.exp(-2.5 * dt);
    boss.vy *= Math.exp(-2.5 * dt);
    boss.timer -= dt;
    if (boss.timer <= 0) {
      boss.state = 'chase';
      boss.timer = BOSS.chargeEvery;
    }
  }

  boss.x += boss.vx * dt;
  boss.y += boss.vy * dt;
  boss.x = Math.max(boss.r * 0.6, Math.min(WORLD.width - boss.r * 0.6, boss.x));
  boss.y = Math.max(boss.r * 0.6, Math.min(WORLD.height - boss.r * 0.6, boss.y));
}

/** The boss, nose along its motion: a huge jaw, a glowing lure, a red eye. */
export function drawBoss(ctx, boss, time) {
  const heading = Math.atan2(boss.vy, boss.vx);
  const telegraphing = boss.state === 'telegraph';
  const blink = telegraphing && Math.floor(time * 10) % 2 === 0;
  ctx.save();
  ctx.translate(boss.x, boss.y);
  if (telegraphing) {
    // The charge line: where the King is about to streak.
    ctx.save();
    ctx.rotate(Math.atan2(boss.chargeY - boss.y, boss.chargeX - boss.x));
    ctx.strokeStyle = blink ? 'rgba(255, 93, 93, 0.9)' : 'rgba(255, 93, 93, 0.35)';
    ctx.lineWidth = 3;
    ctx.setLineDash([14, 10]);
    ctx.beginPath();
    ctx.moveTo(boss.r, 0);
    ctx.lineTo(900, 0);
    ctx.stroke();
    ctx.restore();
  }
  ctx.rotate(heading);
  // Tail fin.
  ctx.fillStyle = '#2a1e4a';
  ctx.beginPath();
  ctx.moveTo(-boss.r * 0.8, 0);
  ctx.lineTo(-boss.r * 1.35, -boss.r * 0.55);
  ctx.lineTo(-boss.r * 1.15, 0);
  ctx.lineTo(-boss.r * 1.35, boss.r * 0.55);
  ctx.closePath();
  ctx.fill();
  // Body: a dark bulk with a paler belly. A hit flashes it pale lavender,
  // never white: the shape must stay readable in a still frame.
  ctx.fillStyle = boss.flash > 0 ? '#b8aee8' : '#3a2a5e';
  ctx.beginPath();
  ctx.ellipse(0, 0, boss.r * 1.05, boss.r * 0.72, 0, 0, TWO_PI);
  ctx.fill();
  ctx.fillStyle = boss.flash > 0 ? '#d8d2f5' : '#6b4fa8';
  ctx.beginPath();
  ctx.ellipse(boss.r * 0.1, boss.r * 0.28, boss.r * 0.8, boss.r * 0.38, 0, 0, TWO_PI);
  ctx.fill();
  // Dorsal spikes.
  ctx.fillStyle = '#2a1e4a';
  for (let i = 0; i < 3; i += 1) {
    const sx = -boss.r * 0.4 + i * boss.r * 0.35;
    ctx.beginPath();
    ctx.moveTo(sx - 8, -boss.r * 0.55);
    ctx.lineTo(sx, -boss.r * 0.95);
    ctx.lineTo(sx + 8, -boss.r * 0.55);
    ctx.closePath();
    ctx.fill();
  }
  // The jaw: a wide mouth with teeth, open while it charges.
  const jawOpen = boss.state === 'charge' ? 0.5 : 0.22;
  ctx.fillStyle = '#1a0f2e';
  ctx.beginPath();
  ctx.moveTo(boss.r * 0.95, -boss.r * 0.1);
  ctx.quadraticCurveTo(boss.r * 0.4, boss.r * jawOpen, -boss.r * 0.1, boss.r * 0.42);
  ctx.quadraticCurveTo(boss.r * 0.5, boss.r * 0.12, boss.r * 0.95, -boss.r * 0.1);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 5; i += 1) {
    const tx = boss.r * 0.85 - i * boss.r * 0.18;
    const ty = -boss.r * 0.06 + i * boss.r * 0.07;
    ctx.beginPath();
    ctx.moveTo(tx - 5, ty);
    ctx.lineTo(tx, ty + 12);
    ctx.lineTo(tx + 5, ty);
    ctx.closePath();
    ctx.fill();
  }
  // The eye: red, and it watches the sub.
  ctx.fillStyle = '#ff5d5d';
  ctx.beginPath();
  ctx.arc(boss.r * 0.45, -boss.r * 0.3, 9, 0, TWO_PI);
  ctx.fill();
  ctx.fillStyle = '#2a0505';
  ctx.beginPath();
  ctx.arc(boss.r * 0.47, -boss.r * 0.3, 4, 0, TWO_PI);
  ctx.fill();
  // The lure: a stalk from the brow ending in a pulsing golden light.
  const lurePulse = 1 + Math.sin(boss.lure) * 0.25;
  ctx.strokeStyle = '#6b4fa8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(boss.r * 0.35, -boss.r * 0.55);
  ctx.quadraticCurveTo(boss.r * 0.7, -boss.r * 1.1, boss.r * 0.95, -boss.r * 0.95);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 224, 102, 0.3)';
  ctx.beginPath();
  ctx.arc(boss.r * 0.95, -boss.r * 0.95, 16 * lurePulse, 0, TWO_PI);
  ctx.fill();
  ctx.fillStyle = '#ffe066';
  ctx.beginPath();
  ctx.arc(boss.r * 0.95, -boss.r * 0.95, 8 * lurePulse, 0, TWO_PI);
  ctx.fill();
  ctx.restore();
}
