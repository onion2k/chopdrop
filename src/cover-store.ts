/**
 * The things that stand and lie on the ground, as they are kept: for each, the eight words its shader reads (`cover-things-pass.ts`)
 * and, beside them, the few numbers it is chosen by each frame, which the shader's are packed too tightly to be read back for. It is made once at its
 * size, and a thing is written over where it is.
 */

/** Words the shader reads of a thing, and numbers it is chosen by: where it is, its size, how far off it is seen, and its place in the order things are thinned in. */
export const THING = 8,
  TOLD = 6;

/** The most of each that the packing can say. */
export const MOST = { size: 16, reach: 512, slope: 4, tall: 2 } as const;

/** One thing, all there is to say of it: one record, written over for each. */
export interface Thing {
  /** Which shape it is, by its place in `SHAPES`. */
  shape: number;
  x: number;
  y: number;
  z: number;
  /** How large, and how tall for that. */
  size: number;
  tall: number;
  yaw: number;
  /** A chance of its own, 0 to 1, and its place in the order things are thinned in, of which none is in all it is drawn as. */
  chance: number;
  rank: number;
  /** The rise of the ground along x and y, and how much it stands with the ground and not with the sky. */
  gx: number;
  gy: number;
  lie: number;
  /** A plant's own colour, or the ground's where a stone lies. */
  r: number;
  g: number;
  b: number;
  /** How many of a plant's leaves are dead, how much moss is on a stone, or how bleached wood is. */
  about: number;
  /** How far off it is seen, and how far the air moves it. */
  reach: number;
  give: number;
  /** How much of the sky a plant sees past what stands over it. */
  open: number;
}

export const newThing = (): Thing => ({
  shape: 0,
  x: 0,
  y: 0,
  z: 0,
  size: 1,
  tall: 1,
  yaw: 0,
  chance: 0,
  rank: 0,
  gx: 0,
  gy: 0,
  lie: 0,
  r: 0,
  g: 0,
  b: 0,
  about: 0,
  reach: 0,
  give: 0,
  open: 1,
});

const share = (x: number, most: number): number => Math.round(Math.min(1, Math.max(0, x)) * most);
const byte = (x: number): number => share(x, 255);
const half = (x: number): number => share(x, 65535);
const signed = (x: number): number => Math.round(Math.min(1, Math.max(-1, x)) * 32767) & 0xffff;

export class Things {
  readonly words: Uint32Array<ArrayBuffer>;
  private readonly places: Float32Array<ArrayBuffer>;
  readonly told: Float32Array;
  readonly shapes: Uint8Array;

  constructor(readonly room: number) {
    const data = new ArrayBuffer(room * THING * 4);
    this.words = new Uint32Array(data);
    this.places = new Float32Array(data);
    this.told = new Float32Array(room * TOLD);
    this.shapes = new Uint8Array(room);
  }

  put(n: number, t: Readonly<Thing>): void {
    const { words, places, told } = this;
    const o = n * THING;
    places[o] = t.x;
    places[o + 1] = t.y;
    places[o + 2] = t.z;
    words[o + 3] = half(t.size / MOST.size) | (half(t.reach / MOST.reach) << 16);
    words[o + 4] = signed(t.gx / MOST.slope) | (signed(t.gy / MOST.slope) << 16);
    const turn = t.yaw / (2 * Math.PI);
    words[o + 5] =
      byte(turn - Math.floor(turn)) | (byte(t.chance) << 8) | (byte(t.tall / MOST.tall) << 16) | (byte(t.lie) << 24);
    words[o + 6] =
      byte(Math.sqrt(t.r)) | (byte(Math.sqrt(t.g)) << 8) | (byte(Math.sqrt(t.b)) << 16) | (byte(t.about) << 24);
    words[o + 7] = byte(t.give) | (byte(t.open) << 8);
    const p = n * TOLD;
    told[p] = t.x;
    told[p + 1] = t.y;
    told[p + 2] = t.z;
    told[p + 3] = t.size;
    told[p + 4] = t.reach;
    told[p + 5] = t.rank;
    this.shapes[n] = t.shape;
  }

  /** The `n`-th thing of `from` put at the `to`-th place of this. */
  copy(from: Things, n: number, to: number): void {
    for (let k = 0; k < THING; k++) this.words[to * THING + k] = from.words[n * THING + k];
    for (let k = 0; k < TOLD; k++) this.told[to * TOLD + k] = from.told[n * TOLD + k];
    this.shapes[to] = from.shapes[n];
  }
}

/** A thing as its shader has it. */
export const THING_WGSL = /* wgsl */ `
struct Thing { at: vec3f, sized: u32, slope: u32, lies: u32, colour: u32, give: u32 };
`;
