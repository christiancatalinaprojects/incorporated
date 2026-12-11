/**
 * Body-part PNG art (D-078). The director draws separate parts; the game assembles and
 * animates them (Flash-style rig). Parts are listed in content/art/manifest.v1.json and
 * served from public/art/. Anything missing falls back to the placeholder vector rig, so
 * art can arrive one part at a time. Presentation only.
 *
 * Rig coordinates (1 px = 1 unit at scale 1, origin at the feet, facing right):
 *   hip (0, −38) · shoulder (0, −70) · head centre (0, −98) · hand ≈ (16, −54)
 * Each part has a pivot (in its own image pixels) that is placed on its rig point.
 */
import manifest from '../../../content/art/manifest.v1.json';

export interface PartDef { file: string; pivot: [number, number] }
export const ART_PARTS = manifest.parts as Record<string, PartDef>;

export class ArtLibrary {
  private images = new Map<string, HTMLImageElement>();
  private failed = new Set<string>();

  constructor(base = import.meta.env?.BASE_URL ?? '/') {
    for (const [key, def] of Object.entries(ART_PARTS)) {
      if (typeof Image === 'undefined') break;
      const img = new Image();
      img.onerror = () => this.failed.add(key);
      img.src = `${base}${def.file}`;
      this.images.set(key, img);
    }
  }

  /** First loaded part among the candidate keys (most specific first). */
  pick(...keys: string[]): { img: HTMLImageElement; pivot: [number, number] } | null {
    for (const k of keys) {
      const img = this.images.get(k);
      if (img && img.complete && img.naturalWidth > 0 && !this.failed.has(k)) return { img, pivot: ART_PARTS[k]!.pivot };
    }
    return null;
  }

  /** A unit can use image art when its core body parts are all available. */
  hasBody(dept: string): boolean {
    return !!(this.pick(`torso/${dept}`, 'torso/default') && this.pick('head/default') && this.pick('arm/default') && this.pick('leg/default'));
  }

  draw(c: CanvasRenderingContext2D, part: { img: HTMLImageElement; pivot: [number, number] }, x: number, y: number, angle: number, facing: number): void {
    c.save();
    c.translate(x, y);
    c.scale(facing, 1);
    if (angle) c.rotate(angle);
    c.drawImage(part.img, -part.pivot[0], -part.pivot[1]);
    c.restore();
  }
}
