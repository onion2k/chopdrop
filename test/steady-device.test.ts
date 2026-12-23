/** The device the sky is baked with: the real one, but for a list of offsets that is not there, which is left out and not handed on as nothing. */
import { describe, expect, it } from 'vitest';
import { steadyDevice } from '../src/steady-device';

/** A device as the browser's is: its methods refuse to be called on anything but itself. */
class Pass {
  readonly calls: unknown[][] = [];
  setBindGroup(...args: unknown[]) {
    if (!(this instanceof Pass)) throw new TypeError('Illegal invocation');
    this.calls.push(args);
  }
  draw(n: number) {
    if (!(this instanceof Pass)) throw new TypeError('Illegal invocation');
    this.calls.push(['draw', n]);
  }
}
class Encoder {
  readonly pass = new Pass();
  described: unknown;
  beginRenderPass(d: unknown) {
    if (!(this instanceof Encoder)) throw new TypeError('Illegal invocation');
    this.described = d;
    return this.pass;
  }
  finish() {
    if (!(this instanceof Encoder)) throw new TypeError('Illegal invocation');
    return 'finished';
  }
}
class Device {
  readonly queue = { submitted: 0 };
  readonly encoder = new Encoder();
  createCommandEncoder() {
    if (!(this instanceof Device)) throw new TypeError('Illegal invocation');
    return this.encoder;
  }
  createBuffer(d: unknown) {
    if (!(this instanceof Device)) throw new TypeError('Illegal invocation');
    return { d };
  }
}

describe('the steady device', () => {
  const real = new Device();
  const device = steadyDevice(real as unknown as GPUDevice);
  const encoder = device.createCommandEncoder({ label: 'a bake' });
  const described = { colorAttachments: [] };
  const pass = encoder.beginRenderPass(described);
  const bind = { label: 'bind' } as GPUBindGroup;
  const offsets = [256];

  it('leaves out a list of offsets that is not there, and hands on one that is', () => {
    pass.setBindGroup(0, bind, undefined);
    pass.setBindGroup(0, bind, offsets);
    pass.setBindGroup(1, bind);
    expect(real.encoder.pass.calls).toEqual([
      [0, bind],
      [0, bind, offsets],
      [1, bind],
    ]);
    // told apart by how many there are, since a list with nothing in it at the end equals one without it
    expect(real.encoder.pass.calls.map((c) => c.length)).toEqual([2, 3, 2]);
  });

  it('is the real one in everything else, whose methods are called on it and whose things are its own', () => {
    expect(real.encoder.described).toBe(described);
    pass.draw(3);
    expect(real.encoder.pass.calls.at(-1)).toEqual(['draw', 3]);
    expect(encoder.finish()).toBe('finished');
    expect(device.queue).toBe(real.queue);
    expect(device.createBuffer({ size: 4, usage: 1 })).toEqual({ d: { size: 4, usage: 1 } });
  });
});
