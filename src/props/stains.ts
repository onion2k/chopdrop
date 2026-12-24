/**
 * What the weather and the work leave on made things: soil blown in along an edge, runs down a wall, oil, the scrapes of
 * skids, and the dark under what is stood down. They are one image, laid over what they stain (`laid.ts`). Beside the image is where
 * each of them is in it, so that whoever lays one asks for it by name.
 */
import { CARD_LAYER, CARD_SIDE } from '../card-layers';
import { layered } from '../reliefs';
import { lying } from './laid';
import { Maker, add, clamp, dice, smooth, times, type Coat, type V2, type V3 } from './maker';

/** The image's layer among the cards, counted from one, the last of them. */
export const STAIN_LAYER = CARD_LAYER.stains;

/**
 * How the image is told: a number of this, of 255, is no stain at all, and lets by just what light there is; half of it lets by half. There is
 * room over it for what is paler than most of what it lies on.
 */
export const CLEAN = 170;

/** Where each stain is in the image: `[u, v, wide, tall]`. The first two run the whole way across and meet themselves, so a length of them is any length. */
export const STAIN = {
  drift: [0, 0, 1, 0.25],
  runs: [0, 0.25, 1, 0.25],
  oil: [0, 0.5, 0.25, 0.25],
  /** Oil that dripped, and was trodden about. */
  drips: [0, 0.75, 0.25, 0.25],
  stood: [0.25, 0.5, 0.25, 0.25],
  /** The dark under something round, soft all the way out. */
  under: [0.25, 0.75, 0.25, 0.25],
  scrape: [0.5, 0.5, 0.25, 0.5],
  /** Earth trodden bare. */
  bare: [0.75, 0.5, 0.25, 0.25],
  /** Black from a fire, in streaks out from its middle. */
  soot: [0.75, 0.75, 0.25, 0.25],
} as const satisfies Record<string, readonly [number, number, number, number]>;
type Stained = keyof typeof STAIN;

/** The image, painted once at load: how much of the light each colour of it lets back, against `CLEAN`. */
export function stainImage(g: OffscreenCanvasRenderingContext2D, side: number): void {
  const image = g.createImageData(side, side);
  const out = image.data;
  const [fine, mid, big] = [layered(128, 2, 701), layered(32, 4, 709), layered(8, 5, 719)];
  if (fine.length !== side * side)
    throw new Error(`the stains are painted from noise ${Math.sqrt(fine.length)} across, not ${side}`);
  const half = side / 2,
    quarter = side / 4;
  const roll = dice(733);
  const drops = Array.from({ length: 15 }, () => {
    const [a, out] = [roll() * Math.PI * 2, roll() ** 0.8 * 0.84];
    return [Math.cos(a) * out, Math.sin(a) * out, 0.02 + 0.09 * roll() ** 3, 0.25 + 0.4 * roll()];
  });
  /** A stain that lets back `r`, `g` and `b` of the light where it is whole, and covers `a` of the place. */
  const put = (o: number, r: number, gr: number, b: number, a: number) => {
    const k = clamp(a);
    out[o * 4] = (1 + (r - 1) * k) * CLEAN;
    out[o * 4 + 1] = (1 + (gr - 1) * k) * CLEAN;
    out[o * 4 + 2] = (1 + (b - 1) * k) * CLEAN;
    out[o * 4 + 3] = 255;
  };
  for (let y = 0, o = 0; y < side; y++)
    for (let x = 0; x < side; x++, o++) {
      const [f, m, b] = [fine[o], mid[o], big[o]];
      if (y < quarter) {
        // soil: whole at the foot and thinning to grit, ragged where it ends
        const t = y / quarter;
        const lies = 0.72 - t * 0.95 + (b - 0.5) * 1.9 + (f - 0.5) * 0.75 + (m - 0.5) * 0.35;
        const k = (0.55 + 0.9 * m) * (0.8 + 0.5 * f);
        const straw = smooth(0.6, 0.68, mid[(o * 7) % (side * side)]) * 0.5;
        put(
          o,
          (0.46 + 0.36 * straw) * k,
          (0.39 + 0.32 * straw) * k,
          (0.31 + 0.17 * straw) * k,
          y < 1 ? 0 : smooth(0.3, 0.7, lies) * smooth(1, 0.94, t) * 0.92,
        );
      } else if (y < half) {
        // runs: a column's own length and strength, the finest inside the broad, each spreading and paler as it goes down, and brown where there is iron over it
        const t = (y - quarter) / quarter;
        const spread = 1 - 0.45 * t;
        const column = big[(side >> 1) * side + x] * 0.5 + mid[40 * side + x] * 0.5;
        const thin = fine[90 * side + ((x + ((m * 3) | 0)) % side)];
        const long = clamp((column - 0.36) * 3.4);
        const run =
          smooth(long, long * 0.25, t) * (0.35 + 0.65 * smooth(0.35 * spread, 0.7, thin)) * smooth(0, 0.03, t);
        const iron = smooth(0.56, 0.66, big[60 * side + x]);
        put(o, 0.2 + 0.3 * iron + 0.08 * m, 0.17 + 0.12 * iron + 0.06 * m, 0.14, run * (0.78 - 0.3 * t));
      } else if (x < quarter && y < half + quarter) {
        // oil: soaked in, brown, most in the middle and gone long before its edge, so that there is no line round it
        const [u, v] = [(x / quarter) * 2 - 1, ((y - half) / quarter) * 2 - 1];
        const r = Math.hypot(u, v) + (b - 0.5) * 0.9 + (m - 0.5) * 0.25;
        const soaked = smooth(0.95, 0.1, r) * (0.55 + 0.45 * m) * (0.85 + 0.3 * f);
        put(o, 0.23, 0.17, 0.11, soaked * smooth(1, 0.6, Math.hypot(u, v)) * 0.78);
      } else if (x < quarter) {
        // drips: round spots, big and small, thickest in the middle, over a faint brown where they have been trodden about
        const [u, v] = [(x / quarter) * 2 - 1, ((y - half - quarter) / quarter) * 2 - 1];
        let spot = 0;
        for (const [du, dv, dr, dark] of drops) {
          const d = Math.hypot(u - du, v - dv) / dr;
          if (d < 1.4) spot = Math.max(spot, smooth(1.15, 0.6, d + (m - 0.5) * 0.5) * dark);
        }
        const trodden = smooth(0.85, 0.1, Math.hypot(u, v) + (b - 0.5) * 0.9) * 0.3 * m * 2;
        put(o, 0.26, 0.2, 0.13, 1 - (1 - spot) * (1 - trodden));
      } else if (x < half && y < half + quarter) {
        // where something square is stood down: what light does not get under it, darkest at its foot and gone within a hand of it
        const [u, v] = [((x - quarter) / quarter) * 2 - 1, ((y - half) / quarter) * 2 - 1];
        const past = Math.hypot(Math.max(0, Math.abs(u) - STOOD_IN), Math.max(0, Math.abs(v) - STOOD_IN));
        const dark =
          Math.exp(-(((past * (1 + (m - 0.5) * 0.3)) / 0.13) ** 1.3)) *
          smooth(1, 0.8, Math.max(Math.abs(u), Math.abs(v)));
        put(o, 0.13, 0.12, 0.11, dark * 0.86);
      } else if (x < half) {
        const [u, v] = [((x - quarter) / quarter) * 2 - 1, ((y - half - quarter) / quarter) * 2 - 1];
        put(o, 0.12, 0.11, 0.1, smooth(1, 0, Math.hypot(u, v)) ** 1.3);
      } else if (x < half + quarter) {
        // a skid's scrape: rubber and paint dragged one way in faint streaks, there and gone again along it, and nothing at its ends
        const [u, v] = [((x - half) / quarter) * 2 - 1, (y - half) / half];
        const score = fine[((x * 2) % side) + side * 7] * 0.5 + mid[((x * 2) % side) + side * 61] * 0.5;
        const along =
          big[((y >> 1) % side) * side + 300] * 0.5 + mid[((y >> 2) % side) * side + ((x >> 2) % side)] * 0.5;
        const lies = smooth(1, 0.3, Math.abs(u)) * smooth(0, 0.35, v) * smooth(1, 0.3, v);
        put(o, 0.2, 0.18, 0.16, lies * smooth(0.38, 0.68, score * 0.6 + along * 0.5) * 0.74);
      } else if (y < half + quarter) {
        // earth trodden bare, going out into what grows round it in tufts
        const [u, v] = [((x - half - quarter) / quarter) * 2 - 1, ((y - half) / quarter) * 2 - 1];
        const r = Math.hypot(u, v) + (b - 0.5) * 0.7 + (m - 0.5) * 0.7 + (f - 0.5) * 0.3;
        const k = 0.8 + 0.4 * m;
        put(o, 0.74 * k, 0.57 * k, 0.6 * k, smooth(0.95, 0.35, r) * smooth(1, 0.8, Math.hypot(u, v)));
      } else {
        const [u, v] = [((x - half - quarter) / quarter) * 2 - 1, ((y - half - quarter) / quarter) * 2 - 1];
        const r = Math.hypot(u, v);
        const a = Math.floor(((Math.atan2(v, u) / Math.PI) * 0.5 + 0.5) * 255);
        const tongue = 0.55 + mid[120 * side + a] * 0.7;
        put(o, 0.16, 0.15, 0.14, smooth(tongue, tongue * 0.15, r + (m - 0.5) * 0.4) * smooth(1, 0.8, r) * 0.9);
      }
    }
  g.putImageData(image, 0, 0);
}
/** How far out from the middle of its picture, of 1, the foot is of whatever is stood down: it is laid this much bigger than the thing. */
export const STOOD_IN = 0.62;

const PLAIN = lying();
/** How far in from the edges of its place in the image a stain is laid, so that none of its neighbours comes in with it. */
const INSET = 1.5 / CARD_SIDE;
/**
 * One stain laid down from `at`, `u` the way the image goes across and `v` the way it goes down, whole; or, of the two that
 * go on for ever, `from` so far along and `long` of it, in lengths of the image, so that no two walls are stained alike.
 */
export function stain(
  m: Maker,
  what: Stained,
  at: V3,
  u: V3,
  v: V3,
  n: V3,
  { from = 0, long = 1, cuts = 1, coat = PLAIN }: { from?: number; long?: number; cuts?: number; coat?: Coat } = {},
): void {
  const [u0, v0, wide, tall] = STAIN[what];
  const rows: number[] = [];
  for (let k = 0; k <= cuts; k++) {
    const t = k / cuts;
    const p = add(at, times(u, t));
    const uAt = wide === 1 ? from + long * t : u0 + INSET + (wide - 2 * INSET) * t;
    rows.push(m.corner(p, n, coat, uAt, v0 + INSET));
    m.corner(add(p, v), n, coat, uAt, v0 + tall - INSET);
  }
  for (let k = 0; k < cuts; k++) m.square(rows[k], rows[k + 1], rows[k + 1] + 1, rows[k] + 1);
}
/** One of the two that go on for ever, bent round a circle of radius `r`, its foot on it and its top `deep` nearer the middle. */
export function stainRound(
  m: Maker,
  what: 'drift' | 'runs',
  r: number,
  deep: number,
  z: number,
  from: number,
  turns: number,
  sides: number,
): void {
  const [, v0, , tall] = STAIN[what];
  const rows: number[] = [];
  for (let k = 0; k <= sides; k++) {
    const a = (k / sides) * Math.PI * 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const u = from + (k / sides) * turns;
    rows.push(m.corner([c * r, s * r, z], [0, 0, 1], PLAIN, u, v0 + INSET));
    m.corner([c * (r - deep), s * (r - deep), z], [0, 0, 1], PLAIN, u, v0 + tall - INSET);
  }
  for (let k = 0; k < sides; k++) m.square(rows[k], rows[k + 1], rows[k + 1] + 1, rows[k] + 1);
}

/**
 * A stain round a place, out to `r` either way or to so far along and across, laid over the land as it lies: `ground` is how high that is at so
 * far from the middle, and `turned` the way the image is laid, so that no two are alike. It is cut `n` ways each way and laid `over` the land, close
 * enough together and far enough over for no fold of the land to come through it.
 */
export function stainOver(
  m: Maker,
  what: Stained,
  r: number | V2,
  ground: (x: number, y: number) => number,
  turned: number,
  { over = 0.03, n = 4, coat = PLAIN }: { over?: number; n?: number; coat?: Coat } = {},
): void {
  const [u0, v0, wide] = STAIN[what];
  const [long, broad] = typeof r === 'number' ? [r, r] : r;
  const [c, s] = [Math.cos(turned), Math.sin(turned)];
  let first = -1;
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const [u, v] = [i / n, j / n];
      const [a, b] = [(u * 2 - 1) * long, (v * 2 - 1) * broad];
      const [x, y] = [a * c - b * s, a * s + b * c];
      const on = (t: number) => INSET + (wide - 2 * INSET) * t;
      const k = m.corner([x, y, ground(x, y) + over], [0, 0, 1], coat, u0 + on(u), v0 + on(v));
      if (first < 0) first = k;
    }
  m.stitch(first, n + 1, n + 1);
}
