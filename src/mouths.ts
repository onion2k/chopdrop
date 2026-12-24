/**
 * Where the rivers come out into the sea, and how far their own water goes on into it. What runs off a wooded hill is brown and holds its bed, and does not turn
 * into the sea's at a line where the one sheet meets the other: it goes on out between the banks, spreads, and is lost. It is written into the sheets
 * themselves, corner by corner, once, as the white under a fall is (`falls.ts`), and it is the shader that tears its edge.
 */
import type { Island } from './island';

/** A mouth: where a river comes down to the sea, the way it is going there, and half how wide it is. */
export interface Mouth {
  x: number;
  y: number;
  alongX: number;
  alongY: number;
  half: number;
  /** The last of the river over it, two numbers a point: all of that is the river's own water, though it is hardly over the sea. */
  reach: Float32Array;
  /** Farther from it than this, across or down, there is none of its water. */
  span: number;
}

export const MOUTH = {
  /** A river has come to the sea where it is so little over it, and what is over that far of it needs no telling: it is by its height the river's. */
  at: 0.15,
  over: 2.6,
  /** How far out it goes, and as much again for each metre of its half width; and how it widens as it goes. */
  out: 16,
  each: 6,
  widens: 0.42,
  /** How far past its banks it is still its own. */
  bank: 3,
  /** Its way is what it has gone over so many metres. */
  way: 14,
} as const;

/** The mouths of the rivers that come to the sea: one that runs into a lake or into another river has none. */
export function mouthsOf({ rivers, seaLevel }: Pick<Island, 'rivers' | 'seaLevel'>): Mouth[] {
  return rivers.flatMap(({ points: p }) => {
    let end = p.length - 4;
    if (end < 4 || p[end + 2] > seaLevel + MOUTH.at) return [];
    while (end > 4 && p[end - 2] <= seaLevel + MOUTH.at) end -= 4;
    let from = end;
    while (from > 0 && Math.hypot(p[end] - p[from], p[end + 1] - p[from + 1]) < MOUTH.way) from -= 4;
    const long = Math.hypot(p[end] - p[from], p[end + 1] - p[from + 1]) || 1;
    let top = end;
    while (top > 0 && p[top + 2] < seaLevel + MOUTH.over) top -= 4;
    const reach: number[] = [];
    for (let k = top; k < p.length; k += 4) reach.push(p[k], p[k + 1]);
    const half = p[end + 3];
    let span = MOUTH.out + MOUTH.each * half;
    for (let k = 0; k < reach.length; k += 2)
      span = Math.max(span, Math.hypot(reach[k] - p[end], reach[k + 1] - p[end + 1]) + 2 * (half + MOUTH.bank));
    return [
      {
        x: p[end],
        y: p[end + 1],
        alongX: (p[end] - p[from]) / long,
        alongY: (p[end + 1] - p[from + 1]) / long,
        half,
        reach: Float32Array.from(reach),
        span,
      },
    ];
  });
}

/** How much of the water at a place is a river's, 0 to 1. */
export function freshAt(mouths: readonly Mouth[], x: number, y: number): number {
  let most = 0;
  for (const { x: mx, y: my, alongX, alongY, half, reach, span } of mouths) {
    const dx = x - mx;
    const dy = y - my;
    // most of the sea is near no mouth, and this is asked of every corner of it at load
    if (Math.abs(dx) > span || Math.abs(dy) > span) continue;
    const far = MOUTH.out + MOUTH.each * half;
    const along = dx * alongX + dy * alongY;
    if (along > 0 && along < far) {
      const wide = half + MOUTH.bank + along * MOUTH.widens;
      const aside = Math.min(1, Math.abs(dx * alongY - dy * alongX) / wide);
      most = Math.max(most, (1 - along / far) * (1 - aside * aside * aside));
    }
    // and up between its banks it is all its own
    let near = Infinity;
    for (let k = 0; k < reach.length; k += 2) near = Math.min(near, Math.hypot(x - reach[k], y - reach[k + 1]));
    most = Math.max(most, Math.min(1, 1.6 - near / (half + MOUTH.bank)));
  }
  return most;
}

/**
 * Writes it into a sheet of water: the way up at a corner is told as much shorter than one as half of this, where the white of a fall has not made it longer, since a
 * place that is white has no colour to see.
 */
export function freshen(
  { positions: p, normals }: { positions: ArrayLike<number>; normals: Float32Array },
  mouths: readonly Mouth[],
): void {
  for (let v = 0; v < p.length; v += 3) {
    const long = Math.hypot(normals[v], normals[v + 1], normals[v + 2]);
    if (long > 1.001) continue;
    const fresh = freshAt(mouths, p[v], p[v + 1]);
    if (fresh > 0) for (let m = 0; m < 3; m++) normals[v + m] *= (1 - fresh / 2) / long;
  }
}
