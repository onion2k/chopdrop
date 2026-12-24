/**
 * What our lines in the renderer's shaders are told each frame that the renderer has no place for. The time of the game, and how much of it has gone since the last frame; where in a run the frame
 * is, by which what is drawn as a scatter of whole pixels is scattered otherwise each frame; whether the water has its finest ripples and what
 * stands round it seen in it, which a machine that is behind goes without; how far apart the screen's pixels are against those it is drawn with, as
 * a share and as the level of a picture (`matter/finer.ts`). The sky of the hour, which has more in it than the renderer's two colours. And where
 * the helicopter is and what its lamps are doing, by which it is told what of the light it takes and gives. Where the smoke of each fire stands, for what is behind it. And last the weather, for the shaders that have it (`matter/weathered.ts`). A small buffer of our own, bound beside
 * the renderer's things wherever a shader of ours reads it.
 */
import type { Light } from './day';
import type { Weather } from './weather';

export const OURS = {
  /** The binding it has beside the scene's own, the sky's, the haze's, the particles' and the film's. */
  scene: 14,
  sky: 3,
  haze: 6,
  puffs: 4,
  film: 4,
  floats: 84,
  /** How many fires' smoke is told. */
  smokes: 3,
} as const;

/** How the shaders have it, at `binding` of the group the renderer's own things are in. What each is of the sky is said in `Light`. */
export const oursWGSL = (binding: number) => /* wgsl */ `
struct Ours {
  sun: vec3f, time: f32,
  grain: f32, ripples: f32, fine: f32, finer: f32,
  sunward: vec3f, height: f32,
  leeward: vec3f, glow: f32,
  zenith: vec3f, stars: f32,
  moon: vec3f, dark: f32,
  beam: vec3f, level: f32,
  cloudLit: vec3f, since: f32,
  cloudShade: vec3f, shine: f32,
  disc: vec3f, lane: f32,
  // the helicopter's hub, and how much of a disc its blades are; its up, and where they have got to; its nose's way, and how far they turn while an eye is open
  mast: vec4f, up: vec4f, ahead: vec4f,
  // how bright its strobes are, the beacon on its fin and the one under its belly, and how dark it is
  flash: vec4f,
  // the ground under it, as heli-ground.ts tells it: its colour, for each of what the light has the soil give back, and how high it lies
  under: vec4f,
  // how far the smoke of a fire leans, part of the way up and near its top; and where each stands and how thick it is, as column.ts tells it
  lean: vec4f, smokes: array<vec4f, ${OURS.smokes}>,
  // the weather, as weather.ts has it: how hard it rains, how wet everything is, how much of a storm it is, and how much of the sky is under one cloud
  weather: vec4f,
  // how much of a glint what gives the light makes, which from behind the cloud is none and from a stroke of lightning is all of it
  struck: vec4f,
};
@group(0) @binding(${binding}) var<uniform> ours: Ours;
/** A number from 0 to 1 for a pixel, unlike its neighbours' and unlike its own a frame ago. */
fn grainAt(p: vec2f) -> f32 { return fract(52.9829189 * fract(0.06711056 * p.x + 0.00583715 * p.y) + ours.grain); }
`;

/** Where the helicopter's part of it begins, in floats, and where the smoke's does: each written by itself. */
const CRAFT_AT = 40;
const SMOKE_AT = 60;
/** And the weather's, after the smoke of so many fires as there is room for. */
const WEATHER_AT = SMOKE_AT + 4 + 4 * OURS.smokes;

export class Ours {
  readonly buffer: GPUBuffer;
  /** Whether the water has all there is to it, 1, or only what a slow machine can draw of it, 0: the page has it from the rung it is on. */
  ripples = 1;
  private readonly data = new Float32Array(CRAFT_AT);
  /** The weather as it was last told: none, as the buffer is made. */
  private readonly sky = new Float32Array(8);

  constructor(private readonly device: GPUDevice) {
    this.buffer = device.createBuffer({
      label: 'ours',
      size: OURS.floats * 4,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
  }

  /** The helicopter's, for the frame, once it is put where it is: `craft` is its five rows of the above, as `heli-draw.ts` made them. */
  carry(craft: Float32Array): void {
    this.device.queue.writeBuffer(this.buffer, CRAFT_AT * 4, craft as Float32Array<ArrayBuffer>);
  }

  /** The weather, for the frame, and how much of a glint is left in the light of it. */
  weather({ rain, wet, storm, cover }: Readonly<Weather>, { glints }: Readonly<Light>): void {
    const { sky } = this;
    if (sky[0] === rain && sky[1] === wet && sky[2] === storm && sky[3] === cover && sky[4] === glints) return;
    sky[0] = rain;
    sky[1] = wet;
    sky[2] = storm;
    sky[3] = cover;
    sky[4] = glints;
    this.device.queue.writeBuffer(this.buffer, WEATHER_AT * 4, sky);
  }

  /** Where the smoke of the fires stands, for the frame: four rows, as `column.ts` made them. */
  smoke(told: Float32Array): void {
    this.device.queue.writeBuffer(this.buffer, SMOKE_AT * 4, told as Float32Array<ArrayBuffer>);
  }

  /**
   * The frame's: the `light` of the hour, the game's `time` in seconds, its `grain`, 0 to 1, how many pixels are drawn each way for one of the
   * screen's, and how long it is `since` the last, in seconds of the game, or nothing where there was none it goes on from.
   */
  write(light: Readonly<Light>, time: number, grain: number, fine: number, since: number): void {
    const { data } = this;
    data[4] = grain;
    data[5] = this.ripples;
    data[6] = fine;
    data[7] = Math.log2(fine);
    this.put(0, light.sunAt, time);
    this.put(8, light.sunward, light.skyHeight);
    this.put(12, light.leeward, light.glow);
    this.put(16, light.zenith, light.stars);
    this.put(20, light.moonAt, light.dark);
    this.put(24, light.beam, light.level);
    this.put(28, light.cloudLit, since);
    this.put(32, light.cloudShade, light.shine);
    this.put(36, light.disc, light.lane);
    this.device.queue.writeBuffer(this.buffer, 0, data);
  }

  private put(at: number, three: Readonly<Light['zenith']>, one: number): void {
    this.data[at] = three[0];
    this.data[at + 1] = three[1];
    this.data[at + 2] = three[2];
    this.data[at + 3] = one;
  }
}
