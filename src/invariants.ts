/**
 * What must always be true of the game, however it has been played: the
 * rules that, broken, are a bug whatever the feature was.
 *
 * The helicopter is made of numbers, inside the world's edge and between
 * the ground it stands on and the ceiling, never faster, steeper or more
 * banked than it is built to be, never sinking through the ground it
 * stands on, and at speed in open air never slipping: it goes the way it faces. The ground it says it stands on is the ground under it. The
 * clock only runs forward. With nothing going the mission reads as nothing;
 * a level going is at one of its steps past the first, and nothing starts
 * while it is. A best time is a time, and never slower than the level was
 * just done in. The helicopter is never inside anything solid, never landed over water, and never lower over it than the
 * hover. The tank fills only with the bucket out and its bottom in open water, and each fire's patches are in a state it knows, counted right, and a fire that is not going is not left off
 * its start for longer than it waits to be lit again. A pour is a time from nothing to the length of one, and runs only
 * with the tank empty; a fire level going is past its arrival. The crate on its line is over the ground, on a line no longer than it is, and there only while
 * its level has it so.
 *
 * Checked by the fuzzer after everything it does, and by the unit tests.
 * Each broken rule is a line saying what and where.
 */
import type { CanopyKind } from './canopy';
import { CHASE, type ChaseCamera } from './chase';
import { washAt, type Wash } from './downwash';
import type { Game } from './game';
import { RADAR } from './finds';
import { EMBERS, FIRE, PATCH } from './fire';
import { bucketAt, bucketInWater } from './bucket';
import { HELICOPTER, HOVER_OVER_WATER, type Controls } from './helicopter';
import { TREE_STRIDE } from './island';
import { LOAD } from './load';
import { BOARD, crateOn, fireOf, inHook, inWindow, isDown, loadFor, onBoard, onPad, RING, type Step } from './mission';
import { SWAY, type Sway } from './sway';
import { DROP, NO_WATER, SCOOP } from './water';

/** How far past a limit a number may be before it is a broken rule: the sums are floating point. */
const TOLERANCE = 1e-9;

/**
 * How far off the middle of the view the helicopter's middle may be, in degrees: more than the camera lets it be
 * (`CHASE.inView`), and less than the narrowest screen sees to either side, a tall phone's sixteen and a half.
 */
const IN_VIEW = 15;

/**
 * How far from the helicopter the camera may be across the ground: a fifth more than all it falls back by, for speed, for
 * the nose down and for being low, which it never does all of at once. It settles 22 back at the most. How far over it is
 * not held, since it is lifted over a wood or a cliff by as much as it stands.
 */
const FURTHEST = 1.2 * (CHASE.back + CHASE.backFast + CHASE.surge * HELICOPTER.maxPitch + CHASE.overBack);

export function checkInvariants(game: Game): string[] {
  const out: string[] = [];
  const h = game.helicopter;
  const where = `at ${h.x.toFixed(2)},${h.y.toFixed(2)},${h.z.toFixed(2)}`;

  const fields: [string, number][] = [
    ['x', h.x],
    ['y', h.y],
    ['z', h.z],
    ['floor', h.floor],
    ['yaw', h.yaw],
    ['vx', h.vx],
    ['vy', h.vy],
    ['vz', h.vz],
    ['climbing', h.climbing],
    ['yawRate', h.yawRate],
    ['pitch', h.pitch],
    ['roll', h.roll],
    ['pitchRate', h.pitchRate],
    ['rollRate', h.rollRate],
    ['standing', h.standing],
    ['rotor', h.rotor],
    ['rotorSpeed', h.rotorSpeed],
    ['thrust', h.thrust],
  ];
  const notNumbers = fields.filter(([, v]) => !Number.isFinite(v)).map(([name, v]) => `${name} is ${v}`);
  if (notNumbers.length) out.push(`not a number: the helicopter's ${notNumbers.join(', ')}`);
  else {
    const { bounds } = h;
    if (
      h.x < bounds.minX - TOLERANCE ||
      h.x > bounds.maxX + TOLERANCE ||
      h.y < bounds.minY - TOLERANCE ||
      h.y > bounds.maxY + TOLERANCE
    )
      out.push(`out of bounds: the helicopter is ${where}`);
    if (h.z < h.floor - TOLERANCE || h.z > HELICOPTER.ceiling + TOLERANCE)
      out.push(
        `out of height: the helicopter is ${where}, with the ground at ${h.floor.toFixed(2)} and a ceiling of ${HELICOPTER.ceiling}`,
      );
    const under = h.floorAt(h.x, h.y);
    if (Math.abs(h.floor - under) > TOLERANCE)
      out.push(
        `standing on the wrong ground: the helicopter ${where} has its floor at ${h.floor.toFixed(2)}, and ${under.toFixed(2)} is under it`,
      );
    if (h.speed > HELICOPTER.maxSpeed + TOLERANCE)
      out.push(`too fast: the helicopter goes ${h.speed.toFixed(3)} ${where}, and the most is ${HELICOPTER.maxSpeed}`);
    if (Math.abs(h.vz) > HELICOPTER.climbSpeed + TOLERANCE)
      out.push(`too fast up or down: the helicopter climbs at ${h.vz.toFixed(3)} ${where}`);
    if (Math.abs(h.pitch) > HELICOPTER.maxPitch + TOLERANCE)
      out.push(`too steep: the helicopter's pitch is ${h.pitch.toFixed(3)} ${where}`);
    if (Math.abs(h.roll) > HELICOPTER.maxRoll + TOLERANCE)
      out.push(`too banked: the helicopter's roll is ${h.roll.toFixed(3)} ${where}`);
    if (h.thrust < 0 || h.thrust > 1)
      out.push(`the rotor pulls ${h.thrust.toFixed(3)} of all it can ${where}, and it runs from nothing to one`);
    if (h.standing < 0 || h.standing > HELICOPTER.stand)
      out.push(`the helicopter stands for ${h.standing.toFixed(3)} s more, and the most is ${HELICOPTER.stand}`);
    if (h.touched && !h.landed)
      out.push(`touched down in the air: the helicopter is ${where}, at ${h.height.toFixed(2)}`);
    if (h.landed && h.vz < 0)
      out.push(`sinking: the helicopter is on the ground ${where} and falling at ${h.vz.toFixed(3)}`);
    // over any water, a river too, by the island's own maps and not by anything the helicopter says of itself
    const surface = game.waters.flownAt(h.x, h.y);
    if (surface !== NO_WATER) {
      if (h.landed) out.push(`landed on water: the helicopter is landed ${where}, over water at ${surface.toFixed(2)}`);
      if (h.z < surface + HOVER_OVER_WATER - TOLERANCE)
        out.push(
          `below the hover over water: the helicopter is ${where}, and the surface is at ${surface.toFixed(2)} with a hover of ${HOVER_OVER_WATER}`,
        );
    }
  }

  if (!Number.isFinite(game.t) || game.t < 0) out.push(`the clock reads ${game.t}`);
  out.push(...checkSway(game.sway));
  out.push(...checkMission(game));
  out.push(...checkProgress(game));
  out.push(...checkSolids(game));
  out.push(...checkCollection(game));
  out.push(...checkFinds(game));
  out.push(...checkTank(game));
  out.push(...checkFires(game));
  out.push(...checkPour(game));
  out.push(...checkLoad(game));
  return out;
}

/**
 * What must hold of the crate on its line: there is one on it while the level going has one hooked and not yet set down, and the helicopter flies as if there
 * were for just as long; it is made of numbers, over the ground, out of anything solid but while it comes free of what it caught on, and no further off than its
 * line and what that gives; it pulls the helicopter no harder than its most; and the helicopter, with it, is never landed or over its speed, and has the bucket in.
 */
export function checkLoad(game: Game): string[] {
  const { load, helicopter: h, mission } = game;
  if (load.hooked !== mission.slung || h.loaded !== load.hooked)
    return [
      `the level going ${mission.slung ? 'has' : 'has no'} crate on the line, the line ${load.hooked ? 'has one' : 'has none'}, and the helicopter flies ${h.loaded ? 'laden' : 'light'}`,
    ];
  const pull = Math.hypot(load.tugX, load.tugY);
  if (!load.hooked)
    return pull > 0 || h.tugX || h.tugY ? [`nothing is on the line, and it pulls by ${pull.toFixed(3)}`] : [];
  const numbers = [load.x, load.y, load.z, load.vx, load.vy, load.vz, load.tugX, load.tugY];
  if (!numbers.every(Number.isFinite)) return [`not a number: the crate on the line has ${numbers.join(', ')}`];
  const out: string[] = [];
  const where = `at ${load.x.toFixed(2)},${load.y.toFixed(2)},${load.z.toFixed(2)}`;
  const under = load.floorAt(load.x, load.y);
  if (load.z < under - TOLERANCE)
    out.push(`the crate is under the ground: it is ${where}, with the ground at ${under.toFixed(2)}`);
  const longest = LOAD.line + LOAD.give + 0.3;
  if (load.reach > longest)
    out.push(
      `the line is stretched: the crate ${where} is ${load.reach.toFixed(2)} from the hook, over ${longest.toFixed(2)}`,
    );
  const { depth, what } = game.loadSolids.inside(load);
  if (!load.snagged && depth > 1e-6)
    out.push(`the crate is in something solid: ${depth.toFixed(3)} into ${what} ${where}`);
  if (pull > LOAD.tugMost + TOLERANCE) out.push(`the crate pulls too hard: ${pull.toFixed(3)}, over ${LOAD.tugMost}`);
  if (h.landed) out.push(`landed with a crate on the line, which it would be standing on`);
  if (h.speed > HELICOPTER.loaded.speed + TOLERANCE)
    out.push(`too fast with a crate on the line: ${h.speed.toFixed(3)}`);
  if (game.bucket.out) out.push(`the bucket is out, and a crate is on the hook it hangs from`);
  return out;
}

/** What slipping is: at this speed or over, going more than this many degrees off the way it faces, this many seconds after anything that would explain it. */
export const SLIP = { speed: 14, most: 10, after: 2 };

/**
 * What being set down by a hill is: flown on for `after` seconds with nothing that would explain it, and caught by land that
 * it would have been over had it climbed for them at `most` a second, half of what it can. A cliff may still have it, met at
 * speed, or land that steepens faster than it can slow; and within `clear` of anything solid it may be kept from climbing by
 * that, as between a bridge's deck and the bank. Of thirty-six thousand flights over the island five were caught, all by land
 * that would have taken nine a second or more; with the help taken away, 930 of 931 would have taken under six.
 */
export const RISE = { after: 1.5, most: 6, clear: 10 };

/**
 * Watches the helicopter a step at a time for what is wrong only by what has just been done to it. Slipping: at speed
 * it is turned by its bank and goes the way it faces, unless it is asked to slide, has been knocked off something solid
 * or stopped by the edge of the world, or has its skids on the ground. And climbing on the ground: skids down for more
 * than the step they met it in, with no lift asked, it goes neither up nor down. And set down by a hill: flown straight on
 * and not let down, it goes over land that rises into its way. Without it a turn could go back to being a skid, a hillside
 * carry it on up by itself or stop it dead, and look the same in every other rule.
 */
export class FlightWatch {
  /** How long it is since anything that would explain a slip. */
  private clear = 0;
  /** Whether it had its skids down a step ago, and whether it is on the ground still and climbs unasked. */
  private down = false;
  private climbs = false;
  /**
   * How long it has been flown on with nothing to explain being set down, the floor it had a step ago, how high it was at
   * each step of the last of it, and whether it has just been.
   */
  private on = 0;
  private floor = Infinity;
  private readonly heights: { at: number; z: number }[] = [];
  private caught = false;

  constructor(private readonly game: Game) {}

  /** The step of `dt` just taken, flown so. */
  step(dt: number, controls: Readonly<Controls>): void {
    const { helicopter: h, solids } = this.game;
    const b = h.bounds;
    const atEdge = h.x <= b.minX || h.x >= b.maxX || h.y <= b.minY || h.y >= b.maxY;
    this.clear = controls.strafe || solids.touched || atEdge || h.landed ? 0 : this.clear + dt;
    // straight on and not let down
    const easy =
      controls.lift >= 0 &&
      !controls.turn &&
      !controls.strafe &&
      !solids.touched &&
      !atEdge &&
      h.speed > HELICOPTER.overFrom &&
      fromSolids(solids, h) > RISE.clear;
    // the last height it had that is `after` seconds old or older
    while (this.heights.length > 1 && this.on - this.heights[1].at >= RISE.after) this.heights.shift();
    const had = this.heights.length && this.on - this.heights[0].at >= RISE.after ? this.heights[0].z : -Infinity;
    this.caught = easy && h.landed && !this.down && h.floor > this.floor && h.floor <= had + RISE.most * RISE.after;
    this.floor = h.floor;
    if (easy && !h.landed) {
      this.on += dt;
      this.heights.push({ at: this.on, z: h.z });
    } else {
      this.on = 0;
      this.heights.length = 0;
    }
    this.climbs = this.down && h.landed && controls.lift <= 0 && h.vz !== 0;
    this.down = h.landed;
  }

  /** What is wrong with the way it is going now. */
  problems(): string[] {
    const h = this.game.helicopter;
    if (this.climbs)
      return [
        `still climbing on the ground: the helicopter at ${h.x.toFixed(2)},${h.y.toFixed(2)}, landed, goes up at ${h.vz.toFixed(2)} with no lift asked`,
      ];
    if (this.caught)
      return [
        `set down by a hill: the helicopter at ${h.x.toFixed(2)},${h.y.toFixed(2)}, flown on at ${h.speed.toFixed(1)} with its height held, was not taken over it`,
      ];
    if (this.clear < SLIP.after || h.speed < SLIP.speed) return [];
    const ahead = h.vx * Math.cos(h.yaw) + h.vy * Math.sin(h.yaw);
    const slip = (Math.acos(Math.min(1, Math.max(-1, ahead / h.speed))) * 180) / Math.PI;
    if (slip <= SLIP.most) return [];
    return [
      `slipping: the helicopter at ${h.x.toFixed(2)},${h.y.toFixed(2)},${h.z.toFixed(2)} goes ${h.speed.toFixed(1)}, ${slip.toFixed(1)} degrees off the way it faces, and the most is ${SLIP.most}`,
    ];
  }
}

/** How far the helicopter's middle is from the nearest thing solid, a ring as far as the ball about it. */
function fromSolids(solids: Game['solids'], { x, y, z }: Pick<Game['helicopter'], 'x' | 'y' | 'z'>): number {
  const middle = z + HELICOPTER.size.middle;
  let away = solids.distanceAt(x, y, middle);
  for (const r of solids.rings)
    away = Math.min(away, Math.hypot(x - r.x, y - r.y, middle - r.z) - r.opening - 2 * RING.tube);
  return away;
}

/**
 * What must hold of the tank: its filling is a number from nothing to short of a full fill, and above nothing only with
 * the tank not full, the bucket out and its bottom under the surface of open water, a lake or the sea and never a river,
 * which is worked out here from the helicopter and the island's water and not from anything the tank says of itself.
 * The helicopter is read as it is now, which is where the tank last stepped it unless a test or a teleport has moved it since.
 */
export function checkTank(game: Game): string[] {
  const { tank, helicopter: h } = game;
  if (!Number.isFinite(tank.filling) || tank.filling < 0 || tank.filling >= SCOOP.time)
    return [`the tank's filling reads ${tank.filling}, and runs from 0 to short of ${SCOOP.time}`];
  if (!(tank.filling > 0)) return [];
  if (tank.full) return [`the tank is full and filling: ${tank.filling.toFixed(3)} s of a fill`];
  if (!game.bucket.out) return [`the tank is filling with the bucket in: ${tank.filling.toFixed(3)} s`];
  // the bucket where it hangs, from the helicopter and the ground, and its bottom against the open water's surface
  const pose = { hung: false, line: 0, bottom: 0 };
  const surface = game.water.surfaceAt(h.x, h.y);
  bucketAt(h, game.island.ground.heightAt(h.x, h.y), surface !== NO_WATER, pose);
  if (!pose.hung || !bucketInWater(pose.bottom, surface))
    return [
      `the tank is filling, and the bucket is not in open water: ${tank.filling.toFixed(3)} s with it ${pose.hung ? `at ${pose.bottom.toFixed(2)}` : 'stowed'} and the surface ${surface === NO_WATER ? 'none' : `at ${surface.toFixed(2)}`}${h.landed ? ', landed' : ''}`,
    ];
  return [];
}

/**
 * What must hold of the fires: each patch is in a state the game knows; the burning count is the patches burning and
 * no more than the fire has; a fire that is not going is lit again at its start once it has waited long enough (so
 * until then it may be off it, and after that it is not); a fire level going has its fire burning, since it ends the
 * step none does; and a fire level going is past its arrival, which is what begins it. That a fire level was begun with
 * the bucket out cannot be read from the state, since the bucket may be taken in the next step: the fuzzer holds it, by
 * the bucket as it is when the level is told begun.
 */
export function checkFires(game: Game): string[] {
  const out: string[] = [];
  const level = game.mission.level;
  let going: string | null = null;
  if (level) for (const step of level.steps) going ??= fireOf(step);
  for (const fire of game.fires) {
    const { id, states } = fire;
    let burning = 0;
    let known = true;
    for (let k = 0; k < states.length; k++) {
      const s = states[k];
      if (s === PATCH.burning) burning++;
      else if (s !== PATCH.unburnt && s !== PATCH.out) {
        out.push(`${id} has patch ${k} in no known state: ${s}`);
        known = false;
      }
    }
    if (!known) continue;
    if (fire.burning !== burning) out.push(`${id} counts ${fire.burning} burning, and ${burning} are`);
    if (fire.burning > states.length || fire.burning < 0)
      out.push(`${id} burns ${fire.burning} of ${states.length} patches`);
    if (id === going) {
      // hit, and down to its last few, it is going out by itself
      if (fire.hit && burning <= EMBERS.left && fire.waited > EMBERS.each + TOLERANCE)
        out.push(`${id} has ${burning} left, and none has gone out for ${fire.waited.toFixed(2)} s`);
      if (burning === 0) out.push(`${id} is going, and none of it burns`);
      if (game.mission.current?.kind === 'arrive') out.push(`${id} is going, and is at its arrival`);
    } else if (!fire.atStart && !(fire.quiet < FIRE.relight + TOLERANCE))
      out.push(
        `${id} is not going and has been off its start for ${fire.quiet.toFixed(2)} s, and it is lit again after ${FIRE.relight}`,
      );
  }
  return out;
}

/**
 * What must hold of the fires from one step to the next: one that has been hit never has more burning than it had, until it is lit again,
 * which has it not hit. Kept beside the game and stepped after it, as the flight's is.
 */
export class FireWatch {
  private readonly had: number[];
  private grown = '';
  /** How many patches have gone out by themselves, for the fuzzer to count. */
  faded = 0;

  constructor(private readonly game: Game) {
    this.had = game.fires.map(() => Infinity);
  }

  step(): void {
    this.grown = '';
    this.game.fires.forEach((fire, k) => {
      if (fire.hit && fire.burning > this.had[k])
        this.grown = `${fire.id} was hit and grew from ${this.had[k]} burning to ${fire.burning}`;
      if (fire.hit && fire.burning === this.had[k] - 1 && this.game.pour === 0) this.faded++;
      this.had[k] = fire.hit ? fire.burning : Infinity;
    });
  }

  problems(): string[] {
    return this.grown ? [this.grown] : [];
  }
}

/**
 * What must hold of the pour: the seconds left of it are a number from nothing to the length of a pour, and it runs only
 * with the tank empty, since it is the water of a drop that has just emptied it, and nothing fills it until it is over.
 */
export function checkPour(game: Game): string[] {
  const { pour } = game;
  if (!Number.isFinite(pour) || pour < 0 || pour > DROP.pour)
    return [`the pour reads ${pour}, and runs from 0 to ${DROP.pour}`];
  if (pour > 0 && game.tank.full) return [`the tank is full, and a pour is going: ${pour.toFixed(3)} s left`];
  return [];
}

/** What must hold of the solids: the helicopter is never inside one, its reach never past touching a ring's tube or a block. */
export function checkSolids(game: Game): string[] {
  const { depth, what } = game.solids.inside(game.helicopter);
  if (depth <= TOLERANCE) return [];
  return [`the helicopter is inside ${what}: its reach ${depth.toFixed(3)} past touching it`];
}

/**
 * What must hold of the structures collected: each one is a structure the game has, or one the save brought, as a later
 * game's save would; none is collected twice; and no more are counted than the game has. That what is collected only
 * grows within a game needs a history, and is held by the fuzzer, which has one.
 */
export function checkCollection(game: Game): string[] {
  const out: string[] = [];
  const { collection } = game;
  const seen = new Set<string>();
  for (const id of game.progress.collected) {
    if (seen.has(id)) out.push(`${id} is collected twice`);
    seen.add(id);
    if (!collection.brought.has(id) && !collection.collectibles.some((c) => c.id === id))
      out.push(`${id} is collected, and is no structure of the game's, nor one the save brought`);
  }
  if (!Number.isInteger(collection.count) || collection.count < 0 || collection.count > collection.collectibles.length)
    out.push(`${collection.count} collected, and there are only ${collection.collectibles.length}`);
  return out;
}

/**
 * What must hold of the packages found: each one is a package the game has, or one the save brought; none is found
 * twice; no more are counted than the game has; and the radar hears nothing beyond its range and exactly the nearest
 * package not yet found within it, never one that is found. That what is found only grows within a game needs a
 * history, and is held by the fuzzer. The radar is held to where the helicopter was when it last heard, not where it is
 * now, which a test or a teleport may have moved since.
 */
export function checkFinds(game: Game): string[] {
  const out: string[] = [];
  const { finds } = game;
  const seen = new Set<string>();
  for (const id of game.progress.found) {
    if (seen.has(id)) out.push(`${id} is found twice`);
    seen.add(id);
    if (!finds.brought.has(id) && !finds.places.some((p) => p.id === id))
      out.push(`${id} is found, and is no package of the game's, nor one the save brought`);
  }
  if (!Number.isInteger(finds.count) || finds.count < 0 || finds.count > finds.places.length)
    out.push(`${finds.count} found, and there are only ${finds.places.length}`);
  const { nearest } = finds;
  if (!Number.isFinite(nearest) || nearest < -1 || nearest > RADAR.range + TOLERANCE) {
    out.push(`the radar hears a package ${nearest.toFixed(2)} away, and its range is ${RADAR.range}`);
    return out;
  }
  let expected = -1;
  for (const p of finds.places) {
    if (finds.has(p.id)) continue;
    const d = Math.hypot(p.x - finds.heardX, p.y - finds.heardY);
    if (d <= RADAR.range && (expected < 0 || d < expected)) expected = d;
  }
  if (Math.abs(nearest - expected) > 1e-6) {
    const foundAt = finds.places.find(
      (p) => finds.has(p.id) && Math.abs(Math.hypot(p.x - finds.heardX, p.y - finds.heardY) - nearest) <= 1e-6,
    );
    if (foundAt) out.push(`the radar hears the package it found, ${nearest.toFixed(2)} away: ${foundAt.id}`);
    else if (nearest < 0) out.push(`the radar hears nothing, and a package is ${expected.toFixed(2)} away`);
    else out.push(`the radar hears ${nearest.toFixed(2)} away, and the nearest not found is ${expected.toFixed(2)}`);
  }
  return out;
}

/**
 * What must hold of the player's best times: each one is a time, and the last level done has a time kept, and one no
 * slower than it was just done in, since a best time is only ever lowered. A level that ended as it began, which has no
 * time, is not held to one.
 */
export function checkProgress(game: Game): string[] {
  const out: string[] = [];
  for (const times of [game.progress.best, game.progress.earlier])
    for (const [id, seconds] of times)
      if (!Number.isFinite(seconds) || seconds <= 0) out.push(`the best time on ${id} is ${seconds}, not a time`);
  for (const [id, n] of game.progress.buckets)
    if (!Number.isInteger(n) || n < 1) out.push(`${id} was put out with ${n} buckets, not a number of them`);
  if (new Set(game.progress.clean).size !== game.progress.clean.length) out.push('a level is flown clean twice');
  const { last } = game;
  if (last?.clean && !game.progress.clean.includes(last.id)) out.push(`${last.id} was flown clean, and is not kept so`);
  if (!last || !(last.seconds > 0)) return out;
  const best = game.progress.best.get(last.id);
  if (best === undefined) out.push(`${last.id} is done, and no time is kept for it`);
  else if (best > last.seconds + TOLERANCE)
    out.push(
      `the best time on ${last.id} is ${best.toFixed(3)} s, slower than the ${last.seconds.toFixed(3)} s it was just done in`,
    );
  return out;
}

/**
 * What must hold of the level going, or of nothing going. With nothing going, the mission reads as nothing: no step,
 * no pad or place wanted, no clock and no loading. With a level going, it is past its first step, which began it, and
 * short of its last, which ends it; the pad it wants is one of the island's; its loading is a number from nothing to
 * short of a full load, and runs only while the helicopter is landed on the pad it is wanted on; and its clock is a
 * number. A winch step's loading likewise runs only while the helicopter is in the window over the person, and short of
 * the hold; a boarding's only while it is landed within the reach of the person, and short of its hold. The starts'
 * loader is a number from nothing to short of a full load (a winch's or a boarding's hold, in a rescue's window or
 * reach, and a parcel's load otherwise), and runs only with nothing going and the helicopter landed on a pickup pad that is
 * not blocked or in the window of some rescue, since nothing starts while a level is going, nor from the pad a level
 * has just ended on.
 */
export function checkMission(game: Game): string[] {
  const out: string[] = [];
  const d = game.mission;
  const { starts } = game;
  const level = d.level;
  const winching = inSomeWindow(game);
  const startLimit = loadFor(winching ?? { kind: 'land', pad: 0 });
  if (!Number.isFinite(starts.loading) || starts.loading < 0 || starts.loading >= startLimit)
    out.push(`the starts' loading reads ${starts.loading}, and runs from 0 to short of ${startLimit}`);
  else if (starts.loading > 0) {
    if (level) out.push(`the starts are loading while a level is going: ${starts.loading.toFixed(3)}`);
    else if (!winching && !onPickupPad(game))
      out.push(
        `the starts' loading runs off a pickup pad or out of a rescue's window: ${starts.loading.toFixed(3)} with the helicopter not landed on a pickup pad that is not blocked, nor in a window`,
      );
  }
  if (!level) {
    if (d.next !== 0) out.push(`nothing is going, and the level is at step ${d.next}`);
    if (d.target !== -1) out.push(`nothing is going, and it wants pad ${d.target}`);
    if (d.goal !== null) out.push(`nothing is going, and it wants somewhere`);
    if (d.time !== 0) out.push(`nothing is going, and the clock reads ${d.time}`);
    if (d.loading !== 0) out.push(`nothing is going, and the loading reads ${d.loading}`);
    return out;
  }
  if (game.flown !== level)
    out.push(`${level.id} is going, and ${game.flown?.id ?? 'nothing'} is what would be flown again`);
  const steps = level.steps.length;
  if (!Number.isInteger(d.next) || d.next < 1 || d.next >= steps)
    return [...out, `no such step: the level is at step ${d.next} of ${steps}`];
  if (d.target < -1 || d.target >= game.island.pads.length || !Number.isInteger(d.target))
    return [...out, `no such pad: the level wants pad ${d.target} of ${game.island.pads.length}`];
  const step = d.current!;
  const limit = loadFor(step);
  if (!Number.isFinite(d.loading) || d.loading < 0 || d.loading >= limit)
    out.push(`the loading reads ${d.loading}, and runs from 0 to short of ${limit}`);
  else if (d.loading > 0 && step.kind === 'winch') {
    if (!inWindow(game.helicopter, step, groundAt(game)))
      out.push(`the loading runs out of the winch's window: ${d.loading.toFixed(3)} with the helicopter not in it`);
  } else if (d.loading > 0 && step.kind === 'hook') {
    if (!inHook(game.helicopter, crateOn(game.island.pads[step.pad], { x: 0, y: 0, z: 0 })))
      out.push(`the loading runs out of the window over the crate: ${d.loading.toFixed(3)}`);
  } else if (d.loading > 0 && step.kind === 'setdown') {
    if (!isDown(game.load, game.island.pads[step.pad]))
      out.push(`the loading runs with the crate not standing on pad ${step.pad}: ${d.loading.toFixed(3)}`);
  } else if (d.loading > 0 && step.kind === 'board') {
    if (!onBoard(game.helicopter, step))
      out.push(
        `the loading runs while the helicopter is not landed within ${BOARD.reach} of the person: ${d.loading.toFixed(3)}`,
      );
  } else if (d.loading > 0 && (d.target < 0 || !onPad(game.helicopter, game.island.pads[d.target])))
    out.push(`the loading runs off the pad: ${d.loading.toFixed(3)} with the helicopter not landed on pad ${d.target}`);
  if (!Number.isFinite(d.time) || d.time < 0) out.push(`the level's clock reads ${d.time}`);
  return out;
}

/** The height of the ground at a point, as the game's island has it, which a winch's window is measured over. */
function groundAt(game: Game): (x: number, y: number) => number {
  return (x, y) => game.island.ground.heightAt(x, y);
}

/** The winch or the crate the helicopter is in the window of, or the person it is landed within the reach of, of some level that begins with one; null for none. Not run each frame. */
function inSomeWindow(game: Game): Step | null {
  const at = groundAt(game);
  for (const level of game.levels) {
    const first = level.steps[0];
    if (first.kind === 'winch' && inWindow(game.helicopter, first, at)) return first;
    if (first.kind === 'board' && onBoard(game.helicopter, first)) return first;
    if (first.kind === 'hook' && inHook(game.helicopter, crateOn(game.island.pads[first.pad], { x: 0, y: 0, z: 0 })))
      return first;
  }
  return null;
}

/** Whether the helicopter is landed on a pad some level begins from, which is not the one blocked. */
function onPickupPad(game: Game): boolean {
  const { pads } = game.island;
  return game.levels.some((level) => {
    const first = level.steps[0];
    return first.kind === 'pickup' && first.pad !== game.starts.blocked && onPad(game.helicopter, pads[first.pad]);
  });
}

/** The wash at a tree, worked out afresh for each check, which may make one: it is not run each frame. */
const wash: Wash = { x: 0, y: 0, down: 0 };

/**
 * What must hold of the trees in the downwash: no more moving than there is room for, each where the pool says it
 * is, each lean a number and within the most a tree can lean or be pressed, and none kept that has stopped and that
 * the wash it was last stepped in did not reach, which is the rule that the pool empties. The wash is the one the
 * sway was stepped in and not where the helicopter is now, which a test or a teleport may have moved since.
 */
export function checkSway(sway: Sway): string[] {
  const source = sway.source;
  const out: string[] = [];
  if (sway.count > sway.capacity) {
    out.push(`more trees moving than there is room for: ${sway.count} in a pool of ${sway.capacity}`);
    return out;
  }
  const { trees, stride, top } = sway.trees;
  for (let k = 0; k < sway.count; k++) {
    const t = sway.tree[k];
    if (sway.slot(t) !== k) {
      out.push(`lost its place: tree ${t} is moving in place ${k}, and the pool has it at ${sway.slot(t)}`);
      continue;
    }
    const lx = sway.leanX[k],
      ly = sway.leanY[k],
      q = sway.squash[k];
    if (![lx, ly, q, sway.leanXRate[k], sway.leanYRate[k], sway.squashRate[k]].every(Number.isFinite)) {
      out.push(`not a number: tree ${t} leans ${lx}, ${ly}, pressed ${q}`);
      continue;
    }
    if (Math.hypot(lx, ly) > sway.maxLean + TOLERANCE)
      out.push(
        `leans too far: tree ${t} leans ${Math.hypot(lx, ly).toFixed(3)}, and the most is ${sway.maxLean.toFixed(3)}`,
      );
    if (Math.abs(q) > sway.maxSquash + TOLERANCE)
      out.push(`pressed too far: tree ${t} is pressed ${q.toFixed(3)}, and the most is ${sway.maxSquash.toFixed(3)}`);
    const o = t * stride;
    // the wash is asked at the crown, three quarters up the tree as it stands, as the sway asks it
    const crown = trees[o + 3] + SWAY.crown * top[trees[o]] * trees[o + 5];
    washAt(source, trees[o + 1], trees[o + 2], crown, wash);
    if (wash.x === 0 && wash.y === 0 && wash.down === 0 && sway.still(k))
      out.push(`kept: tree ${t} is still and out of the wash, and is held in the pool`);
  }
  return out;
}

/**
 * Whether the point (px, py, pz) is inside the crown of a tree of `scale` standing at (x, y, z), leaned (lx, ly) of its
 * height each way: at the point's height up the tree, the leaned axis has moved out by the lean times that height, and the
 * tree spreads as far as it does in the band of its height the point is in. Worked out from the shape of the tree, and
 * not from the canopy the camera keeps over, so a canopy that runs under a crown is caught.
 */
export function insideCrown(
  size: Pick<CanopyKind, 'top' | 'radius' | 'profile'>,
  scale: number,
  x: number,
  y: number,
  z: number,
  lx: number,
  ly: number,
  px: number,
  py: number,
  pz: number,
): boolean {
  const up = (pz - z) / scale;
  if (up < 0 || up >= size.top) return false;
  const profile = size.profile;
  const spread = profile
    ? profile[Math.min(profile.length - 1, Math.floor((up / size.top) * profile.length))]
    : size.radius;
  return Math.hypot(px - x - lx * up * scale, py - y - ly * up * scale) < spread * scale;
}

/** How many degrees the middle of the helicopter `h` is off the way from `eye` to `target`. */
function offView(eye: readonly number[], target: readonly number[], h: { x: number; y: number; z: number }): number {
  const look = target.map((v, k) => v - eye[k]);
  const to = [h.x, h.y, h.z + HELICOPTER.size.middle].map((v, k) => v - eye[k]);
  const dot = look.reduce((sum, v, k) => sum + v * to[k], 0);
  return (Math.acos(Math.max(-1, Math.min(1, dot / (Math.hypot(...look) * Math.hypot(...to))))) * 180) / Math.PI;
}

/**
 * What must hold of the chase camera over the island: chasing, it is never under the ground nor inside a tree's
 * crown, leaned as the sway has it, nor nearer a structure than its near plane, which would cut it open. A crown is
 * worked out here from the trees themselves (how tall each kind stands and how far it spreads, in `sizes` by kind),
 * not from the canopy the camera keeps over, so a canopy that runs under a crown is caught; and a structure from its
 * own box, not from the distances the camera keeps off. And it never loses the helicopter, whose middle is within
 * `IN_VIEW` of where it looks and itself within `FURTHEST`, nor leans further than its share of the most the helicopter
 * banks, nor sees wider than its top speed gives it. A parked camera is the tests' own, and is not held to it.
 */
export function checkCamera(
  camera: ChaseCamera,
  game: Game,
  sizes: readonly Pick<CanopyKind, 'top' | 'radius'>[],
): string[] {
  if (camera.mode !== 'chase') return [];
  const p = camera.position;
  const { target, roll, wide } = camera;
  if (![...p, ...target, roll, wide].every(Number.isFinite))
    return [
      `not a number: the camera is at ${p.join(', ')}, looks at ${target.join(', ')}, is leaned ${roll} and wider by ${wide}`,
    ];
  const where = `at ${p.map((v) => v.toFixed(2)).join(',')}`;
  const out: string[] = [];
  const lost = offView(p, target, game.helicopter);
  if (lost > IN_VIEW)
    out.push(`lost: the helicopter is ${lost.toFixed(1)} degrees off where the camera ${where} looks, over ${IN_VIEW}`);
  const away = Math.hypot(p[0] - game.helicopter.x, p[1] - game.helicopter.y);
  // and by as much again as it falls back to show a crate on its line, which it eases out of once that is let go: so just after, it is still a little back
  const furthest = FURTHEST + CHASE.loadBack * camera.load;
  if (away > furthest)
    out.push(
      `too far: the camera ${where} is ${away.toFixed(1)} from the helicopter across the ground, over ${furthest.toFixed(1)}`,
    );
  const leans = CHASE.horizon * HELICOPTER.maxRoll;
  if (Math.abs(roll) > leans + TOLERANCE)
    out.push(`leaned too far: the camera ${where} is leaned ${roll.toFixed(4)}, over ${leans.toFixed(4)}`);
  if (wide < -TOLERANCE || wide > CHASE.wide + TOLERANCE)
    out.push(`too wide: the camera ${where} sees ${wide.toFixed(2)} degrees wider, not from 0 to ${CHASE.wide}`);
  const lowest = game.island.ground.heightAt(p[0], p[1]) + CHASE.minHeight;
  if (p[2] < lowest - TOLERANCE) out.push(`under the ground: the camera ${where} is under ${lowest.toFixed(2)}`);
  const { trees, treeCount } = game.island;
  const { sway } = game;
  for (let t = 0; t < treeCount; t++) {
    const o = t * TREE_STRIDE;
    const size = sizes[trees[o]];
    const k = sway.slot(t);
    const [lx, ly] = k >= 0 ? [sway.leanX[k], sway.leanY[k]] : [0, 0];
    if (insideCrown(size, trees[o + 5], trees[o + 1], trees[o + 2], trees[o + 3], lx, ly, p[0], p[1], p[2])) {
      out.push(
        `in a crown: the camera ${where} is inside tree ${t}, whose top is at ${(trees[o + 3] + size.top * trees[o + 5]).toFixed(2)}`,
      );
      break;
    }
  }
  for (const block of game.solids.blocks) {
    // in the block's own frame: along it, across it, and up from its foot, and how far outside it each way
    const c = Math.cos(block.yaw),
      s = Math.sin(block.yaw);
    const along = (p[0] - block.x) * c + (p[1] - block.y) * s;
    const across = -(p[0] - block.x) * s + (p[1] - block.y) * c;
    const up = p[2] - block.z;
    const off = Math.hypot(
      Math.max(0, Math.abs(along) - block.length / 2),
      Math.max(0, Math.abs(across) - block.width / 2),
      Math.max(0, -up, up - block.height),
    );
    if (off < CHASE.near - TOLERANCE)
      out.push(`in a structure: the camera ${where} is ${off.toFixed(2)} from ${block.name}, nearer than it draws`);
  }
  return out;
}
