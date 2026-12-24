/**
 * The clouds as they are drawn: a bank of them with their floors at one height or near it, gone through a stride at a time, so that near the level they stand behind one
 * another, and overhead they pass. Each frame begins its strides somewhere else in the first, and it is by many frames laid together that they are smooth.
 *
 * They are drawn into a picture of their own of one size, and the sky's shader lays that over the stars and the sun: they are soft, and going through them
 * for a sixth of a sharp screen's pixels is a sixth of what they cost. Each frame looks from somewhere else in each of those, too, which is how the edge of
 * one is nearly as fine as the screen's.
 *
 * That picture is settled by itself, each frame an eighth part of it and the rest what the last one had where this looks. The screen's own settling (`settled.ts`) holds what it
 * keeps to the colours round a place, which here all come out of one or two of these texels and are alike: it took the scatter for something new, and whenever the view moved
 * the clouds had combs along their edges. Nothing but clouds is in this one, all of them far off, so there is nothing in it to leave a ghost.
 */
import { invertInto } from 'artshape-render/game/sky';
import { AIR } from './matter/air';
import { CLOUD, CLOUD_PICTURE, DRIFT, ON_SKY } from './matter/clouds';
import { oursWGSL } from './ours';

/** How many frames there are in the picture of them, once there have been so many since the last that had nothing to do with it. */
export const SETTLED = 9;
/** The share of the picture that is the `n`th frame's: all of the first's, and then each as much as any of those before it, until there are enough. */
export const partOf = (n: number): number => 1 / Math.min(Math.max(n, 1), SETTLED);

/**
 * How many times over a place is gone through that the last picture did not have, as one just come in over the edge of the view: from so many starts, evenly apart. Gone through once
 * it would be a scatter of crumbs, and as the view turns there is always such a strip along that edge.
 */
export const AT_ONCE = 6;

/** Floats of the camera's: the way out of the picture, the eye, the share, the size, and the way into the last one. */
const LENS = { eye: 16, part: 19, size: 20, last: 24, floats: 40 };

/** How many texels each way in the block they are heaped of. */
const SIDE = 64;

/**
 * What a cloud is heaped of: a small block of round lumps, one size on another, that comes round every way. The broad noise says where the clouds are and is flat,
 * and drawn up into the air it hung in curtains.
 */
const SHAPES = /* wgsl */ `
@group(0) @binding(0) var made: texture_storage_3d<rgba8unorm, write>;
fn chance(p: vec3f, s: f32) -> vec3f {
  var q = fract((p + s * 17.3) * vec3f(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yxx) * q.zyx);
}
/** Lumps, so many across: 1 at the middle of one and falling away to where it meets the next. */
fn lumps(at: vec3f, across: f32, s: f32) -> f32 {
  let p = at * across; let cell = floor(p); var least = 9.0;
  for (var z = -1; z <= 1; z++) { for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let c = cell + vec3f(f32(x), f32(y), f32(z));
    let d = c + chance(c - floor(c / across) * across, s) - p;
    least = min(least, dot(d, d));
  } } }
  return clamp(1.0 - sqrt(least), 0.0, 1.0);
}
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let at = (vec3f(id) + 0.5) / ${SIDE}.0;
  let a = lumps(at, 4.0, 1.0); let b = lumps(at, 8.0, 2.0); let c = lumps(at, 16.0, 3.0);
  textureStore(made, id, vec4f(a * 0.6 + b * 0.27 + c * 0.13, b * 0.65 + c * 0.35, c, a));
}
`;

/**
 * The clouds, and the last picture of them laid under this one. `cloudLean` is where in a texel this frame looks, in texels from its middle. Where the middle of a texel was in the
 * last picture is looked for by where on the clouds' floor it is, since going under them they pass; that is read by a curve through the four texels each way and not a line between
 * two (`skWere`, without the corners), or read over and over as the view turns they are smeared; and what is no number is let go, or it would be there for good.
 *
 * What came in over the edge a few frames ago has only those few in it, however long the rest of the picture has stood, so this frame counts for the more there. How many is told by how far
 * in from that edge it is, and how far it goes in a frame.
 */
export const CLOUDS_WGSL = /* wgsl */ `
struct Lens { inverse: mat4x4f, eye: vec3f, part: f32, size: vec2f, last: mat4x4f };
${oursWGSL(0)}
@group(0) @binding(1) var<uniform> lens: Lens;
@group(0) @binding(2) var skyNoise: texture_2d<f32>;
@group(0) @binding(3) var skyShapes: texture_3d<f32>;
@group(0) @binding(4) var skySampler: sampler;
@group(0) @binding(5) var were: texture_2d<f32>;
@group(0) @binding(6) var plain: sampler;
${AIR}${ON_SKY}
fn cloudLean() -> vec2f { return fract(ours.grain * vec2f(1.0, 3.0) + 0.0625) - 0.5; }
const FLOOR: f32 = ${CLOUD.floor.toFixed(1)};
const TALL: f32 = ${CLOUD.tall.toFixed(1)};
/** How far one floor is from the next, at the most, in shares of the tallest; and how low the lowest of any cloud comes, from where they are looked for. */
const SAG: f32 = 0.08;
const FOOT: f32 = -0.14;
/** Where there is so little that no lump there could be cloud, and it is gone past the faster the less there is. */
const CLEAR: f32 = -1.1;
/**
 * How deep in a cloud a place is, 0 at its skin and under it outside. They are heaped the higher the more of a cloud there is below, and no steeper than a heap
 * stands. Their floors are at one height on the whole, as fair-weather clouds' are, but each a little over or under the next, bellied and lumped: ruled off at
 * one level they would be so many slabs, and stand in rows by night.
 */
fn skCloud(p: vec3f, t: f32, fine: f32) -> f32 {
  let told = mtTold(p.xy, t, 3.4);
  let up = (p.z - FLOOR) / TALL - clamp(0.2 * told.y, -SAG, SAG);
  if (up < -0.07) { return CLEAR; }
  // told by a broader picture of them than the ground's, since a small dent in one would be drawn up it from floor to top
  let q = p.xy / ${CLOUD.wide.toFixed(1)} + ${DRIFT} * t;
  // out past the island there are fewer of them, in companies, or the low sky would be all cloud, seen so along it
  let away = smoothstep(1800.0, 6000.0, length(p.xy));
  let there = told.x - 0.17 * away;
  // the tallest are rounded off short of as high as they are looked for, or their tops would be flat
  let high = up * up;
  let heap = (there - ${(CLOUD.from + 0.018).toFixed(3)}) * 6.0 + 0.5 * (1.0 - smoothstep(0.0, 0.34, up)) - 1.1 * high - 1.4 * high * high * high;
  if (heap < CLEAR) { return heap; }
  // its floor is close by, however little of a cloud there is under it, so it is never told as far off, or a low ray would leap in past it
  let much = heap - 3.0 * smoothstep(0.03, -0.06, up);
  if (much < CLEAR) { return CLEAR; }
  let r = vec3f(q * 3.0, p.z / 1733.0);
  // its floor is lumped as well, but by a third as much
  let skin = mix(0.35, 1.0, smoothstep(0.0, 0.12, up));
  // broad at the foot, and heaped only as far as there is cloud under it to be heaped on, or bits of it hang by themselves in the air
  let borne = smoothstep(-1.0, 0.2, much + 1.1 * high);
  var deep = much + (textureSampleLevel(skyShapes, skySampler, r, 0.0).r - 0.46) * 3.8 * skin * borne;
  if (fine > 0.0 && abs(deep) < 0.9) {
    deep += (textureSampleLevel(skyShapes, skySampler, r * 3.7, 0.0).r - 0.46) * 1.7 * mix(0.45, 1.0, skin) * fine;
    // and overhead, where they are near enough for it to be seen, smaller ones again
    if (fine > 0.6) { deep += (textureSampleLevel(skyShapes, skySampler, r.yzx * 13.3, 0.0).r - 0.46) * 0.7 * mix(0.6, 1.0, skin) * smoothstep(0.6, 0.85, fine); }
  }
  return max(deep, CLEAR);
}
/**
 * The clouds along a ray, begun so far into the first stride: their light, and what is seen through them. It goes along by strides until it is in one, comes back to the skin of it, lights that,
 * and goes on behind only as far as it can be seen through.
 */
fn skClouds(eye: vec3f, dir: vec3f, start: f32) -> vec4f {
  let t = ours.time;
  let near = max(FLOOR + FOOT * TALL - eye.z, 1.0) / dir.z;
  let far = max(FLOOR + (1.0 + SAG) * TALL - eye.z, 1.0) / dir.z;
  let stride = clamp((far - near) / 18.0, 52.0, 330.0);
  let fine = exp(-near / 9000.0);
  var at = near + stride * start;
  var last = near - 2.0;
  var through = 1.0; var light = vec3f(0.0);
  let facing = max(dot(dir, ours.beam), 0.0);
  for (var i = 0; i < 22; i++) {
    if (at > far || through < 0.04) { break; }
    let deep = skCloud(eye + dir * at, t, fine);
    if (deep > 0.0) {
      var out = last; var skin = at;
      for (var k = 0; k < 3; k++) {
        let mid = 0.5 * (out + skin);
        if (skCloud(eye + dir * mid, t, fine) > 0.0) { skin = mid; } else { out = mid; }
      }
      let p = eye + dir * skin;
      let up = (p.z - FLOOR) / TALL;
      let whole = smoothstep(0.0, 0.3, skCloud(p + dir * 120.0, t, 0.0));
      // a little way toward the sun it is out of the cloud where the skin faces it, and deeper in where that is turned away; and further on, what else shades it
      let faces = smoothstep(0.8, -1.5, skCloud(p + ours.beam * 55.0, t, fine));
      let over = max(skCloud(p + ours.beam * 260.0, t, 0.0), 0.0);
      let sun = 0.03 + 1.05 * mix(0.08, 1.0, faces) * exp(-1.6 * over);
      // the light that comes on through a thin edge, about the sun
      let rim = 1.0 + 2.8 * pow(facing, 6.0) * (1.0 - whole);
      // what light the sky gives it comes from above: less under a brow of it, and least on its floor, which is as dark as there is cloud over it
      let open = smoothstep(1.3, -0.9, skCloud(p + vec3f(0.0, 0.0, 130.0), t, 0.0));
      let colour = ours.cloudLit * sun * rim + ours.cloudShade * (mix(0.5, 1.25, open) * mix(0.7, 1.0, smoothstep(-0.02, 0.28, up)));
      light += through * whole * colour;
      through *= 1.0 - whole;
      at = skin + 260.0;
    }
    last = at;
    // well clear of any it goes further at once
    at += stride + 140.0 * max(CLEAR - deep, 0.0);
  }
  // the air between takes the far ones, what they hide with what is seen of them, and none stands on the level: or one lost in the haze still cuts the sun behind it
  let air = exp(-near / 24000.0) * smoothstep(0.012, 0.04, dir.z);
  let had = 1.0 - through;
  return vec4f(light * air, 1.0 - had * air);
}
fn skWere(uv: vec2f) -> vec4f {
  let at = uv * lens.size; let mid = floor(at - 0.5) + 0.5; let f = at - mid;
  let a = f * (-0.5 + f * (1.0 - 0.5 * f)); let b = 1.0 + f * f * (-2.5 + 1.5 * f); let c = f * (0.5 + f * (2.0 - 1.5 * f)); let d = f * f * (-0.5 + 0.5 * f);
  let two = b + c; let on = (mid + c / two) / lens.size; let before = (mid - 1.0) / lens.size; let after = (mid + 2.0) / lens.size;
  let sum = textureSampleLevel(were, plain, on, 0.0) * two.x * two.y
    + textureSampleLevel(were, plain, vec2f(before.x, on.y), 0.0) * a.x * two.y + textureSampleLevel(were, plain, vec2f(after.x, on.y), 0.0) * d.x * two.y
    + textureSampleLevel(were, plain, vec2f(on.x, before.y), 0.0) * two.x * a.y + textureSampleLevel(were, plain, vec2f(on.x, after.y), 0.0) * two.x * d.y;
  let all = sum / (two.x * two.y + (a.x + d.x) * two.y + two.x * (a.y + d.y));
  return vec4f(max(all.rgb, vec3f(0.0)), clamp(all.a, 0.0, 1.0));
}
/** The way out through a place on the picture. */
fn skWay(uv: vec2f) -> vec3f {
  let far = lens.inverse * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 1.0, 1.0);
  return normalize(far.xyz / far.w - lens.eye);
}
@vertex fn vsMain(@builtin(vertex_index) v: u32) -> @builtin(position) vec4f {
  return vec4f(vec2f(f32((v << 1u) & 2u), f32(v & 2u)) * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn fsMain(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let here = pos.xy / lens.size;
  let mid = skWay(here);
  if (mid.z < 0.012) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let on = lens.last * vec4f(lens.eye + mid * (max(FLOOR + 200.0 - lens.eye.z, 1.0) / mid.z), 1.0);
  let uv = vec2f(on.x, -on.y) / on.w * 0.5 + 0.5;
  var was = vec4f(0.0); var part = lens.part; var times = 1;
  if (part < 1.0) {
    let had = on.w > 0.0 && all(uv >= vec2f(0.0)) && all(uv <= vec2f(1.0));
    if (had) { was = skWere(uv); }
    if (!had || !(was.a >= 0.0 && was.a <= 1.0)) {
      was = vec4f(0.0); part = 1.0; times = ${AT_ONCE};
    } else {
      let went = uv - here;
      let left = select(uv, 1.0 - uv, went > vec2f(0.0)) / max(abs(went), vec2f(1e-6));
      let before = floor(min(left.x, left.y));
      part = max(part, 1.0 / (${AT_ONCE}.0 + 1.0 + before));
    }
  }
  var now = vec4f(0.0);
  for (var k = 0; k < times; k++) {
    let share = f32(k) / f32(times);
    let lean = fract(cloudLean() + 0.5 + share * vec2f(1.0, 2.0)) - 0.5;
    now += skClouds(lens.eye, skWay((pos.xy + lean) / lens.size), fract(grainAt(pos.xy) + share));
  }
  return mix(was, now / f32(times), part);
}
`;

/** The camera, as far as the clouds are seen by it. */
export interface Eye {
  readonly position: ArrayLike<number>;
  readonly viewProjection: Float32Array;
}

/**
 * The way `m` lays the world on a screen, into `out`, for a picture that lies on its side: what is across the screen goes down the picture, and what is down
 * it across.
 */
export function onItsSide(out: Float32Array, m: ArrayLike<number>): Float32Array {
  for (let k = 0; k < 16; k += 4) {
    const across = m[k];
    out[k] = -m[k + 1];
    out[k + 1] = -across;
    out[k + 2] = m[k + 2];
    out[k + 3] = m[k + 3];
  }
  return out;
}

const NAMED = { label: 'clouds' };

export class CloudBank {
  /** Their light, and in its fourth the share of what is behind them that is seen. */
  readonly picture: GPUTexture;
  /** The same as the last frame left it. */
  private readonly were: GPUTexture;
  private readonly from: GPUTexelCopyTextureInfo;
  private readonly to: GPUTexelCopyTextureInfo;
  private readonly size: [number, number];
  /** How many frames there are in it. */
  private settled = 0;
  private readonly shapes: GPUTexture;
  private readonly lens: GPUBuffer;
  private readonly numbers = new Float32Array(LENS.floats);
  /** How the picture has the world, and whether it lies on its side to the screen. */
  private readonly laid = new Float32Array(16);
  turned = false;
  private readonly pass: GPURenderPassDescriptor;
  private pipeline: GPURenderPipeline | null = null;
  private bound: GPUBindGroup | null = null;

  /** `upright` for a screen that is taller than it is wide, as a phone's is held: the picture is then made the same way. */
  constructor(
    private readonly device: GPUDevice,
    upright = false,
  ) {
    const { long, short } = CLOUD_PICTURE;
    this.size = upright ? [short, long] : [long, short];
    this.numbers.set(this.size, LENS.size);
    const picture = (label: string, usage: number) =>
      device.createTexture({
        label,
        size: this.size,
        format: 'rgba16float',
        usage: usage | GPUTextureUsage.TEXTURE_BINDING,
      });
    this.picture = picture('clouds', GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC);
    this.were = picture('clouds, the last', GPUTextureUsage.COPY_DST);
    this.from = { texture: this.picture };
    this.to = { texture: this.were };
    this.shapes = device.createTexture({
      label: 'cloud shapes',
      size: [SIDE, SIDE, SIDE],
      dimension: '3d',
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING,
    });
    this.lens = device.createBuffer({
      label: 'clouds lens',
      size: this.numbers.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.pass = {
      label: 'clouds',
      colorAttachments: [
        { view: this.picture.createView(), loadOp: 'clear', clearValue: [0, 0, 0, 1], storeOp: 'store' },
      ],
    };
  }

  /**
   * The screen is now of so many pixels. The picture keeps the shape it was made in, so that nothing is made again, and is laid on its side on a screen that has been turned
   * since: with its short way along the longer, the clouds would be combed into threads. The sky's shader asks the same of the same two sizes (`matter/sky.ts`).
   */
  lay(width: number, height: number): void {
    this.turned = height > width !== this.size[1] > this.size[0];
  }

  /** Its shaders compiled, and its block painted: with the broad `noise`, and the `ours` that says the hour's light. */
  async prepare(noise: GPUTexture, ours: GPUBuffer): Promise<void> {
    const { device } = this;
    const painter = device.createShaderModule({ label: 'cloud shapes', code: SHAPES });
    const module = device.createShaderModule({ label: 'clouds', code: CLOUDS_WGSL });
    // laid out here and not by its shader, so that what is bound for it is bound as well for the one that has the weather in it (`weather-builds.ts`)
    const F = GPUShaderStage.FRAGMENT;
    const layout = device.createBindGroupLayout({
      label: 'clouds',
      entries: [
        { binding: 0, visibility: F, buffer: { type: 'uniform' } },
        { binding: 1, visibility: F, buffer: { type: 'uniform' } },
        { binding: 2, visibility: F, texture: {} },
        { binding: 3, visibility: F, texture: { viewDimension: '3d' } },
        { binding: 4, visibility: F, sampler: {} },
        { binding: 5, visibility: F, texture: {} },
        { binding: 6, visibility: F, sampler: {} },
      ],
    });
    const [paint, pipeline] = await Promise.all([
      device.createComputePipelineAsync({
        label: 'cloud shapes',
        layout: 'auto',
        compute: { module: painter, entryPoint: 'main' },
      }),
      device.createRenderPipelineAsync({
        label: 'clouds',
        layout: device.createPipelineLayout({ label: 'clouds', bindGroupLayouts: [layout] }),
        vertex: { module, entryPoint: 'vsMain' },
        fragment: { module, entryPoint: 'fsMain', targets: [{ format: 'rgba16float' }] },
      }),
    ]);
    const encoder = device.createCommandEncoder({ label: 'cloud shapes' });
    const pass = encoder.beginComputePass();
    pass.setPipeline(paint);
    pass.setBindGroup(
      0,
      device.createBindGroup({
        label: 'cloud shapes',
        layout: paint.getBindGroupLayout(0),
        entries: [{ binding: 0, resource: this.shapes.createView() }],
      }),
    );
    pass.dispatchWorkgroups(SIDE / 4, SIDE / 4, SIDE / 4);
    pass.end();
    device.queue.submit([encoder.finish()]);
    const sampler = device.createSampler({
      label: 'clouds',
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      addressModeW: 'repeat',
    });
    this.bound = device.createBindGroup({
      label: 'clouds',
      layout,
      entries: [
        { binding: 0, resource: { buffer: ours } },
        { binding: 1, resource: { buffer: this.lens } },
        { binding: 2, resource: noise.createView() },
        { binding: 3, resource: this.shapes.createView() },
        { binding: 4, resource: sampler },
        { binding: 5, resource: this.were.createView() },
        {
          binding: 6,
          resource: device.createSampler({ label: 'clouds, the last', magFilter: 'linear', minFilter: 'linear' }),
        },
      ],
    });
    this.pipeline = pipeline;
  }

  /** The clouds as `eye` sees them, for the frame about to be drawn: a `fresh` one if the last has nothing to do with it. */
  draw(eye: Eye, fresh: boolean): void {
    const { device, numbers, laid } = this;
    if (this.turned) onItsSide(laid, eye.viewProjection);
    else laid.set(eye.viewProjection);
    if (!this.pipeline || !invertInto(numbers, laid)) return;
    this.settled = fresh ? 1 : Math.min(this.settled + 1, SETTLED);
    for (let k = 0; k < 3; k++) numbers[LENS.eye + k] = eye.position[k];
    numbers[LENS.part] = partOf(this.settled);
    device.queue.writeBuffer(this.lens, 0, numbers);
    numbers.set(laid, LENS.last);
    const encoder = device.createCommandEncoder(NAMED);
    const pass = encoder.beginRenderPass(this.pass);
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, this.bound);
    pass.draw(3);
    pass.end();
    encoder.copyTextureToTexture(this.from, this.to, this.size);
    device.queue.submit([encoder.finish()]);
  }
}
