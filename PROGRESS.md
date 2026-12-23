# Progress

The full plan is in [mayor-plan.md](mayor-plan.md).

## Run it

| Command | What it does |
|---|---|
| `npm install` | First time only |
| `npm run dev` | Play at http://localhost:5173 |
| `npm test` | All tests |
| `npm run headless -- 42 5000` | Build a city with no graphics: seed 42, 5,000 random edits |
| `npm run build` | Type-check and make a release in `dist/` |

Open http://localhost:5173/?stress for the speed test: every tile that can be built on is built on. It never saves. Press `P` in any city to show the frame rate.

## Done

### Stage 1: Map
- [x] Camera: pan, rotate, zoom, with limits
- [x] Map generated from a seed
- [x] Roads and zones placed and removed by dragging, with cost preview and undo
- [x] Save, load, and autosave

| Done when | Result |
|---|---|
| A drawn road network survives a page reload exactly | Pass. Land, buildings, and money had identical hashes before and after a browser reload. Also covered by `tests/saves.test.ts`. |
| A full map runs at 60 fps | Pass. 60 fps with 12,646 tiles built, at 2880 x 1626 in Chrome on an M1 Mac. Slowest 1% of frames: 16.8 ms. |

## Next

Stage 2: Residents. Not started.

## Choices the plan left open

All prices are in `src/config/balance.ts`.

- Zoning costs $10 a tile. Clearing trees adds $20 a tile. Removing a road costs $10 a tile, and removing a zone is free.
- You cannot spend more than you have. Loans come in stage 3.
- Trees can be built over. Water and hills cannot.
- A road that meets water or a hill tries its other corner, then stops at the obstacle. There are no bridges.
- Zones can be drawn away from roads. The rule that buildings must touch a road starts when buildings exist.
- Undo gives back the full cost and brings back cleared trees. It goes back 200 edits.
- Each city has its own autosave, written after every change. The 10 newest are kept. Named copies are never deleted automatically.
- Saves hold the land itself, not just the seed, so changing the map generator later will not change old cities.

## Known bugs and limits

- Undo history is not saved, so it is empty after a reload.
- The same city open in two tabs shares one autosave. The last tab to change something wins.
- Side-by-side roads look like one wide road with no lines.
- There is no touch-screen camera: one finger builds or pans, but pinch and two-finger turn do nothing.
- The browser pane inside the Claude app ran at about 33 fps on a busy Mac in Low Power Mode, and did the same with an empty scene. Chrome on the same Mac ran at 60, so judge speed in a normal browser.

## How the code is laid out

- `src/sim/` has the rules. It never imports graphics or page code, and a test enforces that.
- `src/worker/` runs the simulation off the main thread and handles saves. `simHost.ts` also runs in plain Node for tests.
- `src/render/` draws. `src/ui/` is the toolbar, panels, and input. `src/game.ts` connects everything.
- The cost preview and the real charge both come from `planStroke` in `src/sim/stroke.ts`, so they cannot disagree.
