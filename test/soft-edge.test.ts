/** The depth behind the smoke: that the pass it is drawn in only reads the depth, that its shaders are handed the one there is now, and that what a tree said of its own way is left as it was. */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { SoftEdge } from '../src/soft-edge';
import { WITHIN } from '../src/within';

const read = (file: string) =>
  readFileSync(
    createRequire(import.meta.url)
      .resolve('artshape-render/package.json')
      .replace('package.json', `src/game/${file}.ts`),
    'utf8',
  );

/** A device that makes nothing and keeps what it was asked for. */
function device() {
  const asked: Record<string, unknown[]> = { layouts: [], groups: [], pipelines: [], passes: [] };
  const made = {
    createTexture: (d: { label?: string }) => ({ label: d.label, createView: () => `a view of ${d.label}` }),
    createBindGroupLayout: (d: unknown) => (asked.layouts.push(d), d),
    createBindGroup: (d: unknown) => (asked.groups.push(d), d),
    createRenderPipelineAsync: (d: unknown) => (asked.pipelines.push(d), Promise.resolve(d)),
    createCommandEncoder: () => ({ beginRenderPass: (d: unknown) => asked.passes.push(d) }),
  };
  return { device: made as unknown as GPUDevice, asked };
}
const depthOf = (name: string) => ({ createView: () => `a view of ${name}` }) as unknown as GPUTexture;
/** What of a renderer it looks at. */
const drawing = (depth: GPUTexture, own: { bind: GPUBindGroup } | null) =>
  ({ ...Object.fromEntries(WITHIN.map((name) => [name, null])), depth, particles: { own } }) as never;
const smoke = {
  label: 'particle fog',
  layout: {} as GPUBindGroupLayout,
  entries: [{ binding: 0, resource: 'the fog' }],
};

describe('the depth behind the smoke', () => {
  it('is among what the smoke’s shaders are given, beside the haze', () => {
    const { device: d, asked } = device();
    new SoftEdge(d);
    d.createBindGroupLayout({ label: 'particle fog', entries: [{ binding: 0, visibility: 2, buffer: {} }] });
    d.createBindGroupLayout({ label: 'game fog', entries: [] });
    const [fog, other] = asked.layouts as GPUBindGroupLayoutDescriptor[];
    expect([...fog.entries].map((e) => e.binding)).toEqual([0, 1]);
    expect([...fog.entries][1].texture).toEqual({ sampleType: 'depth' });
    expect([...other.entries]).toEqual([]);
  });

  it('is the one the scene has now: the group is made again when there is another, and never otherwise', () => {
    const { device: d, asked } = device();
    const edge = new SoftEdge(d);
    const own = { bind: d.createBindGroup(smoke as unknown as GPUBindGroupDescriptor) };
    const has = (k: number) => (asked.groups[k] as { entries: { resource: unknown }[] }).entries.map((e) => e.resource);
    // before there is a scene there is a depth of nothing, or the group could not be made
    expect(has(0)).toEqual(['the fog', 'a view of no depth behind']);
    const first = depthOf('the first');
    edge.follow(drawing(first, own));
    edge.follow(drawing(first, own));
    expect(asked.groups).toHaveLength(2);
    expect(has(1)).toEqual(['the fog', 'a view of the first']);
    expect(own.bind).toBe(asked.groups[1]);
    edge.follow(drawing(depthOf('another'), own));
    expect(has(2)).toEqual(['the fog', 'a view of another']);
    // and nothing is done while the smoke's own shaders are not in
    edge.follow(drawing(depthOf('a third'), null));
    expect(asked.groups).toHaveLength(3);
  });

  it('is only read in the pass the smoke is drawn in, since a picture may not be read while it is written; the rest are left as they are', () => {
    const { device: d, asked } = device();
    new SoftEdge(d);
    const encoder = d.createCommandEncoder({ label: 'game frame' });
    const pass = (label: string) =>
      ({
        label,
        colorAttachments: [],
        depthStencilAttachment: { view: {}, depthLoadOp: 'load', depthStoreOp: 'store' },
      }) as unknown as GPURenderPassDescriptor;
    encoder.beginRenderPass(pass('game particles fogged'));
    encoder.beginRenderPass(pass('game scene'));
    const [over, scene] = (asked.passes as GPURenderPassDescriptor[]).map((p) => p.depthStencilAttachment!);
    expect(over.depthReadOnly).toBe(true);
    expect(over.depthLoadOp).toBeUndefined();
    expect(over.depthStoreOp).toBeUndefined();
    expect(scene.depthReadOnly).toBeUndefined();
    expect(scene.depthLoadOp).toBe('load');
  });

  it('leaves the fourth number of the picture to what stands behind: a tree seen through smoke was laid over itself in strokes', async () => {
    const { device: d, asked } = device();
    new SoftEdge(d);
    const target = () => ({ label: '', fragment: { targets: [{ format: 'rgba16float' }] } });
    for (const label of ['particle draw fogged', 'sprite draw fogged', 'game sky'])
      await d.createRenderPipelineAsync({ ...target(), label } as unknown as GPURenderPipelineDescriptor);
    const masks = (asked.pipelines as GPURenderPipelineDescriptor[]).map((p) => [...p.fragment!.targets][0]!.writeMask);
    expect(masks).toEqual([7, 7, undefined]);
  });

  it('goes by the names the renderer has for all of that', () => {
    const [particles, renderer] = [read('particles'), read('renderer')];
    expect(particles).toContain("label: 'particle fog'");
    expect(particles).toMatch(/private own: \{[^}]*bind: GPUBindGroup \}/);
    expect(particles).toContain("`${sprites ? 'sprite draw' : 'particle draw'}${own ? ' fogged' : ''}`");
    expect(renderer).toContain("label: 'game particles fogged'");
    expect(renderer).toContain("createCommandEncoder({ label: 'game frame' })");
  });
});
