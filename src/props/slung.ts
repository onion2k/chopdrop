/** The bucket as it hangs: under the cargo hook on its cable, with the water in it when it is full. */
import { BUCKET, type BucketPose } from '../bucket';
import { HOOK } from '../heli-lines';
import { place } from '../matrix';
import { RIGGING, bucketCable, bucketMesh, bucketWater } from './bucket-mesh';
import { CLOTH, MOVED_STEELWORK, WATER } from './coats';
import { putAway, type Mover, type Stand } from './mover';

/** How far over the skids the helicopter's cargo hook is, which the cable hangs from, and the shortest length of it that is drawn. */
export const CARGO_HOOK = { up: HOOK[2], least: 0.01 };
/** How far under the rim the water stands, and how much wider it is than told, so that it meets the cloth. */
const STANDS = { under: 2 * BUCKET.water.thick, wider: 0.1 };

/** What is drawn of the bucket, for the test API: whether it hangs, how long its line is, and whether it holds water. */
export interface BucketDrawn {
  hung: boolean;
  full: boolean;
  line: number;
}

export class Slung {
  private readonly cable: Mover;
  private readonly bucket: Mover;
  private readonly water: Mover;
  private hung = false;
  private full = false;
  private line = 0;

  constructor(stand: Stand) {
    this.cable = stand('bucket line', bucketCable(), MOVED_STEELWORK);
    this.bucket = stand('bucket', bucketMesh(BUCKET), CLOTH);
    this.water = stand('bucket water', bucketWater(BUCKET.water.across + STANDS.wider, BUCKET.water.thick), WATER);
  }

  /** The bucket as it is told, under the helicopter at `at`: written every frame it hangs, since it follows the helicopter, and once more to put it away. */
  write(at: Readonly<{ x: number; y: number; z: number; yaw: number }>, pose: Readonly<BucketPose>): void {
    if (!pose.hung && !this.hung) return;
    this.hung = pose.hung;
    this.full = pose.hung && pose.full;
    this.line = pose.hung ? pose.line : 0;
    putAway(this.cable.pool);
    putAway(this.bucket.pool);
    putAway(this.water.pool);
    if (pose.hung) {
      const top = pose.bottom + BUCKET.height;
      const long = at.z + CARGO_HOOK.up - top - RIGGING.meet;
      if (long >= CARGO_HOOK.least) place(this.cable.pool, 0, at.x, at.y, top + RIGGING.meet, at.yaw, 1, 1, long);
      place(this.bucket.pool, 0, at.x, at.y, pose.bottom, at.yaw);
      if (pose.full) place(this.water.pool, 0, at.x, at.y, top - STANDS.under, at.yaw);
    }
    this.cable.moved();
    this.bucket.moved();
    this.water.moved();
  }

  /** What is drawn of it now. */
  get drawn(): BucketDrawn {
    return { hung: this.hung, full: this.full, line: this.line };
  }
}
