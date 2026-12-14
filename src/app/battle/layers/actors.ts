/**
 * Actor layer: employees and rivals, back to front by depth. Uses interpolated positions.
 * Image rigs (D-078) draw through ArtLibrary when body parts exist; otherwise the vector stick
 * rig is drawn. Swap-in art only touches drawArtBody(); everything else stays.
 */
import type { UnitState } from '../../../sim/combat/battle';
import type { Department, Family, StatusId } from '../../../sim/combat/types';
import { ART_PARTS, ArtLibrary } from '../art';
import { sx, sy, type Frame, type Layer } from '../view';

const DEPT_COLOR: Record<Department, string> = { SALES: '#d9480f', SECURITY: '#1c4e80', IT: '#2b8a3e', HR: '#c2255c', ACCOUNTING: '#5f3dc4', MARKETING: '#e67700' };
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

export class ActorLayer implements Layer {
  private readonly lastHit = new Map<string, number>();
  private readonly art: ArtLibrary | null = typeof Image !== 'undefined' && Object.keys(ART_PARTS).length ? new ArtLibrary() : null;

  hit(unit: string, wall: number): void {
    this.lastHit.set(unit, wall);
  }

  reset(): void {
    this.lastHit.clear();
  }

  draw(f: Frame): void {
    const order = [...f.battle.units].sort((a, z) => a.y - z.y || (a.key < z.key ? -1 : 1));
    for (const u of order) this.drawUnit(f, u);
  }

  /** Bosses and directors are drawn larger (D-023; placeholder art). */
  private drawUnit(f: Frame, u: UnitState): void {
    const tags = u.spec.tags ?? [];
    const scale = tags.includes('boss') ? (tags.includes('board') ? 1.2 : 1.4) : tags.includes('elite-leader') ? 1.15 : tags.includes('summon') ? 0.85 : 1;
    if (scale === 1) return this.drawUnitInner(f, u);
    const p = f.pos(u);
    const x = sx(p.x);
    const feet = sy(p.y);
    const c = f.ctx;
    c.save();
    c.translate(x, feet);
    c.scale(scale, scale);
    c.translate(-x, -feet);
    this.drawUnitInner(f, u);
    c.restore();
  }

  private drawUnitInner(f: Frame, u: UnitState): void {
    const c = f.ctx;
    const b = f.battle;
    const opts = f.opts;
    const p = f.pos(u);
    const color = DEPT_COLOR[u.spec.department];
    const x = sx(p.x);
    const ground = sy(p.y);
    let feet = ground;
    const facing = u.side === 'player' ? 1 : -1;
    const isPlayer = u.side === 'player';

    if (u.airborne && !opts.reducedMotion) {
      const a = u.airborne;
      const t = Math.min(1, (b.nowMs - a.startMs) / Math.max(1, a.endMs - a.startMs));
      feet -= Math.sin(t * Math.PI) * 50; // cartoon arc (presentation only)
    }

    c.fillStyle = 'rgba(0,0,0,0.2)';
    c.beginPath();
    c.ellipse(x, ground + 2, 22, 6, 0, 0, Math.PI * 2);
    c.fill();

    if (!u.alive) {
      c.globalAlpha = 0.45;
      c.strokeStyle = '#222';
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(x - 30, feet - 6);
      c.lineTo(x + 20, feet - 6);
      c.stroke();
      c.fillStyle = '#f1d3b3';
      c.beginPath();
      c.arc(x - 32 * facing, feet - 14, 14, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.font = 'bold 12px system-ui';
      c.fillStyle = '#222';
      c.textAlign = 'center';
      c.fillText('x_x', x - 32 * facing, feet - 10);
      c.globalAlpha = 1;
      return;
    }

    const hitFlash = f.wall - (this.lastHit.get(u.key) ?? -1e9) < 120 && !opts.reducedMotion;
    const attacking = b.nowMs - u.lastAttackMs < 180 && u.lastAttackMs >= 0;
    const stunned = !!u.statuses.stun;
    const hipY = feet - 38;
    const shoulderY = feet - 70;
    const headY = feet - 98;

    const art = this.art?.hasBody(u.spec.department) ? this.art : null;
    if (art) this.drawArtBody(c, art, u, x, feet, facing, attacking, hitFlash);
    else {
      c.lineCap = 'round';
      c.strokeStyle = hitFlash ? '#fff' : '#222';
      c.lineWidth = 5;
      const stride = Math.sin(p.x / 6000) * 8; // walk cycle from position (cosmetic)
      c.beginPath();
      c.moveTo(x, hipY);
      c.lineTo(x - 8 + stride, feet);
      c.moveTo(x, hipY);
      c.lineTo(x + 8 - stride, feet);
      c.stroke();
      c.strokeStyle = hitFlash ? '#fff' : color;
      c.lineWidth = 12;
      c.beginPath();
      c.moveTo(x, hipY);
      c.lineTo(x, shoulderY);
      c.stroke();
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
      drawWeapon(c, u.weapon.family, u.spec.weaponId === null, handX, handY, facing, attacking);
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
      if (attacking) c.arc(eyeX, headY + 8, 6, 0, Math.PI);
      else {
        c.moveTo(eyeX - 6, headY + 9);
        c.lineTo(eyeX + 6, headY + 9);
      }
      c.stroke();
    }
    // Team marker: circle = your company, diamond = rival (not color-only).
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
    c.font = '13px system-ui, sans-serif';
    c.textAlign = 'center';
    c.fillStyle = '#111';
    c.fillText(`${u.name.split(' ')[0]} · ${DEPT_SHORT[u.spec.department]}`, x, barY - 8);

    const ids = (Object.keys(u.statuses) as StatusId[]).filter((s) => s !== 'barrier' || bar > 0);
    ids.forEach((s, i) => drawChip(c, s, u.statuses[s]!.stacks, x - ((ids.length - 1) * 30) / 2 + i * 30, ground + 18));
  }

  /** Image rig (D-078): legs, torso/outfit, arms, weapon, head, hair, accessory on the rig points. */
  private drawArtBody(c: CanvasRenderingContext2D, art: ArtLibrary, u: UnitState, x: number, feet: number, facing: number, attacking: boolean, hitFlash: boolean): void {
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
    const outfit = u.spec.outfitId ? art.pick(`outfit/${u.spec.outfitId}`) : null;
    if (outfit) art.draw(c, outfit, x, hipY, 0, facing);
    const acc = u.spec.accessoryId ? art.pick(`accessory/${u.spec.accessoryId}`) : null;
    if (acc) art.draw(c, acc, x + facing * 6, shoulderY + 12, 0, facing);
    art.draw(c, back, x, shoulderY + 4, attacking ? -1.3 : -0.4, facing);
    const handX = x + facing * (attacking ? 30 : 16);
    const handY = shoulderY + (attacking ? -6 : 16);
    const weapon = u.spec.weaponId ? art.pick(`weapon/${u.spec.weaponId}`, `weapon/${u.weapon.family}`) : null;
    if (weapon) art.draw(c, weapon, handX, handY, attacking ? -0.4 : 0.6, facing);
    else drawWeapon(c, u.weapon.family, u.spec.weaponId === null, handX, handY, facing, attacking);
    const bossId = u.spec.tags?.find((t) => t.startsWith('BOSS-'));
    art.draw(c, (bossId && art.pick(`boss/${bossId}`)) || art.pick('head/default')!, x, headY, 0, facing);
    const hair = u.spec.look ? art.pick(`hair/${u.spec.look.hair}`) : null;
    if (hair) art.draw(c, hair, x, headY, 0, facing);
    if (hitFlash) {
      c.fillStyle = 'rgba(255,255,255,0.5)';
      c.beginPath();
      c.arc(x, headY, 26, 0, Math.PI * 2);
      c.fill();
    }
  }
}

function drawChip(c: CanvasRenderingContext2D, s: StatusId, stacks: number, cx: number, cy: number): void {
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

export function drawWeapon(c: CanvasRenderingContext2D, f: Family, unarmed: boolean, hx: number, hy: number, facing: number, attacking: boolean): void {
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

export function familyColor(f: Family): string {
  const map: Partial<Record<Family, string>> = {
    BLUNT: '#8d6e63', BLADE: '#adb5bd', UNARMED: '#f1d3b3', OFFICE: '#495057', HEAVY: '#343a40', BALLISTIC: '#212529',
    PRECISION: '#5c7cfa', EXPLOSIVE: '#f76707', MECHANICAL: '#fab005', ELECTRONIC: '#22b8cf', ELEMENTAL: '#ff6b6b',
    MEDICAL: '#ffffff', DEFENSIVE: '#4dabf7', IMPROVISED: '#e599f7', MAGICAL: '#9775fa', ALIEN: '#51cf66',
  };
  return map[f] ?? '#888';
}
