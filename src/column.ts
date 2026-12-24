/**
 * The tall column of smoke over each burning fire, as the sprites the renderer draws: soft puffs the game places itself
 * each frame, which cost nothing in the particle ring and have no range, so a fire is seen as a column from the far side
 * of the island, where the particles' smoke, which lives four seconds or so to fit the ring and rises twenty metres, is
 * a smudge or nothing. The particles stay for the dense dark base and the wash near the fire; this is the height.
 *
 * It is a pure function of the game's time and the fires: each puff is `phase` of the way up its climb, from where the
 * time says and where it began, so the same time draws the same column on every run, a paused frame draws it as it
 * stands, and it makes nothing. A puff within the rotor's wash is pushed out from under the hub, so the column bends
 * away under a helicopter. It leans in the island's wind, each puff carried by the wind of the moment it rose through
 * and more as it climbs, so the column bends and curls as the wind gusts and turns; and each puff dies at a height of its
 * own, from a hash of the puff and its round and never from chance, so the top is ragged and not a clean cut. Without it
 * a fire seen from afar is a glowing patch of ground, and a player flying about the island does not know there is a
 * fire to fight.
 */
import { SPRITE_CAPACITY, SPRITE_STRIDE } from 'artshape-render/game/particles';
import type { FirePlace } from './arena';
import { washAt, type Wash, type WashSource } from './downwash';
import type { Rgb } from './bursts';
import { DAYLIGHT, SMOKE, type FireView, type OnSmoke } from './effects';
import { HELICOPTER } from './helicopter';
import { STANDS } from './matter/smoke';
import { hash01 } from './noise';
import { OURS } from './ours';
import { windAt, type Wind } from './wind';

/**
 * How the column looks. A fire's `puffs` each climb for `life` seconds, from `from` metres over the fire's middle, about
 * the treetops, to `rise` over it, carried downwind as they go and swelling from `size.from` to `size.to`. The wind takes
 * a puff `wind.at` of its speed at the fire and `wind.top` of it at the top, a puff being carried by the wind of half its
 * age ago, and it dies `ragged` of its climb short of the top at the most. It rises off the middle of the column by up to `aside` of its own
 * size and is up to `unlike` larger or smaller than the next, or the column was a string of beads. A puff's colour is the smoke's, from part of the
 * way to its pale, `begun`, where it takes over from the particles' own, to all of it as it climbs. It is thin as it begins and as it ends, over the first `fadeIn` and the last `fadeOut` of its climb, and
 * `alpha` thick between, for a fire with all its patches burning; a fire with fewer is thinner by its share, but never
 * under `floor` of the whole, so a fire at its start is plainly seen. The wash pushes a puff out `push` metres at its strongest.
 * The column is 160 m tall and not 70 because the hills between a camera and a fire hide its lower half, and the particles'
 * own smoke covers the next: from 450 m only what is over the sky is seen, and seventy metres was all behind them.
 */
export const COLUMN = {
  puffs: STANDS.puffs,
  life: 40,
  from: 7,
  rise: 160,
  wind: { at: 0.4, top: 1.3 },
  ragged: 0.45,
  size: { from: 9, to: 56 },
  aside: 0.4,
  unlike: 0.25,
  begun: 0.35,
  fadeIn: 0.1,
  fadeOut: 1 / 3,
  alpha: 1,
  floor: 0.8,
  push: 30,
  /**
   * By night the fire lights the foot of its column, `red`, and so much of the way up it that light is gone, `hot`. The smoke's own colour there is taken down by
   * `hides` as it is, since under the moon it was so pale that the red was lost in it; and by day it has a share of the fire's light, and not so far up.
   */
  hot: 0.45,
  red: [0.6, 0.15, 0.022] as Rgb,
  hides: 0.8,
  day: { share: 0.35, to: 0.2 },
} as const;

/** How far over and under a height the puffs are that say where the column's middle is there, in metres. */
const ABOUT = 25;

/** How far through a unit a fire's column is begun, so that the three do not rise in step. The same golden fraction as the effects'. */
const OFFSET = 0.6180339887498949;

/** A number from 0 to 1 of a puff's own, by which of them it is of all there are and its round: another for each `salt`. */
const own = (puff: number, round: number, salt: number): number => hash01(puff, round, 0x5bd1e995 + salt);

export class Column {
  /** How many puffs there can be at once, one fire's for each fire: the sprites the data has room for. */
  readonly capacity: number;
  /** The sprites of the last step, `SPRITE_STRIDE` floats each (position, size, colour, alpha), made once and written into. */
  readonly data: Float32Array;
  /**
   * Where the columns stand, for what is behind them: how far they lean at the two heights `STANDS.over`, the same for all since the wind is, and for each fire its
   * foot, where the first of its puffs is, and how thick its smoke is, nothing where it is out. Written into as the puffs are.
   */
  readonly told = new Float32Array(4 + 4 * OURS.smokes);
  private readonly wash: Wash = { x: 0, y: 0, down: 0 };
  /** The wind each puff leans in, written in place for each. */
  private readonly wind: Wind = { x: 0, y: 0 };

  /** `spare` is room left in the data after the puffs, for whatever else is drawn as sprites: with it there may be no more than the renderer takes, which leaves out the rest and says nothing. */
  constructor(
    private readonly fires: readonly FirePlace[],
    spare = 0,
  ) {
    this.capacity = fires.length * COLUMN.puffs;
    if (this.capacity + spare > SPRITE_CAPACITY)
      throw new Error(
        `${fires.length} fires of ${COLUMN.puffs} puffs and ${spare} sprites besides are more than the renderer's ${SPRITE_CAPACITY}`,
      );
    this.data = new Float32Array((this.capacity + spare) * SPRITE_STRIDE);
    fires
      .slice(0, OURS.smokes)
      .forEach(({ x, y, patches }, f) => this.told.set([x, y, patches[0].z + COLUMN.from], 4 + f * 4));
  }

  /**
   * The puffs of the fires, at game time `t`, written into `data`, and how many there are to draw: the fires are `views`, in
   * the order of the places, and `source` is the rotor's wash if it is blowing. A fire that is out has its puffs' places and nothing in them, since
   * a puff is told from the next by its place, and the others would change their shapes as one went out; with none burning there are none. Each is in
   * the light the air has, and the lowest in the fire's own; and `blowing` tells how the wind blew at a time, which each puff leans by.
   */
  step(
    t: number,
    views: readonly FireView[],
    source?: Readonly<WashSource>,
    { air, dark: night }: Readonly<OnSmoke> = DAYLIGHT,
    blowing: (t: number, out: Wind) => Wind = windAt,
  ): number {
    const {
      puffs,
      life,
      from,
      rise,
      wind,
      size,
      aside,
      unlike,
      begun,
      fadeIn,
      fadeOut,
      alpha,
      floor,
      push,
      hot,
      red,
      hides,
      day,
      ragged,
    } = COLUMN;
    const dark = SMOKE.colour;
    const pale = SMOKE.fade;
    const d = this.data;
    const w = this.wash;
    let burning = 0;
    const { told } = this;
    // the lean is the middle of the puffs about each height, each weighing the less the farther it is from there, so that none comes or goes at a step
    let [midX, midY, mids, topX, topY, tops] = [0, 0, 0, 0, 0, 0];
    for (let f = 0; f < this.fires.length; f++) {
      const view = f < views.length ? views[f] : undefined;
      const first = f * puffs;
      if (f < OURS.smokes) told[7 + f * 4] = 0;
      if (!view || view.burning <= 0) {
        for (let k = 0; k < puffs; k++) d[(first + k) * SPRITE_STRIDE + 7] = 0;
        continue;
      }
      burning++;
      const place = this.fires[f];
      const thick = alpha * Math.max(floor, view.burning / place.patches.length);
      const base = place.patches[0].z;
      if (f < OURS.smokes) told[7 + f * 4] = thick;
      for (let k = 0; k < puffs; k++) {
        const turns = t / life + k / puffs + f * OFFSET;
        const phase = turns % 1;
        const climbed = phase < 0 ? phase + 1 : phase;
        // carried by the wind of the moment it rose through, half its age ago, at a share of it that grows as it climbs
        const age = climbed * life;
        const blow = blowing(t - age / 2, this.wind);
        const carried = age * (wind.at + ((wind.top - wind.at) * climbed) / 2);
        const round = Math.floor(turns);
        const across =
          (size.from + (size.to - size.from) * climbed) * (1 + unlike * (2 * own(first + k, round, 1) - 1));
        const way = 2 * Math.PI * own(first + k, round, 2);
        const off = aside * across * own(first + k, round, 3);
        let x = place.x + blow.x * carried + Math.cos(way) * off,
          y = place.y + blow.y * carried + Math.sin(way) * off;
        const over = (rise - from) * climbed;
        const z = base + from + over;
        const mid = Math.max(0, 1 - Math.abs(over - STANDS.over[0]) / ABOUT);
        const top = Math.max(0, 1 - Math.abs(over - STANDS.over[1]) / ABOUT);
        midX += mid * (x - place.x);
        midY += mid * (y - place.y);
        mids += mid;
        topX += top * (x - place.x);
        topY += top * (y - place.y);
        tops += top;
        // a puff over the hub is over the rotor, whose air is blown down and out from under it and not up past it
        if (source && z <= source.z + HELICOPTER.size.mastTop) {
          washAt(source, x, y, z, w);
          x += w.x * push;
          y += w.y * push;
        }
        const o = (first + k) * SPRITE_STRIDE;
        d[o] = x;
        d[o + 1] = y;
        d[o + 2] = z;
        d[o + 3] = across;
        // it is already part of the way to pale where the particles' smoke leaves off, and stays dark most of the way up, since pale smoke
        // over a pale sky is not seen from afar
        const aged = begun + (1 - begun) * climbed * climbed;
        const under = Math.max(0, 1 - climbed / hot);
        const lick = Math.max(0, 1 - climbed / day.to) * day.share;
        const glow = night * under;
        const keeps = 1 - hides * glow;
        for (let c = 0; c < 3; c++)
          d[o + 4 + c] =
            (dark[c] + (pale[c] - dark[c]) * aged) * air[c] * keeps +
            Math.max(red[c] * glow * under, SMOKE.hot[c] * lick);
        // it fades out over the last third of its own climb, which ends where it dies, and is none after
        const dies = 1 - ragged * own(first + k, round, 0);
        d[o + 7] = climbed >= dies ? 0 : thick * Math.min(1, climbed / fadeIn, (dies - climbed) / (fadeOut * dies));
      }
    }
    if (burning === 0) return 0;
    told[0] = midX / mids;
    told[1] = midY / mids;
    told[2] = topX / tops;
    told[3] = topY / tops;
    return this.capacity;
  }
}
