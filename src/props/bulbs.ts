/**
 * The lamps as they are seen: a bulb for each, glass by day and alight by night, and no smaller on the screen than a point of light
 * is, since a lamp is seen from far past where its size is. What they throw on the ground is `lamps.ts`'s.
 */
import { LAMP_KINDS, lit, type Bulb, type LampKind } from '../lamps';
import { place } from '../matrix';
import { ball } from '../meshes';
import type { Paint } from './coats';
import type { Mover, Stand } from './mover';

/** A bulb is drawn no smaller than this share of how far off it is, a pixel or so. */
export const LEAST = 0.0016;
/**
 * What each kind of lamp is painted: its colour alight, and how many times what falls on it that is. It is no brighter than leaves it its colour once the picture is
 * developed, since a film has no colour in what is far past white: what makes it a light is the glare round it (`halos.ts`).
 */
export const ALIGHT: Readonly<Record<LampKind, { name: string; paint: Paint }>> = {
  pad: {
    name: 'pad lamps',
    paint: { albedo: [0.02, 1, 0.14], roughness: 1, glow: 2, shadow: false, occlusion: false },
  },
  lantern: {
    name: 'lamps',
    paint: { albedo: [1, 0.6, 0.25], roughness: 1, glow: 2.2, shadow: false, occlusion: false },
  },
  warning: {
    name: 'red lamps',
    paint: { albedo: [1, 0.015, 0.01], roughness: 1, glow: 3.2, shadow: false, occlusion: false },
  },
};

export class Bulbs {
  /** The bulbs of each kind there is, and the group they are drawn as. */
  private readonly kinds: { bulbs: readonly Bulb[]; mover: Mover }[] = [];
  /** How dark it was when they were last written. */
  private was = -1;

  constructor(all: readonly Bulb[], stand: Stand) {
    for (const kind of LAMP_KINDS) {
      const bulbs = all.filter((b) => b.kind === kind);
      if (bulbs.length === 0) continue;
      const { name, paint } = ALIGHT[kind];
      this.kinds.push({ bulbs, mover: stand(name, ball(0.5, 10, 6), paint, bulbs.length) });
    }
  }

  /** The bulbs as they are when it is `dark`, seen from `eye`, each grown from nothing as it comes on; not written while none is on. */
  write(dark: number, eye: readonly [number, number, number]): void {
    if (dark === 0 && this.was === 0) return;
    this.was = dark;
    for (const { bulbs, mover } of this.kinds) {
      for (let k = 0; k < bulbs.length; k++) {
        const b = bulbs[k];
        const far = Math.sqrt((b.x - eye[0]) ** 2 + (b.y - eye[1]) ** 2 + (b.z - eye[2]) ** 2);
        place(mover.pool, k, b.x, b.y, b.z, 0, Math.max(b.size, far * LEAST) * lit(b.on, dark));
      }
      mover.moved();
    }
  }
}
