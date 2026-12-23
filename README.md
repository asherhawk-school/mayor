# Mayor

A 3D city game for the browser. Grow a town of 50 into a city of 5,000 without getting voted out.

**Play it:** https://asherhawk-school.github.io/mayor/

The game is being built in stages. **Stage 1 is done:** you can explore the map, draw roads, and mark land for homes, shops, and industry. Nobody lives there yet. Residents come in stage 2, and elections in stage 4.

## Controls

Pick a tool, drag on the map, and let go to build. The cost shows next to your pointer as you drag. The game is made for a mouse or trackpad and a keyboard.

| Action | Control |
|---|---|
| Pick a tool | `1` look, `2` road, `3` homes, `4` shops, `5` industry, `6` remove |
| Cancel a drag | `Esc` |
| Undo | `⌘Z` or `Ctrl+Z` |
| Move | `W` `A` `S` `D`, arrow keys, or hold `Space` and drag |
| Turn and tilt | `Q` `E` and `R` `F`, or right-drag |
| Zoom | Scroll, pinch, or `+` `-` |

Your city saves in your browser after every change. The same map seed always makes the same map, so you can share a seed with a friend.

## Run it yourself

```bash
npm install
npm run dev
```

Then open http://localhost:5173. `npm test` runs the tests.

It is written in TypeScript with [Three.js](https://threejs.org/) and Vite. The simulation runs in a Web Worker and never touches the graphics, so it can also run by itself in Node.

- [mayor-plan.md](mayor-plan.md): the full plan, stage by stage
- [PROGRESS.md](PROGRESS.md): what is done, what is next, and known bugs
