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
