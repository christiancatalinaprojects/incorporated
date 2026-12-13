/** App entry: the game (menu → setup → run) with the internal Combat Lab one click away. */
import { Game } from './game/game';
import { startLab } from './lab';
import './game/game.css';

const app = document.querySelector<HTMLElement>('#app')!;
let stopLab: (() => void) | null = null;
const game = new Game(app, () => {
  stopLab = startLab(app, () => {
    stopLab?.();
    stopLab = null;
    void game.start();
  });
});
void game.start();

// Offline support (SAV-06): production builds register the generated service worker.
// Inside a hosted frame (the playtest link) service workers aren't allowed, so don't try.
if (import.meta.env.PROD && 'serviceWorker' in navigator && window.top === window) {
  window.addEventListener('load', () => void navigator.serviceWorker.register('./sw.js').catch(() => undefined));
}
