/**
 * The player's machine: an arcade helicopter, flown with a stick of four
 * axes and nothing else. It flies by its tilt: the stick asks for a speed,
 * the speed for a tilt, which takes a moment to come, and the tilt is what
 * pushes, so it gathers way and stops as something heavy does, and at speed
 * is turned by its bank. It climbs with the lift held, hangs where it is
 * with it let go and comes down fast with it pushed down, onto a cushion
 * over the last of the way, and lands, or at speed slides on; and it waits
 * on the ground for its rotor to pull before it lifts off. It is not a body to the physics, and
 * it is kept inside the world's edge by its own reach, at any height.
 *
 * What it does not have is as much a choice: with nothing held it hangs
 * exactly where it is, nothing gusts, and neither its speed nor its bank
 * costs it height, so that a player on keys can hold one. The one thing that moves it unasked is land that
 * rises into its way: flown on at it, it goes over.
 *
 * Its height is absolute, above the sea, and it is held between the ground
 * under it and the ceiling. The ground is handed in, a bounds and a height
 * at every point, so nothing here knows what the island is. Over water, a lake, the sea or a river, which the
 * ground is also told of, it is never landed: its floor is the water's surface and `HOVER_OVER_WATER` more, so
 * coming down onto water it holds a low hover, and its rotor never idles there. The land it
 * flies over can rise. Flown low at a hill it looks ahead, climbs over it, and eases off for one it cannot climb at the
 * speed it has. With the lift held down it does not, however little: it is set down on the slope that meets it, has no
 * thrust there, and has to lift to get over.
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
  /** Top speed forward along the heading, and backing; and the fastest it slides across it, when it is asked to, at the hover. */
  maxSpeed: 26,
  backSpeed: 8,
  slideSpeed: 8,
  /**
   * What a tilt pushes: this much at 45 degrees, and at any other its tangent's share. It is gravity in a game whose
   * world is small for its speed, and anything hung from the helicopter must swing by it, or it would swing past the
   * rotor. And the most of it there is for going forward and turning together.
   */
  pull: 26,
  budget: 20.4,
  /** What the air takes off its speed, by the speed and by its square. */
  drag: 0.06,
  dragSquare: 0.0073,
  /**
   * How hard it goes after the speed asked for, for each unit a second it is off it, and with the stick held back; and
   * the most it pushes to get to a speed, to lose one let go, and to brake with the stick held back. Both are the harder
   * held back, so that a stop asked for is shorter than one waited for from any speed.
   */
  chase: 1.6,
  chaseBack: 2,
  push: 12,
  coast: 11,
  brake: 16,
  /** Braked to a stop with the stick held back, it stands this long before it backs, so that a stop is a stop. */
  stand: 0.4,
  /** The same across its heading: how hard it goes after a slide, or after none, and the most it pushes for one. */
  sideChase: 1.8,
  sidePush: 9,
  /** The most it pushes across its way to turn, which is what bounds a turn at speed: the faster, the wider. */
  cornering: 20,
  /** The fastest it turns, on the spot, and how quickly the nose follows what is asked of it. */
  turnRate: 1.7,
  turnEase: 6,
  /**
   * From the first of these speeds to the second the turn passes from the tail rotor to the bank, but for a share that
   * is always the pedals', so that the nose answers at once; and how hard, by its slip, it is blown round into the way
   * it goes.
   */
  bankFrom: 5,
  bankFull: 14,
  bankShare: 0.75,
  vane: 2.5,
  /** The most it tilts nose-down or nose-up, and banks; and how quickly it comes to a tilt, which it never swings past. */
  maxPitch: 0.5,
  maxRoll: 0.66,
  pitchQuick: 8,
  rollQuick: 9,
  /**
   * Under this height its tilt is taken off it, all of it at the ground, or its toes would be in it: tilted as far as it
   * goes they are 0.9 lower than its skids. A very little is left it, so that an inch over the ground it still creeps
   * where it is asked to and does not seem stuck. It is told by the height it will have in this many seconds, since the
   * tilt takes that long to come off.
   */
  tiltRoom: 2,
  tiltLeast: 0.06,
  tiltAhead: 0.25,
  /** How far it is set rocking by a knock, for each unit a second it is thrown back by, and the most. */
  knock: 0.12,
  knockMost: 3,
  /**
   * The fastest it climbs or comes down, how hard it goes after that and the most it pushes, how far the push lags what
   * is asked, and the highest it can climb to: above the sea, and above every peak.
   */
  climbSpeed: 12,
  climbChase: 5,
  climbAccel: 18,
  climbLag: 0.07,
  ceiling: 220,
  /**
   * Land that rises into its way, going faster than `overFrom` and not coming down, and once it is climbing over some, down
   * to `overLeast`. It looks this many seconds along the way it is going, at this many places, and climbs to clear each by
   * `overRoom`, or by as much as the land rises if that is less, so that it is lifted by nothing over level ground, however
   * low. Where that takes more than `overShare` of the climb it has, it eases off to a speed the climb is enough for. Let
   * go of or held back it looks no further than it will go: what the braking takes, and the `overLag` it takes to come.
   */
  overFrom: 4,
  overLeast: 1,
  overAhead: 1.25,
  overLooks: 24,
  overRoom: 1,
  overShare: 0.9,
  overLag: 0.1,
  /** With a load on its line: the fastest it goes and climbs, and how far its skids are held over the ground, clear of the load's lid. */
  loaded: { speed: 20, climb: 9, over: 2.2 },
  /** The cushion under it: how hard it is braked over the last of the way down, so as to touch at the landing speed. */
  cushion: 10,
  landSpeed: 0.9,
  /** Its skids on the ground: a rub that brings it to a dead stop, and one that grows with its speed; and how quickly it leans to the slope. */
  rub: 6,
  rubSpeed: 1.2,
  tiltEase: 5,
  /** The share of its thrust it lifts off at, and how quickly its thrust comes, and goes again on the ground. */
  liftOff: 0.63,
  thrustEase: 3.5,
  thrustFade: 2,
  /**
   * The rotor's speed on the ground at rest, and otherwise; how quickly it changes, and how quickly it winds up to lift
   * off; and the tail rotor's speed against it.
   */
  rotorIdle: 6,
  rotorFull: 32,
  rotorEase: 2,
  rotorSpool: 3.5,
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
  /** How it is tilted, which in the air is what pushes it: pitch + is nose down, roll + is the left side up; and how fast that is changing. */
  pitch = 0;
  roll = 0;
  pitchRate = 0;
  rollRate = 0;
  /** The push up or down it has now, which lags the one asked for. */
  climbing = 0;
  /** The fastest it may go ahead and still climb over what rises before it, as of the step going: no bound where nothing does. */
  private most = Infinity;
  /** The seconds left of the stand at the end of a braking, before it backs; 0 with none. */
  standing = 0;
  /**
   * Whether a load hangs under it, and how that pulls it across the ground, as an acceleration: handed to it by the game. Loaded it is slower, climbs
   * slower and is held `HELICOPTER.loaded.over` over what is under it, so that it is never landed on what it carries.
   */
  loaded = false;
  tugX = 0;
  tugY = 0;
  /** The rotor's angle, kept within a turn, and how fast it is spinning. */
  rotor = 0;
  rotorSpeed: number = HELICOPTER.rotorIdle;
  /**
   * How much of its pull the rotor gives, from none on the ground at rest to all of it in the air: what lifting off
   * waits for, and what blows. It is not the rotor's speed, since a rotor may turn fast on the ground and pull nothing.
   */
  thrust = 0;
  /** Whether it touched down on the last step, and how fast it was going down and across as it did, as of the last time it has. */
  touched = false;
  /** How hard it was knocked off anything solid on the last step, by how much its speed was changed; nothing if it was not. */
  knocked = 0;
  touchDown = 0;
  touchAcross = 0;
  /** Where its middle may go: the ground's edge, drawn in by its reach. */
  readonly bounds: Bounds;
  private readonly ground: Ground;
  /** Where the step going began, and the speed its move across the ground was made with: written over each step. */
  private readonly began = { x: 0, y: 0, z: 0, vx: 0, vy: 0 };
  /** The places it has looked at for land that rises, and how high it must be at each to clear it, three numbers a place; and one to ask the solids about. */
  private readonly places = new Float64Array(3 * HELICOPTER.overLooks);
  private readonly at = { x: 0, y: 0, z: 0 };
  /** When it would be in something solid if it climbed as it is to, from the first place that it would be to the last. */
  private readonly under = { from: 0, to: 0 };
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
    return this.z === this.floor && !this.wet && !this.loaded;
  }

  /** Whether it is over water, a lake, the sea or a river, held at the hover and never landed. */
  get overWater(): boolean {
    return this.wet;
  }

  /** How high its skids are above the ground it stands on. */
  get height(): number {
    return this.z - this.floor;
  }

  /** The fastest it goes, as it is laden. */
  private get topSpeed(): number {
    return this.loaded ? HELICOPTER.loaded.speed : HELICOPTER.maxSpeed;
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
    const floor = water === NO_WATER ? ground : Math.max(ground, water + HOVER_OVER_WATER);
    return this.loaded ? floor + HELICOPTER.loaded.over : floor;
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

    // the rotor idles and pulls nothing only when it is resting on the ground, never over water, and winds up the
    // moment the player asks to leave it
    const resting = this.landed;
    const pulling = !resting || lift > 0;
    const spool = resting && pulling ? H.rotorSpool : H.rotorEase;
    this.rotorSpeed += ((pulling ? H.rotorFull : H.rotorIdle) - this.rotorSpeed) * (1 - Math.exp(-spool * dt));
    this.rotor = wrapTurn(this.rotor + this.rotorSpeed * dt);
    this.thrust += ((pulling ? 1 : 0) - this.thrust) * (1 - Math.exp(-(pulling ? H.thrustEase : H.thrustFade) * dt));

    this.touched = false;
    this.knocked = 0;
    const rising = this.most < Infinity;
    this.most = Infinity;
    const began = this.began;
    began.z = this.z;
    let down = this.climb(dt, lift, lift < 0 ? 0 : this.over(forward, strafe, rising));
    const grounded = this.landed;
    if (grounded) this.rubAlong(dt);
    else this.fly(dt, forward, turn, strafe);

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
      down = Math.max(down, -this.vz);
      this.caught();
    }
    // the ground has the last word on its height, and may have moved it from where the solids left it back into one
    if (this.z !== clearAt) this.settle();
    if (this.landed && !resting) this.touchedAt(down);
  }

  /** Told as its skids meet the ground, coming down at `down`: what the dust, the sound and the skids go by. */
  private touchedAt(down: number): void {
    this.touched = true;
    this.touchDown = down;
    this.touchAcross = this.speed;
  }

  /**
   * Up and down, for a step; how fast it was coming down at the end of it, before the ground stopped it. The climb goes
   * after what the stick asks along one straight line, the climb at 1, still at nothing and the way down at −1, by a push
   * that lags a little, so that it swells and dies and does not switch. Over the floor there is a cushion: the way down is
   * held to what braking at `cushion` would bring to the landing speed by the ground, so that a descent held all the way
   * is quick, and gentle at the last. Land that rises into its way has it climb at `over` at the least. The ground and the ceiling are hard stops.
   */
  private climb(dt: number, lift: number, over: number): number {
    const H = HELICOPTER;
    // the skids stay down until the rotor pulls; and with no lift asked they are down, and a climb it had as the land met
    // it is over, or it slid on up a slope for as long as that took to die
    if (this.landed && (lift <= 0 || this.thrust < H.liftOff)) {
      this.vz = this.climbing = 0;
      return 0;
    }
    const climbSpeed = this.loaded ? H.loaded.climb : H.climbSpeed;
    let want = lift < 0 ? lift * climbSpeed : Math.max(lift * climbSpeed, over);
    let braking = 0;
    const soft = -Math.sqrt(H.landSpeed * H.landSpeed + 2 * H.cushion * (this.z - this.floor));
    if (want < soft) {
      want = soft;
      // the cushion's own braking is given outright and only what it is off is gone after, or it would lag the whole way
      // down and come in hard; by its share, since one hardly moving is not braked, and would hang in the air
      braking = H.cushion * clamp(this.vz / soft, 0, 1);
    }
    const push = clamp(H.climbChase * (want - this.vz), -H.climbAccel, H.climbAccel);
    this.climbing += (push - this.climbing) * (1 - Math.exp(-dt / H.climbLag));
    // all but still with nothing asked is still, so that a height held is held exactly
    if (want === 0 && Math.abs(this.vz) < 0.03 && Math.abs(this.climbing) < 0.6) this.vz = this.climbing = 0;
    this.vz = clamp(this.vz + (this.climbing + braking) * dt, -H.climbSpeed, H.climbSpeed);
    this.z += this.vz * dt;
    const falling = Math.max(0, -this.vz);
    if (this.z <= this.floor) {
      this.z = this.floor;
      this.vz = this.climbing = 0;
    } else if (this.z >= H.ceiling) {
      this.z = H.ceiling;
      this.vz = Math.min(this.vz, 0);
      this.climbing = Math.min(this.climbing, 0);
    }
    return falling;
  }

  /**
   * How fast it must climb to go over the land that rises into its way, nothing where none does; and, for the push ahead,
   * the fastest it may go to manage it (`most`). `already` is whether it was at it a step ago. It looks along the way it is
   * going, however it faces, and round the bend it is flying, and the land it is over is the measure of a rise, water
   * counting as the hover over it. The climb is the steepest of the ways to clear each place it looks at, so that it begins
   * early and gently for a hill it is coming to, and hard only for one that it is at. Before something solid that it would
   * climb into, a bridge's deck, it climbs only for the land on the way there, and goes only as fast as leaves it time to
   * climb the rest once it is out.
   */
  private over(forward: number, strafe: number, already: boolean): number {
    const H = HELICOPTER;
    const { speed, x, y, z } = this;
    if (speed < (already ? H.overLeast : H.overFrom)) return 0;
    const cos = Math.cos(this.yaw),
      sin = Math.sin(this.yaw);
    const ahead = this.vx * cos + this.vy * sin;
    const across = -this.vx * sin + this.vy * cos;
    // how far it goes yet each way: for ever as it is asked to, and otherwise to where it stops
    const farAhead = forward * ahead > 0 ? Infinity : stopsIn(ahead, H.coast + (H.brake - H.coast) * Math.abs(forward));
    const farAcross = strafe * across > 0 ? Infinity : stopsIn(across, H.sidePush);
    const places = this.places;
    let climb = 0,
      top = z;
    for (let look = 0; look < H.overLooks; look++) {
      const away = (H.overAhead * (look + 1)) / H.overLooks;
      const along = clamp(ahead * away, -farAhead, farAhead),
        aside = clamp(across * away, -farAcross, farAcross);
      // a bend flown for so long is gone along by half of what it turns through
      const way = this.yaw + (this.yawRate * away) / 2;
      const c = Math.cos(way),
        s = Math.sin(way);
      const px = x + along * c - aside * s,
        py = y + along * s + aside * c;
      const land = this.floorAt(px, py);
      const clear = land + Math.min(land - this.floor, H.overRoom);
      places[look * 3] = px;
      places[look * 3 + 1] = py;
      places[look * 3 + 2] = clear;
      climb = Math.max(climb, (clear - z) / away);
      top = Math.max(top, clear);
    }
    if (climb === 0) return 0;
    let steepest = climb;
    if (this.solid && this.wouldStrike(this.solid, Math.min(climb, H.climbSpeed), top)) {
      const { from, to } = this.under;
      climb = steepest = 0;
      for (let look = 0; look < H.overLooks; look++) {
        const away = (H.overAhead * (look + 1)) / H.overLooks;
        const up = places[look * 3 + 2] - z;
        // the land on the way there now, and what is beyond in the time that is left once it is out
        if (away < from) climb = Math.max(climb, up / away);
        steepest = Math.max(steepest, up / (away > to ? away - to : away));
      }
    }
    if (steepest > 0) this.most = (speed * H.climbSpeed * H.overShare) / steepest;
    return Math.min(climb, H.climbSpeed);
  }

  /**
   * Whether it would fly into anything, climbing at `climb` to `top` along the places it has looked at; and from when to
   * when, in seconds from now, written into `under`. What stands in its way at any height is the player's to go round.
   */
  private wouldStrike(solid: Solid, climb: number, top: number): boolean {
    const H = HELICOPTER;
    const { places, at, under } = this;
    under.from = under.to = 0;
    for (let look = 0; look < H.overLooks; look++) {
      const away = (H.overAhead * (look + 1)) / H.overLooks;
      at.x = places[look * 3];
      at.y = places[look * 3 + 1];
      at.z = Math.min(this.z + climb * away, top);
      if (!solid.holds(at)) continue;
      if (under.from === 0) under.from = away;
      under.to = away;
    }
    return under.to > 0;
  }

  /** On the ground, for a step: the skids are down, with no thrust and no turning, only a slide that is rubbed to a stop, and a lean to the slope. */
  private rubAlong(dt: number): void {
    const H = HELICOPTER;
    this.yawRate = this.pitchRate = this.rollRate = this.standing = 0;
    const { speed } = this;
    if (speed > 0) {
      const left = Math.max(0, speed - (H.rub + H.rubSpeed * speed) * dt) / speed;
      this.vx *= left;
      this.vy *= left;
    }
    const lean = 1 - Math.exp(-H.tiltEase * dt);
    this.pitch += (this.slopePitch() - this.pitch) * lean;
    this.roll += (this.slopeRoll() - this.roll) * lean;
  }

  /**
   * Across the ground, in the air, for a step. The stick asks for a speed, and going after it takes a push; a turn asked
   * for at speed takes one across, and so does a slide, or stopping one. The two pushes, less what the air takes, are a
   * tilt, which takes a moment to come, and it is the tilt it has that pushes. The nose is the tail rotor's at the hover,
   * and at speed goes round with the bend the bank makes, blown into the way it goes.
   */
  private fly(dt: number, forward: number, turn: number, strafe: number): void {
    const H = HELICOPTER;
    const cos = Math.cos(this.yaw),
      sin = Math.sin(this.yaw);
    const ahead = this.vx * cos + this.vy * sin;
    const across = -this.vx * sin + this.vy * cos;
    const going = Math.abs(ahead);
    const banked = smooth(H.bankFrom, H.bankFull, going);
    const pitchMost = H.maxPitch * this.tiltShare();
    const rollMost = H.maxRoll * this.tiltShare();

    // the turn asked for, no harder than the bank it may have here can make, and the push across that makes it and the slide
    const cornering = Math.min(H.cornering, H.pull * Math.tan(rollMost));
    const rate = turn * Math.min(H.turnRate, cornering / Math.max(going, 1e-6));
    const airAcross = (H.drag + H.dragSquare * Math.abs(across)) * across;
    const slide = strafe * H.slideSpeed * (1 - 0.5 * banked);
    const sidePush = clamp(H.sideChase * (slide - across), -H.sidePush, H.sidePush);

    // the speed asked for, and the push that goes after it, of what the turn has left
    if (forward >= 0) this.standing = 0;
    else if (ahead > 2) this.standing = H.stand;
    else if (ahead < 0.5) this.standing = Math.max(0, this.standing - dt);
    const asked = forward > 0 ? forward * this.topSpeed : this.standing > 0 ? 0 : forward * H.backSpeed;
    const want = Math.min(asked, this.most);
    // held back it brakes harder than let go, by as much as it is held back; and as hard for a hill it must slow for to climb
    const back = Math.max(0, -forward);
    const slowing = forward > 0 && want < asked ? H.brake : H.coast + (H.brake - H.coast) * back;
    const chase = H.chase + (H.chaseBack - H.chase) * back;
    const airAhead = (H.drag + H.dragSquare * going) * ahead;
    // turned as it slides, the nose comes round into the slide and makes it a speed ahead, which is to be taken off again
    const wish =
      clamp(chase * (want - ahead), -slowing, forward > 0 ? H.push : slowing) + airAhead - slide * this.yawRate;
    // the turn comes first, then the way ahead, and a slide has what they leave: with the slide before the way ahead there
    // was too little left to stop it by, turned and slid at once, and it went on for ever with S held
    const turning = clamp(ahead * rate + airAcross, -H.cornering, H.cornering);
    const room =
      strafe === 0
        ? H.cornering
        : Math.min(H.cornering, rest(H.budget, Math.min(Math.abs(wish), rest(H.budget, turning))));
    const side = clamp(ahead * rate + sidePush + airAcross, -room, room);
    const left = rest(H.budget, side);
    const push = clamp(wish, -left, left);

    this.tilt(
      dt,
      clamp(Math.atan(push / H.pull), -pitchMost, pitchMost),
      clamp(-Math.atan(side / H.pull), -rollMost, rollMost),
    );
    // near the ground it may not tilt to stop itself, so what the tilt it may not have would have done to slow it is given
    // it outright: without it S did no more than letting go just where a landing wants it, and it skated off the pad. It is
    // given nothing to gather way by
    const stop = past(push, H.pull * Math.tan(pitchMost), H.pull * Math.tan(H.maxPitch));
    const hold = past(side, H.pull * Math.tan(rollMost), H.pull * Math.tan(H.maxRoll));
    const pushed = H.pull * Math.tan(this.pitch) - airAhead + (stop * ahead < 0 ? stop : 0);
    const drawn = -H.pull * Math.tan(this.roll) - airAcross + (hold * across < 0 ? hold : 0);

    // the nose: as asked at the hover, and at speed mostly round with the bend it is really flying, and out of its slip
    const slip = going > 1 ? Math.atan2(across, going) * Math.sign(ahead) : 0;
    const bend = (drawn * Math.sign(ahead)) / Math.max(going, H.bankFrom) + H.vane * slip;
    // slid, it is the pedals' alone: a slide is a slip that is asked for, and blown into it the nose never stopped turning
    const share = strafe === 0 ? banked * H.bankShare : 0;
    const round = clamp(rate + (bend - rate) * share, -H.turnRate, H.turnRate);
    this.yawRate += (round - this.yawRate) * (1 - Math.exp(-H.turnEase * dt));
    this.yaw = wrapYaw(this.yaw + this.yawRate * dt);

    this.vx += (pushed * cos - drawn * sin) * dt;
    this.vy += (pushed * sin + drawn * cos) * dt;
    if (this.loaded) {
      this.vx += this.tugX * dt;
      this.vy += this.tugY * dt;
    }
    // all but still and level with nothing asked is still, so that it hangs exactly where it is
    if (forward === 0 && strafe === 0 && this.speed < 0.02 && Math.hypot(this.pitch, this.roll) < 0.002)
      this.vx = this.vy = 0;
    this.holdToTopSpeed();
  }

  /**
   * How much of its tilt it may have here: all of it from `tiltRoom` over what is under its skids, and hardly any on it. Over
   * water that is the surface, and not the hover over it that is as low as it goes.
   */
  private tiltShare(): number {
    const H = HELICOPTER;
    const over = this.height + (this.wet ? HOVER_OVER_WATER : 0) + Math.min(0, this.vz) * H.tiltAhead;
    // the little left it to creep by is only while it holds its height: come down on, it would put a skid in
    const least = H.tiltLeast * clamp(1 + this.vz / H.landSpeed, 0, 1);
    return clamp(over / H.tiltRoom, least, 1);
  }

  /**
   * The tilt brought toward (pitch, roll) for a step, as fast as it can be without swinging past. It is worked out exactly
   * and not a push at a time, so that it is the same however the time is cut, and never runs away.
   */
  private tilt(dt: number, pitch: number, roll: number): void {
    const { pitchQuick, rollQuick, maxPitch, maxRoll } = HELICOPTER;
    const pitchLeft = Math.exp(-pitchQuick * dt);
    const pitchOff = this.pitch - pitch;
    const pitchGoes = (this.pitchRate + pitchQuick * pitchOff) * dt;
    this.pitch = clamp(pitch + (pitchOff + pitchGoes) * pitchLeft, -maxPitch, maxPitch);
    this.pitchRate = (this.pitchRate - pitchQuick * pitchGoes) * pitchLeft;
    const rollLeft = Math.exp(-rollQuick * dt);
    const rollOff = this.roll - roll;
    const rollGoes = (this.rollRate + rollQuick * rollOff) * dt;
    this.roll = clamp(roll + (rollOff + rollGoes) * rollLeft, -maxRoll, maxRoll);
    this.rollRate = (this.rollRate - rollQuick * rollGoes) * rollLeft;
  }

  /** Set rocking the way it was thrown, by a knock that has changed its speed by (kx, ky). */
  private rock(kx: number, ky: number): void {
    const { knock, knockMost } = HELICOPTER;
    const cos = Math.cos(this.yaw),
      sin = Math.sin(this.yaw);
    this.pitchRate += clamp((kx * cos + ky * sin) * knock, -knockMost, knockMost);
    this.rollRate -= clamp((-kx * sin + ky * cos) * knock, -knockMost, knockMost);
  }

  /** Its speed across the ground held to the most it may be, whatever has added to it. */
  private holdToTopSpeed(): void {
    const maxSpeed = this.topSpeed;
    const { speed } = this;
    if (speed <= maxSpeed) return;
    this.vx *= maxSpeed / speed;
    this.vy *= maxSpeed / speed;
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
    this.yawRate = this.pitchRate = this.rollRate = this.climbing = this.standing = 0;
    this.touched = false;
    this.knocked = 0;
    this.most = Infinity;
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

  /** Whether it has a load hung under it, from now on: given one, it is up clear of it at once, and with it gone it is as it was. */
  carry(loaded: boolean): void {
    this.loaded = loaded;
    this.tugX = this.tugY = 0;
    this.findFloor();
    this.z = Math.max(this.z, this.floor);
  }

  /** The floor where it is, and whether that is water. */
  private findFloor(): void {
    this.floor = this.floorAt(this.x, this.y);
    this.wet = this.waterAt(this.x, this.y) !== NO_WATER;
  }

  /** Set on ground that has risen to meet it, and falling no longer. */
  private caught(): void {
    this.z = this.floor;
    this.vz = Math.max(this.vz, 0);
    this.climbing = Math.max(this.climbing, 0);
  }

  /**
   * Out of anything solid it is in, and knocked back off it, and then kept inside the world's edge. A glancing knock
   * turns speed along a solid into speed up or down, which is held to what it can fly.
   */
  private pushOut(): void {
    const { climbSpeed } = HELICOPTER;
    const { vx, vy, vz } = this;
    if (this.solid?.collide(this)) {
      this.knocked = Math.max(this.knocked, Math.hypot(this.vx - vx, this.vy - vy, this.vz - vz));
      this.vz = clamp(this.vz, -climbSpeed, climbSpeed);
      this.holdToTopSpeed();
      if (!this.landed) this.rock(this.vx - vx, this.vy - vy);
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
      if (this.z < this.floor) this.caught();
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
    this.vz = this.climbing = 0;
    this.knocked = Math.max(this.knocked, Math.hypot(this.vx - vx, this.vy - vy));
    if (!this.landed) this.rock(this.vx - vx, this.vy - vy);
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

/** How far it goes yet from `speed`, braked by `slowing`: the braking takes a moment to come. */
function stopsIn(speed: number, slowing: number): number {
  return (speed * speed) / (2 * slowing) + Math.abs(speed) * HELICOPTER.overLag;
}

/** What is left across of a push of `all` in some direction, when `one` way takes its part of it. */
function rest(all: number, one: number): number {
  return Math.sqrt(Math.max(0, all * all - one * one));
}

/** How much of `v` is past `may`, either way, counting it as no more than `most`: nothing if it is within. */
function past(v: number, may: number, most: number): number {
  return clamp(v, -most, most) - clamp(v, -may, may);
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** An easing from nothing at `from` to one at `to`, flat at each end. */
function smooth(from: number, to: number, at: number): number {
  const k = clamp((at - from) / (to - from), 0, 1);
  return k * k * (3 - 2 * k);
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
