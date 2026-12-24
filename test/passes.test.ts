/** What is done as a pass of the renderer's begins: that several may ask, that none puts another out, and that only the renderer's own frame is listened to. */
import { describe, expect, it } from 'vitest';
import { asPassBegins } from '../src/passes';

function stand() {
  const begun: string[] = [];
  const device = {
    createCommandEncoder: () => ({
      beginRenderPass: (d: { label: string }) => (begun.push(d.label), `begun ${d.label}`),
    }),
  } as unknown as GPUDevice;
  const pass = (label: string) => ({ label, colorAttachments: [] }) as GPURenderPassDescriptor;
  return { device, begun, pass };
}

describe('what is done as a pass begins', () => {
  it('is all of it that was asked for, in turn, before the pass and with what it is begun by', () => {
    const { device, begun, pass } = stand();
    asPassBegins(device, 'composite', () => begun.push('the glow'));
    asPassBegins(device, 'smoke', (_, d) => void (d.label = 'smoke, only read'));
    asPassBegins(device, 'composite', () => begun.push('and another'));
    const frame = device.createCommandEncoder({ label: 'game frame' });
    expect(frame.beginRenderPass(pass('smoke'))).toBe('begun smoke, only read');
    frame.beginRenderPass(pass('scene'));
    frame.beginRenderPass(pass('composite'));
    expect(begun).toEqual(['smoke, only read', 'scene', 'the glow', 'and another', 'composite']);
  });

  it('may begin passes of its own, which are not listened to', () => {
    const { device, begun, pass } = stand();
    asPassBegins(device, 'composite', (encoder) => encoder.plain(pass('composite')));
    device.createCommandEncoder({ label: 'game frame' }).beginRenderPass(pass('composite'));
    expect(begun).toEqual(['composite', 'composite']);
  });

  it('is done in the renderer’s own frame and in nothing else', () => {
    const { device, begun, pass } = stand();
    asPassBegins(device, 'composite', () => begun.push('the glow'));
    device.createCommandEncoder({ label: 'clouds' }).beginRenderPass(pass('composite'));
    expect(begun).toEqual(['composite']);
  });
});
