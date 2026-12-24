/** The glow round what is bright: how it is shared out, that a spark throws no box, and that nothing is made for it but when the picture's size changes. */
import { BRIGHT_WGSL } from 'artshape-render/game/shaders';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BLOOM, Bloom, heldGlow, shares } from '../src/bloom';
import { WITHIN } from '../src/within';

describe('the glow', () => {
  it('is no more light than the renderer’s own was, less of it the wider it is, and some of it a long way out', () => {
    const all = shares();
    expect(all).toHaveLength(BLOOM.sizes + 1);
    expect(all.reduce((a, b) => a + b)).toBeCloseTo(1, 9);
    for (let k = 1; k < BLOOM.sizes; k++) expect(all[k]).toBeLessThan(all[k - 1]);
    expect(all[0]).toBeGreaterThan(0.3);
    expect(all[BLOOM.sizes]).toBeGreaterThan(0.05);
  });

  it('is thrown by no place for more than a few whites, each read held before it is summed', () => {
    const held = heldGlow(BRIGHT_WGSL);
    expect(held.match(/held\(finite\(textureSample/g)).toHaveLength(4);
    expect(held).not.toMatch(/[^(]finite\(textureSample/);
  });
});

describe('its passes', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** A device that counts what is made on it, and an encoder that says which passes were begun. */
  function stand() {
    const made: string[] = [];
    const begun: string[] = [];
    const thing =
      (kind: string, more: (d: { size?: number[] }) => object = () => ({})) =>
      (d: { label?: string; size?: number[] }) => {
        made.push(`${kind} ${d.label ?? ''}`);
        return more(d);
      };
    class Encoder {
      beginRenderPass({ label }: { label: string }) {
        begun.push(label);
        const nothing = () => {};
        return { setPipeline: nothing, setBindGroup: nothing, setBlendConstant: nothing, draw: nothing, end: nothing };
      }
    }
    vi.stubGlobal('GPUCommandEncoder', Encoder);
    vi.stubGlobal('GPUShaderStage', { FRAGMENT: 2 });
    vi.stubGlobal('GPUTextureUsage', { RENDER_ATTACHMENT: 16, TEXTURE_BINDING: 4 });
    const texture = (w: number, h: number) => ({ width: w, height: h, createView: () => ({}), destroy: () => made.push('gone') }); // prettier-ignore
    const device = {
      createSampler: thing('sampler'),
      createBindGroupLayout: thing('layout'),
      createPipelineLayout: thing('pipeline layout'),
      createShaderModule: thing('shader'),
      createRenderPipelineAsync: (d: { label: string }) => Promise.resolve(thing('pipeline')(d)),
      createBindGroup: thing('group'),
      createTexture: thing('texture', (d) => texture(d.size![0], d.size![1])),
      createCommandEncoder: () => new Encoder(),
    };
    const own: Record<string, unknown> = Object.fromEntries(WITHIN.map((name) => [name, null]));
    own.bloomA = texture(467, 270);
    return { device: device as unknown as GPUDevice, own, texture, made, begun };
  }

  it('come before the one that lays it on the picture, in the renderer’s own frame and in no other', async () => {
    const { device, own, begun } = stand();
    const bloom = new Bloom(device, own as never);
    await bloom.ready;
    const frame = device.createCommandEncoder({ label: 'game frame' });
    for (const label of ['game bright', 'game composite']) frame.beginRenderPass({ label, colorAttachments: [] });
    expect(begun).toEqual(['game bright', ...Array<string>(BLOOM.sizes * 2).fill('bloom'), 'game composite']);
    begun.length = 0;
    device.createCommandEncoder({ label: 'clouds' }).beginRenderPass({ label: 'game composite', colorAttachments: [] });
    expect(begun).toEqual(['game composite']);
    // and a machine that is behind goes without
    begun.length = 0;
    bloom.wide = false;
    device.createCommandEncoder({ label: 'game frame' }).beginRenderPass({ label: 'game composite', colorAttachments: [] }); // prettier-ignore
    expect(begun).toEqual(['game composite']);
  });

  it('make nothing from one frame to the next, and all of it again, the last lot let go, when the picture is another size', async () => {
    const { device, own, texture, made } = stand();
    await new Bloom(device, own as never).ready;
    const draw = () => device.createCommandEncoder({ label: 'game frame' }).beginRenderPass({ label: 'game composite', colorAttachments: [] }); // prettier-ignore
    draw();
    made.length = 0;
    draw();
    draw();
    expect(made).toEqual([]);
    own.bloomA = texture(320, 200);
    draw();
    expect(made.filter((m) => m.startsWith('texture'))).toHaveLength(BLOOM.sizes);
    expect(made.filter((m) => m === 'gone')).toHaveLength(BLOOM.sizes);
  });
});
