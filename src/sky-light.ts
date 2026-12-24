/**
 * When the sky's light on things is drawn again (`sky-bake.ts`): at an hour rounded to half a second of the game (`skyHour`), and so the same light at the same
 * hour however that was come to, which a picture of the game wants. Between two of them nothing is done.
 */
import { lightAt, makeLight, skyHour, type Light } from './day';

export class SkyLight {
  private hour = -1;
  private readonly light = makeLight();

  constructor(private readonly draw: (light: Readonly<Light>) => void) {}

  /** The light for `hour`; whether it was drawn again for it. */
  step(hour: number): boolean {
    const at = skyHour(hour);
    if (at === this.hour) return false;
    this.hour = at;
    this.draw(lightAt(at, this.light));
    return true;
  }
}
