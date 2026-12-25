/**
 * The camera rig: where the camera is and what it looks at, worked out
 * without the renderer. It follows the helicopter from behind and above, or
 * it is parked for a fixed view of the island, which is what the tests'
 * pictures and the perf gate's standard view are taken from. It is handed
 * the height of the ground, so it keeps above the land it flies over and a
 * parked view sits on it; the canopy, so it rides over a wood and never sits
 * inside a tree; and how far a point is from the structures, so a tower or
 * the bridge's deck that comes between it and the helicopter draws it in,
 * and never fills the view.
 *
 * It shows how the helicopter is being flown. It swings round behind the
 * nose and looks into the turn, so the player sees where they are going and
 * not where they were; it falls back as the nose goes down for speed, and as
 * it comes up to stop, which takes the tail down; low and slow, and on the
 * way down, it looks lower, so the ground under the skids is seen; with a crate on its line it does both, to show that; and it takes a share of the
 * bank on the horizon, and widens at speed, unless it is told to be calm.
 *
 * It is stepped with the game's own steps and nothing else, so the same
 * flight, stepped the same, gives the same pictures every run. Its two
 * points are written in place: the page hands them to the camera once, and
 * nothing is made each frame.
 */

export type Point = [number, number, number];

/** The height of the ground at a point, which the camera keeps above. */
export interface Heights {
  heightAt(x: number, y: number): number;
}

/** Ground that is level with the sea, for a camera that is not handed any. */
const LEVEL: Heights = { heightAt: () => 0 };

/** No trees, for a camera that is not handed any. */
const BARE: Heights = { heightAt: () => -Infinity };

/** How far a point is from the nearest structure, less than nothing inside one. */
export interface Distances {
  distanceAt(x: number, y: number, z: number): number;
}

/** No structures, for a camera that is not handed any. */
const OPEN: Distances = { distanceAt: () => Infinity };

/** What it follows: where it is and the way it faces, and how it is flying, each of which is none where it is left out. */
export interface Followed {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** How fast it is going each way, and turning, anticlockwise as seen from above. */
  vx?: number;
  vy?: number;
  vz?: number;
  yawRate?: number;
  /** Its tilt: nose-down, and banked to the right. */
  pitch?: number;
  roll?: number;
  /** How far its skids are over what it can stand on; where it is left out, it is never low. */
  height?: number;
  landed?: boolean;
  /** Whether it has a crate on its line, which is to be seen as well. */
  loaded?: boolean;
}

/** A fixed view of a point: from `azimuth` round, `polar` down from straight above, `radius` away. */
export interface View {
  azimuth?: number;
  polar?: number;
  radius?: number;
}

/** Where it sits and how it moves. Units are world units, radians and degrees as marked; rates are per second. */
export const CHASE = {
  /** How far behind, and above, it settles. */
  back: 15,
  up: 6.5,
  /** The point it looks at: this far ahead of the helicopter, and this far above its skids. */
  ahead: 5,
  lookUp: 1.5,
  /** How quickly it closes on where it would settle, and its aim on what it looks at. */
  ease: 4,
  aimEase: 8,
  /** How quickly it swings round behind the nose; and how far into a turn it aims, in seconds of it, and the most. */
  swing: 6.5,
  lead: 0.4,
  leadMost: 0.7,
  /** From the first of these speeds to the second, it goes this much further back and aims this much further ahead. */
  slow: 4,
  fast: 24,
  backFast: 3,
  aheadFast: 3,
  /** How far it falls back for each radian the nose is down, all of it once it is moving so fast. */
  surge: 6,
  surgeFrom: 1,
  surgeFull: 8,
  /**
   * How far it falls back for each radian the nose is up, moving or not, and how much lower it aims. The nose comes up by
   * as much as 28 degrees to stop it or to back it away, which takes the tail down and off the bottom of a wide screen,
   * where it was for over a second when the camera closed in instead. Falling back alone would take over 20, which is a
   * long way off: the two of them keep all of the tail and its rotor in view, from any speed and from a hover.
   */
  flare: 12,
  flareAim: 7,
  /**
   * The share of a climb it is carried up with at once, the rest eased after; how far up it aims, in seconds of it, and
   * the most up and down; and how quickly it takes a climb for one, so that a tap of the lift to hold a height, which is
   * over in a third of a second, hardly tips the view.
   */
  carryUp: 0.45,
  climbLook: 0.25,
  climbMost: 1,
  descentMost: 3,
  climbEase: 1.5,
  /**
   * Low and slow it falls back this much and aims this much lower, to see the ground under the skids: all of it under
   * the first of these heights and speeds, none over the second, and none as it climbs away this fast, so that lifting
   * off is not a dip and a rise of the view. The heights take in the winch's window, and the speeds a nudge forward to
   * line up. It falls back so as to look down by less: tipped down far enough to do it from where it was, it lost the
   * bridge ahead that it was hovering to fly under. And it is not raised nor brought nearer, since from there the tail
   * and the cabin are over the ground it is to show. It does none of it without room all round, looked for in so many
   * directions (`roomRound`).
   */
  overBack: 5,
  overAim: 2,
  overEase: 0.8,
  overHeights: [10, 20],
  overSpeeds: [8, 16],
  overClimb: 6,
  overRound: 12,
  /** With a crate on its line it falls back this much and aims this much lower, or what hangs seven metres under the skids is off the bottom of the view; and how quickly. */
  loadBack: 7,
  loadAim: 3,
  loadEase: 1.2,
  /** The share of the bank the horizon takes, and how quickly; and how much wider it sees at speed, in degrees, and how quickly. */
  horizon: 0.35,
  horizonEase: 5,
  wide: 8,
  wideEase: 2,
  /** How near the camera draws, its near plane: what is nearer than this is cut away. */
  near: 2,
  /**
   * How far it sees. The island is 1,500 across and the sea runs on to the horizon past it, so this is far: the haze has
   * taken the sea and the sky to one colour well before it, and the end of the world, where the sea is cut, is never seen as
   * an edge. Further would see nothing more.
   */
  far: 8000,
  /** The lowest it goes above the ground under it, so it never looks up from under the land. */
  minHeight: 1.5,
  /** How far over the treetops it keeps: more than its near plane, so a crown under it is never cut open. */
  overTrees: 2.5,
  /**
   * How far past the helicopter it looks along its nose for crowns to keep over as it settles, and at how many points:
   * from where it settles to there is what it crosses in about the next second at top speed, so it rises before a crown
   * and not at it, and is held up against one only by the last few hundredths. It looks so many seconds along the way
   * it is really going as well, which in a turn is an arc and in a slide is off to the side, at as many points.
   */
  lookAhead: 5,
  lookTime: 0.8,
  lookPoints: 10,
  /**
   * How far off a structure it keeps, drawn in toward the helicopter where one comes between them: more than its near
   * plane, so a tower beside it is never cut open. The line to the helicopter is looked along at so many points,
   * closer together than the thinnest structure is with this round it, and where it first comes this near is found
   * to within a thousandth by halving so many times.
   */
  offBlocks: 2.5,
  blockPoints: 16,
  halvings: 14,
  /**
   * The nearest it is drawn in to the point it is drawn toward: behind the tail rotor, 6.2 back, by more than its near
   * plane. Where a structure leaves less room than that, its line is tilted instead, up toward straight overhead or
   * down toward level, by the least that leaves it this much, found to a sixtieth of a degree by halving so many times.
   */
  closest: 9,
  tiltHalvings: 12,
  /**
   * The furthest off the middle of the view it lets the middle of what it follows be, in degrees, of the twenty there
   * are to the bottom of it; and how far that middle is over its skids, which for the helicopter is `HELICOPTER.size`'s.
   */
  inView: 12,
  middle: 2.2,
  /** The view taken when parked, for whatever a caller leaves out. */
  park: { azimuth: -Math.PI / 2, polar: 0.95, radius: 90 },
  /** The vertical field of view at a screen as wide as it is tall or wider, and the most it widens to on a narrow one, in degrees. */
  fov: 40,
  maxFov: 75,
};

export class ChaseCamera {
  readonly position: Point = [0, 0, 0];
  readonly target: Point = [0, 0, 0];
  /** Following the helicopter, or held at a fixed view until told to chase again. */
  mode: 'chase' | 'parked' = 'chase';

  /**
   * Following over `ground`, which is flat at sea level unless it is told, over the trees in `canopy`, if any, and off
   * the structures `blocks` says how far it is from, if any.
   */
  constructor(
    private readonly ground: Heights = LEVEL,
    private readonly canopy: Heights = BARE,
    private readonly blocks: Distances = OPEN,
  ) {}

  /**
   * How far the camera is leaned, in radians, clockwise as it looks, which is how the renderer's has it and lifts the
   * right of the horizon; and how many degrees wider it sees. Both are nothing when it is parked.
   */
  roll = 0;
  wide = 0;
  /** Whether the horizon stays level, the view as wide as it is, and its aim off a climb, for a player who has asked for less motion. */
  calm = false;
  /**
   * The way it looks from behind, coming round to the helicopter's own; how fast it takes the helicopter to be climbing,
   * coming to how fast it is; and how much of its low view it has, from nothing to one.
   */
  private bearing = 0;
  private climb = 0;
  private over = 0;
  /** How much of the view it has with a load, from nothing to one. */
  load = 0;

  /** One step of `dt` seconds after `f`, when chasing; nothing, when parked. */
  step(dt: number, f: Followed): void {
    if (this.mode === 'parked') return;
    const C = CHASE;
    const p = this.position,
      t = this.target;
    const { vx = 0, vy = 0, vz = 0 } = f;
    // Carried along with it, so that what is eased is the view and not the flying. It is carried by its speed and not by
    // how far it has moved, since where it is lifted at once, as it is coming off a shore onto the hover over the water, the view would jump with it.
    p[0] += vx * dt;
    p[1] += vy * dt;
    p[2] += vz * dt * C.carryUp;
    t[0] += vx * dt;
    t[1] += vy * dt;
    t[2] += vz * dt;
    // Swung round with the place it settles at, and its aim raised and lowered with what it settles at, by taking that off
    // each and putting it back where it has got to. What is left to ease is only how far each is from there, which is the
    // same however the time is cut up.
    let back = this.backFrom(f);
    p[0] += Math.cos(this.bearing) * back;
    p[1] += Math.sin(this.bearing) * back;
    t[2] -= this.aimUp(f);
    this.bearing = f.yaw - wrap(f.yaw - this.bearing) * Math.exp(-C.swing * dt);
    this.climb = ease(this.climb, vz, C.climbEase * dt);
    this.over = ease(this.over, this.overFor(f), C.overEase * dt);
    this.load = ease(this.load, f.loaded ? 1 : 0, C.loadEase * dt);
    back = this.backFrom(f);
    p[0] -= Math.cos(this.bearing) * back;
    p[1] -= Math.sin(this.bearing) * back;
    t[2] += this.aimUp(f);
    this.roll = ease(this.roll, this.rollFor(f), C.horizonEase * dt);
    this.wide = ease(this.wide, this.wideFor(f), C.wideEase * dt);
    this.close(f, C.ease * dt, C.aimEase * dt);
  }

  /** Straight to where it would settle behind `f`, and chasing it from now on. */
  snap(f: Followed): void {
    this.mode = 'chase';
    this.bearing = f.yaw;
    this.climb = f.vz ?? 0;
    this.over = this.overFor(f);
    this.load = f.loaded ? 1 : 0;
    this.roll = this.rollFor(f);
    this.wide = this.wideFor(f);
    this.close(f, Infinity, Infinity);
  }

  /** Closed on where it settles behind `f`, and its aim on what it looks at, by so much; off the structures, and out of the ground and the trees. */
  private close(f: Followed, by: number, aimBy: number): void {
    const C = CHASE;
    const p = this.position,
      t = this.target;
    const back = this.backFrom(f);
    const x = f.x - Math.cos(this.bearing) * back,
      y = f.y - Math.sin(this.bearing) * back;
    p[0] = ease(p[0], x, by);
    p[1] = ease(p[1], y, by);
    p[2] = ease(p[2], this.settleHeight(f, x, y, back), by);
    const aim = f.yaw + clamp((f.yawRate ?? 0) * C.lead, -C.leadMost, C.leadMost);
    const ahead = C.ahead + C.aheadFast * smooth(C.slow, C.fast, speedOf(f));
    t[0] = ease(t[0], f.x + Math.cos(aim) * ahead, aimBy);
    t[1] = ease(t[1], f.y + Math.sin(aim) * ahead, aimBy);
    t[2] = ease(t[2], f.z + C.lookUp + this.aimUp(f), aimBy);
    this.drawIn(f);
    p[2] = Math.max(this.lowestAt(p[0], p[1]), p[2]);
    this.keepInView(f);
  }

  /**
   * How far up or down it aims, over the point it looks at in level flight: up in a climb, and down in a descent, when
   * low or with the nose up, whichever is the lowest and not all of them, so that it looks no lower the lower it comes,
   * and still sees ahead.
   */
  private aimUp(f: Followed): number {
    const C = CHASE;
    const climb = this.calm ? 0 : clamp(this.climb * C.climbLook, -C.descentMost, C.climbMost);
    const low = Math.max(C.overAim * this.over, C.flareAim * -(f.pitch ?? 0));
    return (climb > 0 ? climb - low : Math.min(climb, -low)) - C.loadAim * this.load;
  }

  /** How far behind `f` it settles: further at speed, with the nose down or up, and when low. */
  private backFrom(f: Followed): number {
    const C = CHASE;
    const speed = speedOf(f);
    const pitch = f.pitch ?? 0;
    const push = pitch > 0 ? C.surge * pitch * smooth(C.surgeFrom, C.surgeFull, speed) : -C.flare * pitch;
    return C.back + C.backFast * smooth(C.slow, C.fast, speed) + push + C.overBack * this.over + C.loadBack * this.load;
  }

  /** How much of its low view it is to have of `f`: by how low and slow that is, and none without room round it. */
  private overFor(f: Followed): number {
    const low = lowness(f, this.climb);
    return low > 0 && this.roomRound(f) ? low : 0;
  }

  /**
   * Whether it could fall back from `f` on any side without being lifted over trees or land, or drawn in by a structure.
   * On any side, and not only behind it: a helicopter that is low is turned on the spot to line up, and the camera,
   * fallen back over a river or a clearing, was swung round over the wood beside it and thirty metres up, or into the
   * tower it was lining up on. Where there is no such room it has the view it has when it is not low.
   */
  private roomRound(f: Followed): boolean {
    const C = CHASE;
    const z = f.z + C.up;
    for (let k = 0; k < C.overRound; k++) {
      const way = (k * 2 * Math.PI) / C.overRound;
      for (let share = 0.5; share <= 1; share += 0.5) {
        const back = C.back + C.overBack * share;
        const x = f.x - Math.cos(way) * back,
          y = f.y - Math.sin(way) * back;
        if (this.lowestAt(x, y) > z || this.blocks.distanceAt(x, y, z) < C.offBlocks) return false;
      }
    }
    return true;
  }

  /** The horizon's turn that goes with the bank of `f`: the camera leaning the way it leans, by a share, and level on the ground. */
  private rollFor(f: Followed): number {
    return this.calm || f.landed ? 0 : CHASE.horizon * (f.roll ?? 0);
  }

  /** How much wider it sees at the speed of `f`, in degrees. */
  private wideFor(f: Followed): number {
    return this.calm ? 0 : CHASE.wide * smooth(CHASE.slow, CHASE.fast, speedOf(f));
  }

  /** Held looking at the ground at (x, y) from a fixed view, until `snap`. */
  park(x: number, y: number, view: View = {}): void {
    this.mode = 'parked';
    this.roll = this.wide = 0;
    const a = view.azimuth ?? CHASE.park.azimuth;
    const polar = view.polar ?? CHASE.park.polar;
    const r = view.radius ?? CHASE.park.radius;
    const p = this.position,
      t = this.target;
    t[0] = x;
    t[1] = y;
    t[2] = this.ground.heightAt(x, y);
    p[0] = x + r * Math.sin(polar) * Math.cos(a);
    p[1] = y + r * Math.sin(polar) * Math.sin(a);
    p[2] = t[2] + r * Math.cos(polar);
  }

  /**
   * Where it would settle in height at (x, y), `back` behind `f`: above it, never lower than the land and the trees
   * there allow, and over the crowns it will cross before long. Those are the ones along the nose from there to
   * `lookAhead` past it, and the ones under the way it is really going: the arc it is swinging round in a turn, which is
   * quicker than it flies, and what is behind it or beside it when it is backed or slid.
   */
  private settleHeight(f: Followed, x: number, y: number, back: number): number {
    let h = Math.max(this.lowestAt(x, y), f.z + CHASE.up);
    const ax = f.x + Math.cos(f.yaw) * CHASE.lookAhead,
      ay = f.y + Math.sin(f.yaw) * CHASE.lookAhead;
    const { vx = 0, vy = 0, yawRate = 0 } = f;
    for (let k = 1; k <= CHASE.lookPoints; k++) {
      const t = k / CHASE.lookPoints;
      h = Math.max(h, this.canopy.heightAt(x + (ax - x) * t, y + (ay - y) * t) + CHASE.overTrees);
      const soon = t * CHASE.lookTime;
      const round = this.bearing + yawRate * soon;
      const sx = f.x + vx * soon - Math.cos(round) * back,
        sy = f.y + vy * soon - Math.sin(round) * back;
      h = Math.max(h, this.canopy.heightAt(sx, sy) + CHASE.overTrees);
    }
    return h;
  }

  /**
   * Drawn in toward the helicopter, along the line from it, at the height over its skids it is looked at, to the first
   * point on that line as near a structure as it may be, if there is one; and where that leaves it nearer than
   * `closest`, which would put it in the helicopter's tail, its line tilted up or down by the least that leaves it room,
   * and no further out across the ground than it was. Tilted down with all of a long line, it was swung out over the
   * hillside there, lifted to the top of that, and so given a longer line still to be swung out by the step after.
   * The position is eased from there next step, so it goes back out as the structure leaves the line, and goes in at
   * once as one comes onto it, since a frame with a tower filling the view is worse than a jump. Nothing is made: it
   * runs every step.
   */
  private drawIn(f: Followed): void {
    const p = this.position;
    const o = this.from;
    o[0] = f.x;
    o[1] = f.y;
    o[2] = f.z + CHASE.lookUp;
    const dx = p[0] - o[0],
      dy = p[1] - o[1],
      dz = p[2] - o[2];
    const length = Math.hypot(dx, dy, dz);
    // as far out as it is, and never nearer than `closest` while there is a structure about
    const reach = Math.max(length, CHASE.closest);
    const from = this.blocks.distanceAt(o[0], o[1], o[2]);
    // nothing on the line can be nearer a structure than the look point is, less the line's length
    if (from - reach >= CHASE.offBlocks || from < CHASE.offBlocks || length === 0) return;
    const ux = dx / length,
      uy = dy / length,
      uz = dz / length;
    const t = Math.min(1, this.clearTo(ux * reach, uy * reach, uz * reach));
    if (t === 1 && length >= CHASE.closest) return;
    let along = t * reach;
    const level = Math.hypot(ux, uy);
    if (along < CHASE.closest && level > 0) {
      // up toward straight overhead, and down toward level, each as far as it must go, if going that way can do it
      const pitch = Math.atan2(uz, level);
      let tilt = NaN;
      for (const end of [Math.PI / 2 - pitch, -pitch]) {
        if (this.roomAt(ux / level, uy / level, pitch + end, reach) < CHASE.closest) continue;
        let near = 0,
          far = end;
        for (let n = 0; n < CHASE.tiltHalvings; n++) {
          const mid = (near + far) / 2;
          if (this.roomAt(ux / level, uy / level, pitch + mid, reach) >= CHASE.closest) far = mid;
          else near = mid;
        }
        if (!(Math.abs(far) >= Math.abs(tilt))) tilt = far;
      }
      if (!Number.isNaN(tilt)) {
        const c = Math.cos(pitch + tilt) / level;
        const ax = ux * c,
          ay = uy * c,
          az = Math.sin(pitch + tilt);
        along = Math.min(
          this.roomAt(ux / level, uy / level, pitch + tilt, reach),
          Math.max(CHASE.closest, (level * length) / Math.cos(pitch + tilt)),
        );
        p[0] = o[0] + ax * along;
        p[1] = o[1] + ay * along;
        p[2] = o[2] + az * along;
        return;
      }
    }
    // with no room any way, drawn in along its line as far as it must be
    p[0] = o[0] + ux * along;
    p[1] = o[1] + uy * along;
    p[2] = o[2] + uz * along;
  }

  /**
   * Its aim pulled back toward the helicopter where it would leave the view, to where it is `inView` off the middle of
   * it. With room behind it that is hardly ever so, and then by a fifth of a degree, backing or climbing in a full turn; drawn up
   * over it by a structure or a wood, a point ahead of it is a point off to the side of it, and it slid off the bottom of
   * the screen.
   */
  private keepInView(f: Followed): void {
    const p = this.position,
      t = this.target;
    const ox = f.x,
      oy = f.y,
      oz = f.z + CHASE.middle;
    const away = Math.hypot(ox - p[0], oy - p[1], oz - p[2]);
    if (away === 0) return;
    const bx = (ox - p[0]) / away,
      by = (oy - p[1]) / away,
      bz = (oz - p[2]) / away;
    // from the helicopter to the aim: so far on along the way to it, and so far off to the side of that
    const dx = t[0] - ox,
      dy = t[1] - oy,
      dz = t[2] - oz;
    const on = dx * bx + dy * by + dz * bz;
    const side = Math.hypot(dx - on * bx, dy - on * by, dz - on * bz);
    const slope = Math.tan((CHASE.inView * Math.PI) / 180);
    const room = side - on * slope;
    if (room <= away * slope) return;
    const share = (away * slope) / room;
    t[0] = ox + dx * share;
    t[1] = oy + dy * share;
    t[2] = oz + dz * share;
  }

  /** How long the line from the look point is clear for, `length` long, going (ux, uy) across and tilted `pitch` up. */
  private roomAt(ux: number, uy: number, pitch: number, length: number): number {
    const c = Math.cos(pitch) * length;
    return Math.min(1, this.clearTo(ux * c, uy * c, Math.sin(pitch) * length)) * length;
  }

  /**
   * How far along the line from the look point by (dx, dy, dz) it is first as near a structure as it may be, as a share
   * of the line: one, or more, where it never is. It is looked along at `blockPoints` points, and the first near one
   * found to within its share of a halving `halvings` times.
   */
  private clearTo(dx: number, dy: number, dz: number): number {
    const o = this.from;
    const nearAt = (t: number) => this.blocks.distanceAt(o[0] + dx * t, o[1] + dy * t, o[2] + dz * t) < CHASE.offBlocks;
    let k = 1;
    while (k <= CHASE.blockPoints && !nearAt(k / CHASE.blockPoints)) k++;
    if (k > CHASE.blockPoints) return 2;
    let lo = (k - 1) / CHASE.blockPoints,
      hi = k / CHASE.blockPoints;
    for (let n = 0; n < CHASE.halvings; n++) {
      const mid = (lo + hi) / 2;
      if (nearAt(mid)) hi = mid;
      else lo = mid;
    }
    return lo;
  }

  /** The point it is drawn in toward, worked out into this, so that nothing is made each step. */
  private readonly from: Point = [0, 0, 0];

  /** The lowest it may be at (x, y): over the ground there, and over the treetops, so it is never in the land nor in a tree. */
  private lowestAt(x: number, y: number): number {
    return Math.max(this.ground.heightAt(x, y) + CHASE.minHeight, this.canopy.heightAt(x, y) + CHASE.overTrees);
  }
}

/** How fast `f` is going over the ground. */
function speedOf(f: Followed): number {
  return Math.hypot(f.vx ?? 0, f.vy ?? 0);
}

/** How low and slow `f` is in the air and not climbing away at `climb`, from nothing to one: nothing on the ground, and nothing for one that does not say how high it is. */
function lowness(f: Followed, climb: number): number {
  if (f.landed || f.height === undefined) return 0;
  const [low, high] = CHASE.overHeights,
    [still, moving] = CHASE.overSpeeds;
  return (
    (1 - smooth(low, high, f.height)) *
    (1 - smooth(still, moving, speedOf(f))) *
    (1 - smooth(0, CHASE.overClimb, climb))
  );
}

/** `from` closed on `to` by so much: its rate by the time. By `Infinity` it is `to` and nothing else, to the bit. */
function ease(from: number, to: number, by: number): number {
  return to + (from - to) * Math.exp(-by);
}

/** From nothing at `from` to one at `to`, level at both ends, so that nothing eased by it starts or stops with a jolt. */
function smooth(from: number, to: number, at: number): number {
  const k = clamp((at - from) / (to - from), 0, 1);
  return k * k * (3 - 2 * k);
}

/** An angle the short way round, from minus half a turn to half a turn. */
function wrap(angle: number): number {
  return angle - 2 * Math.PI * Math.round(angle / (2 * Math.PI));
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * The vertical field of view, in degrees, for a screen `aspect` wide to its height and seen so many degrees `wider`:
 * wider on a narrow screen, so the sides are not lost, and never past the most it widens to, however fast it is going.
 */
export function fovFor(aspect: number, wider = 0): number {
  const half = (CHASE.fov * Math.PI) / 360;
  const fov = aspect >= 1 ? CHASE.fov : (2 * Math.atan(Math.tan(half) / aspect) * 180) / Math.PI;
  return Math.min(CHASE.maxFov, fov + wider);
}
