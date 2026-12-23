# GLACIER COMET GP

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/shincanx/glacier-comet-gp-a9a6wr/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/shincanx/glacier-comet-gp-a9a6wr/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)


A pseudo-3D kart racer built for the [make.fun](https://make.fun/c/best-kart-racer-game-20261222-1600)
"Make the best kart racer game" bounty. Twelve karts, three circuits, drift-charge
boosts, and a six-item roulette — rendered on a segment-projection road with
aurora skies, parallax mountains, and zero external assets. Everything you see
and hear is procedural: canvas primitives for the art, WebAudio synthesis for
the music and effects.

![Cover: drifting under the aurora on Aurora Glacier](screenshots/01-cover-aurora-drift.jpg)

## Play

Open `game/index.html` through any static file server (ES modules need http):

```sh
npx serve game        # or: python3 -m http.server -d game
```

| Input | Action |
| --- | --- |
| ↑ ↓ ← → / WASD | Accelerate, brake, steer |
| Shift / Space (hold + steer) | Drift — release for a tiered boost |
| E / Ctrl | Use item |
| P / Esc | Pause |
| M | Mute |
| Mouse / touch | Menus, plus hold screen edges to steer |

## What's inside

- **Pseudo-3D renderer** — curved, hilly segment road with rumble strips,
  boost-pad chevrons, fog, parallax aurora/comet/sunset/cloud layers,
  roadside pines, lamps, crystals, palms, signs, and a start gantry.
- **12 racers** — you plus 11 AI rivals with distinct names, colours, skill,
  aggression, and lane preference; rubber-banding keeps the pack in frame,
  and AI drivers drift, take racing lines, avoid obstacles, and fire items.
- **Drift system** — hold drift through a bend to charge; blue tier at 0.55s,
  orange Comet tier at 1.15s, with coloured sparks and a HUD meter.
- **6 original items** — Magnet Horseshoe, Bubble Shield, Seeker Rocket,
  Oil Slick, Comet Star, Thunder Drum. The roulette is position-weighted:
  leaders draw defence, the back of the pack draws comets.
- **3 circuits** — Aurora Glacier (night), Ember Caldera (sunset volcano),
  Comet Atoll (tropical noon), each with its own palette, curvature, and decor.
- **3 modes** — Grand Prix (3 races, points, champion podium), Single Race,
  and Time Trial with best-lap chasing.
- **Full race HUD** — live position, lap counter, timer and best lap,
  minimap with all 12 karts, position tower with held items, item slot with
  roulette animation, drift meter, speedometer, and effect chips.
- **Synthesized audio** — engine hum tracking speed, per-circuit chiptune
  arpeggio, and one-shot effects for items, boosts, spins, and fanfares.
- **Deterministic demo scenes** for screenshots and testing:
  `?scene=grid|race|item|podium&track=0..2` drops an autopilot into a
  cinematic race moment.

## Structure

```
main.ts                  make.fun entrypoint: copies game/ + screenshots/, writes dossier.json
vendor/makefun-game.ts   vendored make.fun dossier library (unchanged)
game/index.html          static page, offline, no network requests
game/js/data.js          circuits, racers, items, points
game/js/engine.js        segment track, physics, AI, items, collisions
game/js/render.js        pseudo-3D renderer, procedural sprites, HUD, menus, podium
game/js/audio.js         WebAudio synth: engine, music, SFX
game/js/main.js          screens, input, Grand Prix ledger, demo scenes
screenshots/             4 real headless-browser renders, 1280x720
```

Run the entrypoint the way the grader does:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

MIT licensed. Built with an AI agent for make.fun.
