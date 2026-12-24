/**
 * The trees as they are drawn: each with as many of its leaves as can be told apart from where the eye is, and a plain one of each that only casts its shadow. A
 * group for every model at each detail, with room in it for every tree of the model.
 *
 * Every frame the trees that can be seen are written into the groups afresh, the nearest first, so that what is behind them is hidden before it
 * is worked out; and those whose shadows can be seen, into theirs. All of it is sized once and nothing is made. It is some eight
 * thousand sums and a few thousand placements a frame, a quarter of a millisecond, and is what lets the trees be made of leaves: were every
 * tree on the island drawn as the near ones are there would be twenty million triangles, and under a million are.
 *
 * A tree the downwash leans is leaned wherever it is drawn, one on a burnt patch is drawn nowhere, and one beside it is singed. It is handed the trees as numbers
 * and never the renderer: `upload` is asked each frame, and says through what it is handed what has to go to it.
 */
import { MATERIAL_STRIDE, PATTERN_STRIDE, type GameGroup } from 'artshape-render/game/renderer';
import type { TreeKind } from '../arena';
import { lean, place } from '../matrix';
import { seeded } from '../random';
import type { Sway } from '../sway';
import type { View } from '../view';
import { SHADE_ENDS, WOOD_ENDS, partFor, partsOf, shareAt } from './distances';
import { LEAF, SHADOW, SINGE, TOLD, WOOD_MARK } from './leaf-matter';
import { VARIANTS } from './atlas';
import { DETAILS, LEAVES, SHADE, STICKS, WOOD, type Detail } from './leaves';
import { LitBy, type Lamp } from './lit';
import { seen, treeModels, type Model, type Rgb } from './models';
import { Singed } from './singed';
import { SKIRT, skirtsOf, type Planted } from './skirts';
import { Stands } from './stands';

/** A pool the renderer draws from: a placement and a colour for each tree in it. */
interface Pool {
  matrices: Float32Array;
  colours: Float32Array;
  /** How many trees are in it, and how many the renderer was last told of. */
  count: number;
  told: number;
  /** The first part of the pool: an eighth of it, two eighths and so on, so that a pool nearly empty is not all sent. */
  parts: { matrices: Float32Array; colours: Float32Array }[];
}
const PARTS = 8;

/**
 * The colours a kind's leaves run between, as they are in the hand: dull, near as red as they are green. Which two a tree is between is the
 * wood it is in, so that a hillside has stands of the one and of the other; how far between is its own.
 */
const FOLIAGE: Record<TreeKind, { from: Rgb; to: Rgb; dry: Rgb }> = {
  broadleaf: { from: seen(0x4b5836), to: seen(0x666a3d), dry: seen(0x786c42) },
  pine: { from: seen(0x505636), to: seen(0x62633d), dry: seen(0x63563b) },
  poplar: { from: seen(0x5a6540), to: seen(0x6d7145), dry: seen(0x716a42) },
  palm: { from: seen(0x515c37), to: seen(0x6a6b42), dry: seen(0x827248) },
  bush: { from: seen(0x434d31), to: seen(0x595b38), dry: seen(0x6f6143) },
};
/** How many in a hundred trees have begun to go over, and how far they have gone at the least and the most. */
const DRY = { share: 0.05, from: 0.2, to: 0.6 };

/** What each detail is called. */
const NAMES: Readonly<Record<Detail, string>> = {
  [WOOD]: 'wood',
  [STICKS]: 'sticks',
  [LEAVES[0]]: 'leaves',
  [LEAVES[1]]: 'half its leaves',
  [LEAVES[2]]: 'some leaves',
  [LEAVES[3]]: 'few leaves',
  [LEAVES[4]]: 'fewest leaves',
  [SHADE]: 'shadow',
};
const solid = (detail: Detail): boolean => detail === WOOD || detail === STICKS;

/** How fast a tree leans, as it is told beside its colour: 0 to 1, a half where it stands still, and never so near either end that it would round into the colour. */
const goingAt = (rate: number): number => 0.5 + Math.max(-0.49, Math.min(0.49, rate / (2 * TOLD.fastest)));

/** Where one stands, which way it is turned, how broad it is one way and the other, and how tall. */
interface Placement {
  x: number;
  y: number;
  z: number;
  yaw: number;
  wide: number;
  deep: number;
  tall: number;
}

/** How the trees are sorted by distance: this many rings, close together near by, where what hides what matters. */
const RINGS = 64;

export interface Trees {
  /** The kinds there are, by which the trees are told. */
  kinds: readonly TreeKind[];
  /** The trees as the island has them, `stride` floats each: kind, x, y, z, yaw, size and shade. */
  trees: Float32Array;
  stride: number;
  count: number;
  /** How far off a lamp is half as bright, in metres. */
  half: number;
  /** The patches of ground that may burn, by which `burn` is told. */
  patches?: readonly { readonly x: number; readonly y: number }[];
  /** The land the woods' skirts stand on, and where nothing may; there are none without. */
  skirts?: Planted;
}

export class Forest {
  /** The renderer's groups, a detail after a detail and a model after a model, in the order `upload` names them by. */
  readonly groups: GameGroup[] = [];
  readonly names: string[] = [];
  private readonly pools: Pool[] = [];
  /** Each model's pool at each detail, by the detail's number and then the model's; null where it has no mesh. */
  private readonly by: (Pool | null)[] = [];
  private readonly models: readonly Model[];
  /** Of each model: the shares its leaves are built with, how far it reaches from its middle, and how far from there to its top. */
  private readonly shares: (readonly number[])[];
  private readonly reach: Float64Array;
  private readonly over: Float64Array;
  /** How many there are to draw: the island's own trees, and after them the shrubs at their feet, those of tree `t` from `skirt[t]` up to `skirt[t + 1]`, each of which does as its tree does. */
  private readonly count: number;
  private readonly skirt: Uint32Array;
  /** Of each tree: its size; its model; its placement as it stands now, and its colour. */
  private readonly size: Float32Array;
  private readonly model: Uint8Array;
  private readonly placed: Float32Array;
  private readonly colour: Float32Array;
  /** How fast each is leaning, as it is told with its colour: a half where it stands still. */
  private readonly going: Float32Array;
  /** Whether it is drawn at all, and how far a fire beside it has singed it, as it is told with its lamps. */
  private readonly gone: Uint8Array;
  private readonly singe: Float32Array;
  private readonly singed: Singed;
  /** The trees leaned at the last write, and a mark a tree for those that still are. */
  private readonly leaning: Int32Array;
  private leaningCount = 0;
  private readonly moving: Uint8Array;
  /** The trees in view this frame, which ring each is in, how far off it is, and where each ring's begin. */
  private readonly inView: Int32Array;
  private readonly ring: Uint8Array;
  private readonly away: Float32Array;
  private readonly starts = new Int32Array(RINGS + 1);
  private readonly sorted: Int32Array;
  private readonly lit: LitBy;
  /** The view it was last written for, how many lamps were lit and whether there were shadows, so that a still picture is not written again. */
  private looks = -1;
  private shone = 0;
  private shaded = true;

  constructor({ kinds, trees, stride, count: own, half, patches = [], skirts }: Trees) {
    this.models = treeModels(kinds);
    const low = kinds.indexOf('bush');
    const standing = { trees, stride, count: own, low };
    const stands = new Stands(standing);
    const shrubs = skirts && low >= 0 ? skirtsOf(stands, standing, kinds, skirts) : null;
    this.skirt = shrubs ? shrubs.first.map((k) => k + own) : new Uint32Array(own + 1).fill(own);
    const count = this.skirt[own];
    this.count = count;
    this.lit = new LitBy(half);
    this.size = new Float32Array(count);
    this.model = new Uint8Array(count);
    this.placed = new Float32Array(count * 16);
    this.colour = new Float32Array(count * 3);
    this.going = new Float32Array(count * 3).fill(0.5);
    this.gone = new Uint8Array(count);
    this.singe = new Float32Array(count);
    this.singed = new Singed(patches, { trees, stride, count: own });
    this.leaning = new Int32Array(count);
    this.moving = new Uint8Array(count);
    this.inView = new Int32Array(count);
    this.ring = new Uint8Array(count);
    this.away = new Float32Array(count);
    this.sorted = new Int32Array(count);
    const r = seeded(77);
    const variants = stands.variants(kinds);
    const perModel = new Uint32Array(this.models.length);
    const first = kinds.map((_, k) => this.models.findIndex((m) => m.kind === k));
    /** One of a kind, put where it stands in the colour of its leaves. */
    const put = (t: number, kind: number, variant: number, at: Placement, shade: number) => {
      const { x, y, z, yaw, wide, deep, tall } = at;
      this.model[t] = first[kind] + variant;
      perModel[this.model[t]]++;
      this.size[t] = tall;
      place(this.placed, t, x, y, z - 0.05, yaw, wide, deep, tall);
      const { from, to, dry } = FOLIAGE[kinds[kind]];
      const stand =
        0.5 +
        0.5 * Math.sin(x * 0.019 + 2.1 * Math.sin(y * 0.013 + kind)) * Math.cos(y * 0.023 + 1.7 * Math.sin(x * 0.011));
      const share = Math.max(0, Math.min(1, stand * 0.65 + 0.35 * r()));
      const over = r() < DRY.share ? DRY.from + (DRY.to - DRY.from) * r() : 0;
      const light = 1.14 + 0.24 * shade;
      for (let c = 0; c < 3; c++) {
        const green = from[c] + (to[c] - from[c]) * share;
        this.colour[t * 3 + c] = Math.round((green + (dry[c] - green) * over) * light * TOLD.colour);
      }
    };
    for (let t = 0; t < own; t++) {
      const o = t * stride;
      const [x, y, z, yaw, size, shade] = [1, 2, 3, 4, 5, 6].map((k) => trees[o + k]);
      // as tall as the game has it, less a little, and more or less broad, one way and the other
      const broad = () => size * (WIDE[0] + (WIDE[1] - WIDE[0]) * r());
      const tall = size * (0.93 + 0.07 * r());
      put(t, trees[o], variants[t], { x, y, z, yaw, wide: broad(), deep: broad(), tall }, shade);
    }
    for (let k = own; k < count; k++) {
      const [x, y, z, yaw, wide, tall] = shrubs!.at.subarray((k - own) * SKIRT.stride);
      put(k, low, Math.floor(r() * VARIANTS.bush), { x, y, z, yaw, wide, deep: wide, tall }, 2 * r() - 1.3);
    }
    this.shares = this.models.map((m) => partsOf(m.least));
    this.reach = Float64Array.from(this.models, (m) => reachOf(m));
    this.over = Float64Array.from(this.models, (m) => topOf(m) - m.middle);
    for (const detail of DETAILS) this.models.forEach((m, k) => this.by.push(this.poolOf(m, perModel[k], detail)));
  }

  private poolOf(model: Model, trees: number, detail: Detail): Pool | null {
    const { layer, bark, wood, middle, least, inward } = model;
    const mesh = model.meshes[detail];
    if (!mesh.indices.length || !trees) return null;
    const matrices = new Float32Array(trees * 16);
    const colours = new Float32Array(trees * MATERIAL_STRIDE);
    const patterns = new Float32Array(trees * PATTERN_STRIDE);
    const says = solid(detail)
      ? [...wood, WOOD_MARK, layer, bark.u, bark.v, 0]
      : [0, middle, 1, detail === SHADE ? SHADOW : LEAF + least, ...wood, inward];
    for (let k = 0; k < trees; k++) patterns.set(says, k * PATTERN_STRIDE);
    const parts = Array.from({ length: PARTS }, (_, k) => {
      const n = Math.ceil((trees * (k + 1)) / PARTS);
      return { matrices: matrices.subarray(0, n * 16), colours: colours.subarray(0, n * MATERIAL_STRIDE) };
    });
    const pool: Pool = { matrices, colours, count: 0, told: 0, parts };
    this.pools.push(pool);
    this.names.push(`${model.name} ${NAMES[detail]}`);
    // the wood wears no image, and so is drawn as what is solid is: the hardware works out only the nearest of those at each pixel, however they come
    const worn = solid(detail) ? {} : { card: { layer } };
    this.groups.push({
      mesh,
      matrices,
      materials: colours,
      patterns,
      count: 0,
      ...worn,
      shadow: detail === SHADE,
      occlusion: solid(detail),
    });
    return pool;
  }

  /**
   * The trees chosen and placed for what is in `view`, with the first `shining` of `lamps` lit and their shadows drawn if there are any, and what has changed handed
   * to the renderer by a group's place among `groups`.
   */
  upload(
    move: (group: number, matrices: Float32Array, count: number) => void,
    tint: (group: number, colours: Float32Array) => void,
    view: View,
    lamps: readonly Lamp[],
    shining: number,
    shadows = true,
  ): void {
    // by night the lamps move, and it is always written again
    if (
      view.looks === this.looks &&
      this.leaningCount === 0 &&
      shining === 0 &&
      this.shone === 0 &&
      shadows === this.shaded
    )
      return;
    this.looks = view.looks;
    this.shone = shining;
    this.shaded = shadows;
    this.lit.set(lamps, shining);
    this.look(view, shining > 0, shadows);
    for (let k = 0; k < this.pools.length; k++) {
      const pool = this.pools[k];
      if (pool.count === 0 && pool.told === 0) continue;
      let part = 0;
      while (part < PARTS - 1 && pool.parts[part].matrices.length < pool.count * 16) part++;
      move(k, pool.parts[part].matrices, pool.count);
      // what only casts a shadow has no colour to be seen
      if (this.groups[k].shadow === false) tint(k, pool.parts[part].colours);
      pool.told = pool.count;
    }
  }

  /** A tree drawn nowhere, or drawn again: for a patch that burns, where a charred pole takes its place. */
  hide(tree: number, hidden: boolean): void {
    this.gone[tree] = hidden ? 1 : 0;
    this.gone.fill(this.gone[tree], this.skirt[tree], this.skirt[tree + 1]);
    this.looks = -1;
  }

  /** That a patch has burnt, or is whole again: the trees that stand beside it are singed, or green. */
  burn(patch: number, burnt: boolean): void {
    this.singed.burn(patch, burnt, this.singes);
  }
  private readonly singes = (tree: number, level: number): void => {
    this.singe[tree] = level * SINGE;
    this.singe.fill(level * SINGE, this.skirt[tree], this.skirt[tree + 1]);
    this.looks = -1;
  };

  private look(view: View, night: boolean, shadows: boolean): void {
    const { size, gone, away, ring, inView, starts, sorted, pools, by, model, models, placed, shares, lit, over } =
      this;
    const across = models.length;
    const own = this.skirt[0];
    for (let k = 0; k < pools.length; k++) pools[k].count = 0;
    starts.fill(0);
    let n = 0;
    for (let t = 0; t < this.count; t++) {
      if (gone[t]) continue;
      const o = t * 16;
      const m = model[t];
      const up = models[m].middle;
      // the middle of the crown as it stands, leaned if it is, with room for how far the lean takes its top from over it
      const x = placed[o + 12] + placed[o + 8] * up;
      const y = placed[o + 13] + placed[o + 9] * up;
      const z = placed[o + 14] + placed[o + 10] * up;
      const leaned = Math.sqrt(placed[o + 8] * placed[o + 8] + placed[o + 9] * placed[o + 9]);
      const reach = this.reach[m] * size[t] + leaned * over[m];
      const far = view.distance(x, y, z);
      // a shrub is lost under its tree from far off, and its shadow in the tree's from nearer
      const shrub = t >= own;
      if (shrub && far > SKIRT.seen) continue;
      // a tree casts if any of its shadow may be in the picture, from its top's to its foot
      if (shadows && far < (shrub ? SKIRT.shades : SHADE_ENDS) && view.shades(x, y, z, reach, 2 * up * size[t]))
        this.put(by[SHADE * across + m], t, 0);
      if (!view.sees(x, y, z, reach)) continue;
      away[t] = far;
      const k = Math.min(RINGS - 1, Math.floor(far < 160 ? far / 4 : 40 + (far - 160) / 40));
      ring[t] = k;
      starts[k + 1]++;
      inView[n++] = t;
    }
    for (let k = 0; k < RINGS; k++) starts[k + 1] += starts[k];
    for (let k = 0; k < n; k++) sorted[starts[ring[inView[k]]]++] = inView[k];
    for (let k = 0; k < n; k++) {
      const t = sorted[k];
      const far = away[t];
      const o = t * 16;
      const m = model[t];
      const up = models[m].middle;
      const by1 = night
        ? lit.choose(
            placed[o + 12] + placed[o + 8] * up,
            placed[o + 13] + placed[o + 9] * up,
            placed[o + 14] + placed[o + 10] * up,
            this.reach[m] * size[t],
          )
        : 0;
      this.put(by[(far < WOOD_ENDS ? WOOD : STICKS) * across + m], t, by1);
      // the shader works out the share for itself, and may round it the other way
      const part = partFor(shareAt(far * 0.999, models[m].least), shares[m]);
      this.put(by[LEAVES[part] * across + m], t, by1);
    }
  }

  /** A tree put in a pool, lit by which lamps, which is told in the place of its roughness with how far it is singed, and with its colour how fast it leans, as `leaf-matter.ts` reads both. */
  private put(pool: Pool | null, tree: number, lit: number): void {
    if (!pool) return;
    const { placed, colour, going } = this;
    const { matrices, colours } = pool;
    const k = pool.count++;
    for (let f = tree * 16, t = k * 16, end = t + 16; t < end;) matrices[t++] = placed[f++];
    const from = tree * 3;
    const to = k * MATERIAL_STRIDE;
    colours[to] = colour[from] + going[from];
    colours[to + 1] = colour[from + 1] + going[from + 1];
    colours[to + 2] = colour[from + 2] + going[from + 2];
    colours[to + 3] = lit + this.singe[tree];
  }

  /** Each tree the sway is moving leaned as it says, with the shrubs at its foot, and each it has let go since the last write stood up again. */
  bow(sway: Sway): void {
    const { leaning, moving, skirt } = this;
    for (let k = 0; k < sway.count; k++) moving[sway.tree[k]] = 1;
    const were = this.leaningCount;
    for (let n = 0; n < were; n++) {
      const t = leaning[n];
      if (moving[t]) continue;
      this.stand(t);
      for (let s = skirt[t]; s < skirt[t + 1]; s++) this.stand(s);
    }
    for (let k = 0; k < sway.count; k++) {
      const t = sway.tree[k];
      moving[t] = 0;
      this.tip(t, sway, k);
      for (let s = skirt[t]; s < skirt[t + 1]; s++) this.tip(s, sway, k);
      leaning[k] = t;
    }
    this.leaningCount = sway.count;
    if (were > 0 || sway.count > 0) this.looks = -1;
  }

  private stand(t: number): void {
    lean(this.placed, t, 0, 0, 0, this.size[t]);
    this.going.fill(0.5, t * 3, t * 3 + 3);
  }

  /** One leaned as the sway has its `k`th, and told how fast it is going. */
  private tip(t: number, sway: Sway, k: number): void {
    const { placed, size, going } = this;
    lean(placed, t, sway.leanX[k], sway.leanY[k], sway.squash[k], size[t]);
    going[t * 3] = goingAt(sway.leanXRate[k] * size[t]);
    going[t * 3 + 1] = goingAt(sway.leanYRate[k] * size[t]);
    going[t * 3 + 2] = goingAt(-sway.squashRate[k] * size[t]);
  }
}

/** How broad a tree is for its size, the least and the most. */
export const WIDE = [0.84, 1.1] as const;

/** How far any of a model is from its middle, at a size of one and as broad as a tree may be, with room for its leaves as they grow. */
function reachOf({ meshes, middle }: Model): number {
  let most = 0;
  for (const { positions: p } of meshes)
    for (let k = 0; k < p.length; k += 3)
      most = Math.max(most, Math.hypot(p[k] * WIDE[1] * 1.08, p[k + 1] * WIDE[1] * 1.08, p[k + 2] - middle));
  return most;
}
/** How high the top of one is. */
function topOf({ meshes }: Model): number {
  let top = 0;
  for (const { positions: p } of meshes) for (let k = 2; k < p.length; k += 3) top = Math.max(top, p[k]);
  return top;
}
