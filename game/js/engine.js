// GLACIER COMET GP — simulation core.
// Classic segment-road model: the circuit is a ring of short segments,
// each with a curve and a height. Racers live in (z, offset) space where
// z is absolute distance travelled (so laps and ranking are trivial) and
// offset is lateral position in road half-widths (so |offset| > 1 means
// off-road). The renderer projects segments; this module never draws.
// A seeded RNG makes demo scenes and headless playtests deterministic.

import { TRACKS, RACERS, ITEMS, itemWeights } from './data.js';

export const SEG_LEN = 200;
export const RUMBLE = 3;
export const ROAD_WIDTH = 2000;
export const CAMERA_HEIGHT = 1050;
export const CAMERA_DEPTH = 0.84;
export const PLAYER_Z = CAMERA_HEIGHT * CAMERA_DEPTH;
export const DRAW_DISTANCE = 130;
export const MAX_SPEED = SEG_LEN * 62;
export const TOTAL_LAPS = 3;

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const easeIn = (a, b, t) => a + (b - a) * t * t;
export const easeInOut = (a, b, t) => a + (b - a) * (-Math.cos(t * Math.PI) / 2 + 0.5);
export const overlap = (x1, w1, x2, w2, pct = 1) => {
  const half = (w1 + w2) / 2 * pct;
  return Math.abs(x1 - x2) < half;
};

export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ---------------------------------------------------------------- track --
function lastY(segments) {
  return segments.length === 0 ? 0 : segments[segments.length - 1].p2.world.y;
}

function addSegment(segments, curve, y) {
  const n = segments.length;
  segments.push({
    index: n,
    curve,
    p1: { world: { x: 0, y: lastY(segments), z: n * SEG_LEN }, camera: {}, screen: {} },
    p2: { world: { x: 0, y, z: (n + 1) * SEG_LEN }, camera: {}, screen: {} },
    sprites: [],
    obstacles: [],
    boost: false,
    looped: false,
    fog: 0,
    clip: 0,
    alt: Math.floor(n / RUMBLE) % 2 === 0,
  });
}

function addRoad(segments, enter, hold, leave, curve, hill) {
  const startY = lastY(segments);
  const endY = startY + hill * SEG_LEN * 0.32;
  const total = enter + hold + leave;
  for (let n = 0; n < enter; n++) {
    addSegment(segments, easeIn(0, curve, n / enter), easeInOut(startY, endY, n / total));
  }
  for (let n = 0; n < hold; n++) {
    addSegment(segments, curve, easeInOut(startY, endY, (enter + n) / total));
  }
  for (let n = 0; n < leave; n++) {
    addSegment(segments, easeInOut(curve, 0, n / leave), easeInOut(startY, endY, (enter + hold + n) / total));
  }
}

export function buildTrack(trackIndex, rng) {
  const def = TRACKS[trackIndex];
  const segments = [];
  for (const [enter, hold, leave, curve, hill] of def.sections) {
    addRoad(segments, enter, hold, leave, curve, hill);
  }
  // Close the loop vertically so the last hill meets the start line.
  const drift = lastY(segments);
  const n = segments.length;
  for (let i = 0; i < n; i++) {
    const fix = drift * (i / n);
    segments[i].p1.world.y -= fix;
    segments[i].p2.world.y -= drift * ((i + 1) / n);
  }
  const trackLength = n * SEG_LEN;

  // Roadside dressing: deterministic scatter, denser on curves so speed
  // reads through peripheral motion. Start gantry and signs near z=0.
  for (let i = 0; i < n; i += 2) {
    const seg = segments[i];
    const side = i % 4 === 0 ? -1 : 1;
    if (rng() < 0.82) {
      seg.sprites.push({
        type: def.decor[Math.floor(rng() * def.decor.length)],
        offset: side * (2.05 + rng() * 2.4),
        scale: 0.75 + rng() * 0.8,
        seed: rng(),
      });
    }
    if (rng() < 0.4) {
      seg.sprites.push({
        type: def.decor[Math.floor(rng() * def.decor.length)],
        offset: -side * (2.1 + rng() * 2.8),
        scale: 0.65 + rng() * 0.75,
        seed: rng(),
      });
    }
    if (i % 90 === 0 && i > 0) {
      seg.sprites.push({ type: 'sign', offset: -2.15, scale: 0.55, seed: rng() });
      seg.sprites.push({ type: 'sign', offset: 2.15, scale: 0.55, seed: rng() });
    }
  }
  segments[2].sprites.push({ type: 'gantry', offset: 0, scale: 1, seed: 0.5 });

  // Item-box rows and boost pads at fixed fractions of the lap, plus a
  // scattering of obstacles on the racing line edges.
  const boxes = [];
  for (const frac of [0.14, 0.38, 0.62, 0.86]) {
    const idx = Math.floor(frac * n);
    for (const off of [-0.55, 0, 0.55]) boxes.push({ seg: idx, offset: off, active: true, timer: 0 });
  }
  for (const frac of [0.26, 0.5, 0.74, 0.97]) {
    const idx = Math.floor(frac * n);
    for (let k = 0; k < 4; k++) segments[(idx + k) % n].boost = true;
  }
  for (let i = 40; i < n; i += 55) {
    if (rng() < 0.75) {
      segments[i].obstacles.push({
        type: def.obstacle,
        offset: (rng() < 0.5 ? -1 : 1) * (0.55 + rng() * 0.35),
        seed: rng(),
      });
    }
  }

  // Minimap outline: integrate heading from curvature, then normalise.
  const pts = [];
  let hx = 0, hy = 0, heading = 0;
  for (let i = 0; i < n; i += 4) {
    heading += segments[i].curve * 0.04;
    hx += Math.sin(heading) * 4;
    hy -= Math.cos(heading) * 4;
    pts.push({ x: hx, y: hy, seg: i });
  }
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  // Stretch each axis to fill the minimap box: a readable circuit
  // outline matters more than true proportions at 150px wide.
  const spanX = (maxX - minX) || 1;
  const spanY = (maxY - minY) || 1;
  for (const p of pts) {
    p.x = (p.x - minX) / spanX;
    p.y = (p.y - minY) / spanY;
  }

  return { def, segments, trackLength, boxes, minimap: pts };
}

export function findSegment(track, z) {
  const n = track.segments.length;
  const idx = Math.floor(z / SEG_LEN) % n;
  return track.segments[(idx + n) % n];
}

// ---------------------------------------------------------------- racers --
function makeRacer(def, index, slot) {
  const row = Math.floor(slot / 2);
  const col = slot % 2 === 0 ? -0.45 : 0.45;
  return {
    index,
    name: def.name,
    body: def.body, trim: def.trim, helmet: def.helmet,
    skill: def.skill, aggression: def.aggression, lanePref: def.lane,
    isPlayer: index === 0,
    slot,
    z: -row * 750 - 400,
    offset: col,
    speed: 0,
    steerVisual: 0,
    driftDir: 0,
    driftCharge: 0,
    driftTier: 0,
    boostTimer: 0,
    spinTimer: 0,
    slowTimer: 0,
    shieldTimer: 0,
    starTimer: 0,
    magnetTimer: 0,
    item: null,
    roulette: 0,
    rouletteShown: null,
    itemCooldown: 2 + index * 0.7,
    finished: false,
    finishTime: null,
    finishOrder: 0,
    position: slot + 1,
    lap: 1,
    bounce: Math.random() * 10,
    offroad: false,
    wobble: Math.random() * Math.PI * 2,
  };
}

export function createRace({ trackIndex = 0, mode = 'single', seed = 1, laps = TOTAL_LAPS } = {}) {
  const rng = makeRng(seed * 7919 + trackIndex * 104729 + 13);
  const track = buildTrack(trackIndex, rng);
  // Grid: shuffled AI, player starts 7th so the pack is visible ahead.
  const order = RACERS.map((_, i) => i).filter((i) => i !== 0);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const slots = new Array(12);
  slots[6] = 0;
  let k = 0;
  for (let s = 0; s < 12; s++) if (slots[s] === undefined) slots[s] = order[k++];
  const racers = slots.map((racerIdx, slot) => makeRacer(RACERS[racerIdx], racerIdx, slot));
  const player = racers.find((r) => r.isPlayer);
  if (mode === 'trial') {
    for (const r of racers) if (!r.isPlayer) { r.z = -1e9; r.speed = 0; }
    player.z = -400;
    player.offset = 0;
  }
  return {
    trackIndex, mode, laps, rng, track,
    segments: track.segments,
    trackLength: track.trackLength,
    racers, player,
    phase: 'countdown',
    countdown: 3.6,
    countShown: 4,
    time: 0,
    raceTime: 0,
    lapStart: 0,
    lapTimes: [],
    bestLap: null,
    lastLap: null,
    skyOffset: 0,
    hillOffset: 0,
    shake: 0,
    particles: [],
    projectiles: [],
    hazards: [],
    messages: [],
    events: [],
    finishedCount: 0,
    playerFinishedAt: null,
    demo: false,
    autopilot: false,
  };
}

export function raceDistance(state) {
  return state.laps * state.trackLength;
}

export function pushMessage(state, text, color = '#ffffff', big = false) {
  state.messages.push({ text, color, big, t: 0, life: big ? 2.2 : 1.6 });
  if (state.messages.length > 3) state.messages.shift();
}

function emit(state, type, data = {}) {
  state.events.push({ type, ...data });
}

// --------------------------------------------------------------- particles --
export function spawnParticles(state, z, offset, count, opts = {}) {
  for (let i = 0; i < count; i++) {
    if (state.particles.length > 420) return;
    state.particles.push({
      z: z + (state.rng() - 0.5) * 160,
      offset: offset + (state.rng() - 0.5) * 0.35,
      y: opts.y ?? 30,
      vx: (state.rng() - 0.5) * (opts.spread ?? 1.6),
      vy: (opts.vy ?? 260) * (0.4 + state.rng()),
      vz: -(opts.vz ?? 900) * (0.4 + state.rng() * 0.8),
      life: 0,
      maxLife: (opts.life ?? 0.7) * (0.6 + state.rng() * 0.7),
      size: (opts.size ?? 90) * (0.6 + state.rng()),
      color: opts.color ?? '#ffffff',
      gravity: opts.gravity ?? 500,
    });
  }
}

// ------------------------------------------------------------------- items --
function rollItem(state, racer) {
  const weights = itemWeights(racer.position);
  let total = weights.reduce((a, b) => a + b, 0);
  let roll = state.rng() * total;
  for (let i = 0; i < ITEMS.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return ITEMS[i].id;
  }
  return ITEMS[0].id;
}

function grantItem(state, racer) {
  if (racer.item || racer.roulette > 0) return;
  racer.roulette = 1.1;
  racer.rouletteShown = ITEMS[Math.floor(state.rng() * ITEMS.length)].id;
  if (racer.isPlayer) emit(state, 'pickup');
}

function spinOut(state, victim, cause) {
  if (victim.starTimer > 0) return false;
  if (victim.shieldTimer > 0) {
    victim.shieldTimer = 0;
    spawnParticles(state, victim.z, victim.offset, 16, { color: '#7dd3fc', size: 110, vy: 420 });
    if (victim.isPlayer) { pushMessage(state, 'BUBBLE SAVED YOU!', '#7dd3fc'); emit(state, 'shieldPop'); }
    return false;
  }
  if (victim.spinTimer > 0) return false;
  victim.spinTimer = 1.25;
  victim.speed *= 0.32;
  victim.driftCharge = 0;
  spawnParticles(state, victim.z, victim.offset, 20, { color: '#fde68a', size: 120, vy: 520 });
  if (victim.isPlayer) {
    pushMessage(state, cause === 'oil' ? 'OIL SLICK!' : 'SPUN OUT!', '#fca5a5', true);
    state.shake = Math.max(state.shake, 0.55);
    emit(state, 'spin');
  }
  return true;
}

export function useItem(state, racer) {
  if (!racer.item || racer.spinTimer > 0 || state.phase !== 'race') return false;
  const id = racer.item;
  racer.item = null;
  const ahead = state.racers
    .filter((r) => r !== racer && !r.finished && r.z > racer.z + 100)
    .sort((a, b) => a.z - b.z);
  if (id === 'magnet') {
    racer.magnetTimer = 3.2;
    spawnParticles(state, racer.z, racer.offset, 14, { color: '#fca5a5', size: 100 });
    if (racer.isPlayer) { pushMessage(state, 'MAGNET HORSESHOE!', '#fca5a5'); emit(state, 'boost'); }
  } else if (id === 'bubble') {
    racer.shieldTimer = 9;
    if (racer.isPlayer) { pushMessage(state, 'BUBBLE SHIELD UP', '#7dd3fc'); emit(state, 'shieldPop'); }
  } else if (id === 'rocket') {
    state.projectiles.push({
      z: racer.z + 500, offset: racer.offset, speed: MAX_SPEED * 1.55,
      owner: racer, life: 6, wobble: state.rng() * 9,
    });
    if (racer.isPlayer) { pushMessage(state, 'SEEKER ROCKET AWAY!', '#fdba74'); emit(state, 'rocket'); }
  } else if (id === 'oil') {
    state.hazards.push({ z: racer.z - 650, offset: racer.offset, life: 22, owner: racer });
    if (racer.isPlayer) { pushMessage(state, 'OIL SLICK DROPPED', '#c4b5fd'); emit(state, 'pickup'); }
  } else if (id === 'star') {
    racer.starTimer = 6.5;
    racer.boostTimer = Math.max(racer.boostTimer, 6.5);
    spawnParticles(state, racer.z, racer.offset, 30, { color: '#facc15', size: 140, vy: 620 });
    if (racer.isPlayer) { pushMessage(state, 'COMET STAR!', '#facc15', true); emit(state, 'star'); }
  } else if (id === 'thunder') {
    let hit = 0;
    for (const rival of ahead) {
      if (rival.starTimer > 0) continue;
      if (rival.shieldTimer > 0) { rival.shieldTimer = 0; continue; }
      rival.slowTimer = Math.max(rival.slowTimer, 3);
      rival.speed *= 0.55;
      hit++;
      spawnParticles(state, rival.z, rival.offset, 10, { color: '#fde047', size: 130, vy: 700 });
    }
    if (racer.isPlayer) {
      pushMessage(state, hit ? `THUNDER DRUM — ${hit} SLOWED!` : 'THUNDER DRUM!', '#fde047', true);
      emit(state, 'thunder');
    } else if (state.player.z > racer.z) {
      pushMessage(state, 'THUNDER DRUM!', '#fde047', true);
      emit(state, 'thunder');
    }
  }
  return true;
}

// -------------------------------------------------------------------- AI --
function aiTargetSpeed(state, racer) {
  const seg = findSegment(state.track, racer.z + SEG_LEN * 14);
  let target = MAX_SPEED * (0.8 + racer.skill * 0.17);
  const curve = Math.abs(seg.curve);
  if (curve > 2.5) target *= 1 - (curve - 2.5) * 0.028 * (1.25 - racer.skill);
  // Rubber-banding: gentle, capped, and stronger for tail-enders so the
  // pack stays in frame without ever teleporting past the player.
  const diff = state.player.z - racer.z;
  if (!state.demo) {
    if (diff > 0) target *= 1 + clamp(diff / 90000, 0, 0.075);
    else target *= 1 + clamp(diff / 140000, -0.045, 0);
  }
  if (racer.boostTimer > 0) target = MAX_SPEED * 1.22;
  if (racer.magnetTimer > 0) target = Math.max(target, MAX_SPEED * 1.12);
  if (racer.slowTimer > 0) target *= 0.52;
  if (racer.spinTimer > 0) target *= 0.25;
  if (racer.offroad) target = Math.min(target, MAX_SPEED * 0.42);
  if (racer.finished) target = MAX_SPEED * 0.55;
  return target;
}

function updateAI(state, racer, dt) {
  const seg = findSegment(state.track, racer.z);
  const aheadSeg = findSegment(state.track, racer.z + SEG_LEN * 10);
  // Racing line: lean into the bend, keep a personal lane bias, and
  // swing out to pass a slower kart directly ahead.
  let targetOffset = clamp(-aheadSeg.curve * 0.055, -0.62, 0.62) + racer.lanePref * 0.45;
  for (const other of state.racers) {
    if (other === racer) continue;
    const dz = other.z - racer.z;
    if (dz > 0 && dz < 2600 && Math.abs(other.offset - racer.offset) < 0.55) {
      targetOffset = clamp(racer.offset + (racer.offset <= other.offset ? -0.85 : 0.85), -0.92, 0.92);
      break;
    }
  }
  for (const ob of seg.obstacles) {
    if (Math.abs(ob.offset - racer.offset) < 0.6) {
      targetOffset = clamp(ob.offset + (racer.offset <= ob.offset ? -0.9 : 0.9), -0.95, 0.95);
    }
  }
  const steerRate = 0.85 + racer.skill * 0.7;
  racer.offset += clamp(targetOffset - racer.offset, -steerRate * dt, steerRate * dt);
  racer.steerVisual = lerp(racer.steerVisual, clamp((targetOffset - racer.offset) * 2, -1, 1), dt * 6);
  // AI drift on hard bends: visual angle plus a charge that pays out as
  // a short boost on exit, mirroring the player's mechanic.
  const hardBend = Math.abs(seg.curve) > 3.4 && racer.speed > MAX_SPEED * 0.62;
  if (hardBend && racer.spinTimer <= 0) {
    racer.driftDir = Math.sign(seg.curve);
    racer.driftCharge = Math.min(1.6, racer.driftCharge + dt * 0.8);
    if (state.rng() < dt * 22) {
      spawnParticles(state, racer.z, racer.offset, 1, { color: '#e2e8f0', size: 80, vy: 180, life: 0.5 });
    }
  } else if (racer.driftDir !== 0) {
    if (racer.driftCharge > 0.55) racer.boostTimer = Math.max(racer.boostTimer, racer.driftCharge * 0.55);
    racer.driftDir = 0;
    racer.driftCharge = 0;
  }
  const target = aiTargetSpeed(state, racer);
  const accel = target > racer.speed ? MAX_SPEED * 0.34 : MAX_SPEED * 0.85;
  racer.speed += clamp(target - racer.speed, -accel * dt, accel * dt);
  // Item use: hold defensive items, fire offensive ones with intent.
  racer.itemCooldown -= dt;
  if (racer.item && racer.itemCooldown <= 0 && state.mode !== 'trial') {
    const wantUse = state.rng() < dt * (0.25 + racer.aggression * 0.9);
    if (wantUse) {
      useItem(state, racer);
      racer.itemCooldown = 3 + state.rng() * 5;
    }
  }
}

// ------------------------------------------------------------------ player --
function updatePlayer(state, dt, input) {
  const p = state.player;
  const seg = findSegment(state.track, p.z);
  const speedPercent = p.speed / MAX_SPEED;
  const dx = dt * 2.0 * Math.min(1, speedPercent * 1.6);
  const startOffset = p.offset;

  const drifting = input.drift && Math.abs(input.steer) > 0 && p.speed > MAX_SPEED * 0.42 && p.spinTimer <= 0;
  if (drifting) {
    if (p.driftDir === 0) p.driftDir = Math.sign(input.steer);
    p.driftCharge = Math.min(1.8, p.driftCharge + dt * (Math.abs(seg.curve) > 2 ? 1.05 : 0.8));
    p.offset += dx * 1.35 * input.steer;
    if (state.rng() < dt * 60) {
      spawnParticles(state, p.z - 200, p.offset, 2, {
        color: p.driftCharge > 1.15 ? '#f97316' : p.driftCharge > 0.55 ? '#38bdf8' : '#e2e8f0',
        size: 95, vy: 240, life: 0.55,
      });
    }
  } else {
    if (p.driftDir !== 0) {
      // Release: tier 1 (blue) at 0.55s of charge, tier 2 (orange) at 1.15s.
      if (p.driftCharge >= 1.15) {
        p.boostTimer = Math.max(p.boostTimer, 1.5);
        pushMessage(state, 'COMET DRIFT BOOST!', '#fb923c');
        emit(state, 'boost');
      } else if (p.driftCharge >= 0.55) {
        p.boostTimer = Math.max(p.boostTimer, 0.85);
        pushMessage(state, 'DRIFT BOOST!', '#38bdf8');
        emit(state, 'boost');
      }
      p.driftDir = 0;
      p.driftCharge = 0;
    }
    p.offset += dx * input.steer;
  }
  p.driftTier = p.driftCharge >= 1.15 ? 2 : p.driftCharge >= 0.55 ? 1 : 0;
  // Centrifugal push throws the kart wide on bends.
  p.offset -= dx * speedPercent * seg.curve * 0.26;
  p.steerVisual = lerp(p.steerVisual, input.steer, dt * 9);
  p.offset = clamp(p.offset, -2.6, 2.6);
  p.offroad = Math.abs(p.offset) > 1.02;

  let topSpeed = MAX_SPEED;
  if (p.boostTimer > 0) topSpeed = MAX_SPEED * 1.24;
  if (p.magnetTimer > 0) topSpeed = Math.max(topSpeed, MAX_SPEED * 1.13);
  if (p.slowTimer > 0) topSpeed *= 0.52;
  if (p.spinTimer > 0) topSpeed *= 0.25;

  if (state.phase === 'race' && input.accelerate && p.spinTimer <= 0) {
    p.speed += (MAX_SPEED / 4.6) * dt * (p.speed < topSpeed ? 1 : 0.25);
  } else if (input.brake) {
    p.speed -= MAX_SPEED * 0.95 * dt;
  } else {
    p.speed -= MAX_SPEED / 7 * dt;
  }
  if (p.offroad && p.speed > MAX_SPEED * 0.34 && p.starTimer <= 0) {
    p.speed -= MAX_SPEED * 0.55 * dt;
    if (state.rng() < dt * 40) {
      spawnParticles(state, p.z, p.offset, 2, { color: '#e0f2fe', size: 120, vy: 380, life: 0.6 });
    }
  }
  if (p.boostTimer > 0 && state.rng() < dt * 70) {
    spawnParticles(state, p.z - 350, p.offset, 2, { color: '#67e8f9', size: 105, vy: 120, vz: 1600, life: 0.4 });
  }
  p.speed = clamp(p.speed, 0, topSpeed * 1.02);
  if (Math.abs(p.offset - startOffset) > 0 && p.speed > MAX_SPEED * 0.75) {
    // tiny camera lean is handled by renderer via steerVisual
  }
  if (input.item) useItem(state, p);
}

// ------------------------------------------------------------- collisions --
function collide(state, racer, dt) {
  const seg = findSegment(state.track, racer.z);
  for (const ob of seg.obstacles) {
    if (overlap(racer.offset, 0.62, ob.offset, 0.55, 0.85) && racer.speed > MAX_SPEED * 0.2) {
      if (racer.starTimer > 0) continue;
      racer.speed = Math.min(racer.speed, MAX_SPEED * 0.34);
      racer.offset += (racer.offset <= ob.offset ? -1 : 1) * dt * 2.4;
      if (racer.isPlayer) {
        state.shake = Math.max(state.shake, 0.4);
        emit(state, 'bump');
      }
    }
  }
  for (const other of state.racers) {
    if (other === racer || other.z < -1e8) continue;
    const dz = other.z - racer.z;
    if (dz > -420 && dz < 420 && overlap(racer.offset, 0.66, other.offset, 0.66, 0.9)) {
      if (racer.starTimer > 0 && other.starTimer <= 0) {
        spinOut(state, other, 'star');
        continue;
      }
      const push = (racer.offset <= other.offset ? -1 : 1) * dt * 1.7;
      racer.offset = clamp(racer.offset + push, -2.4, 2.4);
      if (dz > 0 && racer.speed > other.speed) {
        racer.speed = Math.max(other.speed * 0.96, racer.speed - MAX_SPEED * dt * 0.9);
        if (racer.isPlayer && state.rng() < dt * 8) emit(state, 'bump');
      }
    }
  }
}

function checkPickups(state, racer) {
  const seg = findSegment(state.track, racer.z);
  if (seg.boost && racer.speed > MAX_SPEED * 0.3 && racer.boostTimer < 0.4) {
    racer.boostTimer = Math.max(racer.boostTimer, 1.05);
    if (racer.isPlayer) { pushMessage(state, 'BOOST PAD!', '#67e8f9'); emit(state, 'boost'); }
    spawnParticles(state, racer.z, racer.offset, 10, { color: '#67e8f9', size: 100, vy: 300 });
  }
  if (state.mode === 'trial') return;
  for (const box of state.track.boxes) {
    if (!box.active || box.seg !== seg.index) continue;
    if (Math.abs(box.offset - racer.offset) < 0.5) {
      box.active = false;
      box.timer = 7;
      grantItem(state, racer);
      spawnParticles(state, racer.z, racer.offset, 12, { color: '#f0abfc', size: 95, vy: 460 });
    }
  }
}

// ------------------------------------------------------------------- update --
export function updateRace(state, dt, input) {
  dt = Math.min(dt, 1 / 30);
  state.time += dt;
  state.events.length = 0;
  for (const m of state.messages) m.t += dt;
  state.messages = state.messages.filter((m) => m.t < m.life);
  state.shake = Math.max(0, state.shake - dt * 1.8);

  if (state.phase === 'countdown') {
    state.countdown -= dt;
    const shown = Math.ceil(state.countdown - 0.6);
    if (shown !== state.countShown && shown >= 0) {
      state.countShown = shown;
      emit(state, 'count', { final: shown === 0 });
      if (shown === 0) pushMessage(state, 'GO!', '#4ade80', true);
    }
    if (state.countdown <= 0.6) {
      state.phase = 'race';
      state.lapStart = 0;
    }
    // Engines rev on the grid; nobody moves yet.
    for (const r of state.racers) r.bounce += dt * 22;
    return;
  }
  if (state.phase !== 'race') return;

  state.raceTime += dt;
  const p = state.player;

  if (state.autopilot) {
    // Demo driver: follow the racing line, always flat out, drift bends.
    const aheadSeg = findSegment(state.track, p.z + SEG_LEN * 12);
    let target = clamp(-aheadSeg.curve * 0.055, -0.6, 0.6);
    // Overtake cleanly: swing around the kart or obstacle ahead.
    for (const other of state.racers) {
      if (other.isPlayer) continue;
      const dz = other.z - p.z;
      if (dz > 0 && dz < 3400 && Math.abs(other.offset - p.offset) < 0.8) {
        target = clamp(other.offset + (p.offset <= other.offset ? -0.95 : 0.95), -0.92, 0.92);
      }
    }
    for (let j = 4; j < 30; j++) {
      const segAhead = findSegment(state.track, p.z + SEG_LEN * j);
      for (const ob of segAhead.obstacles) {
        if (Math.abs(ob.offset - p.offset) < 0.75) {
          target = clamp(ob.offset + (p.offset <= ob.offset ? -0.95 : 0.95), -0.92, 0.92);
        }
      }
    }
    const steer = clamp((target - p.offset) * 2.4, -1, 1);
    updatePlayer(state, dt, {
      steer,
      accelerate: true,
      brake: false,
      drift: Math.abs(aheadSeg.curve) > 3.6,
      item: false,
    });
  } else {
    updatePlayer(state, dt, input);
  }

  for (const racer of state.racers) {
    if (racer.z < -1e8) continue;
    if (!racer.isPlayer) updateAI(state, racer, dt);
    for (const key of ['boostTimer', 'spinTimer', 'slowTimer', 'shieldTimer', 'starTimer', 'magnetTimer']) {
      racer[key] = Math.max(0, racer[key] - dt);
    }
    if (racer.roulette > 0) {
      racer.roulette -= dt;
      if (state.rng() < dt * 14) {
        racer.rouletteShown = ITEMS[Math.floor(state.rng() * ITEMS.length)].id;
        if (racer.isPlayer) emit(state, 'rouletteTick');
      }
      if (racer.roulette <= 0) {
        racer.item = rollItem(state, racer);
        racer.rouletteShown = null;
        if (racer.isPlayer) emit(state, 'itemReady');
      }
    }
    racer.offroad = Math.abs(racer.offset) > 1.02;
    racer.z += racer.speed * dt;
    racer.bounce += dt * (6 + racer.speed / MAX_SPEED * 26);
    racer.lap = clamp(Math.floor(racer.z / state.trackLength) + 1, 1, state.laps);
    collide(state, racer, dt);
    checkPickups(state, racer);
    if (!racer.finished && racer.z >= raceDistance(state)) {
      racer.finished = true;
      racer.finishTime = state.raceTime;
      racer.finishOrder = ++state.finishedCount;
      if (racer.isPlayer) {
        state.playerFinishedAt = state.raceTime;
        pushMessage(state, 'FINISH!', '#4ade80', true);
        emit(state, 'finish');
      }
    }
  }

  // Magnet slingshot: drift laterally toward the kart ahead.
  if (p.magnetTimer > 0) {
    const ahead = state.racers
      .filter((r) => !r.isPlayer && r.z > p.z && r.z < p.z + 9000)
      .sort((a, b) => a.z - b.z)[0];
    if (ahead) p.offset += clamp(ahead.offset - p.offset, -dt * 0.9, dt * 0.9);
  }

  // Player lap timing.
  const lapNow = Math.floor(p.z / state.trackLength) + 1;
  if (lapNow > state.lapTimes.length + 1 && p.z > 0) {
    const lapTime = state.raceTime - state.lapStart;
    state.lapTimes.push(lapTime);
    state.lastLap = lapTime;
    if (lapTime > 10 && (state.bestLap === null || lapTime < state.bestLap)) state.bestLap = lapTime;
    state.lapStart = state.raceTime;
    if (lapNow === state.laps) {
      pushMessage(state, 'FINAL LAP!', '#facc15', true);
      emit(state, 'lap', { final: true });
    } else if (lapNow <= state.laps) {
      pushMessage(state, `LAP ${lapNow}`, '#ffffff');
      emit(state, 'lap', { final: false });
    }
  }

  // Projectiles home toward the nearest kart ahead of them.
  for (const proj of state.projectiles) {
    proj.life -= dt;
    proj.z += proj.speed * dt;
    const target = state.racers
      .filter((r) => r !== proj.owner && !r.finished && r.z > proj.z - 200 && r.z < proj.z + 7000)
      .sort((a, b) => a.z - b.z)[0];
    if (target) {
      proj.offset += clamp(target.offset - proj.offset, -dt * 2.6, dt * 2.6);
      if (Math.abs(target.z - proj.z) < 520 && Math.abs(target.offset - proj.offset) < 0.62) {
        proj.life = 0;
        spawnParticles(state, target.z, target.offset, 26, { color: '#fb923c', size: 150, vy: 640 });
        spinOut(state, target, 'rocket');
        if (proj.owner.isPlayer) { pushMessage(state, `ROCKET HIT ${target.name}!`, '#fdba74'); emit(state, 'explosion'); }
      }
    }
    if (state.rng() < dt * 80) {
      spawnParticles(state, proj.z - 300, proj.offset, 1, { color: '#fed7aa', size: 85, vy: 60, vz: 500, life: 0.45 });
    }
  }
  state.projectiles = state.projectiles.filter((pr) => pr.life > 0);

  for (const hz of state.hazards) {
    hz.life -= dt;
    for (const racer of state.racers) {
      if (racer === hz.owner && state.raceTime < 1) continue;
      if (Math.abs(racer.z - hz.z) < 380 && Math.abs(racer.offset - hz.offset) < 0.45 && racer.speed > MAX_SPEED * 0.25) {
        if (spinOut(state, racer, 'oil')) hz.life = 0;
      }
    }
  }
  state.hazards = state.hazards.filter((h) => h.life > 0);

  for (const box of state.track.boxes) {
    if (!box.active) {
      box.timer -= dt;
      if (box.timer <= 0) box.active = true;
    }
  }
  for (const pt of state.particles) {
    pt.life += dt;
    pt.z += pt.vz * dt;
    pt.offset += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vy -= pt.gravity * dt;
    if (pt.y < 0) pt.y = 0;
  }
  state.particles = state.particles.filter((pt) => pt.life < pt.maxLife);

  // Ranking: finishers by order, then everyone else by distance.
  const ranked = [...state.racers]
    .filter((r) => r.z > -1e8)
    .sort((a, b) => {
      if (a.finished && b.finished) return a.finishOrder - b.finishOrder;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.z - a.z;
    });
  ranked.forEach((r, i) => { r.position = i + 1; });
  state.ranked = ranked;

  // Parallax drift follows curvature and speed.
  const seg = findSegment(state.track, p.z);
  const speedPercent = p.speed / MAX_SPEED;
  state.skyOffset += seg.curve * speedPercent * dt * 0.55;
  state.hillOffset += seg.curve * speedPercent * dt * 1.15;
}

export function standings(state) {
  return state.ranked || [...state.racers].sort((a, b) => b.z - a.z);
}
