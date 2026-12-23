import { Game } from './game.ts';
import { byId, showNotice } from './ui/page.ts';

try {
  const stress = new URLSearchParams(location.search).has('stress');
  const game = new Game(byId<HTMLCanvasElement>('map'), stress);
  // Lets a developer look inside the running game from the browser console.
  if (import.meta.env.DEV) Object.assign(window, { mayor: game });
} catch (error) {
  console.error(error);
  showNotice('The 3D map could not start. Check that WebGL is turned on in this browser.', 'bad');
}
