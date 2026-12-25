/**
 * A pilot that flies the level as a careful player would: up clear of the
 * highest ground between it and the pad that is wanted, turned toward it,
 * across at speed, braked to arrive slowly over it, down onto it, and still
 * while the parcel loads. With a level going it flies that level; with nothing
 * going, and a level told to it by name, it flies from wherever it is to that
 * level's start, doing its first step as if it were the level's own, and then
 * on through the level. It reads only what a player can see (where the
 * helicopter is, and the pad or the opening that is wanted) and asks only for
 * what a player can ask for, through the same `Controls`. It draws on no
 * chance and keeps no memory beyond the game's and the level it was told, so
 * the same game flown by it is flown the same way twice.
 *
 * With nothing going and no level told to it, it can be told a structure by name, and flies through its opening, from
 * whichever side is nearer, and then stands still: the play-through collects the structures by it.
 *
 * A level that begins with a person to winch up (the climber on the ledge, the sailor in the boat) is flown to as a pad
 * is, over the treetops, and the helicopter is brought down over the person to the middle of the winch's window and held
 * still there, never landed, until the winch has run; then it is flown home as any level is. A level that begins with a
 * person to board (the walker in the wood) is flown to a place a few metres from them on level ground, as a pad is, and
 * landed there, within the boarding's reach and not on them, and held still until they are aboard.
 *
 * A crate that is to be slung is hovered low over until it is hooked, and flown to its pad braking gently, or it would arrive swinging; there the helicopter is
 * brought down and held where the crate stands on the pad with its line slack, until it is let go.
 *
 * With nothing going, and no structure to collect, it can be told a package by name, and flies to it as it flies to a
 * pad, over the treetops, and comes straight down onto the clearing's middle: the play-through finds the packages by it.
 *
 * A fire level is flown by the tank, with the bucket put out for it. With the tank empty, it flies to the nearer end of
 * the fire's run, comes down to the hover over the water there and holds still until the bucket has filled, and climbs
 * away along the run's line; with it full, it flies through the middle of the patches that burn at the drop's height, so
 * that the water, which starts over the first patch it reaches, sweeps the most of them, and flies on straight until the
 * pour is over; then round again, if it must, until the fire is out. It chooses which end to dip at once and keeps to it
 * until the tank is full, so the nearer end changing as it passes the middle does not turn it round.
 *
 * The gates play the game through it: the pace of a level, the same game
 * twice, nothing kept for ever over a long play, and the play-through in the
 * page. Without it none of them has anything to time or watch.
 */
import type { Collectible, PackagePlace } from './arena';
import type { Game } from './game';
import { HELICOPTER, HOVER_LIFT, HOVER_OVER_WATER, type Controls } from './helicopter';
import {
  HOOK_MIDDLE,
  RING,
  WINCH_MIDDLE,
  crateOn,
  onBoard,
  onPad,
  type Gate,
  type Level,
  type Point3,
  type Ring,
} from './mission';
import type { Fire } from './fire';

/** How it flies. Distances are world units, speeds a second. */
export const PILOT = {
  /** How far over the highest ground on its way it cruises, and over the pad it comes to, before it comes down. */
  clear: 18,
  /** How many points along its way it looks at the ground over, to find the highest. */
  look: 24,
  /** The heading it must be within of the pad, in radians, before it pushes forward; and how hard it turns toward it. */
  aimed: 0.35,
  steer: 2.5,
  /**
   * How it comes in: the speed it may have at a distance is what braking at `brake` would shed by the pad. It is well
   * under what the helicopter brakes at, since its tilt takes a moment to come round.
   */
  brake: 7,
  /** With a crate on its line: how hard, and how high over the pad it holds, with the crate standing on it and the line slack. */
  gentle: 3,
  lower: 4,
  /** How near the pad's middle it must be, and how slow, to come down onto it. */
  over: 2.5,
  slow: 1.5,
  /** How hard it holds a height: lift for each unit it is off it, about the lift that holds still. */
  hold: 0.25,
  /**
   * How it flies a ring: onto its axis this far before it, at its height, where it is wide of it; on past it once within
   * `line` of its face; through at `through`, as fast as leaves it room to bank round to the next; and beside a ring it
   * has missed, this far out past its rim before it goes round behind it again.
   */
  lead: 25,
  line: 2,
  through: 13,
  beside: 18,
  /** How fast it comes to the ring's axis from wide of it, to turn onto it. */
  corner: 8,
  /** How wide a cone behind a ring, about its axis, it flies straight at the ring's middle from: a tan of 45 degrees. */
  cone: 1,
  /**
   * How wide a cone it flies a structure's opening from, in place of `cone`: a gap in a gorge cannot be come at across
   * its walls, which the wide cone flies it from, so it goes first to the opening's axis and comes along it.
   */
  structureCone: 0.2,
  /** How near in front of a ring's face it goes straight out sideways first. */
  near: 10,
  /** How near its rotor may come to a block on its way before it goes round or over. */
  margin: 3,
  /** With a way to go it is never lower than this over the ground: down there it may hardly tilt, and it is its tilt that takes it anywhere. */
  room: 1.5,
};

/**
 * How it fights a fire. The bucket is out within `wet` of the run's nearer end with the tank empty, and within `far` of the
 * fire with it full, and in between it is stowed, so that it does not begin another fire's level as it passes. To dip: it comes on to the place `in` metres inside the run's near end, at the hover over the
 * water, gliding down a slope of `slope`, so that it is stopped over water and not over the shore, which the very end of
 * a run may be; it leaves along the run at `speed` across the water, climbing, `lead` ahead of where it is on the line, and
 * has done with the run once it is `out` over the ground. To drop: the skids `drop` over the ground, inside the drop's window
 * and, with the bucket's line under them, clear of the crowns by `crown`, within `far` of the middle of the fire, at `through` across the
 * ground as it comes in, and down a slope of `slope` from `dive` short of it, so that the height is reached before the
 * first patch, which is up to a fire's radius short of the middle; the way there is made `above` the crowns, and a look ahead
 * of `ahead` is taken in `samples` steps with `gate` to spare; at the middle of a fire in pieces, with no water fallen, it is
 * within `close` of it and goes for the nearest patch that burns instead. `grip` and `settle` are how hard it holds a height.
 */
export const FIGHT = {
  in: 10,
  wet: 100,
  close: 8,
  speed: 10,
  lead: 20,
  out: 22,
  ahead: 8,
  drop: 30,
  far: 80,
  through: 16,
  dive: 3,
  slope: 0.6,
  above: 9,
  gate: 8,
  samples: 8,
  crown: 4,
  grip: 0.5,
  settle: 0.05,
};
/** A run to dip at, from its near end (sx, sy) along the unit vector (ux, uy) for `length`. */
interface RunLine {
  sx: number;
  sy: number;
  ux: number;
  uy: number;
  length: number;
}

export class Autopilot {
  /** The controls it asks for, written in place each step. */
  private readonly controls: Controls = { forward: 0, turn: 0, lift: 0 };

  /** The level it is told to do while nothing is going, found once when it is told so that driving makes nothing. */
  private told: Level | null = null;

  /** The opening of the structure it is told to collect, from the side it flies it from, chosen when it first drives and then kept; null for none. */
  private flying: Gate | null = null;
  /** The structure it is told to collect while nothing else is asked of it, found once when it is told; null for none. */
  private collecting: Collectible | null = null;
  /** The package it is told to land by while nothing else is asked of it, found once when it is told; null for none. */
  private seeking: PackagePlace | null = null;
  /**
   * Which end of the run it dips at: 1 for the run's first end, −1 for its last, 0 for none chosen yet; and which run
   * that is, so a different fire's is chosen afresh. Kept until the tank is full and it has climbed away.
   */
  private skimming = 0;
  private skimRun: Fire['place']['run'] | null = null;
  /** The patch it is flying to drop on, written in place when it is chosen, and whether one is chosen. */
  private readonly patch: Point3 = { x: 0, y: 0, z: 0 };
  private aimed = false;
  /** Whether it has flown through the middle with no water fallen, and is going for the nearest patch that burns instead. */
  private homing = false;
  /** The run it dips at, from its near end along its line, and the place it flies to: written in place each step. */
  private readonly line: RunLine = { sx: 0, sy: 0, ux: 0, uy: 0, length: 0 };
  private readonly approach: Point3 = { x: 0, y: 0, z: 0 };
  /** Where the crate it is to hook stands, written in place each step. */
  private readonly crate: Point3 = { x: 0, y: 0, z: 0 };
  /** Where it lands beside the person it is to board, written in place each step. */
  private readonly beside: Point3 = { x: 0, y: 0, z: 0 };
  /** Each collectible's opening and the same turned about, built once, so that choosing a side makes nothing. */
  private readonly sides: { id: string; ahead: Gate; behind: Gate }[];

  constructor(readonly game: Game) {
    const { collectibles } = game.collection;
    this.sides = collectibles.map(({ id, opening }) => ({
      id,
      ahead: opening,
      behind: { ...opening, yaw: opening.yaw + Math.PI },
    }));
  }

  /** The id of the structure it will fly through while nothing else is asked of it, or null for none; an id the game does not have is refused. */
  get collect(): string | null {
    return this.collecting?.id ?? null;
  }

  set collect(id: string | null) {
    this.flying = null;
    if (id === null) {
      this.collecting = null;
      return;
    }
    const found = this.game.collection.collectibles.find((c) => c.id === id);
    if (!found) throw new Error(`no such structure: ${id}`);
    this.collecting = found;
  }

  /** The id of the package it will go and land by while nothing else is asked of it, or null for none; an id the game does not have is refused. */
  get find(): string | null {
    return this.seeking?.id ?? null;
  }

  set find(id: string | null) {
    if (id === null) {
      this.seeking = null;
      return;
    }
    const place = this.game.finds.places.find((p) => p.id === id);
    if (!place) throw new Error(`no such package: ${id}`);
    this.seeking = place;
  }

  /** The name of the level it will fly to and do while nothing is going, or null for none; a name the game does not have is refused. */
  get wanted(): string | null {
    return this.told?.id ?? null;
  }

  set wanted(id: string | null) {
    if (id === null) {
      this.told = null;
      return;
    }
    const level = this.game.levels.find((l) => l.id === id);
    if (!level) throw new Error(`no such level: ${id}`);
    this.told = level;
    this.skimming = 0;
    this.aimed = false;
    this.homing = false;
  }

  /** One step of the game, flown by it. */
  step(dt: number): void {
    this.game.step(dt, this.drive());
  }

  /**
   * What it would ask for now, from where the helicopter is and the step that is wanted: the step of the level going, or
   * with nothing going the first step of the level it is told, which is flown as the level's own. Nothing is made.
   */
  drive(): Controls {
    const c = this.controls;
    const { mission, helicopter: h, island, starts } = this.game;
    c.forward = 0;
    c.turn = 0;
    c.lift = 0;
    const step = mission.current ?? this.told?.steps[0];
    if (!step) {
      // a structure first, which is quick, and then a package; each only while it is not yet done
      if (this.collecting && !this.game.collection.has(this.collecting.id)) {
        this.game.setBucket(false);
        return this.collectStructure();
      }
      if (this.seeking && !this.game.finds.has(this.seeking.id)) {
        this.game.setBucket(false);
        return this.flyTo(this.seeking, true);
      }
      return c;
    }
    // a fire: the tank filled and emptied on it, round and round until it is out
    if (step.kind === 'arrive' || step.kind === 'fire') return this.fightFire(this.game.fire(step.fire));
    // anything else is flown with the bucket stowed, which a fire left behind may have left out: out, it would begin the
    // level of any fire it flew by
    this.game.setBucket(false);
    if (step.kind === 'ring' || step.kind === 'gate') return this.through(step);
    // a person: flown to over the treetops, and held in the middle of the window over them while the winch runs; never
    // landed, which is too low for it
    if (step.kind === 'winch') return this.flyTo(step, true, WINCH_MIDDLE);
    // a person to board: landed a few metres from them, within reach, and held still while they climb aboard
    if (step.kind === 'board')
      return onBoard(h, step) ? c : this.flyTo(this.game.landingBeside(step, this.beside), true);
    const pad = island.pads[step.pad];
    // a crate: hovered low over to hook it, and let down onto its pad by holding low enough over it for the crate to stand
    if (step.kind === 'hook') return this.flyTo(crateOn(pad, this.crate), false, HOOK_MIDDLE);
    if (step.kind === 'setdown') return this.flyTo(pad, false, PILOT.lower);
    // on the pad that is wanted: still, while the parcel loads; unless a level has just ended on it, which loads
    // nothing until the helicopter has lifted off, so up it goes, and comes down on it again
    if (onPad(h, pad)) {
      if (!mission.level && starts.blocked === step.pad) c.lift = 1;
      return c;
    }

    return this.flyTo(pad, false);
  }

  /**
   * To a place and down onto it: up to its cruise, turned toward it, across at speed, braked to arrive slowly over it, and
   * straight down once it is over it and all but stopped. A pad is flown to over the highest ground on the way; a package,
   * which lies in a wood, over the treetops too, since a crown is no ground it can fly through. With `holdAt`, a height
   * over the ground, it comes down to that and holds there, still, in place of landing: a person is winched up from it. With `glide` as well, it comes down a slope of that much toward the height it holds at,
   * and not at the end of the way.
   */
  private flyTo(to: { x: number; y: number; z: number }, overTrees: boolean, holdAt?: number, glide = 0): Controls {
    const c = this.controls;
    const { helicopter: h } = this.game;
    let dx = to.x - h.x,
      dy = to.y - h.y;
    const far = Math.hypot(dx, dy);
    let cruise = this.cruise(to.x, to.y, to.z);
    if (overTrees) cruise = Math.min(HELICOPTER.ceiling, Math.max(cruise, this.treetops(to.x, to.y) + PILOT.clear / 2));
    // gliding in: down a slope toward the height it is to arrive at, as far as the way ahead leaves room, and not held up
    // at a cruise over ground that is behind it
    if (glide > 0 && holdAt !== undefined) {
      const profile = to.z + holdAt + Math.max(0, far - PILOT.over) * glide;
      cruise = Math.max(
        Math.min(cruise, profile),
        this.highestAhead(dx / (far || 1), dy / (far || 1), FIGHT.ahead * 8) + PILOT.clear / 2,
      );
    }
    // round a tower or over the deck, where one is in the way
    if (this.detour(null, to.x, to.y, cruise)) {
      dx = this.via.x - h.x;
      dy = this.via.y - h.y;
      cruise = this.via.z;
    }
    if (far < PILOT.over && h.speed < PILOT.slow) {
      if (holdAt === undefined) {
        // over it and all but stopped: straight down onto it
        c.lift = -1;
        return c;
      }
      // over it and all but stopped: down to the height asked and held there, over the ground under the helicopter
      const want = this.game.island.ground.heightAt(h.x, h.y) + holdAt;
      c.lift = clamp(HOVER_LIFT + (want - h.z) * PILOT.hold, -1, 1);
      return c;
    }

    const heading = Math.atan2(dy, dx);
    const off = wrap(heading - h.yaw);
    c.turn = clamp(off * PILOT.steer, -1, 1);
    // the speed it may have here, to shed by the place; ahead of that, brake
    const along = h.vx * Math.cos(h.yaw) + h.vy * Math.sin(h.yaw);
    const brake = h.loaded ? PILOT.gentle : PILOT.brake;
    const allowed = Math.min(HELICOPTER.maxSpeed, Math.sqrt(2 * brake * Math.max(0, far - PILOT.over / 2)));
    const high = h.z > cruise - PILOT.clear / 2;
    if (Math.abs(off) < PILOT.aimed && high) c.forward = clamp((allowed - along) / 4, -1, 1);
    else if (along > 1) c.forward = -1;
    // up to its cruise and held there, and never lower while it has a way to go; and off the ground first, which it
    // cannot move across: a detour that holds the height it is at, as the way out from under a deck does, asks for
    // no climb, and a helicopter that had settled on the ground there would sit pressing forward for ever
    c.lift = this.tooLow() ? 1 : clamp(HOVER_LIFT + (cruise - h.z) * PILOT.hold, -1, 1);
    return c;
  }

  /**
   * A fire: with the tank full, through the middle of the patches that burn at the drop's height; flown on straight while
   * the water pours; with the tank empty, to dip the bucket at the fire's run until it is full. Nothing with none burning,
   * which is a fire out that has not yet been lit again.
   */
  private fightFire(fire: Fire): Controls {
    const c = this.controls;
    const { tank, helicopter: h } = this.game;
    if (fire.burning === 0) return c;
    // the water falling: on, along the way it came and at the height it dropped from, since turning for the lake now
    // would sweep the pour back over what it has put out, and a drop is a sweep
    if (this.game.pour > 0) return this.pourOn();
    // the bucket out where it is wanted, which is what fills it and what a drop falls from, and in on the way between: a
    // bucket out within a minute's flight of any fire begins that fire's level, and the way from home to the far fire is
    // over the middle one
    this.game.setBucket(this.bucketWanted(fire));
    if (tank.full) {
      // off the water first, along the line of the run, until it is up and well clear of the run's end
      if (this.skimming !== 0 && this.climbOut(fire)) return c;
      this.skimming = 0;
      // where it is to fly through, kept once chosen: chosen afresh each step it would run on ahead of itself, as the
      // middle moves. The middle of the patches that burn, flown at in a line from where it is, so the pour, which
      // starts over the first patch it reaches, sweeps the most of the fire
      if (!this.aimed)
        this.aimed = this.homing ? fire.nearestBurning(h.x, h.y, this.patch) : fire.burningMiddle(this.patch);
      // at the middle with the water not fallen, which is the middle of a fire in pieces, with no patch within the drop's
      // reach of it: on to the nearest patch that burns, as a pilot who has missed comes round for the flames
      else if (!this.homing && Math.hypot(this.patch.x - h.x, this.patch.y - h.y) < FIGHT.close) {
        this.homing = true;
        this.aimed = false;
      }
      if (this.aimed) this.dropOn(this.patch);
      return c;
    }
    this.aimed = false;
    this.homing = false;
    return this.dip(fire);
  }

  /**
   * Whether the bucket is wanted out: with the tank empty, within `FIGHT.wet` of the near end of the fire's run, to dip;
   * with it full, within `FIGHT.far` of the fire, to drop. Makes nothing.
   */
  private bucketWanted(fire: Fire): boolean {
    const h = this.game.helicopter;
    const { x, y, run } = fire.place;
    if (this.game.tank.full) return Math.hypot(h.x - x, h.y - y) <= FIGHT.far;
    return (
      Math.min(Math.hypot(h.x - run.from.x, h.y - run.from.y), Math.hypot(h.x - run.to.x, h.y - run.to.y)) <= FIGHT.wet
    );
  }

  /** Flown straight on at the speed it came in, holding the height it is at, while the water pours. */
  private pourOn(): Controls {
    const c = this.controls;
    const h = this.game.helicopter;
    const along = h.vx * Math.cos(h.yaw) + h.vy * Math.sin(h.yaw);
    c.forward = clamp((FIGHT.through - along) / 4, -1, 1);
    c.lift = this.hold(h.z);
    return c;
  }

  /** The run's near end and its direction, from where it is, chosen once. The run's end it starts from, and its unit vector. */
  private runOf(fire: Fire): Readonly<RunLine> {
    const { run } = fire.place;
    const h = this.game.helicopter;
    if (this.skimRun !== run || this.skimming === 0) {
      this.skimRun = run;
      const toFrom = Math.hypot(h.x - run.from.x, h.y - run.from.y);
      const toTo = Math.hypot(h.x - run.to.x, h.y - run.to.y);
      this.skimming = toFrom <= toTo ? 1 : -1;
    }
    const s = this.skimming > 0 ? run.from : run.to;
    const e = this.skimming > 0 ? run.to : run.from;
    const length = Math.hypot(e.x - s.x, e.y - s.y);
    const r = this.line;
    r.sx = s.x;
    r.sy = s.y;
    r.ux = (e.x - s.x) / length;
    r.uy = (e.y - s.y) / length;
    r.length = length;
    return r;
  }

  /**
   * Dipping at the run: to the place `FIGHT.in` inside its near end, over the water, and down to the hover there to hold
   * still while the bucket fills. It comes on over the highest ground on its way, gliding down to the hover so that it is over the water as it
   * reaches the end; once there and all but stopped it holds the hover height over the water under it.
   */
  private dip(fire: Fire): Controls {
    const { sx, sy, ux, uy } = this.runOf(fire);
    const to = this.approach;
    to.x = sx + ux * FIGHT.in;
    to.y = sy + uy * FIGHT.in;
    to.z = fire.place.run.z;
    return this.flyTo(to, true, HOVER_OVER_WATER, FIGHT.slope);
  }

  /**
   * Off the water along the line of the run it dipped at, climbing; whether it is still doing so. Done once it is `out` over
   * the ground, or has left the run's end behind.
   */
  private climbOut(fire: Fire): boolean {
    const c = this.controls;
    const h = this.game.helicopter;
    const { sx, sy, ux, uy, length } = this.runOf(fire);
    const along = (h.x - sx) * ux + (h.y - sy) * uy;
    // done once it is over the crowns and any bank at the run's end, which is as far along the line as it need go
    if (h.height > FIGHT.out || along > length + FIGHT.lead) return false;
    const aim = Math.atan2(sy + uy * (along + FIGHT.lead) - h.y, sx + ux * (along + FIGHT.lead) - h.x);
    c.turn = clamp(wrap(aim - h.yaw) * PILOT.steer, -1, 1);
    const ahead = h.vx * Math.cos(h.yaw) + h.vy * Math.sin(h.yaw);
    c.forward = clamp((FIGHT.speed - ahead) / 4, -1, 1);
    c.lift = 1;
    return true;
  }

  /**
   * To the middle of the fire, and through it at the drop's height, and on: it does not stop, since the water falls as
   * it passes. Far off, high over the crowns and the ground on the way and turned toward it; within `far`, coming down a
   * slope that has it at the skids `drop` over the ground under it by `dive` short of the middle, which is before the
   * first patch, so that the water starts over the fire's edge nearest it and pours as it crosses.
   */
  private dropOn(patch: Readonly<Point3>): Controls {
    const c = this.controls;
    const { helicopter: h, island, canopy } = this.game;
    let dx = patch.x - h.x,
      dy = patch.y - h.y;
    const far = Math.hypot(dx, dy);
    let want: number;
    if (far > FIGHT.far) {
      want = Math.min(
        HELICOPTER.ceiling,
        Math.max(this.cruise(patch.x, patch.y, patch.z), this.treetops(patch.x, patch.y) + FIGHT.above),
      );
      if (this.detour(null, patch.x, patch.y, want)) {
        dx = this.via.x - h.x;
        dy = this.via.y - h.y;
        want = this.via.z;
      }
    } else {
      const ux = dx / (far || 1),
        uy = dy / (far || 1);
      const g = island.ground;
      const ground = Math.max(g.heightAt(h.x, h.y), g.heightAt(h.x + ux * FIGHT.ahead, h.y + uy * FIGHT.ahead));
      // the crowns here, and a little ahead, which it keeps over as it goes in
      const crown = Math.max(
        canopy.heightAt(h.x, h.y),
        canopy.heightAt(h.x + ux * FIGHT.ahead, h.y + uy * FIGHT.ahead),
      );
      want = Math.max(ground + FIGHT.drop + Math.max(0, far - FIGHT.dive) * FIGHT.slope, crown + FIGHT.crown);
    }
    const heading = Math.atan2(dy, dx);
    const off = wrap(heading - h.yaw);
    c.turn = clamp(off * PILOT.steer, -1, 1);
    const along = h.vx * Math.cos(h.yaw) + h.vy * Math.sin(h.yaw);
    // clear of the ground and the crowns for the next stretch before it goes on, when it is far, since it climbs as it goes;
    // and in, aimed, when it is near
    const ready =
      far <= FIGHT.far || h.z > this.highestAhead(dx / (far || 1), dy / (far || 1), FIGHT.ahead * 8) + FIGHT.gate;
    const speed = far > FIGHT.far ? HELICOPTER.maxSpeed : FIGHT.through;
    if (Math.abs(off) < PILOT.aimed && ready) c.forward = clamp((speed - along) / 4, -1, 1);
    else if (along > 1) c.forward = -1;
    c.lift = this.tooLow() ? 1 : this.hold(want);
    return c;
  }

  /** Whether it is on the ground, or so near it that it may hardly tilt, and must climb to go anywhere; over water its hover is room enough. */
  private tooLow(): boolean {
    const h = this.game.helicopter;
    return !h.overWater && h.height < PILOT.room;
  }

  /** The top of the highest ground or crown on the way of `dist` from here along the unit vector (ux, uy). Makes nothing. */
  private highestAhead(ux: number, uy: number, dist: number): number {
    const { helicopter: h, island, canopy } = this.game;
    let top = -Infinity;
    for (let k = 0; k <= FIGHT.samples; k++) {
      const x = h.x + (ux * dist * k) / FIGHT.samples,
        y = h.y + (uy * dist * k) / FIGHT.samples;
      top = Math.max(top, island.ground.heightAt(x, y), canopy.heightAt(x, y));
    }
    return top;
  }

  /**
   * The lift that brings the skids to `want` and holds them there, tighter than the way it holds a cruise: a metre over
   * the water has a window of a metre and a half, and the climb it asks for is eased by the climb it already has.
   */
  private hold(want: number): number {
    const h = this.game.helicopter;
    return clamp(HOVER_LIFT + (want - h.z) * FIGHT.grip - h.vz * FIGHT.settle, -1, 1);
  }

  /** The top of the highest crown on the straight way from here to (x, y), or −Infinity over no wood. Makes nothing. */
  private treetops(x: number, y: number): number {
    const { helicopter: h, canopy } = this.game;
    let top = -Infinity;
    for (let k = 0; k <= PILOT.look; k++) {
      const t = k / PILOT.look;
      top = Math.max(top, canopy.heightAt(h.x + (x - h.x) * t, h.y + (y - h.y) * t));
    }
    return top;
  }

  /**
   * The structure it is told to collect: through its opening from the side it is nearer, chosen once and kept, so it
   * never turns back at the plane; and nothing once it is collected.
   */
  private collectStructure(): Controls {
    const c = this.collecting!;
    if (this.game.collection.has(c.id)) return this.controls;
    if (!this.flying) {
      const { ahead, behind } = this.sides.find((s) => s.id === c.id)!;
      const h = this.game.helicopter;
      // behind the opening as it faces is where a helicopter on its negative side is
      this.flying = (h.x - ahead.x) * Math.cos(ahead.yaw) + (h.y - ahead.y) * Math.sin(ahead.yaw) < 0 ? ahead : behind;
    }
    return this.through(this.flying, PILOT.structureCone);
  }

  /**
   * A ring: from anywhere behind it within the cone of `cone` about its axis, straight at its middle, which a straight
   * line through crosses at the middle; wider than that, to the point on its axis `lead` before it first. From in front
   * of it, round its rim to just behind it, going straight out sideways first if it is near its face, so it never flies
   * into the tube; and from far off, high enough over the ground on its way, as to a pad. Another ring in the way is
   * gone round, as `detour` says.
   */
  private through(r: Ring | Gate, cone: number = PILOT.cone): Controls {
    const c = this.controls;
    const h = this.game.helicopter;
    const ax = Math.cos(r.yaw),
      ay = Math.sin(r.yaw);
    const dx = h.x - r.x,
      dy = h.y - r.y;
    const along = dx * ax + dy * ay;
    const across = -dx * ay + dy * ax;
    const side = across < 0 ? -1 : 1;
    const wide = (r.kind === 'ring' ? r.opening : r.width / 2) + PILOT.beside;
    let to: number, off: number;
    let speed: number = PILOT.through;
    if (along < 0 && Math.abs(across) < -along * cone) {
      // behind it, within the cone: at its middle, and once at its face, on past it
      to = along > -PILOT.line ? PILOT.lead : 0;
      off = 0;
    } else if (along < 0) {
      // behind it, but wide of it: to its axis, before it
      to = -PILOT.lead;
      off = 0;
      // as fast as leaves it, braked, no more than `corner` by there: it turns onto the axis there, and too fast for the
      // turn it swung across it and round again for ever
      const left = Math.hypot(r.x + to * ax - h.x, r.y + to * ay - h.y);
      speed = Math.min(HELICOPTER.maxSpeed, Math.sqrt(PILOT.corner ** 2 + 2 * PILOT.brake * left));
    } else if (along < PILOT.near && Math.abs(across) < wide) {
      // just in front of it: straight out sideways past its rim, before anything else
      to = Math.max(along, 5);
      off = side * wide;
    } else {
      // further in front of it, or out past its rim: to just behind it beside its rim, which a straight line from
      // here passes clear of its opening
      to = -5;
      off = side * wide;
    }
    let tx = r.x + to * ax - off * ay,
      ty = r.y + to * ay + off * ax;
    // the ring's height when near it; from further off, high enough over the ground on the way there too
    const height = r.z - HELICOPTER.size.middle;
    // down to an opening's height from further off than a ring's, so it is level before it is under anything
    const far = Math.hypot(r.x - h.x, r.y - h.y) > PILOT.lead * (r.kind === 'gate' ? 3 : 2);
    let want = far ? Math.max(height, this.cruise(tx, ty, -Infinity)) : height;
    if (this.detour(r, tx, ty, want)) ({ x: tx, y: ty, z: want } = this.via);
    const heading = Math.atan2(ty - h.y, tx - h.x);
    const turn = wrap(heading - h.yaw);
    c.turn = clamp(turn * PILOT.steer, -1, 1);
    const ahead = h.vx * Math.cos(h.yaw) + h.vy * Math.sin(h.yaw);
    // at its height before it goes on, and only on along the way it is pointing
    if (Math.abs(turn) < PILOT.aimed && h.z > want - 6) c.forward = clamp((speed - ahead) / 4, -1, 1);
    else if (ahead > 1) c.forward = -1;
    // off the ground first, which it cannot turn on
    c.lift = this.tooLow() ? 1 : clamp(HOVER_LIFT + (want - h.z) * PILOT.hold, -1, 1);
    return c;
  }

  /**
   * Whether something is in the way to (tx, ty) at the height `want`, and if so where to go instead and how high,
   * written into `via`. A ring that is solid now (those of the level going, and every start ring) other than `wanted`: caught in it, inside its opening or under, over or beside it within
   * its tube's reach, out along its axis the side the goal is, holding its height so as not to climb or sink into it;
   * and where the way would cross its face near enough its opening for the rotor to touch, past its rim instead, on the
   * side the way was nearer. A block: a low one, as the deck is, gone over, unless what is wanted is under it, and from
   * under it, out across it first; a tall one, as a tower is, gone round, on the side the way passes it.
   */
  private detour(wanted: Ring | Gate | null, tx: number, ty: number, want: number): boolean {
    const h = this.game.helicopter;
    const { middle, rotorRadius } = HELICOPTER.size;
    for (const o of this.game.solids.rings) {
      if (o === wanted) continue;
      const ax = Math.cos(o.yaw),
        ay = Math.sin(o.yaw);
      const from = (h.x - o.x) * ax + (h.y - o.y) * ay;
      const goal = (tx - o.x) * ax + (ty - o.y) * ay;
      const fromAcross = -(h.x - o.x) * ay + (h.y - o.y) * ax;
      const fromUp = h.z + middle - o.z;
      const reach = o.opening + RING.tube + rotorRadius;
      // anywhere under it counts, since what is under it would climb into it
      if (Math.abs(from) < rotorRadius + RING.tube && Math.abs(fromAcross) < reach && fromUp < reach) {
        const way = goal < 0 ? -1 : 1;
        this.via.x = o.x + ax * way * PILOT.lead;
        this.via.y = o.y + ay * way * PILOT.lead;
        this.via.z = h.z;
        return true;
      }
      if (from < 0 === goal < 0) continue;
      const t = from / (from - goal);
      const across = fromAcross + (-(tx - o.x) * ay + (ty - o.y) * ax - fromAcross) * t;
      const up = fromUp + (want - h.z) * t;
      if (Math.hypot(across, up) > o.opening + RING.tube + rotorRadius + 2) continue;
      const side = across < 0 ? -1 : 1;
      this.via.x = o.x - ay * side * (o.opening + PILOT.beside);
      this.via.y = o.y + ax * side * (o.opening + PILOT.beside);
      this.via.z = want;
      return true;
    }
    const { solids } = this.game;
    for (const block of solids.blocks) {
      // the way there, sampled from where it is, against the block: whether the rotor would come within the margin of it
      let near = false;
      for (let k = 0; k <= PILOT.look && !near; k++) {
        const t = k / PILOT.look;
        const z = h.z + (want - h.z) * t;
        near = solids.gapTo(block, h.x + (tx - h.x) * t, h.y + (ty - h.y) * t, z) < PILOT.margin;
      }
      if (!near) continue;
      if (block.height < block.length) {
        // low and wide: over it, unless what is wanted is under it; and from under it, out at the height it is first,
        // climbing only once the rotor is clear of it
        if (want + middle + rotorRadius < block.z) continue;
        if (h.z + middle + rotorRadius < block.z + PILOT.margin) {
          // straight out across it, on the side the goal is, so it passes nothing standing under it
          const c = Math.cos(block.yaw),
            s = Math.sin(block.yaw);
          const along = (h.x - block.x) * c + (h.y - block.y) * s;
          const side = -(tx - block.x) * s + (ty - block.y) * c < 0 ? -1 : 1;
          const out = side * (block.width / 2 + rotorRadius + PILOT.margin + 4);
          this.via.x = block.x + along * c - out * s;
          this.via.y = block.y + along * s + out * c;
          this.via.z = Math.min(want, h.z);
          return true;
        }
        this.via.x = tx;
        this.via.y = ty;
        this.via.z = Math.max(want, block.z + block.height + rotorRadius + PILOT.margin - middle);
        return true;
      }
      // tall: round it, beside its middle on the side the way passes, by its half diagonal and the rotor and a margin
      const dx = tx - h.x,
        dy = ty - h.y;
      const length = Math.hypot(dx, dy) || 1;
      const cross = (dx * (block.y - h.y) - dy * (block.x - h.x)) / length;
      const side = cross > 0 ? -1 : 1;
      const out = Math.hypot(block.length, block.width) / 2 + rotorRadius + PILOT.margin + 4;
      this.via.x = block.x + (-dy / length) * side * out;
      this.via.y = block.y + (dx / length) * side * out;
      this.via.z = want;
      return true;
    }
    return false;
  }

  /** Where `detour` sends it instead, and how high, written in place. */
  private readonly via = { x: 0, y: 0, z: 0 };

  /** How high to cruise to the pad at (x, y, z): over the highest ground between here and it, and over the pad. */
  private cruise(x: number, y: number, z: number): number {
    const { helicopter: h, island } = this.game;
    let top = z;
    for (let k = 0; k <= PILOT.look; k++) {
      const t = k / PILOT.look;
      top = Math.max(top, island.ground.heightAt(h.x + (x - h.x) * t, h.y + (y - h.y) * t));
    }
    return Math.min(HELICOPTER.ceiling, top + PILOT.clear);
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** An angle wrapped into (−π, π]. */
function wrap(a: number): number {
  return a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));
}
