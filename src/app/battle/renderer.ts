/**
 * Canvas 2D battle renderer (placeholder stick rigs, D-024).
 * Reads Battle state and events only. Never writes to the simulation and never
 * draws from the gameplay RNG (cosmetic jitter uses its own stream).
 */
import type { Battle, BattleEvent, UnitState } from '../../sim/combat/battle';
import type { Department, Family, StatusId } from '../../sim/combat/types';
import combatConfig from '../../../content/config/combat.v1.json';
import { ART_PARTS, ArtLibrary } from './art';

export const VIEW_W = 1280;
export const VIEW_H = 560;
const PAD = 70;
const GROUND_TOP = 300;
const GROUND_DEPTH = 170;

const DEPT_COLOR: Record<Department, string> = {
  SALES: '#d9480f',
  SECURITY: '#1c4e80',
  IT: '#2b8a3e',
  HR: '#c2255c',
  ACCOUNTING: '#5f3dc4',
  MARKETING: '#e67700',
};
const DEPT_SHORT: Record<Department, string> = { SALES: 'SAL', SECURITY: 'SEC', IT: 'IT', HR: 'HR', ACCOUNTING: 'ACC', MARKETING: 'MKT' };

/** Status chips: letters + shape + color, so color is never the only cue (UX-03). */
const STATUS_CHIP: Record<StatusId, { label: string; color: string; shape: 'circle' | 'square' | 'diamond' | 'triangle' }> = {
  burn: { label: 'BRN', color: '#e8590c', shape: 'triangle' },
  bleed: { label: 'BLD', color: '#c92a2a', shape: 'diamond' },
  chill: { label: 'CHL', color: '#1c7ed6', shape: 'circle' },
  shock: { label: 'SHK', color: '#f08c00', shape: 'diamond' },
  stun: { label: 'STN', color: '#868e96', shape: 'square' },
  poison: { label: 'PSN', color: '#5c940d', shape: 'circle' },
  weakened: { label: 'WKN', color: '#495057', shape: 'square' },
  exposed: { label: 'EXP', color: '#9c36b5', shape: 'triangle' },
  haste: { label: 'HST', color: '#0ca678', shape: 'triangle' },
  barrier: { label: 'BAR', color: '#339af0', shape: 'square' },
};

interface Floater {
  x: number;
  y: number;
  text: string;
  color: string;
  born: number;
  size: number;
}

export interface RenderOptions {
  showAllNumbers: boolean;
  reducedMotion: boolean;
  /** Office theme cosmetic (wall, floor colours); presentation only. */
  office?: [string, string];
}

export class BattleRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private floaters: Floater[] = [];
  private lastHit = new Map<string, number>();
  private lastAbility = new Map<string, number>();
  private lastReaction = new Map<string, number>();
  private banner: { text: string; born: number; style?: 'phase' | 'telegraph' | 'boss' | 'arena' } | null = null;
  private wall = 0;
  private readonly art: ArtLibrary | null = typeof Image !== 'undefined' && Object.keys(ART_PARTS).length ? new ArtLibrary() : null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas not available');
    this.ctx = ctx;
    canvas.width = VIEW_W;
    canvas.height = VIEW_H;
  }

  reset(): void {
    this.floaters = [];
    this.lastHit.clear();
    this.lastAbility.clear();
    this.lastReaction.clear();
    this.banner = null;
  }

  sx(xMilli: number): number {
    return PAD + (xMilli / 1000 / combatConfig.arena.width) * (VIEW_W - 2 * PAD);
  }
  sy(yMilli: number): number {
    return GROUND_TOP + (yMilli / 1000 / combatConfig.arena.depth) * GROUND_DEPTH;
  }

  /** Feed simulation events (consumed after each step). wallMs is real time for animation only. */
  ingest(b: Battle, events: BattleEvent[], wallMs: number, opts: RenderOptions): void {
    this.wall = wallMs;
    this.groupReactions(b, events, wallMs);
    for (const e of events) {
      if (e.type === 'hit') {
        this.lastHit.set(e.tgt, wallMs);
        if (opts.showAllNumbers || e.big || e.crit) {
          const u = b.byKey.get(e.tgt);
          if (u) this.float(u, e.crit ? `${e.amount}!` : String(e.amount), e.crit ? '#ffd43b' : '#fff', e.crit ? 26 : e.big ? 20 : 14);
        }
      } else if (e.type === 'heal' && (opts.showAllNumbers || e.big)) {
        const u = b.byKey.get(e.tgt);
        if (u) this.float(u, `+${e.amount}`, '#69db7c', e.big ? 20 : 14);
      } else if (e.type === 'ko') {
        const u = b.byKey.get(e.unit);
        if (u) this.float(u, 'KO!', '#ff6b6b', 28);
      } else if (e.type === 'revive') {
        const u = b.byKey.get(e.unit);
        if (u) this.float(u, 'REHIRED!', '#74c0fc', 22);
      } else if (e.type === 'ability') {
        const u = b.byKey.get(e.src);
        const lastShown = this.lastAbility.get(e.src) ?? -1e9;
        if (u && (opts.showAllNumbers || wallMs - lastShown > 1500)) {
          this.lastAbility.set(e.src, wallMs);
          this.float(u, e.name, '#e7f5ff', 15, -40);
        }
      } else if (e.type === 'reaction') {
        // Grouped below: one label per reaction type per moment.
      } else if (e.type === 'announce') {
        // Boss/elite mechanics: telegraphs warn before the effect lands (D-068).
        this.banner = { text: e.style === 'telegraph' ? `⚠ ${e.text}` : e.text, born: wallMs, style: e.style };
      } else if (e.type === 'summon') {
        const u = b.byKey.get(e.unit);
        if (u) this.float(u, 'REINFORCEMENTS!', '#ffd43b', 18, -20);
      } else if (e.type === 'overtime') {
        this.banner = { text: e.level >= 3 ? 'OVERTIME — NO MORE HEALING' : `OVERTIME ${e.level}`, born: wallMs };
      } else if (e.type === 'end') {
        this.banner = { text: e.outcome === 'victory' ? 'QUARTERLY TARGETS MET' : e.reason === 'timeout' ? 'MEETING RAN OVER — DEFEAT' : 'DEFEAT', born: wallMs };
      }
    }
  }

  /** Same reaction on many units at once → one "NAME ×N" label (readability, D-021/D-024). */
  private groupReactions(b: Battle, events: BattleEvent[], wallMs: number): void {
    const groups = new Map<string, string[]>();
    for (const e of events) if (e.type === 'reaction') groups.set(e.reaction, [...(groups.get(e.reaction) ?? []), e.tgt]);
    for (const [reaction, targets] of groups) {
      if (wallMs - (this.lastReaction.get(reaction) ?? -1e9) < 900) continue;
      this.lastReaction.set(reaction, wallMs);
      const u = b.byKey.get(targets[0]!);
      const name = reaction.replace(/_/g, ' ').toUpperCase() + (targets.length > 1 ? ` ×${targets.length}` : '');
      if (u) this.float(u, name, '#ffa94d', 18, -20);
    }
  }

  private float(u: UnitState, text: string, color: string, size: number, dy = 0): void {
    const x = this.sx(u.x);
    let y = this.sy(u.y) - 120 + dy;
    // Stack upward instead of overlapping recent text nearby (cosmetic only).
    for (let guard = 0; guard < 8; guard++) {
      const clash = this.floaters.some((f) => this.wall - f.born < 450 && Math.abs(f.x - x) < 90 && Math.abs(f.y - y) < f.size);
      if (!clash) break;
      y -= size + 2;
    }
    this.floaters.push({ x, y, text, color, born: this.wall, size });
    if (this.floaters.length > 60) this.floaters.shift();
  }

  private office: [string, string] | undefined;

  draw(b: Battle, opts: RenderOptions): void {
    this.office = opts.office;
    const c = this.ctx;
    // Backdrop: placeholder "Startup Incubator" office.
    c.fillStyle = this.office?.[0] ?? '#d8dee6';
    c.fillRect(0, 0, VIEW_W, VIEW_H);
    c.fillStyle = '#c3ccd6';
    for (let i = 0; i < 9; i++) c.fillRect(40 + i * 140, 60, 90, 120); // windows
    c.fillStyle = '#a6b1bd';
    c.fillRect(0, GROUND_TOP - 30, VIEW_W, 30); // back wall trim
    c.fillStyle = this.office?.[1] ?? '#9aa5a1';
    c.fillRect(0, GROUND_TOP - 10, VIEW_W, VIEW_H - GROUND_TOP + 10); // carpet
    c.strokeStyle = 'rgba(0,0,0,0.06)';
    for (let x = 0; x < VIEW_W; x += 40) {
      c.beginPath();
      c.moveTo(x, GROUND_TOP - 10);
      c.lineTo(x - 30, VIEW_H);
      c.stroke();
    }

    // Projectiles.
    for (const p of b.projectiles) {
      c.fillStyle = familyColor(p.family);
      c.beginPath();
      c.arc(this.sx(p.x), this.sy(p.y) - 60, p.splash ? 7 : 4, 0, Math.PI * 2);
      c.fill();
    }

    // Units, back to front by depth.
    const order = [...b.units].sort((a, z) => a.y - z.y || (a.key < z.key ? -1 : 1));
    for (const u of order) this.drawUnit(b, u, opts);

    // Floating text.
    const life = 1100;
    this.floaters = this.floaters.filter((f) => this.wall - f.born < life);
    for (const f of this.floaters) {
      const age = (this.wall - f.born) / life;
      c.globalAlpha = 1 - age;
      c.font = `bold ${f.size}px system-ui, sans-serif`;
      c.textAlign = 'center';
      c.lineWidth = 4;
      c.strokeStyle = '#111';
      const y = f.y - (opts.reducedMotion ? 0 : age * 40);
      c.strokeText(f.text, f.x, y);
      c.fillStyle = f.color;
      c.fillText(f.text, f.x, y);
    }
    c.globalAlpha = 1;

    // HUD: clock and overtime.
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

    // Boss health bar (champion) and remaining executives.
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

    if (this.banner && this.wall - this.banner.born < (this.banner.style === 'telegraph' ? 2200 : 2500)) {
      const st = this.banner.style;
      c.fillStyle = st === 'telegraph' ? 'rgba(201,42,42,0.92)' : st === 'phase' ? 'rgba(176,106,0,0.92)' : 'rgba(31,58,107,0.9)';
      c.fillRect(0, 200, VIEW_W, 56);
      c.fillStyle = '#fff';
      c.font = 'bold 28px system-ui, sans-serif';
      c.textAlign = 'center';
      c.fillText(this.banner.text, VIEW_W / 2, 238);
    }
  }

  /** Bosses and directors are drawn larger (D-023; placeholder art). */
  private drawUnit(b: Battle, u: UnitState, opts: RenderOptions): void {
    const tags = u.spec.tags ?? [];
    const scale = tags.includes('boss') ? (tags.includes('board') ? 1.2 : 1.4) : tags.includes('elite-leader') ? 1.15 : tags.includes('summon') ? 0.85 : 1;
    if (scale === 1) return this.drawUnitInner(b, u, opts);
    const c = this.ctx;
    const x = this.sx(u.x);
    const feet = this.sy(u.y);
    c.save();
    c.translate(x, feet);
    c.scale(scale, scale);
    c.translate(-x, -feet);
    this.drawUnitInner(b, u, opts);
    c.restore();
  }

  private drawUnitInner(b: Battle, u: UnitState, opts: RenderOptions): void {
    const c = this.ctx;
    const color = DEPT_COLOR[u.spec.department];
    const x = this.sx(u.x);
    let feet = this.sy(u.y);
    const facing = u.side === 'player' ? 1 : -1;
    const isPlayer = u.side === 'player';

    if (u.airborne && !opts.reducedMotion) {
      const a = u.airborne;
      const t = Math.min(1, (b.nowMs - a.startMs) / Math.max(1, a.endMs - a.startMs));
      feet -= Math.sin(t * Math.PI) * 50; // cartoon arc (presentation only)
    }

    // Shadow + team marker (shape differs per team: circle = you, diamond = rival).
    c.fillStyle = 'rgba(0,0,0,0.2)';
    c.beginPath();
    c.ellipse(x, this.sy(u.y) + 2, 22, 6, 0, 0, Math.PI * 2);
    c.fill();

    if (!u.alive) {
      // Knocked out: lying down, faded.
      c.globalAlpha = 0.45;
      c.strokeStyle = '#222';
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(x - 30, feet - 6);
      c.lineTo(x + 20, feet - 6);
      c.stroke();
      c.fillStyle = '#f1d3b3';
      c.beginPath();
      c.arc(x + 32 * facing * -1, feet - 14, 14, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.font = 'bold 12px system-ui';
      c.fillStyle = '#222';
      c.textAlign = 'center';
      c.fillText('x_x', x + 32 * facing * -1, feet - 10);
      c.globalAlpha = 1;
      return;
    }

    const hitFlash = this.wall - (this.lastHit.get(u.key) ?? -1e9) < 120 && !opts.reducedMotion;
    const attacking = b.nowMs - u.lastAttackMs < 180 && u.lastAttackMs >= 0;
    const stunned = !!u.statuses.stun;
    const hipY = feet - 38;
    const shoulderY = feet - 70;
    const headY = feet - 98;

    const art = this.art?.hasBody(u.spec.department) ? this.art : null;
    if (art) {
      this.drawArtBody(art, u, x, feet, facing, attacking, hitFlash);
    } else {
      c.lineCap = 'round';
      c.strokeStyle = hitFlash ? '#fff' : '#222';
      c.lineWidth = 5;
      // Legs (walk cycle from x position — cosmetic).
      const stride = Math.sin(u.x / 6000) * 8;
      c.beginPath();
      c.moveTo(x, hipY);
      c.lineTo(x - 8 + stride, feet);
      c.moveTo(x, hipY);
      c.lineTo(x + 8 - stride, feet);
      c.stroke();
      // Torso in department color (outfit placeholder).
      c.strokeStyle = hitFlash ? '#fff' : color;
      c.lineWidth = 12;
      c.beginPath();
      c.moveTo(x, hipY);
      c.lineTo(x, shoulderY);
      c.stroke();
      // Arms: front arm swings when attacking.
      c.strokeStyle = hitFlash ? '#fff' : '#222';
      c.lineWidth = 5;
      const reach = attacking ? 30 : 16;
      const handX = x + facing * reach;
      const handY = shoulderY + (attacking ? -6 : 16);
      c.beginPath();
      c.moveTo(x, shoulderY + 4);
      c.lineTo(x - facing * 12, shoulderY + 24);
      c.moveTo(x, shoulderY + 4);
      c.lineTo(handX, handY);
      c.stroke();
      // Weapon placeholder by family.
      this.drawWeapon(u.weapon.family, u.spec.weaponId === null, handX, handY, facing, attacking);
      // Big head.
      c.fillStyle = hitFlash ? '#fff' : '#f1d3b3';
      c.strokeStyle = color;
      c.lineWidth = 4;
      c.beginPath();
      c.arc(x, headY, 24, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }
    // Face.
    c.fillStyle = '#222';
    const eyeX = x + facing * 8;
    if (stunned) {
      c.font = 'bold 14px system-ui';
      c.textAlign = 'center';
      c.fillText('@ @', x + facing * 4, headY + 2);
    } else {
      c.beginPath();
      c.arc(eyeX - 5, headY - 4, 3, 0, Math.PI * 2);
      c.arc(eyeX + 6, headY - 4, 3, 0, Math.PI * 2);
      c.fill();
      c.lineWidth = 2;
      c.strokeStyle = '#222';
      c.beginPath();
      if (attacking) c.arc(eyeX, headY + 8, 6, 0, Math.PI); // yell
      else {
        c.moveTo(eyeX - 6, headY + 9);
        c.lineTo(eyeX + 6, headY + 9);
      }
      c.stroke();
    }
    // Team marker above head: circle = your company, diamond = rival (not color-only).
    c.fillStyle = isPlayer ? '#1f3a6b' : '#b3261e';
    c.beginPath();
    if (isPlayer) c.arc(x, headY - 56, 6, 0, Math.PI * 2);
    else {
      c.moveTo(x, headY - 63);
      c.lineTo(x + 7, headY - 56);
      c.lineTo(x, headY - 49);
      c.lineTo(x - 7, headY - 56);
    }
    c.fill();

    // HP bar + barrier.
    const w = 56;
    const barY = headY - 42;
    const hpFrac = Math.max(0, u.hp) / u.stats.maxHp;
    c.fillStyle = '#222';
    c.fillRect(x - w / 2 - 1, barY - 1, w + 2, 9);
    c.fillStyle = hpFrac > 0.5 ? '#40c057' : hpFrac > 0.25 ? '#fab005' : '#fa5252';
    c.fillRect(x - w / 2, barY, w * hpFrac, 7);
    const bar = u.statuses.barrier?.magnitude ?? 0;
    if (bar > 0) {
      c.fillStyle = '#74c0fc';
      c.fillRect(x - w / 2, barY - 4, Math.min(w, (w * bar) / u.stats.maxHp), 3);
    }
    // Name tag.
    c.font = '13px system-ui, sans-serif';
    c.textAlign = 'center';
    c.fillStyle = '#111';
    c.fillText(`${u.name.split(" ")[0]} · ${DEPT_SHORT[u.spec.department]}`, x, barY - 8);

    // Status chips.
    const ids = (Object.keys(u.statuses) as StatusId[]).filter((s) => s !== 'barrier' || bar > 0);
    ids.forEach((s, i) => this.drawChip(s, u.statuses[s]!.stacks, x - ((ids.length - 1) * 30) / 2 + i * 30, feet + 18));
  }

  private drawChip(s: StatusId, stacks: number, cx: number, cy: number): void {
    const c = this.ctx;
    const chip = STATUS_CHIP[s];
    c.fillStyle = chip.color;
    c.beginPath();
    if (chip.shape === 'circle') c.arc(cx, cy, 9, 0, Math.PI * 2);
    else if (chip.shape === 'square') c.rect(cx - 9, cy - 9, 18, 18);
    else if (chip.shape === 'diamond') {
      c.moveTo(cx, cy - 11);
      c.lineTo(cx + 11, cy);
      c.lineTo(cx, cy + 11);
      c.lineTo(cx - 11, cy);
    } else {
      c.moveTo(cx, cy - 11);
      c.lineTo(cx + 11, cy + 9);
      c.lineTo(cx - 11, cy + 9);
    }
    c.fill();
    c.fillStyle = '#fff';
    c.font = 'bold 8px system-ui';
    c.textAlign = 'center';
    c.fillText(chip.label, cx, cy + 3);
    if (stacks > 1) {
      c.fillStyle = '#111';
      c.font = 'bold 10px system-ui';
      c.fillText(`×${stacks}`, cx + 12, cy - 8);
    }
  }

  /** Image rig (D-078): legs, torso/outfit, arms, weapon, head, hair, accessory, assembled on the rig points. */
  private drawArtBody(art: ArtLibrary, u: UnitState, x: number, feet: number, facing: number, attacking: boolean, hitFlash: boolean): void {
    const c = this.ctx;
    const hipY = feet - 38;
    const shoulderY = feet - 70;
    const headY = feet - 98;
    const stride = Math.sin(u.x / 6000) * 0.25;
    const leg = art.pick('leg/default')!;
    art.draw(c, leg, x, hipY, -stride, facing);
    art.draw(c, leg, x, hipY, stride, facing);
    const back = art.pick('arm/default')!;
    art.draw(c, back, x, shoulderY + 4, 0.5, facing);
    art.draw(c, art.pick(`torso/${u.spec.department}`, 'torso/default')!, x, hipY, 0, facing);
    const outfitId = u.spec.outfitId;
    const outfit = outfitId ? art.pick(`outfit/${outfitId}`) : null;
    if (outfit) art.draw(c, outfit, x, hipY, 0, facing);
    const acc = u.spec.accessoryId ? art.pick(`accessory/${u.spec.accessoryId}`) : null;
    if (acc) art.draw(c, acc, x + facing * 6, shoulderY + 12, 0, facing);
    const armAngle = attacking ? -1.3 : -0.4;
    art.draw(c, back, x, shoulderY + 4, armAngle, facing);
    const handX = x + facing * (attacking ? 30 : 16);
    const handY = shoulderY + (attacking ? -6 : 16);
    const weapon = u.spec.weaponId ? art.pick(`weapon/${u.spec.weaponId}`, `weapon/${u.weapon.family}`) : null;
    if (weapon) art.draw(c, weapon, handX, handY, attacking ? -0.4 : 0.6, facing);
    else this.drawWeapon(u.weapon.family, u.spec.weaponId === null, handX, handY, facing, attacking);
    const bossId = u.spec.tags?.find((t) => t.startsWith('BOSS-'));
    const head = (bossId && art.pick(`boss/${bossId}`)) || art.pick('head/default')!;
    art.draw(c, head, x, headY, 0, facing);
    const hair = u.spec.look ? art.pick(`hair/${u.spec.look.hair}`) : null;
    if (hair) art.draw(c, hair, x, headY, 0, facing);
    if (hitFlash) {
      c.fillStyle = 'rgba(255,255,255,0.5)';
      c.beginPath();
      c.arc(x, headY, 26, 0, Math.PI * 2);
      c.fill();
    }
  }

  private drawWeapon(f: Family, unarmed: boolean, hx: number, hy: number, facing: number, attacking: boolean): void {
    const c = this.ctx;
    c.save();
    c.translate(hx, hy);
    c.scale(facing, 1);
    c.rotate(attacking ? -0.4 : 0.6);
    c.fillStyle = familyColor(f);
    c.strokeStyle = '#222';
    c.lineWidth = 2;
    if (unarmed) {
      c.beginPath();
      c.arc(0, 0, 6, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    } else if (['BLUNT', 'HEAVY', 'IMPROVISED'].includes(f)) {
      c.fillRect(-3, -40, 7, 40);
      c.fillRect(-9, -48, 19, f === 'HEAVY' ? 16 : 10);
    } else if (f === 'BLADE') {
      c.fillRect(-2, -44, 5, 44);
    } else if (['BALLISTIC', 'PRECISION', 'MECHANICAL', 'ALIEN', 'EXPLOSIVE', 'OFFICE', 'ELECTRONIC'].includes(f)) {
      c.fillRect(0, -6, f === 'PRECISION' ? 40 : 26, 10);
      c.fillRect(0, 0, 7, 12);
    } else if (f === 'DEFENSIVE') {
      c.fillRect(2, -26, 10, 40);
    } else {
      c.fillRect(-2, -30, 6, 30);
      c.beginPath();
      c.arc(1, -32, 6, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }
}

function familyColor(f: Family): string {
  const map: Partial<Record<Family, string>> = {
    BLUNT: '#8d6e63', BLADE: '#adb5bd', UNARMED: '#f1d3b3', OFFICE: '#495057', HEAVY: '#343a40', BALLISTIC: '#212529',
    PRECISION: '#5c7cfa', EXPLOSIVE: '#f76707', MECHANICAL: '#fab005', ELECTRONIC: '#22b8cf', ELEMENTAL: '#ff6b6b',
    MEDICAL: '#ffffff', DEFENSIVE: '#4dabf7', IMPROVISED: '#e599f7', MAGICAL: '#9775fa', ALIEN: '#51cf66',
  };
  return map[f] ?? '#888';
}
