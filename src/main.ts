import { Game } from './game.ts';
import { byId, showNotice } from './ui/page.ts';

try {
  // `?stress` opens a city of 5,000 people, and `?stress=map` a completely full map.
  const asked = new URLSearchParams(location.search).get('stress');
  const stress = asked === null ? null : asked === 'map' ? 'map' : 'people';
  const game = new Game(byId<HTMLCanvasElement>('map'), stress);
  // Lets a developer look inside the running game from the browser console.
  if (import.meta.env.DEV) Object.assign(window, { mayor: game });
} catch (error) {
  console.error(error);
  showNotice('The 3D map could not start. Check that WebGL is turned on in this browser.', 'bad');
}
