// Everything the player sees: the deep-water backdrop (god rays through the
// trench, drifting marine snow, rising bubbles, kelp on the floor), the world
// through a camera that lerps after the submersible and shakes with the trauma
// the world reports, the HUD (score at the top, lives in the top-left corner,
// wave at top-right), and the title, pause and game-over screens. The
// submersible's searchlight cone is the game's signature: it sweeps where
// you aim. All drawing is canvas 2D; nothing is loaded from the network.

import { FONT, FONT_DISPLAY, PALETTE, PLAYER, VIEW, WORLD } from './config.js';
import { phaseForWave } from './phases.js';
import { drawBoss } from './boss.js';
import { drawJelly, drawPowerup } from './enemies.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const TWO_PI = Math.PI * 2;

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  canvas.width = VIEW.width;
  canvas.height = VIEW.height;
  // Centred on the sub at boot, so the title screen already frames it.
  const camera = { x: WORLD.width / 2 - VIEW.width / 2, y: WORLD.height / 2 - VIEW.height / 2 };
  let water = null;

  function buildWater() {
    // A fixed-seed backdrop, so the water is identical every run.
    let seed = 1234567;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    water = document.createElement('canvas');
    water.width = WORLD.width;
    water.height = WORLD.height;
    const wctx = water.getContext('2d');
    const gradient = wctx.createLinearGradient(0, 0, WORLD.width, WORLD.height);
    gradient.addColorStop(0, PALETTE.waterTop);
    gradient.addColorStop(1, PALETTE.waterBottom);
    wctx.fillStyle = gradient;
    wctx.fillRect(0, 0, WORLD.width, WORLD.height);
    // Sunlit surface: a bright band at the top, so the trench reads as water
    // lit from above instead of a black void.
    const surface = wctx.createLinearGradient(0, 0, 0, 150);
    surface.addColorStop(0, 'rgba(190, 240, 255, 0.34)');
    surface.addColorStop(1, 'rgba(190, 240, 255, 0)');
    wctx.fillStyle = surface;
    wctx.fillRect(0, 0, WORLD.width, 150);
    // God rays: shafts of light slanting down from the surface.
    for (let i = 0; i < 9; i += 1) {
      const x = 120 + random() * (WORLD.width - 240);
      const topW = 60 + random() * 90;
      const botW = topW + 120 + random() * 160;
      const slant = (random() - 0.5) * 160;
      const ray = wctx.createLinearGradient(x, 0, x + slant, WORLD.height);
      ray.addColorStop(0, i % 2 ? PALETTE.rayA : PALETTE.rayB);
      ray.addColorStop(1, 'rgba(0, 0, 0, 0)');
      wctx.fillStyle = ray;
      wctx.beginPath();
      wctx.moveTo(x - topW / 2, 0);
      wctx.lineTo(x + topW / 2, 0);
      wctx.lineTo(x + slant + botW / 2, WORLD.height);
      wctx.lineTo(x + slant - botW / 2, WORLD.height);
      wctx.closePath();
      wctx.fill();
    }
    // Faint glowing blooms, far below the playfield.
    for (let i = 0; i < 18; i += 1) {
      const x = random() * WORLD.width;
      const y = random() * WORLD.height;
      const r = 90 + random() * 200;
      const color = [PALETTE.shardDark, '#0e5a7c', '#14604f', '#7a3a5c'][i % 4];
      const glow = wctx.createRadialGradient(x, y, 0, x, y, r);
      glow.addColorStop(0, color);
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      wctx.globalAlpha = 0.6;
      wctx.fillStyle = glow;
      wctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    wctx.globalAlpha = 1;
  }

  function updateCamera(state, dt) {
    const player = state.player;
    const tx = player.x - VIEW.width / 2;
    const ty = player.y - VIEW.height / 2;
    const rate = 1 - Math.exp(-5.5 * dt);
    camera.x += (tx - camera.x) * rate;
    camera.y += (ty - camera.y) * rate;
    camera.x = Math.max(0, Math.min(WORLD.width - VIEW.width, camera.x));
    camera.y = Math.max(0, Math.min(WORLD.height - VIEW.height, camera.y));
  }

  function shakeOffset(state, time) {
    // Deterministic wobble from the clock, so staged frames repeat exactly.
    const trauma = state.trauma * state.trauma;
    return {
      x: trauma * 16 * Math.sin(time * 91.7),
      y: trauma * 16 * Math.sin(time * 113.3 + 1.7),
    };
  }

  function drawBackground(state, time) {
    ctx.save();
    ctx.drawImage(water, -camera.x, -camera.y);
    // Marine snow drifts slowly down; bubbles rise.
    for (const star of state.stars) {
      const sy = (star.y + time * star.speed * 7) % (WORLD.height + 8) - 4 - camera.y;
      const sx = star.x - camera.x;
      if (sx < -4 || sx > VIEW.width + 4 || sy < -4 || sy > VIEW.height + 4) continue;
      const twinkle = 0.55 + 0.45 * Math.sin(time * star.speed + star.twinkle);
      ctx.globalAlpha = twinkle * 0.9;
      ctx.fillStyle = PALETTE.snow;
      ctx.beginPath();
      ctx.arc(sx, sy, star.r, 0, TWO_PI);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < 18; i += 1) {
      const bx = ((i * 173 + 90) % WORLD.width) - camera.x;
      const by = WORLD.height - ((time * (14 + (i % 5) * 6) + i * 211) % (WORLD.height + 60)) - camera.y;
      if (bx < -10 || bx > VIEW.width + 10 || by < -10 || by > VIEW.height + 10) continue;
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = '#cfeeff';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(bx, by, 2 + (i % 3), 0, TWO_PI);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  function drawKelp(time) {
    // Dark kelp silhouettes along the trench floor, swaying with the current.
    ctx.save();
    ctx.fillStyle = PALETTE.kelp;
    ctx.strokeStyle = PALETTE.kelpEdge;
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 11; i += 1) {
      const x = 40 + i * 150 + ((i * 37) % 60);
      const h = 70 + ((i * 53) % 90);
      const sway = Math.sin(time * 0.8 + i * 1.3) * 18;
      ctx.beginPath();
      ctx.moveTo(x - 9, WORLD.height);
      ctx.quadraticCurveTo(x - 14 + sway * 0.4, WORLD.height - h * 0.55, x + sway, WORLD.height - h);
      ctx.quadraticCurveTo(x + 16 + sway * 0.4, WORLD.height - h * 0.55, x + 9, WORLD.height);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    // Coral clusters: warm pink and orange fans between the kelp, so the
    // floor reads in colour even at a glance.
    for (let i = 0; i < 5; i += 1) {
      const x = 210 + i * 300 + ((i * 71) % 80);
      const base = WORLD.height;
      const coral = i % 2 ? PALETTE.coral : PALETTE.coralB;
      const edge = i % 2 ? PALETTE.coralEdge : '#c96a1e';
      ctx.fillStyle = coral;
      ctx.strokeStyle = edge;
      ctx.lineWidth = 1.5;
      for (let b = -2; b <= 2; b += 1) {
        const bx = x + b * 12;
        const bh = 34 + ((i * 29 + (b + 2) * 13) % 30);
        const sway = Math.sin(time * 0.9 + i * 2.1 + b) * 5;
        ctx.beginPath();
        ctx.moveTo(bx - 6, base);
        ctx.quadraticCurveTo(bx - 8 + sway, base - bh * 0.6, bx + sway, base - bh);
        ctx.quadraticCurveTo(bx + 8 + sway, base - bh * 0.6, bx + 6, base);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawWorldEdge() {
    ctx.save();
    ctx.strokeStyle = 'rgba(120, 220, 255, 0.13)';
    ctx.lineWidth = 2;
    ctx.setLineDash([18, 14]);
    ctx.strokeRect(-camera.x + 2, -camera.y + 2, WORLD.width - 4, WORLD.height - 4);
    ctx.setLineDash([]);
    ctx.restore();
  }

  /** The submersible, nose along `angle`; a light cone sweeps ahead of it. */
  function drawSub(x, y, angle, scale, color, alpha, simple) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    ctx.globalAlpha = alpha;
    // Searchlight cone: the game's signature, sweeping where the sub aims.
    // Full-size subs only — the little lives icons and dash ghosts skip it.
    if (alpha >= 1 && scale >= 1 && !simple) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const cone = ctx.createLinearGradient(18, 0, 300, 0);
      cone.addColorStop(0, PALETTE.lightCone);
      cone.addColorStop(1, 'rgba(190, 240, 255, 0)');
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(16, -7);
      ctx.lineTo(300, -62);
      ctx.lineTo(300, 62);
      ctx.lineTo(16, 7);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    // Hull: a gold diving bell with a glass dome and a tail fin.
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(22, 0);
    ctx.quadraticCurveTo(14, -13, -2, -12);
    ctx.quadraticCurveTo(-16, -11, -16, 0);
    ctx.quadraticCurveTo(-16, 11, -2, 12);
    ctx.quadraticCurveTo(14, 13, 22, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.playerDark;
    if (!simple) {
      ctx.beginPath();
      ctx.moveTo(-6, -11);
      ctx.lineTo(-14, -19);
      ctx.lineTo(-2, -12);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = PALETTE.playerDome;
    ctx.beginPath();
    ctx.arc(6, 0, 6.5, 0, TWO_PI);
    ctx.fill();
    // The pilot: two eyes in the dome, always looking where the sub aims.
    ctx.fillStyle = '#0a2f2b';
    ctx.beginPath();
    ctx.arc(8, -2.6, 1.7, 0, TWO_PI);
    ctx.arc(8, 2.6, 1.7, 0, TWO_PI);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(8.6, -3.1, 0.6, 0, TWO_PI);
    ctx.arc(8.6, 2.1, 0.6, 0, TWO_PI);
    ctx.fill();
    if (!simple) {
      // Propeller at the tail.
      ctx.strokeStyle = 'rgba(234, 252, 255, 0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-18, -5);
      ctx.lineTo(-24, 5);
      ctx.moveTo(-18, 5);
      ctx.lineTo(-24, -5);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawPlayer(state, time) {
    const player = state.player;
    if (!player.alive) return;
    if (player.invuln > 0 && Math.floor(time * 14) % 2 === 0 && player.dashTimer <= 0) return; // blink while invulnerable
    if (player.shield) {
      ctx.save();
      ctx.strokeStyle = 'rgba(122, 184, 255, 0.75)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(player.x, player.y, player.r + 9 + Math.sin(time * 5) * 2, 0, TWO_PI);
      ctx.stroke();
      ctx.restore();
    }
    // Banking: the sub leans into its sideways drift. Drawn a quarter larger
    // than its collision circle, so the pilot reads at a glance while the
    // hitbox stays a touch forgiving.
    const forwardX = Math.cos(player.angle);
    const forwardY = Math.sin(player.angle);
    const lateral = -player.vx * forwardY + player.vy * forwardX;
    const bank = Math.max(-0.22, Math.min(0.22, lateral * 0.0009));
    drawSub(player.x, player.y, player.angle + bank, 1.25, PALETTE.player, 1);
    if (player.thrust > 0.15) {
      const flame = 10 + player.thrust * 14 + Math.sin(time * 40) * 3;
      ctx.save();
      ctx.translate(player.x, player.y);
      ctx.rotate(player.angle);
      ctx.globalAlpha = 0.85;
      const grad = ctx.createLinearGradient(-16, 0, -16 - flame, 0);
      grad.addColorStop(0, '#b8fff0');
      grad.addColorStop(1, 'rgba(42, 255, 201, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-15, -5);
      ctx.lineTo(-15 - flame, 0);
      ctx.lineTo(-15, 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  function drawShard(shard) {
    ctx.save();
    ctx.translate(shard.x, shard.y);
    ctx.rotate(shard.rot);
    ctx.beginPath();
    for (let i = 0; i < shard.points.length; i += 1) {
      const a = (i / shard.points.length) * TWO_PI;
      const r = shard.r * shard.points[i];
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = shard.flash > 0 ? '#ffffff' : PALETTE.shard;
    ctx.fill();
    ctx.strokeStyle = PALETTE.shardEdge;
    ctx.lineWidth = 2;
    ctx.stroke();
    // Crystal facets: bright core and cut lines.
    ctx.fillStyle = shard.flash > 0 ? '#ffffff' : PALETTE.shardCore;
    ctx.globalAlpha = shard.flash > 0 ? 1 : 0.55;
    ctx.beginPath();
    ctx.arc(-shard.r * 0.18, -shard.r * 0.12, shard.r * 0.3, 0, TWO_PI);
    ctx.fill();
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = '#efe8ff';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(shard.r * 0.8, -shard.r * 0.5);
    ctx.moveTo(0, 0);
    ctx.lineTo(-shard.r * 0.7, shard.r * 0.6);
    ctx.moveTo(0, 0);
    ctx.lineTo(shard.r * 0.3, shard.r * 0.85);
    ctx.stroke();
    ctx.restore();
  }

  function drawEel(eel, time) {
    const heading = Math.atan2(eel.vy, eel.vx);
    const speed = Math.hypot(eel.vx, eel.vy);
    const wiggle = Math.sin(eel.pulse) * 5;
    ctx.save();
    ctx.translate(eel.x, eel.y);
    ctx.rotate(heading);
    // Segmented tail, rippling behind the head.
    const segments = [12, 10, 8, 6];
    for (let i = segments.length - 1; i >= 0; i -= 1) {
      const bx = -14 - i * 13;
      const by = Math.sin(eel.pulse - i * 0.9) * 5;
      ctx.fillStyle = i % 2 ? '#d13a5e' : PALETTE.eel;
      ctx.beginPath();
      ctx.arc(bx, by, segments[i], 0, TWO_PI);
      ctx.fill();
    }
    // Head with a hunting eye and a dorsal fin.
    ctx.fillStyle = PALETTE.eel;
    ctx.beginPath();
    ctx.arc(0, 0, eel.r, 0, TWO_PI);
    ctx.fill();
    ctx.fillStyle = '#ff8ba0';
    ctx.beginPath();
    ctx.moveTo(-4, -eel.r + 3);
    ctx.lineTo(-12, -eel.r - 8);
    ctx.lineTo(-14, -eel.r + 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.eelEye;
    ctx.beginPath();
    ctx.arc(6, -4, 5, 0, TWO_PI);
    ctx.fill();
    ctx.fillStyle = '#7a1020';
    ctx.beginPath();
    ctx.arc(7, -4, 2.4, 0, TWO_PI);
    ctx.fill();
    ctx.restore();
    void speed;
    void wiggle;
    void time;
  }

  function drawRay(ray) {
    if (ray.warn > 0) {
      // Telegraph: a dashed line where the ray will streak.
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 159, 67, 0.65)';
      ctx.lineWidth = 3;
      ctx.setLineDash([12, 10]);
      ctx.beginPath();
      ctx.moveTo(ray.warnX, ray.warnY);
      ctx.lineTo(ray.warnX + Math.cos(ray.warnHeading) * 2200, ray.warnY + Math.sin(ray.warnHeading) * 2200);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = PALETTE.ray;
      ctx.globalAlpha = 0.5 + 0.5 * Math.sin(ray.warn * 18);
      ctx.beginPath();
      ctx.arc(ray.warnX, ray.warnY, ray.r, 0, TWO_PI);
      ctx.fill();
      ctx.restore();
      return;
    }
    ctx.save();
    ctx.translate(ray.x, ray.y);
    const heading = Math.atan2(ray.vy, ray.vx);
    ctx.rotate(heading);
    // A torpedo ray: swept wings, a bright belly, a long tail.
    const grad = ctx.createLinearGradient(-ray.r * 4, 0, 0, 0);
    grad.addColorStop(0, 'rgba(255, 159, 67, 0)');
    grad.addColorStop(1, 'rgba(255, 209, 102, 0.7)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-ray.r * 4, -5);
    ctx.lineTo(-ray.r, -ray.r * 0.4);
    ctx.lineTo(-ray.r, ray.r * 0.4);
    ctx.lineTo(-ray.r * 4, 5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.ray;
    ctx.beginPath();
    ctx.moveTo(ray.r * 0.9, 0);
    ctx.lineTo(-ray.r * 0.4, -ray.r * 1.15);
    ctx.lineTo(-ray.r * 0.9, -ray.r * 0.35);
    ctx.lineTo(-ray.r * 0.9, ray.r * 0.35);
    ctx.lineTo(-ray.r * 0.4, ray.r * 1.15);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff3d6';
    ctx.beginPath();
    ctx.ellipse(0, 0, ray.r * 0.5, ray.r * 0.3, 0, 0, TWO_PI);
    ctx.fill();
    ctx.strokeStyle = PALETTE.ray;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-ray.r * 0.8, 0);
    ctx.lineTo(-ray.r * 3.2, 0);
    ctx.stroke();
    ctx.restore();
  }

  function drawPearl(pearl, time) {
    const pulse = 1 + Math.sin(pearl.pulse) * 0.2;
    const alpha = Math.min(1, pearl.life < 2 ? pearl.life / 2 : 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(pearl.x, pearl.y);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = 'rgba(42, 255, 201, 0.25)';
    ctx.beginPath();
    ctx.arc(0, 0, pearl.r + 8, 0, TWO_PI);
    ctx.fill();
    ctx.fillStyle = PALETTE.pearl;
    ctx.beginPath();
    ctx.arc(0, 0, pearl.r * 0.72, 0, TWO_PI);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-pearl.r * 0.2, -pearl.r * 0.2, pearl.r * 0.3, 0, TWO_PI);
    ctx.fill();
    ctx.restore();
    void time;
  }

  function drawGlimmer(glimmer, time) {
    const wiggle = Math.sin(glimmer.pulse) * 0.2;
    ctx.save();
    ctx.translate(glimmer.x, glimmer.y);
    ctx.rotate(glimmer.vx >= 0 ? wiggle : Math.PI - wiggle);
    ctx.fillStyle = 'rgba(255, 217, 77, 0.3)';
    ctx.beginPath();
    ctx.arc(0, 0, glimmer.r + 12, 0, TWO_PI);
    ctx.fill();
    ctx.fillStyle = PALETTE.glimmer;
    ctx.beginPath();
    ctx.ellipse(0, 0, glimmer.r + 4, glimmer.r * 0.62, 0, 0, TWO_PI);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-glimmer.r - 2, 0);
    ctx.lineTo(-glimmer.r - 12, -7);
    ctx.lineTo(-glimmer.r - 12, 7);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff8d6';
    ctx.beginPath();
    ctx.arc(glimmer.r * 0.45, -glimmer.r * 0.18, 3, 0, TWO_PI);
    ctx.fill();
    ctx.fillStyle = '#7a5b00';
    ctx.beginPath();
    ctx.arc(glimmer.r * 0.45, -glimmer.r * 0.18, 1.5, 0, TWO_PI);
    ctx.fill();
    ctx.restore();
    void time;
  }

  function drawParticles(state) {
    for (const p of state.parts) {
      const t = p.life / p.maxLife;
      if (p.ring) {
        ctx.save();
        ctx.globalAlpha = t;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3 * t + 1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1.6 - t * 0.6), 0, TWO_PI);
        ctx.stroke();
        ctx.restore();
      } else if (p.after) {
        ctx.save();
        ctx.globalAlpha = t * 0.45;
        drawSub(p.x, p.y, p.angle, 1, p.color, t * 0.45);
        ctx.restore();
      } else {
        ctx.save();
        ctx.globalAlpha = t;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * t + 0.5, 0, TWO_PI);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  function drawBullets(state) {
    for (const b of state.bullets) {
      ctx.save();
      ctx.strokeStyle = PALETTE.bullet;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(b.x - b.vx * 0.016, b.y - b.vy * 0.016);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.fillStyle = '#fffbe8';
      ctx.beginPath();
      ctx.arc(b.x, b.y, 2.2, 0, TWO_PI);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawFloats(state) {
    ctx.save();
    ctx.textAlign = 'center';
    for (const f of state.floats) {
      ctx.globalAlpha = Math.min(1, (f.life / f.maxLife) * 1.6);
      ctx.font = `bold ${f.size}px ${FONT}`;
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.restore();
  }

  function drawLivesIcon(x, y, filled) {
    drawSub(x, y, -Math.PI / 2, 0.62, filled ? PALETTE.player : 'rgba(154, 167, 199, 0.35)', 1, true);
  }

  function drawHud(state, best, screen) {
    ctx.save();
    // Top bar: score centred at the top, lives top-left, wave top-right.
    ctx.fillStyle = PALETTE.panel;
    ctx.fillRect(0, 0, VIEW.width, 64);
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, 64.5);
    ctx.lineTo(VIEW.width, 64.5);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 13px ${FONT}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('LIVES', 22, 18);
    for (let i = 0; i < 3; i += 1) drawLivesIcon(44 + i * 30, 42, i < state.lives);
    if (state.player.shield) {
      ctx.fillStyle = PALETTE.shield;
      ctx.font = `bold 13px ${FONT}`;
      ctx.fillText('SHIELD', 140, 42);
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 13px ${FONT}`;
    ctx.fillText('SCORE', VIEW.width / 2, 16);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 26px ${FONT_DISPLAY}`;
    ctx.fillText(String(state.score).padStart(6, '0'), VIEW.width / 2, 38);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `11px ${FONT}`;
    ctx.fillText(`BEST ${Math.max(best, state.score)}`, VIEW.width / 2, 58);

    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 13px ${FONT}`;
    ctx.fillText('WAVE', VIEW.width - 22, 18);
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `bold 30px ${FONT_DISPLAY}`;
    ctx.fillText(String(state.wave), VIEW.width - 22, 42);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 10px ${FONT}`;
    ctx.fillText(phaseForWave(state.wave).name, VIEW.width - 22, 58);

    // Combo meter under the score, only while a chain is running.
    if (state.combo >= 4) {
      const width = 180;
      const frac = state.comboTimer / 3;
      ctx.fillStyle = 'rgba(255, 209, 102, 0.25)';
      ctx.fillRect(VIEW.width / 2 - width / 2, 68, width, 7);
      ctx.fillStyle = PALETTE.gold;
      ctx.fillRect(VIEW.width / 2 - width / 2, 68, width * frac, 7);
      ctx.fillStyle = PALETTE.gold;
      ctx.font = `bold 14px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(`COMBO x${state.mult}  ·  ${state.combo} chained`, VIEW.width / 2, 88);
    }

    // Salvage tally, bottom-left above the dash pip.
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 12px ${FONT}`;
    ctx.fillText(`PEARLS ${state.pearlsGot}   ·   GRAZE ${state.grazes}`, 22, VIEW.height - 52);

    // Dash cooldown pip, bottom-left.
    const dashFrac = 1 - Math.max(0, state.player.dashCooldown) / 1.6;
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 12px ${FONT}`;
    ctx.fillText('DASH [SHIFT]', 22, VIEW.height - 34);
    ctx.fillStyle = 'rgba(255, 209, 102, 0.25)';
    ctx.fillRect(22, VIEW.height - 26, 110, 7);
    ctx.fillStyle = dashFrac >= 1 ? PALETTE.player : 'rgba(255, 209, 102, 0.55)';
    ctx.fillRect(22, VIEW.height - 26, 110 * dashFrac, 7);
    if (state.player.overdriveTimer > 0) {
      ctx.fillStyle = PALETTE.ray;
      ctx.font = `bold 13px ${FONT}`;
      ctx.fillText('OVERDRIVE!', 150, VIEW.height - 22);
    }
    if (state.player.tripleTimer > 0) {
      ctx.fillStyle = PALETTE.gold;
      ctx.font = `bold 13px ${FONT}`;
      ctx.fillText(`TRIPLE ${Math.ceil(state.player.tripleTimer)}s`, 150, VIEW.height - 40);
    }

    // Boss health bar, under the score while the Angler King lives.
    if (state.boss) {
      const width = 260;
      const frac = Math.max(0, state.boss.hp / state.boss.maxHp);
      ctx.textAlign = 'center';
      ctx.fillStyle = PALETTE.danger;
      ctx.font = `bold 13px ${FONT}`;
      ctx.fillText('THE ANGLER KING', VIEW.width / 2, 100);
      ctx.fillStyle = 'rgba(255, 93, 93, 0.25)';
      ctx.fillRect(VIEW.width / 2 - width / 2, 106, width, 9);
      ctx.fillStyle = PALETTE.danger;
      ctx.fillRect(VIEW.width / 2 - width / 2, 106, width * frac, 9);
      ctx.strokeStyle = 'rgba(255, 93, 93, 0.6)';
      ctx.lineWidth = 1;
      ctx.strokeRect(VIEW.width / 2 - width / 2, 106, width, 9);
    }

    // Wave banner, centre screen.
    if (state.bannerTimer > 0 && screen === SCREEN_PLAY) {
      const alpha = Math.min(1, state.bannerTimer / 0.5);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.textAlign = 'center';
      ctx.font = `bold 44px ${FONT_DISPLAY}`;
      ctx.fillStyle = PALETTE.gold;
      ctx.shadowColor = 'rgba(255, 209, 102, 0.8)';
      ctx.shadowBlur = 22;
      ctx.fillText(state.banner, VIEW.width / 2, VIEW.height / 2 - 60);
      ctx.restore();
    }
    ctx.restore();
  }

  function drawTitle(state, best, time) {
    ctx.save();
    ctx.fillStyle = 'rgba(2, 8, 20, 0.55)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `bold 84px ${FONT_DISPLAY}`;
    ctx.shadowColor = 'rgba(255, 209, 102, 0.7)';
    ctx.shadowBlur = 30;
    ctx.fillText('TRENCHLIGHT', VIEW.width / 2, 218);
    ctx.shadowBlur = 0;
    ctx.fillStyle = PALETTE.pearl;
    ctx.font = `bold 22px ${FONT}`;
    ctx.fillText('SALVAGE THE GLOWING DEEP  ·  DODGE THE SHARDS', VIEW.width / 2, 262);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `19px ${FONT}`;
    ctx.fillText('WASD / Arrows — dive    ·    Mouse — aim    ·    Hold Click / Space — fire harpoons', VIEW.width / 2, 330);
    ctx.fillText('Shift / Right-click — dash through danger    ·    P — pause    ·    M — mute', VIEW.width / 2, 360);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `16px ${FONT}`;
    ctx.fillText('Shatter crystal shards, gather the pearls they drop, chain pickups for a bigger multiplier.', VIEW.width / 2, 402);
    ctx.fillText('Eels chase you, jellies split when shattered, rays telegraph their path — get out of the line.', VIEW.width / 2, 426);
    ctx.fillText('A glimmerfish is worth 500. Every 5th wave the ANGLER KING rises — sink it for 2,000.', VIEW.width / 2, 450);
    const pulse = 0.65 + 0.35 * Math.sin(time * 3.5);
    ctx.globalAlpha = pulse;
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 26px ${FONT_DISPLAY}`;
    ctx.fillText('PRESS SPACE OR CLICK TO DIVE', VIEW.width / 2, 524);
    ctx.globalAlpha = 1;
    if (best > 0) {
      ctx.fillStyle = PALETTE.gold;
      ctx.font = `bold 18px ${FONT}`;
      ctx.fillText(`BEST SCORE  ${best}`, VIEW.width / 2, 572);
    }
    ctx.restore();
  }

  function drawPaused() {
    ctx.save();
    ctx.fillStyle = 'rgba(2, 8, 20, 0.6)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 52px ${FONT_DISPLAY}`;
    ctx.fillText('PAUSED', VIEW.width / 2, VIEW.height / 2 - 10);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `19px ${FONT}`;
    ctx.fillText('P or Esc to resume  ·  R to restart  ·  M to mute', VIEW.width / 2, VIEW.height / 2 + 34);
    ctx.restore();
  }

  function drawOver(state, best, time) {
    ctx.save();
    ctx.fillStyle = 'rgba(8, 4, 12, 0.68)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.danger;
    ctx.font = `bold 64px ${FONT_DISPLAY}`;
    ctx.shadowColor = 'rgba(255, 93, 93, 0.7)';
    ctx.shadowBlur = 26;
    ctx.fillText('GAME OVER', VIEW.width / 2, 218);
    ctx.shadowBlur = 0;
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 15px ${FONT}`;
    ctx.fillText('FINAL SCORE', VIEW.width / 2, 286);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 72px ${FONT_DISPLAY}`;
    ctx.fillText(String(state.score).padStart(6, '0'), VIEW.width / 2, 356);
    ctx.fillStyle = state.score >= best && state.score > 0 ? PALETTE.gold : PALETTE.muted;
    ctx.font = `bold 20px ${FONT}`;
    ctx.fillText(state.score >= best && state.score > 0 ? '★ NEW BEST ★' : `BEST  ${best}`, VIEW.width / 2, 406);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `18px ${FONT}`;
    const bossLine = state.bossKills > 0 ? `  ·  ${state.bossKills} angler king${state.bossKills > 1 ? 's' : ''} sunk` : '';
    ctx.fillText(`Reached wave ${state.wave} (${phaseForWave(state.wave).name})  ·  ${state.kills} shards shattered  ·  ${state.pearlsGot} pearls salvaged${bossLine}`, VIEW.width / 2, 452);
    const pulse = 0.65 + 0.35 * Math.sin(time * 3.5);
    ctx.globalAlpha = pulse;
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 24px ${FONT_DISPLAY}`;
    ctx.fillText('PRESS SPACE OR CLICK TO DIVE AGAIN', VIEW.width / 2, 522);
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  return {
    /** The camera in world coordinates, for converting mouse aim. */
    camera,
    /** Put the camera straight over the sub (staged screenshots paint twice only). */
    snapCamera(state) {
      camera.x = Math.max(0, Math.min(WORLD.width - VIEW.width, state.player.x - VIEW.width / 2));
      camera.y = Math.max(0, Math.min(WORLD.height - VIEW.height, state.player.y - VIEW.height / 2));
    },
    draw(state, screen, best, dt, time) {
      if (!water) buildWater();
      updateCamera(state, dt);
      const shake = shakeOffset(state, time);
      ctx.save();
      ctx.clearRect(0, 0, VIEW.width, VIEW.height);
      ctx.translate(shake.x, shake.y);
      drawBackground(state, time);
      ctx.save();
      ctx.translate(-camera.x, -camera.y);
      drawKelp(time);
      drawWorldEdge();
      for (const shard of state.shards) drawShard(shard);
      for (const eel of state.eels) drawEel(eel, time);
      for (const ray of state.rays) drawRay(ray);
      for (const jelly of state.jellies) drawJelly(ctx, jelly, time);
      for (const glimmer of state.glimmers) drawGlimmer(glimmer, time);
      for (const orb of state.powerups) drawPowerup(ctx, orb, time);
      for (const pearl of state.pearls) drawPearl(pearl, time);
      if (state.boss) drawBoss(ctx, state.boss, time);
      drawBullets(state);
      drawPlayer(state, time);
      drawParticles(state);
      drawFloats(state);
      ctx.restore();
      ctx.restore();
      drawHud(state, best, screen);
      if (state.flash > 0) {
        ctx.save();
        ctx.globalAlpha = Math.min(0.5, state.flash);
        ctx.fillStyle = '#ff4d4d';
        ctx.fillRect(0, 0, VIEW.width, VIEW.height);
        ctx.restore();
      }
      if (screen === SCREEN_TITLE) drawTitle(state, best, time);
      else if (screen === SCREEN_PAUSED) drawPaused();
      else if (screen === SCREEN_OVER) drawOver(state, best, time);
    },
  };
}
