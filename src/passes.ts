/**
 * What of ours is done as a pass of the renderer's begins. The renderer makes all of a frame with one encoder, named, and names each pass as it
 * begins it, and that is the only place there is to come in between two of them: the wide glow is laid in there (`bloom.ts`), and the smoke's
 * pass told to do no more than read the depth (`soft-edge.ts`). Each once took the encoder's own call for itself, and whichever was made last put
 * the other out, which left the whole picture black: so it is taken over here, once for a device, and they ask.
 */

/** An encoder of the renderer's, whose own call is `plain`, by which a pass is begun with nobody told. */
export type Encoder = GPUCommandEncoder & { plain: GPUCommandEncoder['beginRenderPass'] };
/** What is done before a pass begins, with the encoder it is begun on and what it is begun by, which may be written to. */
export type Before = (encoder: Encoder, pass: GPURenderPassDescriptor) => void;

/** What has been asked for on each device, by the name of the pass. */
const asked = new WeakMap<GPUDevice, Map<string, Before[]>>();

/** Has `before` done as each pass named `label` begins, in every frame the renderer draws on `device` from now on. */
export function asPassBegins(device: GPUDevice, label: string, before: Before): void {
  let all = asked.get(device);
  if (!all) {
    all = new Map();
    asked.set(device, all);
    listen(device, all);
  }
  const those = all.get(label);
  if (those) those.push(before);
  else all.set(label, [before]);
}

function listen(device: GPUDevice, all: ReadonlyMap<string, readonly Before[]>): void {
  const make = device.createCommandEncoder.bind(device);
  // made once, and given to the encoder of each frame, or there would be another function for every one
  function beginRenderPass(this: Encoder, pass: GPURenderPassDescriptor): GPURenderPassEncoder {
    const those = all.get(pass.label ?? '');
    if (those) for (let k = 0; k < those.length; k++) those[k](this, pass);
    return this.plain(pass);
  }
  device.createCommandEncoder = (d) => {
    const encoder = make(d) as Encoder;
    if (d?.label !== 'game frame') return encoder;
    // it is called on the encoder itself, above: bound to it, there would be another function for every frame
    // eslint-disable-next-line @typescript-eslint/unbound-method
    encoder.plain = encoder.beginRenderPass;
    encoder.beginRenderPass = beginRenderPass;
    return encoder;
  };
}
