/**
 * When the sky's light on things is drawn again (`sky-bake.ts`): at an hour rounded to half a second of the game (`skyHour`), in the weather there is at that, and so the same light at
 * the same time however that was come to, which a picture of the game wants. Between two of them nothing is done.
 */
import { DAY, lightAt, makeLight, skyHour, type Light } from './day';
import { makeWeather, type Skies, type WeatherName } from './weather';

export class SkyLight {
  private hour = -1;
  /** The game's time that hour was at. */
  private when = NaN;
  private held: WeatherName | null = null;
  private readonly light = makeLight();
  private readonly weather = makeWeather();

  constructor(private readonly draw: (light: Readonly<Light>) => void) {}

  /** The light for `hour`, which it is at game time `t`, under the `skies`, or clear ones; whether it was drawn again for it. */
  step(hour: number, t = 0, skies?: Readonly<Skies>): boolean {
    const at = skyHour(hour);
    const held = skies?.held ?? null;
    // the weather is of the time that hour is at, a little before or after this one; and the same hour of another day, or one a test holds, has other weather
    const when = skies ? t + ((((at - hour + 36) % 24) - 12) * DAY.seconds) / 24 : 0;
    if (at === this.hour && held === this.held && Math.abs(when - this.when) < 0.01) return false;
    this.hour = at;
    this.held = held;
    this.when = when;
    skies?.at(when, this.weather);
    this.draw(lightAt(at, this.light, this.weather));
    return true;
  }
}
