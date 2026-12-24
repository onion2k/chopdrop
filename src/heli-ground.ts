/**
 * What is under the helicopter, which its white belly is lit by and its lacquer mirrors: a pad's concrete, sand, a meadow, the sea. What the
 * light bakes for the whole island has one ground in it, the colour of earth and grass, and by that a belly half a metre over grey concrete was green.
 *
 * It is worked out afresh each frame from where the helicopter is, with nothing kept of the frame before, so that one place always looks the same; what
 * keeps it from jumping is that the ground's picture is read wide, and that the edge of a pad is the softer the higher it is seen from.
 */
import { SOIL } from './day';
import { GROUND_MAP, type GroundMap } from './ground-map';
import type { Island } from './island';
import { HUES } from './props/coats';
import type { Block } from './solids';

/** How wide a square the ground's colour is kept in, in metres, and how many places along one it is read at. */
const SQUARE = { wide: 12, reads: 4 } as const;
/** How far toward grey its colour is taken, since what comes up to a machine comes from a wide ground, with earth and stalks in it and the haze over it. */
const GREYER = 0.3;
/**
 * How much of the light on the ground is left to come up to it: standing, its own shadow lies on all that its keel sees, and `least` is what comes in under it
 * from round about; from `near` to `clear` metres up that goes, till it is lit by the ground as anything is.
 */
export const LEFT = { least: 0.2, near: 0.4, clear: 6 } as const;
/** How much of the light on the ground is left to come up to a place `up` over it, or to be seen in the lacquer there by a way that is so long. */
export function leftFrom(up: number): number {
  const t = Math.min(1, Math.max(0, (up - LEFT.near) / (LEFT.clear - LEFT.near)));
  return LEFT.least + (1 - LEFT.least) * t * t * (3 - 2 * t);
}

/** How many floats are told of it: what colour it is, for the light the soil gives back, and how high it lies. */
export const BENEATH = 4;

/** What stands on the ground and is concrete on top: a pad, round, or the top of something built, `long` by `wide` from its middle. */
interface Floor {
  x: number;
  y: number;
  top: number;
  long: number;
  wide: number;
  cos: number;
  sin: number;
  round: boolean;
}

/** The ground as high as it is anywhere, and the water over it, less than any height where there is none. */
export interface Lie {
  heightAt(x: number, y: number): number;
  surfaceAt(x: number, y: number): number;
}

export class HeliGround {
  private readonly colour: Float32Array;
  private readonly cols: number;
  private readonly rows: number;
  private readonly floors: Floor[];

  constructor(
    map: Pick<GroundMap, 'layers' | 'span'>,
    private readonly bounds: Island['bounds'],
    pads: readonly Readonly<Island['pads'][number]>[],
    blocks: readonly Readonly<Block>[],
    private readonly lie: Lie,
  ) {
    this.cols = Math.ceil((bounds.maxX - bounds.minX) / SQUARE.wide);
    this.rows = Math.ceil((bounds.maxY - bounds.minY) / SQUARE.wide);
    this.colour = squares(map, bounds, this.cols, this.rows);
    this.floors = [
      ...pads.map(({ x, y, z, radius }) => ({ x, y, top: z, long: radius, wide: radius, cos: 1, sin: 0, round: true })),
      ...blocks.map((b) => ({
        x: b.x,
        y: b.y,
        top: b.z + b.height,
        long: b.length / 2,
        wide: b.width / 2,
        cos: Math.cos(b.yaw),
        sin: Math.sin(b.yaw),
        round: false,
      })),
    ];
  }

  /** What is under a helicopter whose skids are at (x, y, z), into `out` from `at` on, as `ours.under` has it. Makes nothing. */
  tell(out: Float32Array, at: number, { x, y, z }: Readonly<{ x: number; y: number; z: number }>): void {
    this.land(out, at, x, y);
    let level = Math.max(this.lie.heightAt(x, y), this.lie.surfaceAt(x, y));
    for (const f of this.floors) {
      const over = z - f.top;
      if (over < -0.5) continue;
      const dx = x - f.x,
        dy = y - f.y;
      const along = Math.abs(dx * f.cos + dy * f.sin),
        across = Math.abs(dy * f.cos - dx * f.sin);
      const past = f.round ? Math.hypot(along, across) - f.long : Math.max(along - f.long, across - f.wide);
      // how much of what it sees below it is this: all of it standing on it, and less the higher, and it comes in over a wider edge
      const soft = 1.4 + Math.max(0, over) * 0.7;
      if (past >= soft) continue;
      const on = ease((soft - past) / (2 * soft));
      const least = Math.min(f.long, f.wide);
      const share = (on * least * least) / (least * least + over * over);
      for (let k = 0; k < 3; k++) out[at + k] += (HUES.concrete[k] / SOIL[k] - out[at + k]) * share;
      if (f.top > level) level += (f.top - level) * on;
    }
    out[at + 3] = level;
  }

  /** The land's own colour at (x, y), of the four squares it lies between, and past the edge of the map the sea's there. */
  private land(out: Float32Array, at: number, x: number, y: number): void {
    const { bounds, cols, rows, colour } = this;
    const fx = Math.min(cols - 1, Math.max(0, (x - bounds.minX) / SQUARE.wide - 0.5));
    const fy = Math.min(rows - 1, Math.max(0, (y - bounds.minY) / SQUARE.wide - 0.5));
    const i = Math.min(cols - 2, fx | 0),
      j = Math.min(rows - 2, fy | 0);
    const u = fx - i,
      v = fy - j;
    const q = 3 * (j * cols + i),
      next = 3 * cols;
    for (let k = 0; k < 3; k++) {
      const here = colour[q + k] * (1 - u) + colour[q + 3 + k] * u;
      const beyond = colour[q + next + k] * (1 - u) + colour[q + next + 3 + k] * u;
      out[at + k] = here * (1 - v) + beyond * v;
    }
  }
}

const ease = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/** The ground's picture in squares, each a share of what the soil gives back, as the light has it. */
function squares(
  { layers, span }: Pick<GroundMap, 'layers' | 'span'>,
  bounds: Island['bounds'],
  cols: number,
  rows: number,
): Float32Array {
  const out = new Float32Array(cols * rows * 3);
  const { side } = GROUND_MAP;
  const { wide, reads } = SQUARE;
  // where the reads along one side of the island are in the pictures, and in which half of them, worked out once for them all
  const alongOf = (from: number, to: number, many: number) =>
    Array.from({ length: many * reads }, (_, r) => {
      const w = Math.min(to - 1, from + ((r + 0.5) * wide) / reads);
      return {
        texel: Math.floor((w / span - Math.floor(w / span)) * side) & (side - 1),
        half: w >= (from + to) / 2 ? 1 : 0,
      };
    });
  const along = alongOf(bounds.minX, bounds.maxX, cols),
    up = alongOf(bounds.minY, bounds.maxY, rows);
  up.forEach((y, j) => {
    const row = 3 * cols * Math.floor(j / reads);
    for (let i = 0; i < along.length; i++) {
      const { data, albedo } = layers[along[i].half + 2 * y.half];
      const o = 4 * (y.texel * side + along[i].texel),
        q = row + 3 * ((i / reads) | 0);
      for (let k = 0; k < 3; k++) out[q + k] += data[o + k] * albedo[k];
    }
  });
  const share = 2 / 255 / (reads * reads);
  for (let q = 0; q < out.length; q += 3) {
    const grey = (0.2126 * out[q] + 0.7152 * out[q + 1] + 0.0722 * out[q + 2]) * GREYER;
    for (let k = 0; k < 3; k++) out[q + k] = ((out[q + k] * (1 - GREYER) + grey) * share) / SOIL[k];
  }
  return out;
}

/** The same for a shader that has `ours` in it: how much is left of the light from below over so long a way. */
export const HELI_GROUND = /* wgsl */ `
fn heliLeft(far: f32) -> f32 { return mix(${LEFT.least.toFixed(3)}, 1.0, smoothstep(${LEFT.near.toFixed(3)}, ${LEFT.clear.toFixed(3)}, far)); }
`;
