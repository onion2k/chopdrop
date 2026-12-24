/**
 * What the light's shaders come to, worked out headless: the air (`matter/air.ts`), the sky as it is summed for the shade (`sky-bake.ts`), and the
 * film and the night's eye (`matter/film.ts`), said over again in the same steps, so that a rule about how an hour looks can be asked without a GPU.
 */
import { GREEN } from '../src/matter/air';
import { NIGHT } from '../src/matter/film';
import { EXPOSURE, type Light, type Rgb } from '../src/day';

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => {
  const k = clamp((x - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};
const each = (f: (k: number) => number): Rgb => [f(0), f(1), f(2)];
export const greyOf = (c: readonly number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

function airLevel(l: Light, d: Rgb): Rgb {
  const flat = Math.hypot(d[0], d[1]) || 1e-4;
  const sun = Math.hypot(l.sunAt[0], l.sunAt[1]) || 1e-4;
  const by = 0.5 + (0.5 * (d[0] * l.sunAt[0] + d[1] * l.sunAt[1])) / flat / sun;
  const low = clamp(1 - l.sunward[2] / Math.max(l.sunward[0], 1e-4), 0, 1) * by;
  const up = Math.max(d[2], 0);
  const near = Math.exp(-up / 0.045);
  const over = 1 - Math.exp(-up / 0.09);
  const lost = [0.05 * near + 0.12 * over, 0.5 * near, 0.9 * near - 0.62 * over];
  return each((k) => (l.leeward[k] * (1 - by * by) + l.sunward[k] * by * by) * Math.exp(-low * low * lost[k]));
}
/** The sky's light from the way `d` looks, a unit vector. */
export function airSky(l: Light, d: Rgb): Rgb {
  const level = airLevel(l, d);
  const s = 1 - Math.exp(-Math.max(d[2], 0) / l.skyHeight);
  const facing = Math.max(0, d[0] * l.sunAt[0] + d[1] * l.sunAt[1] + d[2] * l.sunAt[2]);
  const glow = (0.16 * facing ** 6 + 0.3 * facing ** 60) * l.glow;
  const c = each((k) => level[k] * (1 - s) + l.zenith[k] * s);
  c[1] = Math.max(c[1], GREEN.sky * Math.sqrt(c[0] * c[2]));
  return each((k) => c[k] + l.sunward[k] * glow);
}
/** A colour so far on its way to the grey that sunlit land gives back. */
const paled = (c: Rgb, by: number): Rgb => each((k) => c[k] + (greyOf(c) * [1.03, 1, 0.96][k] - c[k]) * by);
/** The sky's light on level ground as it is baked: its mean over the half of the sky it sees, by how squarely each part falls. */
export function skyOn(l: Light): Rgb {
  const sum: Rgb = [0, 0, 0];
  const n = 400;
  for (let i = 0; i < n; i++) {
    const up = Math.sqrt((i + 0.5) / n);
    const out = Math.sqrt(1 - up * up);
    const turn = i * 2.39996323;
    const d: Rgb = [out * Math.cos(turn), out * Math.sin(turn), up];
    const r = up + 0.07;
    const long = Math.hypot(d[0], d[1], r);
    const sky = airSky(l, [d[0] / long, d[1] / long, r / long]);
    const wash = 0.36 * smooth(0.02, 0.35, up);
    const all = each((k) => sky[k] * (1 - wash) + (l.cloudShade[k] + 0.15 * l.cloudLit[k]) * wash);
    paled(all, 0.3).forEach((v, k) => (sum[k] += v / l.level / n));
  }
  const falls = paled(sum, 0.35);
  for (let k = 0; k < 3; k++) sum[k] = falls[k];
  sum[1] = Math.max(sum[1], GREEN.shade * Math.sqrt(sum[0] * sum[2]));
  return sum;
}
/** What is given back by level ground of colour `f0`, in the sun or out of it. */
export function given(l: Light, f0: Rgb, sunlit: boolean, sky = skyOn(l)): Rgb {
  return each(
    (k) => f0[k] * ((sunlit ? 0.25 * l.sunColour[k] * Math.max(0, l.sunDir[2]) : 0) + sky[k] * l.ambient) * EXPOSURE,
  );
}

const by = (columns: readonly Rgb[], c: Rgb): Rgb =>
  each((row) => columns[0][row] * c[0] + columns[1][row] * c[1] + columns[2][row] * c[2]);

/** The light `c` as it is shown, 0 to 255 a colour, when it is as `dark` as that. */
export function shown(light: Rgb, dark: number): Rgb {
  const lift = 1 + NIGHT.lift * dark * Math.exp(-greyOf(light) / NIGHT.under);
  const c = each((k) => light[k] * lift);
  const v0 = by([[0.59719, 0.076, 0.0284], [0.35458, 0.90834, 0.13383], [0.04823, 0.01566, 0.83777]], c); // prettier-ignore
  const r0 = each((k) => (v0[k] * (v0[k] + 0.0245786) - 0.000090537) / (v0[k] * (0.983729 * v0[k] + 0.432951) + 0.238081)); // prettier-ignore
  const m = by([[1.60475, -0.10208, -0.00327], [-0.53108, 1.10813, -0.07276], [-0.07367, -0.00605, 1.07602]], r0); // prettier-ignore
  for (let k = 0; k < 3; k++) m[k] = clamp(m[k], 0, 1);
  const own = (r0[2] / Math.max(...r0, 1e-4)) * Math.max(...m);
  m[2] +=
    (Math.min(m[2], m[2] * 0.45 + own * 0.1) - m[2]) * smooth(0.35, 0.75, (m[0] - m[2]) / Math.max(m[0], 1e-3)) * 0.7;
  const grey = greyOf(m);
  const warm = smooth(0.02, 0.6, grey);
  const tint = [0.95 + 0.085 * warm, 1, 1.06 - 0.105 * warm];
  for (let k = 0; k < 3; k++) m[k] = (grey + (m[k] - grey) * 0.95) * tint[k];
  const most = Math.max(...m);
  const blue = smooth(0, 0.25, (m[2] - Math.max(m[0], m[1])) / Math.max(most, 1e-3));
  const deep = smooth(0.45, 0.8, (most - Math.min(...m)) / Math.max(most, 1e-3)) * (1 - blue);
  const [r0g, r1g, g0r, g1r] = NIGHT.leaf;
  const leaf = smooth(r0g, r1g, m[0] / Math.max(m[1], 1e-4)) * smooth(g0r, g1r, m[1] / Math.max(m[0], 1e-4));
  const [from, to] = [0, 1].map((k) => NIGHT.told[k] + (NIGHT.gold[k] - NIGHT.told[k]) * leaf);
  const told = Math.max(
    (1 - NIGHT.gold[2] * leaf) * smooth(from, to, grey),
    blue * smooth(NIGHT.blue[0], NIGHT.blue[1], grey),
    deep * (1 - leaf) * smooth(0.004, 0.03, grey),
  );
  const lost = dark * NIGHT.grey * (1 - told);
  const eye = [0.82, 1, 1.26];
  return each((k) => Math.round(255 * clamp(m[k] + (grey * eye[k] - m[k]) * lost, 0, 1) ** (1 / 2.2)));
}
