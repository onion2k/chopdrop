/**
 * The device the sky's light is baked with, which is the real one with one call of the renderer's put right on its way.
 *
 * The renderer's bake hands `setBindGroup` its list of offsets whether it has one or not. A list that is `undefined` is the
 * same as none by the rules, and the browser takes it so until the bake has run some two hundred times and is compiled again
 * to go faster: from then on every bake throws, Chromium 153 at the 230th of 1,500. A game baked once at boot never gets
 * there. This one bakes some 750 times as the sun goes round, most of them while it is low, and after nine minutes the sky
 * would have stopped lighting anything until the page was loaded again. With the list left out where there is none, 1,500 bakes in a row are
 * well.
 *
 * It is here until the renderer leaves it out itself, and then the bake can be handed the device as it is.
 */

/** `of`, but for the methods in `own`: every other is called on the thing itself, as the browser asks. */
function through<T extends object>(of: T, own: Partial<T>): T {
  return new Proxy(of, {
    get(_, key) {
      const mine = own[key as keyof T];
      if (mine) return mine;
      const theirs: unknown = Reflect.get(of, key, of);
      return typeof theirs === 'function' ? (theirs.bind(of) as unknown) : theirs;
    },
  });
}

/** `device`, whose render passes leave out a list of offsets that is not there. Made once: what is compiled is kept by device. */
export function steadyDevice(device: GPUDevice): GPUDevice {
  return through(device, {
    createCommandEncoder: (described) => {
      const encoder = device.createCommandEncoder(described);
      return through(encoder, {
        beginRenderPass: (described) => {
          const pass = encoder.beginRenderPass(described);
          return through(pass, {
            setBindGroup: (index: number, bind: GPUBindGroup | null, offsets?: Iterable<number>) => {
              if (offsets) pass.setBindGroup(index, bind, offsets);
              else pass.setBindGroup(index, bind);
            },
          });
        },
      });
    },
  });
}
