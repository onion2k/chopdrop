/**
 * A crate on a line under the helicopter: a weight that swings, drags along what it touches and pulls back on what carries it. Hooked where it
 * stands, it hangs by its lid from the helicopter's cargo hook on a line that will slacken and will not stretch, and it falls by the same pull the
 * helicopter flies by, or it would swing past the rotor. Set down on the ground it stands there with the line slack. Without it a crate is a picture
 * under the helicopter, and a delivery is flown as if there were none.
 *
 * It knows nothing of the island or the helicopter: it is handed where the hook is, the height of the ground and what is solid, and says how it pulls.
 */
import { HELICOPTER } from './helicopter';
import { Solids, type Block } from './solids';

/** The crate and its line. Units are world units, seconds and what the helicopter's own weight is. */
export const LOAD = {
  /** How long the line is, from the hook to the crate's lid, and how high the hook is over the skids. */
  line: 6,
  hook: 0.18,
  /** How tall the crate is, and how near anything solid its middle comes. */
  tall: 1.1,
  radius: 0.9,
  /** How much longer than its line it may be stretched where it has caught on something, before it comes free of it. */
  give: 0.5,
  /** How heavy it is, of the helicopter: how much of what the line pulls the crate by is felt, and the most of that. */
  weight: 0.25,
  tugMost: 7,
  /** What the air takes, by the square of its speed, and how soon its swing under the hook is spent, a second. */
  drag: 0.004,
  damp: 0.7,
  /** What it is rubbed by on the ground, and in water, and how far into water it floats. */
  rub: 14,
  wash: 1.6,
  floats: 0.6,
  /** The longest step it is moved by at once, and the furthest the hook goes in one and is still flying: further is a teleport. */
  step: 1 / 240,
  jump: 5,
} as const;

/** Where a helicopter is, for its hook. */
interface Carrier {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

/** What it falls onto: the height of the ground, and that of the water over it, or less than any ground where there is none. */
export interface Under {
  heightAt(x: number, y: number): number;
  surfaceAt(x: number, y: number): number;
}

/** What a load knocks against: the same blocks the helicopter does, and the rings it is told, by its own size. */
export function loadSolids(blocks: readonly Block[]): Solids {
  return new Solids({ middle: LOAD.tall / 2, radius: LOAD.radius }, blocks);
}

export class Load {
  /** Where the crate's foot is, and how fast it is going. */
  x = 0;
  y = 0;
  z = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  /** Whether it hangs from the helicopter. */
  hooked = false;
  /** Whether it is standing on the ground, or floating, as of the last step. */
  resting = false;
  /** How it pulls the helicopter across the ground, as an acceleration: what the helicopter is handed for the next step. */
  tugX = 0;
  tugY = 0;
  /** How hard it struck anything solid on the last step, by how much its speed was changed. */
  knocked = 0;
  /**
   * Whether it had caught on something and is coming free: its line pulled it on through, since the line does not hold the helicopter, and until it is
   * out it knocks against nothing.
   */
  snagged = false;
  /** Where the hook was as the last step ended. */
  private readonly hook = { x: 0, y: 0, z: 0 };

  constructor(
    private readonly under: Under,
    private readonly solid?: Pick<Solids, 'collide' | 'holds'>,
  ) {}

  /** How far the hook is from the crate's lid: the line's length at the most, and less with it slack. */
  get reach(): number {
    const { hook } = this;
    return Math.hypot(hook.x - this.x, hook.y - this.y, hook.z - this.z - LOAD.tall);
  }

  /** How high its foot is over what it would stand on. */
  get height(): number {
    return this.z - this.floorAt(this.x, this.y);
  }

  /** How fast it is going. */
  get speed(): number {
    return Math.hypot(this.vx, this.vy, this.vz);
  }

  /** Hooked where it stands, its foot at (x, y, z), by the helicopter `h`; and hung under it, where the line would not reach that far. */
  take(x: number, y: number, z: number, h: Readonly<Carrier>): void {
    this.x = x;
    this.y = y;
    this.z = Math.max(z, this.floorAt(x, y));
    this.vx = this.vy = this.vz = 0;
    this.tugX = this.tugY = this.knocked = 0;
    this.snagged = false;
    this.hooked = this.resting = true;
    this.hookAt(h);
    if (this.reach > LOAD.line + LOAD.give) this.hang(h);
  }

  /** Let go of, where it is. */
  release(): void {
    this.hooked = this.snagged = false;
    this.vx = this.vy = this.vz = 0;
    this.tugX = this.tugY = this.knocked = 0;
  }

  /** Hung straight down and still, under a helicopter that has been put somewhere. */
  private hang(h: Readonly<Carrier>): void {
    this.hookAt(h);
    const { hook } = this;
    this.x = hook.x;
    this.y = hook.y;
    this.z = Math.max(this.floorAt(hook.x, hook.y), hook.z - LOAD.line - LOAD.tall);
    this.vx = h.vx;
    this.vy = h.vy;
    this.vz = h.vz;
    this.resting = this.z > hook.z - LOAD.line - LOAD.tall;
    // put in the middle of something, it comes free of it as if it had caught there
    this.snagged = this.solid?.holds(this) ?? false;
  }

  private hookAt(h: Readonly<Carrier>): void {
    this.hook.x = h.x;
    this.hook.y = h.y;
    this.hook.z = h.z + LOAD.hook;
  }

  /** What its foot stands on: the ground, or as deep in water as it floats, where that is higher. */
  floorAt(x: number, y: number): number {
    return Math.max(this.under.heightAt(x, y), this.under.surfaceAt(x, y) - LOAD.floats);
  }

  /** On by `dt` seconds, the helicopter `h` having got to where it is now. Makes nothing: it runs every step. */
  step(dt: number, h: Readonly<Carrier>): void {
    this.tugX = this.tugY = this.knocked = 0;
    if (!this.hooked) return;
    const L = LOAD;
    const { hook } = this;
    const { x: fromX, y: fromY, z: fromZ } = hook;
    const [dx, dy, dz] = [h.x - fromX, h.y - fromY, h.z + L.hook - fromZ];
    if (Math.hypot(dx, dy, dz) > L.jump) {
      this.hang(h);
      return;
    }
    const n = Math.max(1, Math.ceil(dt / L.step - 1e-9));
    const s = dt / n;
    let pulledX = 0,
      pulledY = 0;
    this.resting = false;
    for (let k = 1; k <= n; k++) {
      hook.x = fromX + (dx * k) / n;
      hook.y = fromY + (dy * k) / n;
      hook.z = fromZ + (dz * k) / n;
      // fallen, and slowed by the air
      this.vz -= HELICOPTER.pull * s;
      const air = 1 / (1 + L.drag * this.speed * s);
      this.vx *= air;
      this.vy *= air;
      this.vz *= air;
      this.x += this.vx * s;
      this.y += this.vy * s;
      this.z += this.vz * s;
      // the line, where it is out: drawn back to its length, and what of its speed is along it and out taken off, which is the pull
      const ox = hook.x - this.x,
        oy = hook.y - this.y,
        oz = hook.z - this.z - L.tall;
      const far = Math.hypot(ox, oy, oz);
      if (far > L.line) {
        const ux = ox / far,
          uy = oy / far,
          uz = oz / far;
        const over = far - L.line;
        this.x += ux * over;
        this.y += uy * over;
        this.z += uz * over;
        const out = (h.vx - this.vx) * ux + (h.vy - this.vy) * uy + (h.vz - this.vz) * uz;
        if (out > 0) {
          this.vx += ux * out;
          this.vy += uy * out;
          this.vz += uz * out;
          pulledX += ux * out;
          pulledY += uy * out;
        }
        // its swing under the hook spent
        const spent = 1 - Math.exp(-L.damp * s);
        this.vx += (h.vx - this.vx) * spent;
        this.vy += (h.vy - this.vy) * spent;
      }
      this.stand(s);
      this.strike(far - L.line);
    }
    // no lower than the ground, whatever it was knocked by
    this.z = Math.max(this.z, this.floorAt(this.x, this.y));
    const tug = L.weight / dt;
    const most = Math.min(1, L.tugMost / (Math.hypot(pulledX, pulledY) * tug || 1));
    this.tugX = -pulledX * tug * most;
    this.tugY = -pulledY * tug * most;
  }

  /** Knocked off anything solid it has run into; or, caught on it with the line `stretched` well past its length, on through it until it is out. */
  private strike(stretched: number): void {
    const { solid } = this;
    if (!solid) return;
    if ((this.snagged ||= stretched > LOAD.give && solid.holds(this))) {
      this.snagged = solid.holds(this);
      return;
    }
    const { vx, vy, vz } = this;
    if (solid.collide(this))
      this.knocked = Math.max(this.knocked, Math.hypot(this.vx - vx, this.vy - vy, this.vz - vz));
  }

  /** On the ground, or in the water, for `s` seconds: held up, and rubbed. */
  private stand(s: number): void {
    const land = this.under.heightAt(this.x, this.y);
    const afloat = this.under.surfaceAt(this.x, this.y) - LOAD.floats;
    const floor = Math.max(land, afloat);
    if (this.z > floor) return;
    this.z = floor;
    this.vz = Math.max(this.vz, 0);
    this.resting = true;
    const speed = Math.hypot(this.vx, this.vy);
    if (speed === 0) return;
    const left = afloat > land ? Math.exp(-LOAD.wash * s) : Math.max(0, speed - LOAD.rub * s) / speed;
    this.vx *= left;
    this.vy *= left;
  }
}
