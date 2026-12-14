/**
 * Camera (D-105): screen shake with smooth decay, applied to world layers only (the HUD stays
 * still). Off with Reduced Motion. Cosmetic random stream, never the gameplay RNG.
 */
import { cosmeticRng } from './view';

export class Camera {
  private trauma = 0;
  private readonly rnd = cosmeticRng(0xca11);

  /** Add shake in pixels; strongest request wins, capped so it never hides the fight. */
  shake(px: number): void {
    this.trauma = Math.min(10, Math.max(this.trauma, px));
  }

  /** Advance by dt ms and return the offset to apply this frame. */
  offset(dtMs: number, reduced: boolean): { x: number; y: number } {
    if (reduced || this.trauma < 0.2) {
      this.trauma = 0;
      return { x: 0, y: 0 };
    }
    const t = this.trauma;
    this.trauma *= Math.pow(0.5, dtMs / 70); // halves every 70 ms
    return { x: (this.rnd() * 2 - 1) * t, y: (this.rnd() * 2 - 1) * t * 0.6 };
  }

  reset(): void {
    this.trauma = 0;
  }
}
