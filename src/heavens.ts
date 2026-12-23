/**
 * What is in the sky: the stars, the sun and the moon. The renderer draws the sky as a run of colour from the level up
 * and nothing in it, so these are things in the scene, small and very far, standing round the eye and going with it.
 *
 * They are lit by nothing and give out their own light, and stand behind the same haze as everything else, so a star low
 * over the sea is dim and the sun reddens and fades into the level, with nothing worked out for it here. They are opaque, so
 * a star cannot be faded in: against a dusk sky a faint one would be a dark speck. Each grows from no size at a dusk of its
 * own instead, the brightest first, as they come out.
 */
import type { Light } from './day';
import { hash01 } from './noise';

type Point = readonly [number, number, number];

/**
 * How far off they are, inside how far the camera sees and past all there is to fly round; how many stars there are, how big across,
 * in thousandths of their distance, from the faintest to the brightest, and how low over the level the lowest is, as a sine;
 * and how big the sun and the moon are across, which is five times what they are, since at their own half a degree they
 * are lost on a screen. A thing is drawn until it is `under` the level, by when the sea has hidden it.
 */
export const HEAVENS = {
  distance: 7000,
  stars: { count: 1200, faint: 1.2, bright: 3.8, lowest: 0.05 },
  sun: 0.045,
  moon: 0.05,
  under: -0.06,
} as const;

/** The dark patches on the moon, each its place on the disc and its size, in halves of the moon's width. */
export const SEAS = [
  [-0.35, 0.35, 0.36],
  [0.12, 0.42, 0.24],
  [0.34, 0.12, 0.2],
  [-0.42, -0.12, 0.3],
  [0.05, -0.55, 0.13],
] as const;

export class Heavens {
  /** A placement for each star, one for the sun, and one for the moon with one for each of its seas, sixteen floats each. */
  readonly stars = new Float32Array(HEAVENS.stars.count * 16);
  readonly sun = new Float32Array(16);
  readonly moon = new Float32Array(16);
  readonly seas = new Float32Array(SEAS.length * 16);
  /** Which of them the last step wrote. */
  readonly changed = { stars: false, sun: false, moon: false };
  /** Each star's way from the eye, how big it is across and how plain the stars are when it comes out. */
  private readonly ways = new Float32Array(HEAVENS.stars.count * 5);
  private readonly out = { stars: true, sun: true, moon: true };

  constructor() {
    const { count, faint, bright, lowest } = HEAVENS.stars;
    for (let k = 0; k < count; k++) {
      const round = 2 * Math.PI * hash01(k, 1, 51);
      const up = lowest + (1 - lowest) * hash01(k, 2, 51);
      const level = Math.sqrt(1 - up * up);
      // most stars are faint: the share of them as bright as this falls off as the fourth power
      const share = hash01(k, 3, 51) ** 4;
      this.ways.set([Math.cos(round) * level, Math.sin(round) * level, up, faint + (bright - faint) * share], k * 5);
      this.ways[k * 5 + 4] = 0.75 * (1 - share) * (0.6 + 0.4 * hash01(k, 4, 51));
    }
  }

  /** All of it round `eye`, as it is at the hour `light` is. What is not to be seen is at no size, and written once. */
  step(eye: Point, light: Readonly<Light>): void {
    const { changed, out } = this;
    const { distance, under, stars } = HEAVENS;
    const starry = light.stars > 0;
    changed.stars = starry || out.stars;
    out.stars = starry;
    if (changed.stars) {
      for (let k = 0; k < stars.count; k++) {
        const o = k * 5;
        const w = this.ways;
        const on = Math.min(1, Math.max(0, (light.stars - w[o + 4]) / 0.2));
        const size = (w[o + 3] * distance * on) / 1000;
        facing(this.stars, k, eye, w[o], w[o + 1], w[o + 2], distance, size, 0, 0);
      }
    }
    const sunny = light.sunAt[2] > under;
    changed.sun = sunny || out.sun;
    out.sun = sunny;
    const [sx, sy, sz] = light.sunAt;
    if (changed.sun) facing(this.sun, 0, eye, sx, sy, sz, distance, sunny ? HEAVENS.sun * distance : 0, 0, 0);
    // it is up only by night, near enough, so it comes up through the haze and is never seen to be put there
    const moony = light.moonAt[2] > under;
    changed.moon = moony || out.moon;
    out.moon = moony;
    if (changed.moon) {
      const [mx, my, mz] = light.moonAt;
      const size = moony ? HEAVENS.moon * distance : 0;
      facing(this.moon, 0, eye, mx, my, mz, distance, size, 0, 0);
      // a hair nearer than the disc, so that they are seen on it
      for (let k = 0; k < SEAS.length; k++) {
        const s = SEAS[k];
        facing(this.seas, k, eye, mx, my, mz, distance * 0.995, size * s[2], (s[0] * size) / 2, (s[1] * size) / 2);
      }
    }
  }
}

/**
 * Placement `i` of `out`: a flat thing one across, `size` across, `distance` from `eye` the way (x, y, z) is, a unit vector,
 * with its own z toward the eye and its y upward; moved `right` and `up` across the sky from there.
 */
function facing(
  out: Float32Array,
  i: number,
  eye: Point,
  x: number,
  y: number,
  z: number,
  distance: number,
  size: number,
  right: number,
  up: number,
): void {
  const o = i * 16;
  // its x is level, across the way it is seen; straight up there is no such way, and any will do
  const l = Math.hypot(x, y) || 1e-9;
  const [rx, ry] = [y / l, -x / l];
  // its y is z × x, z being back along the way
  const [ux, uy, uz] = [-z * -ry, -z * rx, -x * ry + y * rx];
  out[o] = rx * size;
  out[o + 1] = ry * size;
  out[o + 2] = 0;
  out[o + 3] = 0;
  out[o + 4] = ux * size;
  out[o + 5] = uy * size;
  out[o + 6] = uz * size;
  out[o + 7] = 0;
  out[o + 8] = -x * size;
  out[o + 9] = -y * size;
  out[o + 10] = -z * size;
  out[o + 11] = 0;
  out[o + 12] = eye[0] + x * distance + rx * right + ux * up;
  out[o + 13] = eye[1] + y * distance + ry * right + uy * up;
  out[o + 14] = eye[2] + z * distance + uz * up;
  out[o + 15] = 1;
}
