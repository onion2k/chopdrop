/** The cover as the page has it, on a device that only writes down what it is asked for: stood in the picture when it is whole and not before, dark where a rung has no lamps, and making nothing in a frame. */
import type { GameRenderer } from 'artshape-render/game/renderer';
import { Camera } from 'artshape-render/gpu/camera';
import { beforeAll, describe, expect, it } from 'vitest';
import { theIsland } from '../src/arena';
import { FLOODS } from '../src/lamps';
import { Cover, coverBuilds } from '../src/cover';
import { HELICOPTER } from '../src/helicopter';
import { View } from '../src/view';
import { theGround } from './cover-ground';

interface Write {
  label: string;
  data: number[];
}
const writes: Write[] = [];
/** Every object a frame hands to the device or to a pass. */
const handed: unknown[] = [];
let made = 0;
let destroyed = 0;

const thing = (label = '') => {
  made++;
  return { label, destroy: () => destroyed++, createView: () => ({ label }) };
};
const passes = () =>
  new Proxy(
    {},
    {
      get: (_, name) =>
        name === 'end' ? () => {} : (...args: unknown[]) => handed.push(...args.filter((a) => typeof a === 'object')),
    },
  );
const pass = passes();
const device = {
  createBuffer: (d: { label: string }) => thing(d.label),
  createTexture: (d: { label: string }) => thing(d.label),
  createBindGroup: (d: { label: string }) => thing(d.label),
  createBindGroupLayout: (d: { label: string }) => thing(d.label),
  createPipelineLayout: () => thing(),
  createSampler: () => thing(),
  createShaderModule: (d: { label: string }) => thing(d.label),
  createRenderPipelineAsync: (d: { label: string }) => Promise.resolve(thing(d.label)),
  createComputePipelineAsync: (d: { label: string }) => Promise.resolve(thing(d.label)),
  queue: {
    writeTexture: () => {},
    writeBuffer: (buffer: { label: string }, _at: number, data: ArrayLike<number>) => {
      handed.push(buffer, data);
      writes.push({ label: buffer.label, data: Array.from(data).slice(0, 72) });
    },
  },
} as unknown as GPUDevice;
const encoder = {
  beginComputePass: (d: object) => {
    handed.push(d);
    return pass;
  },
} as unknown as GPUCommandEncoder;

const renderer = {
  sceneLayout: thing('scene'),
  sceneBind: null,
  passBuffers: [thing('sun pass')],
  lightBuffer: thing('lamps'),
  lightCount: 7,
  colour: null,
  depth: null,
  bloomA: null,
  grass: null as unknown,
  depthLayout: thing('shadow pass'),
  scenePipelines: new Map(),
  dynamicGroups: [],
  economy: {} as { points?: boolean; shadows?: boolean },
};
const { land, map } = theGround();
const h = {
  x: 116,
  y: -280,
  z: theIsland().terrain.heightAt(116, -280) + 5,
  rotorSpeed: HELICOPTER.rotorFull,
  thrust: 0.8,
};
const camera = new Camera();
const ground = theIsland().terrain.heightAt(110, -285);
camera.position = [110, -285, ground + 9];
camera.target = [130, -275, ground + 1];
camera.fov = 45;
camera.aspect = 1.6;
camera.update();
const view = new View();
view.look({ eye: camera.position, toward: camera.target, half: 0.7 }, [0.4, 0.3, 0.86]);

let cover: Cover;
beforeAll(async () => {
  Object.assign(globalThis, {
    GPUShaderStage: { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 },
    GPUBufferUsage: { COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128, INDIRECT: 256 },
    GPUTextureUsage: { COPY_DST: 2, TEXTURE_BINDING: 4 },
  });
  const builds = await coverBuilds(device, renderer as unknown as GameRenderer);
  cover = new Cover(device, renderer as unknown as GameRenderer, builds, {
    land,
    map,
    ground: thing('ground') as unknown as GPUTexture,
    view,
    half: FLOODS.half,
  });
});

/** The numbers last written to a buffer. */
function last(label: string): number[] {
  let data: number[] = [];
  for (const w of writes) if (w.label === label) data = w.data;
  return data;
}
const grown = () => {
  cover.grow(encoder, camera, 1500, 1);
  return { grass: last('cover grass uniform'), things: last('cover uniform') };
};

describe('the cover', () => {
  it('is not stood in the picture before it knows of a frame, and is once it does', () => {
    expect(() => cover.stand()).toThrow(/told/);
    expect(renderer.grass).toBeNull();
    cover.settle(110, -285);
    cover.write(100, h, [0.4, 0.3, 0.86]);
    cover.stand();
    expect(renderer.grass).toBe(cover);
  });

  it('is lit by the lamps there are, and by none on a rung that has none, though the renderer keeps the last it had', () => {
    renderer.economy = {};
    expect(grown().grass[23]).toBe(7);
    expect(grown().things[35]).toBe(7);
    renderer.economy = { points: false };
    expect(grown().grass[23]).toBe(0);
    expect(grown().things[35]).toBe(0);
  });

  it('is in shadow only on a rung that has any, and throws none on one that has not', () => {
    renderer.economy = {};
    const lit = grown();
    expect([lit.grass[64], lit.things[36]]).toEqual([1, 1]);
    renderer.economy = { shadows: false };
    const flat = grown();
    expect([flat.grass[64], flat.things[36]]).toEqual([0, 0]);
    renderer.economy = {};
  });

  it('has the same wind, rotor and light in the grass and in the plants', () => {
    const { grass, things } = grown();
    expect(grass.slice(8, 12)).toEqual(things.slice(20, 24));
    expect(grass.slice(12, 15)).toEqual(things.slice(24, 27));
    expect(grass.slice(16, 20)).toEqual(things.slice(28, 32));
    expect(grass.slice(20, 23)).toEqual(things.slice(32, 35));
    expect(grass[19]).toBeCloseTo(0.8, 5);
  });

  it('is told of the air a frame ago as well, by which a plant says how far it was thrown since', () => {
    cover.write(100, h, [0.4, 0.3, 0.86]);
    const { things: was } = grown();
    cover.write(100.02, { ...h, x: h.x + 0.4 }, [0.4, 0.3, 0.86]);
    const { things: now } = grown();
    expect(now[19]).toBeCloseTo(100.02, 4);
    expect(now[37]).toBe(was[19]);
    expect(now.slice(40, 44)).toEqual(was.slice(28, 32));
    expect(now[28] - now[40]).toBeCloseTo(0.4, 4);
    // drawn again with nothing gone by, it has not moved
    const { things: still } = grown();
    expect(still.slice(40, 44)).toEqual(still.slice(28, 32));
    expect(still[37]).toBe(still[19]);
    cover.write(100, h, [0.4, 0.3, 0.86]);
  });

  it('is thinned by a rung’s share, grass and plants alike, and all let go at none', () => {
    /** What is handed over at a share, which the renderer passes on from the rung. */
    const at = (share: number) => {
      writes.length = 0;
      cover.grow(encoder, camera, 1500, share);
      return { blades: last('cover grass uniform')[7], listed: writes.some((w) => w.label === 'cover list') };
    };
    const whole = at(1);
    expect(whole.listed).toBe(true);
    expect(at(0.5).blades).toBeCloseTo(whole.blades * 0.5, 5);
    expect(at(0).listed).toBe(false);
    expect(writes.some((w) => w.label === 'cover grass tiles')).toBe(false);
  });

  it('makes nothing in a frame: whatever it hands over was made when it was', () => {
    const frame = () => {
      cover.write(101, h, [0.4, 0.3, 0.86]);
      cover.grow(encoder, camera, 1500, 1);
      cover.drawShadow(pass as unknown as GPURenderPassEncoder);
      cover.draw(pass as unknown as GPURenderPassEncoder, scene);
    };
    const scene = thing('bound') as unknown as GPUBindGroup;
    for (let k = 0; k < 3; k++) frame();
    const known = new Set(handed);
    const were = made;
    handed.length = 0;
    for (let k = 0; k < 20; k++) frame();
    expect(handed.length).toBeGreaterThan(200);
    expect(handed.filter((o) => !known.has(o))).toEqual([]);
    expect(made).toBe(were);
  });

  it('lets go of every buffer and every texture it made', () => {
    destroyed = 0;
    cover.dispose();
    // five for the plants, six for the grass and its three pictures
    expect(destroyed).toBe(5 + 6 + 3);
  });
});
