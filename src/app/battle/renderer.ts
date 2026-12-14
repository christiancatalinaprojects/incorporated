/**
 * Battle renderer (D-105): a stack of layers over one canvas.
 *   background (cached) → [camera] projectiles → actors → particles → floaters [/camera] → HUD
 * It reads Battle state and events only. It never writes to the simulation and never draws
 * from the gameplay RNG. Events go through the FX table (fx.ts); positions are interpolated
 * between fixed simulation steps (interp.ts); the canvas is sized for the screen's pixel density.
 */
import type { Battle, BattleEvent, UnitState } from '../../sim/combat/battle';
import type { Sfx } from '../game/sfx';
import { Camera } from './camera';
import { fxFor } from './fx';
import { Interpolator } from './interp';
import { ActorLayer } from './layers/actors';
import { BackgroundLayer } from './layers/background';
import { FloaterLayer, ParticleLayer, ProjectileLayer } from './layers/effects';
import { HudLayer } from './layers/hud';
import { PerfMeter } from './perf';
import { VIEW_H, VIEW_W, type Frame, type RenderOptions } from './view';

export { VIEW_H, VIEW_W, type RenderOptions };

export class BattleRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private scale = 1;
  private readonly interp = new Interpolator();
  private readonly camera = new Camera();
  private readonly background = new BackgroundLayer(() => this.scale);
  private readonly projectiles = new ProjectileLayer();
  private readonly actors = new ActorLayer();
  private readonly particles = new ParticleLayer();
  private readonly floaters = new FloaterLayer();
  private readonly hud = new HudLayer();
  private readonly perf: PerfMeter;
  private readonly throttles = new Map<string, number>();
  private wall = 0;
  private resizeObs: ResizeObserver | null = null;

  constructor(private readonly canvas: HTMLCanvasElement, perfEl: HTMLElement | null = null) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas not available');
    this.ctx = ctx;
    this.perf = new PerfMeter(perfEl);
    this.resize();
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObs = new ResizeObserver(() => this.resize());
      this.resizeObs.observe(canvas);
    }
  }

  /** Backing store follows displayed size × devicePixelRatio (crisp on high-DPI), capped at 2×. */
  private resize(): void {
    const css = this.canvas.clientWidth || VIEW_W;
    const dpr = typeof devicePixelRatio === 'number' ? devicePixelRatio : 1;
    const s = Math.min(2, Math.max(0.5, Math.round(((css * dpr) / VIEW_W) * 4) / 4));
    if (s === this.scale && this.canvas.width === Math.round(VIEW_W * s)) return;
    this.scale = s;
    this.canvas.width = Math.round(VIEW_W * s);
    this.canvas.height = Math.round(VIEW_H * s);
  }

  reset(): void {
    for (const l of [this.background, this.actors, this.particles, this.floaters, this.hud]) l.reset();
    this.interp.reset();
    this.camera.reset();
    this.throttles.clear();
  }

  /** Remember positions before a simulation step (for interpolation). */
  capture(b: Battle): void {
    this.interp.capture(b);
  }

  /** Feed simulation events; returns the sounds to play. wallMs is real time for animation only. */
  ingest(b: Battle, events: BattleEvent[], wallMs: number, opts: RenderOptions): Sfx[] {
    this.wall = wallMs;
    const fx = fxFor(events, {
      battle: b,
      opts,
      unit: (k) => b.byKey.get(k),
      throttle: (key, ms) => {
        if (wallMs - (this.throttles.get(key) ?? -1e9) < ms) return false;
        this.throttles.set(key, wallMs);
        return true;
      },
    });
    const at = (u: UnitState) => this.interp.unit(u.key, u.x, u.y);
    for (const k of fx.hitUnits) this.actors.hit(k, wallMs);
    for (const s of fx.floaters) {
      const u = b.byKey.get(s.unit);
      if (u) this.floaters.add(s, u, at(u), wallMs);
    }
    for (const s of fx.particles) {
      const u = b.byKey.get(s.unit);
      if (u) this.particles.spawn(s, at(u), wallMs, opts.reducedMotion);
    }
    if (fx.shake) this.camera.shake(fx.shake);
    if (fx.flash) this.hud.showFlash(fx.flash, wallMs);
    if (fx.banner) this.hud.showBanner(fx.banner.text, fx.banner.style, wallMs);
    return fx.sfx;
  }

  /**
   * Draw one frame. alpha = how far between the previous and current simulation step
   * (0..1); now/dt = wall clock for animation. Defaults suit one-off draws (tests, lab).
   */
  draw(b: Battle, opts: RenderOptions, alpha = 1, now = this.wall, dt = 16): void {
    const t0 = performance.now();
    this.wall = now;
    this.interp.setAlpha(alpha);
    const c = this.ctx;
    c.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    const f: Frame = {
      ctx: c,
      battle: b,
      opts,
      wall: now,
      pos: (u) => this.interp.unit(u.key, u.x, u.y),
      projPos: (p) => this.interp.projectile(p.id, p.x, p.y),
    };
    this.background.draw(f);
    const off = this.camera.offset(dt, opts.reducedMotion);
    c.save();
    c.translate(off.x, off.y);
    this.projectiles.draw(f);
    this.actors.draw(f);
    this.particles.draw(f);
    this.floaters.draw(f);
    c.restore();
    this.hud.draw(f);
    this.perf.frame(dt, performance.now() - t0, !!opts.perf);
  }

  dispose(): void {
    this.resizeObs?.disconnect();
  }
}
