/** Every tree there is to draw: three or so of each kind, each built at every detail, with the colours of its wood and how its crown behaves. */
import type { TreeKind } from '../arena';
import { BROADLEAF, BUSH, PALM, PINE, POPLAR, VARIANTS, type Cell } from './atlas';
import { BROADLEAVES, broadleaf } from './broadleaf';
import { bush } from './bush';
import type { Built } from './leaves';
import { palm } from './palm';
import { pine } from './pine';
import { poplar } from './poplar';
import { barePine, snag } from './snag';

export type Rgb = [number, number, number];
/** A colour as it is seen, as the light has it. */
export const seen = (hex: number): Rgb =>
  [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((c) => (c / 255) ** 2.2) as Rgb;

export interface Model extends Built {
  /** Its kind, by its place among those asked for, and which of them it is. */
  kind: number;
  name: string;
  layer: number;
  /** The bark in the layer, and the colour of it. */
  bark: Cell;
  wood: Rgb;
  /** How high over its foot the middle of its crown is, at a size of one, and how much the crown is drawn in as its leaves grow. */
  middle: number;
  inward: number;
}

interface Kind {
  build: (variant: number) => Built;
  /** The wood of one variant, where it is not that of the rest. */
  but?: { variant: number; wood: number };
  layer: number;
  bark: Cell;
  wood: number;
  middle: number;
  inward: number;
}
const KINDS: Record<TreeKind, Kind> = {
  broadleaf: {
    build: (v) => (v === BROADLEAVES ? snag() : broadleaf(v)),
    ...BROADLEAF,
    wood: 0x6a6054,
    middle: 5.8,
    inward: 0.18,
  },
  pine: { build: (v) => (v === 3 ? barePine() : pine(v)), ...PINE, wood: 0x64574b, middle: 6, inward: 0 },
  poplar: {
    build: poplar,
    ...POPLAR,
    wood: 0x766f60,
    but: { variant: 1, wood: 0xa09a88 },
    middle: 6.4,
    inward: 0.22,
  },
  palm: { build: palm, layer: PALM.layer, bark: PALM.bark, wood: 0x887f72, middle: 7, inward: 0 },
  bush: { build: bush, ...BUSH, wood: 0x5c5145, middle: 0.8, inward: 0.1 },
};
/** The wood of a tree long dead. */
const GREY = 0x8d867b;

/** Which of a kind's variants is dead, and what share of its trees are that one. */
export const DEAD_VARIANT: Partial<Record<TreeKind, { variant: number; share: number }>> = {
  broadleaf: { variant: BROADLEAVES, share: 0.022 },
  pine: { variant: 3, share: 0.035 },
};

/** Every model of `kinds`, a kind's variants together. */
export function treeModels(kinds: readonly TreeKind[]): readonly Model[] {
  return kinds.flatMap((kind, index) =>
    Array.from({ length: VARIANTS[kind] }, (_, v): Model => {
      const { build, layer, bark, wood, but, middle, inward } = KINDS[kind];
      const dead = DEAD_VARIANT[kind]?.variant === v;
      return {
        ...build(v),
        kind: index,
        name: dead ? `dead ${kind}` : `${kind} ${v + 1}`,
        layer,
        bark,
        wood: seen(dead ? GREY : but?.variant === v ? but.wood : wood),
        middle,
        inward: dead ? 0 : inward,
      };
    }),
  );
}
