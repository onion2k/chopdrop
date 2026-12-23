/**
 * The sky's light on things: the renderer's picture of the sky all round, blurred for how rough a surface is, which is what lights
 * whatever the sun does not. It is baked with the sun at a place in it, so it is baked again as the sun goes: at an hour rounded
 * to a step a few seconds of the game long (`skyHour`), and so the same light at the same hour however that was come to,
 * which a picture of the game wants. One takes the GPU a few milliseconds, and between two of them nothing is done.
 *
 * It is handed how to bake one and what to do with it, so that it can be run without a GPU.
 */
import { lightAt, makeLight, skyHour, type Rgb } from './day';

export class SkyLight<Env extends { dispose(): void }> {
  private worn: Env | null = null;
  private hour = -1;
  private readonly light = makeLight();

  constructor(
    private readonly bake: (sun: Rgb) => Env,
    private readonly wear: (env: Env) => void,
  ) {}

  /** The light for `hour`; whether it was baked again for it. The one before is let go once the renderer has the next. */
  step(hour: number): boolean {
    const at = skyHour(hour);
    if (at === this.hour) return false;
    this.hour = at;
    const env = this.bake(lightAt(at, this.light).skySun);
    this.wear(env);
    this.worn?.dispose();
    this.worn = env;
    return true;
  }
}
