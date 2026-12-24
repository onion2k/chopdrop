/**
 * Where nothing may grow or lie, worked out from what the game has put on the island, which is handed in: round the pads, the hidden
 * packages, those waiting to be rescued, the flags, the fires and the feet of the structures. A player has to find these at a
 * glance, and what is drawn on the ground is not solid, so none of it may be where something is that is.
 */
import type { Kept } from './cover-land';
import type { Block } from './solids';

interface Spot {
  readonly x: number;
  readonly y: number;
}

/** What there is on the island that has to be seen, or stands there. */
export interface Placed {
  pads: readonly (Spot & { readonly radius: number })[];
  packages: readonly Spot[];
  people: readonly Spot[];
  /** Where a flag's pole stands on the ground. */
  flags: readonly Spot[];
  /** Every patch that burns. */
  fires: readonly Spot[];
  blocks: readonly Pick<Block, 'x' | 'y' | 'yaw' | 'length' | 'width'>[];
}

/** How far past each of them it is bare, in metres: past a pad's rim, and past a fire as far as its black ground is laid (`props/burnt.ts`). */
export const BARE = { pad: 2.1, package: 2.6, person: 3.5, flag: 1.2, fire: 7, block: 1 } as const;
/** And how far past each nothing stands higher than a knee, so that it is seen from low down as well as from over it. */
export const LOW = { pad: 12, package: 12, person: 12, flag: 9, fire: 9, block: 3 } as const;

const disc = ({ x, y }: Spot, what: keyof typeof BARE, radius = 0): Kept => ({
  x,
  y,
  yaw: 0,
  long: 0,
  wide: 0,
  round: radius + BARE[what],
  low: radius + LOW[what],
});

export function keptBare({ pads, packages, people, flags, fires, blocks }: Placed): Kept[] {
  return [
    ...pads.map((p) => disc(p, 'pad', p.radius)),
    ...packages.map((p) => disc(p, 'package')),
    ...people.map((p) => disc(p, 'person')),
    ...flags.map((p) => disc(p, 'flag')),
    ...fires.map((p) => disc(p, 'fire')),
    ...blocks.map((b) => ({
      ...{ x: b.x, y: b.y, yaw: b.yaw, long: b.length / 2, wide: b.width / 2 },
      ...{ round: BARE.block, low: LOW.block },
    })),
  ];
}
