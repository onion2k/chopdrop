/**
 * The rings and the start flags as they stand: the rings of the level going where it has got to, the start ring of every other
 * level, and a flag at every start that is a ring or an opening.
 */
import { place } from '../matrix';
import { RING, RINGS, type Level, type Ring } from '../mission';
import { BUNTING, HOOP, HOOP_LIT } from './coats';
import { flagMesh, hoopMeshes } from './marks';
import type { Mover, Stand } from './mover';
import type { Going } from './parcels';

/**
 * The opening the ring is made at. A ring of another opening is drawn this one scaled to its size, its tube scaled
 * with it: a valley ring of 8 looks a sixth thinner than the solid tube it is, which is a hair at the size it is seen.
 */
const RING_DRAWN = 10;
/** How far down from a ring its shadow is looked for: they hang as high as this over the valleys. */
const RING_DROP = 60;

/**
 * The start flags: a pole 6 tall, and a cloth of 3 by 2 squares of 1.1, chequered
 * black and white, hung across the way the opening faces, `start` out from the pole to its first square's middle. The
 * flag marks the start of a level, which is where its first step is done: it stands on the top of a start ring, a ring
 * tube's width clear of it, and on whatever a gate's content says, `aside` from the middle of that the way its cloth does not hang, since a tower has its lamp there.
 */
export const FLAG = { height: 6, square: 1.1, columns: 3, rows: 2, start: 0.6, aside: 1.3 };

/** Where a flag's pole stands, and the way its opening faces. */
interface FlagSpot {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/** The flags that mark the start of `level`, where its first step is a ring or an opening: none for a delivery. */
export function startFlags(level: Level): FlagSpot[] {
  const first = level.steps[0];
  if (first.kind === 'ring')
    return [{ x: first.x, y: first.y, z: first.z + first.opening + 2 * RING.tube, yaw: first.yaw }];
  if (first.kind === 'gate') {
    const { yaw, flags = [] } = first;
    const [x, y] = [FLAG.aside * Math.sin(yaw), -FLAG.aside * Math.cos(yaw)];
    return flags.map((f) => ({ x: f.x + x, y: f.y + y, z: f.z, yaw }));
  }
  return [];
}

export class Course {
  /** The levels that begin at a ring: every other one's start is drawn while one goes. */
  private readonly starts: { level: Level; ring: Ring }[] = [];
  /** Each flag there is, with the level it marks the start of. */
  private readonly flags: { level: Level; spot: FlagSpot }[] = [];
  private readonly later: Mover;
  private readonly next: Mover;
  private readonly cloths: Mover;
  /** What each was last written for, so that it is written only on a change. */
  private ringsFor: Level | null | undefined;
  private ringsNext = -1;
  private flagsFor: Level | null | undefined;

  constructor(levels: readonly Level[], stand: Stand) {
    for (const level of levels) {
      const first = level.steps[0];
      if (first.kind === 'ring') this.starts.push({ level, ring: first });
      for (const spot of startFlags(level)) this.flags.push({ level, spot });
    }
    const { waiting, wanted } = hoopMeshes(RING_DRAWN + RING.tube, RING.tube);
    this.later = stand('rings', waiting, HOOP, RINGS.capacity, { drop: RING_DROP });
    this.next = stand('ring next', wanted, HOOP_LIT, 1, { drop: RING_DROP });
    this.cloths = stand('flags', flagMesh(FLAG), BUNTING, this.flags.length, { drop: RING_DROP });
  }

  write(going: Going): void {
    this.rings(going);
    this.fly(going.level);
  }

  /**
   * The rings drawn: those of the level going where it has got to, the one wanted lit and those after it not, those
   * passed not drawn; and the start ring of every other level, as the rings to come are, so a start is never taken
   * for the one wanted. Every slot past the last at no size.
   */
  private rings({ level, next }: Going): void {
    if (level === this.ringsFor && next === this.ringsNext) return;
    this.ringsFor = level;
    this.ringsNext = next;
    const later = this.later.pool;
    const lit = this.next.pool;
    later.fill(0);
    lit.fill(0);
    let n = 0;
    if (level)
      for (let k = next; k < level.steps.length; k++) {
        const step = level.steps[k];
        if (step.kind !== 'ring') continue;
        if (k === next) hang(lit, 0, step);
        else hang(later, n++, step);
      }
    for (const start of this.starts) if (start.level !== level) hang(later, n++, start.ring);
    this.later.moved();
    this.next.moved();
  }

  /** The flags at every start there is, but those of the level going, whose start is done. */
  private fly(level: Level | null): void {
    if (level === this.flagsFor) return;
    this.flagsFor = level;
    const cloths = this.cloths.pool;
    cloths.fill(0);
    let n = 0;
    for (const flag of this.flags) {
      if (flag.level === level) continue;
      const { x, y, z, yaw } = flag.spot;
      place(cloths, n++, x, y, z, yaw);
    }
    this.cloths.moved();
  }
}

/** A ring where it hangs, at its own size. */
function hang(out: Float32Array, i: number, ring: Readonly<Ring>): void {
  place(out, i, ring.x, ring.y, ring.z, ring.yaw, (ring.opening + RING.tube) / (RING_DRAWN + RING.tube));
}
