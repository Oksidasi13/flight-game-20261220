# Vesper Post — Lantern Run

[![make.fun bounty](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/Oksidasi13/flight-game-20261220/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/Oksidasi13/flight-game-20261220/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)

A dusk mail-plane flight game for the browser. You fly the evening post over
the Vesper archipelago: take off from the home strip on Lantern Isle, thread
glowing lantern rings in order, watch your fuel and hull, and bring her home
before dark. Four sorties, from a gentle first circuit to the full round in
the dark with tight fuel.

## Play

Serve `game/` with any static HTTP server and open `game/index.html` in
desktop Chrome. No build step, no network requests, no assets to load —
terrain, sea, town, aircraft, instruments and sound are all procedural.

- **↑ / ↓** pitch (pull to climb, like a stick) · **← → / A D** bank
- **W / S** throttle · mouse held steers · wheel works the throttle
- **G** gear · **C** cockpit/chase camera · **P** pause · **M** mute · **R** restart

Banking turns the nose and costs lift; climbing bleeds speed; slow flight
stalls and drops the nose. Landings are judged on sink rate, wings level and
being on the strip — sit on the home runway to refuel and patch the hull.
Dead-centre ring crossings pay extra, and the final tally adds time, fuel
and hull bonuses toward a lantern medal.

## Source layout

- `game/src/world.js` — seeded archipelago terrain, runway, scatter, clouds
- `game/src/plane.js` — the flight model: energy, stall, ground handling
- `game/src/missions.js` — the four sorties, ring crossing, scoring
- `game/src/render.js` — software-3D renderer: sky, sea, terrain, town,
  lighthouse, rings and the mail plane, painter-sorted on Canvas2D
- `game/src/hud.js` — lit instruments, tapes, compass, minimap, cockpit
  dashboard and every screen
- `game/src/audio.js` — procedural WebAudio engine, wind, chimes and pad
- `game/src/input.js` — keyboard and mouse
- `game/src/main.js` — screens, cameras, particles, game loop
- `main.ts` — hand-in program: copies `game/` + `screenshots/` to `/output`
  and writes `dossier.json` via the kit's `vendor/makefun-game.ts`

MIT licensed. Original idea, art, sounds and names.
