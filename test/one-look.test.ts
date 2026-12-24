/**
 * The renderer's shaders compiled for the looks the game has and no others: no toon build is ever made, nor one no rung of the
 * ladder draws with, and those of the lower rungs are made once the first frame has been drawn.
 */
import { describe, expect, it } from 'vitest';
import { onlyLooksOf } from '../src/one-look';
import { RUNGS } from '../src/quality';

/** A device as the browser's is: its method refuses to be called on anything but itself. */
class Device {
  readonly compiled: string[] = [];
  createRenderPipelineAsync(d: { label?: string }): Promise<{ label?: string }> {
    if (!(this instanceof Device)) throw new TypeError('Illegal invocation');
    this.compiled.push(d.label ?? '');
    return Promise.resolve({ label: d.label });
  }
}

const scene = (name: string) => `game scene ${name}`;

/** What each of `labels` came back as, asked for in turn, what was compiled for them, and what doing the rest compiles after and puts where. */
async function asking(...labels: string[]) {
  const real = new Device();
  const device = real as unknown as GPUDevice;
  const rest = onlyLooksOf(
    device,
    RUNGS.map((r) => r.economy),
  );
  const got = await Promise.all(
    labels.map((label) => device.createRenderPipelineAsync({ label } as GPURenderPipelineDescriptor)),
  );
  const first = [...real.compiled];
  const into = new Map<string, GPURenderPipeline>();
  await rest(into);
  return {
    got: got.map((p) => p.label),
    compiled: first,
    after: real.compiled.slice(first.length),
    into: [...into].map(([key, p]) => `${key}: ${p.label}`),
  };
}

/** Every build the renderer asks for of one kind of thing, in the order it asks. */
const every = (kind = '') =>
  ['', '-toon'].flatMap((toon) =>
    ['shadowed', 'flat'].flatMap((shadows) =>
      ['points', 'sun'].flatMap((points) =>
        ['culled', 'naive'].map((lights) => scene(`${lights}-${points}-${shadows}${kind}${toon}`)),
      ),
    ),
  );

describe('the looks there are', () => {
  it('are one build of each kind of thing before the first frame, which stands for all the rest of it', async () => {
    for (const kind of ['', '-patterned', '-patterned-textured', '-patterned-carded', '-surfaced']) {
      const { got, compiled } = await asking(...every(kind));
      expect(compiled, kind).toEqual([scene(`culled-points-shadowed${kind}`)]);
      expect(new Set(got), kind).toEqual(new Set(compiled));
    }
  });

  it('are made for every rung of the ladder after it, and for none there is not, and put where the renderer looks', async () => {
    const { after, into } = await asking(...every('-surfaced'));
    expect(after).toEqual([scene('culled-sun-shadowed-surfaced'), scene('culled-sun-flat-surfaced')]);
    expect(into).toEqual(after.map((label) => `${label.replace('game scene ', '')}: ${label}`));
    // and every look a rung is drawn with is one of those made
    for (const { economy: e } of RUNGS) {
      const key = `culled-${e.points ? 'points' : 'sun'}-${e.shadows === false ? 'flat' : 'shadowed'}-surfaced`;
      expect(['culled-points-shadowed-surfaced', ...after.map((l) => l.replace('game scene ', ''))]).toContain(key);
    }
  });

  it('are made the once, though the rest be asked for twice', async () => {
    const real = new Device();
    const device = real as unknown as GPUDevice;
    const rest = onlyLooksOf(
      device,
      RUNGS.map((r) => r.economy),
    );
    for (const label of every()) await device.createRenderPipelineAsync({ label } as GPURenderPipelineDescriptor);
    await rest(new Map());
    const made = real.compiled.length;
    await rest(new Map());
    expect(real.compiled).toHaveLength(made);
  });

  it('leaves every other build as it is asked for, and one of a kind whose first has not been', async () => {
    const labels = [
      'game fog',
      'game fog x4',
      scene('culled-sun-flat-painted-toon'),
      scene('naive-sun-flat-textured'),
      scene('culled-sun-flat'),
    ];
    const { got, compiled, after } = await asking(...labels);
    expect(compiled).toEqual(labels);
    expect(got).toEqual(labels);
    expect(after).toEqual([]);
  });

  it('never gives one kind of thing’s build for another’s, nor one at four samples a pixel for one at one', async () => {
    const { got } = await asking(
      scene('culled-points-shadowed-patterned'),
      scene('culled-points-shadowed-patterned-textured'),
      scene('culled-points-shadowed-patterned-textured-x4'),
      scene('naive-sun-flat-patterned-textured-toon'),
      scene('naive-sun-flat-patterned-textured-toon-x4'),
    );
    expect(got[3]).toBe(scene('culled-points-shadowed-patterned-textured'));
    expect(got[4]).toBe(scene('culled-points-shadowed-patterned-textured-x4'));
  });
});
