/**
 * What of a moving group is worth drawing from where the camera is. The renderer leaves out what it cannot see of a group
 * that stands still, and draws a moving one whole, in every pass: with a case, a hoop or a person made of thousands of
 * triangles, and most of them a long way off or behind the camera or at no size at all, that was the most of what they
 * cost. So the placements in view are packed to the front of a pool of their own, and only so many are drawn.
 */

import type { Mesh } from 'artshape-render/mesh/types';
import type { View } from '../view';

/** How far a thing reaches from where it is placed, and how far off it is too small to be seen, both in metres at the size it is made. */
export interface Reach {
  size: number;
  far: number;
  /** How far down from it its shadow may have to go, where that is further than its own size: what hangs or stands high. */
  drop: number;
}

/** What of that is told, where the mesh does not say it. */
export interface Told {
  /** The size of whatever in it is the last to be seen as it goes away, where it is all fine pieces. */
  across?: number;
  drop?: number;
}

/** How far off a shadow is drawn at all. */
const SHADED = 300;

/**
 * How many times its own length off a thing is a pixel and a half long on a screen 1000 high through the narrowest lens there is,
 * of 40 degrees. Nothing is left out while it is more than that, since a thing put away where it could still be seen was seen to go.
 */
const SPECK = 1000 / 2 / Math.tan((40 * Math.PI) / 360) / 1.5;

/** How far a mesh reaches, and how far off it is seen, by its longest side unless it is told otherwise. */
export function reachOf({ positions }: Mesh, { across, drop }: Told = {}): Reach {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  let far = 0;
  for (let k = 0; k < positions.length; k += 3) {
    far = Math.max(far, positions[k] ** 2 + positions[k + 1] ** 2 + positions[k + 2] ** 2);
    for (let c = 0; c < 3; c++) {
      min[c] = Math.min(min[c], positions[k + c]);
      max[c] = Math.max(max[c], positions[k + c]);
    }
  }
  far = Math.sqrt(far);
  const longest = across ?? Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  return { size: far, far: longest * SPECK, drop: drop ?? far };
}

export class InView {
  /** The placements in view, from the first, and how many they are: fewer than none before the first look, so that what there is then is told. */
  readonly drawn: Float32Array;
  count = -1;
  /** Which of all the placements each of those is, so that it is known when they are others. */
  private readonly shown: Int32Array;
  /** How much larger than it is made each placement is, the way it is largest: nought for one put away. */
  private readonly larger: Float32Array;
  /** Which of the view's looks it was last asked of. */
  private looked = -1;

  constructor(
    private readonly all: Float32Array,
    private readonly reach: Reach,
  ) {
    this.drawn = new Float32Array(all.length);
    this.shown = new Int32Array(all.length / 16).fill(-1);
    this.larger = new Float32Array(all.length / 16);
  }

  /** What is in view now, given whether any placement has moved; whether it has to be written again. With no view given, all there is. */
  step(view: View | undefined, moved: boolean): boolean {
    const { all, drawn, shown, larger } = this;
    const first = this.count < 0;
    if (moved || first) this.measure();
    else if (view && view.looks === this.looked) return false;
    this.looked = view ? view.looks : -1;
    let n = 0;
    let other = moved || first;
    for (let k = 0; k < shown.length; k++) {
      const o = k * 16;
      if (larger[k] === 0) continue;
      if (view && !this.wanted(view, all[o + 12], all[o + 13], all[o + 14], larger[k])) continue;
      if (shown[n] !== k) other = true;
      shown[n++] = k;
    }
    if (n !== this.count) other = true;
    this.count = n;
    if (!other) return false;
    for (let i = 0; i < n; i++) {
      const to = i * 16;
      const from = shown[i] * 16;
      for (let c = 0; c < 16; c++) drawn[to + c] = all[from + c];
    }
    return true;
  }

  /** How large each placement is. At no size any way at all is how what is not wanted is put away. */
  private measure(): void {
    const { all, larger } = this;
    for (let k = 0; k < larger.length; k++) {
      let most = 0;
      for (let o = k * 16; o < k * 16 + 12; o += 4)
        most = Math.max(most, all[o] * all[o] + all[o + 1] * all[o + 1] + all[o + 2] * all[o + 2]);
      larger[k] = Math.sqrt(most);
    }
  }

  private wanted(view: View, x: number, y: number, z: number, larger: number): boolean {
    const { reach } = this;
    const size = reach.size * larger;
    const off = view.distance(x, y, z);
    if (off > reach.far * larger + size) return false;
    return view.sees(x, y, z, size) || (off < SHADED + size && view.shades(x, y, z, size, reach.drop * larger));
  }
}
