/**
 * The shaders with the weather in them, kept beside those without: none is compiled until it is asked for, each stands in for its own while there is weather, and on a
 * clear day what is drawn with is what was drawn with before there was any.
 */
import { describe, expect, it } from 'vitest';
import { WeatherBuilds, allOf } from '../src/weather-builds';

interface Module {
  readonly code: string;
}
interface Pipeline {
  readonly label?: string;
  readonly vertex: string;
  readonly fragment?: string;
}

/** A device and its passes as the browser's are: their methods refuse to be called on anything but themselves. */
function rigged() {
  const compiled: Pipeline[] = [];
  /** What the driver will not have, by its label, and what it is slow over. */
  const refuses = { what: /^$/, slow: /^$/ };
  const drawnWith: unknown[] = [];
  class Device {
    createShaderModule({ code }: { code: string }): Module {
      if (!(this instanceof Device)) throw new TypeError('Illegal invocation');
      return { code };
    }
    createRenderPipelineAsync(d: {
      label?: string;
      vertex: { module: Module };
      fragment?: { module: Module };
    }): Promise<Pipeline> {
      if (!(this instanceof Device)) throw new TypeError('Illegal invocation');
      if (d.label && refuses.what.test(d.label))
        return Promise.reject(new Error(`the driver would not have ${d.label}`));
      const made = { label: d.label, vertex: d.vertex.module.code, fragment: d.fragment?.module.code };
      if (d.label && refuses.slow.test(d.label))
        return new Promise((after) => setTimeout(() => (compiled.push(made), after(made)), 20));
      compiled.push(made);
      return Promise.resolve(made);
    }
  }
  class Pass {
    setPipeline(p: unknown): void {
      if (!(this instanceof Pass)) throw new TypeError('Illegal invocation');
      drawnWith.push(p);
    }
  }
  const device = new Device() as unknown as GPUDevice;
  const cut = (code: string, label: string) => (label.startsWith('land') ? `${code}, wet` : `${code}, dry`);
  const builds = new WeatherBuilds(device, Pass.prototype as unknown as GPURenderPassEncoder, cut);
  /** A module as the page makes one: `raw` with its own lines in it, and told of. */
  const shader = (label: string, raw: string) => {
    const made = device.createShaderModule({ code: `${raw}, dry` });
    builds.note(made, raw, label, `${raw}, dry`);
    return made;
  };
  const build = (label: string, module: GPUShaderModule, layout: unknown = {}) =>
    device.createRenderPipelineAsync({
      label,
      layout,
      vertex: { module },
      fragment: { module, targets: [] },
    } as unknown as GPURenderPipelineDescriptor);
  const pass = new Pass() as unknown as GPURenderPassEncoder;
  /** What is really drawn with when the renderer asks for `p`. */
  const asked = (p: GPURenderPipeline) => {
    pass.setPipeline(p);
    return drawnWith[drawnWith.length - 1] as Pipeline;
  };
  return { builds, shader, build, compiled, asked, refuses };
}

describe('the shaders with the weather in them', () => {
  it('are not compiled until they are asked for, and then only of what the weather changes', async () => {
    const { builds, shader, build, compiled } = rigged();
    await build('land', shader('land', 'a'));
    await build('hull', shader('hull', 'b'));
    expect(compiled.map((p) => p.fragment)).toEqual(['a, dry', 'b, dry']);
    expect(builds.ready).toBe(false);
    await builds.prepare();
    expect(builds.ready).toBe(true);
    expect(compiled.map((p) => p.fragment)).toEqual(['a, dry', 'b, dry', 'a, wet']);
    expect(compiled[2]).toEqual({ label: 'land, in weather', vertex: 'a, wet', fragment: 'a, wet' });
  });

  it('stand in for their own while there is weather, and at no other time', async () => {
    const { builds, shader, build, asked } = rigged();
    const [land, hull] = [await build('land', shader('land', 'a')), await build('hull', shader('hull', 'b'))];
    builds.on = true;
    // nothing to stand in yet: the picture is a dry one a little longer
    expect(asked(land)).toBe(land);
    await builds.prepare();
    expect(asked(land).fragment).toBe('a, wet');
    expect(asked(hull)).toBe(hull);
    builds.on = false;
    expect(asked(land)).toBe(land);
  });

  it('are made of what was built since as well, once each', async () => {
    const { builds, shader, build, compiled, asked } = rigged();
    const module = shader('land', 'a');
    await build('land', module);
    await builds.prepare();
    const lower = await build('land, on a lower rung', module);
    await builds.prepare();
    await builds.prepare();
    expect(compiled.map((p) => p.label)).toEqual([
      'land',
      'land, in weather',
      'land, on a lower rung',
      'land, on a lower rung, in weather',
    ]);
    builds.on = true;
    expect(asked(lower).label).toBe('land, on a lower rung, in weather');
  });

  it('are none of them used where the driver will not have one, or half of the picture would be wet; and none is asked for again', async () => {
    const { builds, shader, build, asked, refuses, compiled } = rigged();
    const [land, near] = [await build('land', shader('land', 'a')), await build('land, near', shader('land', 'b'))];
    refuses.what = /^land, near, in weather$/;
    await expect(builds.prepare()).rejects.toThrow('land, near');
    expect(builds.ready).toBe(false);
    builds.on = true;
    expect(asked(land)).toBe(land);
    expect(asked(near)).toBe(near);
    refuses.what = /^$/;
    const lower = await build('land, lower', shader('land', 'c'));
    const had = compiled.length;
    await expect(builds.prepare()).rejects.toThrow('land, near');
    expect(compiled).toHaveLength(had);
    expect(asked(lower)).toBe(lower);
  });

  it('are waited for to the last though one is refused: a machine that still compiles is a slow one, and would be judged by it', async () => {
    let done = 0;
    const slow = new Promise<void>((after) => setTimeout(() => (done++, after()), 20));
    await expect(allOf([Promise.reject(new Error('not this one')), slow])).rejects.toThrow('not this one');
    expect(done).toBe(1);
    await expect(allOf([slow])).resolves.toBeUndefined();
    const { builds, shader, build, refuses, compiled } = rigged();
    await build('land', shader('land', 'a'));
    await build('land, near', shader('land', 'b'));
    refuses.what = /^land, in weather$/;
    refuses.slow = /^land, near, in weather$/;
    await expect(builds.prepare()).rejects.toThrow('land, in weather');
    expect(compiled.map((p) => p.label)).toContain('land, near, in weather');
  });

  it('keep the words of no shader once the last are made, whether it was ever drawn with or not', async () => {
    const { builds, shader, build } = rigged();
    await build('land', shader('land', 'a'));
    shader('land, never drawn with', 'b');
    await builds.prepare();
    expect(builds.kept).toBe(1);
    builds.finish();
    expect(builds.kept).toBe(0);
  });

  it('refuse one that sets out its own things, since what is bound for the one could not be for the other', async () => {
    const { builds, shader, build } = rigged();
    await build('land', shader('land', 'a'), 'auto');
    await expect(builds.prepare()).rejects.toThrow(/land/);
  });
});
