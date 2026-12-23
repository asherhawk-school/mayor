# Mayor: build plan

**Goal:** Grow a town of 50 into a city of 5,000 without getting voted out.
**Type:** 3D browser game, single player.

**First prompt for Claude Code:**
> Read mayor-plan.md. Build stage 1 only. Run the tests, commit, tell me how to play it, then stop.

## Rules for building
- One stage at a time. Do not start the next until every "Done when" item passes.
- Commit after each working feature. Keep a `PROGRESS.md` with what is done, what is next, and known bugs.
- Every number in this file is a starting value. Put them all in `config/balance.ts` so they are easy to tune.
- Use simple colored shapes until stage 8. Do not spend time on art early.

## Tech
| Part | Choice |
|---|---|
| Language and build | TypeScript, Vite |
| Graphics | Three.js, with `InstancedMesh` for buildings, cars, and people |
| Simulation | Plain TypeScript in a Web Worker, with no Three.js imports |
| Menus and panels | HTML and CSS over the 3D canvas |
| Saves | IndexedDB, with a version number in every save |
| Tests | Vitest, plus a script that runs the city with no graphics |

**The most important design choice:** the simulation and the graphics are separate. The simulation can run by itself in Node, much faster than real time. That is how the game gets tested and balanced.

```
src/
  sim/       residents, economy, traffic, happiness, elections, events
  render/    camera, buildings, people, cars, overlays
  ui/        toolbar, resident panel, budget, election screen
  worker/    messages between sim and render
  config/    balance numbers, building list, laws
scripts/     run a headless city, balance bots
```

## Core design

### Time
- 1 game day = 60 seconds at normal speed. Speeds: pause, 1x, 3x, 10x.
- 1 year = 12 days (one day per month). An election every 4 years is 48 days, or 16 minutes at 3x.
- The simulation steps once per 10 game minutes, so 144 steps per day.

### Map
- 128 x 128 tiles with grass, water, trees, and hills that cannot be built on.
- Zones: homes, shops, industry. Density unlocks as the city grows.
- Buildings must touch a road to work.

### Residents
Each resident has: name, age, home, job, workplace, wage, savings, up to 6 friends, a daily routine, 6 need scores, an opinion of the mayor, and up to 12 memories.

A normal day: wake, travel to work or school, work, do something fun or shop, go home, sleep. Shift workers do it at different hours, so the city is alive at night.

### Happiness (0 to 100)
| Need | Weight | Goes down because of |
|---|---|---|
| Housing | 20 | High rent compared with wage, crowding, no home |
| Job and money | 20 | Unemployment, low pay, high taxes |
| Safety | 20 | Crime nearby, slow fire or police response |
| Commute | 15 | Long trips, traffic |
| Fun | 15 | No parks, shops, or friends nearby |
| Clean air | 10 | Factories and busy roads near home |

Happiness is the weighted total. Needs move gradually, so one bad day does not ruin a person.

### Opinion of the mayor
Opinion is separate from happiness. Someone can be doing well and still dislike you.
- It drifts toward the person's happiness.
- Memories push it up or down: "Mayor broke the promise about the park, -12". Most fade over time. Broken promises fade slowest.
- Friends pull each other's opinions a little, so anger spreads.

### The "why" panel
Clicking a resident shows the exact numbers behind their mood, such as `Rent is 52% of pay: -14`. The panel must read the real values used in the calculation, never a separate guess.

### Money
Start with $50,000. Starting values:

| Item | Cost to build | Cost per day |
|---|---|---|
| Road tile | $100 | $1 |
| Park | $500 | $15 |
| Fire station | $5,000 | $120 |
| Police station | $6,000 | $150 |
| Clinic | $6,000 | $120 |
| School | $8,000 | $150 |

- Average wage is $120 per day. Income and business taxes start at 9% and can go from 0% to 20%.
- Rent rises when few homes are empty and falls when many are. Limit changes to 5% per month.
- You can borrow. Three months in a row below -$20,000 triggers a bankruptcy warning, then game over.

### Traffic
Do not simulate every car's physics. Each road piece tracks how many trips use it. Travel time goes up as a road fills. Cars on screen are drawn to match those numbers.

### Elections
- Every adult votes. Their chance of voting for you depends on their opinion of you compared with the rival.
- The rival picks a campaign based on your weakest area. If rent is the biggest complaint, they run on rent.
- Show weekly polls with a margin of error. Show results by neighborhood on election night.

### Growth steps
| Population | New problems | New tools |
|---|---|---|
| 50 | Not enough jobs | Roads, zones, parks |
| 250 | First crimes and fires | Police, fire, clinic |
| 1,000 | Rent and traffic | Buses, laws, apartments |
| 2,500 | Pollution, protests | Policies by neighborhood, towers |
| 5,000 | Everything at once | You win, then endless mode |

## Stages

### Stage 1: Map
- Camera: pan, rotate, zoom, with limits
- Map generated from a seed
- Place and remove roads and zones by dragging, with cost preview and undo
- Save, load, and autosave

**Done when:** a drawn road network survives a page reload exactly, and a full map runs at 60 fps.

### Stage 2: Residents
- Generate 200 residents with homes, jobs, friends, and routines
- Pathfinding on roads, with shared cached routes
- Click a person to see who they are and where they are going, with a follow camera
- Also run a test with 5,000 simple residents now, to find speed problems early

**Done when:** you can follow one person through a full day, nobody gets stuck over 30 simulated days, and the same seed gives the same result twice.

### Stage 3: Money
- Taxes, building costs, daily costs, loans
- Businesses that hire, earn, grow, and close
- Rent that reacts to demand
- Budget screen with a graph

**Done when:** every dollar in the budget adds up in an automatic test, and you can go broke.

### Stage 4: Happiness (first real version of the game)
- The six needs, opinions, and memories
- The "why" panel
- Map overlays for each need
- People move in when the city is good and move out when it is bad
- A basic election every 4 years with a win and lose screen

**Done when:** the numbers in the "why" panel add up to the real happiness score for every resident, and a friend can explain why they lost an election.

### Stage 5: Mayor powers
- 12 laws, each with winners and losers. Examples: rent limits, free buses, factory rules, late-night noise ban, tourism tax
- Budgets for police, fire, schools, and parks
- Speeches where you choose a promise with a deadline
- The game tracks each promise and people remember the result

**Done when:** no law is simply good or bad for everyone, and a broken promise visibly changes votes.

### Stage 6: Trouble
- Crime caused by unemployment, poor lighting, and low police coverage
- Fires that spread and depend on response time
- Protests that block roads when a neighborhood is angry enough
- Scandals from choices you made earlier, such as taking a developer's deal
- Rival candidates with names, personalities, and attack ads

**Done when:** every event has a cause the player could have noticed and prevented.

### Stage 7: Scale to 5,000
- Store resident data in typed arrays
- Spread heavy work across many steps, such as re-planning a few percent of routes each day
- Only animate people near the camera, about 300 at most
- Profile first, then fix the slowest thing

**Done when:** with 5,000 residents, a normal laptop holds 50+ fps at 3x speed and an average simulation step takes under 8 ms.

### Stage 8: Polish
- Better building models, day and night, weather, sound that matches the area
- A tutorial that teaches by giving small goals
- History charts and a newspaper that reports what you did
- Balance pass using bots

**Done when:** a new player reaches 250 people without outside help.

## Balance bots
Write simple mayors that play with no graphics, 100 cities each:

| Bot | Should happen |
|---|---|
| Does nothing | Loses the first election almost every time |
| Spends everything | Usually goes bankrupt |
| Raises taxes to the maximum | Rich, then voted out |
| Fixes the biggest complaint | Wins its first two elections about 80% of the time |

If a bot breaks the pattern, the balance is wrong.

## Risks
| Risk | Plan |
|---|---|
| 5,000 residents lag | Separate simulation, early speed test, animate only what is visible |
| Happiness feels random | The "why" panel uses real numbers |
| Growth is boring once stable | Each growth step adds a new problem |
| One best strategy | Balance bots, and laws that always upset someone |

## If you run short on usage
Stop after stage 4. That is a complete small game. Then do 5, then 7, then 6, then 8.
