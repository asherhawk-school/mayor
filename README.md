# Mayor

A 3D city game for the browser. Grow a town of 50 into a city of 5,000 without getting voted out.

**Play it:** https://asherhawk-school.github.io/mayor/

Every person in your city has a home, a job, friends, a daily routine, and an opinion of you. Click anyone to see exactly why they feel the way they do. Every four years, they vote.

## How to play

The goals on the left of the screen teach the game one small step at a time. In short:

1. Draw roads, then mark land beside them for homes, shops, and industry.
2. Start the clock. Builders, companies, and families come when there is a reason to.
3. Fix what people complain about: rent, jobs, crime, traffic, parks, and smoke.
4. Win the election on day 48, and every 48 days after that.

Bigger cities bring new tools and new trouble. Fire, police, clinics, and schools open at 250 people. Laws and buses open at 1,000. Towers and laws for single neighborhoods open at 2,500. Fires, robberies, protests, and scandals always have a cause, and you are warned first.

## Controls

The game is made for a mouse or trackpad and a keyboard.

| Action | Control |
|---|---|
| Pause or go | Tap `Space` |
| Pick a tool | `1` to `9`, or click it |
| Build | Drag on the map, and let go. `Esc` cancels |
| Undo | `⌘Z` or `Ctrl+Z` |
| Look closer | With the Look tool, click a person, a car, or a building |
| Move | `W` `A` `S` `D`, arrow keys, or hold `Space` and drag |
| Turn and tilt | `Q` `E` and `R` `F`, or right-drag |
| Zoom | Scroll, pinch, or `+` `-` |

Your city saves in your browser as you play. The same map seed always makes the same map, so you can share a seed with a friend. Sound is off until you turn it on with the button in the top right corner.

## Run it yourself

```bash
npm install
npm run dev
```

Then open http://localhost:5173. `npm test` runs the tests, and `npm run bots` lets four simple mayors play 100 cities each to check the balance.

It is written in TypeScript with [Three.js](https://threejs.org/) and Vite. The simulation runs in a Web Worker and never touches the graphics, so it can also run by itself in Node, much faster than real time.

- [mayor-plan.md](mayor-plan.md): the full plan, stage by stage
- [PROGRESS.md](PROGRESS.md): what is done, how each part was checked, and known limits
