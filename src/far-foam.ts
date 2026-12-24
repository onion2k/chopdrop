/**
 * The surf far off, held still.
 *
 * The renderer eases the edge of its foam over a pixel at the least, so that a line of it is not jagged, and it uses the one width
 * for two things it does not fit. One is the foam of thin water, which goes by the depth: seen at a graze a pixel is tens of metres
 * long, so out at sea thirteen metres of water counted as thin, and white specks came and went along the horizon as far out as
 * the shore field goes. The other is the line of surf, which goes by the shore field, whose metre is `scale` of ours and not a
 * whole one, and which by that same pixel, hundreds of metres long at the far side of a swell, came out to the horizon in specks of its
 * own: it is eased by no more than `WIDEST`. It also begins the thin water's foam at a line where the surf leaves off, which was a cut across the banks of a river.
 *
 * There is no option for any of them, so the lines are changed in the shader as it is handed to the browser. It is here until
 * the renderer has its own answer, and the test of it fails when it might.
 */

/** The renderer's lines, as they are written. */
export const WAS = {
  soft: 'let soft = max(width * cw.foamOpt.x, perPixel * 0.75);',
  thin: 'let thin = (1.0 - smoothstep(thinW - soft, thinW + soft, stand + wobble * FOAM_THIN)) * step(to2 + width, shore);',
} as const;

/** The most a line of surf is eased by, however long a pixel is, as the shore field counts: a little past where the surf itself ends. */
const WIDEST = 4;

/** Has `device` make the water's shader with those lines put right, for a shore field in which a metre is `scale`: to be done before the renderer is made with it. */
export function steadyFoam(device: GPUDevice, scale: number): void {
  const make = device.createShaderModule.bind(device);
  const soft = `let soft = max(width * cw.foamOpt.x, min(${WIDEST.toFixed(1)}, perPixel * 0.75 * ${scale}));`;
  const ease = 'width * cw.foamOpt.x';
  const thin =
    `let thin = (1.0 - smoothstep(thinW - ${ease}, thinW + ${ease}, stand + wobble * FOAM_THIN)) ` +
    '* smoothstep(to2, to2 + width, shore);';
  device.createShaderModule = (described) => {
    const { code } = described;
    if (!code.includes(WAS.thin)) return make(described);
    return make({ ...described, code: code.replace(WAS.soft, soft).replace(WAS.thin, thin) });
  };
}
