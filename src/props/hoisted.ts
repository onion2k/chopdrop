/**
 * The crate on its line, as it is drawn: where the game has it, since that swing is flown and not only looked at. It hangs by four legs of webbing from
 * the end of a cable to the cargo hook, leans along the line as it swings, and stands level on the ground with the line drawn in over it. Without it
 * the crate would be a weight the player feels and does not see.
 */
import { HOOK } from '../heli-lines';
import type { Load } from '../load';
import { placeFrame } from '../matrix';
import { clamp, smooth } from './maker';
import { putAway } from './mover';
import { SLING } from './sling';

/** What of a load is drawn: where its foot is, whether it is on the hook, and how high it is over what it would stand on. */
export type Hung = Readonly<Pick<Load, 'hooked' | 'x' | 'y' | 'z' | 'height'>>;

export const HOISTED = {
  /** From how high over the ground down it is brought level, so that it is set down on its foot and not on an edge. */
  level: 0.8,
  /** The furthest over it is drawn, as a sine, whatever the line is at. */
  most: 0.85,
} as const;

export class Hoisted {
  /** The frame it hangs in, its up along the line and its nought level with the skids, and how far down that its foot is: what the settling of the picture follows it by. */
  readonly frame = new Float32Array(16);
  reach = 0;

  constructor(private readonly tall: number) {}

  /** The crate written into place 0 of `crates`, turned to `yaw`, its legs into `legs` and its cable into `cable`, under the helicopter whose frame is `body`. */
  write(crates: Float32Array, legs: Float32Array, cable: Float32Array, body: Float32Array, yaw: number, load: Hung) {
    const { tall } = this;
    const up = HOOK[2];
    const hx = body[12] + body[8] * up,
      hy = body[13] + body[9] * up,
      hz = body[14] + body[10] * up;
    // from its lid, as it stands, to the hook
    const dx = hx - load.x,
      dy = hy - load.y,
      dz = hz - load.z - tall;
    const out = Math.hypot(dx, dy, dz) || 1;
    const lean = smooth(0, HOISTED.level, load.height);
    const across = Math.hypot(dx, dy) / out;
    const share = lean * Math.min(1, HOISTED.most / (across || 1));
    const ex = (dx / out) * share,
      ey = (dy / out) * share;
    const ez = Math.sqrt(1 - ex * ex - ey * ey);
    tilted(crates, load.x, load.y, load.z, yaw, ex, ey);
    // the legs stand on the lid and are drawn over to where they meet, which is on the way to the hook
    const lx = load.x + ex * tall,
      ly = load.y + ey * tall,
      lz = load.z + ez * tall;
    const wx = hx - lx,
      wy = hy - ly,
      wz = hz - lz;
    const far = Math.hypot(wx, wy, wz) || 1;
    const meet = Math.min(SLING.long, far) / far;
    for (let k = 0; k < 8; k++) legs[k] = crates[k];
    legs[8] = wx * meet;
    legs[9] = wy * meet;
    legs[10] = wz * meet;
    legs[11] = 0;
    legs[12] = lx;
    legs[13] = ly;
    legs[14] = lz;
    legs[15] = 1;
    const ux = wx / far,
      uy = wy / far,
      uz = wz / far;
    const long = far * (1 - meet);
    if (long > 0.01) {
      tilted(cable, lx + wx * meet, ly + wy * meet, lz + wz * meet, 0, ux, uy);
      for (let k = 8; k < 11; k++) cable[k] *= long;
    } else putAway(cable);
    tilted(this.frame, hx - ux * up, hy - uy * up, hz - uz * up, yaw, ux, uy);
    this.reach = Math.max(0, far + tall - up);
  }

  /** Nothing hangs. */
  rest(): void {
    this.reach = 0;
  }
}

/** Place 0 of `out` at (x, y, z), turned to `yaw` and leaned so that its up goes `ex` and `ey` across, no more than level. */
function tilted(out: Float32Array, x: number, y: number, z: number, yaw: number, ex: number, ey: number): void {
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
  const roll = Math.asin(clamp(ex * sin - ey * cos, -1, 1));
  const pitch = Math.asin(clamp((ex * cos + ey * sin) / (Math.cos(roll) || 1), -1, 1));
  placeFrame(out, 0, x, y, z, yaw, pitch, roll);
}
