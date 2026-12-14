/**
 * Background layer: the office backdrop. Drawn once into an offscreen canvas and reused every
 * frame; rebuilt only when the office theme or resolution changes. Director-made backgrounds
 * (D-008/D-078) will replace drawOffice() with an image.
 */
import { GROUND_TOP, VIEW_H, VIEW_W, type Frame, type Layer } from '../view';

export class BackgroundLayer implements Layer {
  private cache: HTMLCanvasElement | null = null;
  private cacheKey = '';

  constructor(private readonly scale: () => number) {}

  draw(f: Frame): void {
    const s = this.scale();
    const key = `${s}|${f.opts.office?.join(',') ?? ''}`;
    if (!this.cache || key !== this.cacheKey) {
      this.cache = document.createElement('canvas');
      this.cache.width = Math.round(VIEW_W * s);
      this.cache.height = Math.round(VIEW_H * s);
      const c = this.cache.getContext('2d')!;
      c.scale(s, s);
      drawOffice(c, f.opts.office);
      this.cacheKey = key;
    }
    f.ctx.drawImage(this.cache, 0, 0, VIEW_W, VIEW_H);
  }

  reset(): void {
    this.cache = null;
  }
}

/** Placeholder "Startup Incubator" office. */
function drawOffice(c: CanvasRenderingContext2D, office?: [string, string]): void {
  c.fillStyle = office?.[0] ?? '#d8dee6';
  c.fillRect(0, 0, VIEW_W, VIEW_H);
  c.fillStyle = '#c3ccd6';
  for (let i = 0; i < 9; i++) c.fillRect(40 + i * 140, 60, 90, 120); // windows
  c.fillStyle = '#a6b1bd';
  c.fillRect(0, GROUND_TOP - 30, VIEW_W, 30); // back wall trim
  c.fillStyle = office?.[1] ?? '#9aa5a1';
  c.fillRect(0, GROUND_TOP - 10, VIEW_W, VIEW_H - GROUND_TOP + 10); // carpet
  c.strokeStyle = 'rgba(0,0,0,0.06)';
  for (let x = 0; x < VIEW_W + 40; x += 40) {
    c.beginPath();
    c.moveTo(x, GROUND_TOP - 10);
    c.lineTo(x - 30, VIEW_H);
    c.stroke();
  }
}
