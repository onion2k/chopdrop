/** The ground as the page has the cover made for it, once for each file of tests: the island, its water as drawn, its picture and all that is kept bare. */
import { FIRES, LEVELS, PACKAGES, RESCUE_SPOTS, STRUCTURES, theIsland } from '../src/arena';
import { keptBare, type Placed } from '../src/cover-kept';
import { CoverLand, asDrawn } from '../src/cover-land';
import { PLANT_SHAPES, SHEAR, VERTEX, coverShapes, type CoverShapes } from '../src/cover-meshes';
import { MOST, THING, TOLD, type Things } from '../src/cover-store';
import { groundMap, type GroundMap } from '../src/ground-map';
import { riverSheet, sheetAt } from '../src/river-sheet';
import { startFlags } from '../src/props/course';
import { watersOf } from '../src/water';

export const placed: Placed = {
  pads: theIsland().pads,
  packages: PACKAGES,
  people: RESCUE_SPOTS,
  flags: LEVELS.flatMap(startFlags),
  fires: FIRES.flatMap((f) => f.patches),
  blocks: STRUCTURES,
};

interface Ground {
  land: CoverLand;
  map: GroundMap;
  shapes: CoverShapes;
}
let made: Ground | null = null;

export function theGround(): Ground {
  if (made) return made;
  const island = theIsland();
  const waters = watersOf(island);
  const map = groundMap(island, waters);
  const sheet = riverSheet(island, 0.16);
  // as `Scene.waterAt` has it
  const drawnAt = (x: number, y: number, level: number) => {
    const drawn = sheetAt(sheet, island.terrain, x, y);
    return drawn === -Infinity ? level : Math.min(level, drawn);
  };
  const land = new CoverLand(
    island,
    asDrawn((x, y) => waters.levelAt(x, y), drawnAt),
    map,
    keptBare(placed),
  );
  return (made = { land, map, shapes: coverShapes() });
}

/** Numbers spread evenly from 0 to 1, the same every run: the k-th of the n-th sort. */
export const spread = (k: number, n: number): number => ((k + 1) * [0.618034, 0.754878, 0.56984, 0.438579][n]) % 1;

/**
 * Every corner of a thing where the shader puts it, by its own packed words: a plant's straight up from the slope it is on, each strip as
 * long as it may be, and what is hard lying as the ground does. `fine` is which of its three forms.
 */
export function* cornersOf(shapes: CoverShapes, { told, words, shapes: of }: Things, k: number, fine: 0 | 1 | 2) {
  const o = k * THING;
  const [px, py, pz] = [told[k * TOLD], told[k * TOLD + 1], told[k * TOLD + 2]];
  const plant = of[k] < PLANT_SHAPES.length;
  const byte = (word: number, n: number) => ((word >>> (8 * n)) & 255) / 255;
  const signed = (v: number) => (((v & 0xffff) << 16) >> 16) / 32767;
  const size = ((words[o + 3] & 0xffff) / 65535) * MOST.size * (plant ? 1.14 : 1);
  const [yaw, tall, lie] = [
    byte(words[o + 5], 0) * 2 * Math.PI,
    byte(words[o + 5], 2) * MOST.tall,
    byte(words[o + 5], 3),
  ];
  const [gx, gy] = [signed(words[o + 4]) * MOST.slope * lie, signed(words[o + 4] >>> 16) * MOST.slope * lie];
  const held = Math.min(1, SHEAR / Math.max(Math.hypot(gx, gy) / Math.max(lie, 1e-6), 1e-3));
  const l = Math.hypot(gx, gy, 1);
  const up = [-gx / l, -gy / l, 1 / l];
  const xl = Math.hypot(up[2], up[0]);
  const ax = [up[2] / xl, 0, -up[0] / xl];
  const ay = [up[1] * ax[2], up[2] * ax[0] - up[0] * ax[2], -up[1] * ax[0]];
  const { first, count } = shapes.fine[of[k]][fine];
  const seen = new Set<number>();
  for (let i = first; i < first + count; i++) {
    const at = shapes.indices[i] * VERTEX;
    if (seen.has(at)) continue;
    seen.add(at);
    const [cx, cy, cz] = [shapes.vertices[at], shapes.vertices[at + 1], shapes.vertices[at + 2]];
    const [x, y, z] = [
      (cx * Math.cos(yaw) - cy * Math.sin(yaw)) * size,
      (cx * Math.sin(yaw) + cy * Math.cos(yaw)) * size,
      cz * tall * size,
    ];
    yield plant
      ? ([px + x, py + y, pz + z + (gx * x + gy * y) * held] as const)
      : ([
          px + ax[0] * x + ay[0] * y + up[0] * z,
          py + ax[1] * x + ay[1] * y + up[1] * z,
          pz + ax[2] * x + ay[2] * y + up[2] * z,
        ] as const);
  }
}
