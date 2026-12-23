/** The renderer's shaders compiled for the one look the game has: the toon build of each is never made, and its plain twin stands in for it. */
import { describe, expect, it } from 'vitest';
import { withoutToon } from '../src/one-look';

/** A device as the browser's is: its method refuses to be called on anything but itself. */
class Device {
  readonly compiled: string[] = [];
  createRenderPipelineAsync(d: { label?: string }): Promise<{ label?: string }> {
    if (!(this instanceof Device)) throw new TypeError('Illegal invocation');
    this.compiled.push(d.label ?? '');
    return Promise.resolve({ label: d.label });
  }
}

/** What each of `labels` came back as, asked for in turn, and what was compiled for them. */
async function asking(...labels: string[]) {
  const real = new Device();
  const device = real as unknown as GPUDevice;
  withoutToon(device);
  const got = await Promise.all(
    labels.map((label) => device.createRenderPipelineAsync({ label } as GPURenderPipelineDescriptor)),
  );
  return { got: got.map((p) => p.label), compiled: real.compiled };
}

describe('the one look', () => {
  it('gives the plain build for a toon one, at one sample a pixel and at four, and compiles only the plain', async () => {
    const plain = ['game scene culled-sun-flat', 'game scene culled-sun-flat-x4'];
    const { got, compiled } = await asking(
      ...plain,
      'game scene culled-sun-flat-toon',
      'game scene culled-sun-flat-toon-x4',
    );
    expect(compiled).toEqual(plain);
    expect(got).toEqual([...plain, ...plain]);
  });

  it('compiles every other as it is asked, and a toon one that has no plain build', async () => {
    const labels = [
      'game fog',
      'game fog x4',
      'game scene culled-sun-flat-painted-toon',
      'game scene culled-sun-flat-textured',
    ];
    const { got, compiled } = await asking(...labels);
    expect(compiled).toEqual(labels);
    expect(got).toEqual(labels);
  });

  it('never gives one kind of ground’s build for another’s', async () => {
    const { got } = await asking(
      'game scene culled-sun-flat-patterned',
      'game scene culled-sun-flat-patterned-textured',
      'game scene culled-sun-flat-patterned-textured-toon',
    );
    expect(got[2]).toBe('game scene culled-sun-flat-patterned-textured');
  });
});
