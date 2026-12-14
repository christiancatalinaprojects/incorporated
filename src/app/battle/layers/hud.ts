/**
 * HUD layer (screen space, outside the camera): clock, team labels, boss bar, banners and the
 * brief screen flash. Drawn last so it never shakes.
 */
import type { BannerStyle } from '../fx';
import { VIEW_W, VIEW_H, type Frame, type Layer } from '../view';

const BANNER_MS: Record<BannerStyle, number> = { telegraph: 2200, phase: 2500, boss: 2500, arena: 2500, info: 2500 };
const BANNER_BG: Record<BannerStyle, string> = {
  telegraph: 'rgba(201,42,42,0.92)', phase: 'rgba(176,106,0,0.92)', boss: 'rgba(31,58,107,0.9)', arena: 'rgba(31,58,107,0.9)', info: 'rgba(31,58,107,0.9)',
};

export class HudLayer implements Layer {
  private banner: { text: string; style: BannerStyle; born: number } | null = null;
  private flash: { color: string; born: number } | null = null;

  showBanner(text: string, style: BannerStyle, wall: number): void {
    this.banner = { text, style, born: wall };
  }

  showFlash(color: string, wall: number): void {
    this.flash = { color, born: wall };
  }

  reset(): void {
    this.banner = null;
    this.flash = null;
  }

  draw(f: Frame): void {
    const c = f.ctx;
    const b = f.battle;
    if (this.flash && !f.opts.reducedMotion) {
      const k = (f.wall - this.flash.born) / 220;
      if (k < 1) {
        c.globalAlpha = 1 - k;
        c.fillStyle = this.flash.color;
        c.fillRect(0, 0, VIEW_W, VIEW_H);
        c.globalAlpha = 1;
      } else this.flash = null;
    }

    const ot = b.overtime();
    c.fillStyle = ot.level ? '#c92a2a' : '#1f3a6b';
    c.fillRect(VIEW_W / 2 - 90, 8, 180, 34);
    c.fillStyle = '#fff';
    c.font = 'bold 20px system-ui, sans-serif';
    c.textAlign = 'center';
    c.fillText(`${(b.nowMs / 1000).toFixed(1)}s${ot.level ? '  OT' : ''}`, VIEW_W / 2, 32);
    c.font = 'bold 14px system-ui, sans-serif';
    c.textAlign = 'left';
    c.fillStyle = '#1f3a6b';
    c.fillText('YOUR COMPANY', 16, 28);
    c.textAlign = 'right';
    c.fillText('RIVAL FIRM', VIEW_W - 16, 28);

    const boss = b.units.find((u) => u.side === 'enemy' && u.spec.tags?.includes('boss') && !u.spec.tags.includes('board'));
    if (boss) {
      const w = 420;
      const x0 = VIEW_W / 2 - w / 2;
      const frac = boss.alive ? Math.max(0, boss.hp) / Math.max(1, boss.stats.maxHp) : 0;
      c.fillStyle = '#222';
      c.fillRect(x0 - 2, 48, w + 4, 22);
      c.fillStyle = '#6b0f0f';
      c.fillRect(x0, 50, w, 18);
      c.fillStyle = '#e03131';
      c.fillRect(x0, 50, w * frac, 18);
      for (const t of [0.6, 0.5, 0.25]) {
        c.fillStyle = 'rgba(255,255,255,0.5)';
        c.fillRect(x0 + w * t, 50, 2, 18);
      }
      c.fillStyle = '#fff';
      c.font = 'bold 13px system-ui, sans-serif';
      c.textAlign = 'center';
      const board = b.units.filter((u) => u.side === 'enemy' && u.spec.tags?.includes('board'));
      c.fillText(`${boss.name.toUpperCase()}${board.length ? ` · DIRECTORS ${board.filter((u) => u.alive).length}/${board.length}` : ''}`, VIEW_W / 2, 64);
    }

    const bn = this.banner;
    if (bn && f.wall - bn.born < BANNER_MS[bn.style]) {
      const age = f.wall - bn.born;
      // Slide in over 120 ms (skipped with Reduced Motion).
      const slide = f.opts.reducedMotion ? 0 : Math.max(0, 1 - age / 120) * -VIEW_W * 0.15;
      c.fillStyle = BANNER_BG[bn.style];
      c.fillRect(0, 200, VIEW_W, 56);
      c.fillStyle = '#fff';
      c.font = 'bold 28px system-ui, sans-serif';
      c.textAlign = 'center';
      c.fillText(bn.text, VIEW_W / 2 + slide, 238);
    }
  }
}
