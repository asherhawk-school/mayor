# Progress

The full plan is in [mayor-plan.md](mayor-plan.md).

## Run it

| Command | What it does |
|---|---|
| `npm install` | First time only |
| `npm run dev` | Play at http://localhost:5173 |
| `npm test` | All tests |
| `npm run bots -- 20` | Simple mayors play 20 cities each, to check the balance |
| `npm run headless -- 42 5000` | Build a city with no graphics: seed 42, 5,000 random edits |
| `npm run build` | Type-check and make a release in `dist/` |

Open http://localhost:5173/?stress for a speed test with 5,000 people, or http://localhost:5173/?stress=map for a completely full map. They never save. Press `P` in any city to show the frame rate.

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

### Stage 2: Residents
- [x] Residents with homes, jobs, friends, shifts, and daily routines
- [x] Shared, remembered routes along roads, with traffic counted per tile
- [x] Click a person, car, or building for details, with a follow camera
- [x] Speed test with 5,000 residents

| Done when | Result |
|---|---|
| You can follow one person through a full day | Pass. `tests/residents.test.ts` follows a worker from bed to work and back. |
| Nobody gets stuck over 30 simulated days | Pass, in the tests and in 12 more towns. |
| The same seed gives the same result twice | Pass. |

### Stage 3: Money
- [x] Taxes, building costs, daily costs, department budgets, loans
- [x] Shops and factories hire, earn, grow, and close
- [x] Rent reacts to how many homes are empty
- [x] Budget screen with a graph

| Done when | Result |
|---|---|
| Every dollar adds up in an automatic test | Pass. `tests/money.test.ts` checks every day of three random games. |
| You can go broke | Pass, from a one-time loss and from daily bills alone. |

### Stage 4: Happiness
- [x] Six needs, opinions of the mayor, and up to 12 memories each
- [x] The why panel, with the exact stored numbers
- [x] A map view for each need, and one for support
- [x] Families move in when the city is good and leave when it is bad
- [x] Polls every week and an election every four years, with results by neighborhood

| Done when | Result |
|---|---|
| The why panel adds up to the real score for every resident | Pass. `tests/mood.test.ts` checks everyone in a town of 600, to a tenth of a point. |
| A friend can explain why they lost an election | Partly checked. The results screen lists the biggest real reasons, and a test proves they match what went wrong. No real friend has tried it yet. |

### Stage 5: Mayor powers
- [x] Twelve laws, for the whole city or for single neighborhoods
- [x] Budgets for police, fire, clinics, schools, parks, and roads
- [x] Speeches with a promise and a deadline, tracked and remembered
- [x] Bus stops, fares, and riders

| Done when | Result |
|---|---|
| No law is simply good or bad for everyone | Pass. `tests/laws.test.ts` measures all twelve in two towns. Each one helps at least 2% of people and hurts at least 2%. |
| A broken promise visibly changes votes | Pass. The same city loses more than 8 points of the vote when one promise is broken. |

### Stage 6: Trouble
- [x] Crime from unemployment, dark streets, and too few police
- [x] Fires that start where help is slow, spread, and are fought by a fire engine you can watch
- [x] Protests that block a busy road when a neighborhood has had enough
- [x] Offers with a catch, secrets, rumors, and scandals
- [x] Rivals with names, personalities, and attack ads
- [x] A News page that says why each thing happened

| Done when | Result |
|---|---|
| Every event has a cause the player could have noticed and prevented | Pass. `tests/trouble.test.ts` checks that every event names its cause and came at least 2 days after a warning, and that a well-run town has no trouble for 30 days. |

### Stage 7: Scale to 5,000
- [x] Residents and buildings are stored in typed arrays, and routes are shared and only worked out again when roads change
- [x] At most 300 people are drawn, near the middle of the view
- [x] Page text is only touched when it changes (the profile showed this was the largest cost on the page)

| Done when | Result |
|---|---|
| 50+ fps at 3x with 5,000 residents | Pass. 54 to 58 fps in Chrome on an M1 at 2880 x 1626 with 5,004 people, while the computer was busy with other work. Drawing uses about 6% of the available time. |
| An average simulation step takes under 8 ms | Pass. 1.3 ms. The slowest step of the day, midnight, takes about 20 ms, and it runs apart from the drawing. |

### Stage 8: Polish
- [x] Models for every building, with lit windows, street lights, and headlights at night
- [x] Day and night, four seasons, rain, and snow. They are softer at 3x and off at 10x, so the screen never flashes. They are also off when the computer asks for less motion.
- [x] Sound made on the spot from noise and tones, matched to what the camera is looking at. Off until the player turns it on.
- [x] Twelve small goals that teach the game, with advice taken from the real numbers
- [x] A newspaper every season, a list of events with their causes, and charts of the city's history
- [x] Balance pass with bots

| Done when | Result |
|---|---|
| A new player reaches 250 people without outside help | Pass by stand-in, not yet tried with a real new player. `tests/newPlayer.test.ts` plays 12 maps doing only what the goal card says, and only every other day. Every town passes 250 people before the first election. |

### After the plan
- [x] Bridges, for a higher price and daily cost
- [x] Touch controls, a layout for phones and tablets, and help that matches
- [x] Shadows from the sun and moon
- [x] Lane lines on roads drawn side by side
- [x] Undo that survives a reload
- [x] Two tabs that cannot save over each other

| Check | Result |
|---|---|
| A town grows across a bridge | Pass. In a test town with new jobs on the near side, 110 people lived across the water after 24 days, and 66 of them drove over the bridge to work. A shorter version is in `tests/bridges.test.ts`. |
| Speed with shadows, 5,000 people at 3x | Pass. 60 fps at 2880 x 1626 in Chrome on an M1. Shadows add 2 to 4 ms to a frame. |
| Touch | Pass in Chrome acting as a phone and a tablet: build, cancel, move, tilt, and open a house. Not tried on a real phone. |
| Nothing overlaps | Pass at 19 window, phone, and tablet sizes, from 320 x 568 to 1920 x 1080. |
| Undo after a reload | Pass, in the tests and by hand. |
| Two tabs | Pass, in the tests and with two real Chrome tabs. |

### Balance bots

The final run, 100 cities for each bot:

| Bot | Should happen | Result |
|---|---|---|
| Does nothing | Loses the first election almost every time | Lost it in 100 of 100 cities |
| Spends everything | Usually goes bankrupt | Bankrupt in 75, voted out in 18, won both votes in 7 |
| Raises taxes to the maximum | Rich, then voted out | Voted out in all 100: 73 at the first vote and 27 at the second. A typical city had $178,557 in the bank. |
| Fixes the biggest complaint | Wins its first two elections about 80% of the time | Won both in 81 |

What this pass changed:

- Newcomers arrive having heard what the locals think of the mayor (`opinion.hearsay`). Before, everyone arrived at 50 out of 100, so a fast-growing city lost votes just by growing.
- Rivals are 2 points stronger (`elections.rivalAppeal`).
- The fixer bot now uses buses and laws. It used to ignore long trips, traffic, and smoke.

All 400 cities were played again after bridges were added, and every total came out the same.

Run them again with `npm run bots`.

## Next

Every stage in the plan is built, and so is everything on the list after it. Three checks still need a person:

- Stage 4: ask a friend who loses an election to explain why they lost.
- Stage 8: watch someone who has never played reach 250 people.
- Touch: play on a real phone or tablet, best of all an iPhone, since Safari has not been tried.

## Choices the plan left open

All prices are in `src/config/balance.ts`.

- Zoning costs $10 a tile. Clearing trees adds $20 a tile. Removing a road costs $10 a tile, and removing a zone is free.
- You cannot build with money you do not have, but daily bills can push the city into debt.
- Trees can be built over. Hills cannot. Only roads can cross water, on a bridge that costs $600 a tile and $6 a day.
- A road that meets water or a hill tries its other corner first. With no dry way around, it bridges the water. A hill stops it.
- Zones can be drawn away from roads, but nothing is built there until a road touches them.
- Parks and stations have to be removed before anything else can go in their place.
- Undo gives back the full cost and brings back cleared trees. It goes back 200 edits within one game day, and still works after a reload.
- A city open in two tabs would be saved over by whichever tab saved last. So the second tab gets its own copy, which is only saved once it is changed.
- Each city has its own autosave, written after every change. The 10 newest are kept, along with any that are open in another tab. Named copies are never deleted automatically.
- Saves hold the land itself, not just the seed, so changing the map generator later will not change old cities.
- Maps from the first version had no people. When one has land for homes and for work along the same road, up to 50 people move in. Until then, the first goal says what is missing.

## Known bugs and limits

- Touch controls were tested with real multi-finger touches in Chrome pretending to be a phone and a tablet, not on a real one.
- Shadows add about 2 ms to a frame, and about 4 when they have to be redrawn. On a device that runs below 45 fps, the game tries turning them off and keeps them off if that helps. People and cars cast none.
- Weather is only for looks. Street lights are not: cutting the roads budget darkens some, and crime rises.
- The browser pane inside the Claude app ran at about 33 fps on a busy Mac in Low Power Mode, and did the same with an empty scene. Chrome on the same Mac ran at 60, so judge speed in a normal browser.

## How the code is laid out

- `src/sim/` has the rules. It never imports graphics or page code, and a test enforces that.
- `src/worker/` runs the simulation off the main thread and handles saves. `simHost.ts` also runs in plain Node for tests.
- `src/render/` draws. `src/ui/` is the toolbar, panels, and input. `src/game.ts` connects everything.
- The cost preview and the real charge both come from `planStroke` in `src/sim/stroke.ts`, so they cannot disagree.
