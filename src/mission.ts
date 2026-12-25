/**
 * A level as it is flown: a list of steps done in order, and the time from
 * the level's beginning to the last step kept. A level begins with its first
 * step already done, since doing that step is what began it; the rest are
 * done here. A parcel is picked up by landing on its pad and staying while it
 * is loaded, and set down on another the same way; a ring or an opening is
 * passed by flying the helicopter's middle through it the way it faces, in
 * its turn; a person is winched up by hovering in a window low over them for a while, or climbs aboard while the
 * helicopter is landed beside them for a while; a crate is hooked by hovering low over it for a moment, and set down
 * by its standing still on its pad for one, the helicopter in the air throughout; a landing is done as
 * the skids touch the pad; and a fire is put out when none of its patches burns. With nothing
 * going there is nothing to do, and the mission reads as nothing. What
 * happens is told through the events it is handed; how it is drawn and put
 * into words is the page's. Without it there is nothing on the island to do.
 */
import { HELICOPTER } from './helicopter';
import type { Pad } from './island';
import type { Par } from './medals';

/** How a parcel is loaded and unloaded. */
export const DELIVERY = {
  /** How long the helicopter must stay landed on the pad for the parcel to be loaded, or unloaded, in seconds. */
  load: 1.5,
  /** How near the middle of the pad its middle must be, as a share of the pad's radius: on the slab, and not its edge. */
  onSlab: 0.8,
  /** How far its skids may be from the pad's top and still be on it, and not on the ground beside. */
  onTop: 0.25,
};

/**
 * How a person is winched up: the helicopter's middle within `reach` across of them, and its skids between `low` and
 * `high` over the ground, held for `hold` seconds. Too low and the rotor is in the trees, too high and the rope will not
 * reach, so the window is where the helicopter must be, and the hold is how long.
 */
export const WINCH = { reach: 5, low: 5, high: 15, hold: 3 };

/** How high over the ground the middle of the window is: where a pilot who means to winch someone holds the helicopter. */
export const WINCH_MIDDLE = (WINCH.low + WINCH.high) / 2;

/**
 * How a person climbs aboard: the helicopter landed within `reach` across of them, held for `hold` seconds. It is landed
 * and not hovering, so a person is rescued by landing beside them wherever there is ground, and the winch is for where
 * there is none to land on: a boat, a ledge.
 */
export const BOARD = { reach: 15, hold: 3 };

/**
 * How a crate is hooked onto the line: the helicopter's middle within `reach` across of it, and its skids between `low` and `high` over the pad it
 * stands on, held for `hold` seconds. The line hangs from the helicopter and is 6 long, so it is hooked from lower than it is flown.
 */
export const HOOK = { reach: 3, low: 2.5, high: 6, hold: 1 };

/** How high over the pad a pilot who means to hook a crate holds the helicopter: the middle of the window. */
export const HOOK_MIDDLE = (HOOK.low + HOOK.high) / 2;

/** How a crate on its line is delivered: standing on the slab, as a helicopter has to be, no faster than `slow`, for `hold` seconds; and then it is let go. */
export const SETDOWN = { slow: 0.5, hold: 1 };

/** Where a crate stands on a pad: how far out from its middle, as a share of its radius, past the ends of the H and inside the painted ring. */
export const CRATE_OUT = 0.65;

/** How far from a person a helicopter that means to board them is set down: a few metres, so that it is not on them. */
export const BOARD_BESIDE = 6;

/** How a ring is made and passed. */
export const RING = {
  /** The radius of its tube: the solid part, round the opening. */
  tube: 0.8,
  /** The furthest the helicopter's middle can go in a step and still be flying: further is a teleport, which passes nothing. */
  jump: 5,
};

/** How many rings a level may have: what the scene and the solids make room for, once. */
export const RINGS = { capacity: 12 };

/**
 * A ring to fly through, standing upright with its middle at (x, y, z) and facing `yaw`, the way it is to be flown;
 * `opening` is the radius of the hole, inside its tube.
 */
export interface Ring {
  kind: 'ring';
  x: number;
  y: number;
  z: number;
  yaw: number;
  opening: number;
}

/**
 * An opening to fly through, under something or between things, square to the ground with its middle at (x, y, z) and
 * facing `yaw`, `width` across and `height` from its foot to its top; `label` is where it is, as the words say it:
 * "under the bridge". `flags`, where there are any, are where the chequered flags that mark it as a start stand, each at
 * the foot of its pole: the opening is a start only if it is a level's first step, and it is the level's content that
 * says where its flags go, since an opening between two towers has no top of its own to stand one on.
 */
export interface Gate {
  kind: 'gate';
  x: number;
  y: number;
  z: number;
  yaw: number;
  width: number;
  height: number;
  label: string;
  flags?: readonly { x: number; y: number; z: number }[];
}

/**
 * A person to be winched up at (x, y), `z` being the ground there; `who` is what the words call them ("the walker")
 * and `where` the place ("in the western wood"). It is done by holding the helicopter in the window over them.
 */
export interface Winch {
  kind: 'winch';
  x: number;
  y: number;
  z: number;
  who: string;
  where: string;
  /** Which way the boat they wait in points, for a person in one; it is the page's, and no rule reads it. */
  yaw?: number;
}

/**
 * A person who climbs aboard when the helicopter is landed beside them, at (x, y) with `z` the ground there; `who` and
 * `where` are the words, as a winch's are.
 */
export interface Board {
  kind: 'board';
  x: number;
  y: number;
  z: number;
  who: string;
  where: string;
}

/**
 * What a fire level begins with and ends on, each by the fire's id: `arrive` is the helicopter coming to the fire with
 * the bucket out, which begins the level as a winch or a crate does (see `starts.ts`), and `fire` is done when none of its
 * patches burns.
 */
export interface ArriveStep {
  kind: 'arrive';
  fire: string;
}
export interface FireStep {
  kind: 'fire';
  fire: string;
}

/**
 * What a level asks for, a step at a time: a parcel picked up from a pad, or set down on one, by its place in the
 * island's list; a crate hooked from a pad onto the line, or set down on one from it, by a helicopter that lands for neither; a ring or an opening flown through; a person winched up, or boarded; a pad landed on, which is done the moment
 * the skids touch it; a fire come to with the bucket out; or a fire put out.
 */
export type Step =
  | { kind: 'pickup'; pad: number }
  | { kind: 'drop'; pad: number }
  | { kind: 'land'; pad: number }
  | { kind: 'hook'; pad: number }
  | { kind: 'setdown'; pad: number }
  | Ring
  | Gate
  | Winch
  | Board
  | ArriveStep
  | FireStep;

/** The id of the fire a step is about, or null for a step that is not about one. */
export function fireOf(step: Step | undefined): string | null {
  return step && (step.kind === 'arrive' || step.kind === 'fire') ? step.fire : null;
}

/**
 * How long a step's loader takes to fill, in seconds: a parcel's load, a winch's hold or a boarding's. It is said once,
 * so that the mission, the starts, the words and the rules they are held to all read the same limit.
 */
export function loadFor(step: Step): number {
  if (step.kind === 'winch') return WINCH.hold;
  if (step.kind === 'board') return BOARD.hold;
  if (step.kind === 'hook') return HOOK.hold;
  if (step.kind === 'setdown') return SETDOWN.hold;
  return DELIVERY.load;
}

/**
 * What sort of level it is, as the list of levels names it: parcels to deliver, rings to fly through, a course of
 * openings and rings flown round to a landing, a person to winch up and fly home, or a fire to put out.
 */
export type LevelKind = 'delivery' | 'rings' | 'course' | 'rescue' | 'fire';

export interface Level {
  /** What it is known by in the save: a name, never its place in the list, so a level slotted in before it changes nothing. */
  id: string;
  name: string;
  kind: LevelKind;
  /** What it asks for, in order. Its first step is where it begins: the helicopter doing that step is what starts it. */
  steps: readonly Step[];
  /** The times its medals are for; a fire has none, whose medals are by the water it took. */
  par?: Par;
}

/** A point in the world. */
export interface Point3 {
  x: number;
  y: number;
  z: number;
}

/**
 * What a mission tells as it happens: a level begun or abandoned, by its name; a parcel loaded on a pad or hooked from one, one
 * delivered to a pad either way, a person winched up or boarded (by the level's name), a ring passed (which of how many, counting from one), an opening flown through (by where it is),
 * a pad landed on, a fire put out (by the fire's name), and the level done, with its time. The water's own events, which
 * the game tells and a mission does not, are here too: a tank scooped full, a drop begun over a fire (by the fire's name,
 * as the water starts to fall), and the end of its pour, with the fire and how many patches it put out in all.
 */
export interface MissionEvents {
  started?(id: string): void;
  abandoned?(id: string): void;
  loaded?(pad: number): void;
  delivered?(pad: number): void;
  winched?(id: string): void;
  boarded?(id: string): void;
  passed?(ring: number, of: number): void;
  through?(label: string): void;
  landed?(pad: number): void;
  scooped?(): void;
  dropped?(fire: string): void;
  doused?(fire: string, out: number): void;
  fireOut?(id: string): void;
  finished?(seconds: number): void;
}

/**
 * What a mission reads of the fires: how many patches of the fire named `id` burn, and the nearest of them to a point,
 * written into `out`. Handed in, as the ground is, so a mission knows nothing of how a fire is kept.
 */
export interface FireWatch {
  burning(id: string): number;
  nearest(id: string, x: number, y: number, out: Point3): boolean;
}

/** A watch that knows no fire, for a mission handed none: every fire is out. */
const NO_FIRES: FireWatch = { burning: () => 0, nearest: () => false };

/** What it reads of the helicopter: where it is, and whether it is on the ground. */
export interface Lander {
  x: number;
  y: number;
  z: number;
  landed: boolean;
}

/** Whether `h` is landed on `pad`: its middle on the slab, and its skids on the pad's top and not the ground beside. */
export function onPad(h: Readonly<Lander>, pad: Readonly<Pad>): boolean {
  return (
    h.landed &&
    Math.hypot(h.x - pad.x, h.y - pad.y) <= pad.radius * DELIVERY.onSlab &&
    Math.abs(h.z - pad.z) <= DELIVERY.onTop
  );
}

/** Where the crate stands on `pad`, written into `out`: said once, for where it is hooked and where it is drawn. */
export function crateOn(pad: Readonly<Pick<Pad, 'x' | 'y' | 'z' | 'yaw' | 'radius'>>, out: Point3): Point3 {
  const r = pad.radius * CRATE_OUT;
  out.x = pad.x + Math.cos(pad.yaw) * r;
  out.y = pad.y + Math.sin(pad.yaw) * r;
  out.z = pad.z;
  return out;
}

/** Whether `h` is in the window over a crate standing at `crate`, to hook it. Said once, for the mission, the starts and the rules to share. */
export function inHook(h: Readonly<Lander>, crate: Readonly<Point3>): boolean {
  const up = h.z - crate.z;
  return Math.hypot(h.x - crate.x, h.y - crate.y) <= HOOK.reach && up >= HOOK.low && up <= HOOK.high;
}

/** What it reads of the crate on the line: where its foot is, whether it is on the ground, and how fast it goes. */
export interface Hung extends Point3 {
  resting: boolean;
  speed: number;
}

/** Whether the crate on the line stands still on `pad`: on the slab, on its top and not the ground beside. */
export function isDown(load: Readonly<Hung>, pad: Readonly<Pad>): boolean {
  return (
    load.resting &&
    load.speed <= SETDOWN.slow &&
    Math.hypot(load.x - pad.x, load.y - pad.y) <= pad.radius * DELIVERY.onSlab &&
    Math.abs(load.z - pad.z) <= DELIVERY.onTop
  );
}

/**
 * Whether `h` is in reach of `person` for boarding: landed, and within `BOARD.reach` across of them. Hovering over them
 * is nothing, however low. Said once, for the mission, the starts and the rules to share.
 */
export function onBoard(h: Readonly<Lander>, person: Readonly<Pick<Board, 'x' | 'y'>>): boolean {
  return h.landed && Math.hypot(h.x - person.x, h.y - person.y) <= BOARD.reach;
}

/** The height of the ground at a point, which the winch's window is measured over. */
export type GroundAt = (x: number, y: number) => number;

/** Ground that is level at the sea, for a mission or a start handed none: a test with no island to stand on. */
const FLAT: GroundAt = () => 0;

/**
 * Whether `h` is in the window of `winch`: its middle within `WINCH.reach` across of the person, and its skids between
 * `WINCH.low` and `WINCH.high` over the ground under the helicopter, not under the person. On the slopes the spots
 * stand on the two are within 2 m of each other, and it is what the rope hangs over, so it is said once, here, for the
 * mission, the starts and the rules to share.
 */
export function inWindow(h: Readonly<Lander>, winch: Readonly<Pick<Winch, 'x' | 'y'>>, groundAt: GroundAt): boolean {
  if (Math.hypot(h.x - winch.x, h.y - winch.y) > WINCH.reach) return false;
  const up = h.z - groundAt(h.x, h.y);
  return up >= WINCH.low && up <= WINCH.high;
}

/**
 * Whether a move of the helicopter's middle from `from` to `to` went through `opening`, a ring or a gate: from behind
 * its face to in front of it, crossing inside it (within a ring's radius of its middle, or within a gate's half width
 * to the side and half height up or down), and no further than a step's flight. It is one rule, said once, so that
 * whatever else passes openings passes them exactly as a mission does.
 */
export function crossed(opening: Ring | Gate, from: Readonly<Point3>, to: Readonly<Point3>): boolean {
  const ax = Math.cos(opening.yaw),
    ay = Math.sin(opening.yaw);
  const before = (from.x - opening.x) * ax + (from.y - opening.y) * ay;
  const now = (to.x - opening.x) * ax + (to.y - opening.y) * ay;
  const moved = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
  if (before >= 0 || now < 0 || moved > RING.jump) return false;
  // where the move crossed the face, across it and up from its middle, and whether that is inside the opening
  const t = before / (before - now);
  const cx = from.x + (to.x - from.x) * t - opening.x,
    cy = from.y + (to.y - from.y) * t - opening.y;
  const across = -cx * ay + cy * ax;
  const up = from.z + (to.z - from.z) * t - opening.z;
  if (opening.kind === 'ring') return Math.hypot(across, up) <= opening.opening;
  return Math.abs(across) <= opening.width / 2 && Math.abs(up) <= opening.height / 2;
}

export class Mission {
  /** The step being done, by its place in the level's list; 0 with nothing going, and never 0 with a level going. */
  next = 0;
  /** How long the parcel has been loading or unloading, or the person winching or boarding: the seconds the helicopter has been landed on the pad it is wanted on, in the window over the person, or landed beside them, which start again if it leaves. */
  loading = 0;
  /** The seconds since the level began, while it is going; 0 with nothing going. */
  time = 0;
  /** The level going, or null with nothing going. */
  private flying: Level | null = null;
  /** Where the step being done wants the helicopter, written in place by `goal`, so reading it each frame makes nothing. */
  private readonly wanted: Point3 = { x: 0, y: 0, z: 0 };
  /** Where the helicopter's middle was at the last step, which a ring is passed by moving from; none until it has been seen. */
  private readonly was: Point3 = { x: 0, y: 0, z: 0 };
  /** Where the helicopter's middle is now, written in place by `through`, so passing an opening makes nothing each step. */
  private readonly here: Point3 = { x: 0, y: 0, z: 0 };
  private seen = false;

  constructor(
    readonly pads: readonly Pad[],
    private readonly events: MissionEvents = {},
    private readonly groundAt: GroundAt = FLAT,
    private readonly fires: FireWatch = NO_FIRES,
  ) {}

  /** The level going, or null when nothing is. */
  get level(): Level | null {
    return this.flying;
  }

  /** The step being done, or undefined with nothing going. */
  get current(): Step | undefined {
    return this.flying?.steps[this.next];
  }

  /** The pad the helicopter is wanted on now, or −1 for a ring, an opening, a person or a fire, and with nothing going. */
  get target(): number {
    const s = this.current;
    return s && 'pad' in s ? s.pad : -1;
  }

  /**
   * Where the step being done wants the helicopter, for the arrow and the pilot: the top of its pad, or the middle of
   * its ring or its opening, or the person's place, or the nearest patch burning of the fire from where the helicopter
   * was last seen; null with nothing going, and with no patch to put out.
   */
  get goal(): Readonly<Point3> | null {
    const s = this.current;
    if (!s || s.kind === 'arrive') return null;
    if (s.kind === 'fire') return this.fires.nearest(s.fire, this.was.x, this.was.y, this.wanted) ? this.wanted : null;
    if (s.kind === 'hook') return crateOn(this.pads[s.pad], this.wanted);
    const at = 'pad' in s ? this.pads[s.pad] : s;
    this.wanted.x = at.x;
    this.wanted.y = at.y;
    this.wanted.z = at.z;
    return this.wanted;
  }

  /** Which ring is wanted, counting from one; 0 where the step is not a ring, and with nothing going. */
  get ringNumber(): number {
    return this.current?.kind === 'ring' ? this.ringsTo(this.next) : 0;
  }

  /** How many rings the level going has; 0 with nothing going. */
  get ringCount(): number {
    return this.flying ? this.ringsTo(this.flying.steps.length - 1) : 0;
  }

  /** Whether a parcel is aboard: one picked up and not yet set down. */
  get carrying(): boolean {
    if (!this.flying) return false;
    let aboard = 0;
    for (let k = 0; k < this.next; k++) {
      const kind = this.flying.steps[k].kind;
      if (kind === 'pickup') aboard++;
      else if (kind === 'drop') aboard--;
    }
    return aboard > 0;
  }

  /** The pad the crate on the line was hooked from, or −1 with none on it: one hooked and not yet set down. Makes nothing. */
  get slungFrom(): number {
    if (!this.flying) return -1;
    let from = -1;
    for (let k = 0; k < this.next; k++) {
      const step = this.flying.steps[k];
      if (step.kind === 'hook') from = step.pad;
      else if (step.kind === 'setdown') from = -1;
    }
    return from;
  }

  /** Whether a crate hangs on the line. */
  get slung(): boolean {
    return this.slungFrom >= 0;
  }

  /**
   * The pad a parcel stands on, as it is drawn: the one waiting to be picked up next, or else the last one delivered;
   * −1 where there is none, and with nothing going.
   */
  get waiting(): number {
    if (!this.flying) return -1;
    const { steps } = this.flying;
    const wanted = this.current;
    if (wanted?.kind === 'pickup' || wanted?.kind === 'hook') return wanted.pad;
    for (let k = this.next - 1; k >= 0; k--) {
      const step = steps[k];
      if (step.kind === 'drop' || step.kind === 'setdown') return step.pad;
    }
    return -1;
  }

  /**
   * `level` made the one going, its first step already done: the clock and the loading at nothing, and told started
   * and then that first step's own event. A level already going is abandoned, and told, first. One whose only step is
   * its first is finished at once.
   */
  begin(level: Level): void {
    this.abandon();
    this.flying = level;
    this.next = 1;
    this.loading = 0;
    this.time = 0;
    this.seen = false;
    this.events.started?.(level.id);
    this.tell(level.steps[0]);
    if (this.next >= level.steps.length) this.finish();
    else this.settle();
  }

  /** Nothing going: told, if a level was. The parcel aboard is put back by there being no level for it to be aboard in. */
  abandon(): void {
    const level = this.flying;
    if (!level) return;
    this.clear();
    this.events.abandoned?.(level.id);
  }

  /** One step of `dt` seconds, with the helicopter where it is now, and what hangs on its line; nothing to do with nothing going. */
  step(dt: number, h: Readonly<Lander>, load?: Readonly<Hung>): void {
    const s = this.current;
    if (!s) return;
    this.time += dt;
    if (s.kind === 'ring' || s.kind === 'gate') {
      if (this.through(s, h)) this.stepDone(s);
      return;
    }
    this.remember(h);
    // a fire is out when none of its patches burns; the arrival that begins it is the starts' to see, and is never a step
    // that is being done
    if (s.kind === 'arrive') return;
    if (s.kind === 'fire') {
      this.settle();
      return;
    }
    // a landing is done as the skids touch the pad, with no wait
    if (s.kind === 'land') {
      if (onPad(h, this.pads[s.pad])) this.stepDone(s);
      return;
    }
    if (!this.inPlace(s, h, load)) {
      this.loading = 0;
      return;
    }
    this.loading += dt;
    if (this.loading < loadFor(s)) return;
    this.loading = 0;
    this.stepDone(s);
  }

  /** Whether the helicopter is where the step `s`, one that is held for a while, is done from, or the crate on its line is. */
  private inPlace(
    s: Exclude<Step, Ring | Gate | ArriveStep | FireStep>,
    h: Readonly<Lander>,
    load?: Readonly<Hung>,
  ): boolean {
    if (s.kind === 'winch') return inWindow(h, s, this.groundAt);
    if (s.kind === 'board') return onBoard(h, s);
    if (s.kind === 'hook') return inHook(h, crateOn(this.pads[s.pad], this.wanted));
    if (s.kind === 'setdown') return load !== undefined && isDown(load, this.pads[s.pad]);
    return onPad(h, this.pads[s.pad]);
  }

  /** The step `s` done: the next wanted, and told; and if it was the last, the level finished. */
  private stepDone(s: Step): void {
    this.next++;
    this.tell(s);
    if (this.next >= this.flying!.steps.length) this.finish();
    else this.settle();
  }

  /**
   * A fire step whose fire has no patch burning is done at once: a level whose fire is out as it begins has nothing to
   * do. Play never comes here, since a fire level is begun by arriving at a patch that burns; it is a guard for a level
   * begun by hand (the test API's `begin`) on a fire already out, and keeps one from going on with nothing to do.
   */
  private settle(): void {
    const s = this.current;
    if (s?.kind === 'fire' && this.fires.burning(s.fire) === 0) this.stepDone(s);
  }

  /** The step `s` told as done, the ring counted as the one just passed. */
  private tell(s: Step): void {
    if (s.kind === 'pickup' || s.kind === 'hook') this.events.loaded?.(s.pad);
    else if (s.kind === 'drop' || s.kind === 'setdown') this.events.delivered?.(s.pad);
    else if (s.kind === 'land') this.events.landed?.(s.pad);
    else if (s.kind === 'winch') this.events.winched?.(this.flying!.id);
    else if (s.kind === 'board') this.events.boarded?.(this.flying!.id);
    else if (s.kind === 'fire') this.events.fireOut?.(s.fire);
    else if (s.kind === 'arrive') return;
    else if (s.kind === 'gate') this.events.through?.(s.label);
    else this.events.passed?.(this.ringsTo(this.next - 1), this.ringCount);
  }

  /** The last step done: the time told while the level is still the one going, so the end can ask which it was, and then nothing going. */
  private finish(): void {
    const seconds = this.time;
    this.events.finished?.(seconds);
    this.clear();
  }

  /** Nothing going, and nothing left over of the level that was. */
  private clear(): void {
    this.flying = null;
    this.next = 0;
    this.loading = 0;
    this.time = 0;
    this.seen = false;
  }

  /** How many of the level's steps up to and including the one at `k` are rings. */
  private ringsTo(k: number): number {
    if (!this.flying) return 0;
    const { steps } = this.flying;
    let n = 0;
    for (let j = 0; j <= k && j < steps.length; j++) if (steps[j].kind === 'ring') n++;
    return n;
  }

  /**
   * Whether the helicopter went through `opening`, a ring or a gate, since the last step: see `crossed`, which is given
   * its middle then and now. Where it is now is remembered either way.
   */
  private through(opening: Ring | Gate, h: Readonly<Lander>): boolean {
    const fresh = !this.seen;
    const now = this.here;
    now.x = h.x;
    now.y = h.y;
    now.z = h.z + HELICOPTER.size.middle;
    const crossing = !fresh && crossed(opening, this.was, now);
    this.remember(h);
    return crossing;
  }

  /** Where the helicopter's middle is now, for the next step to go from. */
  private remember(h: Readonly<Lander>): void {
    this.was.x = h.x;
    this.was.y = h.y;
    this.was.z = h.z + HELICOPTER.size.middle;
    this.seen = true;
  }
}
