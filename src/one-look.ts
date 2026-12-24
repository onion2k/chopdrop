/**
 * The renderer's shaders compiled for the looks the game has, and for no others.
 *
 * The renderer builds what it draws each kind of thing with sixteen times over: as things really are and as a cartoon is, with the
 * lamps and without, with shadows and without, and with the lamps sorted by where they reach or all gone through, so that a game may
 * change from any to any as it goes. This one is drawn on the few rungs of its ladder (`quality.ts`) and never otherwise, and
 * compiling is most of what a first visit waits for: with every one of them it was four and a half seconds, of the three it is
 * allowed. The renderer waits for every build it asks for, so all but the one the first rung draws with are answered with that one,
 * already asked for. What the lower rungs draw with is compiled once the first frame has been drawn, and put where the renderer looks
 * for it; what no rung does is never compiled. Were a look ever wanted that no rung has, it would be drawn as the first rung is.
 *
 * It is here until the renderer can be told which looks a game has.
 */

/** What a rung is drawn with, of what the renderer has builds for. */
export interface Look {
  points?: boolean;
  shadows?: boolean;
}

/** A build of the scene's shader by its name: which look it is, which kind of thing it draws, and at how many samples a pixel. */
const BUILD = /^game scene ((?:naive|culled)-(?:points|sun)-(?:shadowed|flat))((?:-[a-z]+)*?)(-toon)?(-x\d+)?$/;

const nameOf = ({ points, shadows }: Look) =>
  `culled-${points === false ? 'sun' : 'points'}-${shadows === false ? 'flat' : 'shadowed'}`;

/**
 * Has `device` compile, of each kind of thing, the build for the first of `looks` alone: to be done before the renderer is made with
 * it. What comes back makes the builds for the others, and puts them `into` the renderer's own by the names it has for them.
 */
export function onlyLooksOf(
  device: GPUDevice,
  looks: readonly Look[],
): (into: Map<string, GPURenderPipeline>) => Promise<void> {
  const compile = device.createRenderPipelineAsync.bind(device);
  const [first, ...lower] = [...new Set(looks.map(nameOf))];
  // one for each kind of thing at each count of samples, of which the renderer has a few, and it asks for each once
  const firsts = new Map<string, Promise<GPURenderPipeline>>();
  const later: GPURenderPipelineDescriptor[] = [];
  device.createRenderPipelineAsync = (described) => {
    const [, look, kind = '', toon, samples = ''] = (BUILD.exec(described.label ?? '') ?? []) as (string | undefined)[];
    if (look === undefined) return compile(described);
    const twin = firsts.get(kind + samples);
    if (twin) {
      if (!toon && lower.includes(look)) later.push(described);
      return twin;
    }
    const build = compile(described);
    if (look === first && !toon) firsts.set(kind + samples, build);
    return build;
  };
  return async (into) => {
    await Promise.all(
      later.splice(0).map(async (described) => {
        const build = await compile(described);
        into.set((described.label ?? '').replace('game scene ', ''), build);
      }),
    );
  };
}
