// GLACIER COMET GP — canvas renderer.
// Pseudo-3D segment projection: each road segment is projected from
// world (x = offset * roadWidth, y = height, z = distance) through a
// pinhole camera, then drawn as stacked trapezoids front-to-back with a
// clip horizon, while sprites and karts are drawn back-to-front inside
// the same pass. Sky, aurora, mountains and stars are parallax layers.
// Every visible object — karts, pines, lamps, signs, item boxes — is
// drawn from canvas primitives; there are no image assets at all.

import {
  SEG_LEN, ROAD_WIDTH, CAMERA_HEIGHT, CAMERA_DEPTH, PLAYER_Z,
  DRAW_DISTANCE, MAX_SPEED, clamp, lerp, findSegment,
} from './engine.js';
import { ITEM_BY_ID, ordinal, formatTime, TRACKS, MODES } from './data.js';

export const W = 1280;
export const H = 720;

function project(p, cameraX, cameraY, cameraZ) {
  p.camera.x = (p.world.x || 0) - cameraX;
  p.camera.y = (p.world.y || 0) - cameraY;
  p.camera.z = (p.world.z || 0) - cameraZ;
  p.screen.scale = CAMERA_DEPTH / Math.max(1, p.camera.z);
  p.screen.x = Math.round(W / 2 + (p.screen.scale * p.camera.x * W) / 2);
  p.screen.y = Math.round(H / 2 - (p.screen.scale * p.camera.y * H) / 2);
  p.screen.w = Math.round((p.screen.scale * ROAD_WIDTH * W) / 2);
}

function polygon(ctx, x1, y1, x2, y2, x3, y3, x4, y4, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineTo(x3, y3);
  ctx.lineTo(x4, y4);
  ctx.closePath();
  ctx.fill();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, str, x, y, size, color, align = 'left', weight = 800, shadow = true) {
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, -apple-system, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  if (shadow) {
    ctx.fillStyle = 'rgba(2,6,23,0.55)';
    ctx.fillText(str, x + 2, y + 3);
  }
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

// ------------------------------------------------------------------- sky --
function drawSky(ctx, state) {
  const pal = state.track.def.palette;
  const grad = ctx.createLinearGradient(0, 0, 0, H * 0.62);
  grad.addColorStop(0, pal.skyTop);
  grad.addColorStop(0.55, pal.skyMid);
  grad.addColorStop(1, pal.skyLow);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  const ambient = state.track.def.ambient;
  if (ambient !== 'day') {
    // Deterministic starfield, two parallax depths.
    for (let i = 0; i < 150; i++) {
      const seed = Math.sin(i * 127.1) * 43758.5453;
      const fx = seed - Math.floor(seed);
      const fy = Math.abs(Math.sin(i * 311.7)) % 1;
      const depth = i % 3 === 0 ? 14 : 6;
      const x = (((fx * W - state.skyOffset * depth) % W) + W) % W;
      const y = fy * H * 0.42;
      const tw = 0.55 + 0.45 * Math.sin(state.time * 2 + i);
      ctx.fillStyle = `rgba(255,255,255,${0.75 * tw})`;
      ctx.fillRect(x, y, i % 5 === 0 ? 3 : 2, i % 5 === 0 ? 3 : 2);
    }
  }

  if (ambient === 'aurora') {
    // Comet with a glowing tail, fixed in the sky like a banner.
    const cx = W * 0.88 - state.skyOffset * 8;
    const cy = 64;
    const tail = ctx.createLinearGradient(cx, cy, cx - 340, cy - 120);
    tail.addColorStop(0, 'rgba(165,243,252,0.95)');
    tail.addColorStop(1, 'rgba(165,243,252,0)');
    ctx.strokeStyle = tail;
    ctx.lineWidth = 13;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx - 340, cy - 120);
    ctx.stroke();
    ctx.fillStyle = '#ecfeff';
    ctx.beginPath();
    ctx.arc(cx, cy, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(103,232,249,0.35)';
    ctx.beginPath();
    ctx.arc(cx, cy, 30, 0, Math.PI * 2);
    ctx.fill();
    // Aurora ribbons: layered sine curtains with additive feel.
    for (let band = 0; band < 3; band++) {
      ctx.beginPath();
      const baseY = 70 + band * 44;
      for (let x = 0; x <= W; x += 16) {
        const y = baseY + Math.sin(x * 0.004 + state.time * 0.35 + band * 1.7) * 34
          + Math.sin(x * 0.011 - state.time * 0.2) * 12;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      for (let x = W; x >= 0; x -= 16) {
        const y = baseY + 74 + Math.sin(x * 0.004 + state.time * 0.35 + band * 1.7) * 30;
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      const colors = ['rgba(52,255,170,0.20)', 'rgba(45,212,191,0.16)', 'rgba(167,139,250,0.15)'];
      ctx.fillStyle = colors[band];
      ctx.fill();
    }
    // Moon.
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(310 - state.skyOffset * 5, 84, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = pal.skyTop;
    ctx.beginPath();
    ctx.arc(324 - state.skyOffset * 5, 76, 26, 0, Math.PI * 2);
    ctx.fill();
  } else if (ambient === 'sunset') {
    const sx = W * 0.5 - state.skyOffset * 10;
    const sy = 300;
    const glow = ctx.createRadialGradient(sx, sy, 10, sx, sy, 260);
    glow.addColorStop(0, 'rgba(253,224,171,0.95)');
    glow.addColorStop(0.35, 'rgba(249,115,22,0.55)');
    glow.addColorStop(1, 'rgba(249,115,22,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sx - 280, sy - 280, 560, 560);
    ctx.fillStyle = '#ffedd5';
    ctx.beginPath();
    ctx.arc(sx, sy, 62, 0, Math.PI * 2);
    ctx.fill();
    // Volcano silhouette with a lava seam.
    ctx.fillStyle = pal.mountainNear;
    ctx.beginPath();
    ctx.moveTo(W * 0.62 - state.hillOffset * 16, 360);
    ctx.lineTo(W * 0.78 - state.hillOffset * 16, 150);
    ctx.lineTo(W * 0.86 - state.hillOffset * 16, 150);
    ctx.lineTo(W * 1.02 - state.hillOffset * 16, 360);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(W * 0.82 - state.hillOffset * 16, 152);
    ctx.lineTo(W * 0.86 - state.hillOffset * 16, 250);
    ctx.lineTo(W * 0.9 - state.hillOffset * 16, 356);
    ctx.stroke();
  } else {
    const sx = W * 0.82 - state.skyOffset * 8;
    const glow = ctx.createRadialGradient(sx, 110, 8, sx, 110, 190);
    glow.addColorStop(0, 'rgba(254,249,195,0.95)');
    glow.addColorStop(1, 'rgba(254,249,195,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sx - 200, -90, 400, 400);
    ctx.fillStyle = '#fef9c3';
    ctx.beginPath();
    ctx.arc(sx, 110, 44, 0, Math.PI * 2);
    ctx.fill();
    // Puffy clouds drifting with parallax.
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    for (let i = 0; i < 7; i++) {
      const cx = (((i * 230 + 90 - state.skyOffset * 22) % (W + 260)) + W + 260) % (W + 260) - 130;
      const cy = 62 + (i % 3) * 46;
      for (const [ox, oy, r] of [[0, 0, 34], [36, 6, 26], [-38, 8, 24], [8, -14, 24]]) {
        ctx.beginPath();
        ctx.arc(cx + ox, cy + oy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Two mountain ridges, wrapped silhouettes at different parallax rates.
  drawRidge(ctx, state, 0.35, 372, 120, pal.mountainFar, 7);
  drawRidge(ctx, state, 0.8, 392, 84, pal.mountainNear, 13);
}

function drawRidge(ctx, state, rate, baseY, amp, color, seed) {
  const off = ((state.hillOffset * 90 * rate) % 320 + 320) % 320;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-320, baseY);
  for (let x = -320; x <= W + 320; x += 40) {
    const i = Math.round((x + off) / 40);
    const h = Math.abs(Math.sin(i * seed * 1.37)) * amp + Math.abs(Math.sin(i * 0.9 + seed)) * amp * 0.4;
    ctx.lineTo(x + 20 - off, baseY - h);
    ctx.lineTo(x + 40 - off, baseY);
  }
  ctx.lineTo(W + 320, baseY + 30);
  ctx.lineTo(-320, baseY + 30);
  ctx.closePath();
  ctx.fill();
  // Snow / light caps on the near ridge of the glacier circuit.
  if (state.track.def.ambient === 'aurora' && rate > 0.5) {
    ctx.fillStyle = 'rgba(224,242,254,0.85)';
    for (let x = -320; x <= W + 320; x += 40) {
      const i = Math.round((x + off) / 40);
      const h = Math.abs(Math.sin(i * seed * 1.37)) * amp + Math.abs(Math.sin(i * 0.9 + seed)) * amp * 0.4;
      if (h > amp * 0.95) {
        ctx.beginPath();
        ctx.moveTo(x + 12 - off, baseY - h + 16);
        ctx.lineTo(x + 20 - off, baseY - h);
        ctx.lineTo(x + 28 - off, baseY - h + 16);
        ctx.closePath();
        ctx.fill();
      }
    }
  }
}

// ---------------------------------------------------------------- sprites --
function drawDecor(ctx, type, x, y, w, pal, seed, time) {
  let h = w;
  ctx.save();
  ctx.translate(x, y);
  if (type === 'pine' || type === 'deadpine') {
    ctx.fillStyle = '#5b3a29';
    ctx.fillRect(-w * 0.045, -h * 0.22, w * 0.09, h * 0.22);
    const layers = type === 'pine' ? ['#14532d', '#166534', '#15803d'] : ['#3f3f46', '#52525b', '#3f3f46'];
    for (let i = 0; i < 3; i++) {
      const lw = w * (0.62 - i * 0.16);
      const ly = -h * (0.18 + i * 0.26);
      ctx.fillStyle = layers[i];
      ctx.beginPath();
      ctx.moveTo(-lw / 2, ly);
      ctx.lineTo(0, ly - h * 0.42);
      ctx.lineTo(lw / 2, ly);
      ctx.closePath();
      ctx.fill();
      if (type === 'pine') {
        ctx.fillStyle = 'rgba(240,249,255,0.9)';
        ctx.beginPath();
        ctx.moveTo(-lw * 0.18, ly - h * 0.3);
        ctx.lineTo(0, ly - h * 0.42);
        ctx.lineTo(lw * 0.18, ly - h * 0.3);
        ctx.closePath();
        ctx.fill();
      }
    }
  } else if (type === 'palm') {
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = w * 0.07;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(w * 0.12, -h * 0.5, w * 0.3, -h * 0.78);
    ctx.stroke();
    ctx.strokeStyle = '#16a34a';
    ctx.lineWidth = w * 0.055;
    for (let i = 0; i < 6; i++) {
      const a = -0.3 - i * 0.5;
      ctx.beginPath();
      ctx.moveTo(w * 0.3, -h * 0.78);
      ctx.quadraticCurveTo(
        w * 0.3 + Math.cos(a) * w * 0.42, -h * 0.78 + Math.sin(a) * h * 0.3 - h * 0.12,
        w * 0.3 + Math.cos(a) * w * 0.62, -h * 0.78 + Math.sin(a) * h * 0.42 + h * 0.1,
      );
      ctx.stroke();
    }
    ctx.fillStyle = '#a16207';
    ctx.beginPath();
    ctx.arc(w * 0.26, -h * 0.74, w * 0.07, 0, Math.PI * 2);
    ctx.arc(w * 0.36, -h * 0.72, w * 0.06, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === 'lamp' || type === 'torch') {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-w * 0.03, -h * 0.85, w * 0.06, h * 0.85);
    const flicker = type === 'torch' ? 0.85 + Math.sin(time * 13 + seed * 40) * 0.15 : 1;
    const glow = ctx.createRadialGradient(0, -h * 0.92, 2, 0, -h * 0.92, w * 0.55 * flicker);
    glow.addColorStop(0, type === 'torch' ? 'rgba(251,146,60,0.9)' : 'rgba(165,243,252,0.9)');
    glow.addColorStop(1, 'rgba(165,243,252,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(-w * 0.6, -h * 1.5, w * 1.2, w * 1.2);
    ctx.fillStyle = type === 'torch' ? '#fdba74' : '#ecfeff';
    ctx.beginPath();
    ctx.arc(0, -h * 0.92, w * 0.11 * flicker, 0, Math.PI * 2);
    ctx.fill();
    if (type === 'lamp') {
      ctx.fillStyle = '#0e7490';
      ctx.beginPath();
      ctx.moveTo(-w * 0.16, -h * 1.02);
      ctx.lineTo(0, -h * 1.18);
      ctx.lineTo(w * 0.16, -h * 1.02);
      ctx.closePath();
      ctx.fill();
    }
  } else if (type === 'crystal') {
    const shards = [[0, 1, '#67e8f9'], [-0.22, 0.62, '#22d3ee'], [0.24, 0.5, '#a5f3fc']];
    for (const [ox, s, color] of shards) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(w * ox - w * 0.13 * s, 0);
      ctx.lineTo(w * ox, -h * s);
      ctx.lineTo(w * ox + w * 0.13 * s, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath();
      ctx.moveTo(w * ox, -h * s);
      ctx.lineTo(w * ox + w * 0.13 * s, 0);
      ctx.lineTo(w * ox + w * 0.02, 0);
      ctx.closePath();
      ctx.fill();
    }
  } else if (type === 'basalt') {
    ctx.fillStyle = '#292524';
    for (const [ox, s] of [[-0.2, 0.7], [0.02, 1], [0.24, 0.55]]) {
      ctx.fillRect(w * ox - w * 0.11, -h * s, w * 0.22, h * s);
      ctx.fillStyle = '#44403c';
      ctx.fillRect(w * ox - w * 0.11, -h * s, w * 0.22, h * 0.05);
      ctx.fillStyle = '#292524';
    }
    ctx.strokeStyle = 'rgba(249,115,22,0.8)';
    ctx.lineWidth = Math.max(1, w * 0.02);
    ctx.beginPath();
    ctx.moveTo(0, -h * 0.9);
    ctx.lineTo(w * 0.06, -h * 0.4);
    ctx.lineTo(-w * 0.02, 0);
    ctx.stroke();
  } else if (type === 'umbrella') {
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = w * 0.04;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w * 0.08, -h * 0.72);
    ctx.stroke();
    const colors = ['#f43f5e', '#ffffff', '#f59e0b', '#ffffff'];
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = colors[i];
      ctx.beginPath();
      ctx.moveTo(w * 0.08, -h * 0.78);
      ctx.arc(w * 0.08, -h * 0.72, w * 0.55, Math.PI + i * Math.PI / 4, Math.PI + (i + 1) * Math.PI / 4);
      ctx.closePath();
      ctx.fill();
    }
  } else if (type === 'coral') {
    ctx.strokeStyle = '#fb7185';
    ctx.lineWidth = w * 0.09;
    ctx.lineCap = 'round';
    for (const [ox, lean, s] of [[0, 0, 1], [-0.2, -0.3, 0.7], [0.2, 0.35, 0.6]]) {
      ctx.beginPath();
      ctx.moveTo(w * ox, 0);
      ctx.quadraticCurveTo(w * (ox + lean * 0.4), -h * s * 0.6, w * (ox + lean), -h * s);
      ctx.stroke();
    }
    ctx.fillStyle = '#fda4af';
    ctx.beginPath();
    ctx.arc(0, -h, w * 0.08, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === 'sign') {
    ctx.fillStyle = '#334155';
    ctx.fillRect(-w * 0.035, -h * 0.62, w * 0.07, h * 0.62);
    ctx.fillStyle = pal.sign;
    roundRect(ctx, -w * 0.52, -h * 1.05, w * 1.04, h * 0.46, w * 0.06);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(1, w * 0.03);
    ctx.stroke();
    if (w > 46) {
      const labels = ['COMET GP', 'DRIFT!', 'BOOST →', 'AURORA', 'ITEMS', 'GO GO GO'];
      text(ctx, labels[Math.floor(seed * labels.length) % labels.length], 0, -h * 0.82, w * 0.19, '#ffffff', 'center', 900);
    }
  } else if (type === 'gantry') {
    // Start/finish arch spanning the road; width here is road-scaled,
    // so height uses a squashed unit or the banner leaves the screen.
    const span = w * 2.6;
    h = w * 0.52;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-span / 2 - w * 0.08, -h * 1.55, w * 0.16, h * 1.55);
    ctx.fillRect(span / 2 - w * 0.08, -h * 1.55, w * 0.16, h * 1.55);
    ctx.fillStyle = pal.sign;
    roundRect(ctx, -span / 2 - w * 0.14, -h * 1.92, span + w * 0.28, h * 0.42, w * 0.05);
    ctx.fill();
    // Checker strip under the banner.
    const cells = 16;
    for (let i = 0; i < cells; i++) {
      ctx.fillStyle = i % 2 ? '#0f172a' : '#f8fafc';
      ctx.fillRect(-span / 2 + (span / cells) * i, -h * 1.5, span / cells, h * 0.1);
    }
    if (w > 30) text(ctx, 'GLACIER COMET GP', 0, -h * 1.71, Math.min(w * 0.34, 54), '#ffffff', 'center', 900);
    // Hanging lamps.
    for (let i = 0; i < 5; i++) {
      const lx = -span / 2 + span * (i + 0.5) / 5;
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(lx, -h * 1.42, Math.max(2, w * 0.045), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawObstacle(ctx, type, x, y, w) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(2,6,23,0.3)';
  ctx.beginPath();
  ctx.ellipse(0, 0, w * 0.5, w * 0.12, 0, 0, Math.PI * 2);
  ctx.fill();
  if (type === 'barrel') {
    ctx.fillStyle = '#b45309';
    roundRect(ctx, -w * 0.34, -w * 0.85, w * 0.68, w * 0.85, w * 0.1);
    ctx.fill();
    ctx.fillStyle = '#78350f';
    ctx.fillRect(-w * 0.34, -w * 0.62, w * 0.68, w * 0.1);
    ctx.fillRect(-w * 0.34, -w * 0.28, w * 0.68, w * 0.1);
    ctx.fillStyle = '#fde68a';
    ctx.fillRect(-w * 0.34, -w * 0.85, w * 0.68, w * 0.12);
  } else {
    const main = type === 'lavarock' ? '#44403c' : '#bae6fd';
    const shade = type === 'lavarock' ? '#292524' : '#7dd3fc';
    ctx.fillStyle = main;
    ctx.beginPath();
    ctx.moveTo(-w * 0.5, 0);
    ctx.lineTo(-w * 0.28, -w * 0.62);
    ctx.lineTo(w * 0.05, -w * 0.9);
    ctx.lineTo(w * 0.42, -w * 0.5);
    ctx.lineTo(w * 0.5, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.moveTo(w * 0.05, -w * 0.9);
    ctx.lineTo(w * 0.42, -w * 0.5);
    ctx.lineTo(w * 0.5, 0);
    ctx.lineTo(w * 0.08, 0);
    ctx.closePath();
    ctx.fill();
    if (type === 'lavarock') {
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = Math.max(1, w * 0.04);
      ctx.beginPath();
      ctx.moveTo(-w * 0.1, -w * 0.7);
      ctx.lineTo(w * 0.05, -w * 0.3);
      ctx.stroke();
    }
  }
  ctx.restore();
}

// -------------------------------------------------------------------- kart --
export function drawKart(ctx, x, y, w, racer, opts = {}) {
  const h = w * 0.78;
  const steer = opts.steer || 0;
  const drift = opts.drift || 0;
  const time = opts.time || 0;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(drift * 0.16 + steer * 0.03);
  // Shadow.
  ctx.fillStyle = 'rgba(2,6,23,0.38)';
  ctx.beginPath();
  ctx.ellipse(0, 0, w * 0.52, w * 0.13, 0, 0, Math.PI * 2);
  ctx.fill();
  if (racer.starTimer > 0) {
    const glow = ctx.createRadialGradient(0, -h * 0.4, 4, 0, -h * 0.4, w * 0.85);
    glow.addColorStop(0, 'rgba(250,204,21,0.75)');
    glow.addColorStop(1, 'rgba(250,204,21,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(-w, -h * 1.3, w * 2, h * 1.5);
  }
  // Exhaust flames while boosting.
  if (opts.boosting) {
    for (const side of [-1, 1]) {
      const flick = 0.8 + Math.sin(time * 42 + side * 3) * 0.3;
      const flame = ctx.createLinearGradient(side * w * 0.24, -h * 0.16, side * w * 0.24, h * 0.34 * flick);
      flame.addColorStop(0, '#fef9c3');
      flame.addColorStop(0.45, '#38bdf8');
      flame.addColorStop(1, 'rgba(56,189,248,0)');
      ctx.fillStyle = flame;
      ctx.beginPath();
      ctx.moveTo(side * w * 0.17, -h * 0.14);
      ctx.lineTo(side * w * 0.24, h * 0.36 * flick);
      ctx.lineTo(side * w * 0.31, -h * 0.14);
      ctx.closePath();
      ctx.fill();
    }
  }
  // Rear wheels with hubcaps; front wheels peek at the sides.
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#111827';
    roundRect(ctx, side * w * 0.5 - w * 0.11, -h * 0.42, w * 0.22, h * 0.42, w * 0.07);
    ctx.fill();
    ctx.fillStyle = '#374151';
    roundRect(ctx, side * w * 0.5 - w * 0.11, -h * 0.42, w * 0.22, h * 0.1, w * 0.05);
    ctx.fill();
    ctx.fillStyle = racer.trim;
    ctx.beginPath();
    ctx.arc(side * w * 0.5, -h * 0.17, w * 0.055, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1f2937';
    roundRect(ctx, side * w * 0.42 - w * 0.07, -h * 0.66, w * 0.14, h * 0.26, w * 0.05);
    ctx.fill();
  }
  // Body: nose cone, side pods, cockpit surround.
  ctx.fillStyle = racer.body;
  ctx.beginPath();
  ctx.moveTo(-w * 0.3, -h * 0.06);
  ctx.quadraticCurveTo(-w * 0.42, -h * 0.52, -w * 0.2, -h * 0.72);
  ctx.lineTo(w * 0.2, -h * 0.72);
  ctx.quadraticCurveTo(w * 0.42, -h * 0.52, w * 0.3, -h * 0.06);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.moveTo(-w * 0.3, -h * 0.06);
  ctx.quadraticCurveTo(-w * 0.42, -h * 0.52, -w * 0.2, -h * 0.72);
  ctx.lineTo(-w * 0.05, -h * 0.72);
  ctx.quadraticCurveTo(-w * 0.2, -h * 0.4, -w * 0.12, -h * 0.06);
  ctx.closePath();
  ctx.fill();
  // Racing stripe and number roundel.
  ctx.fillStyle = racer.trim;
  ctx.fillRect(-w * 0.055, -h * 0.7, w * 0.11, h * 0.62);
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(0, -h * 0.3, w * 0.13, 0, Math.PI * 2);
  ctx.fill();
  if (w > 52) text(ctx, String(racer.index + 1), 0, -h * 0.3, w * 0.17, '#0f172a', 'center', 900, false);
  // Spoiler on struts.
  ctx.fillStyle = '#1f2937';
  ctx.fillRect(-w * 0.3, -h * 0.62, w * 0.07, h * 0.3);
  ctx.fillRect(w * 0.23, -h * 0.62, w * 0.07, h * 0.3);
  ctx.fillStyle = racer.body;
  roundRect(ctx, -w * 0.46, -h * 0.78, w * 0.92, h * 0.14, w * 0.04);
  ctx.fill();
  ctx.fillStyle = 'rgba(15,23,42,0.85)';
  roundRect(ctx, -w * 0.46, -h * 0.78, w * 0.92, h * 0.05, w * 0.02);
  ctx.fill();
  // Driver: suit, arms to the wheel, helmet with visor stripe.
  ctx.fillStyle = racer.body;
  ctx.beginPath();
  ctx.ellipse(0, -h * 0.68, w * 0.19, h * 0.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = racer.body;
  ctx.lineWidth = w * 0.085;
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * w * 0.15, -h * 0.74);
    ctx.lineTo(side * w * 0.2, -h * 0.92);
    ctx.stroke();
  }
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = w * 0.045;
  ctx.beginPath();
  ctx.arc(0, -h * 0.94, w * 0.15, Math.PI * 0.15, Math.PI * 0.85, true);
  ctx.stroke();
  const helmetY = -h * 1.02 + Math.sin(time * 9 + racer.bounce) * h * 0.012;
  ctx.fillStyle = racer.helmet;
  ctx.beginPath();
  ctx.arc(steer * w * 0.03, helmetY, w * 0.17, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = racer.body;
  ctx.beginPath();
  ctx.arc(steer * w * 0.03, helmetY, w * 0.17, Math.PI * 1.08, Math.PI * 1.92);
  ctx.lineTo(steer * w * 0.03, helmetY);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(15,23,42,0.9)';
  roundRect(ctx, steer * w * 0.03 - w * 0.13, helmetY - h * 0.045, w * 0.26, h * 0.09, w * 0.04);
  ctx.fill();
  ctx.fillStyle = 'rgba(125,211,252,0.85)';
  ctx.fillRect(steer * w * 0.03 - w * 0.1, helmetY - h * 0.035, w * 0.09, h * 0.035);
  // Spin stars orbiting a dizzy driver.
  if (racer.spinTimer > 0) {
    ctx.fillStyle = '#fde047';
    for (let i = 0; i < 3; i++) {
      const a = time * 7 + i * (Math.PI * 2 / 3);
      const sx = Math.cos(a) * w * 0.24;
      const sy = helmetY - h * 0.22 + Math.sin(a) * h * 0.05;
      drawStar(ctx, sx, sy, w * 0.055, '#fde047');
    }
  }
  if (racer.shieldTimer > 0) {
    ctx.strokeStyle = 'rgba(125,211,252,0.9)';
    ctx.lineWidth = Math.max(2, w * 0.02);
    ctx.fillStyle = 'rgba(125,211,252,0.16)';
    ctx.beginPath();
    ctx.arc(0, -h * 0.55, w * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.arc(0, -h * 0.55, w * 0.55, Math.PI * 1.15, Math.PI * 1.55);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawStar(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.45;
    const a = -Math.PI / 2 + i * Math.PI / 5;
    const px = x + Math.cos(a) * rad;
    const py = y + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

// --------------------------------------------------------------- item icon --
export function drawItemIcon(ctx, id, x, y, size) {
  const item = ITEM_BY_ID[id];
  if (!item) return;
  ctx.save();
  ctx.translate(x, y);
  const s = size;
  if (id === 'magnet') {
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = s * 0.34;
    ctx.beginPath();
    ctx.arc(0, -s * 0.05, s * 0.34, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = '#e5e7eb';
    ctx.fillRect(-s * 0.51, -s * 0.08, s * 0.34, s * 0.42);
    ctx.fillRect(s * 0.17, -s * 0.08, s * 0.34, s * 0.42);
  } else if (id === 'bubble') {
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = s * 0.09;
    ctx.fillStyle = 'rgba(125,211,252,0.3)';
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.44, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.34, Math.PI * 1.1, Math.PI * 1.5);
    ctx.stroke();
  } else if (id === 'rocket') {
    ctx.rotate(0.7);
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.55);
    ctx.quadraticCurveTo(s * 0.24, -s * 0.15, s * 0.2, s * 0.3);
    ctx.lineTo(-s * 0.2, s * 0.3);
    ctx.quadraticCurveTo(-s * 0.24, -s * 0.15, 0, -s * 0.55);
    ctx.fill();
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.moveTo(-s * 0.2, s * 0.12);
    ctx.lineTo(-s * 0.42, s * 0.48);
    ctx.lineTo(-s * 0.08, s * 0.34);
    ctx.closePath();
    ctx.moveTo(s * 0.2, s * 0.12);
    ctx.lineTo(s * 0.42, s * 0.48);
    ctx.lineTo(s * 0.08, s * 0.34);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#0ea5e9';
    ctx.beginPath();
    ctx.arc(0, -s * 0.12, s * 0.11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(-s * 0.12, s * 0.34);
    ctx.lineTo(0, s * 0.62);
    ctx.lineTo(s * 0.12, s * 0.34);
    ctx.closePath();
    ctx.fill();
  } else if (id === 'oil') {
    ctx.fillStyle = '#312e81';
    ctx.beginPath();
    ctx.ellipse(0, s * 0.22, s * 0.46, s * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4338ca';
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.5);
    ctx.quadraticCurveTo(s * 0.3, -s * 0.02, s * 0.24, s * 0.18);
    ctx.quadraticCurveTo(s * 0.12, s * 0.36, 0, s * 0.36);
    ctx.quadraticCurveTo(-s * 0.12, s * 0.36, -s * 0.24, s * 0.18);
    ctx.quadraticCurveTo(-s * 0.3, -s * 0.02, 0, -s * 0.5);
    ctx.fill();
    ctx.fillStyle = 'rgba(196,181,253,0.9)';
    ctx.beginPath();
    ctx.ellipse(-s * 0.09, s * 0.08, s * 0.06, s * 0.13, 0.3, 0, Math.PI * 2);
    ctx.fill();
  } else if (id === 'star') {
    drawStar(ctx, 0, 0, s * 0.52, '#facc15');
    drawStar(ctx, 0, 0, s * 0.36, '#fde68a');
    ctx.fillStyle = '#92400e';
    ctx.beginPath();
    ctx.arc(-s * 0.11, -s * 0.04, s * 0.045, 0, Math.PI * 2);
    ctx.arc(s * 0.11, -s * 0.04, s * 0.045, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = s * 0.045;
    ctx.beginPath();
    ctx.arc(0, s * 0.05, s * 0.13, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
  } else if (id === 'thunder') {
    ctx.fillStyle = '#b45309';
    ctx.beginPath();
    ctx.ellipse(0, 0, s * 0.42, s * 0.36, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.ellipse(0, -s * 0.1, s * 0.38, s * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(s * 0.08, -s * 0.62);
    ctx.lineTo(-s * 0.2, -s * 0.02);
    ctx.lineTo(s * 0.02, -s * 0.02);
    ctx.lineTo(-s * 0.1, s * 0.42);
    ctx.lineTo(s * 0.3, -s * 0.18);
    ctx.lineTo(s * 0.06, -s * 0.18);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

// ---------------------------------------------------------------- road pass --
function renderSegment(ctx, state, seg) {
  const pal = state.track.def.palette;
  const p1 = seg.p1.screen;
  const p2 = seg.p2.screen;
  const r1 = p1.w / 7;
  const r2 = p2.w / 7;
  const l1 = p1.w / 34;
  const l2 = p2.w / 34;
  const ground = seg.alt ? pal.groundA : pal.groundB;
  ctx.fillStyle = ground;
  ctx.fillRect(0, p2.y, W, p1.y - p2.y);
  // Frozen lake sheen stripes on the glacier, lava cracks on the caldera.
  if (seg.alt && state.track.def.ambient === 'aurora') {
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(0, p2.y, W, Math.max(1, (p1.y - p2.y) * 0.3));
  }
  polygon(ctx, p1.x - p1.w - r1, p1.y, p1.x - p1.w, p1.y, p2.x - p2.w, p2.y, p2.x - p2.w - r2, p2.y,
    seg.alt ? pal.rumbleA : pal.rumbleB);
  polygon(ctx, p1.x + p1.w + r1, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x + p2.w + r2, p2.y,
    seg.alt ? pal.rumbleA : pal.rumbleB);
  polygon(ctx, p1.x - p1.w, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x - p2.w, p2.y,
    seg.boost ? '#155e75' : seg.alt ? pal.roadA : pal.roadB);
  if (seg.boost) {
    // Glowing chevrons on boost pads.
    ctx.fillStyle = `rgba(103,232,249,${0.55 + 0.35 * Math.sin(state.time * 10 + seg.index)})`;
    const midY = (p1.y + p2.y) / 2;
    const midW = (p1.w + p2.w) / 2;
    const midX = (p1.x + p2.x) / 2;
    const hh = Math.max(2, (p1.y - p2.y) * 0.55);
    ctx.beginPath();
    ctx.moveTo(midX - midW * 0.55, midY + hh / 2);
    ctx.lineTo(midX, midY - hh / 2);
    ctx.lineTo(midX + midW * 0.55, midY + hh / 2);
    ctx.lineTo(midX + midW * 0.38, midY + hh / 2);
    ctx.lineTo(midX, midY - hh * 0.08);
    ctx.lineTo(midX - midW * 0.38, midY + hh / 2);
    ctx.closePath();
    ctx.fill();
  }
  if (seg.alt) {
    for (const laneX of [-1 / 3, 1 / 3]) {
      polygon(ctx,
        p1.x + p1.w * laneX - l1 / 2, p1.y, p1.x + p1.w * laneX + l1 / 2, p1.y,
        p2.x + p2.w * laneX + l2 / 2, p2.y, p2.x + p2.w * laneX - l2 / 2, p2.y,
        pal.lane);
    }
  }
  // Start/finish checker band.
  if (seg.index < 2) {
    const cells = 10;
    for (let i = 0; i < cells; i++) {
      const fx1 = -1 + (2 / cells) * i;
      const fx2 = -1 + (2 / cells) * (i + 1);
      polygon(ctx,
        p1.x + p1.w * fx1, p1.y, p1.x + p1.w * fx2, p1.y,
        p2.x + p2.w * fx2, p2.y, p2.x + p2.w * fx1, p2.y,
        (i + seg.index) % 2 ? '#0f172a' : '#f8fafc');
    }
  }
  if (seg.fog > 0.02) {
    ctx.fillStyle = pal.fog;
    ctx.globalAlpha = seg.fog * 0.72;
    ctx.fillRect(0, p2.y, W, p1.y - p2.y);
    ctx.globalAlpha = 1;
  }
}

export function drawRace(ctx, state, ui = {}) {
  const p = state.player;
  const position = ((p.z - PLAYER_Z) % state.trackLength + state.trackLength) % state.trackLength;
  const baseSegment = findSegment(state.track, position);
  const basePercent = ((position % SEG_LEN) + SEG_LEN) % SEG_LEN / SEG_LEN;
  const playerSegment = findSegment(state.track, p.z);
  const playerPercent = ((p.z % SEG_LEN) + SEG_LEN) % SEG_LEN / SEG_LEN;
  const playerY = lerp(playerSegment.p1.world.y, playerSegment.p2.world.y, playerPercent);

  ctx.save();
  if (state.shake > 0.01) {
    ctx.translate((Math.random() - 0.5) * state.shake * 22, (Math.random() - 0.5) * state.shake * 16);
  }
  drawSky(ctx, state);

  let maxY = H;
  let x = 0;
  let dx = -(baseSegment.curve * basePercent);
  const drawn = [];
  for (let n = 0; n < DRAW_DISTANCE; n++) {
    const seg = state.segments[(baseSegment.index + n) % state.segments.length];
    seg.looped = seg.index < baseSegment.index;
    seg.fog = Math.pow(n / DRAW_DISTANCE, 2.1);
    seg.clip = maxY;
    const camZ = position - (seg.looped ? state.trackLength : 0);
    project(seg.p1, p.offset * ROAD_WIDTH - x, playerY + CAMERA_HEIGHT, camZ);
    project(seg.p2, p.offset * ROAD_WIDTH - x - dx, playerY + CAMERA_HEIGHT, camZ);
    x += dx;
    dx += seg.curve;
    if (seg.p1.camera.z <= CAMERA_DEPTH || seg.p2.screen.y >= seg.p1.screen.y || seg.p2.screen.y >= maxY) {
      continue;
    }
    renderSegment(ctx, state, seg);
    maxY = seg.p1.screen.y;
    drawn.push(seg);
  }

  // Back-to-front: decor, obstacles, boxes, hazards, projectiles, karts.
  const boxesBySeg = new Map();
  for (const box of state.track.boxes) {
    if (!box.active) continue;
    if (!boxesBySeg.has(box.seg)) boxesBySeg.set(box.seg, []);
    boxesBySeg.get(box.seg).push(box);
  }
  for (let n = drawn.length - 1; n >= 0; n--) {
    const seg = drawn[n];
    for (const sprite of seg.sprites) {
      const scale = seg.p1.screen.scale;
      const destX = seg.p1.screen.x + (scale * sprite.offset * ROAD_WIDTH * W) / 2;
      const destY = seg.p1.screen.y;
      let destW = sprite.type === 'gantry'
        ? seg.p1.screen.w
        : 1180 * sprite.scale * scale * W / 2;
      if (destW < 2 || destX < -destW * 2 || destX > W + destW * 2) continue;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, seg.clip);
      ctx.clip();
      drawDecor(ctx, sprite.type, destX, destY, destW, state.track.def.palette, sprite.seed, state.time);
      ctx.restore();
    }
    for (const ob of seg.obstacles) {
      const scale = seg.p1.screen.scale;
      const destX = seg.p1.screen.x + (scale * ob.offset * ROAD_WIDTH * W) / 2;
      const destW = 620 * scale * W / 2;
      if (destW < 3) continue;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, seg.clip);
      ctx.clip();
      drawObstacle(ctx, ob.type, destX, seg.p1.screen.y, destW);
      ctx.restore();
    }
    const segBoxes = boxesBySeg.get(seg.index);
    if (segBoxes) {
      for (const box of segBoxes) {
        const scale = seg.p1.screen.scale;
        const destX = seg.p1.screen.x + (scale * box.offset * ROAD_WIDTH * W) / 2;
        const size = 560 * scale * W / 2;
        if (size < 4) continue;
        const bob = Math.sin(state.time * 3.4 + seg.index) * size * 0.08;
        drawItemBox(ctx, destX, seg.p1.screen.y - size * 0.62 + bob, size, state.time);
      }
    }
    // Oil hazards sitting on this segment.
    for (const hz of state.hazards) {
      const hzSeg = findSegment(state.track, hz.z);
      if (hzSeg !== seg) continue;
      const scale = seg.p1.screen.scale;
      const destX = seg.p1.screen.x + (scale * hz.offset * ROAD_WIDTH * W) / 2;
      const wdt = 760 * scale * W / 2;
      ctx.fillStyle = 'rgba(49,46,129,0.88)';
      ctx.beginPath();
      ctx.ellipse(destX, seg.p1.screen.y, wdt * 0.5, wdt * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(196,181,253,0.5)';
      ctx.beginPath();
      ctx.ellipse(destX - wdt * 0.14, seg.p1.screen.y - wdt * 0.03, wdt * 0.16, wdt * 0.05, -0.2, 0, Math.PI * 2);
      ctx.fill();
    }
    // Rival karts on this segment.
    for (const racer of state.racers) {
      if (racer.isPlayer || racer.z < -1e8) continue;
      const rSeg = findSegment(state.track, racer.z);
      if (rSeg !== seg) continue;
      const pct = (((racer.z % SEG_LEN) + SEG_LEN) % SEG_LEN) / SEG_LEN;
      const scale = lerp(seg.p1.screen.scale, seg.p2.screen.scale, pct);
      const destX = lerp(seg.p1.screen.x, seg.p2.screen.x, pct)
        + (scale * racer.offset * ROAD_WIDTH * W) / 2;
      const destY = lerp(seg.p1.screen.y, seg.p2.screen.y, pct);
      const destW = 640 * scale * W / 2;
      if (destW < 4 || destX < -destW || destX > W + destW) continue;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, seg.clip + 4);
      ctx.clip();
      drawKart(ctx, destX, destY, destW, racer, {
        steer: racer.steerVisual,
        drift: racer.driftDir,
        boosting: racer.boostTimer > 0,
        time: state.time,
      });
      ctx.restore();
      if (destW > 74 && state.phase !== 'countdown') {
        // Name plate for nearby rivals.
        ctx.fillStyle = 'rgba(2,6,23,0.55)';
        const label = `${racer.position} ${racer.name}`;
        ctx.font = '800 15px "Segoe UI", system-ui, sans-serif';
        const tw = ctx.measureText(label).width + 16;
        roundRect(ctx, destX - tw / 2, destY - destW * 1.32, tw, 22, 11);
        ctx.fill();
        ctx.fillStyle = racer.body;
        ctx.beginPath();
        ctx.arc(destX - tw / 2 + 12, destY - destW * 1.32 + 11, 5, 0, Math.PI * 2);
        ctx.fill();
        text(ctx, label, destX + 6, destY - destW * 1.32 + 11, 15, '#ffffff', 'center', 800, false);
      }
    }
  }

  // Projectiles and particles float above the road pass.
  for (const proj of state.projectiles) {
    let rel = (proj.z - p.z) % state.trackLength; if (rel < -state.trackLength/2) rel += state.trackLength; if (rel > state.trackLength/2) rel -= state.trackLength;
    if (rel < 0 || rel > DRAW_DISTANCE * SEG_LEN) continue;
    const seg = findSegment(state.track, proj.z);
    const scale = seg.p1.screen.scale;
    const destX = seg.p1.screen.x + (scale * proj.offset * ROAD_WIDTH * W) / 2;
    const destY = seg.p1.screen.y - 620 * scale * W / 2 * 0.55;
    const size = Math.max(8, 420 * scale * W / 2);
    ctx.save();
    ctx.translate(destX, destY + Math.sin(state.time * 16 + proj.wobble) * size * 0.08);
    ctx.rotate(Math.PI / 2.4);
    drawItemIcon(ctx, 'rocket', 0, 0, size);
    ctx.restore();
  }
  for (const pt of state.particles) {
    let rel = (pt.z - p.z) % state.trackLength; if (rel < -state.trackLength/2) rel += state.trackLength; if (rel > state.trackLength/2) rel -= state.trackLength;
    if (rel < -400 || rel > DRAW_DISTANCE * SEG_LEN) continue;
    const seg = findSegment(state.track, pt.z);
    if (!seg.p1.screen.scale) continue;
    const scale = seg.p1.screen.scale;
    const destX = seg.p1.screen.x + (scale * pt.offset * ROAD_WIDTH * W) / 2;
    const destY = seg.p1.screen.y - pt.y * scale * H / 2;
    const size = Math.max(2, pt.size * scale * W / 2);
    ctx.globalAlpha = clamp(1 - pt.life / pt.maxLife, 0, 1) * 0.75;
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(destX, destY, size / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // Player kart, big at the bottom, leaning and bouncing with the road.
  const speedPercent = p.speed / MAX_SPEED;
  const bounce = Math.sin(p.bounce) * (1.5 + speedPercent * 3.2) * (p.offroad ? 2.1 : 1);
  const hillBounce = (playerSegment.p2.world.y - playerSegment.p1.world.y) * speedPercent * 0.012;
  const playerW = 302;
  const playerX = W / 2 + p.steerVisual * 26 + (p.driftDir * 18);
  const kartY = H - 26 + bounce - hillBounce;
  if (p.magnetTimer > 0) {
    // Magnet arcs reaching toward the kart ahead.
    ctx.strokeStyle = 'rgba(248,113,113,0.75)';
    ctx.lineWidth = 4;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(playerX, kartY - 150, 90 + i * 46 + Math.sin(state.time * 9) * 8, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    }
  }
  drawKart(ctx, playerX, kartY, playerW, p, {
    steer: p.steerVisual,
    drift: p.driftDir,
    boosting: p.boostTimer > 0,
    time: state.time,
  });

  // Speed lines and vignette while boosting.
  if (p.boostTimer > 0 || p.starTimer > 0) {
    ctx.strokeStyle = p.starTimer > 0 ? 'rgba(250,204,21,0.5)' : 'rgba(165,243,252,0.45)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + Math.sin(state.time * 3 + i) * 0.1;
      const r1 = 330 + ((state.time * 900 + i * 137) % 260);
      const r2 = r1 + 70 + speedPercent * 90;
      ctx.beginPath();
      ctx.moveTo(W / 2 + Math.cos(a) * r1 * 1.5, H / 2 + Math.sin(a) * r1);
      ctx.lineTo(W / 2 + Math.cos(a) * r2 * 1.5, H / 2 + Math.sin(a) * r2);
      ctx.stroke();
    }
  }
  const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
  vig.addColorStop(0, 'rgba(2,6,23,0)');
  vig.addColorStop(1, 'rgba(2,6,23,0.34)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  ctx.restore();
  if (!ui.hideHud) drawHUD(ctx, state, ui);
}

function drawItemBox(ctx, x, y, size, time) {
  const spin = Math.sin(time * 2.6 + x * 0.01) * 0.24;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(spin);
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, size * 0.95);
  glow.addColorStop(0, 'rgba(240,171,252,0.65)');
  glow.addColorStop(1, 'rgba(240,171,252,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(-size, -size, size * 2, size * 2);
  const grad = ctx.createLinearGradient(-size / 2, -size / 2, size / 2, size / 2);
  grad.addColorStop(0, '#f0abfc');
  grad.addColorStop(0.5, '#a855f7');
  grad.addColorStop(1, '#06b6d4');
  ctx.fillStyle = grad;
  roundRect(ctx, -size / 2, -size / 2, size, size, size * 0.16);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(2, size * 0.06);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(-size / 2, -size / 2, size, size * 0.3);
  if (size > 26) text(ctx, '?', 0, size * 0.04, size * 0.72, '#ffffff', 'center', 900);
  ctx.restore();
}

// --------------------------------------------------------------------- HUD --
function panel(ctx, x, y, w, h, alpha = 0.55) {
  ctx.fillStyle = `rgba(2,6,23,${alpha})`;
  roundRect(ctx, x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(148,197,255,0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawHUD(ctx, state, ui) {
  const p = state.player;
  // Position + lap, top-left, readable at thumbnail size.
  panel(ctx, 18, 16, 196, 104);
  text(ctx, ordinal(p.position), 36, 58, 56, '#ffffff', 'left', 900);
  text(ctx, `/ ${state.mode === 'trial' ? 1 : 12}`, 128, 66, 24, '#a5c8e8', 'left', 800);
  text(ctx, `LAP ${clamp(p.lap, 1, state.laps)}/${state.laps}`, 36, 102, 25, '#facc15', 'left', 900);
  // Timer block, top-centre.
  panel(ctx, W / 2 - 150, 16, 300, 76);
  text(ctx, formatTime(state.raceTime), W / 2, 44, 36, '#ffffff', 'center', 900);
  const best = state.bestLap === null ? '--:--.---' : formatTime(state.bestLap);
  text(ctx, `BEST ${best}`, W / 2, 76, 18, '#7dd3fc', 'center', 800);
  // Circuit name + mode, under the timer.
  text(ctx, `${state.track.def.name.toUpperCase()} · ${ui.modeLabel || ''}`, W / 2, 112, 17, 'rgba(226,242,255,0.92)', 'center', 800);

  // Minimap, top-right.
  panel(ctx, W - 196, 16, 178, 150);
  const pts = state.track.minimap;
  ctx.strokeStyle = 'rgba(226,242,255,0.9)';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  pts.forEach((pt, i) => {
    const mx = W - 182 + pt.x * 150;
    const my = 30 + pt.y * 122;
    if (i === 0) ctx.moveTo(mx, my); else ctx.lineTo(mx, my);
  });
  ctx.closePath();
  ctx.stroke();
  for (const racer of state.racers) {
    if (racer.z < -1e8) continue;
    const frac = (((racer.z % state.trackLength) + state.trackLength) % state.trackLength) / state.trackLength;
    const pt = pts[Math.floor(frac * pts.length) % pts.length];
    ctx.fillStyle = racer.isPlayer ? '#ffffff' : racer.body;
    ctx.beginPath();
    ctx.arc(W - 182 + pt.x * 150, 30 + pt.y * 122, racer.isPlayer ? 6 : 4, 0, Math.PI * 2);
    ctx.fill();
    if (racer.isPlayer) {
      ctx.strokeStyle = '#06b6d4';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
  }

  // Position tower, right side.
  if (state.mode !== 'trial' && state.ranked) {
    const tx = W - 196;
    const ty = 178;
    panel(ctx, tx, ty, 178, 12 * 27 + 16, 0.48);
    state.ranked.forEach((racer, i) => {
      const ry = ty + 22 + i * 27;
      if (racer.isPlayer) {
        ctx.fillStyle = 'rgba(6,182,212,0.35)';
        roundRect(ctx, tx + 6, ry - 12, 166, 24, 8);
        ctx.fill();
      }
      text(ctx, String(i + 1), tx + 16, ry, 17, '#a5c8e8', 'left', 800, false);
      ctx.fillStyle = racer.body;
      ctx.beginPath();
      ctx.arc(tx + 44, ry, 7, 0, Math.PI * 2);
      ctx.fill();
      text(ctx, racer.name, tx + 58, ry, 17, racer.isPlayer ? '#ffffff' : '#dbeafe', 'left', 800, false);
      if (racer.item) drawItemIcon(ctx, racer.item, tx + 158, ry, 20);
      if (racer.finished) text(ctx, '🏁', tx + 158, ry, 15, '#ffffff', 'center', 800, false);
    });
  }

  // Item slot, bottom-left: roulette spin, held item, or empty prompt.
  panel(ctx, 18, H - 138, 122, 122, 0.6);
  if (p.roulette > 0 && p.rouletteShown) {
    drawItemIcon(ctx, p.rouletteShown, 79, H - 86, 76);
    text(ctx, 'ROLLING…', 79, H - 30, 15, '#f0abfc', 'center', 900);
  } else if (p.item) {
    const item = ITEM_BY_ID[p.item];
    ctx.fillStyle = 'rgba(250,204,21,0.18)';
    roundRect(ctx, 26, H - 130, 106, 106, 12);
    ctx.fill();
    drawItemIcon(ctx, p.item, 79, H - 88, 78);
    text(ctx, item.name.split(' ')[0].toUpperCase(), 79, H - 32, 16, '#facc15', 'center', 900);
  } else {
    text(ctx, '?', 79, H - 88, 54, 'rgba(165,200,232,0.55)', 'center', 900, false);
    text(ctx, state.mode === 'trial' ? 'NO ITEMS' : 'GRAB A BOX', 79, H - 32, 14, '#a5c8e8', 'center', 800);
  }
  if (p.item) text(ctx, 'E = USE', 79, H - 152, 15, '#ffffff', 'center', 900);

  // Drift charge meter above the item slot.
  if (p.driftDir !== 0 || p.driftCharge > 0) {
    panel(ctx, 18, H - 196, 220, 40, 0.55);
    text(ctx, 'DRIFT', 30, H - 176, 16, '#ffffff', 'left', 900, false);
    ctx.fillStyle = 'rgba(148,197,255,0.25)';
    roundRect(ctx, 92, H - 186, 132, 18, 9);
    ctx.fill();
    const frac = clamp(p.driftCharge / 1.15, 0, 1);
    ctx.fillStyle = p.driftTier === 2 ? '#f97316' : p.driftTier === 1 ? '#38bdf8' : '#e2e8f0';
    if (frac > 0) {
      roundRect(ctx, 92, H - 186, 132 * frac, 18, 9);
      ctx.fill();
    }
  }

  // Speedometer, bottom-right.
  const kmh = Math.round((p.speed / MAX_SPEED) * 168);
  panel(ctx, W - 196, H - 122, 178, 106, 0.55);
  text(ctx, String(kmh), W - 108, H - 82, 58, p.boostTimer > 0 ? '#67e8f9' : '#ffffff', 'center', 900);
  text(ctx, 'km/h', W - 108, H - 40, 19, '#a5c8e8', 'center', 800);
  ctx.fillStyle = 'rgba(148,197,255,0.25)';
  roundRect(ctx, W - 182, H - 30, 150, 8, 4);
  ctx.fill();
  ctx.fillStyle = p.boostTimer > 0 ? '#22d3ee' : '#facc15';
  roundRect(ctx, W - 182, H - 30, 150 * clamp(p.speed / (MAX_SPEED * 1.24), 0, 1), 8, 4);
  ctx.fill();

  // Active effect chips above the speedometer.
  const chips = [];
  if (p.starTimer > 0) chips.push(['★ COMET STAR', '#facc15']);
  if (p.shieldTimer > 0) chips.push(['◯ BUBBLE SHIELD', '#7dd3fc']);
  if (p.magnetTimer > 0) chips.push(['🧲 MAGNET', '#fca5a5']);
  if (p.slowTimer > 0) chips.push(['⚡ SLOWED', '#fde047']);
  chips.forEach(([label, color], i) => {
    panel(ctx, W - 196, H - 168 - i * 42, 178, 36, 0.6);
    text(ctx, label, W - 108, H - 150 - i * 42, 17, color, 'center', 900, false);
  });

  // Countdown lights + big number.
  if (state.phase === 'countdown') {
    const shown = Math.ceil(state.countdown - 0.6);
    panel(ctx, W / 2 - 130, 150, 260, 74, 0.62);
    for (let i = 0; i < 3; i++) {
      const lit = shown <= 3 - i;
      ctx.fillStyle = lit ? (shown === 0 ? '#4ade80' : '#ef4444') : 'rgba(148,197,255,0.25)';
      ctx.beginPath();
      ctx.arc(W / 2 - 70 + i * 70, 187, 26, 0, Math.PI * 2);
      ctx.fill();
      if (lit) {
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.beginPath();
        ctx.arc(W / 2 - 78 + i * 70, 178, 9, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (shown >= 1 && shown <= 3) {
      text(ctx, String(shown), W / 2, 292, 132, '#ffffff', 'center', 900);
    }
    text(ctx, 'HOLD ↑ TO LAUNCH · SHIFT = DRIFT · E = ITEM', W / 2, H - 178, 20, '#e0f2fe', 'center', 800);
  }

  // Centre messages with a pop-in scale.
  state.messages.forEach((m, i) => {
    const pop = 1 + Math.max(0, 0.35 - m.t) * 0.9;
    const alpha = clamp((m.life - m.t) / 0.4, 0, 1);
    ctx.globalAlpha = alpha;
    text(ctx, m.text, W / 2, 250 + i * 54, (m.big ? 54 : 34) * pop, m.color, 'center', 900);
    ctx.globalAlpha = 1;
  });

  if (ui.muted) text(ctx, '🔇 MUTED (M)', 36, H - 160, 16, '#a5c8e8', 'left', 800);
}

// -------------------------------------------------------------------- menu --
export function drawMenu(ctx, ui) {
  const state = ui.previewState;
  drawRace(ctx, state, { modeLabel: 'ATTRACT MODE', hideHud: true });
  // Dim the attract race so the menu reads first.
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, 'rgba(2,6,23,0.55)');
  grad.addColorStop(0.5, 'rgba(2,6,23,0.28)');
  grad.addColorStop(1, 'rgba(2,6,23,0.72)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Logo with comet swoosh.
  ctx.save();
  ctx.translate(W / 2, 108);
  const swoosh = ctx.createLinearGradient(-430, 26, 430, -30);
  swoosh.addColorStop(0, 'rgba(103,232,249,0)');
  swoosh.addColorStop(0.7, 'rgba(103,232,249,0.9)');
  swoosh.addColorStop(1, '#ffffff');
  ctx.strokeStyle = swoosh;
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-440, 34);
  ctx.quadraticCurveTo(0, -34, 428, -44);
  ctx.stroke();
  drawStar(ctx, 442, -46, 17, '#fef9c3');
  text(ctx, 'GLACIER COMET', 0, -18, 84, '#ffffff', 'center', 900);
  text(ctx, 'G R A N D   P R I X', 0, 42, 40, '#facc15', 'center', 900);
  ctx.restore();
  text(ctx, '12 karts · drift boosts · 6 items · 3 circuits · aurora included', W / 2, 196, 21, '#bae6fd', 'center', 700);

  // Mode buttons.
  ui.buttons.forEach((b) => {
    const active = b.active;
    ctx.fillStyle = active ? 'rgba(6,182,212,0.92)' : 'rgba(8,25,52,0.82)';
    roundRect(ctx, b.x, b.y, b.w, b.h, 16);
    ctx.fill();
    ctx.strokeStyle = active ? '#a5f3fc' : 'rgba(148,197,255,0.5)';
    ctx.lineWidth = active ? 3 : 1.5;
    ctx.stroke();
    text(ctx, b.label, b.x + b.w / 2, b.y + 30, 27, '#ffffff', 'center', 900);
    text(ctx, b.sub, b.x + b.w / 2, b.y + 60, 16, active ? '#ecfeff' : '#a5c8e8', 'center', 700, false);
  });

  // Track cards with palette strips.
  TRACKS.forEach((track, i) => {
    const cx = W / 2 - 408 + i * 280;
    const cy = 472;
    const active = ui.trackIndex === i && ui.mode !== 'gp';
    ctx.fillStyle = active ? 'rgba(250,204,21,0.94)' : 'rgba(8,25,52,0.85)';
    roundRect(ctx, cx, cy, 256, 104, 16);
    ctx.fill();
    ctx.strokeStyle = active ? '#fef08a' : 'rgba(148,197,255,0.5)';
    ctx.lineWidth = active ? 3 : 1.5;
    ctx.stroke();
    const pal = track.palette;
    const strip = ctx.createLinearGradient(cx, cy, cx + 256, cy);
    strip.addColorStop(0, pal.skyTop);
    strip.addColorStop(0.5, pal.skyLow);
    strip.addColorStop(1, pal.groundA);
    ctx.fillStyle = strip;
    roundRect(ctx, cx + 12, cy + 12, 232, 30, 9);
    ctx.fill();
    text(ctx, track.name.toUpperCase(), cx + 128, cy + 62, 21, active ? '#422006' : '#ffffff', 'center', 900);
    text(ctx, track.sub, cx + 128, cy + 86, 14.5, active ? '#713f12' : '#a5c8e8', 'center', 700, false);
  });
  if (ui.mode === 'gp') {
    text(ctx, 'GRAND PRIX runs all three circuits in order — points decide the champion.', W / 2, 600, 19, '#fde68a', 'center', 800);
  }

  // Start button + controls footer.
  const sb = ui.startButton;
  ctx.fillStyle = '#e11d48';
  roundRect(ctx, sb.x, sb.y, sb.w, sb.h, 18);
  ctx.fill();
  ctx.strokeStyle = '#fecdd3';
  ctx.lineWidth = 3;
  ctx.stroke();
  text(ctx, '▶  START RACE', sb.x + sb.w / 2, sb.y + sb.h / 2 + 1, 32, '#ffffff', 'center', 900);
  text(ctx, '↑↓←→ / WASD drive · SHIFT or SPACE drift · E or CTRL item · P pause · M mute · click works too',
    W / 2, H - 24, 17, 'rgba(219,234,254,0.92)', 'center', 700);
}

export function drawPause(ctx, ui) {
  ctx.fillStyle = 'rgba(2,6,23,0.62)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 230, 170, 460, 380, 0.85);
  text(ctx, 'PAUSED', W / 2, 228, 52, '#ffffff', 'center', 900);
  text(ctx, 'The comet waits for no one. (It waits for you.)', W / 2, 272, 17, '#a5c8e8', 'center', 700, false);
  ui.buttons.forEach((b) => {
    ctx.fillStyle = 'rgba(6,182,212,0.9)';
    roundRect(ctx, b.x, b.y, b.w, b.h, 14);
    ctx.fill();
    text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2 + 1, 24, '#ffffff', 'center', 900);
  });
}

// ----------------------------------------------------------------- results --
export function drawResults(ctx, ui) {
  const state = ui.state;
  drawRace(ctx, state, { modeLabel: ui.modeLabel, hideHud: true });
  ctx.fillStyle = 'rgba(2,6,23,0.58)';
  ctx.fillRect(0, 0, W, H);

  const title = ui.gpFinal ? 'GRAND PRIX CHAMPION' : ui.playerWon ? 'VICTORY!' : 'RACE RESULTS';
  text(ctx, title, W / 2, 58, 54, '#facc15', 'center', 900);
  text(ctx, ui.subtitle, W / 2, 102, 21, '#bae6fd', 'center', 800);

  // Podium: 2nd, 1st, 3rd blocks with karts on top and confetti.
  const podium = ui.rows.slice(0, 3);
  const slots = [
    { row: podium[1], x: W / 2 - 150, h: 112, label: '2' },
    { row: podium[0], x: W / 2 + 95, h: 162, label: '1' },
    { row: podium[2], x: W / 2 + 340, h: 84, label: '3' },
  ];
  for (const slot of slots) {
    if (!slot.row) continue;
    const baseY = 470;
    const grad = ctx.createLinearGradient(0, baseY - slot.h, 0, baseY);
    grad.addColorStop(0, slot.label === '1' ? '#f59e0b' : '#475569');
    grad.addColorStop(1, slot.label === '1' ? '#b45309' : '#1e293b');
    ctx.fillStyle = grad;
    roundRect(ctx, slot.x - 105, baseY - slot.h, 210, slot.h, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    ctx.stroke();
    text(ctx, slot.label, slot.x, baseY - slot.h / 2, 64, '#ffffff', 'center', 900);
    const racer = slot.row.racer;
    drawKart(ctx, slot.x, baseY - slot.h - 6, slot.label === '1' ? 215 : 185, racer, {
      time: ui.time, boosting: slot.label === '1',
    });
    if (slot.label === '1') {
      // Trophy beside the winner's helmet, clear of the subtitle.
      const tx = slot.x + 128;
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(tx - 30, baseY - slot.h - 215);
      ctx.lineTo(tx + 30, baseY - slot.h - 215);
      ctx.quadraticCurveTo(tx + 26, baseY - slot.h - 168, tx, baseY - slot.h - 162);
      ctx.quadraticCurveTo(tx - 26, baseY - slot.h - 168, tx - 30, baseY - slot.h - 215);
      ctx.fill();
      ctx.fillRect(tx - 6, baseY - slot.h - 164, 12, 22);
      ctx.fillRect(tx - 22, baseY - slot.h - 144, 44, 10);
      drawStar(ctx, tx, baseY - slot.h - 192, 13, '#fff7ed');
    }
    text(ctx, racer.name, slot.x, baseY + 26, 24, racer.isPlayer ? '#67e8f9' : '#ffffff', 'center', 900);
    text(ctx, slot.row.detail, slot.x, baseY + 54, 17, '#a5c8e8', 'center', 700, false);
  }
  // Confetti rain, deterministic per frame time.
  for (let i = 0; i < 90; i++) {
    const seed = Math.sin(i * 91.7) * 24634.6;
    const fx = seed - Math.floor(seed);
    const speed = 60 + (i % 5) * 22;
    const cx = fx * W + Math.sin(ui.time * 2 + i) * 18;
    const cy = ((i * 53 + ui.time * speed) % (H + 40)) - 20;
    ctx.fillStyle = ['#facc15', '#38bdf8', '#f472b6', '#4ade80', '#ffffff'][i % 5];
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ui.time * 3 + i);
    ctx.fillRect(-5, -3, 10, 6);
    ctx.restore();
  }

  // Full table on the left, GP points on the right when relevant.
  panel(ctx, 36, 140, 330, 12 * 30 + 52, 0.72);
  text(ctx, ui.gpFinal ? 'FINAL STANDINGS' : 'FINISH ORDER', 201, 166, 20, '#facc15', 'center', 900, false);
  ui.rows.forEach((row, i) => {
    const ry = 198 + i * 30;
    if (row.racer.isPlayer) {
      ctx.fillStyle = 'rgba(6,182,212,0.35)';
      roundRect(ctx, 46, ry - 13, 310, 26, 8);
      ctx.fill();
    }
    text(ctx, ordinal(i + 1), 58, ry, 17, '#a5c8e8', 'left', 800, false);
    ctx.fillStyle = row.racer.body;
    ctx.beginPath();
    ctx.arc(112, ry, 8, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, row.racer.name, 128, ry, 18, '#ffffff', 'left', 800, false);
    text(ctx, row.detail, 348, ry, 16, '#bae6fd', 'right', 700, false);
  });

  ui.buttons.forEach((b) => {
    ctx.fillStyle = b.primary ? '#e11d48' : 'rgba(8,25,52,0.9)';
    roundRect(ctx, b.x, b.y, b.w, b.h, 15);
    ctx.fill();
    ctx.strokeStyle = b.primary ? '#fecdd3' : 'rgba(148,197,255,0.55)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2 + 1, 24, '#ffffff', 'center', 900);
  });
}

export { MODES };
