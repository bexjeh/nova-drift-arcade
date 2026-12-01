// Everything the player sees: the nebula backdrop, the world through a camera
// that lerps after the ship and shakes with the trauma the world reports, the
// HUD (score at the top, lives in the top-left corner, wave at top-right),
// and the title, pause and game-over screens. All drawing is canvas 2D;
// nothing is loaded from the network.

import { FONT, FONT_DISPLAY, PALETTE, PLAYER, VIEW, WORLD } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const TWO_PI = Math.PI * 2;

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  canvas.width = VIEW.width;
  canvas.height = VIEW.height;
  // Centred on the ship at boot, so the title screen already frames it.
  const camera = { x: WORLD.width / 2 - VIEW.width / 2, y: WORLD.height / 2 - VIEW.height / 2 };
  let nebula = null;

  function buildNebula() {
    // A fixed-seed glow field, so the backdrop is identical every run.
    let seed = 1234567;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    nebula = document.createElement('canvas');
    nebula.width = WORLD.width;
    nebula.height = WORLD.height;
    const nctx = nebula.getContext('2d');
    const gradient = nctx.createLinearGradient(0, 0, WORLD.width, WORLD.height);
    gradient.addColorStop(0, PALETTE.spaceTop);
    gradient.addColorStop(1, PALETTE.spaceBottom);
    nctx.fillStyle = gradient;
    nctx.fillRect(0, 0, WORLD.width, WORLD.height);
    for (let i = 0; i < 26; i += 1) {
      const x = random() * WORLD.width;
      const y = random() * WORLD.height;
      const r = 120 + random() * 260;
      const color = [PALETTE.nebulaA, PALETTE.nebulaB, PALETTE.nebulaC][i % 3];
      const glow = nctx.createRadialGradient(x, y, 0, x, y, r);
      glow.addColorStop(0, color);
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      nctx.globalAlpha = 0.5;
      nctx.fillStyle = glow;
      nctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    nctx.globalAlpha = 1;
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
    ctx.drawImage(nebula, -camera.x, -camera.y);
    for (const star of state.stars) {
      const sx = star.x - camera.x;
      const sy = star.y - camera.y;
      if (sx < -4 || sx > VIEW.width + 4 || sy < -4 || sy > VIEW.height + 4) continue;
      const twinkle = 0.55 + 0.45 * Math.sin(time * star.speed + star.twinkle);
      ctx.globalAlpha = twinkle;
      ctx.fillStyle = PALETTE.star;
      ctx.beginPath();
      ctx.arc(sx, sy, star.r, 0, TWO_PI);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  function drawWorldEdge() {
    ctx.save();
    ctx.strokeStyle = 'rgba(93, 242, 255, 0.28)';
    ctx.lineWidth = 3;
    ctx.setLineDash([18, 14]);
    ctx.strokeRect(-camera.x + 2, -camera.y + 2, WORLD.width - 4, WORLD.height - 4);
    ctx.setLineDash([]);
    ctx.restore();
  }

  function drawShip(x, y, angle, scale, color, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(20, 0);
    ctx.lineTo(-12, -12);
    ctx.lineTo(-7, 0);
    ctx.lineTo(-12, 12);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.beginPath();
    ctx.arc(6, 0, 4.5, 0, TWO_PI);
    ctx.fill();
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
    // Banking: the ship leans into its sideways drift.
    const forwardX = Math.cos(player.angle);
    const forwardY = Math.sin(player.angle);
    const lateral = -player.vx * forwardY + player.vy * forwardX;
    const bank = Math.max(-0.22, Math.min(0.22, lateral * 0.0009));
    drawShip(player.x, player.y, player.angle + bank, 1, PALETTE.player, 1);
    if (player.thrust > 0.15) {
      const flame = 10 + player.thrust * 14 + Math.sin(time * 40) * 3;
      ctx.save();
      ctx.translate(player.x, player.y);
      ctx.rotate(player.angle);
      ctx.globalAlpha = 0.85;
      const grad = ctx.createLinearGradient(-14, 0, -14 - flame, 0);
      grad.addColorStop(0, '#ffd166');
      grad.addColorStop(1, 'rgba(255, 93, 93, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-13, -5);
      ctx.lineTo(-13 - flame, 0);
      ctx.lineTo(-13, 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  function drawRock(rock) {
    ctx.save();
    ctx.translate(rock.x, rock.y);
    ctx.rotate(rock.rot);
    ctx.beginPath();
    for (let i = 0; i < rock.points.length; i += 1) {
      const a = (i / rock.points.length) * TWO_PI;
      const r = rock.r * rock.points[i];
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = rock.flash > 0 ? '#ffffff' : PALETTE.rock;
    ctx.fill();
    ctx.strokeStyle = PALETTE.rockEdge;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.beginPath();
    ctx.arc(-rock.r * 0.25, -rock.r * 0.2, rock.r * 0.28, 0, TWO_PI);
    ctx.arc(rock.r * 0.3, rock.r * 0.28, rock.r * 0.18, 0, TWO_PI);
    ctx.fill();
    ctx.restore();
  }

  function drawSeeker(seeker, time) {
    const pulse = 1 + Math.sin(seeker.pulse) * 0.12;
    ctx.save();
    ctx.translate(seeker.x, seeker.y);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = PALETTE.seeker;
    ctx.beginPath();
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * TWO_PI - Math.PI / 2;
      const px = Math.cos(a) * seeker.r;
      const py = Math.sin(a) * seeker.r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#ffb3c0';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = PALETTE.seekerEye;
    ctx.beginPath();
    ctx.arc(0, 0, 5.5, 0, TWO_PI);
    ctx.fill();
    ctx.fillStyle = '#7a1020';
    ctx.beginPath();
    ctx.arc(0, 0, 2.5, 0, TWO_PI);
    ctx.fill();
    ctx.restore();
  }

  function drawComet(comet) {
    if (comet.warn > 0) {
      // Telegraph: a dashed line where the comet will streak.
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 159, 67, 0.65)';
      ctx.lineWidth = 3;
      ctx.setLineDash([12, 10]);
      ctx.beginPath();
      ctx.moveTo(comet.warnX, comet.warnY);
      ctx.lineTo(comet.warnX + Math.cos(comet.warnHeading) * 2200, comet.warnY + Math.sin(comet.warnHeading) * 2200);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = PALETTE.comet;
      ctx.globalAlpha = 0.5 + 0.5 * Math.sin(comet.warn * 18);
      ctx.beginPath();
      ctx.arc(comet.warnX, comet.warnY, comet.r, 0, TWO_PI);
      ctx.fill();
      ctx.restore();
      return;
    }
    ctx.save();
    ctx.translate(comet.x, comet.y);
    const heading = Math.atan2(comet.vy, comet.vx);
    ctx.rotate(heading);
    const grad = ctx.createLinearGradient(-comet.r * 5, 0, 0, 0);
    grad.addColorStop(0, 'rgba(255, 159, 67, 0)');
    grad.addColorStop(1, 'rgba(255, 209, 102, 0.85)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-comet.r * 5, -7);
    ctx.lineTo(0, -comet.r * 0.5);
    ctx.lineTo(0, comet.r * 0.5);
    ctx.lineTo(-comet.r * 5, 7);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff3d6';
    ctx.beginPath();
    ctx.arc(0, 0, comet.r * 0.72, 0, TWO_PI);
    ctx.fill();
    ctx.fillStyle = PALETTE.comet;
    ctx.beginPath();
    ctx.arc(0, 0, comet.r * 0.45, 0, TWO_PI);
    ctx.fill();
    ctx.restore();
  }

  function drawCore(core, time) {
    const pulse = 1 + Math.sin(core.pulse) * 0.2;
    const alpha = Math.min(1, core.life < 2 ? core.life / 2 : 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(core.x, core.y);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = 'rgba(42, 255, 122, 0.25)';
    ctx.beginPath();
    ctx.arc(0, 0, core.r + 7, 0, TWO_PI);
    ctx.fill();
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = PALETTE.core;
    ctx.fillRect(-core.r * 0.62, -core.r * 0.62, core.r * 1.24, core.r * 1.24);
    ctx.fillStyle = '#eafff0';
    ctx.fillRect(-core.r * 0.28, -core.r * 0.28, core.r * 0.56, core.r * 0.56);
    ctx.restore();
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
        drawShip(p.x, p.y, p.angle, 1, p.color, t * 0.45);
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
    drawShip(x, y, -Math.PI / 2, 0.62, filled ? PALETTE.player : 'rgba(154, 167, 199, 0.35)', 1);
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

    // Dash cooldown pip, bottom-left.
    const dashFrac = 1 - Math.max(0, state.player.dashCooldown) / 1.6;
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 12px ${FONT}`;
    ctx.fillText('DASH [SHIFT]', 22, VIEW.height - 34);
    ctx.fillStyle = 'rgba(93, 242, 255, 0.25)';
    ctx.fillRect(22, VIEW.height - 26, 110, 7);
    ctx.fillStyle = dashFrac >= 1 ? PALETTE.player : 'rgba(93, 242, 255, 0.55)';
    ctx.fillRect(22, VIEW.height - 26, 110 * dashFrac, 7);
    if (state.player.overdriveTimer > 0) {
      ctx.fillStyle = PALETTE.comet;
      ctx.font = `bold 13px ${FONT}`;
      ctx.fillText('OVERDRIVE!', 150, VIEW.height - 22);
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
    ctx.fillStyle = 'rgba(4, 7, 18, 0.55)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `bold 84px ${FONT_DISPLAY}`;
    ctx.shadowColor = 'rgba(255, 209, 102, 0.7)';
    ctx.shadowBlur = 30;
    ctx.fillText('NOVA DRIFT', VIEW.width / 2, 218);
    ctx.shadowBlur = 0;
    ctx.fillStyle = PALETTE.player;
    ctx.font = `bold 22px ${FONT}`;
    ctx.fillText('SALVAGE THE FALLING STARS  ·  DODGE THE ROCKS', VIEW.width / 2, 262);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `19px ${FONT}`;
    ctx.fillText('WASD / Arrows — fly    ·    Mouse — aim    ·    Hold Click / Space — fire', VIEW.width / 2, 330);
    ctx.fillText('Shift / Right-click — dash through danger    ·    P — pause    ·    M — mute', VIEW.width / 2, 360);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `16px ${FONT}`;
    ctx.fillText('Blast rocks, grab the green cores, chain pickups for a bigger multiplier.', VIEW.width / 2, 402);
    ctx.fillText('Seekers hunt you. Comets telegraph their path — get out of the line.', VIEW.width / 2, 426);
    const pulse = 0.65 + 0.35 * Math.sin(time * 3.5);
    ctx.globalAlpha = pulse;
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 26px ${FONT_DISPLAY}`;
    ctx.fillText('PRESS SPACE OR CLICK TO LAUNCH', VIEW.width / 2, 500);
    ctx.globalAlpha = 1;
    if (best > 0) {
      ctx.fillStyle = PALETTE.gold;
      ctx.font = `bold 18px ${FONT}`;
      ctx.fillText(`BEST SCORE  ${best}`, VIEW.width / 2, 548);
    }
    ctx.restore();
  }

  function drawPaused() {
    ctx.save();
    ctx.fillStyle = 'rgba(4, 7, 18, 0.6)';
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
    ctx.fillText(`Reached wave ${state.wave}  ·  ${state.kills} rocks destroyed  ·  ${state.coresGot} cores salvaged`, VIEW.width / 2, 452);
    const pulse = 0.65 + 0.35 * Math.sin(time * 3.5);
    ctx.globalAlpha = pulse;
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 24px ${FONT_DISPLAY}`;
    ctx.fillText('PRESS SPACE OR CLICK TO FLY AGAIN', VIEW.width / 2, 522);
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  return {
    /** The camera in world coordinates, for converting mouse aim. */
    camera,
    /** Put the camera straight over the ship (staged screenshots paint twice only). */
    snapCamera(state) {
      camera.x = Math.max(0, Math.min(WORLD.width - VIEW.width, state.player.x - VIEW.width / 2));
      camera.y = Math.max(0, Math.min(WORLD.height - VIEW.height, state.player.y - VIEW.height / 2));
    },
    draw(state, screen, best, dt, time) {
      if (!nebula) buildNebula();
      updateCamera(state, dt);
      const shake = shakeOffset(state, time);
      ctx.save();
      ctx.clearRect(0, 0, VIEW.width, VIEW.height);
      ctx.translate(shake.x, shake.y);
      drawBackground(state, time);
      ctx.save();
      ctx.translate(-camera.x, -camera.y);
      drawWorldEdge();
      for (const rock of state.rocks) drawRock(rock);
      for (const seeker of state.seekers) drawSeeker(seeker, time);
      for (const comet of state.comets) drawComet(comet);
      for (const core of state.cores) drawCore(core, time);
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
