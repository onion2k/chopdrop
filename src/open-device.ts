/**
 * The browser's device as the renderer is handed it: its shaders on their way through ours (`splices.ts`), and with room beside what the
 * renderer binds for what ours read, the broad noise the clouds are and the few numbers of a frame (`ours.ts`). The renderer names all it
 * makes, and a thing is told by that name; one that never came is found out by `missed`.
 */
import { CAST_AT } from './matter/rotor-shade';
import { OURS } from './ours';
import type { Splices } from './splices';
import type { WeatherBuilds } from './weather-builds';

/** What is bound beside the renderer's own things: the noise at these places, by the label of the group. */
const NOISE: Readonly<Record<string, readonly [picture: number, sampler: number]>> = {
  'game sky': [1, 2],
  'particle draw': [2, 3],
  'sprite draw': [2, 3],
};
/** Where the frame's own numbers are, by the same. */
const NUMBERS: Readonly<Record<string, number>> = {
  'game sky': OURS.sky,
  'game scene': OURS.scene,
  'game fog': OURS.haze,
  'game composite': OURS.film,
  'particle draw': OURS.puffs,
  'sprite draw': OURS.puffs,
};
/** Where the sky has the picture of its clouds. */
const CLOUDS = 4;
/** The scene's pictures of the ground, which hold the clouds: read by a leaf's corner as well as by a pixel. */
const GROUND = [10, 11];

export interface Opened {
  splices: Splices;
  /** Told of every shader as it is made, for what it is in weather (`weather-builds.ts`). */
  weather: Pick<WeatherBuilds, 'note'>;
  /** The buffer of numbers. */
  ours: GPUBuffer;
  /** The picture of the clouds (`cloud-bank.ts`). */
  clouds: GPUTexture;
  /** The picture of the helicopter as the light sees it (`heli-cast.ts`). */
  cast: GPUTexture;
  /** How many pictures the ground's texture has, past the renderer's own four: they are baked into it after. */
  layers: number;
  /** How many texels of it are read across a slope. */
  sharp: number;
}

/** Opens `device`, before anything is made with it, and gives back the broad noise, yet to be painted, and where the ground's texture will be. */
export function openDevice(device: GPUDevice, { splices, weather, ours, clouds, cast, layers, sharp }: Opened) {
  const noise = device.createTexture({
    label: 'broad noise',
    size: [1024, 1024],
    mipLevelCount: 6,
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  const smooth = device.createSampler({
    label: 'broad noise',
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    addressModeU: 'repeat',
    addressModeV: 'repeat',
  });
  const met = new Set<string>();
  const opened: { noise: GPUTexture; ground: GPUTexture | null; readonly missed: string[] } = {
    noise,
    ground: null,
    get missed() {
      const wanted = [...Object.keys(NUMBERS), 'ground texture'];
      return [...splices.missed, ...wanted.filter((label) => !met.has(label))];
    },
  };

  const module = device.createShaderModule.bind(device);
  device.createShaderModule = (d) => {
    if (!d.label) return module(d);
    const code = splices.through(d.code, d.label);
    const made = module({ ...d, code });
    weather.note(made, d.code, d.label, code);
    return made;
  };

  const layout = device.createBindGroupLayout.bind(device);
  device.createBindGroupLayout = (d) => {
    const label = d.label ?? '';
    let entries = [...d.entries];
    if (label in NOISE) {
      const [picture, sampler] = NOISE[label];
      entries.push(
        { binding: picture, visibility: GPUShaderStage.FRAGMENT, texture: {} },
        { binding: sampler, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
      );
    }
    if (label === 'game sky') entries.push({ binding: CLOUDS, visibility: GPUShaderStage.FRAGMENT, texture: {} });
    if (label === 'game scene')
      entries = entries.map((e) =>
        GROUND.includes(e.binding) ? { ...e, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT } : e,
      );
    // by a pixel only: with a corner let read it too, none of the scene could be set out until it was drawn, which held every frame up by half a millisecond
    if (label === 'game scene')
      entries.push({ binding: CAST_AT, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } });
    if (label in NUMBERS)
      entries.push({
        binding: NUMBERS[label],
        visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
        buffer: { type: 'uniform' },
      });
    return layout({ ...d, entries });
  };

  const group = device.createBindGroup.bind(device);
  device.createBindGroup = (d) => {
    const label = d.label ?? '';
    const entries = [...d.entries];
    if (label in NOISE) {
      const [picture, sampler] = NOISE[label];
      entries.push({ binding: picture, resource: noise.createView() }, { binding: sampler, resource: smooth });
      met.add(label);
    }
    if (label === 'game sky') entries.push({ binding: CLOUDS, resource: clouds.createView() });
    if (label === 'game scene') entries.push({ binding: CAST_AT, resource: cast.createView() });
    if (label in NUMBERS) {
      entries.push({ binding: NUMBERS[label], resource: { buffer: ours } });
      met.add(label);
    }
    return group({ ...d, entries });
  };

  const sampler = device.createSampler.bind(device);
  device.createSampler = (d) => sampler(d?.label === 'ground texture' ? { ...d, maxAnisotropy: sharp } : d);
  const texture = device.createTexture.bind(device);
  device.createTexture = (d) => {
    if (d.label !== 'ground texture') return texture(d);
    met.add('ground texture');
    // more pictures than the renderer lets it have
    return (opened.ground = texture({
      ...d,
      size: [1024, 1024, 4 + layers],
      usage: d.usage | GPUTextureUsage.COPY_SRC,
    }));
  };
  return opened;
}
