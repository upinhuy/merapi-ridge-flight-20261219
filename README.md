# Merapi Ridge Run

[![make.fun](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/upinhuy/merapi-ridge-flight-20261219/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/upinhuy/merapi-ridge-flight-20261219/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)

A complete, original flight game that plays offline in a desktop browser —
built for the [make.fun best flight game bounty](https://make.fun/bounty/best-flight-game-20261219-1200).

Referral: [hv9zk8y5](https://make.fun/r/hv9zk8y5)

## The game

You fly a small red prop plane — the *Merapi Ridge Runner* — over a
fictional volcanic island: a smoking cone, terraced rice fields, a turtle
beach, a lighthouse point and one runway home. Chase view, lit instruments,
and three sorties with different goals:

1. **Ring Run** — thread all 8 rings down the valley and over the ridge.
   Fast and clean beats fast and sloppy.
2. **Island Tour** — visit all 5 landmarks: the peak, the terraces, the
   beach, the lighthouse and the crater lake.
3. **Runway Landing** — bring her home. Flare over the numbers, keep the
   wings level, and touch down gentle — or read exactly why you crashed.

Throttle and turn discipline matter: fuel burns with the throttle, the wing
quits below stall speed, and a hard touchdown is a crash you can see.

## How to play

```
node serve.ts
```

then open http://localhost:8080 in desktop Chrome.

- **Arrows / WASD** — pitch and roll
- **Mouse (hold)** — virtual stick, the plane follows the pointer
- **Shift / Ctrl** — throttle up / down
- **Q / E** — rudder
- **P** — pause · **M** — sound on/off · **1/2/3** — pick a mission

No network requests, no files but its own: canvas 2D, WebAudio synth for
the engine, wind, chimes and impacts.

## Layout

- `game/index.html` — the page
- `game/src/main.js` — game loop, screens, self-test
- `game/src/config.js` — every tunable number
- `game/src/terrain.js` — the island: heightfield, volcano, terraces, runway
- `game/src/aircraft.js` — the flight model: throttle, pitch, bank, stall, fuel
- `game/src/input.js` — keyboard + mouse stick
- `game/src/render.js` — chase camera, terrain, aircraft, lit HUD
- `game/src/missions.js` — the three missions, scoring, verdicts
- `game/src/audio.js` — synthesised engine, wind and event sounds
- `game/src/shots.js` — deterministic scenes for the screenshots
- `main.ts` — builds the dossier into `/output` (`MAKEFUN_OUTPUT_DIR=out node main.ts`)
- `screenshots/` — 4 screenshots, real renders of this game's own code

## License

MIT — see [LICENSE](LICENSE).
