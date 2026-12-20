# Archipelago Air Mail ✉✈

[![Competition](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![Rank](https://make.fun/badge/best-flight-game-20261219-1200/nanagajah244/makefun-best-flight-game-20261219-1200/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![Reward](https://make.fun/badge/best-flight-game-20261219-1200/nanagajah244/makefun-best-flight-game-20261219-1200/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)

A chase-view mail-run flight game over a seeded island chain at golden
hour. You are the archipelago's only mail pilot: thread golden rings over
the bay, drop a mail sack onto Karang Town green, grease a landing on the
Palm Home strip, beat the clock through a sunset slalom, and bring her
home before dark — minding fuel, hull, wind gusts and the stall all the
way. The sun sinks and the whole palette warms as the run wears on.

![Cover — banking toward the first ring](screenshots/1-cover.jpg)

## How to play

Open `game/index.html` in a desktop browser, or serve it locally:

```sh
node serve.ts        # then open http://localhost:8080
```

Press **Enter** to fly. You start parked on the Palm Home runway.

| Key | Action |
| --- | --- |
| **W / S** (or Shift / Ctrl) | throttle up / down |
| **← →** or **A / D** | bank and turn |
| **↑ / ↓** | pitch, flight-stick style (pull ↓ to climb) |
| **Mouse** | steer (offset from centre); hold button to boost |
| **Space** | boost — fast, but burns fuel |
| **F** | flaps — slower stall, steeper approach |
| **X** | drop the mail sack (watch the predicted-impact marker) |
| **C** | chase / cockpit camera |
| **P** | pause |
| **M** | mute |
| **R** | restart the run |

## The mail run

1. **Ring run** — thread 5 golden rings. Dead-centre passes and clean
   combos pay bonus points; miss the hoop and you circle back.
2. **Mail drop** — line up over Karang Town and drop the sack (X) into
   the target circles. The white marker shows where it will land;
   green means on target.
3. **Touch down** — land gently and straight on the Palm Home runway.
   A greased landing pays best; crooked or hard arrivals dent the hull.
   Landing also refuels and patches you up.
4. **Sunset slalom** — 4 rings to Jade Atoll against a 95-second clock.
5. **Bring her home** — one final landing before dark, then your pilot
   grade (S/A/B/C/D) from score, hull and time to spare.

Fuel drains with throttle and boost — grab the red **F** balloons over
the sea lanes, or land to refuel. Fly too slow nose-high and she stalls:
nose down, add power. Wind gusts shove you sideways (watch the windsock
and the WIND readout). Ditching in the sea or bending her on a beach is
survivable — sometimes. Hull at zero, out of fuel with nowhere to glide,
or darkness falling ends the run.

## What's inside

No build step, no libraries, no network, no asset files: every island,
palm, house, cloud and rivet is drawn in code on a 1280×720 canvas, and
every sound (radial engine, wind, ring chimes, stall horn) is
synthesised with WebAudio. The archipelago is generated from a seed, so
every pilot flies the same islands.

```
game/index.html        page shell
game/src/main.js       game state, scoring, screenshot staging
game/src/terrain.js    seeded archipelago, runway, ground height
game/src/flight-model.js  throttle/pitch/bank/stall/landing physics
game/src/missions.js   the five jobs, ring & drop scoring
game/src/camera.js     chase + cockpit cameras, 3D→2D projection
game/src/render-world.js  sky, sea, islands, town, lighthouse, rings
game/src/aircraft.js   the mail plane, chase + cockpit views
game/src/hud.js        gauges, minimap, objective banner, screens
game/src/input.js      keyboard + mouse
game/src/audio.js      synthesised engine, wind and chimes
game/src/rng.js        deterministic seeded random + math helpers
main.ts                hands game/ + screenshots/ to /output + dossier
serve.ts               tiny local static server for game/
```

Screenshot staging (real renders of the game, posed mid-action):
`game/index.html?shot=cover|mission|landing|end&seed=1` — see
`shots.json`.

## Entry

Built for the make.fun bounty
[Make the best flight game](https://make.fun/bounty/best-flight-game-20261219-1200).
New to make.fun? Join with my referral: https://make.fun/r/71apvwr5

MIT licensed — see [LICENSE](LICENSE).
