/**
 * What is too fine to be modelled: the scores in worked steel, the flaking of old paint, the grain of a sawn board. Each is a small square of
 * heights that meets itself at its edges, laid over a thing from three sides by the renderer (`GroupSurface.relief`), which leans the light by
 * its slopes, darkens its hollows, and lets the paint go first where it stands proud, so an edge wears in chips and not in a stripe.
 *
 * Worked out from noise when the page loads and never downloaded, and the same every time. They are painted before the first frame can be, so
 * one that nothing wears is time taken from every boot: `test/reliefs.test.ts` holds that there is none.
 */
import { reliefOf, type Relief } from 'artshape-render/game/surface';

/** A number in [0, 1) for a corner of a grid, the same every time. */
function hash(a: number, b: number, c = 0): number {
  let h = (a * 374761393 + b * 668265263 + c * 1274126177) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** The reliefs by the number a surface asks for each by, counted from one. */
export const SCRATCHED = 1,
  WEATHERED = 2,
  SAWN = 3,
  /** The helicopter's own paint, whose layers follow these (`heli-paint.ts`): read by the shader there and not as a relief. */
  HULL = 4;
const SIDE = 512;

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => x * x * (3 - 2 * x);
const step = (from: number, to: number, x: number) => ease(clamp((x - from) / (to - from)));

/** Smooth noise over a tile `cells` cells across that meets itself at its edges, its corners worked out once. */
function wrapped(cells: number, salt: number): (u: number, v: number) => number {
  const at = new Float32Array(cells * cells);
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) at[j * cells + i] = hash(i, j, salt);
  const round = (i: number) => ((i % cells) + cells) % cells;
  return (u, v) => {
    const x = u * cells,
      y = v * cells,
      i = Math.floor(x),
      j = Math.floor(y);
    const a = ease(x - i),
      b = ease(y - j),
      i0 = round(i),
      i1 = round(i + 1),
      j0 = round(j) * cells,
      j1 = round(j + 1) * cells;
    const low = at[j0 + i0] + (at[j0 + i1] - at[j0 + i0]) * a,
      high = at[j1 + i0] + (at[j1 + i1] - at[j1 + i0]) * a;
    return low + (high - low) * b;
  };
}

/**
 * Noise on noise, each twice as fine and half as strong as the last, for every place on the tile at once: most of what
 * is here is read where it lies, and a row at a time is several times quicker than a place at a time.
 */
export function layered(cells: number, layers: number, salt: number): Float32Array {
  const out = new Float32Array(SIDE * SIDE),
    whole = 2 - 2 ** (1 - layers);
  const i0 = new Uint16Array(SIDE),
    i1 = new Uint16Array(SIDE),
    a = new Float32Array(SIDE);
  for (let k = 0; k < layers; k++) {
    const n = cells << k,
      weight = 0.5 ** k / whole;
    const at = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) at[j * n + i] = hash(i, j, salt + k);
    for (let x = 0; x < SIDE; x++) {
      const along = (x / SIDE) * n,
        i = Math.floor(along);
      i0[x] = i;
      i1[x] = (i + 1) % n;
      a[x] = ease(along - i);
    }
    for (let y = 0, o = 0; y < SIDE; y++) {
      const down = (y / SIDE) * n,
        j = Math.floor(down),
        b = ease(down - j),
        j0 = j * n,
        j1 = ((j + 1) % n) * n;
      for (let x = 0; x < SIDE; x++, o++) {
        const low = at[j0 + i0[x]] + (at[j0 + i1[x]] - at[j0 + i0[x]]) * a[x],
          high = at[j1 + i0[x]] + (at[j1 + i1[x]] - at[j1 + i0[x]]) * a[x];
        out[o] += (low + (high - low) * b) * weight;
      }
    }
  }
  return out;
}

/**
 * Small round things strewn over the tile, one to a cell at most, and only by those whose own number is over `keep`:
 * each is laid where it is, and nothing is asked of the places between, of which there are far more. `shape` is how
 * high one stands so far out from its middle, told in cells, and is nothing by `reach`; where two meet the higher shows.
 */
function strewn(
  onto: Float32Array,
  [cells, keep, reach, salt]: readonly [cells: number, keep: number, reach: number, salt: number],
  shape: (out: number, own: number) => number,
) {
  const texel = SIDE / cells,
    far = Math.ceil(reach * texel);
  for (let j = 0; j < cells; j++)
    for (let i = 0; i < cells; i++) {
      const own = hash(i, j, salt + 2);
      if (own <= keep) continue;
      const cx = (i + hash(i, j, salt)) * texel,
        cy = (j + hash(i, j, salt + 1)) * texel;
      for (let y = Math.floor(cy) - far; y <= cy + far; y++)
        for (let x = Math.floor(cx) - far; x <= cx + far; x++) {
          const out = Math.sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy)) / texel;
          if (out >= reach) continue;
          const o = (y & (SIDE - 1)) * SIDE + (x & (SIDE - 1));
          onto[o] = Math.max(onto[o], shape(out, own));
        }
    }
}

/**
 * A relief from a height at every place on the tile, told as where it is across and down and which it is of them all;
 * `depth` is how tall a height of one is against the tile's width.
 */
function drawn(
  depth: number,
  height: (u: number, v: number, o: number) => number,
  rough?: (u: number, v: number, o: number) => number,
): Relief {
  const h = new Float32Array(SIDE * SIDE),
    r = rough && new Float32Array(SIDE * SIDE);
  for (let y = 0, o = 0; y < SIDE; y++)
    for (let x = 0; x < SIDE; x++, o++) {
      h[o] = clamp(height(x / SIDE, y / SIDE, o));
      if (r) r[o] = clamp(rough(x / SIDE, y / SIDE, o));
    }
  return reliefOf(SIDE, h, depth, r);
}

/** Worked steel: a fine grain and long scores, most of them one way, deeper in patches. */
function scratched(): Relief {
  const fine = layered(256, 1, 171),
    grain = layered(64, 1, 173),
    scores = wrapped(128, 177),
    where = layered(5, 2, 181),
    dull = layered(5, 3, 187);
  return drawn(0.006, (u, v, o) => {
    const deep = step(0.86, 0.98, scores((u + v * 3) % 1, (v + 0.5) % 1)) * step(0.35, 0.7, where[o]);
    const run = fine[o] * 0.35 + grain[o] * 0.15;
    return 0.55 + (run - 0.25) * 0.5 - deep * 0.5 + (dull[o] - 0.5) * 0.4;
  });
}

/**
 * What stands out in all weathers, old paint and poured concrete alike: a grain, pits where the air got in or the rust
 * began, and patches with crisp edges where a skin of it has come away, on patches within patches so that nothing is one size.
 */
function weathered(): Relief {
  const fine = layered(128, 1, 601),
    grain = layered(24, 3, 607),
    flake = layered(6, 5, 613),
    lesser = layered(17, 3, 617),
    pit = new Float32Array(SIDE * SIDE);
  for (const size of [
    [34, 0.8, 0.34, 619],
    [71, 0.72, 0.4, 631],
  ] as const)
    strewn(pit, size, (out, own) => {
      const across = out / (size[2] * (0.35 + own * 0.6));
      return across < 1 ? 1 - across * across : 0;
    });
  return drawn(0.011, (_u, _v, o) => {
    const ragged = (fine[o] - 0.5) * 0.1;
    const skin = step(0.485, 0.515, flake[o] + ragged) * 0.2 + step(0.55, 0.58, lesser[o] + ragged) * 0.16;
    return 0.3 + skin + (fine[o] - 0.5) * 0.55 + (grain[o] - 0.5) * 0.5 - pit[o] * 0.32;
  });
}

/** Noise drawn out along u, `long` cells of it that way and `wide` across, which meets itself at the tile's edges. */
function drawnOut(long: number, wide: number, salt: number): (u: number, v: number) => number {
  const at = new Float32Array(long * wide);
  for (let j = 0; j < wide; j++) for (let i = 0; i < long; i++) at[j * long + i] = hash(i, j, salt);
  return (u, v) => {
    const x = u * long,
      y = (v - Math.floor(v)) * wide,
      i = Math.floor(x),
      j = Math.floor(y),
      a = ease(x - i),
      b = ease(y - j),
      i0 = i % long,
      i1 = (i + 1) % long,
      j0 = (j % wide) * long,
      j1 = ((j + 1) % wide) * long;
    const top = at[j0 + i0] + (at[j0 + i1] - at[j0 + i0]) * a;
    return top + (at[j1 + i0] + (at[j1 + i1] - at[j1 + i0]) * a - top) * b;
  };
}

/** Sawn boards left out: the grain running along u, raised where the soft wood has gone from between it, turning round knots, and split along itself. */
function sawn(): Relief {
  const [broad, mid, fine, bend, split] = [
    drawnOut(3, 26, 701),
    drawnOut(5, 74, 709),
    drawnOut(9, 190, 719),
    drawnOut(4, 5, 727),
    drawnOut(4, 34, 733),
  ];
  const knots = Array.from({ length: 7 }, (_, k) => [
    hash(k, 1, 739),
    hash(k, 2, 739),
    0.014 + 0.016 * hash(k, 3, 739),
  ]);
  // the grain changes little along itself, so it is worked out at every fourth place along and drawn between them
  const few = SIDE / 4,
    known = new Float32Array(few * SIDE);
  const board = (u: number, v: number): number => {
    let across = v + (bend(u, v) - 0.5) * 0.05;
    let knot = 0;
    for (const [ku, kv, r] of knots) {
      const dv = ((v - kv + 1.5) % 1) - 0.5;
      // most of a board is nowhere near a knot, and is done with here
      if (Math.abs(dv) > r * 4) continue;
      const du = Math.abs(((u - ku + 1.5) % 1) - 0.5) * 0.38;
      if (du > r * 4) continue;
      const near = Math.exp(-(du * du + dv * dv) / (r * r * 2.2));
      across += Math.sign(dv) * near * r * 0.7;
      knot = Math.max(knot, step(1.05, 0.7, Math.hypot(du, dv) / r));
    }
    const lines = broad(u, across) * 0.4 + mid(u, across) * 0.38 + fine(u, across) * 0.32;
    const torn = step(0.8, 0.88, split(u, across));
    return clamp(0.12 + lines * 0.85 - torn * 0.5 - knot * 0.3);
  };
  for (let y = 0, o = 0; y < SIDE; y++) for (let x = 0; x < few; x++, o++) known[o] = board(x / few, y / SIDE);
  return drawn(0.008, (_u, _v, o) => {
    const x = o & (SIDE - 1),
      row = Math.floor(o / SIDE) * few,
      here = known[row + (x >> 2)];
    return here + (known[row + (((x >> 2) + 1) & (few - 1))] - here) * (x & 3) * 0.25;
  });
}

/** Every relief here, in the order they are numbered. */
export const makeReliefs = (): Relief[] => [scratched(), weathered(), sawn()];
