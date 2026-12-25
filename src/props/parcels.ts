/**
 * The parcels as they stand: the one of the level going, on its pad or under the helicopter, one waiting on the pad of every other
 * level that begins with a pickup or a hook, and where the beacon stands over the pad that is wanted, which `shaft.ts` draws.
 */
import type { Pad } from '../island';
import { LAMPS, lit, padLamps } from '../lamps';
import { place } from '../matrix';
import { ball } from '../meshes';
import { CRATE_OUT as SHARE, type Level } from '../mission';
import { bucketCable } from './bucket-mesh';
import { LEAST } from './bulbs';
import { CLOTH, MOVED_STEELWORK, STRAPPED, TIMBER, type Paint } from './coats';
import { crateMeshes, panelMesh } from './crates';
import { Hoisted, type Hung } from './hoisted';
import type { Laid } from './laid';
import { putAway, stands, type Mover, type Stand } from './mover';
import { Sling, slingMesh } from './sling';

/**
 * The beacon over the pad wanted: how far above the pad it starts, almost on it from `far` off and more, so that it is seen which pad it stands on, and up out
 * of the way by the time the helicopter is as `near` as it goes out at, its work done.
 */
export const BEACON = { low: 3, above: 20, far: 62, near: 40 };
/** How far out from a pad's middle a crate sits on it, as a share of its radius, past the ends of the H and inside the painted ring, and how far it is turned from the pad's square. */
export const CRATE_OUT = { share: SHARE, turned: 0.4 };
/** Where the orange panel by a crate lies, from the crate, the way the pad faces and across it, and how far it is turned from it. */
const PANEL = { out: -0.5, across: 2.9, turned: 1.35 };
/**
 * The amber lamps: one on the lid of each parcel that waits, which comes on at dusk and pulses, `every` so many seconds of the game, down to `dull` of itself; and
 * those round the pad that is wanted, over its green ones and so many `times` the size of them, alight by day as well, until it has been landed on.
 */
const AMBER = { lid: 0.2, dusk: 0.02, every: 1.4, dull: 0.55, times: 2.6 } as const;
const AMBER_PAINT: Paint = { albedo: [1, 0.27, 0.01], roughness: 1, glow: 3, shadow: false, occlusion: false };
const ROUND = padLamps();

/**
 * What is going, as the scene draws it: the level, or null with nothing going, the step wanted, whether the parcel is
 * aboard, the pad it stands on if it is not (−1 for none), and the pad wanted now (−1 for none, and once the level is
 * done). A `Mission` is one.
 */
export interface Going {
  level: Level | null;
  next: number;
  carrying: boolean;
  waiting: number;
  target: number;
}

/** Where the helicopter is, which way it is turned, and how high its skids are over what is under them, where it is known. */
type At = Readonly<{ x: number; y: number; z: number; yaw: number; height?: number }>;

/** What the dark under a parcel on a pad is called among what is laid down. */
export const stoodOn = (pad: number): string => `stood on ${pad}`;

export class Parcels {
  /** Where the beacon stands, `z` its foot's height, and whether it is lit. */
  readonly beacon = { x: 0, y: 0, z: 0, lit: false };
  /** The levels that begin with a pickup or a crate to hook, each with the pad its crate waits on: a crate each in the pool, after the one carried. */
  private readonly waiting: { level: Level; pad: number }[] = [];
  private readonly wood: Mover;
  private readonly straps: Mover;
  private readonly legs: Mover;
  private readonly sling: Sling;
  /** The line of the one that is slung, and how it hangs. */
  private readonly cable: Mover;
  private readonly hoisted: Hoisted;
  /** The panels by those that wait, and the amber lamps: theirs first, and then the wanted pad's. */
  private readonly panels: Mover;
  private readonly amber: Mover;
  /** What the crates that wait were last written for, so that they are written only when that changes. */
  private was: Level | null | undefined;
  /** Whose place the dark under a parcel on each pad has among what is laid down, and 0 where none ever stands. */
  private readonly under: number[];

  constructor(
    levels: readonly Level[],
    private readonly crate: Readonly<{ side: number; height: number }>,
    private readonly pads: readonly Pad[],
    stand: Stand,
    private readonly laid: Laid,
  ) {
    this.under = pads.map(() => 0);
    for (const level of levels) {
      const first = level.steps[0];
      if (first.kind !== 'pickup' && first.kind !== 'hook') continue;
      this.waiting.push({ level, pad: first.pad });
      this.under[first.pad] = laid.place(stoodOn(first.pad));
    }
    const { wood, straps } = crateMeshes(crate);
    this.wood = stand('crate', wood, TIMBER, 1 + this.waiting.length);
    this.straps = stand('crate straps', straps, STRAPPED, 1 + this.waiting.length);
    this.legs = stand('sling', slingMesh(crate.side), CLOTH);
    this.sling = new Sling(crate.height, crate.side);
    this.cable = stand('crate line', bucketCable(), MOVED_STEELWORK);
    this.hoisted = new Hoisted(crate.height);
    this.panels = stand('crate panels', panelMesh(), CLOTH, Math.max(1, this.waiting.length));
    this.amber = stand('amber lamps', ball(0.5, 10, 6), AMBER_PAINT, this.waiting.length + ROUND.length);
  }

  /**
   * The crates and the beacon as `going` has them at game time `t`, `at` being where the helicopter is and `body` its frame. A level's crate is not on its pickup pad while it
   * is the one going, and nothing is left on a drop pad once it ends. One on its line is where the `load` is.
   */
  write(at: At, body: Float32Array, going: Going, t: number, load?: Hung): void {
    const wood = this.wood.pool;
    const slung = load?.hooked ?? false;
    if (slung) {
      this.hoisted.write(wood, this.legs.pool, this.cable.pool, body, this.hookedAt(going.level), load!);
      this.legs.moved();
      this.cable.moved();
    } else if (this.hoisted.reach > 0) {
      this.hoisted.rest();
      putAway(this.cable.pool);
      this.cable.moved();
    }
    if (slung) this.sling.rest();
    else if (going.carrying) {
      if (!this.sling.write(wood, this.legs.pool, body, at.yaw, at.height ?? Infinity, t)) putAway(this.legs.pool);
      this.legs.moved();
    } else {
      if (going.waiting >= 0) onPadEdge(wood, 0, this.pads[going.waiting]);
      else putAway(wood);
      this.sling.rest();
      if (stands(this.legs.pool, 0)) {
        putAway(this.legs.pool);
        this.legs.moved();
      }
    }
    if (going.level !== this.was) {
      this.was = going.level;
      for (let k = 0; k < this.waiting.length; k++) {
        if (this.waiting[k].level === going.level) {
          putAway(wood, 1 + k);
          putAway(this.panels.pool, k);
        } else {
          const pad = this.pads[this.waiting[k].pad];
          onPadEdge(wood, 1 + k, pad);
          besideCrate(this.panels.pool, k, pad);
        }
      }
      this.panels.moved();
    }
    // dark under those that stand there now, and nowhere else
    for (let p = 0; p < this.under.length; p++) {
      if (this.under[p] === 0) continue;
      let stood = !going.carrying && going.waiting === p;
      for (let k = 0; k < this.waiting.length; k++)
        if (this.waiting[k].pad === p && this.waiting[k].level !== going.level) stood = true;
      this.laid.show(this.under[p], stood ? 1 : 0);
    }
    this.straps.pool.set(wood);
    this.wood.moved();
    this.straps.moved();
    const { beacon } = this;
    beacon.lit = false;
    if (going.target < 0) return;
    const target = this.pads[going.target];
    beacon.x = target.x;
    beacon.y = target.y;
    const off = Math.hypot(at.x - target.x, at.y - target.y);
    const near = Math.min(1, Math.max(0, (BEACON.far - off) / (BEACON.far - BEACON.near)));
    beacon.z = target.z + BEACON.low + (BEACON.above - BEACON.low) * near * near * (3 - 2 * near);
    beacon.lit = off > BEACON.near;
  }

  /** Which way a crate on its line is turned: as it stood when it was hooked, since the line turns freely. */
  private hookedAt(level: Level | null): number {
    const first = level?.steps[0];
    return first?.kind === 'hook' ? this.pads[first.pad].yaw + CRATE_OUT.turned : 0;
  }

  /** How far under the helicopter's skids what it carries hangs, in metres: nought when it has none. */
  get reach(): number {
    return this.hoisted.reach || this.sling.reach;
  }

  /** The frame it hangs in, its up along its sling. */
  get frame(): Float32Array {
    return this.hoisted.reach ? this.hoisted.frame : this.sling.frame;
  }

  /**
   * The amber lamps at game time `t`, when it is `dark`, seen from `eye`: none smaller on the screen than a point of light is, since it is from far past where its
   * size is that they are looked for.
   */
  shine(going: Going, t: number, dark: number, eye: readonly [number, number, number]): void {
    const { pool } = this.amber;
    const n = this.waiting.length;
    const on = lit(AMBER.dusk, dark);
    const pulse = AMBER.dull + (1 - AMBER.dull) * Math.max(0, Math.sin((t / AMBER.every) * Math.PI * 2)) ** 3;
    for (let k = 0; k < n; k++) {
      if (on === 0 || this.waiting[k].level === going.level) {
        putAway(pool, k);
        continue;
      }
      const m = this.wood.pool;
      const o = (1 + k) * 16;
      const up = this.crate.height + 0.05;
      const [x, y] = [m[o + 12] + m[o] * 0.5 + m[o + 4] * 0.5, m[o + 13] + m[o + 1] * 0.5 + m[o + 5] * 0.5];
      bead(pool, k, x, y, m[o + 14] + up, AMBER.lid, on * pulse, eye);
    }
    const pad = going.target >= 0 ? this.pads[going.target] : undefined;
    for (let k = 0; k < ROUND.length; k++) {
      if (!pad) {
        putAway(pool, n + k);
        continue;
      }
      const a = pad.yaw + ROUND[k];
      const out = pad.radius - LAMPS.pad.inside;
      const { size, over } = LAMPS.pad;
      bead(pool, n + k, pad.x + Math.cos(a) * out, pad.y + Math.sin(a) * out, pad.z + over, size * AMBER.times, 1, eye);
    }
    this.amber.moved();
  }
}

/** A lamp `size` across and so much `on`, or as wide as a point of light from where the `eye` is. */
function bead(
  out: Float32Array,
  i: number,
  x: number,
  y: number,
  z: number,
  size: number,
  on: number,
  eye: readonly [number, number, number],
): void {
  const far = Math.sqrt((x - eye[0]) ** 2 + (y - eye[1]) ** 2 + (z - eye[2]) ** 2);
  place(out, i, x, y, z, 0, Math.max(size, far * LEAST * 1.9) * on);
}

/** A panel laid out on a pad beside the crate that waits there. */
function besideCrate(out: Float32Array, i: number, pad: Readonly<Pad>): void {
  const r = pad.radius * CRATE_OUT.share + PANEL.out;
  const [c, s] = [Math.cos(pad.yaw), Math.sin(pad.yaw)];
  place(out, i, pad.x + c * r - s * PANEL.across, pad.y + s * r + c * PANEL.across, pad.z, pad.yaw + PANEL.turned);
}

/** A crate set down on a pad, out from its middle past the ends of the H, turned a little off the pad's square. */
function onPadEdge(out: Float32Array, i: number, pad: Readonly<Pad>): void {
  const r = pad.radius * CRATE_OUT.share;
  const { turned } = CRATE_OUT;
  place(out, i, pad.x + Math.cos(pad.yaw) * r, pad.y + Math.sin(pad.yaw) * r, pad.z, pad.yaw + turned);
}
