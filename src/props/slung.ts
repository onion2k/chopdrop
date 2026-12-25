/**
 * The bucket as it hangs: under the cargo hook on its cable, swinging as what is hung does, with the water in it when it is full. The game has it hang
 * straight down, and fills and empties it by that; the swing is only looked at, so where the two could be told apart, in the water, it is drawn where
 * the game has it.
 */
import { BUCKET, type BucketPose } from '../bucket';
import { HOOK } from '../heli-lines';
import { placeFrame } from '../matrix';
import { RIGGING, bucketCable, bucketMesh, bucketWater } from './bucket-mesh';
import { CLOTH, MOVED_STEELWORK, WATER } from './coats';
import { clamp, smooth } from './maker';
import { putAway, type Mover, type Stand } from './mover';
import { Swing } from './swing';

/** How far over the skids the helicopter's cargo hook is, which the cable hangs from, and the shortest length of it that is drawn. */
export const CARGO_HOOK = { up: HOOK[2], least: 0.01 };
/** How far under the rim the water stands, and how much wider it is than told, so that it meets the cloth. */
const STANDS = { under: 2 * BUCKET.water.thick, wider: 0.1 };

export const SWUNG = {
  /** The furthest over it is drawn, as a sine, which it comes to softly from this share of it on; and for each metre of line there is, or a short one swings it into the skids. */
  most: Math.SQRT1_2,
  soft: 0.64,
  short: 0.6,
  /** From so high over the ground or the water down, in metres, it is let out by as much as its swing would lift it, so that it goes into the water where the game has it go in. */
  near: 1.5,
  /** How far out from its middle its foot's edge is. */
  foot: 0.56,
  /** How far in the water its foot is when the water has all the hold on it that it gets. */
  deep: 0.4,
} as const;

/** What is drawn of the bucket, for the test API: whether it hangs, how long its line is, whether it holds water, and how far over from straight down it hangs, in radians. */
export interface BucketDrawn {
  hung: boolean;
  full: boolean;
  line: number;
  lean: number;
}

export class Slung {
  /** Where the bucket's foot is from the middle of the helicopter's skids, as it was last drawn: nothing across with none out. */
  readonly foot = { x: 0, y: 0, z: 0 };
  /** Where what hangs is, a frame whose up is along its cable and whose nought is level with the skids: what the settling of the picture follows it by. */
  readonly frame = new Float32Array(16);
  /** How far down that frame it reaches, but for what of it is in the water. */
  reach = 0;

  private readonly cable: Mover;
  private readonly bucket: Mover;
  private readonly water: Mover;
  private readonly swing = new Swing();
  private hung = false;
  private full = false;
  private line = 0;
  private lean = 0;
  /** What `fits` goes by, written over in place: the hook, which way it hangs over from there and how long, how high the game has its foot, how near what is under it that is and how far in; and what it finds, where the foot is and the ground there. */
  private readonly tried = { hx: 0, hy: 0, hz: 0, ex: 0, ey: 0, long: 0, bottom: 0, near: 0, under: 0, x: 0, y: 0, z: 0, floor: 0 }; // prettier-ignore

  /** `ground` is how high the land, or the water over it, is at a place. */
  constructor(
    stand: Stand,
    private readonly ground: (x: number, y: number) => number,
  ) {
    this.cable = stand('bucket line', bucketCable(), MOVED_STEELWORK);
    this.bucket = stand('bucket', bucketMesh(BUCKET), CLOTH);
    this.water = stand('bucket water', bucketWater(BUCKET.water.across + STANDS.wider, BUCKET.water.thick), WATER);
  }

  /**
   * The bucket as it is told, under the helicopter whose frame is `body` and which faces `yaw`, at game time `t`: written every frame it hangs, since it
   * follows the helicopter, and once more to put it away.
   */
  write(body: Float32Array, yaw: number, pose: Readonly<BucketPose>, t: number): void {
    if (!pose.hung && !this.hung) return;
    this.hung = pose.hung;
    this.full = pose.hung && pose.full;
    this.line = pose.hung ? pose.line : 0;
    putAway(this.cable.pool);
    putAway(this.bucket.pool);
    putAway(this.water.pool);
    if (pose.hung) this.hang(body, yaw, pose, t);
    else {
      this.swing.rest();
      this.foot.x = this.foot.y = this.foot.z = this.reach = this.lean = 0;
    }
    this.cable.moved();
    this.bucket.moved();
    this.water.moved();
  }

  private hang(body: Float32Array, yaw: number, pose: Readonly<BucketPose>, t: number): void {
    const { swing, foot, tried } = this;
    const { most, soft, short, deep } = SWUNG;
    const { off } = swing;
    const up = CARGO_HOOK.up;
    const hx = (tried.hx = body[12] + body[8] * up),
      hy = (tried.hy = body[13] + body[9] * up),
      hz = (tried.hz = body[14] + body[10] * up);
    const long = (tried.long = pose.line + up + BUCKET.height);
    // how far into the water it is, which is all that it is ever under what it hangs over
    const over = pose.bottom - this.ground(body[12], body[13]);
    const under = (tried.under = Math.max(0, -over));
    tried.bottom = pose.bottom;
    tried.near = 1 - smooth(0, SWUNG.near, over);
    swing.follow(body, long - BUCKET.height / 2, swing.since(t), smooth(0, deep, under));
    // held to the most it swings, softly
    const out = Math.hypot(off[0], off[1]);
    const bound = Math.min(most, short * pose.line);
    const from = soft * bound;
    const leans = out <= from ? out : from + (bound - from) * Math.tanh((out - from) / (bound - from || 1));
    tried.ex = out > 0 ? off[0] / out : 0;
    tried.ey = out > 0 ? off[1] / out : 0;
    // as far over as it has room for: a hillside keeps it off
    let s = leans;
    if (!this.fits(s)) {
      let clear = 0;
      for (let k = 0, share = s / 2; k < 12; k++, share /= 2) if (this.fits(clear + share)) clear += share;
      s = clear;
      this.fits(s);
    }
    // and its edge, which is lower than its middle as it leans
    const { x, y } = tried;
    const z = Math.max(tried.z, tried.floor + SWUNG.foot * s);
    const [dx, dy, dz] = [hx - x, hy - y, hz - z];
    const far = Math.hypot(dx, dy, dz);
    const [ux, uy, uz] = [dx / far, dy / far, dz / far];
    const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
    const roll = Math.asin(ux * sin - uy * cos);
    const pitch = Math.asin(clamp((ux * cos + uy * sin) / Math.cos(roll), -1, 1));
    placeFrame(this.bucket.pool, 0, x, y, z, yaw, pitch, roll);
    const cable = BUCKET.height + RIGGING.meet;
    if (far - cable >= CARGO_HOOK.least) {
      const { pool } = this.cable;
      placeFrame(pool, 0, x + ux * cable, y + uy * cable, z + uz * cable, yaw, pitch, roll);
      for (let k = 8; k < 11; k++) pool[k] *= far - cable;
    }
    const stands = BUCKET.height - STANDS.under;
    if (pose.full) placeFrame(this.water.pool, 0, x + ux * stands, y + uy * stands, z + uz * stands, yaw, pitch, roll);
    placeFrame(this.frame, 0, hx - ux * up, hy - uy * up, hz - uz * up, yaw, pitch, roll);
    this.reach = Math.max(0, far - up - under);
    this.lean = Math.acos(Math.min(1, uz));
    foot.x = x - body[12];
    foot.y = y - body[13];
    foot.z = z - body[14];
  }

  /** Whether there is room for it hung over by `s`, as a sine; and where its foot is there, and how high what is under that is. */
  private fits(s: number): boolean {
    const { tried } = this;
    tried.x = tried.hx - tried.ex * tried.long * s;
    tried.y = tried.hy - tried.ey * tried.long * s;
    tried.z = tried.hz - tried.long * Math.sqrt(1 - s * s);
    tried.z += (tried.bottom - tried.z) * tried.near;
    tried.floor = this.ground(tried.x, tried.y) - tried.under;
    return tried.z >= tried.floor - 1e-6;
  }

  /** What is drawn of it now. */
  get drawn(): BucketDrawn {
    return { hung: this.hung, full: this.full, line: this.line, lean: this.lean };
  }
}
