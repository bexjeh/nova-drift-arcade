// The trench's smaller hunters: drift jellies that split when shattered, and
// the power-up orbs that eels and the glimmerfish drop. The world drives
// them through makeJelly / makePowerup and draws them with drawJelly /
// drawPowerup; nothing here touches the DOM or the canvas directly except
// through the ctx it is handed.

import { JELLY, POWERUP } from './config.js';
import { angle, range } from './random.js';

const TWO_PI = Math.PI * 2;

/** A drift jelly: a big bell that splits into two small ones when shattered. */
export function makeJelly(random, size, x, y) {
  return {
    kind: 'jelly',
    size,
    x, y,
    vx: range(random, -20, 20),
    vy: range(random, -20, 20),
    r: JELLY.radius[size],
    hp: JELLY.hp[size],
    pulse: range(random, 0, TWO_PI),
    wobble: angle(random),
    flash: 0,
    grazed: false,
  };
}

/** A power-up orb: 'triple' fires three harpoons at once, 'aegis' is a shield. */
export function makePowerup(random, kind, x, y) {
  return {
    kind: 'powerup',
    power: kind,
    x, y,
    vx: range(random, -30, 30),
    vy: range(random, -30, 30),
    r: POWERUP.radius,
    life: POWERUP.life,
    pulse: range(random, 0, TWO_PI),
  };
}

/** A translucent bell with trailing tentacles, pulsing as it drifts. */
export function drawJelly(ctx, jelly, time) {
  const squash = 1 + Math.sin(jelly.pulse) * 0.12;
  ctx.save();
  ctx.translate(jelly.x, jelly.y);
  ctx.scale(1, squash);
  // Tentacles trail behind the bell.
  ctx.strokeStyle = 'rgba(255, 143, 208, 0.7)';
  ctx.lineWidth = 2;
  for (let i = -2; i <= 2; i += 1) {
    const sway = Math.sin(time * 3 + jelly.wobble + i) * 6;
    ctx.beginPath();
    ctx.moveTo(i * jelly.r * 0.32, jelly.r * 0.3);
    ctx.quadraticCurveTo(i * jelly.r * 0.32 + sway, jelly.r * 0.9, i * jelly.r * 0.32 - sway, jelly.r * 1.5);
    ctx.stroke();
  }
  // The bell: a glowing dome with a bright core.
  ctx.fillStyle = jelly.flash > 0 ? '#ffffff' : 'rgba(255, 143, 208, 0.55)';
  ctx.beginPath();
  ctx.arc(0, 0, jelly.r, Math.PI, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = jelly.flash > 0 ? '#ffffff' : '#ff8fd0';
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.arc(0, -jelly.r * 0.15, jelly.r * 0.45, 0, TWO_PI);
  ctx.fill();
  ctx.globalAlpha = 1;
  // Two dark eyes inside the bell, watching the sub.
  ctx.fillStyle = '#5e1445';
  ctx.beginPath();
  ctx.arc(-jelly.r * 0.3, -jelly.r * 0.2, jelly.r * 0.1, 0, TWO_PI);
  ctx.arc(jelly.r * 0.3, -jelly.r * 0.2, jelly.r * 0.1, 0, TWO_PI);
  ctx.fill();
  ctx.restore();
}

/** A glowing orb with its letter: T for triple harpoons, A for an aegis shield. */
export function drawPowerup(ctx, orb, time) {
  const pulse = 1 + Math.sin(orb.pulse) * 0.2;
  const color = orb.power === 'triple' ? '#ffd166' : '#7ab8ff';
  const letter = orb.power === 'triple' ? 'T' : 'A';
  ctx.save();
  ctx.translate(orb.x, orb.y);
  ctx.scale(pulse, pulse);
  ctx.globalAlpha = Math.min(1, orb.life < 2 ? orb.life / 2 : 1);
  ctx.fillStyle = color;
  ctx.globalAlpha *= 0.25;
  ctx.beginPath();
  ctx.arc(0, 0, orb.r + 10, 0, TWO_PI);
  ctx.fill();
  ctx.globalAlpha = Math.min(1, orb.life < 2 ? orb.life / 2 : 1);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(0, 0, orb.r, 0, TWO_PI);
  ctx.fill();
  ctx.fillStyle = '#04101f';
  ctx.font = 'bold 15px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(letter, 0, 1);
  ctx.restore();
  void time;
}
