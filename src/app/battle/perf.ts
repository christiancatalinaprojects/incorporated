/**
 * Frame-time meter (testing aid, Settings → Display). Shows frames per second, the average and
 * worst frame interval over the last second, and how long drawing took. Updates 4× a second.
 */
export class PerfMeter {
  private frames: number[] = [];
  private draws: number[] = [];
  private lastShow = 0;

  constructor(private readonly el: HTMLElement | null) {}

  frame(dtMs: number, drawMs: number, on: boolean): void {
    if (!this.el) return;
    this.el.hidden = !on;
    if (!on) return;
    this.frames.push(dtMs);
    this.draws.push(drawMs);
    if (this.frames.length > 120) this.frames.shift();
    if (this.draws.length > 120) this.draws.shift();
    const now = performance.now();
    if (now - this.lastShow < 250) return;
    this.lastShow = now;
    const avg = this.frames.reduce((a, b) => a + b, 0) / this.frames.length;
    const worst = Math.max(...this.frames);
    const draw = this.draws.reduce((a, b) => a + b, 0) / this.draws.length;
    this.el.textContent = `${Math.round(1000 / Math.max(1, avg))} fps · avg ${avg.toFixed(1)} ms · worst ${worst.toFixed(0)} ms · draw ${draw.toFixed(2)} ms`;
  }
}
