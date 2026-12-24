/**
 * Which of the lamps light a tree the most. A tree is told of two at the most, and its leaves are lit by those and no others, since a leaf asked to look at every
 * lamp on the island would cost more than all the rest of its light: so the two have to be the right ones, by the same sum the shader does.
 */
import { LAMP_BITS, LAMPS } from './leaf-matter';

/** A lamp, as far as a tree is lit by it: one with a `cone` shines only along its `direction`, whole within the first of the two angles from it, in degrees, and not at all past the second. */
export interface Lamp {
  position: readonly number[];
  radius: number;
  intensity: number;
  direction?: readonly number[];
  cone?: readonly number[];
}

/** The least a lamp has to light a tree to be told of, and how dim beside the first a second is not seen. */
const LEAST = 0.05;
const BESIDE = 0.1;

export class LitBy {
  /** Of each lamp's cone, the two angles, in radians. */
  private readonly inner = new Float64Array(LAMPS);
  private readonly outer = new Float64Array(LAMPS);
  private lamps: readonly Lamp[] = [];
  private shining = 0;

  /** `half` is how far off a lamp is half as bright, in metres. */
  constructor(private readonly half: number) {}

  /** The first `shining` of `lamps` are lit this frame. */
  set(lamps: readonly Lamp[], shining: number): void {
    if (shining > LAMPS) throw new Error(`a tree can be told of ${LAMPS} lamps, and there are ${shining}`);
    this.lamps = lamps;
    this.shining = shining;
    for (let k = 0; k < shining; k++) {
      const { cone } = lamps[k];
      this.inner[k] = cone ? (cone[0] * Math.PI) / 180 : Math.PI;
      this.outer[k] = cone ? (cone[1] * Math.PI) / 180 : Math.PI;
    }
  }

  /** How brightly the `k`th lights the best lit part of a thing that reaches `reach` about a place. */
  private at(k: number, x: number, y: number, z: number, reach: number): number {
    const { position, radius, intensity, direction, cone } = this.lamps[k];
    const dx = x - position[0];
    const dy = y - position[1];
    const dz = z - position[2];
    const off = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const far = Math.max(0, off - reach);
    if (far >= radius) return 0;
    const left = 1 - (far * far) / (radius * radius);
    const light = (intensity * left * left) / (1 + (far * far) / (this.half * this.half));
    if (!cone || !direction || off <= reach) return light;
    // the angle to the nearest edge of it, and not to its middle, or half a tree in the beam would be dark
    const along = (dx * direction[0] + dy * direction[1] + dz * direction[2]) / off;
    const angle = Math.max(0, Math.acos(Math.max(-1, Math.min(1, along))) - Math.asin(reach / off));
    if (angle >= this.outer[k]) return 0;
    const [from, to] = [Math.cos(this.outer[k]), Math.cos(this.inner[k])];
    const s = Math.min(1, (Math.cos(angle) - from) / (to - from));
    return light * s * s * (3 - 2 * s);
  }

  /** The one or two that light it the most, each told as one more than its place, the first in the low bits: nought where none does. */
  choose(x: number, y: number, z: number, reach: number): number {
    let [first, second, most, next] = [0, 0, LEAST, LEAST];
    for (let k = 0; k < this.shining; k++) {
      const light = this.at(k, x, y, z, reach);
      if (light > most) {
        second = first;
        next = most;
        first = k + 1;
        most = light;
      } else if (light > next) {
        second = k + 1;
        next = light;
      }
    }
    return next > most * BESIDE ? first + 2 ** LAMP_BITS * second : first;
  }
}
