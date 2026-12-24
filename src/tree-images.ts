/**
 * The trees' card images, layers 1 to 4: the broadleaf's leaves, the pine's needles, the poplar's and the bush's leaves, and the palm's fronds.
 * What is where in each is in `trees/atlas.ts`.
 */
import type { Painter } from './card-images';
import { ATLAS } from './trees/atlas';
import {
  bareTwigs,
  bark,
  bough,
  fillClear,
  halfFrond,
  paleBark,
  spray,
  type LeafShape,
  type Spray,
} from './trees/paint-leaves';

const S = ATLAS.side;
const half = S / 2;

const OVATE: LeafShape = { wide: 0.6, widest: 0.42, fold: 0.34 };
const ROUND: LeafShape = { wide: 0.88, widest: 0.42, fold: 0.26 };
const LEATHER: LeafShape = { wide: 0.5, widest: 0.5, fold: 0.42 };

const BROAD: Spray = {
  shape: OVATE,
  leaf: 21,
  apart: 7,
  splay: 0.95,
  twigs: 9,
  reach: 0.62,
  lean: 0.95,
  tall: 0.8,
  light: [0.2, 0.62],
};
const SMALL: Spray = {
  shape: ROUND,
  leaf: 17,
  apart: 7.5,
  splay: 1.1,
  twigs: 8,
  reach: 0.56,
  lean: 0.85,
  tall: 0.8,
  light: [0.2, 0.62],
};
const SHRUB: Spray = {
  shape: LEATHER,
  leaf: 17,
  apart: 6.5,
  splay: 0.85,
  twigs: 8,
  reach: 0.58,
  lean: 0.9,
  tall: 0.8,
  light: [0.13, 0.6],
};

const broadleaf: Painter = (g) => {
  spray(g, 13, 0, 0, half, BROAD);
  spray(g, 17, half, 0, half, { ...BROAD, twigs: 7, lean: 1.15, reach: 0.68 });
  spray(g, 19, 0, half, half, { ...BROAD, leaf: 19, twigs: 10, tall: 0.76 });
  bark(g, 14, half, half, 128, 256, 9, 46);
  bareTwigs(g, 16, 384, 384, 128);
  fillClear(g, S);
};
const pine: Painter = (g) => {
  bough(g, 21, 0, 0, half, 0.9);
  bough(g, 23, half, 0, half, 0.7);
  bough(g, 27, 0, half, half, 0.8);
  bark(g, 24, half, half, 128, 256, 7, 26);
  bareTwigs(g, 26, 384, 384, 128);
  fillClear(g, S);
};
const poplar: Painter = (g) => {
  spray(g, 31, 0, 0, half, SMALL);
  spray(g, 32, half, 0, half, { ...SMALL, twigs: 6, lean: 1.1, reach: 0.62 });
  spray(g, 33, 0, half, half, SHRUB);
  paleBark(g, 34, half, half, 128, 256);
  bareTwigs(g, 36, 384, 384, 128);
  fillClear(g, S);
};
const palm: Painter = (g) => {
  halfFrond(g, 41, 0, 0, 512, 112, 0.02);
  halfFrond(g, 42, 0, 112, 512, 112, 0.1);
  halfFrond(g, 43, 0, 224, 512, 96, 0.2);
  halfFrond(g, 44, 0, 320, 384, 96, 0.4);
  bark(g, 45, 384, 320, 128, 192, 8, 60, 9);
  fillClear(g, S);
};

/** In the order of `CARD_LAYER`. */
export const treeImages: Painter[] = [broadleaf, pine, poplar, palm];
