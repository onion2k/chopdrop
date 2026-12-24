/**
 * The bursts of one frame, as the renderer's particles are told them: a list of `Emit` records made once and written over, filled from what a
 * stream's particles look like, in the light there is. Each thing that throws something up (`effects.ts`, `pour.ts`, `dust.ts`) puts its own in here,
 * so that the light on it, the room there is and how a kind is told are said once for all of them.
 */
import type { Emit } from 'artshape-render/game/particles';
import { KINDS } from './matter/smoke';

export type Rgb = [number, number, number];

/** What a particle of a stream looks like and does, which is the same for every particle of it. */
export interface Look {
  /** What it is drawn as: a flame and a spark are light of their own, and the rest is in the light there is. */
  kind: keyof typeof KINDS;
  /** How far from the way they are sent they may go, in metres a second any way. */
  spread: number;
  life: number;
  lifeSpread: number;
  size: number;
  growth: number;
  colour: Rgb;
  /** The colour it ages into, if it changes. */
  fade?: Rgb;
  /** How much of what is behind it one hides at its thickest, 0 to 1. */
  alpha: number;
  gravity: number;
  /** The light on it by night from what it comes from, over what the air has, and the share of that it has still when it is old: smoke is lit red by its own fire. */
  hot?: Rgb;
  keeps?: number;
  /** By how much its own colour is taken down for that light to be seen on it, which under the moon was lost in the pale of the smoke. */
  hides?: number;
  /** How much of the air's light it has by night, which left out is all of it. */
  night?: number;
  /** How many times a second it turns over, at the most, for what does. */
  tumble?: number;
}

/**
 * The light on what is thrown up: what the air has of the day's light, a share in each colour, all of it at noon and little at
 * night, and how dark it is, which brings out the fire's own light on its smoke. The renderer lights no particle and
 * no sprite, so without it smoke at midnight was as pale as at noon, and shone. `day.ts` has both.
 */
export interface OnSmoke {
  air: Readonly<Rgb>;
  dark: number;
}
export const DAYLIGHT: Readonly<OnSmoke> = { air: [1, 1, 1], dark: 0 };

/** The longest a particle of a stream lives, in seconds. */
export function longest(look: Pick<Look, 'life' | 'lifeSpread'>): number {
  return look.life * (1 + look.lifeSpread);
}

/** How far through a unit a source is born, so that sources that start together do not all emit on the same frame. */
export const phase = (i: number) => (i * 0.6180339887498949) % 1;

export class Bursts {
  /** Made once and written into, as are their arrays; the first `used` of them are this frame's. */
  readonly records: Emit[];
  used = 0;
  private light: Readonly<OnSmoke> = DAYLIGHT;
  private readonly fades: Rgb[];

  /** Room for `room` bursts in a frame, which has to be every source there is at once. */
  constructor(room: number) {
    this.fades = Array.from({ length: room }, (): Rgb => [0, 0, 0]);
    this.records = Array.from({ length: room }, (): Emit => ({
      position: [0, 0, 0],
      velocity: [0, 0, 0],
      spread: 0,
      count: 0,
      life: 0,
      lifeSpread: 0,
      size: 0,
      growth: 0,
      colour: [0, 0, 0],
      alpha: 0,
      gravity: 0,
      floor: 0,
      shape: 'disc',
      tumble: 0,
    }));
  }

  /** A frame begun, with nothing in it yet, in this light. */
  begin(light: Readonly<OnSmoke>): void {
    this.used = 0;
    this.light = light;
  }

  /**
   * The next record, filled from a look: where it is born, how fast it goes, how many and the ground it dies on. It is handed back so that what is
   * this burst's own can be written over it. Past the room there is, the burst is lost and the last record is what is handed back.
   */
  put(
    look: Look,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    count: number,
    floor: number,
  ): Emit {
    const at = Math.min(this.used, this.records.length - 1);
    const r = this.records[at];
    r.position[0] = x;
    r.position[1] = y;
    r.position[2] = z;
    r.velocity[0] = vx;
    r.velocity[1] = vy;
    r.velocity[2] = vz;
    r.spread = look.spread;
    r.count = count;
    r.life = look.life;
    r.lifeSpread = look.lifeSpread;
    r.size = look.size;
    r.growth = look.growth;
    r.alpha = KINDS[look.kind] + look.alpha;
    r.gravity = look.gravity;
    r.floor = floor;
    // only what has a shape is turned over by the renderer
    r.shape = look.kind === 'leaf' ? 'leaf' : 'disc';
    r.tumble = look.tumble ?? 0;
    this.colour(at, look, look.colour, look.fade);
    if (this.used < this.records.length) this.used++;
    return r;
  }

  /** The last burst's colour put for another: for what is thrown up off ground that is not the same everywhere. */
  tint(look: Look, colour: Readonly<Rgb>): void {
    this.colour(this.used - 1, look, colour, undefined);
  }

  private colour(at: number, look: Look, colour: Readonly<Rgb>, fade: Readonly<Rgb> | undefined): void {
    const r = this.records[at];
    // a flame is light, and what is only seen by light has what there is
    const air = look.kind === 'flame' || look.kind === 'spark' ? DAYLIGHT.air : this.light.air;
    const { hot, keeps = 0, hides = 0, night = 1 } = look;
    const { dark } = this.light;
    const has = 1 - (1 - night) * dark;
    const shown = hot ? has * (1 - hides * dark) : has;
    for (let c = 0; c < 3; c++) r.colour[c] = colour[c] * air[c] * shown + (hot ? hot[c] * dark : 0);
    r.fade = undefined;
    if (!fade) return;
    const f = this.fades[at];
    for (let c = 0; c < 3; c++) f[c] = fade[c] * air[c] * has + (hot ? hot[c] * dark * keeps : 0);
    r.fade = f;
  }
}
