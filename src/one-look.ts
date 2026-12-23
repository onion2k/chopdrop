/**
 * The renderer's shaders compiled for one look and not for two.
 *
 * The renderer builds everything it draws the island with twice, once lit as things really are and once as a cartoon is, so that
 * a game may change from one to the other as it goes. This one never does, and compiling is most of what a first visit waits
 * for: with the ground's picture the second set came to another second, and the first boot in a new browser went over the
 * three seconds it is allowed. The renderer waits for every build it asks for, so a cartoon one is answered with the plain one of
 * the same name, already asked for, and never compiled. Were the look ever turned to the cartoon it would be drawn plain.
 *
 * It is here until the renderer can be told which looks a game has.
 */

/** The part of a build's name that says it is the cartoon one, before how many samples a pixel it is drawn at. */
const TOON = /-toon(?=$|-x\d+$)/;

/** Has `device` compile no cartoon build that has a plain one: to be done before the renderer is made with it. */
export function withoutToon(device: GPUDevice): void {
  const compile = device.createRenderPipelineAsync.bind(device);
  // one for each name, of which the renderer has some two hundred, and it asks for each once
  const plain = new Map<string, Promise<GPURenderPipeline>>();
  device.createRenderPipelineAsync = (described) => {
    const { label = '' } = described;
    const twin = TOON.test(label) ? plain.get(label.replace(TOON, '')) : undefined;
    if (twin) return twin;
    const build = compile(described);
    plain.set(label, build);
    return build;
  };
}
