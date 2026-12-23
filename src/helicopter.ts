/**
 * The player's machine: an arcade helicopter, flown with a stick of four
 * axes and nothing else. It climbs with the lift held, hangs where it is
 * with it let go and comes down fast with it pushed down, eased onto the
 * ground at the last, and lands; flies forward and back along its heading, turns, and slides across it; tilts into
 * what it does, for the eye; and spins its rotor. It is not a body to the physics, and
 * it is kept inside the world's edge by its own reach, at any height.
 *
 * Its height is absolute, above the sea, and it is held between the ground
 * under it and the ceiling. The ground is handed in, a bounds and a height
 * at every point, so nothing here knows what the island is. Over water, a lake, the sea or a river, which the
 * ground is also told of, it is never landed: its floor is the water's surface and `HOVER_OVER_WATER` more, so
 * coming down onto water it holds a low hover, and its rotor never idles there. The land it
 * flies over can rise: a helicopter low over a hill is set down on the
 * slope that meets it, has no thrust there, and has to lift to get over.
 * Without it the game has nothing a player can do, and nothing the camera,
 * the scene or the fuzzer could follow.
 */
import { NO_WATER } from './water';

/** What the player is asking for, each from −1 to 1: forward and back, turning left (+) and right, up (+) and down. */
export interface Controls {
  forward: number;
  turn: number;
  lift: number;
  /** Sliding left (+) and right, across its heading and without turning. Left out it is none: a thumb on the glass has no way to ask for it. */
  strafe?: number;
}

/** Nothing asked for: it hangs at its height in the air, and rests on the ground. */
export const IDLE: Readonly<Controls> = { forward: 0, turn: 0, lift: 0 };

/** A rectangle on the ground, in world units. */
export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/**
 * What it flies over: the world's edge, and the height of what it can stand
 * on at every point (land, water or a pad), which must not allocate, since
 * it is asked for several times a frame.
 */
export interface Ground {
  bounds: Bounds;
  heightAt(x: number, y: number): number;
  /**
   * The level of the water the helicopter may not land on at a point, or `NO_WATER` for dry ground and a beach; which
   * must not allocate either. Ground with no water leaves it out.
   */
  surfaceAt?(x: number, y: number): number;
}

/**
 * What it cannot fly into, which pushes it back out and knocks it back when it has, written straight into it; whether
 * it touched anything. Handed in, as the ground is.
 */
export interface Solid {
  /** The share of the speed into it that is turned back off it. */
  readonly bounce: number;
  collide(body: { x: number; y: number; z: number; vx: number; vy: number; vz: number }): boolean;
  /** Whether a body standing there is in it, with nothing pushed; which must not allocate, since a step may ask it. */
  holds(body: { x: number; y: number; z: number }): boolean;
}

/** Where it starts: a place on the ground, landed, and which way it faces. */
export interface Start {
  x: number;
  y: number;
  yaw: number;
}

const ROTOR_RADIUS = 4.4;

/**
 * How it flies, and how big it is. Units are world units, seconds and
 * radians; the rates are per second. These are starting values, to be
 * tuned by flying it.
 */
export const HELICOPTER = {
  /** Where it starts when it is not told: landed, facing north. The game starts it on the home pad. */
  start: { x: 0, y: -18, yaw: Math.PI / 2 },
  /** Top speed forward along the heading, and backing. */
  maxSpeed: 26,
  backSpeed: 8,
  /** How fast it gets to the speed asked for. */
  accel: 16,
  /** How fast it slows with nothing asked: the speed falls by this share of itself a second. */
  drag: 1.6,
  /** The fastest it slides across its heading, when it is asked to. */
  slideSpeed: 8,
  /** How fast a drift across the heading dies away, the same way, and how fast a slide comes on. */
  sideDrag: 3,
  /** How fast it slides to a stop on the ground, the same way. */
  groundFriction: 8,
  /** The fastest it turns, and how quickly the turn follows the stick. */
  turnRate: 1.9,
  turnEase: 6,
  /** The fastest it climbs or comes down, how fast it gets there, and the highest it can climb to: above the sea, and above every peak. */
  climbSpeed: 12,
  climbAccel: 16,
  ceiling: 220,
  /**
   * How it is eased onto the ground: coming down within `settle` metres of the floor it is held to `landSpeed`, so a
   * fast descent brakes over the last of the way and touches down gently and never slams. The brake from the climb
   * speed to the landing speed at `climbAccel` takes a little over four metres, which the settle has room for.
   */
  settle: 5,
  landSpeed: 3,
  /** The most it tilts nose-down or nose-up, and banks; how much of the bank a slide takes; and how quickly the tilt follows. */
  maxPitch: 0.28,
  maxRoll: 0.35,
  slideRoll: 0.28,
  tiltEase: 5,
  /** The rotor's speed on the ground at rest, and otherwise; how quickly it changes; and the tail rotor's speed against it. */
  rotorIdle: 6,
  rotorFull: 32,
  rotorEase: 2,
  tailRotorRatio: 3,
  /**
   * Its size, in its own frame: x forward, y left, z up, the skids' base at
   * the origin. The scene draws it from these and the bounds are kept by
   * them, so they are said here once.
   */
  size: {
    rotorRadius: ROTOR_RADIUS,
    /** Where the main rotor's hub is, above the origin. */
    mastTop: 3.1,
    /** Where the tail rotor's hub is. */
    tailRotorAt: [-6.2, 0.35, 2.4] as readonly [number, number, number],
    tailRotorRadius: 0.8,
    /** From the skids to the top of the rotor hub, and a little: for the shadow's reach. */
    height: 3.6,
    /**
     * Its middle, above the skids, a little under the rotor: what flies through a ring, and the middle of the ball of
     * the rotor's reach that it is to anything solid.
     */
    middle: 2.2,
  },
  /** How far its middle stays from the world's edge: the rotor's reach, and a margin, so the blades never leave the world. */
  reach: ROTOR_RADIUS + 0.5,
  /**
   * How far its skids reach from its middle, each way. It stands on the
   * highest of the ground under the middle and under the four corners of
   * this, so it never settles with its belly in a slope, and it tilts to
   * the slope across it.
   */
  footprint: 1.8,
};

/**
 * How far over the water's surface its skids are held where it is let down onto water, a lake, the sea or a river:
 * low enough that the 5 m line of a bucket dips into it, and never landed. Said once, for the flight, the rules and the pilot.
 */
export const HOVER_OVER_WATER = 1.5;

/**
 * The lift that holds its height: lift runs on one straight line from the way down at −1, through holding still at 0,
 * to the climb at 1, so holding still is the middle of the line. A touch lever clicks into it; the keys let go to it.
 */
export const HOVER_LIFT = 0;

/** How many times in a step the solids and the ground are let settle between them where it stands, before the move is refused. */
const SETTLES = 4;

/** How much at a time it is lifted out of something solid it was put in with no room under it: a careless teleport, and no flying. */
const RISE = 0.1;

export class Helicopter {
  /** Where it is: x and y across the ground, and z the height of its skids' base above the sea. */
  x = 0;
  y = 0;
  z = 0;
  /**
   * The height of the ground it stands on here: the most of the ground under its middle and under its skids, and over
   * water the surface and the hover over it. It never goes lower.
   */
  floor = 0;
  /** Which way it faces: 0 is +x, and it grows turning left. */
  yaw = 0;
  /** How fast it is going, in the world's axes. */
  vx = 0;
  vy = 0;
  vz = 0;
  /** How fast it is turning, + to the left. */
  yawRate = 0;
  /** How it is tilted, for the eye: pitch + is nose down, roll + is the left side up. */
  pitch = 0;
  roll = 0;
  /** The rotor's angle, kept within a turn, and how fast it is spinning. */
  rotor = 0;
  rotorSpeed: number = HELICOPTER.rotorIdle;
  /** Where its middle may go: the ground's edge, drawn in by its reach. */
  readonly bounds: Bounds;
  private readonly ground: Ground;
  /** Where the step going began, and the speed its move across the ground was made with: written over each step. */
  private readonly began = { x: 0, y: 0, z: 0, vx: 0, vy: 0 };
  /** Whether its middle is over water, as of where it last was put or flown to: then its floor is a hover, and it is not landed. */
  private wet = false;

  /** On `ground`, landed where `start` says, and kept out of `solid` if it is handed one. */
  constructor(
    ground: Ground,
    start: Start = HELICOPTER.start,
    private readonly solid?: Solid,
  ) {
    const r = HELICOPTER.reach;
    const edge = ground.bounds;
    this.ground = ground;
    this.bounds = { minX: edge.minX + r, minY: edge.minY + r, maxX: edge.maxX - r, maxY: edge.maxY - r };
    this.place(start.x, start.y, 0, start.yaw);
  }

  /** Whether it is on the ground: at its floor, and not the hover over water, which is flying. */
  get landed(): boolean {
    return this.z === this.floor && !this.wet;
  }

  /** Whether it is over water, a lake, the sea or a river, held at the hover and never landed. */
  get overWater(): boolean {
    return this.wet;
  }

  /** How high its skids are above the ground it stands on. */
  get height(): number {
    return this.z - this.floor;
  }

  /** How fast it is going across the ground. */
  get speed(): number {
    return Math.hypot(this.vx, this.vy);
  }

  /** The tail rotor's angle, which turns with the main rotor's. */
  get tailRotor(): number {
    return wrapTurn(this.rotor * HELICOPTER.tailRotorRatio);
  }

  /**
   * The height it would stand at with its middle at (x, y): the highest of
   * the ground there and at the four corners of its footprint, so a
   * helicopter on a slope rests on its uphill skids. The same rule for
   * the flight, the invariants and the fuzzer.
   */
  floorAt(x: number, y: number): number {
    const g = this.ground;
    const f = HELICOPTER.footprint;
    const ground = Math.max(
      g.heightAt(x, y),
      g.heightAt(x - f, y - f),
      g.heightAt(x + f, y - f),
      g.heightAt(x - f, y + f),
      g.heightAt(x + f, y + f),
    );
    // over water it is held a hover over the surface, which is never under the ground a beach beside it stands up from
    const water = this.waterAt(x, y);
    return water === NO_WATER ? ground : Math.max(ground, water + HOVER_OVER_WATER);
  }

  /** The level of the water under (x, y), or `NO_WATER`. Allocates nothing. */
  private waterAt(x: number, y: number): number {
    return this.ground.surfaceAt?.(x, y) ?? NO_WATER;
  }

  /** One step of `dt` seconds, flown so. Allocates nothing: it runs every frame. */
  step(dt: number, controls: Readonly<Controls>): void {
    const H = HELICOPTER;
    const forward = clamp(controls.forward, -1, 1);
    const turn = clamp(controls.turn, -1, 1);
    const lift = clamp(controls.lift, -1, 1);
    const strafe = clamp(controls.strafe ?? 0, -1, 1);

    // the rotor idles only when it is resting on the ground, never over water, and winds up the moment the player asks to leave it
    const rotorTarget = this.landed && lift <= 0 ? H.rotorIdle : H.rotorFull;
    this.rotorSpeed += (rotorTarget - this.rotorSpeed) * (1 - Math.exp(-H.rotorEase * dt));
    this.rotor = wrapTurn(this.rotor + this.rotorSpeed * dt);

    // up and down: the speed follows the stick along one straight line, the climb at 1, still at nothing and the way
    // down at −1, and the ground and the ceiling are hard stops; within the settle of the floor the way down is held
    // to the landing speed, which the speed is braked to at the same rate it is always changed
    let climb = lift * H.climbSpeed;
    if (this.z - this.floor < H.settle) climb = Math.max(climb, -H.landSpeed);
    this.vz = moveToward(this.vz, climb, H.climbAccel * dt);
    const began = this.began;
    began.z = this.z;
    this.z += this.vz * dt;
    if (this.z <= this.floor) {
      this.z = this.floor;
      this.vz = 0;
    } else if (this.z >= H.ceiling) {
      this.z = H.ceiling;
      if (this.vz > 0) this.vz = 0;
    }

    const tiltK = 1 - Math.exp(-H.tiltEase * dt);
    const grounded = this.landed;
    if (grounded) {
      // the skids are down: no thrust and no turning, only a slide that dies away, and a lean to the slope
      this.yawRate = 0;
      const slide = Math.exp(-H.groundFriction * dt);
      this.vx *= slide;
      this.vy *= slide;
      this.pitch += (this.slopePitch() - this.pitch) * tiltK;
      this.roll += (this.slopeRoll() - this.roll) * tiltK;
    } else {
      this.yawRate += (turn * H.turnRate - this.yawRate) * (1 - Math.exp(-H.turnEase * dt));
      this.yaw = wrapYaw(this.yaw + this.yawRate * dt);

      // the velocity along the heading is the pilot's, and across it drifts away, to the slide asked for if there is one
      const cos = Math.cos(this.yaw);
      const sin = Math.sin(this.yaw);
      let vf = this.vx * cos + this.vy * sin;
      let vs = -this.vx * sin + this.vy * cos;
      if (forward > 0) vf = moveToward(vf, forward * H.maxSpeed, H.accel * dt);
      else if (forward < 0) vf = moveToward(vf, forward * H.backSpeed, H.accel * dt);
      else vf *= Math.exp(-H.drag * dt);
      const slide = strafe * H.slideSpeed;
      vs = slide + (vs - slide) * Math.exp(-H.sideDrag * dt);
      this.vx = vf * cos - vs * sin;
      this.vy = vf * sin + vs * cos;
      // a hard turn at full speed swings the heading under the velocity, and must never add to it
      const speed = Math.hypot(this.vx, this.vy);
      if (speed > H.maxSpeed) {
        const scale = H.maxSpeed / speed;
        this.vx *= scale;
        this.vy *= scale;
      }
    }

    began.x = this.x;
    began.y = this.y;
    began.vx = this.vx;
    began.vy = this.vy;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    // out of anything solid it has flown into, before the ground has its say
    this.pushOut();

    // the ground where it has got to: skids down they follow it, and in the air land that has risen to meet it sets it on the slope
    const clearAt = this.z;
    this.findFloor();
    if (grounded) this.z = this.floor;
    else if (this.z < this.floor) {
      this.z = this.floor;
      if (this.vz < 0) this.vz = 0;
    }
    // the ground has the last word on its height, and may have moved it from where the solids left it back into one
    if (this.z !== clearAt) this.settle();

    if (!grounded) {
      const banking = Math.min(1, this.speed / (0.5 * H.maxSpeed));
      this.pitch += (H.maxPitch * forward - this.pitch) * tiltK;
      const bank = -H.maxRoll * (this.yawRate / H.turnRate) * banking - H.slideRoll * strafe;
      this.roll += (clamp(bank, -H.maxRoll, H.maxRoll) - this.roll) * tiltK;
    }
  }

  /**
   * Put somewhere, kept inside the bounds and between the ground and the
   * ceiling, stopped and level, or leaning to the slope if it is on the
   * ground. `z` is a height above the sea.
   */
  place(x: number, y: number, z: number, yaw: number): void {
    const b = this.bounds;
    this.x = clamp(x, b.minX, b.maxX);
    this.y = clamp(y, b.minY, b.maxY);
    this.findFloor();
    this.z = clamp(z, this.floor, HELICOPTER.ceiling);
    this.vx = this.vy = this.vz = 0;
    // put inside something solid, it is put just outside it instead, and stands on the ground there, or over it where the
    // ground there leaves it no room
    if (this.solid?.collide(this)) {
      this.x = clamp(this.x, b.minX, b.maxX);
      this.y = clamp(this.y, b.minY, b.maxY);
      this.findFloor();
      this.z = clamp(this.z, this.floor, HELICOPTER.ceiling);
      this.riseClear();
    }
    this.yaw = wrapYaw(yaw);
    this.yawRate = 0;
    this.pitch = this.landed ? this.slopePitch() : 0;
    this.roll = this.landed ? this.slopeRoll() : 0;
  }

  /** Put `height` above the ground at (x, y), as `place` otherwise: for a caller who knows how high, and not where the land is. */
  placeAbove(x: number, y: number, height: number, yaw: number): void {
    const b = this.bounds;
    const px = clamp(x, b.minX, b.maxX);
    const py = clamp(y, b.minY, b.maxY);
    this.place(px, py, this.floorAt(px, py) + height, yaw);
  }

  /** The floor where it is, and whether that is water. */
  private findFloor(): void {
    this.floor = this.floorAt(this.x, this.y);
    this.wet = this.waterAt(this.x, this.y) !== NO_WATER;
  }

  /**
   * Out of anything solid it is in, and knocked back off it, and then kept inside the world's edge. A glancing knock
   * turns speed along a solid into speed up or down, which is held to what it can fly.
   */
  private pushOut(): void {
    const H = HELICOPTER;
    if (this.solid?.collide(this)) {
      this.vz = clamp(this.vz, -H.climbSpeed, H.climbSpeed);
      const speed = Math.hypot(this.vx, this.vy);
      if (speed > H.maxSpeed) {
        this.vx *= H.maxSpeed / speed;
        this.vy *= H.maxSpeed / speed;
      }
    }
    const b = this.bounds;
    if (this.x < b.minX) {
      this.x = b.minX;
      this.vx = Math.max(this.vx, 0);
    } else if (this.x > b.maxX) {
      this.x = b.maxX;
      this.vx = Math.min(this.vx, 0);
    }
    if (this.y < b.minY) {
      this.y = b.minY;
      this.vy = Math.max(this.vy, 0);
    } else if (this.y > b.maxY) {
      this.y = b.maxY;
      this.vy = Math.min(this.vy, 0);
    }
  }

  /**
   * The ground and the solids settled between them, where the ground has put it back into something: pushed out and stood
   * on the ground again a few times, each of which moves it a little aside, so that it slides off an edge under its
   * skids; and where that finds no room, as under a ring hung low over the water, the move is refused, and it is left
   * where the step began. Without it the ground had the last word, and left it inside a ring's tube.
   */
  private settle(): void {
    for (let tries = 0; this.solid?.holds(this); tries++) {
      if (tries === SETTLES) {
        this.turnBack();
        return;
      }
      this.pushOut();
      this.findFloor();
      if (this.z < this.floor) {
        this.z = this.floor;
        if (this.vz < 0) this.vz = 0;
      }
    }
  }

  /**
   * Refused a move that ends with no room between the ground and something solid: back where the step began, which had
   * room, and knocked back the way it came, as it is off anything solid. It is turned by the speed the move was made
   * with: what the pushing out left it is already away from what it met, and would be turned into it again, and held
   * there. If something solid has been put where it already was, there is no room there either, and it goes over it.
   */
  private turnBack(): void {
    const { x, y, z, vx, vy } = this.began;
    this.x = x;
    this.y = y;
    this.findFloor();
    this.z = Math.max(z, this.floor);
    this.vx = -this.solid!.bounce * vx;
    this.vy = -this.solid!.bounce * vy;
    this.vz = 0;
    this.riseClear();
  }

  /** Lifted until it is in nothing solid, or is at the ceiling, which is over everything there is. */
  private riseClear(): void {
    while (this.z < HELICOPTER.ceiling && this.solid?.holds(this)) this.z = Math.min(this.z + RISE, HELICOPTER.ceiling);
  }

  /** The nose-down tilt that lays it along the slope under it, along its heading: nose up where the land rises ahead. */
  private slopePitch(): number {
    const c = Math.cos(this.yaw) * HELICOPTER.footprint;
    const s = Math.sin(this.yaw) * HELICOPTER.footprint;
    const g = this.ground;
    const rise = (g.heightAt(this.x + c, this.y + s) - g.heightAt(this.x - c, this.y - s)) / (2 * HELICOPTER.footprint);
    return clamp(-Math.atan(rise), -HELICOPTER.maxPitch, HELICOPTER.maxPitch);
  }

  /** The bank that lays it along the slope under it, across its heading: the left side up where the land rises to the left. */
  private slopeRoll(): number {
    const c = Math.cos(this.yaw) * HELICOPTER.footprint;
    const s = Math.sin(this.yaw) * HELICOPTER.footprint;
    const g = this.ground;
    const rise = (g.heightAt(this.x - s, this.y + c) - g.heightAt(this.x + s, this.y - c)) / (2 * HELICOPTER.footprint);
    return clamp(Math.atan(rise), -HELICOPTER.maxRoll, HELICOPTER.maxRoll);
  }
}

const TAU = Math.PI * 2;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** `from` moved toward `to` by at most `by`, and no further than it. */
function moveToward(from: number, to: number, by: number): number {
  return from < to ? Math.min(from + by, to) : Math.max(from - by, to);
}

/** An angle wrapped into [0, 2π). */
function wrapTurn(a: number): number {
  const w = a - TAU * Math.floor(a / TAU);
  return w >= TAU ? 0 : w;
}

/** A heading wrapped into (−π, π]. */
function wrapYaw(a: number): number {
  const w = a - TAU * Math.floor((a + Math.PI) / TAU);
  return w === -Math.PI ? Math.PI : w;
}
