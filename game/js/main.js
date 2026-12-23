// GLACIER COMET GP — application shell.
// Owns the screen state machine (menu → countdown/race → pause →
// results/podium), keyboard and mouse input, the Grand Prix points
// ledger across three circuits, audio event routing, and the
// deterministic demo scenes used for screenshots:
//   ?scene=grid|race|item|podium&track=0..2
// Demo scenes place the pack in a cinematic moment and hand the player
// kart to an autopilot, so a headless browser renders real gameplay.

import { createRace, updateRace, useItem, standings, MAX_SPEED, SEG_LEN } from './engine.js';
import { drawRace, drawMenu, drawPause, drawResults, W, H } from './render.js';
import { TRACKS, MODES, POINTS, ordinal, formatTime } from './data.js';
import { SoundBank } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const sound = new SoundBank();
const params = new URLSearchParams(location.search);

const app = {
  screen: 'menu', // menu | race | pause | results
  mode: 'gp',
  trackIndex: 0,
  state: null,
  previewState: null,
  gp: null, // { raceIndex, points: Map<racerIndex, number> }
  results: null,
  resultsAt: 0,
  time: 0,
  demo: params.has('scene'),
  keys: new Set(),
  touchSteer: 0,
};

function modeLabel(mode) {
  return MODES.find((m) => m.id === mode)?.name || '';
}

function announce(msg) {
  if (statusEl) statusEl.textContent = msg;
}

// ------------------------------------------------------------- race setup --
function startRace(mode, trackIndex, seed = (Date.now() % 100000) + 1) {
  app.mode = mode;
  app.trackIndex = trackIndex;
  app.state = createRace({ trackIndex, mode, seed });
  app.results = null;
  app.screen = 'race';
  sound.setTrack(trackIndex);
  announce(`${modeLabel(mode)} on ${TRACKS[trackIndex].name}. Countdown started.`);
}

function startGrandPrix() {
  app.gp = { raceIndex: 0, points: new Map() };
  startRace('gp', 0);
}

function finishRaceToResults() {
  const state = app.state;
  const rows = standings(state).map((racer, i) => {
    let detail;
    if (app.mode === 'gp') {
      const before = app.gp.points.get(racer.index) || 0;
      const gained = POINTS[i] || 0;
      app.gp.points.set(racer.index, before + gained);
      detail = `+${gained} · ${before + gained} pts`;
    } else if (racer.finishTime !== null) {
      detail = formatTime(racer.finishTime);
    } else {
      const gap = Math.max(0, (state.player.z - racer.z) / MAX_SPEED);
      detail = racer.isPlayer ? formatTime(state.raceTime) : `+${gap.toFixed(1)}s`;
    }
    return { racer, detail, place: i + 1 };
  });
  const gpFinal = app.mode === 'gp' && app.gp.raceIndex >= 2;
  let displayRows = rows;
  if (gpFinal) {
    displayRows = [...rows]
      .sort((a, b) => (app.gp.points.get(b.racer.index) || 0) - (app.gp.points.get(a.racer.index) || 0))
      .map((row, i) => ({
        ...row,
        place: i + 1,
        detail: `${app.gp.points.get(row.racer.index) || 0} pts`,
      }));
  }
  const playerRow = displayRows.find((r) => r.racer.isPlayer);
  app.results = {
    rows: displayRows,
    gpFinal,
    playerWon: playerRow && playerRow.place === 1,
    subtitle: gpFinal
      ? `After 3 circuits · you finished ${ordinal(playerRow.place)} overall`
      : `${TRACKS[app.trackIndex].name} · you finished ${ordinal(playerRow.place)} of ${displayRows.length}`
        + (state.bestLap ? ` · best lap ${formatTime(state.bestLap)}` : ''),
  };
  state.phase = 'finished';
  state.messages.length = 0;
  app.screen = 'results';
  sound.fanfare();
  announce(app.results.subtitle);
}

function nextAfterResults() {
  if (app.mode === 'gp' && app.gp && app.gp.raceIndex < 2) {
    app.gp.raceIndex++;
    startRace('gp', app.gp.raceIndex);
  } else if (app.mode === 'gp') {
    startGrandPrix();
  } else {
    startRace(app.mode, app.trackIndex);
  }
}

// ------------------------------------------------------------------- demo --
function scatterPack(state, centreZ, spread) {
  // Place the pack around a centre distance with the player mid-cluster:
  // three rivals just ahead in frame, the rest strung out behind.
  const rivals = state.racers.filter((r) => !r.isPlayer);
  const gaps = [2600, 5000, 7800, -2800, -5600, -9000, -13000, -17500, -22500, -28000, -34000];
  rivals.forEach((racer, i) => {
    racer.z = centreZ + gaps[i % gaps.length] * spread;
    racer.offset = [-0.5, 0.35, -0.1, 0.55, -0.6, 0.15, -0.35, 0.6, -0.2, 0.45, 0][i % 11];
    racer.speed = MAX_SPEED * (0.88 + (i % 4) * 0.03);
  });
  state.player.z = centreZ;
  state.player.offset = 0.08;
  state.player.speed = MAX_SPEED * 0.97;
}

// Pick a photogenic stretch near a lap fraction: a real bend (so the
// road visibly curves) with no obstacle in the next stretch to spoil
// the autopilot's line during the screenshot.
function pickSceneCentre(state, lapFraction) {
  const n = state.segments.length;
  const start = Math.floor((lapFraction % 1) * n);
  let best = start;
  let bestScore = -Infinity;
  for (let k = 0; k < 160; k++) {
    const idx = (start + k) % n;
    const curve = Math.abs(state.segments[idx].curve);
    let score = -Math.abs(curve - 2.6) * 2;
    for (let j = 0; j < 85; j++) {
      if (state.segments[(idx + j) % n].obstacles.length) score -= 6;
      if (state.segments[(idx + j) % n].boost) score += 0.4;
    }
    if (score > bestScore) { bestScore = score; best = idx; }
  }
  return Math.floor(lapFraction) * state.trackLength + best * SEG_LEN;
}

function setupDemo(scene, trackIndex) {
  const state = createRace({ trackIndex, mode: scene === 'podium' ? 'gp' : 'single', seed: 4242 });
  state.demo = true;
  app.state = state;
  app.mode = scene === 'podium' ? 'gp' : 'single';
  app.trackIndex = trackIndex;
  sound.setTrack(trackIndex);

  if (scene === 'grid') {
    state.phase = 'countdown';
    state.countdown = 2.55; // shows "2" with two red lights lit
    state.countShown = 2;
    app.screen = 'race';
  } else if (scene === 'race') {
    state.phase = 'race';
    state.autopilot = true;
    const centre = pickSceneCentre(state, 1.42);
    scatterPack(state, centre, 1);
    state.raceTime = 96.4;
    state.lapStart = 48.2;
    state.lapTimes = [48.2];
    state.bestLap = 48.2;
    state.player.item = 'rocket';
    state.player.driftDir = 1;
    state.player.driftCharge = 1.32;
    state.player.driftTier = 2;
    state.player.boostTimer = 1.1;
    state.messages.push({ text: 'LAP 2 — DRIFT BOOST!', color: '#7dd3fc', big: false, t: 0.25, life: 99 });
    app.screen = 'race';
  } else if (scene === 'item') {
    state.phase = 'race';
    state.autopilot = true;
    const centre = pickSceneCentre(state, 2.31);
    scatterPack(state, centre, 0.92);
    state.raceTime = 151.8;
    state.lapStart = 103.1;
    state.lapTimes = [49.6, 48.7];
    state.bestLap = 48.7;
    state.player.roulette = 0.85;
    state.player.rouletteShown = 'star';
    state.player.driftDir = -1;
    state.player.driftCharge = 0.8;
    state.player.driftTier = 1;
    const ahead = state.racers.filter((r) => !r.isPlayer).sort((a, b) => b.z - a.z)[2];
    ahead.shieldTimer = 6;
    const leader = state.racers.filter((r) => !r.isPlayer).sort((a, b) => b.z - a.z)[0];
    leader.starTimer = 4;
    leader.boostTimer = 4;
    state.projectiles.push({
      z: state.player.z + 4200, offset: 0.2, speed: MAX_SPEED * 1.55,
      owner: state.player, life: 5, wobble: 2,
    });
    state.hazards.push({ z: state.player.z - 2600, offset: -0.4, life: 20, owner: ahead });
    state.messages.push({ text: 'FINAL LAP!', color: '#facc15', big: true, t: 0.3, life: 99 });
    app.screen = 'race';
  } else if (scene === 'podium') {
    state.phase = 'race';
    state.autopilot = true;
    const centre = state.trackLength * 3 + 4000;
    scatterPack(state, centre, 1);
    state.raceTime = 149.2;
    state.bestLap = 47.9;
    state.lapTimes = [49.8, 47.9, 48.6];
    state.lapStart = 149.2;
    app.gp = { raceIndex: 2, points: new Map() };
    // Pre-load two circuits of points, then let the finisher add race 3.
    const prePoints = [26, 24, 21, 18, 16, 14, 12, 10, 8, 6, 4, 2];
    standings(state).forEach((racer, i) => app.gp.points.set(racer.index, prePoints[i] || 0));
    // Make the player the champion for the cover-worthy podium shot:
    // swap the player's points with the current leader's.
    const ranked = standings(state);
    const leaderPts = app.gp.points.get(ranked[0].index);
    app.gp.points.set(ranked[0].index, app.gp.points.get(state.player.index));
    app.gp.points.set(state.player.index, leaderPts + 4);
    state.racers.forEach((racer, i) => {
      racer.lap = state.laps;
      racer.finished = true;
      racer.finishOrder = i + 1;
      racer.finishTime = 149.2 + i * 1.7;
    });
    state.player.finished = true;
    state.player.finishOrder = 1;
    state.player.finishTime = 149.2;
    finishRaceToResults();
    app.screen = 'results';
  }
  // One simulation tick so ranking/HUD are populated on the first frame.
  if (app.screen === 'race') updateRace(state, 1 / 60, neutralInput());
}

function neutralInput() {
  return { steer: 0, accelerate: false, brake: false, drift: false, item: false };
}

function setupAttract() {
  const state = createRace({ trackIndex: 0, mode: 'single', seed: 777 });
  state.demo = true;
  state.autopilot = true;
  state.phase = 'race';
  scatterPack(state, state.trackLength * 1.3, 1);
  state.player.item = 'star';
  state.raceTime = 74;
  state.bestLap = 49.1;
  state.lapTimes = [49.1];
  state.lapStart = 49.1;
  app.previewState = state;
  updateRace(state, 1 / 60, neutralInput());
}

// ------------------------------------------------------------------ input --
function readInput() {
  const k = app.keys;
  const left = k.has('arrowleft') || k.has('a');
  const right = k.has('arrowright') || k.has('d');
  return {
    steer: (right ? 1 : 0) - (left ? 1 : 0) + app.touchSteer,
    accelerate: k.has('arrowup') || k.has('w'),
    brake: k.has('arrowdown') || k.has('s'),
    drift: k.has('shift') || k.has(' '),
    item: false, // item is edge-triggered on keydown
  };
}

window.addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) e.preventDefault();
  sound.ensure();
  if (e.repeat) return;
  app.keys.add(key);
  if (key === 'm') {
    const muted = sound.toggleMute();
    announce(muted ? 'Sound muted.' : 'Sound on.');
    return;
  }
  if (app.screen === 'race') {
    if (key === 'p' || key === 'escape') {
      app.screen = 'pause';
      announce('Paused.');
    } else if ((key === 'e' || key === 'control') && app.state) {
      useItem(app.state, app.state.player);
    }
  } else if (app.screen === 'pause') {
    if (key === 'p' || key === 'escape' || key === 'enter') app.screen = 'race';
    if (key === 'r') restartCurrent();
    if (key === 'q') toMenu();
  } else if (app.screen === 'menu') {
    if (key === '1') app.mode = 'gp';
    if (key === '2') app.mode = 'single';
    if (key === '3') app.mode = 'trial';
    if (key === 'arrowleft' || key === 'a') app.trackIndex = (app.trackIndex + 2) % 3;
    if (key === 'arrowright' || key === 'd') app.trackIndex = (app.trackIndex + 1) % 3;
    if (key === 'enter' || key === ' ') launchFromMenu();
  } else if (app.screen === 'results') {
    if (key === 'enter' || key === ' ') nextAfterResults();
    if (key === 'q' || key === 'escape') toMenu();
  }
});
window.addEventListener('keyup', (e) => app.keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => app.keys.clear());

function launchFromMenu() {
  sound.ensure();
  sound.click();
  if (app.mode === 'gp') startGrandPrix();
  else startRace(app.mode, app.trackIndex);
}

function restartCurrent() {
  if (app.mode === 'gp' && app.gp) startRace('gp', app.gp.raceIndex);
  else startRace(app.mode, app.trackIndex);
}

function toMenu() {
  app.screen = 'menu';
  app.gp = null;
  setupAttract();
  announce('Main menu.');
}

// Buttons are rebuilt each frame from the current screen; clicks and
// taps hit-test against the same rectangles the renderer just drew.
function currentButtons() {
  if (app.screen === 'menu') {
    const modeButtons = MODES.map((m, i) => ({
      x: W / 2 - 408 + i * 280, y: 228, w: 256, h: 86,
      label: m.name, sub: m.sub, active: app.mode === m.id,
      action: () => { app.mode = m.id; sound.click(); },
    }));
    const trackButtons = TRACKS.map((t, i) => ({
      x: W / 2 - 408 + i * 280, y: 472, w: 256, h: 104,
      label: t.name, sub: t.sub, active: app.trackIndex === i,
      action: () => { app.trackIndex = i; if (app.mode === 'gp') app.mode = 'single'; sound.click(); },
    }));
    return {
      modeButtons,
      trackButtons,
      startButton: { x: W / 2 - 170, y: 612, w: 340, h: 64, label: 'START', action: launchFromMenu },
    };
  }
  if (app.screen === 'pause') {
    return {
      buttons: [
        { x: W / 2 - 170, y: 308, w: 340, h: 56, label: '▶ RESUME (P)', action: () => { app.screen = 'race'; } },
        { x: W / 2 - 170, y: 378, w: 340, h: 56, label: '↻ RESTART RACE (R)', action: restartCurrent },
        { x: W / 2 - 170, y: 448, w: 340, h: 56, label: '⌂ MAIN MENU (Q)', action: toMenu },
      ],
    };
  }
  if (app.screen === 'results') {
    const gpNext = app.mode === 'gp' && app.gp && app.gp.raceIndex < 2;
    return {
      buttons: [
        {
          x: W / 2 - 190, y: 596, w: 380, h: 62, primary: true,
          label: gpNext ? `▶ NEXT: ${TRACKS[app.gp.raceIndex + 1].name.toUpperCase()}` : '▶ RACE AGAIN (ENTER)',
          action: nextAfterResults,
        },
        { x: W / 2 + 214, y: 596, w: 220, h: 62, label: '⌂ MENU (Q)', action: toMenu },
      ],
    };
  }
  return { buttons: [] };
}

canvas.addEventListener('pointerdown', (e) => {
  sound.ensure();
  const rect = canvas.getBoundingClientRect();
  const mx = (e.clientX - rect.left) * (W / rect.width);
  const my = (e.clientY - rect.top) * (H / rect.height);
  const layout = currentButtons();
  const all = [
    ...(layout.modeButtons || []),
    ...(layout.trackButtons || []),
    ...(layout.buttons || []),
    ...(layout.startButton ? [layout.startButton] : []),
  ];
  for (const b of all) {
    if (mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h) {
      b.action();
      return;
    }
  }
  if (app.screen === 'race') {
    // Touch driving: hold left/right thirds to steer, tap centre for item.
    if (mx < W / 3) app.touchSteer = -1;
    else if (mx > (2 * W) / 3) app.touchSteer = 1;
    else if (app.state) useItem(app.state, app.state.player);
  }
});
window.addEventListener('pointerup', () => { app.touchSteer = 0; });

// -------------------------------------------------------------------- loop --
function routeEvents(state) {
  for (const ev of state.events) {
    if (ev.type === 'count') sound.countBeep(ev.final);
    else if (ev.type === 'pickup') sound.pickup();
    else if (ev.type === 'rouletteTick') sound.rouletteTick();
    else if (ev.type === 'itemReady') sound.itemReady();
    else if (ev.type === 'boost') sound.boost();
    else if (ev.type === 'rocket') sound.rocket();
    else if (ev.type === 'explosion') sound.explosion();
    else if (ev.type === 'spin') sound.spin();
    else if (ev.type === 'shieldPop') sound.shieldPop();
    else if (ev.type === 'thunder') sound.thunder();
    else if (ev.type === 'star') sound.star();
    else if (ev.type === 'bump') sound.bump();
    else if (ev.type === 'lap') sound.lap(ev.final);
  }
}

let lastTs = performance.now();
function frame(ts) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;
  app.time += dt;

  if (app.screen === 'menu') {
    if (!app.previewState) setupAttract();
    updateRace(app.previewState, dt, neutralInput());
    const layout = currentButtons();
    drawMenu(ctx, {
      previewState: app.previewState,
      mode: app.mode,
      trackIndex: app.trackIndex,
      buttons: layout.modeButtons,
      startButton: layout.startButton,
      time: app.time,
    });
    sound.music(dt, false);
    sound.engine(0, false, false);
    return;
  }

  const state = app.state;
  if (!state) { app.screen = 'menu'; return; }

  if (app.screen === 'race') {
    updateRace(state, dt, readInput());
    routeEvents(state);
    // Results once the player is home and the moment has landed.
    if (state.player.finished) {
      if (!app.resultsAt) app.resultsAt = app.time;
      const allDone = state.racers.every((r) => r.finished || r.z < -1e8);
      if (allDone || app.time - app.resultsAt > 2.6) {
        app.resultsAt = 0;
        finishRaceToResults();
      }
    }
    drawRace(ctx, state, { modeLabel: modeLabel(app.mode), muted: sound.muted });
    sound.engine(state.player.speed / MAX_SPEED, state.player.driftDir !== 0, state.phase === 'race');
    sound.music(dt, state.phase === 'race');
  } else if (app.screen === 'pause') {
    drawRace(ctx, state, { modeLabel: modeLabel(app.mode), muted: sound.muted });
    drawPause(ctx, { buttons: currentButtons().buttons });
    sound.engine(0, false, false);
  } else if (app.screen === 'results') {
    // Keep the world alive behind the podium.
    updateRace(state, dt * 0.35, neutralInput());
    drawResults(ctx, {
      state,
      rows: app.results.rows,
      gpFinal: app.results.gpFinal,
      playerWon: app.results.playerWon,
      subtitle: app.results.subtitle,
      modeLabel: modeLabel(app.mode),
      buttons: currentButtons().buttons,
      time: app.time,
    });
    sound.engine(0, false, false);
    sound.music(dt, false);
  }
}

// --------------------------------------------------------------------- boot --
if (app.demo) {
  const scene = params.get('scene') || 'race';
  const track = clampTrack(params.get('track'));
  setupDemo(scene, track);
} else {
  setupAttract();
}
function clampTrack(v) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? Math.max(0, Math.min(2, n)) : 0;
}
requestAnimationFrame(frame);

// Headless playtest / debugging hook: read-only summary plus the same
// actions a player can take, so automated checks drive the real game.
window.__game = {
  summary() {
    const s = app.state || app.previewState;
    if (!s) return { screen: app.screen };
    return {
      screen: app.screen,
      mode: app.mode,
      track: TRACKS[app.trackIndex].name,
      phase: s.phase,
      lap: s.player.lap,
      laps: s.laps,
      position: s.player.position,
      item: s.player.item,
      roulette: s.player.roulette > 0,
      speedKmh: Math.round((s.player.speed / MAX_SPEED) * 168),
      raceTime: Math.round(s.raceTime * 10) / 10,
      bestLap: s.bestLap,
      finished: s.player.finished,
      ranked: (s.ranked || []).map((r) => r.name),
      messages: s.messages.map((m) => m.text),
    };
  },
  start(mode = 'single', track = 0) {
    if (mode === 'gp') startGrandPrix();
    else startRace(mode, track, 99);
  },
  useItem() {
    if (app.state) return useItem(app.state, app.state.player);
    return false;
  },
  // Test-only shortcut: jump the player near the finish at full speed so
  // finish/results flow can be verified without a three-minute drive.
  warpToFinish() {
    const s = app.state;
    if (!s) return false;
    s.phase = 'race';
    s.player.z = s.laps * s.trackLength - SEG_LEN * 30;
    s.player.speed = MAX_SPEED * 0.95;
    s.racers.forEach((r, i) => {
      if (!r.isPlayer && r.z > -1e8) {
        r.z = s.player.z - (i + 1) * 4200;
        r.speed = MAX_SPEED * 0.8;
      }
    });
    return true;
  },
};
window.__gameReady = true;
