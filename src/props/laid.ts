/**
 * What lies on things and has no thickness of its own: oil on a slab, soil blown in along a kerb, the dark under what is stood
 * down, burnt ground, and the sea dark against a hull. The numbers of it, which `laid-pass.ts` draws.
 *
 * None of it is a surface. A stain only takes some of the light that what is under it gives back, so it is told as a share of that
 * and laid over the finished land by multiplying, and it is lit, shaded and shone on exactly as the ground is because it is the
 * ground. What was cut out of a picture pixel by pixel instead was seen for the dots it was cut in.
 *
 * Everything is laid out once, at boot. What comes and goes is said by a share for each thing's own place in a short list, so to put
 * a crate's dark under it, or let a patch of ground burn, one number is written.
 */
import type { Heightfield } from '../heightfield';
import { Maker, clamp, noiseAt, type Coat } from './maker';

/** How many things that come and go there is room for; the first is for what is always there. */
export const PLACES = 256;
/** How many boats there is room for, and how many floats each is told in. */
export const AFLOAT = { most: 4, floats: 8 } as const;

export class Laid {
  /** What is cut from the picture of stains (`stains.ts`), each corner in the coat `lying` gives it. */
  readonly marks = new Maker();
  /** The ground that fires burn, where there are any. */
  burnt: Burnt | undefined;
  /**
   * How much there is now of what is at each place: from none to whole, and for ground that burns on from 1, where it is black, to 2,
   * where it is alight.
   */
  readonly shows = new Float32Array(PLACES);
  /** Each boat, as `[x, y, height of the water, yaw]` and how the water leans under it along x and y. */
  readonly afloat = new Float32Array(AFLOAT.most * AFLOAT.floats);
  boats = 0;
  /** Set by whatever writes any of these, and taken down by whoever hands them on. */
  moved = true;
  private readonly named = new Map<string, number>();

  constructor() {
    this.shows[0] = 1;
  }

  /** The place in the list of the thing called `name`, the same whoever asks and whenever. For the boot. */
  place(name: string): number {
    const had = this.named.get(name);
    if (had !== undefined) return had;
    const k = this.named.size + 1;
    if (k >= PLACES) throw new Error(`there is no room for “${name}” among the ${PLACES} things laid down`);
    this.named.set(name, k);
    return k;
  }

  /** Lets so much of what is at place `k` be seen. */
  show(k: number, share: number): void {
    if (this.shows[k] === share) return;
    this.shows[k] = share;
    this.moved = true;
  }
}

/** What a corner of a stain is: how strong it is there, and whose it is among what comes and goes, or nobody's. */
export const lying = (strong = 1, place = 0): Coat => ({ c: [0.5, 0.5, 0.5], rough: strong, glow: place });

/**
 * A corner that is `SHADOWED` or more along the picture is on no picture, but on the ground by somebody's feet: what is over that is how many metres from them it
 * is. The one map the sun's shadows are drawn on has a hand's breadth or more to a texel, and in it nobody has legs.
 */
export const SHADOWED = 20;

/** How many floats a corner of a stain is told in: its place, where in the picture it is, how strong, and whose. */
export const MARK_FLOATS = 7;
/** The stains as they are handed over: each corner's floats, and the triangles. */
export function marksOf(marks: Maker): { corners: Float32Array; indices: Uint32Array } {
  const { positions, uvs, surface, indices } = marks.build();
  const n = positions.length / 3;
  const per = surface ? surface.length / n : 0;
  const corners = new Float32Array(n * MARK_FLOATS);
  for (let v = 0; v < n; v++) {
    const o = v * MARK_FLOATS;
    corners.set(positions.subarray(v * 3, v * 3 + 3), o);
    corners[o + 3] = uvs[v * 2];
    corners[o + 4] = uvs[v * 2 + 1];
    corners[o + 5] = surface![v * per + 6];
    corners[o + 6] = surface![v * per + 7];
  }
  return { corners, indices };
}

/** Ground that burns: its corners on the land, and at each the few patches that reach it, by their places in the list and how far they do. */
export interface Burnt {
  positions: Float32Array;
  /** Four to a corner: whose, and with how much of a say, 0 to 255 each. */
  whose: Uint8Array;
  say: Uint8Array;
  indices: Uint32Array;
}

/**
 * How ground burns: how far from a patch's middle its say is half gone, which is where black ground ends, more or less; how fine the
 * land's squares are cut for it; how far over the land it lies; and by how much, over how many metres, a patch is misshapen.
 */
export const BURN = { reach: 4.7, cut: 2, over: 0.03, bent: 0.13, bends: 5.5 } as const;

/** How much of a say a patch has at a place so far off: all of it in its middle, half at `BURN.reach`, and none at twice that. */
export const burnSay = (dx: number, dy: number): number => clamp(1 - Math.sqrt(dx * dx + dy * dy) / (2 * BURN.reach));

/**
 * The ground under fires, as one sheet on the very triangles of `land` that are drawn, so that patches side by side are one burnt place and not so many
 * round ones. `patches` are where each is, and `places` whose each is in the list.
 */
export function burntGround(
  patches: readonly { x: number; y: number }[],
  places: readonly number[],
  land: Heightfield,
): Burnt {
  const { originX, originY, cell, cols, rows } = land;
  const step = cell / BURN.cut;
  const [wide, tall] = [(cols - 1) * BURN.cut + 1, (rows - 1) * BURN.cut + 1];
  // the corners any patch has a say at, each with those that have the most
  const at = new Map<number, number>();
  const [positions, whose, say]: number[][] = [[], [], []];
  const reach = Math.ceil((2 * BURN.reach) / step);
  const near: { k: number; w: number }[] = [];
  // those near enough to the patch being cut round to have a say anywhere it has one: a fire is a few dozen patches, and there are several fires
  let about: number[] = [];
  const corner = (i: number, j: number): number => {
    const key = j * wide + i;
    const had = at.get(key);
    if (had !== undefined) return had;
    const [x, y] = [originX + i * step, originY + j * step];
    near.length = 0;
    for (const k of about) {
      const w = burnSay(x - patches[k].x, y - patches[k].y);
      if (w > 0) near.push({ k, w });
    }
    near.sort((a, b) => b.w - a.w);
    // bent the same for all of them, so that where two meet neither has an edge
    const bent = (noiseAt(x / BURN.bends, y / BURN.bends, 3) - 0.5) * 2 * BURN.bent;
    for (let n = 0; n < 4; n++) {
      whose.push(near[n] ? places[near[n].k] : 0);
      say.push(near[n] ? Math.round(clamp(near[n].w + bent * Math.min(1, near[n].w * 4)) * 255) : 0);
    }
    const v = positions.length / 3;
    positions.push(x, y, land.heightAt(x, y) + BURN.over);
    at.set(key, v);
    return v;
  };
  const indices: number[] = [];
  const cut = new Set<number>();
  for (const p of patches) {
    about = patches.flatMap((q, k) => (Math.hypot(q.x - p.x, q.y - p.y) < 6 * BURN.reach ? k : []));
    const [ci, cj] = [Math.round((p.x - originX) / step), Math.round((p.y - originY) / step)];
    for (let j = Math.max(0, cj - reach); j < Math.min(tall - 1, cj + reach); j++)
      for (let i = Math.max(0, ci - reach); i < Math.min(wide - 1, ci + reach); i++) {
        const key = j * wide + i;
        if (cut.has(key)) continue;
        const [x, y] = [originX + (i + 0.5) * step, originY + (j + 0.5) * step];
        if (!about.some((k) => burnSay(x - patches[k].x, y - patches[k].y) > 0.08)) continue;
        cut.add(key);
        // split the way the land's own squares are
        const [a, b, c, d] = [corner(i, j), corner(i + 1, j), corner(i + 1, j + 1), corner(i, j + 1)];
        indices.push(a, b, c, a, c, d);
      }
  }
  return {
    positions: Float32Array.from(positions),
    whose: Uint8Array.from(whose),
    say: Uint8Array.from(say),
    indices: Uint32Array.from(indices),
  };
}
