/** All of these, waited for to the last of them though one is refused, and then what was: a machine that still compiles is a slow one, and is not to be judged by it. */
export async function allOf(made: readonly Promise<unknown>[]): Promise<void> {
  const not = (await Promise.allSettled(made)).find((one) => one.status === 'rejected');
  if (not) throw not.reason instanceof Error ? not.reason : new Error(String(not.reason));
}

/**
 * The shaders with the weather in them, beside those without.
 *
 * What the weather does to things is asked at every pixel there is, and for the first minutes of a visit, and most of any, there is none. So its lines are in builds of their own: they are
 * compiled once the first frame has been drawn, which a first visit does not wait for, and stand in the place of the others only while there is weather. On a clear day the land, the water
 * and the leaves are drawn with the very shaders they were drawn with before there was any. The two draw the same picture where there is none of it, so nothing is seen of the change
 * from one to the other.
 *
 * The renderer asks for what it draws with by many names and keeps it in many places, and it is not told: a pass that is handed a build it has another of for the weather takes that.
 */
export class WeatherBuilds {
  /** Whether what is drawn from now on is drawn in weather. */
  on = false;
  /** Whether all there are to be made are made. */
  ready = false;
  private readonly instead = new Map<GPURenderPipeline, GPURenderPipeline>();
  private readonly compile: GPUDevice['createRenderPipelineAsync'];
  private readonly module: GPUDevice['createShaderModule'];
  /** The shaders that have been handed over, as the renderer wrote them; and the builds asked for since the last were made. */
  private readonly raw = new Map<GPUShaderModule, { code: string; label: string; dry: string }>();
  private readonly wet = new Map<GPUShaderModule, GPUShaderModule | null>();
  private readonly waiting: { described: GPURenderPipelineDescriptor; dry: GPURenderPipeline }[] = [];
  /** Why there are none, once the driver has refused one of them. */
  private refused: Error | null = null;

  /** Before anything is made with `device`; `passes` is what its passes are made after, and `cut` a shader with all the lines in it that it has in weather. */
  constructor(
    device: GPUDevice,
    passes: Pick<GPURenderPassEncoder, 'setPipeline'>,
    private readonly cut: (code: string, label: string) => string,
  ) {
    this.module = device.createShaderModule.bind(device);
    const compile = (this.compile = device.createRenderPipelineAsync.bind(device));
    device.createRenderPipelineAsync = (described) =>
      compile(described).then((dry) => {
        this.waiting.push({ described, dry });
        return dry;
      });
    const set = passes.setPipeline;
    const which = (dry: GPURenderPipeline) => (this.on && this.instead.get(dry)) || dry;
    passes.setPipeline = function (this: GPURenderPassEncoder, pipeline: GPURenderPipeline) {
      return set.call(this, which(pipeline));
    };
  }

  /** A shader has been `made`: `code` as it was written, by the name of `label`, and `dry` with our own lines in it for a clear day. */
  note(made: GPUShaderModule, code: string, label: string, dry: string): void {
    this.raw.set(made, { code, label, dry });
  }

  /** How many shaders' words are kept, to be made again with the weather in them. */
  get kept(): number {
    return this.raw.size;
  }

  /** No more are to be made: the words of the rest, most of them of looks that nothing is ever drawn with, are some three million letters. */
  finish(): void {
    this.raw.clear();
  }

  /**
   * Those for whatever has been built since they were last made. Where the driver will not have one there are none, and it throws: half of them would be a wet wood on dry land.
   */
  async prepare(): Promise<void> {
    if (this.refused) throw this.refused;
    this.ready = false;
    const made = allOf(
      this.waiting.splice(0).map(async ({ described, dry }) => {
        const { label = '', layout, vertex, fragment } = described;
        const [corners, pixels] = [this.inWeather(vertex.module), fragment ? this.inWeather(fragment.module) : null];
        if (!corners && !pixels) return;
        if (layout === 'auto') throw new Error(`${label} sets out its own things, and can have no other in its place`);
        const wet = await this.compile({
          ...described,
          label: `${label}, in weather`,
          vertex: corners ? { ...vertex, module: corners } : vertex,
          fragment: fragment && pixels ? { ...fragment, module: pixels } : fragment,
        });
        this.instead.set(dry, wet);
      }),
    );
    await made.catch((why: Error) => {
      this.refused = why;
      this.instead.clear();
      throw why;
    });
    this.ready = true;
  }

  /** What `made` is in weather, made at the first asking: none, where the weather is nothing to it. */
  private inWeather(made: GPUShaderModule): GPUShaderModule | null {
    const had = this.wet.get(made);
    if (had !== undefined) return had;
    const its = this.raw.get(made);
    const code = its ? this.cut(its.code, its.label) : '';
    const wet = its && code !== its.dry ? this.module({ label: `${its.label}, in weather`, code }) : null;
    this.wet.set(made, wet);
    // it is not asked for again
    this.raw.delete(made);
    return wet;
  }
}
