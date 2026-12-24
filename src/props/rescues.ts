/**
 * The people who wait to be rescued as they stand: each at their spot or in their boat, waving, and the one who is being winched on
 * the end of the hoist's cable. The orange smoke of their flares, which finds them from afar, is particles, which `effects.ts` emits.
 */
import { gerstnerAt } from 'artshape-render/game/waves';
import { CLEAR } from '../clear-water';
import { HOIST } from '../heli-lines';
import { place, placeFrame } from '../matrix';
import type { Board, Level, Winch } from '../mission';
import { winchCable, winchHook } from './bucket-mesh';
import { CLOTH, MOULDED, MOVED_STEELWORK } from './coats';
import { upright, type Coat, type Maker, type V2 } from './maker';
import { putAway, standing, stands, type Mover, type Stand } from './mover';
import { AFLOAT, SHADOWED, lying, type Laid } from './laid';
import { BOAT_FLOOR, FACING, HOOKED, SHOULDER, SOLES, armMesh, boatMesh, canister, personMesh } from './people';
import { stainOver } from './stains';

/**
 * The people, each turned by `yaw`, and an arm of their own that
 * waves: `swing` to either side of `lean`, `rate` radians a second of the game, each person `apart` further on than the last. They do not
 * wave for ever: a few swings, and then a `rest` with the arm held up, by a slower turn that is so much of the other.
 */
const PERSON = { yaw: FACING, lean: -0.32, swing: 0.42, rate: 6.5, apart: 1.9, rest: 0.09 };
/**
 * The boat a sailor waits in, at the spot's `yaw` and `sits` over the sea's level, or under it, which leaves its floor over the top of the swell and its
 * hull under the bottom of it. The sailor stands on that floor, `forward` of the middle, and is winched up from there.
 */
const SITS = -0.06;
export const BOAT = { sits: SITS, sailor: { forward: 0.4, up: BOAT_FLOOR + SITS } };
/** Where the winch's cable is seen to leave the hoist over the right-hand door, under its drum, in the helicopter's own frame, and the shortest length of it that is drawn: one of no length has no way it goes, and was drawn as a hole in the picture. */
export const WINCH_LINE = { at: [HOIST[0], HOIST[1], HOIST[2] - 0.2] as const, least: 0.01 };

/**
 * How somebody goes up: they are swung in under the hoist over the first `in` of the way, and after that hang plumb below it but for a `swing` in radians,
 * `rate` a second of the game one way and a little slower the other, and a slow `turn` on the cable.
 */
const LIFTED = { in: 0.2, swing: 0.045, rate: 1.5, across: 0.83, turn: 0.35 } as const;

/** What a swell of the sea's falls by, in metres a second a second, which is what the water that is drawn goes by. */
const GRAVITY = 9.81;

/** What is being winched, as the scene draws it: the level whose person it is (null for none) and how far up they are, 0 to 1. A `WinchState` is one. */
export interface Winching {
  spot: string | null;
  share: number;
}

/** The levels that begin with somebody waiting, each with where that is. */
const waitingIn = (levels: readonly Level[]): { level: Level; spot: Winch | Board }[] =>
  levels.flatMap((level) => {
    const first = level.steps[0];
    return first.kind === 'winch' || first.kind === 'board' ? [{ level, spot: first }] : [];
  });
/** Which way the boat at a spot points, where there is one. */
const boatAt = (spot: Winch | Board): number | undefined => ('yaw' in spot ? spot.yaw : undefined);

/**
 * What somebody stands on: how far round them it is trodden bare; how far across the dark under each sole is and how far out from between
 * them, as `people.ts` sets the feet down; how far across the fainter dark round both; and how far off their shadow may lie.
 */
const STOOD = { bare: 1.15, sole: [0.25, 0.15], round: 0.62, shadow: 4 } as const;
/** Where their flare burns, from their feet, which is where `effects.ts` has the smoke come up, and how far round it the ground is black. */
export const CANISTER = { x: 1.2, y: 0.6, yaw: 2.1, soot: 0.62 } as const;

/** What the dark under whoever waits at a level's start is called among what is laid down. */
const stoodBy = (level: Level): string => `stood at ${level.id}`;

/**
 * What is laid on the ground for each who waits on land: earth trodden bare, and soot by their flare, which stay when they are gone; and the dark under
 * their boots and the shadow of their legs, which go with them. Whoever is in a boat has the first of those on its floor. The flares themselves are made in `cans`. `ground` is how high the land is at a place on the island.
 */
export function trodden(
  levels: readonly Level[],
  ground: (x: number, y: number) => number,
  laid: Laid,
  cans: Maker,
): void {
  const { marks } = laid;
  for (const { level, spot } of waitingIn(levels)) {
    const whose = laid.place(stoodBy(level));
    const { x: px, y: py, z: pz } = standsAt(spot, { x: 0, y: 0, z: 0 });
    const afloat = boatAt(spot) !== undefined;
    const under = (x: number, y: number): number => (afloat ? pz : ground(x, y));
    const at = (
      x: number,
      y: number,
      what: 'bare' | 'soot' | 'under',
      r: number | V2,
      turned: number,
      strong: number,
      place: number,
    ) =>
      marks.within(upright([px + x, py + y, 0], 0), () =>
        stainOver(marks, what, r, (u, v) => under(px + x + u, py + y + v), turned, {
          n: place ? 2 : 4,
          coat: lying(strong, place),
        }),
      );
    at(0, 0, 'under', STOOD.round, 0, 0.42, whose);
    const [c, s] = [Math.cos(PERSON.yaw), Math.sin(PERSON.yaw)];
    for (const { x, y, turned } of SOLES)
      at(x * c - y * s, x * s + y * c, 'under', [...STOOD.sole], PERSON.yaw + turned, 0.85, whose);
    if (afloat) continue;
    shadowed(marks, spot, ground, lying(1, whose));
    at(0.25, 0.1, 'bare', STOOD.bare, spot.x, 0.85, 0);
    at(CANISTER.x, CANISTER.y, 'soot', CANISTER.soot, spot.y, 1, 0);
    cans.part();
    cans.within(
      upright(
        [spot.x + CANISTER.x, spot.y + CANISTER.y, ground(spot.x + CANISTER.x, spot.y + CANISTER.y)],
        CANISTER.yaw,
      ),
      () => canister(cans),
    );
  }
}
/** Where the feet of whoever waits at a spot are, written into `f`: on the ground there, or on the floor of the boat they wait in, which is aft of the spot's middle and a little over the sea. */
function standsAt(spot: Winch | Board, f: { x: number; y: number; z: number }): typeof f {
  f.x = spot.x;
  f.y = spot.y;
  f.z = spot.z;
  const yaw = boatAt(spot);
  if (yaw === undefined) return f;
  f.x += Math.cos(yaw) * BOAT.sailor.forward;
  f.y += Math.sin(yaw) * BOAT.sailor.forward;
  f.z += BOAT.sailor.up;
  return f;
}

/** The sheet the shadow of somebody's legs is drawn on, wherever the sun is: each corner's place on the picture is how far it is from their feet, `SHADOWED` on. */
function shadowed(m: Maker, spot: Winch | Board, ground: (x: number, y: number) => number, coat: Coat): void {
  const [n, r] = [8, STOOD.shadow];
  let first = -1;
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const [x, y] = [(i / n) * 2 * r - r, (j / n) * 2 * r - r];
      const k = m.corner(
        [spot.x + x, spot.y + y, ground(spot.x + x, spot.y + y) + 0.03],
        [0, 0, 1],
        coat,
        SHADOWED + x,
        SHADOWED + y,
      );
      if (first < 0) first = k;
    }
  m.stitch(first, n + 1, n + 1);
}

export class Rescues {
  private readonly rescuing: ReturnType<typeof waitingIn>;
  /** Everybody who waits: those on land, and those in a boat, who have no pack and throw no shadow through the water; each has a place in both, for whichever they are. And their arms, in the same order. */
  private readonly ashore: Mover | undefined;
  private readonly afloat: Mover | undefined;
  private readonly arms: Mover | undefined;
  /** Whoever is on the winch, and what they hang from. */
  private readonly hung: Mover | undefined;
  private readonly cable: Mover | undefined;
  private readonly hook: Mover | undefined;
  /** What the people were last written for, the level going and which is winched, −1 for none; and whether the cable is out. */
  private was: Level | null | undefined;
  private winchedWas = -2;
  private out = false;
  /** Where somebody's feet are, written in place, so that placing them makes nothing. */
  private readonly feet = { x: 0, y: 0, z: 0 };
  /** How the water lies at a boat, written in place. */
  private readonly lies = new Float64Array(5);

  constructor(
    levels: readonly Level[],
    stand: Stand,
    private readonly laid: Laid,
  ) {
    this.rescuing = waitingIn(levels);
    const n = this.rescuing.length;
    if (n === 0) return;
    this.under = this.rescuing.map(({ level }) => laid.place(stoodBy(level)));
    this.ashore = stand('people', personMesh(), CLOTH, n);
    this.arms = stand('people arms', armMesh(), { ...CLOTH, shadow: false }, n);
    this.hung = stand('winched', personMesh('hung'), CLOTH);
    this.cable = stand('winch', winchCable(), MOVED_STEELWORK);
    this.hook = stand('winch hook', winchHook(), MOVED_STEELWORK);
    // a boat stays when its sailor has been winched up out of it, left empty on the sea, so it is placed once and never again
    const boats = this.rescuing.filter(({ spot }) => boatAt(spot) !== undefined);
    if (boats.length === 0) return;
    const places = new Float32Array(boats.length * 16);
    boats.forEach(({ spot }, k) => place(places, k, spot.x, spot.y, spot.z + BOAT.sits, boatAt(spot)));
    // it throws no shadow through the water to the bed, which showed under it as under a thing in the air: what it shuts off is drawn on the water
    this.boats = stand('boat', boatMesh(), { ...MOULDED, shadow: false }, places);
    this.afloat = stand('sailors', personMesh('bare'), { ...CLOTH, shadow: false }, n);
    if (boats.length > AFLOAT.most) throw new Error(`${boats.length} boats are more than ${AFLOAT.most}`);
    boats.forEach(({ spot }, k) => laid.afloat.set([spot.x, spot.y, spot.z, boatAt(spot)!], k * AFLOAT.floats));
    laid.boats = boats.length;
  }
  private readonly boats: Mover | undefined;
  /** Whose place the dark under each of them has among what is laid down. */
  private readonly under: number[] = [];

  /**
   * Everybody where they are at game time `t`: at their spot, but where their level is `going`, for they are aboard, or they are on the
   * winch, whose cable comes down from the helicopter whose frame is `body`.
   */
  write(body: Float32Array, going: Level | null, winching: Readonly<Winching> | undefined, t: number): void {
    const { rescuing, ashore, afloat } = this;
    if (!ashore) return;
    let winched = -1;
    if (winching && winching.spot !== null)
      for (let k = 0; k < rescuing.length; k++) if (rescuing[k].level.id === winching.spot) winched = k;
    if (going !== this.was || winched !== this.winchedWas) {
      this.was = going;
      this.winchedWas = winched;
      for (let k = 0; k < rescuing.length; k++) {
        const { level, spot } = rescuing[k];
        const gone = level === going || k === winched;
        this.laid.show(this.under[k], gone ? 0 : 1);
        const { pool } = this.whereIs(k);
        if (gone) {
          putAway(pool, k);
          continue;
        }
        const f = standsAt(spot, this.feet);
        place(pool, k, f.x, f.y, f.z, PERSON.yaw);
      }
      ashore.moved();
      afloat?.moved();
    }
    if (winched >= 0) this.lift(body, winched, Math.max(0, Math.min(1, winching!.share)), t);
    else if (this.out) this.stow();
    this.wave(t);
    this.swell(t);
  }

  /** The water round each boat, as high as the swell has it there and leaning as it leans. */
  private swell(t: number): void {
    const { laid, lies } = this;
    for (let k = 0; k < laid.boats; k++) {
      const o = k * AFLOAT.floats;
      gerstnerAt(CLEAR.waves, laid.afloat[o], laid.afloat[o + 1], t, GRAVITY, lies);
      laid.afloat[o + 2] = lies[2];
      laid.afloat[o + 4] = lies[3];
      laid.afloat[o + 5] = lies[4];
      laid.moved = true;
    }
  }

  /** The group that whoever waits at rescue `k` is drawn by. */
  private whereIs(k: number): Mover {
    return boatAt(this.rescuing[k].spot) === undefined ? this.ashore! : this.afloat!;
  }

  /** The person at rescue `k` on the end of the cable at game time `t`, `share` of the way from where they stood to the hoist. */
  private lift(body: Float32Array, k: number, share: number, t: number): void {
    const { at, least } = WINCH_LINE;
    const topX = body[0] * at[0] + body[4] * at[1] + body[8] * at[2] + body[12];
    const topY = body[1] * at[0] + body[5] * at[1] + body[9] * at[2] + body[13];
    const topZ = body[2] * at[0] + body[6] * at[1] + body[10] * at[2] + body[14];
    const cos = Math.cos(PERSON.yaw);
    const sin = Math.sin(PERSON.yaw);
    const f = standsAt(this.rescuing[k].spot, this.feet);
    // where the hook is put on them, and from there up to the hoist, in under it first
    const fromX = f.x + cos * HOOKED[0] - sin * HOOKED[1];
    const fromY = f.y + sin * HOOKED[0] + cos * HOOKED[1];
    const fromZ = f.z + HOOKED[2];
    const s = Math.min(1, share / LIFTED.in);
    const under = s * s * (3 - 2 * s);
    const z = fromZ + (topZ - fromZ) * share;
    const [long, off] = [Math.max(0, topZ - z), LIFTED.swing * under];
    const [a, b] = [Math.sin(t * LIFTED.rate) * off, Math.sin(t * LIFTED.rate * LIFTED.across + 1) * off];
    const x = fromX + (topX - fromX) * under + a * long;
    const y = fromY + (topY - fromY) * under + b * long;
    // they lean as the cable does, about whichever way they have turned on it
    const yaw = PERSON.yaw + Math.sin(t * 0.6) * LIFTED.turn * under;
    const [c, n] = [Math.cos(yaw), Math.sin(yaw)];
    placeFrame(this.hung!.pool, 0, x, y, z, yaw, -(a * c + b * n), b * c - a * n);
    this.hook!.pool.set(this.hung!.pool);
    if (!between(this.cable!.pool, x, y, z, topX, topY, topZ, least)) putAway(this.cable!.pool);
    this.out = true;
    this.hung!.moved();
    this.hook!.moved();
    this.cable!.moved();
  }

  /** The cable and whoever was on it put away. */
  private stow(): void {
    this.out = false;
    putAway(this.hung!.pool);
    putAway(this.cable!.pool);
    putAway(this.hook!.pool);
    this.hung!.moved();
    this.cable!.moved();
    this.hook!.moved();
  }

  /**
   * The arms, at the shoulder of everybody who waits: waving at time `t`, each at a moment of their own.
   */
  private wave(t: number): void {
    const arms = this.arms!.pool;
    const cos = Math.cos(PERSON.yaw);
    const sin = Math.sin(PERSON.yaw);
    for (let k = 0; k < this.rescuing.length; k++) {
      const o = k * 16;
      const people = this.whereIs(k).pool;
      if (!stands(people, k)) {
        putAway(arms, k);
        continue;
      }
      const at = t * PERSON.rate + k * PERSON.apart;
      const going = Math.max(0, Math.min(1, 0.6 + 1.4 * Math.sin(at * PERSON.rest)));
      const roll = PERSON.lean + Math.sin(at) * PERSON.swing * going;
      const x = people[o + 12] + cos * SHOULDER[0] - sin * SHOULDER[1];
      const y = people[o + 13] + sin * SHOULDER[0] + cos * SHOULDER[1];
      placeFrame(arms, k, x, y, people[o + 14] + SHOULDER[2], PERSON.yaw, 0, roll);
    }
    this.arms!.moved();
  }

  /** How many boats are drawn now, how many people are standing waiting, not aboard and not on the cable, and whether the cable is out. */
  get boatsDrawn(): number {
    return this.boats ? standing(this.boats.pool) : 0;
  }
  get peopleDrawn(): number {
    return (this.ashore ? standing(this.ashore.pool) : 0) + (this.afloat ? standing(this.afloat.pool) : 0);
  }
  get cableOut(): boolean {
    return this.out;
  }
}

/** Places what is made one long up from nought so that it goes from one point to another; whether it could, there being `least` at the least between them. */
export function between(
  out: Float32Array,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  least: number,
): boolean {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dz = z1 - z0;
  const long = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (!(long >= least)) return false;
  // a way across it: square to it and to whichever of x and y it goes along the least
  const alongX = Math.abs(dx) < Math.abs(dy);
  let ax = alongX ? 0 : dz;
  let ay = alongX ? dz : 0;
  let az = alongX ? -dy : -dx;
  let l = Math.sqrt(ax * ax + ay * ay + az * az);
  if (l < 1e-9) {
    ax = 1;
    ay = az = 0;
    l = 1;
  }
  ax /= l;
  ay /= l;
  az /= l;
  out[0] = ax;
  out[1] = ay;
  out[2] = az;
  out[4] = (dy * az - dz * ay) / long;
  out[5] = (dz * ax - dx * az) / long;
  out[6] = (dx * ay - dy * ax) / long;
  out[8] = dx;
  out[9] = dy;
  out[10] = dz;
  out[12] = x0;
  out[13] = y0;
  out[14] = z0;
  out[3] = out[7] = out[11] = 0;
  out[15] = 1;
  return true;
}
