/**
 * A fire's patches: each is unburnt, burning or out, held in a typed array made once. A fire starts with its first
 * `lit` patches burning. While its level is going it spreads, a patch at a time on a fixed beat and a fixed order, so
 * the same flight gives the same fire; a pour puts out what it reaches, and from the first that puts any out it spreads
 * no more; its last few patches go out by themselves, so that a trip for water is never flown for an ember; and a fire that is not going and has been
 * changed is lit again at its start a few seconds after its last change, so a fire put out, left, or put out while
 * another level was going is ready to be flown again. Without it there is no fire to fight, and one that is never lit
 * again can be fought once.
 *
 * It knows nothing of the helicopter or the mission: it is told how long has gone, whether its level is going, and
 * where the water fell. Nothing is made as it runs.
 */
import type { FirePlace } from './arena';
import type { GroundAt, Lander, Point3 } from './mission';
import { DROP, inDrop } from './water';

/**
 * What a patch can be, as the number kept for it, and how far its square reaches from its middle each way, in metres: half
 * the eight the patches are laid apart, so the squares tile the fire's ground. The trees standing in it burn with it.
 */
export const PATCH = { unburnt: 0, burning: 1, out: 2, half: 4 } as const;

/**
 * How a fire spreads while its level is going: every `every` seconds the first unburnt patch, in the list's order, that
 * is within `reach` of a burning one catches. A patch that is out never catches again, and nothing catches that is not
 * one of the fire's own.
 */
export const SPREAD = { every: 15, reach: 9 };

/**
 * How a fire that has been hit ends: with `left` patches burning or fewer, one more goes out by itself every `each` seconds while its level is
 * going. The first good drop puts out all but one or two, and those cost another trip to the water, by which time the
 * fire had grown back: it was the last of a fire that took the time, and not the fighting of it.
 */
export const EMBERS = { left: 3, each: 3 };

/**
 * How long a fire that is not going waits, after its last change, before it is lit again at its start, and how near a burning patch the helicopter's middle comes, with the bucket out and nothing going, to
 * begin the fire's level: the clock runs from the arrival, so a fire put out by one bucket has a time.
 */
export const FIRE = { relight: 3, near: 60 };

/**
 * The trees standing on every patch of every fire, as numbers made once: patch `p` (the fires' patches in order, a fire's
 * after the one before) has the trees `tree[first[p]]` up to `tree[first[p + 1]]`, as indices into the island's trees.
 */
export interface PatchTrees {
  tree: Uint32Array;
  first: Uint32Array;
}

/**
 * The trees whose foot is within `PATCH.half` of a patch's middle across and down, found once, from the fires' places and the
 * island's trees (their place across and down at 1 and 2 of `stride` floats each). A tree on the line between two squares
 * is on the first of them only, so no tree burns for two and the pool the page draws them in is sized to the count. The page
 * draws the trees of a patch burnt while it burns or is out; this says only which they are.
 */
export function treesOnPatches(
  fires: readonly Pick<FirePlace, 'patches'>[],
  from: { trees: Float32Array; stride: number; count: number },
): PatchTrees {
  const patches = fires.flatMap((f) => f.patches);
  const { trees, stride, count } = from;
  const patchOf = new Int32Array(count).fill(-1);
  const first = new Uint32Array(patches.length + 1);
  let found = 0;
  for (let t = 0; t < count; t++) {
    const x = trees[t * stride + 1];
    const y = trees[t * stride + 2];
    for (let p = 0; p < patches.length; p++) {
      if (Math.abs(x - patches[p].x) > PATCH.half || Math.abs(y - patches[p].y) > PATCH.half) continue;
      patchOf[t] = p;
      first[p + 1]++;
      found++;
      break;
    }
  }
  for (let p = 0; p < patches.length; p++) first[p + 1] += first[p];
  const tree = new Uint32Array(found);
  const next = first.slice(0, patches.length);
  for (let t = 0; t < count; t++) if (patchOf[t] >= 0) tree[next[patchOf[t]]++] = t;
  return { tree, first };
}

export class Fire {
  /** Each patch's state, one of `PATCH`, in the order of the place's list. Sized once. */
  readonly states: Uint8Array;
  /** How many patches burn now. */
  burning: number;
  /** The seconds since the fire last changed, by a drop or by catching, or since its level was left if that was later: what the wait to be lit again is counted from. 0 while its level is going. */
  quiet = 0;
  /** Whether water has put any of it out since it was lit: it spreads no more, and its last few go out by themselves. */
  hit = false;
  /** The seconds since a patch last caught while the level was going, or went out once it is hit, which the beat of the spread and of the embers is counted in. */
  private beat = 0;
  /** Whether it has changed since it was lit at its start, so a fire that has not is never lit again for nothing. */
  private changed = false;

  constructor(readonly place: FirePlace) {
    this.states = new Uint8Array(place.patches.length);
    this.burning = 0;
    this.light();
  }

  /** Its id, which is its level's. */
  get id(): string {
    return this.place.id;
  }

  /** Whether every patch is as it was at the start: the first `lit` burning, the rest unburnt. */
  get atStart(): boolean {
    for (let k = 0; k < this.states.length; k++)
      if (this.states[k] !== (k < this.place.lit ? PATCH.burning : PATCH.unburnt)) return false;
    return true;
  }

  /** Whether it needs no more water: hit, and so few left burning that they go out by themselves. */
  get dying(): boolean {
    return this.hit && this.burning > 0 && this.burning <= EMBERS.left;
  }

  /** How long since the last beat, of the spread or of the embers, in seconds: for the game's rules to read. */
  get waited(): number {
    return this.beat;
  }

  /** One step of `dt` seconds; `going` is whether this fire's level is the one going. Makes nothing. */
  step(dt: number, going: boolean): void {
    // the wait to be lit again is counted from the later of its last change and its level being left, so while the level
    // is going it is held at nothing, and a fire given up long after it last changed is not lit again the moment it is
    if (going) this.quiet = 0;
    else this.quiet += dt;
    if (going) {
      this.beat += dt;
      if (this.hit) {
        if (this.dying && this.beat >= EMBERS.each) this.fade();
      } else if (this.beat >= SPREAD.every) {
        this.beat -= SPREAD.every;
        this.spread();
      }
      return;
    }
    // not going: no beat, and a fire left off its start is lit again once it has been quiet long enough
    this.beat = 0;
    if (this.changed && this.quiet >= FIRE.relight) this.relight();
  }

  /** Whether a drop from `h` would start over any patch of this fire that is burning: see `inDrop`. Makes nothing. */
  dropReaches(h: Readonly<Pick<Lander, 'x' | 'y' | 'z'>>, groundAt: GroundAt): boolean {
    const { patches } = this.place;
    for (let k = 0; k < patches.length; k++)
      if (this.states[k] === PATCH.burning && inDrop(h, patches[k], groundAt)) return true;
    return false;
  }

  /** Every burning patch within the splash of (x, y) put out; how many that was. A pour does it a step at a time. Makes nothing. */
  douse(x: number, y: number): number {
    const { patches } = this.place;
    let out = 0;
    for (let k = 0; k < patches.length; k++) {
      if (this.states[k] !== PATCH.burning) continue;
      if (Math.hypot(patches[k].x - x, patches[k].y - y) > DROP.splash) continue;
      this.states[k] = PATCH.out;
      out++;
    }
    if (out > 0) {
      this.hit = true;
      this.beat = 0;
      this.change(-out);
    }
    return out;
  }

  /** Back to its start at once, and the beat and the wait put back. */
  relight(): void {
    this.light();
  }

  /**
   * The nearest burning patch to (x, y) written into `out`, true; false with none burning and `out` untouched. The
   * arrow and the pilot follow it. Makes nothing.
   */
  nearestBurning(x: number, y: number, out: Point3): boolean {
    const { patches } = this.place;
    let least = Infinity;
    let at = -1;
    for (let k = 0; k < patches.length; k++) {
      if (this.states[k] !== PATCH.burning) continue;
      const d = Math.hypot(patches[k].x - x, patches[k].y - y);
      if (d < least) {
        least = d;
        at = k;
      }
    }
    if (at < 0) return false;
    out.x = patches[at].x;
    out.y = patches[at].y;
    out.z = patches[at].z;
    return true;
  }

  /**
   * The middle of the patches that burn written into `out`, their mean, true; false with none burning and `out` untouched.
   * What the pilot flies through, so that a pour that sweeps along its way puts out the most of them. Makes nothing.
   */
  burningMiddle(out: Point3): boolean {
    const { patches } = this.place;
    let x = 0,
      y = 0,
      z = 0,
      n = 0;
    for (let k = 0; k < patches.length; k++) {
      if (this.states[k] !== PATCH.burning) continue;
      x += patches[k].x;
      y += patches[k].y;
      z += patches[k].z;
      n++;
    }
    if (n === 0) return false;
    out.x = x / n;
    out.y = y / n;
    out.z = z / n;
    return true;
  }

  /** The first unburnt patch in the list within reach of a burning one caught. */
  private spread(): void {
    const { patches } = this.place;
    for (let u = 0; u < patches.length; u++) {
      if (this.states[u] !== PATCH.unburnt) continue;
      for (let b = 0; b < patches.length; b++) {
        if (this.states[b] !== PATCH.burning) continue;
        if (Math.hypot(patches[u].x - patches[b].x, patches[u].y - patches[b].y) > SPREAD.reach) continue;
        this.states[u] = PATCH.burning;
        this.change(1);
        return;
      }
    }
  }

  /** The last burning patch in the list gone out by itself, which is the furthest from the fire's middle, so it dies inward. */
  private fade(): void {
    this.states[this.states.lastIndexOf(PATCH.burning)] = PATCH.out;
    this.beat = 0;
    this.change(-1);
  }

  /** The count moved by `by`, and the wait to be lit again started over. */
  private change(by: number): void {
    this.burning += by;
    this.quiet = 0;
    this.changed = true;
  }

  private light(): void {
    const { lit } = this.place;
    let burning = 0;
    for (let k = 0; k < this.states.length; k++) {
      const alight = k < lit;
      this.states[k] = alight ? PATCH.burning : PATCH.unburnt;
      if (alight) burning++;
    }
    this.burning = burning;
    this.quiet = 0;
    this.beat = 0;
    this.changed = false;
    this.hit = false;
  }
}
