/**
 * The world as it is drawn: the island, which does not move, and the helicopter, the trees and the made things, which do. The
 * island is the land in a mesh for each thing it is made of, the sea, the lakes and the rivers as clear water, and the pads and
 * structures that stand on it. It is built once, at boot, from the typed arrays the generator made. What moves is a list of
 * groups fixed once, each with a pool of placements; what each kind of thing looks like and where it stands is said by a file of
 * its own under `props/`, and here is only the list, which of it is in view and `changed`, which says what has been written. It is
 * handed what it draws from, and never the renderer. The fires' flames and smoke, the flares and the spray are particles,
 * which `effects.ts` emits; what is drawn here of a fire is the ground under it.
 */
import { FLOW_CLEAR, FLOW_GLOW, packFlow } from 'artshape-render/game/flow';
import { MATERIAL_STRIDE, PATTERN_STRIDE, type GameGroup, type GroupSpans } from 'artshape-render/game/renderer';
import type { Box } from 'artshape-render/game/shadows';
import { packTexture } from 'artshape-render/game/texture';
import type { Mesh } from 'artshape-render/mesh/types';
import {
  COLLECTIBLES,
  FIRES,
  ISLAND,
  LEVELS,
  PACKAGES,
  TREE_KINDS,
  TREE_SHAPE,
  type Collectible,
  type FirePlace,
  type PackagePlace,
} from './arena';
import type { BucketPose } from './bucket';
import { CLEAR, SEA_SHEET, WATERS, type WaterPaint } from './clear-water';
import type { Light } from './day';
import { PATCH, treesOnPatches, type PatchTrees } from './fire';
import { evened, fallsOf, landedOf, rapidsOf, whiten, type Fall } from './falls';
import { FAR_PAINT, farLand } from './far-land';
import { freshen, mouthsOf } from './mouths';
import { BED, type GroundMap } from './ground-map';
import { HELICOPTER_GROUPS, drawHelicopter, helicopterGroups, type HelicopterPose } from './heli-draw';
import { HELICOPTER } from './helicopter';
import type { Kept } from './cover-land';
import { Forest } from './trees/forest';
import { SEA, SURFACE, TREE_STRIDE, type Island } from './island';
import { riverSheet, sheetAt, type Sheet } from './river-sheet';
import type { Sway } from './sway';
import { FLOODS, type Bulb } from './lamps';
import { place } from './matrix';
import { abutment, bridge } from './props/bridges';
import { Bulbs } from './props/bulbs';
import { LITTER, charredFork, charredTrunk, forked, layLitter, litterMesh, standing } from './props/burnt';
import { Laid, burntGround } from './props/laid';
import { ALIGHT, CHAR, CONCRETE, FITTINGS, GRASS, ROCK, SLAB, STEELWORK, type Paint } from './props/coats';
import { Course } from './props/course';
import { Gold, Packages } from './props/found';
import type { View } from './view';
import { CARD_LAYER } from './card-layers';
import { InView, reachOf, type Told } from './props/in-view';
import { Maker } from './props/maker';
import type { Stand } from './props/mover';
import { padMeshes } from './props/pads';
import { CRATE } from './props/crates';
import type { Hung } from './props/hoisted';
import { CRATE_OUT, Parcels, stoodOn, type Going } from './props/parcels';
import { Rescues, trodden, type Winching } from './props/rescues';
import { rockMesh, rockfall } from './props/rockfall';
import { Slung, type BucketDrawn } from './props/slung';
import { Shutters, footings, towerMeshes } from './props/towers';
import type { Level } from './mission';
import type { Block } from './solids';
import { disc } from './meshes';

export type { HelicopterPose };

type Rgb = [number, number, number];

/**
 * The land is drawn as the four quarters its colour is painted in (`ground-map.ts`), each a group with one layer of the
 * ground's texture on it. Matte all over: nothing on it shines but the water. The renderer's own shading by
 * the picture's fourth channel is left at none, since that says how shut in a place is, and is the land's shader's to read.
 */
const LAND = { names: ['south-west', 'south-east', 'north-west', 'north-east'], roughness: 1, shade: 0 } as const;
/** What the land is painted with, as far as it is told here: the middle colour of each quarter, and how far a picture of one goes. */
type Painted = { layers: readonly { albedo: Rgb }[]; span: GroundMap['span'] };

/**
 * How far round the helicopter there is anything to cast the sun's shadow, each way, and the grid its middle is held to so the
 * shadow's edges do not crawl; and the ground ahead of the camera the shadows are drawn on, a square so far across, over the
 * outer share of which they fade out (`Scene.shadowFit`). A low sun throws the shadow of a hill across the valley beside it: when
 * the box was half this and nothing faded, that shadow stopped at a straight line across the land, eight metres on at each snap.
 */
const SHADOW_REACH = 256;
const SHADOW_SNAP = 8;
const SHADOW_FIT = { reach: 300, fade: 0.2 };
/** The box reaches this far under the sea to catch shadows on the shore, and a little over the helicopter's highest point. */
const SHADOW_FLOOR = -5;
const SHADOW_ROOF = 2;

/**
 * What a tree on a burning or burnt patch is drawn as: a black, matte, charred pole of the tree's own height, or of what is left
 * standing of it, `wider` times as wide as its trunk, since what is left when the bark has gone is thin; in place of the tree,
 * which the forest leaves out.
 */
const CHARRED = { wider: 0.45 };

/** How fast ground burns, in seconds of the game: how much of the way to black and alight a patch goes in one, how much of the way back, and a jump in time over which none of that is seen. */
const BURNS = { catches: 0.3, dies: 0.45, jump: 1 };

/** What the scene draws besides what is going: the fires' patches, by state, and the bucket. */
export interface Drawn {
  /** Each fire's patches as the model keeps them, in the order of the fires' places. */
  fires?: readonly { states: Uint8Array }[];
  bucket?: Readonly<BucketPose>;
  /** The crate on its line, if one is hooked. */
  load?: Hung;
  /** The light at this hour, which lights the lamps and puts the stars, the sun and the moon round `eye`. */
  light?: Readonly<Light>;
  eye?: readonly [number, number, number];
  /** The game's time, which the helicopter's lamps flash by. */
  t?: number;
  /** What the camera has in view, which says which of the made things are drawn; left out, all of them are. */
  view?: View;
}

/** What is fixed to the towers, the ladders and the cables and the bolts, is less than this across, by which it is known when it is too small to be seen. */
const FITTING = 0.25;
/** What of a fallen rock is the last to be seen, for each metre from its middle to its furthest: they lie among others of the same colour, and none is missed. */
const ROCKS = 0.6;

/** A placement that leaves a mesh where it is. */
function stay(): Float32Array {
  const m = new Float32Array(16);
  place(m, 0, 0, 0, 0);
  return m;
}

/** A mesh that has no texture, and so no `uvs`: the renderer reads positions, normals and indices and nothing else. */
function mesh(positions: Float32Array, normals: Float32Array, indices: Uint32Array): Mesh {
  return { positions, normals, uvs: new Float32Array(0), indices };
}

/**
 * The land, a mesh for each quarter of the island, in the order `quarterOf` counts them. The triangles
 * are the ones `Heightfield` draws, split along the same diagonal, so the helicopter stands on what is seen. A
 * triangle with its three corners `BED.depth` or more under the sea is left out: the water is clear, but not to there, and the
 * bed that lies deeper is most of the grid. Each mesh shares its
 * vertices among its own triangles, and their normals are the land's own, smooth across every join.
 */
function landMeshes(island: Island): Mesh[] {
  const { terrain, surface, sea, seaLevel } = island;
  const { cols, rows, cell, originX, originY, heights } = terrain;
  const n = cols - 1;
  const triangles = 2 * n * (rows - 1);

  // which triangles are drawn, as one more than their quarter, and how many there are of each
  const drawn = new Uint8Array(triangles);
  const counts = new Uint32Array(4);
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < n; i++) {
      const sq = j * n + i;
      const k = j * cols + i;
      const h00 = heights[k],
        h10 = heights[k + 1],
        h11 = heights[k + cols + 1],
        h01 = heights[k + cols];
      const covered = sea[sq] !== SEA.dry;
      const quarter = (i >= n / 2 ? 1 : 0) + (j >= (rows - 1) / 2 ? 2 : 0);
      const floor = seaLevel - BED.depth;
      if (covered ? Math.max(h00, h10, h11) > floor : surface[2 * sq] !== SURFACE.none) {
        drawn[2 * sq] = quarter + 1;
        counts[quarter]++;
      }
      if (covered ? Math.max(h00, h11, h01) > floor : surface[2 * sq + 1] !== SURFACE.none) {
        drawn[2 * sq + 1] = quarter + 1;
        counts[quarter]++;
      }
    }
  }

  // each quarter's triangles together, so a quarter is built from its own and not from a pass over the lot
  const starts = new Uint32Array(5);
  for (let quarter = 0; quarter < 4; quarter++) starts[quarter + 1] = starts[quarter] + counts[quarter];
  const fill = starts.slice();
  const grouped = new Uint32Array(starts[4]);
  for (let t = 0; t < triangles; t++) if (drawn[t]) grouped[fill[drawn[t] - 1]++] = t;

  const remap = new Int32Array(cols * rows).fill(-1);
  const made: Mesh[] = [];
  for (let quarter = 0; quarter < 4; quarter++) {
    const count = counts[quarter];
    const indices = new Uint32Array(count * 3);
    const order = new Int32Array(Math.min(count * 3, cols * rows));
    let used = 0;
    let o = 0;
    for (let g = starts[quarter]; g < starts[quarter + 1]; g++) {
      const t = grouped[g];
      const sq = t >> 1;
      const j = (sq / n) | 0;
      const k = j * cols + (sq - j * n);
      // the two triangles of a square, in the order Heightfield documents
      const a = k,
        b = t & 1 ? k + cols + 1 : k + 1,
        c = t & 1 ? k + cols : k + cols + 1;
      for (let corner = 0; corner < 3; corner++) {
        const v = corner === 0 ? a : corner === 1 ? b : c;
        let id = remap[v];
        if (id < 0) {
          id = remap[v] = used++;
          order[id] = v;
        }
        indices[o++] = id;
      }
    }
    const positions = new Float32Array(used * 3);
    const normals = new Float32Array(used * 3);
    for (let id = 0; id < used; id++) {
      const v = order[id];
      const j = (v / cols) | 0;
      const i = v - j * cols;
      positions[3 * id] = originX + i * cell;
      positions[3 * id + 1] = originY + j * cell;
      positions[3 * id + 2] = heights[v];
      terrain.normalAt(i, j, normals, 3 * id);
      remap[v] = -1;
    }
    made.push(mesh(positions, normals, indices));
  }
  return made;
}

/** What `static` adds a group with: its name, mesh and paint, and where it is placed and how often, if not once. */
type Add = (
  name: string,
  mesh: Mesh,
  paint: Paint,
  matrices?: Float32Array,
  count?: number,
  materials?: Float32Array,
  spans?: GroupSpans,
) => void;

/** Adds what a `Maker` has made, in the parts it was made in; nothing, where there is nothing made. */
const addMade = (add: Add, name: string, made: Maker, paint: Paint): void => {
  if (made.triangles > 0) add(name, made.build(), paint, undefined, undefined, undefined, made.spans());
};

/** One of the renderer's groups as the scene adds it: a paint that gives out light has a pattern a placement which says so. */
function groupOf(
  mesh: Mesh,
  paint: Paint,
  matrices: Float32Array,
  count: number | undefined,
  materials: Float32Array | undefined,
): GameGroup {
  const group: GameGroup = {
    mesh,
    matrices,
    count,
    materials,
    albedo: paint.albedo,
    roughness: paint.roughness,
  };
  if (paint.shadow === false) group.shadow = false;
  if (paint.occlusion === false) group.occlusion = false;
  if (paint.card) group.card = paint.card;
  if (paint.surface) group.surface = paint.surface;
  else if (paint.glow) {
    const placements = matrices.length / 16;
    const patterns = new Float32Array(placements * PATTERN_STRIDE);
    for (let k = 0; k < placements; k++)
      packFlow(patterns, k * PATTERN_STRIDE, {
        kind: FLOW_GLOW,
        scale: 1,
        speed: 0,
        glow: paint.glow,
        second: paint.albedo,
      });
    group.patterns = patterns;
  }
  return group;
}

/** What makes a group clear water to the renderer, drawn in a pass of its own over what is under it. */
function clearPattern({ deep, scale, speed, tilt }: Readonly<WaterPaint>): Float32Array {
  return packFlow(new Float32Array(PATTERN_STRIDE), 0, { kind: FLOW_CLEAR, scale, speed, glow: tilt, second: deep });
}

/** A set of grid squares of flat water, and how high its surface is. */
interface Patch {
  squares: ArrayLike<number>;
  z: number;
}

/**
 * Flat water over grid squares, each patch at its own height, sharing the corners squares have in common within a
 * patch so a sheet of them is one vertex a square and not four. The normals are straight up.
 */
function waterMesh(island: Island, patches: Patch[]): Mesh {
  const { terrain } = island;
  const { cols, rows, cell, originX, originY } = terrain;
  const n = cols - 1;
  let total = 0;
  for (const p of patches) total += p.squares.length;
  const vertexOf = new Int32Array(cols * rows);
  const owner = new Int32Array(cols * rows).fill(-1);
  // at most four vertices a square, and fewer where they are shared
  const corners = new Float32Array(total * 12);
  const indices = new Uint32Array(total * 6);
  let used = 0;
  let o = 0;
  patches.forEach((patch, which) => {
    const corner = (i: number, j: number): number => {
      const v = j * cols + i;
      if (owner[v] !== which) {
        owner[v] = which;
        vertexOf[v] = used;
        corners.set([originX + i * cell, originY + j * cell, patch.z], 3 * used++);
      }
      return vertexOf[v];
    };
    for (let s = 0; s < patch.squares.length; s++) {
      const sq = patch.squares[s];
      const j = (sq / n) | 0;
      const i = sq - j * n;
      const a = corner(i, j),
        b = corner(i + 1, j),
        c = corner(i + 1, j + 1),
        d = corner(i, j + 1);
      indices.set([a, b, c, a, c, d], o);
      o += 6;
    }
  });
  const positions = corners.slice(0, used * 3);
  const up = new Float32Array(used * 3);
  for (let k = 2; k < up.length; k += 3) up[k] = 1;
  return mesh(positions, up, indices);
}

/**
 * Where the lines of the sea's sheet run along one side of the grid, which starts at `origin` and is `across` wide: every
 * `SEA_SHEET.cell` over it and past it, and then further and further apart, out to the horizon, the same either way.
 */
function sheetLines(origin: number, across: number): number[] {
  const { cell, beyond, grow, reach } = SEA_SHEET;
  const out: number[] = [];
  for (let past = beyond, step = cell; past < reach; step = Math.max(cell, (past - beyond) / grow), past += step)
    out.push(past);
  out.push(reach);
  const fine: number[] = [];
  for (let v = cell - beyond; v < across + beyond; v += cell) fine.push(origin + v);
  return [...out.map((past) => origin - past).reverse(), ...fine, ...out.map((past) => origin + across + past)];
}

/**
 * The sea: one sheet at sea level from horizon to horizon, fine enough over the grid and round it to carry the swell, with no
 * square drawn under land that stands well clear of it (see `SEA_SHEET`). The sheet is one, near and far, so that there is no join
 * in it for the swell to open or for the sky to show.
 */
function seaSheet(island: Island): Mesh {
  const { terrain, seaLevel } = island;
  const { cols, cell, originX, originY, heights } = terrain;
  const across = (cols - 1) * cell;
  const xs = sheetLines(originX, across);
  const ys = sheetLines(originY, across);
  const [w, h] = [xs.length, ys.length];
  const positions = new Float32Array(w * h * 3);
  const normals = new Float32Array(w * h * 3);
  for (let j = 0, o = 0; j < h; j++)
    for (let i = 0; i < w; i++, o += 3) {
      positions[o] = xs[i];
      positions[o + 1] = ys[j];
      positions[o + 2] = seaLevel;
      normals[o + 2] = 1;
    }
  /** Whether the land is well over the sea at every corner of the grid in the square from (x0, y0) to (x1, y1) and a square of the grid round it. */
  const inland = (x0: number, y0: number, x1: number, y1: number): boolean => {
    const i0 = Math.round((x0 - originX) / cell) - 1,
      i1 = Math.round((x1 - originX) / cell) + 1,
      j0 = Math.round((y0 - originY) / cell) - 1,
      j1 = Math.round((y1 - originY) / cell) + 1;
    if (i0 < 0 || j0 < 0 || i1 >= cols || j1 >= cols) return false;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) if (heights[j * cols + i] < seaLevel + SEA_SHEET.under) return false;
    return true;
  };
  const indices = new Uint32Array((w - 1) * (h - 1) * 6);
  let o = 0;
  for (let j = 0; j + 1 < h; j++)
    for (let i = 0; i + 1 < w; i++) {
      if (inland(xs[i], ys[j], xs[i + 1], ys[j + 1])) continue;
      const a = j * w + i;
      indices.set([a, a + 1, a + w + 1, a, a + w + 1, a + w], o);
      o += 6;
    }
  return mesh(positions, normals, indices.slice(0, o));
}

/** The floor of the sea where its bed is too deep to be seen: one square plane, out as far as the sea is. */
function seaFloor(z: number): Mesh {
  const r = SEA_SHEET.reach;
  return mesh(
    new Float32Array([-r, -r, z, r, -r, z, r, r, z, -r, r, z]),
    new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]),
    new Uint32Array([0, 1, 2, 0, 2, 3]),
  );
}

/** How far up the swell lifts the water at the most, which is how far under land the edge of a sheet of it has to be. */
const LIFT = CLEAR.waves.reduce((sum, w) => sum + w.amplitude, 0);

export class Scene {
  /**
   * The moving placements, a pool a group in the order `dynamic` gives the groups: one placement each for the
   * helicopter's, and a placement a tree for the trees', where a kind's trunks and crowns share the one pool.
   */
  readonly pools: Float32Array[] = [];

  /**
   * Which of `pools` `write` changed, one a pool, so the page writes those to the renderer and leaves the rest: a
   * kind of tree is thousands of placements, and is only written again when one of its trees has moved.
   */
  changed = new Uint8Array(0);

  /** What of `pools` is drawn this frame, and how many placements of each, from the first: a pool itself and all of it, but for what only some of is in view. */
  readonly handed: Float32Array[] = [];
  readonly counts: number[] = [];
  /** Which of the groups are drawn only as far as they are in view. */
  private readonly inView: { at: number; view: InView }[] = [];
  /** Where the rock that has come down round the bridges lies, for each of the two sorts of it. */
  private fallen: readonly Float32Array[] = [];
  /** The boards behind the towers' boards, for each sort of tower there is one of: what they are, how each is aged, and where they are now. */
  private behind: { name: string; mesh: Mesh; shades: Float32Array; shutters: Shutters; at: number }[] = [];
  /** What is fixed to the towers and drawn only from near, and where `static` stood them. */
  private onTowers: { fittings: Mesh; places: Float32Array; lamps: Mesh; facing: Float32Array } | undefined;

  /** The land's four quarters, shaped and not yet painted. */
  private quarters: Mesh[] = [];
  /** What each of `static`'s groups is, in its order: the land by surface, the water and the pads. */
  readonly names: string[] = [];

  /** What each of `dynamic`'s groups is, in its order: the helicopter's parts, then the trees' trunks and crowns by kind. */
  readonly movers: string[] = [];

  /** The trees, which are groups of their own among these and are written and handed over by it: see `trees/forest.ts`. And where they begin in `pools`. */
  forest: Forest | null = null;
  treesAt = 0;
  /** What each kind of made thing is drawn by, once there is an island for them to be on. */
  private parcels: Parcels | undefined;
  private course: Course | undefined;
  private golden: Gold | undefined;
  private packages: Packages | undefined;
  private rescues: Rescues | undefined;
  private slung: Slung | undefined;
  private bulbs: Bulbs | undefined;
  /**
   * Every patch of every fire, in order; where what lies about on them is among the pools; and each patch's state as last
   * written (255 before any is), so that is written only when one changes.
   */
  private readonly fireSpots: { x: number; y: number; z: number }[] = [];
  private litterAt = -1;
  private readonly firesFor: Uint8Array;
  /** Whose place each patch has among what is laid down, and the game's time it was last seen to at. */
  private patchLaid: number[] = [];
  private burnedAt = NaN;
  /**
   * The trees on the patches and the pole group they are drawn as (−1 for none), the island's trees' places (to put a tree back
   * whole), which trees are burnt now, and which patches were last written burnt or whole (the pools are written only when
   * a patch changes between the two, and a patch that burns and then goes out is drawn the same). Sized once.
   */
  private patchTrees: PatchTrees = { tree: new Uint32Array(0), first: new Uint32Array(1) };
  private burntAt = -1;
  private islandTrees: ArrayLike<number> = [];
  private burntFor: Uint8Array;
  /** The island's falls, by where their water is drawn landing: none until the land is laid out. */
  falls: readonly Fall[] = [];
  /** The rivers as drawn and the grid they are drawn over, once `static` has built them. */
  private river: { sheet: Sheet; over: Island['terrain'] } | null = null;

  /** What lies about on every patch as it lies on the land, worked out once. */
  private lie = new Float32Array(0);

  /** What lies on things and is no thing itself, stains and burnt ground, which `laid-pass.ts` draws. */
  laid = new Laid();

  /** The scene of these levels, structures to be collected, hidden packages and fires: the arena's unless told otherwise. */
  constructor(
    private readonly levels: readonly Level[] = LEVELS,
    private readonly collectibles: readonly Collectible[] = COLLECTIBLES,
    private readonly places: readonly PackagePlace[] = PACKAGES,
    private readonly firePlaces: readonly FirePlace[] = FIRES,
  ) {
    for (const fire of firePlaces) for (const p of fire.patches) this.fireSpots.push(p);
    this.firesFor = new Uint8Array(this.fireSpots.length).fill(255);
    this.burntFor = new Uint8Array(this.fireSpots.length);
  }

  /** The ground the shadows are drawn on, ahead of the camera, and how they fade out toward its edge. */
  readonly shadowFit = SHADOW_FIT;
  /**
   * The box the sun's shadow is fitted to, which the renderer holds and `write` moves: a stretch of the island
   * round the helicopter, from under the sea to over its highest point, so the shadow map's texels are spent
   * where the camera looks and not on a world 1,500 across.
   */
  readonly shadowBox: Box = {
    min: [-SHADOW_REACH, -SHADOW_REACH, SHADOW_FLOOR],
    max: [SHADOW_REACH, SHADOW_REACH, HELICOPTER.ceiling + HELICOPTER.size.height + SHADOW_ROOF],
  };

  /** What does not move: the land in the colours of `ground` (`land`), and the rest of it (`still`). */
  static(island: Island, ground: Painted, structures: readonly Block[] = []): GameGroup[] {
    const still = this.still(island, structures);
    return [...this.land(ground), ...still];
  }

  /** The land, once `still` has been laid out: all of it that waits for what the ground is painted with, whose pictures are the page's to hand the renderer. */
  land(ground: Painted): GameGroup[] {
    this.names.unshift(...LAND.names.map((name) => `land ${name}`));
    return this.quarters.map((land, quarter) => {
      const group = groupOf(
        land,
        { albedo: ground.layers[quarter].albedo, roughness: LAND.roughness },
        stay(),
        undefined,
        undefined,
      );
      group.texture = packTexture(new Float32Array(4), 0, {
        layer: quarter + 1,
        repeat: 1 / ground.span,
        albedo: 1,
        shade: LAND.shade,
      });
      return group;
    });
  }

  /**
   * What does not move but the land: the water, the pads, and the `structures` that stand on the island. It is slow, and is the page's to do once, at boot.
   */
  still(island: Island, structures: readonly Block[] = []): GameGroup[] {
    this.names.length = 0;
    this.onTowers = undefined;
    this.behind = [];
    this.fallen = [];
    this.laid = new Laid();
    const groups: GameGroup[] = [];
    const add: Add = (name, mesh, paint, matrices = stay(), count, materials, spans) => {
      this.names.push(name);
      const group = groupOf(mesh, paint, matrices, count, materials);
      // in parts, so that a pass draws only those it can see
      if (spans) group.spans = spans;
      groups.push(group);
    };

    this.quarters = landMeshes(island);

    // the water, clear, over the bed it is seen through to: the deep's floor, which the bed has come to the colour of where it leaves off
    add('sea floor', seaFloor(island.seaLevel - BED.depth), { albedo: BED.sea, roughness: 1 });
    add('far land', farLand(island.seaLevel), FAR_PAINT);
    if (island.rivers.length > 0 || island.lakes.length > 0)
      this.river = { sheet: riverSheet(island, LIFT), over: island.terrain };
    const drawnAt = (x: number, y: number, level: number) => this.waterAt(x, y, level);
    this.falls = fallsOf(island, drawnAt);
    const rapids = rapidsOf(island, drawnAt);
    const mouths = mouthsOf(island);
    const water = (name: keyof typeof WATERS, sheet: Mesh) => {
      const river = name === 'rivers';
      if (river) evened(sheet);
      whiten(
        sheet,
        this.falls,
        name === 'sea' ? SEA_SHEET.cell / 4 : 0,
        river ? rapids : undefined,
        river ? landedOf(sheet) : undefined,
      );
      if (name !== 'lakes') freshen(sheet, mouths);
      add(name, sheet, { albedo: WATERS[name].deep, roughness: 0.1 });
      groups[groups.length - 1].patterns = clearPattern(WATERS[name]);
    };
    water('sea', seaSheet(island));
    if (island.lakes.length > 0)
      water(
        'lakes',
        waterMesh(
          island,
          island.lakes.map((l) => ({ squares: l.squares, z: l.level })),
        ),
      );
    if (this.river) {
      const { positions, normals, indices } = this.river.sheet;
      water('rivers', mesh(positions, normals, indices));
    }

    this.pads(island, add);
    this.structures(island, structures, add);
    const cans = new Maker();
    trodden(this.levels, (x, y) => island.ground.heightAt(x, y), this.laid, cans);
    addMade(add, 'flares', cans, ALIGHT);
    return groups;
  }

  /**
   * How high the water is drawn at (x, y), where there is some at `level` or, as `-Infinity`, none: under that where a river falls, by metres at
   * a steep one, where `level` is a square's, which is its upper end's for the whole of it. What is told by where the helicopter is, the spray and
   * the rings, hands it the level that is flown by, which is never under what is drawn (`Waters.flownAt`, and `besideAt` for what is damp on a beach).
   * Makes nothing.
   */
  waterAt(x: number, y: number, level: number): number {
    if (!this.river) return level;
    const drawn = sheetAt(this.river.sheet, this.river.over, x, y);
    return drawn === -Infinity ? level : Math.min(level, drawn);
  }

  /**
   * The structures, each drawn as the box it is solid as, cut up to be painted: a deck as its slab and a rail along
   * each edge on it, an abutment whole, and a tower in bands from its top down. A group is added only for what there is.
   */
  private structures(island: Island, blocks: readonly Block[], add: Add) {
    const stains = this.laid.marks;
    const towers = blocks.filter((b) => b.kind === 'tower');
    if (towers.length > 0) {
      // every one of them, as it is turned, and as its block is, which its lamps are lit by
      const [places, facing] = [new Float32Array(towers.length * 16), new Float32Array(towers.length * 16)];
      const reach = Math.hypot(towers[0].length, towers[0].width) / 2 + 0.5;
      const { frames, shutters, fittings, lamps } = towerMeshes(oneSize(towers));
      const looks = towers.map((_, k) => towerLook(k));
      towers.forEach((b, k) => {
        place(places, k, b.x, b.y, b.z, b.yaw + (looks[k].turn * Math.PI) / 2);
        place(facing, k, b.x, b.y, b.z, b.yaw);
      });
      frames.forEach((frame, sort) => {
        const mine = towers.map((_, k) => k).filter((k) => looks[k].sort === sort);
        if (mine.length === 0) return;
        const m = new Float32Array(mine.length * 16);
        const shades = new Float32Array(mine.length * MATERIAL_STRIDE);
        const list = mine.map((k, first) => {
          const { x, y, z, height } = towers[k];
          m.set(places.subarray(k * 16, k * 16 + 16), first * 16);
          shades.set([...looks[k].shade, 1], first * MATERIAL_STRIDE);
          return {
            first,
            count: 1,
            box: { min: [x - reach, y - reach, z - 2] as Rgb, max: [x + reach, y + reach, z + height + 1] as Rgb },
          };
        });
        add(TOWERS[sort], frame, STEELWORK, m, mine.length, shades, { of: 'placements', list });
        this.behind.push({ name: SHUTTERS[sort], mesh: shutters[sort], shades, shutters: new Shutters(m), at: -1 });
      });
      this.onTowers = { fittings, places, lamps, facing };
      const feet = new Maker();
      for (const b of towers) {
        feet.part();
        footings(b, (x, y) => island.ground.heightAt(x, y), feet);
      }
      addMade(add, 'tower feet', feet, CONCRETE);
    }
    const decks = blocks.filter((b) => b.kind === 'deck');
    if (decks.length === 0) return;
    const [steel, concrete] = [new Maker(), new Maker()];
    for (const b of blocks) {
      if (b.kind !== 'deck' && b.kind !== 'abutment') continue;
      for (const made of [steel, concrete]) made.part();
      if (b.kind === 'deck') bridge(b, steel, concrete, stains);
      else abutment(b, concrete, stains);
    }
    addMade(add, 'bridge steel', steel, STEELWORK);
    addMade(add, 'bridge concrete', concrete, CONCRETE);
    this.fallen = rockfall(blocks, (x, y) => island.terrain.heightAt(x, y), stains);
  }

  /** The pads: a slab and its paint each, at the pad's top, turned to face where the pad says. */
  private pads(island: Island, add: Add) {
    const { pads } = island;
    if (pads.length === 0) return;
    const { slabs, tufts } = padMeshes(pads, ISLAND.pads.thickness, this.laid.marks, {
      ...CRATE_OUT,
      side: CRATE.side,
      // under a parcel, on the pads where one ever waits, and there only as long as it does
      places: pads.map((_, k) =>
        this.levels.some(({ steps }) => steps.some((s) => (s.kind === 'pickup' || s.kind === 'hook') && s.pad === k))
          ? this.laid.place(stoodOn(k))
          : undefined,
      ),
    });
    addMade(add, 'pads', slabs, SLAB);
    addMade(add, 'pad tufts', tufts, GRASS);
  }

  /**
   * What moves: the helicopter's groups, then, given the island, its trees and what is made on it, each pool sized once. The trees
   * move only a little and only now and then, but a group that is set as still cannot be written again but whole. The trees on the
   * fires' patches are given, as the game has found them, or found here from the island's; a pole is drawn for each of them
   * when its patch burns. The lamps are given as their bulbs, and are last. The woods' skirts are kept off what is `bare`.
   */
  dynamic(
    island?: Island,
    patchTrees?: PatchTrees,
    bulbs: readonly Bulb[] = [],
    bare: readonly Kept[] = [],
  ): GameGroup[] {
    this.pools.length = 0;
    this.movers.length = 0;
    this.handed.length = 0;
    this.counts.length = 0;
    this.inView.length = 0;
    const groups: GameGroup[] = [];
    const add: Add = (name, mesh, paint, matrices = new Float32Array(16), count = matrices.length / 16, materials) => {
      if (this.movers.includes(name)) throw new Error(`two of the scene's groups are called “${name}”`);
      this.pools.push(matrices);
      this.movers.push(name);
      this.counts.push(count);
      this.handed.push(matrices);
      groups.push(groupOf(mesh, paint, matrices, count, materials));
    };
    /** Adds a group of which only what is in view is drawn. */
    const inView = (name: string, mesh: Mesh, paint: Paint, matrices: Float32Array, told?: Told) => {
      const at = this.pools.length;
      const view = new InView(matrices, reachOf(mesh, told));
      add(name, mesh, paint, matrices);
      this.handed[at] = view.drawn;
      this.inView.push({ at, view });
    };
    const stand: Stand = (name, mesh, paint, places = 1, told) => {
      const at = this.pools.length;
      const pool = typeof places === 'number' ? new Float32Array(places * 16) : places;
      inView(name, mesh, paint, pool, told);
      return { pool, moved: () => void (this.changed[at] = 1) };
    };
    helicopterGroups(add);
    this.burntAt = -1;
    this.burntFor.fill(0);
    if (island) {
      this.islandTrees = island.trees;
      this.forest = new Forest({
        kinds: TREE_KINDS,
        trees: island.trees,
        stride: TREE_STRIDE,
        count: island.treeCount,
        half: FLOODS.half,
        patches: this.fireSpots,
        skirts: { land: island, bare, shapes: TREE_SHAPE },
      });
      this.treesAt = this.pools.length;
      this.forest.groups.forEach((group, k) => {
        this.pools.push(group.matrices);
        this.movers.push(this.forest!.names[k]);
        // handed over by itself, but every pool has its place in what is handed, or those after it would be written to others' groups
        this.handed.push(group.matrices);
        this.counts.push(group.count ?? group.matrices.length / 16);
        groups.push(group);
      });
      this.parcels = new Parcels(this.levels, CRATE, island.pads, stand, this.laid);
      this.course = new Course(this.levels, stand);
      this.golden = new Gold(this.collectibles, stand);
      this.packages = new Packages(this.places, stand);
      this.rescues = new Rescues(this.levels, stand, this.laid);
      if (this.onTowers) {
        const { fittings, places, lamps, facing } = this.onTowers;
        for (const one of this.behind) {
          one.at = this.pools.length;
          const { pool } = one.shutters;
          add(one.name, one.mesh, FITTINGS, pool, pool.length / 16, one.shades);
        }
        inView('tower fittings', fittings, FITTINGS, places, { across: FITTING });
        inView('tower lamps', lamps, FITTINGS, facing, { across: 2 * FITTING });
      }
      this.fallen.forEach((places, k) => {
        if (places.length > 0) inView(`fallen rock ${k + 1}`, rockMesh(k), ROCK, places, { across: ROCKS });
      });
      this.patchTrees =
        patchTrees ??
        treesOnPatches(this.firePlaces, { trees: island.trees, stride: TREE_STRIDE, count: island.treeCount });
      this.fireGroups((name, mesh, paint, matrices) => inView(name, mesh, paint, matrices!), island);
      this.slung = new Slung(stand, (x, y) => island.ground.heightAt(x, y));
      this.bulbs = new Bulbs(bulbs, stand);
    }
    this.changed = new Uint8Array(this.pools.length);
    return groups;
  }

  /**
   * The fires: the ground they burn, which is laid with the stains, by a place in the list there for each patch, and what
   * lies about on it, a group with a few placements for each patch of every fire, at no size until the patch has burnt.
   */
  private fireGroups(add: Add, island: Island): void {
    this.litterAt = -1;
    this.firesFor.fill(255);
    this.burnedAt = NaN;
    const n = this.fireSpots.length;
    if (n === 0) return;
    this.patchLaid = this.fireSpots.map((_, k) => this.laid.place(`patch ${k}`));
    this.laid.burnt = burntGround(this.fireSpots, this.patchLaid, island.terrain);
    this.litterAt = this.pools.length;
    this.lie = new Float32Array(n * LITTER.pieces * 16);
    const strewn = new Float32Array(n * LITTER.pieces * 16);
    this.fireSpots.forEach((spot, k) => {
      layLitter(this.lie, k, spot, island.terrain);
      // every placement at no size where its patch is, rather than all noughts, which no placement is
      for (let p = k * LITTER.pieces; p < (k + 1) * LITTER.pieces; p++) place(strewn, p, spot.x, spot.y, spot.z, 0, 0);
    });
    add('burnt litter', litterMesh(), { ...CHAR, shadow: false }, strewn, n * LITTER.pieces);
    // the poles of the trees on the patches: a placement for each, at no size until its patch burns
    const poles = this.patchTrees.tree.length;
    if (poles === 0) return;
    this.burntAt = this.pools.length;
    const standing = new Float32Array(poles * 16);
    for (let k = 0; k < poles; k++) place(standing, k, 0, 0, 0, 0, 0);
    add('burnt trees', charredTrunk(), CHAR, standing, poles);
    add('burnt forks', charredFork(), CHAR, standing.slice(), poles);
  }

  /**
   * Everything where it is this frame, and the shadow's box round the helicopter; `changed` says which pools moved. What is not
   * given is not written: how high the helicopter is over what is under it, how the trees sway, what is going, the names of the structures collected and of the packages found, what is
   * winched, and what else there is to draw.
   */
  write(
    pose: HelicopterPose & { readonly height?: number },
    sway?: Sway,
    going?: Going,
    collected?: readonly string[],
    found?: readonly string[],
    winching?: Winching,
    drawn?: Drawn,
  ): void {
    this.changed.fill(1, 0, HELICOPTER_GROUPS);
    this.changed.fill(0, HELICOPTER_GROUPS);
    if (sway) this.forest?.bow(sway);
    drawHelicopter(this.pools, this.counts, pose);
    const body = this.pools[0];
    if (going) {
      this.parcels?.write(pose, body, going, drawn?.t ?? 0, drawn?.load);
      if (drawn?.light && drawn.eye) this.parcels?.shine(going, drawn.t ?? 0, drawn.light.dark, drawn.eye);
      this.course?.write(going);
      this.rescues?.write(body, going.level, winching, drawn?.t ?? 0);
    }
    if (collected) this.golden?.write(collected);
    if (found) this.packages?.write(found);
    if (drawn?.fires && this.litterAt >= 0) this.paintFires(drawn.fires, drawn.t ?? 0);
    if (drawn?.bucket) this.slung?.write(body, pose.yaw, drawn.bucket, drawn.t ?? 0);
    if (drawn?.light && drawn.eye) this.bulbs?.write(drawn.light.dark, drawn.eye);
    if (drawn?.view) for (const { at, shutters } of this.behind) if (shutters.step(drawn.view)) this.changed[at] = 1;
    for (const { at, view } of this.inView) {
      this.changed[at] = view.step(drawn?.view, this.changed[at] === 1) ? 1 : 0;
      this.counts[at] = view.count;
    }
    const { min, max } = this.shadowBox;
    const cx = Math.round(pose.x / SHADOW_SNAP) * SHADOW_SNAP;
    const cy = Math.round(pose.y / SHADOW_SNAP) * SHADOW_SNAP;
    min[0] = cx - SHADOW_REACH;
    max[0] = cx + SHADOW_REACH;
    min[1] = cy - SHADOW_REACH;
    max[1] = cy + SHADOW_REACH;
  }

  /**
   * The ground under every fire: black where a patch burns or is out, and alight where it burns. What a patch comes to it comes to
   * over some seconds of the game, `t`, spreading from its middle, but for the first time it is seen and when time has been jumped over. What lies about on it
   * is written only when a patch is burnt that was not, or is not that was. Makes nothing.
   */
  private paintFires(fires: readonly { states: Uint8Array }[], t: number): void {
    const { firesFor: was, laid } = this;
    const gone = t - this.burnedAt;
    this.burnedAt = t;
    const step = gone >= 0 && gone < BURNS.jump ? gone : Infinity;
    let moved = false;
    let n = 0;
    for (let f = 0; f < fires.length; f++) {
      const { states } = fires[f];
      for (let k = 0; k < states.length && n < was.length; k++, n++) {
        const state = states[k];
        const first = was[n] === 255;
        if (state !== was[n]) {
          was[n] = state;
          moved = true;
        }
        const to = state === PATCH.burning ? 2 : state === PATCH.out ? 1 : 0;
        const at = laid.shows[this.patchLaid[n]];
        if (at === to) continue;
        const most = first ? Infinity : step * (to > at ? BURNS.catches : BURNS.dies);
        laid.show(this.patchLaid[n], to > at ? Math.min(to, at + most) : Math.max(to, at - most));
      }
    }
    if (!moved) return;
    const strewn = this.pools[this.litterAt];
    const { pieces } = LITTER;
    for (let k = 0; k < this.fireSpots.length; k++) {
      const black = was[k] === PATCH.burning || was[k] === PATCH.out;
      // where it is not wanted it is at no size where it stands
      for (let o = k * pieces * 16; o < (k + 1) * pieces * 16; o++) strewn[o] = o % 16 >= 12 || black ? this.lie[o] : 0;
    }
    this.changed[this.litterAt] = 1;
    this.paintBurnt(was);
  }

  /**
   * The trees on the patches: each tree of a patch that burns or is out is drawn at no size in its kind's pool, which its trunk
   * and crown share, and as a charred pole in the burnt group; a patch not caught has its trees whole, put back as the island
   * placed them. Written only for a patch that has changed between burnt and whole, so one that burns and goes out writes
   * nothing, and the pools of the kinds that changed are marked, not the rest. Makes nothing.
   */
  private paintBurnt(was: Uint8Array): void {
    if (this.burntAt < 0) return;
    const { patchTrees, burntFor, pools, changed, islandTrees, forest } = this;
    const poles = pools[this.burntAt];
    const forks = pools[this.burntAt + 1];
    let wrote = false;
    for (let p = 0; p < burntFor.length; p++) {
      const burnt = was[p] === PATCH.burning || was[p] === PATCH.out ? 1 : 0;
      if (burnt === burntFor[p]) continue;
      burntFor[p] = burnt;
      forest?.burn(p, burnt === 1);
      for (let k = patchTrees.first[p]; k < patchTrees.first[p + 1]; k++) {
        const t = patchTrees.tree[k];
        const o = t * TREE_STRIDE;
        const [x, y, z, yaw, scale] = [1, 2, 3, 4, 5].map((i) => islandTrees[o + i]);
        forest?.hide(t, burnt === 1);
        if (burnt) {
          const kind = TREE_KINDS[islandTrees[o]];
          const wide = TREE_SHAPE[kind].trunk * CHARRED.wider * scale;
          place(poles, k, x, y, z, yaw, wide, wide, TREE_SHAPE[kind].top * scale * standing(t));
          const has = forked(t, kind === 'broadleaf');
          for (let o = k * 16; o < k * 16 + 16; o++) forks[o] = has || o % 16 >= 12 ? poles[o] : 0;
        } else {
          place(poles, k, x, y, z, 0, 0);
          place(forks, k, x, y, z, 0, 0);
        }
        wrote = true;
      }
    }
    if (wrote) changed[this.burntAt] = changed[this.burntAt + 1] = 1;
  }

  /** How many patches are drawn alight and how many only black now: what the test API says, and nothing the frame uses. */
  get groundDrawn(): { burning: number; burnt: number } {
    const drawn = { burning: 0, burnt: 0 };
    for (const k of this.patchLaid) {
      const there = this.laid.shows[k];
      if (there > 1) drawn.burning++;
      else if (there > 0) drawn.burnt++;
    }
    return drawn;
  }

  /** How many trees are drawn burnt now, as a charred pole, and how many the pool has room for: what the test API says, and nothing the frame uses. */
  get burntDrawn(): { trees: number; pool: number } {
    if (this.burntAt < 0) return { trees: 0, pool: 0 };
    const poles = this.pools[this.burntAt];
    const pool = poles.length / 16;
    let trees = 0;
    for (let k = 0; k < pool; k++) if (poles[k * 16 + 10] !== 0) trees++;
    return { trees, pool };
  }

  /** Where the beacon stands and whether it is lit, which `shaft.ts` draws. */
  get beacon(): Parcels['beacon'] {
    return this.parcels?.beacon ?? DARK;
  }
  /** How far under the helicopter's skids what hangs from it reaches, the parcel or the bucket, in metres along its line and but for what of it is in the water: nought with neither. */
  get slungTo(): number {
    return Math.max(this.parcels?.reach ?? 0, this.slung?.reach ?? 0);
  }
  /** The frame of whichever of them that is, its up along the line it hangs by. */
  get slungBy(): Float32Array | undefined {
    const { parcels, slung } = this;
    return slung && slung.reach > (parcels?.reach ?? 0) ? slung.frame : parcels?.frame;
  }
  /** Where the bucket's foot is drawn, from the middle of the helicopter's skids: nowhere from it with none out. */
  get bucketFoot(): Readonly<{ x: number; y: number; z: number }> {
    return this.slung?.foot ?? NOWHERE;
  }
  /** What is drawn now of the bucket, the boats, the people who stand waiting, the winch's cable, the packages and the gold: what the test API says, and nothing the frame uses. */
  get bucketDrawn(): BucketDrawn {
    return this.slung?.drawn ?? { hung: false, full: false, line: 0, lean: 0 };
  }
  get boatsDrawn(): number {
    return this.rescues?.boatsDrawn ?? 0;
  }
  get peopleDrawn(): number {
    return this.rescues?.peopleDrawn ?? 0;
  }
  get ropeDrawn(): boolean {
    return this.rescues?.cableOut ?? false;
  }
  get packagesDrawn(): number {
    return this.packages?.drawn ?? 0;
  }
  get gold(): number {
    return this.golden?.drawn ?? 0;
  }
}

/** Where the bucket's foot is with no bucket. */
const NOWHERE = { x: 0, y: 0, z: 0 } as const;
/** The beacon where there is no pad for it. */
const DARK: Parcels['beacon'] = { x: 0, y: 0, z: 0, lit: false };

/** The one size that the towers are, which their meshes are made to and are drawn by for them all. */
function oneSize(towers: readonly Block[]): { size: number; height: number } {
  const { length, width, height } = towers[0];
  if (length !== width || towers.some((b) => b.length !== length || b.width !== length || b.height !== height))
    throw new Error('the towers are not all of one size, and there is one pair of meshes for them');
  return { size: length, height };
}

/** What the towers of each sort are called among the groups. */
export const TOWERS = ['towers', 'older towers'] as const;
/** And the boards behind theirs. */
export const SHUTTERS = ['tower shutters', 'older tower shutters'] as const;

/**
 * How the tower that is so far on in the list is told from the rest: which of the two sorts it is, how many quarters it is turned, and what the years have done to its
 * paint, which they darken and turn to rust. The two of a pair are never of one sort and turned the same, and one pair has been painted lately.
 */
export function towerLook(k: number): { sort: number; turn: number; shade: Rgb } {
  const pair = k >> 1;
  const fresh = pair === 1;
  const age = fresh ? 0 : 0.3 + 0.7 * ((k * 0.618) % 1);
  const pale = fresh ? 0.6 : 0.56 - 0.19 * age;
  return {
    sort: fresh ? 0 : (k + pair) % 2,
    turn: (pair + 2 * (k % 2)) % 4,
    shade: [pale * (1 + 0.08 * age), pale * (1 - 0.03 * age), pale * (1 - 0.12 * age)],
  };
}

/** A thing too small to be seen, at no size. */
const speck = (paint: Partial<Paint> = {}): GameGroup =>
  groupOf(disc(0.001, 3), { albedo: [0, 0, 0], roughness: 1, ...paint }, new Float32Array(16), undefined, undefined);

/**
 * One of each kind of thing there is to draw, for the renderer, which builds the shaders for a kind only once it is handed one: the ground,
 * with its texture; clear water; a leaf; and made things, with their wear. Handed over before the island is built, they have the shaders compiling while that is done,
 * which a first visit waits a good part of a second for. Asked for with the island, they came too late for the first frame: it began on dry sea beds, for most of a second.
 */
export function firstOfEach(): GameGroup[] {
  const ground = speck();
  ground.texture = packTexture(new Float32Array(4), 0, { layer: 1, repeat: 1, albedo: 1, shade: 0 });
  const water = speck();
  water.patterns = clearPattern(WATERS.sea);
  const leaf = speck({ card: { layer: CARD_LAYER.broadleaf, cut: 0.5 } });
  leaf.patterns = new Float32Array(PATTERN_STRIDE);
  return [ground, water, leaf, speck({ surface: {} })];
}
