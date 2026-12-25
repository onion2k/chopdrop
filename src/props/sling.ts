/**
 * The parcel under the helicopter: hung from the cargo hook on four legs of webbing, whole and level at the end of them, swinging as what is hung does. It is
 * only looked at. As the helicopter comes down the parcel meets the ground first and stands there while the legs go slack over it, and with no room for it
 * under the skids it is up between them, drawn a little small, or the corners of its lid would stand through the round of the belly.
 */
import type { Mesh } from 'artshape-render/mesh/types';
import { HOOK } from '../heli-lines';
import { placeFrame } from '../matrix';
import { HUES } from './coats';
import { Maker, SECTION, clamp, mix3, mottleAt, noiseAt, seen, smooth, times, type Coating, type V3 } from './maker';
import { Swing } from './swing';

export const SLING = {
  /** How far under the hook the parcel's lid is at the most, and the least of that for which any legs are drawn. */
  long: 1.7,
  least: 0.12,
  /** How far over the ground the parcel is held when it is on it. */
  rests: 0.02,
  /** Up between the skids: how far forward of the middle, and how much of its size it is drawn. */
  tucked: { forward: 0.25, size: 0.88 },
  /** How fast the legs run out again when the ground has dropped away under them, in metres a second. */
  runs: 5,
} as const;

export class Sling {
  private readonly swing = new Swing();
  /** Where what hangs is, a frame whose up is along its sling and whose nought is level with the skids: what the settling of the picture follows it by. */
  readonly frame = new Float32Array(16);
  /** How far under the hook the lid was last. */
  private lid = 0;

  constructor(
    private readonly tall: number,
    private readonly wide: number,
  ) {}

  /** Nothing is hanging, so that what is picked up next begins from rest. */
  rest(): void {
    this.swing.rest();
  }

  /** How far under the skids the parcel's foot is, in metres: nought with it up between them, and with none. */
  get reach(): number {
    return this.swing.hangs ? Math.max(0, this.lid + this.tall - HOOK[2]) : 0;
  }

  /**
   * The parcel written into place 0 of `crates` and its legs into `legs`, whether there are any, at game time `t`, under the helicopter whose frame is `body`,
   * its skids `room` over what is under them.
   */
  write(crates: Float32Array, legs: Float32Array, body: Float32Array, yaw: number, room: number, t: number): boolean {
    const { long, least, rests, tucked, runs } = SLING;
    const { swing, tall, wide } = this;
    const step = swing.since(t);
    // how far the lid can be under the hook with the parcel's foot no lower than the ground, and how much of it is up between the skids
    const reach = Math.min(long, room - rests + HOOK[2] - tall);
    this.lid = step < 0 ? reach : Math.min(reach, this.lid + runs * step);
    const { lid } = this;
    const out = smooth(HOOK[2] - tall, 0.1, lid);
    swing.follow(body, Math.max(0.3, lid) + tall / 2, step);
    const { off } = swing;
    // on the ground it stands level, and near it no further over than its corners have room for
    const over = Math.max(0, room - rests - (lid - HOOK[2] + tall));
    const leans = Math.hypot(off[0], off[1]);
    const most = Math.min(0.6, over / (wide * 0.71));
    const share = leans > most ? most / leans : 1;
    const [ex, ey] = [off[0] * share, off[1] * share];
    const ez = Math.sqrt(1 - ex * ex - ey * ey);
    const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
    const roll = Math.asin(ex * sin - ey * cos);
    const pitch = Math.asin(clamp((ex * cos + ey * sin) / Math.cos(roll), -1, 1));
    const size = tucked.size + (1 - tucked.size) * out;
    const forward = tucked.forward * (1 - out);
    const down = lid + tall;
    const x = body[12] + body[8] * HOOK[2] - ex * down + cos * forward;
    const y = body[13] + body[9] * HOOK[2] - ey * down + sin * forward;
    const z = body[14] + body[10] * HOOK[2] - ez * down;
    placeFrame(crates, 0, x, y, z, yaw, pitch, roll);
    const above = down - HOOK[2];
    placeFrame(this.frame, 0, x + ex * above, y + ey * above, z + ez * above, yaw, pitch, roll);
    for (let k = 0; k < 11; k++) if (k % 4 < 3) crates[k] *= size;
    if (lid < least) return false;
    // the legs stand on the lid's corners and reach to the hook, as long as that is
    placeFrame(legs, 0, x + ex * tall, y + ey * tall, z + ez * tall, yaw, pitch, roll);
    for (let k = 8; k < 11; k++) legs[k] *= lid;
    return true;
  }
}

/** The four legs, from the corners of a lid `side` square to a ring one over it, to be drawn out to however long they are. */
export function slingMesh(side: number): Mesh {
  const m = new Maker();
  const h = side / 2 - 0.045;
  const webbing: Coating = (x, y, z) => {
    const t = mottleAt(x * 6, y * 6, z * 6);
    const c = mix3(seen(0xb99433), HUES.soil, smooth(0.4, 0.8, t) * 0.45);
    // sewn double at both its ends
    return { c: times(c, z < 0.14 || z > 0.88 ? 0.72 : 1), rough: 0.85, wear: -0.4 };
  };
  const iron: Coating = (x, y, z) => ({
    c: mix3(HUES.steel, HUES.rust, smooth(0.5, 0.75, noiseAt(x * 40, y * 40, z * 40)) * 0.6),
    rough: 0.45,
    metal: 0.5,
  });
  for (const x of [-1, 1])
    for (const y of [-1, 1]) {
      const foot: V3 = [x * h, y * h, 0.0];
      m.bar(SECTION.flat(0.07, 0.014), foot, [x * 0.02, y * 0.02, 0.97], [-y, x, 0], webbing, { lengths: 8 });
      m.block([x * h, y * h, 0], [0.05, 0.05, 0.03], iron);
    }
  m.block([0, 0, 0.955], [0.09, 0.09, 0.045], iron);
  return m.build();
}
