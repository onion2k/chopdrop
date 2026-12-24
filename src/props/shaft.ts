/**
 * The beacon: a shaft of light standing over the pad that is wanted, seen across the island by day and by night. It is soft
 * puffs of the renderer's sprites set close one over another, after the smoke's in the same list, so that it has no edge and
 * no end, as a lamp's beam has none in haze; a post of plain colour in its place was the one thing in the sky that was
 * plainly drawn. It wavers a little with the game's time and draws nothing where nothing is wanted.
 */
import { SPRITE_STRIDE } from 'artshape-render/game/particles';

/** Added to a sprite's alpha, it says that the sprite is light, and is not to be drawn as the smoke is: see `matter/smoke.ts`. */
export const LIGHT = 2;

export const SHAFT = {
  /** How many puffs, what is left of the renderer's 256 by the three fires' smoke and the helicopter's rotors; how tall they stand together, and how wide each is: narrow where the lamp is, and closer together there. */
  puffs: 56,
  height: 140,
  size: { foot: 1.4, top: 6 },
  closer: 1.3,
  /**
   * Its colour, brighter than white is by day so that it is seen against the sky; how much of that it has at night, at its foot and at its top, where it is then light in the
   * air that the stars and the trees are seen through, and not a post; and how thick it is.
   */
  colour: [1.9, 1.15, 0.3],
  night: { foot: 0.24, top: 0.15 },
  /** By how much light there is in the air it is as by day, and as by night: it goes with the light and not the dark, or it is a post for the whole of the dusk. */
  air: { day: 0.9, night: 0.35 },
  alpha: 0.72,
  /** It is there to be found by, and is so thick from `far` metres off; from `near` there is only `least` of it, since it would stand before the very pad it is over. */
  seen: { near: 45, far: 220, least: 0.3 },
  /** It comes up out of nothing over so much of its height, and goes out into the sky over so much. */
  fade: { foot: 0.03, top: 0.3 },
} as const;

/** The shaft over `at` at game time `t`, written into `data` from sprite `from` on: how many sprites there are then. `air` is the light in the air, 1 as the day opens, and `eye` where it is seen from. */
export function shaft(
  data: Float32Array,
  from: number,
  at: Readonly<{ x: number; y: number; z: number; lit: boolean }>,
  t: number,
  air: number,
  eye: readonly [number, number, number],
): number {
  if (!at.lit) return from;
  const { puffs, height, size, closer, colour, night, alpha, fade } = SHAFT;
  const dark = Math.min(1, Math.max(0, (SHAFT.air.day - air) / (SHAFT.air.day - SHAFT.air.night)));
  const { near, far, least } = SHAFT.seen;
  const off = (Math.hypot(at.x - eye[0], at.y - eye[1]) - near) / (far - near);
  const thick = alpha * (least + (1 - least) * Math.min(1, Math.max(0, off)));
  let n = from;
  for (let k = 0; k < puffs; k++, n++) {
    const along = (k + 0.5) / puffs;
    const up = along ** closer;
    const o = n * SPRITE_STRIDE;
    data[o] = at.x;
    data[o + 1] = at.y;
    data[o + 2] = at.z + up * height;
    data[o + 3] = size.foot + (size.top - size.foot) * along;
    const waver = 0.9 + 0.1 * Math.sin(t * 2.1 - k * 0.45);
    const bright = waver * (1 + (night.foot + (night.top - night.foot) * up - 1) * dark);
    for (let c = 0; c < 3; c++) data[o + 4 + c] = colour[c] * bright;
    data[o + 7] = LIGHT + thick * Math.min(1, up / fade.foot, (1 - up) / fade.top);
  }
  return n;
}
