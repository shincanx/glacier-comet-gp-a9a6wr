// GLACIER COMET GP — static design data: circuits, racers, items.
// Everything here is declarative so the engine and renderer stay generic:
// a new circuit is a palette plus a list of road sections, a new racer is a
// name, two colours and three temperament numbers, a new item is one row.

export const POINTS = [15, 12, 10, 8, 6, 5, 4, 3, 2, 1, 1, 0];

export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function formatTime(t) {
  if (!isFinite(t) || t === null || t === undefined) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  const ms = Math.floor((t - Math.floor(t)) * 1000);
  return m + ':' + String(s).padStart(2, '0') + '.' + String(ms).padStart(3, '0');
}

// Road sections are [enter, hold, leave, curve, hill] in segment counts.
// Curve sign: positive bends right. Hill is the total height change.
export const TRACKS = [
  {
    id: 'glacier',
    name: 'Aurora Glacier',
    sub: 'Night ice under a comet sky',
    ambient: 'aurora',
    decor: ['pine', 'lamp', 'sign', 'pine', 'crystal'],
    obstacle: 'icerock',
    palette: {
      skyTop: '#04102e', skyMid: '#0a2a5e', skyLow: '#1b5f7a',
      groundA: '#bfe6f2', groundB: '#a8d8ec',
      roadA: '#3d4a63', roadB: '#36425a',
      rumbleA: '#e63b4e', rumbleB: '#f4f7fb', lane: '#cfe9ff',
      fog: '#7fb6d9', mountainFar: '#16345f', mountainNear: '#0d2347',
      decorMain: '#14532d', decorAccent: '#e8f6ff', sign: '#0ea5e9',
    },
    sections: [
      [25, 25, 25, 0, 0], [30, 30, 30, 2, 10], [25, 25, 25, -3, 18],
      [20, 20, 20, 0, -14], [35, 35, 35, 4, 6], [25, 25, 25, -2, 22],
      [20, 20, 20, 0, -20], [30, 30, 30, -5, 4], [25, 25, 25, 3, 14],
      [20, 20, 20, 0, -10], [35, 35, 35, 5, 8], [25, 25, 25, -4, 16],
      [20, 20, 20, 0, -16], [30, 30, 30, 2, 0], [25, 25, 25, -2, -6],
      [30, 30, 30, 0, 0],
    ],
  },
  {
    id: 'caldera',
    name: 'Ember Caldera',
    sub: 'Sunset rim of a sleeping volcano',
    ambient: 'sunset',
    decor: ['basalt', 'torch', 'sign', 'basalt', 'deadpine'],
    obstacle: 'lavarock',
    palette: {
      skyTop: '#2b1055', skyMid: '#7c2d5e', skyLow: '#f59e4c',
      groundA: '#5b3a3a', groundB: '#4e3236',
      roadA: '#4a3f4d', roadB: '#423845',
      rumbleA: '#f97316', rumbleB: '#fef3c7', lane: '#fde68a',
      fog: '#c2703d', mountainFar: '#4c1d4f', mountainNear: '#33133a',
      decorMain: '#292524', decorAccent: '#fb923c', sign: '#f43f5e',
    },
    sections: [
      [25, 25, 25, 0, 6], [30, 30, 30, -4, 16], [20, 20, 20, 0, -8],
      [35, 35, 35, 5, 10], [25, 25, 25, -2, 24], [20, 20, 20, 0, -22],
      [30, 30, 30, 3, 4], [35, 35, 35, -6, 12], [20, 20, 20, 0, -12],
      [30, 30, 30, 4, 18], [25, 25, 25, -3, -16], [20, 20, 20, 0, 8],
      [35, 35, 35, 6, 2], [25, 25, 25, -5, 10], [25, 25, 25, 0, -8],
      [30, 30, 30, 0, 0],
    ],
  },
  {
    id: 'atoll',
    name: 'Comet Atoll',
    sub: 'Turquoise noon, palms and coral',
    ambient: 'day',
    decor: ['palm', 'umbrella', 'sign', 'palm', 'coral'],
    obstacle: 'barrel',
    palette: {
      skyTop: '#0284c7', skyMid: '#38bdf8', skyLow: '#bae6fd',
      groundA: '#fde68a', groundB: '#fcd34d',
      roadA: '#64748b', roadB: '#5b6b82',
      rumbleA: '#0891b2', rumbleB: '#ffffff', lane: '#fef9c3',
      fog: '#a5d8f5', mountainFar: '#0e7490', mountainNear: '#155e75',
      decorMain: '#15803d', decorAccent: '#fef08a', sign: '#db2777',
    },
    sections: [
      [30, 30, 30, 0, 0], [25, 25, 25, 3, 6], [30, 30, 30, -2, 10],
      [20, 20, 20, 0, -8], [30, 30, 30, -4, 4], [25, 25, 25, 2, 14],
      [20, 20, 20, 0, -12], [35, 35, 35, 4, 6], [25, 25, 25, -5, 8],
      [20, 20, 20, 0, -6], [30, 30, 30, 5, 12], [25, 25, 25, -3, -10],
      [20, 20, 20, 0, 4], [30, 30, 30, 2, 0], [25, 25, 25, -2, -4],
      [30, 30, 30, 0, 0],
    ],
  },
];

// Twelve racers. Index 0 is the player; the rest are AI with distinct
// skill (top speed and cornering), aggression (item use and barging) and
// lane preference, so the pack has personalities instead of clones.
export const RACERS = [
  { name: 'YOU',      body: '#06b6d4', trim: '#facc15', helmet: '#f8fafc', skill: 0.92, aggression: 0.5, lane: 0 },
  { name: 'VEX',      body: '#e11d48', trim: '#111827', helmet: '#e11d48', skill: 0.98, aggression: 0.9, lane: -0.4 },
  { name: 'NOVA',     body: '#8b5cf6', trim: '#fde68a', helmet: '#ede9fe', skill: 0.96, aggression: 0.6, lane: 0.35 },
  { name: 'PICO',     body: '#22c55e', trim: '#14532d', helmet: '#fef08a', skill: 0.93, aggression: 0.4, lane: -0.15 },
  { name: 'SABLE',    body: '#1f2937', trim: '#e11d48', helmet: '#9ca3af', skill: 0.95, aggression: 0.85, lane: 0.5 },
  { name: 'MIRA',     body: '#f97316', trim: '#7c2d12', helmet: '#fff7ed', skill: 0.91, aggression: 0.55, lane: -0.55 },
  { name: 'ORIN',     body: '#2563eb', trim: '#93c5fd', helmet: '#dbeafe', skill: 0.94, aggression: 0.65, lane: 0.1 },
  { name: 'JUNO',     body: '#ec4899', trim: '#831843', helmet: '#fce7f3', skill: 0.9,  aggression: 0.5, lane: -0.3 },
  { name: 'KODA',     body: '#a16207', trim: '#fef08a', helmet: '#713f12', skill: 0.89, aggression: 0.7, lane: 0.6 },
  { name: 'LYRA',     body: '#14b8a6', trim: '#134e4a', helmet: '#ccfbf1', skill: 0.92, aggression: 0.45, lane: -0.65 },
  { name: 'BRAM',     body: '#78716c', trim: '#292524', helmet: '#e7e5e4', skill: 0.87, aggression: 0.8, lane: 0.25 },
  { name: 'IVY',      body: '#65a30d', trim: '#ecfccb', helmet: '#365314', skill: 0.88, aggression: 0.35, lane: -0.05 },
];

// Six original items. `power` drives the position-weighted roulette: the
// further back you are, the more the wheel favours high-power items.
export const ITEMS = [
  { id: 'magnet',  name: 'Magnet Horseshoe', icon: 'magnet',  power: 2, color: '#ef4444',
    blurb: 'Slingshot toward the kart ahead' },
  { id: 'bubble',  name: 'Bubble Shield',    icon: 'bubble',  power: 1, color: '#38bdf8',
    blurb: 'Blocks one hit, sparkles included' },
  { id: 'rocket',  name: 'Seeker Rocket',    icon: 'rocket',  power: 3, color: '#f97316',
    blurb: 'Homes in on the next rival' },
  { id: 'oil',     name: 'Oil Slick',        icon: 'oil',     power: 1, color: '#a78bfa',
    blurb: 'Drop a spin-out trap behind you' },
  { id: 'star',    name: 'Comet Star',       icon: 'star',    power: 5, color: '#facc15',
    blurb: 'Invincible comet speed, barge through' },
  { id: 'thunder', name: 'Thunder Drum',     icon: 'thunder', power: 4, color: '#fde047',
    blurb: 'Lightning slows everyone ahead' },
];

export const ITEM_BY_ID = Object.fromEntries(ITEMS.map((i) => [i.id, i]));

// Roulette weights by race position (1st .. 12th) per item power tier.
// Leaders mostly draw defence; the tail of the pack draws comets.
export function itemWeights(position) {
  const back = (position - 1) / 11; // 0 at the front, 1 at the back
  return ITEMS.map((item) => {
    const base = [26, 30, 16, 24, 2, 2][ITEMS.indexOf(item)];
    const swing = (item.power - 2.2) * back * 14;
    return Math.max(0.5, base + swing);
  });
}

export const MODES = [
  { id: 'gp',     name: 'GRAND PRIX',  sub: '3 circuits · points · podium' },
  { id: 'single', name: 'SINGLE RACE', sub: '12 karts · 3 laps · items on' },
  { id: 'trial',  name: 'TIME TRIAL',  sub: 'Solo · chase your best lap' },
];
