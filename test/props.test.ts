/** The made things on the island as they are drawn: the pads, the structures, the parcels, the rings, the flags, the gold, the packages, the people, the fires and the bucket. */
import { describe, expect, it } from 'vitest';
import type { Mesh } from 'artshape-render/mesh/types';
import {
  COLLECTIBLES,
  FIRES,
  ISLAND,
  LEVELS,
  PACKAGES,
  RESCUE_SPOTS,
  STRUCTURES,
  TREE_KINDS,
  TREE_SHAPE,
} from '../src/arena';
import { BUCKET, type BucketPose } from '../src/bucket';
import { CLEAR } from '../src/clear-water';
import { lightAt, makeLight } from '../src/day';
import { PATCH, treesOnPatches } from '../src/fire';
import { Mission, RING, RINGS, type Gate, type Level, type Ring } from '../src/mission';
import { HELICOPTER } from '../src/helicopter';
import { TREE_STRIDE } from '../src/island';
import { railed } from '../src/props/bridges';
import { FLAG } from '../src/props/course';
import { COLLAR } from '../src/props/found';
import { CRATE } from '../src/props/crates';
import { MARK_FLOATS, marksOf } from '../src/props/laid';
import { BASE } from '../src/props/maker';
import { BOAT, WINCH_LINE } from '../src/props/rescues';
import { HOOK } from '../src/heli-lines';
import { CARGO_HOOK } from '../src/props/slung';
import { HOOKED, SHOULDER, personMesh } from '../src/props/people';
import { BROKEN, LITTER, charredFork, charredTrunk, forked, litterMesh, standing } from '../src/props/burnt';
import { Shutters, shutAt } from '../src/props/towers';
import { SHUTTERS, Scene, TOWERS, towerLook } from '../src/scene';
import { LAMPS } from '../src/lamps';
import { View } from '../src/view';
import { openWaterOf } from '../src/water';
import { DT, islandSway } from './helpers';
import {
  LAND,
  bulbs,
  count,
  crated,
  footOf,
  ground,
  group,
  island,
  noSize,
  nothing,
  pose,
  scene,
  translation,
} from './scene-drawn';

type V3 = [number, number, number];
/** The stains as they are laid on the land and on what is made. */
const marks = marksOf(scene.laid.marks);
type Placed = { x: number; y: number; z: number; yaw: number };

/** Each corner of a mesh, one after another, placed by a matrix if one is given. */
function* cornersOf({ positions: p }: Mesh, m?: ArrayLike<number>): Generator<V3> {
  for (let k = 0; k < p.length; k += 3) {
    const [x, y, z] = [p[k], p[k + 1], p[k + 2]];
    yield m
      ? [
          m[0] * x + m[4] * y + m[8] * z + m[12],
          m[1] * x + m[5] * y + m[9] * z + m[13],
          m[2] * x + m[6] * y + m[10] * z + m[14],
        ]
      : [x, y, z];
  }
}
/** Where a place is in the frame of something that stands: along it, across it and up from its foot. */
const within = ({ x, y, z, yaw }: Placed, [px, py, pz]: V3): V3 => {
  const [dx, dy] = [px - x, py - y];
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  return [dx * c + dy * s, -dx * s + dy * c, pz - z];
};
/** The least and the most of so many places, each way. */
const boundsOf = (places: Iterable<V3>) => {
  const lo: V3 = [Infinity, Infinity, Infinity];
  const hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (const p of places)
    for (let c = 0; c < 3; c++) {
      lo[c] = Math.min(lo[c], p[c]);
      hi[c] = Math.max(hi[c], p[c]);
    }
  return { lo, hi };
};
const spanOf = (mesh: Mesh) => {
  const { lo, hi } = boundsOf(cornersOf(mesh));
  return hi.map((h, c) => h - lo[c]) as V3;
};
const brightness = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
/** A colour written as hex, in the light the renderer works in. */
const linear = (hex: number) => [hex >> 16, (hex >> 8) & 255, hex & 255].map((c) => (c / 255) ** 2.2);
/** The colour of a mesh over the corners `of` picks, in the mean. */
const colourOf = (mesh: Mesh, of: (p: V3) => boolean = () => true): V3 => {
  const sum: V3 = [0, 0, 0];
  let n = 0;
  let k = 0;
  for (const p of cornersOf(mesh)) {
    if (of(p)) {
      n++;
      for (let c = 0; c < 3; c++) sum[c] += mesh.surface![k * 8 + c] * BASE[c];
    }
    k++;
  }
  return sum.map((s) => s / n) as V3;
};
/** How large a mesh's skin is, in square metres, and how much light of its own it gives out over all of it, as `brightness` has it. */
const lightOf = (name: string): { area: number; light: number } => {
  const { mesh, albedo, surface, patterns } = group(name);
  const { positions: p, indices, surface: s } = mesh;
  let [area, light] = [0, 0];
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [indices[t], indices[t + 1], indices[t + 2]];
    const [ux, uy, uz] = [0, 1, 2].map((k) => p[b * 3 + k] - p[a * 3 + k]);
    const [vx, vy, vz] = [0, 1, 2].map((k) => p[c * 3 + k] - p[a * 3 + k]);
    const size = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    area += size;
    if (surface && s)
      for (const i of [a, b, c])
        light +=
          (size / 3) *
          (surface.glow ?? 0) *
          Math.min(1, s[i * 8 + 7]) *
          brightness(albedo![0] * s[i * 8], albedo![1] * s[i * 8 + 1], albedo![2] * s[i * 8 + 2]);
    else if (patterns) light += size * patterns[3] * brightness(albedo![0], albedo![1], albedo![2]);
  }
  return { area, light };
};

describe('the pads', () => {
  const { mesh } = group('pads');

  it('are a slab each, set into the ground and level with the pad’s top, as wide as the pad', () => {
    for (const pad of island.pads) {
      const mine: V3[] = [];
      for (const p of cornersOf(mesh)) {
        const at = within(pad, p);
        if (Math.hypot(at[0], at[1]) < pad.radius + 5) mine.push(at);
      }
      const { lo } = boundsOf(mine);
      expect(lo[2]).toBeLessThan(-ISLAND.pads.thickness);
      const top = mine.filter(([x, y, z]) => Math.hypot(x, y) < pad.radius - 1 && z > -0.03);
      for (const [x, y, z] of top) expect(Math.abs(z), `the top at ${x}, ${y}`).toBeLessThan(0.03);
      const out = Math.max(...mine.map(([x, y]) => Math.hypot(x, y)));
      expect(out).toBeGreaterThan(pad.radius - 0.1);
      expect(out).toBeLessThan(pad.radius + 0.35);
    }
  });

  it('have nothing hard on them that stands over a skid’s height, and nothing but grass round them that does', () => {
    const { corners } = marks;
    const laidThere = function* (): Generator<V3> {
      for (let k = 0; k < corners.length; k += MARK_FLOATS) yield [corners[k], corners[k + 1], corners[k + 2]];
    };
    for (const [name, places, most] of [
      ['pads', cornersOf(group('pads').mesh), 0.2],
      ['stains', laidThere(), 0.03],
    ] as const)
      for (const p of places)
        for (const pad of island.pads) {
          const [x, y, z] = within(pad, p);
          if (Math.hypot(x, y) < pad.radius + 1) expect(z, `${name} at ${x}, ${y}`).toBeLessThan(most);
        }
  });

  it('are pale old concrete, and no two of them the same', () => {
    const slab = (pad: (typeof island.pads)[number]) =>
      brightness(...colourOf(mesh, (p) => Math.hypot(p[0] - pad.x, p[1] - pad.y) < pad.radius * 0.7));
    const tones = island.pads.map(slab);
    for (const t of tones) {
      expect(t).toBeGreaterThan(0.12);
      expect(t).toBeLessThan(0.45);
    }
    expect(new Set(tones.map((t) => t.toFixed(4))).size).toBe(tones.length);
  });
});

describe('the structures', () => {
  /** What is drawn of the towers and the bridges, where it stands. */
  const drawn: V3[] = [];
  const sorts = TOWERS.map(group);
  for (const { mesh, matrices } of sorts)
    for (let k = 0; k < matrices.length; k += 16) drawn.push(...cornersOf(mesh, matrices.subarray(k, k + 16)));
  for (const name of ['bridge steel', 'bridge concrete']) drawn.push(...cornersOf(group(name).mesh));
  /** How far a thing may be drawn past what is solid: a hand or two, for a bolt or an aerial. */
  const HAND = 0.4;

  it('draws each one as big as it is solid, out to every face, and no bigger than that by more than a hand or two', () => {
    /** Whether a place is in a block, or within `by` of it. */
    const inside = (block: (typeof STRUCTURES)[number], p: V3, by: number) => {
      const [a, c, u] = within(block, p);
      return (
        Math.abs(a) < block.length / 2 + by && Math.abs(c) < block.width / 2 + by && u > -by && u < block.height + by
      );
    };
    for (const block of STRUCTURES) {
      const half = [block.length / 2, block.width / 2];
      const others = STRUCTURES.filter((b) => b !== block && Math.hypot(b.x - block.x, b.y - block.y) < 60);
      const mine = drawn
        // but for what is another's, where two of them meet
        .filter((p) => inside(block, p, 0) || !others.some((b) => inside(b, p, HAND)))
        .map((p) => within(block, p))
        .filter(
          ([a, c, u]) => Math.abs(a) < half[0] + 1 && Math.abs(c) < half[1] + 1 && u > -3 && u < block.height + 1,
        );
      expect(mine.length, block.name).toBeGreaterThan(100);
      const { lo, hi } = boundsOf(mine.filter(([, , u]) => u > 0.3 && u < block.height + HAND));
      for (let c = 0; c < 2; c++) {
        expect(lo[c], `${block.name} ${c}`).toBeLessThan(-half[c] + HAND);
        expect(lo[c], `${block.name} ${c}`).toBeGreaterThan(-half[c] - HAND);
        expect(hi[c], `${block.name} ${c}`).toBeGreaterThan(half[c] - HAND);
        expect(hi[c], `${block.name} ${c}`).toBeLessThan(half[c] + HAND);
      }
      expect(hi[2], `${block.name}: to its top`).toBeGreaterThan(block.height - HAND);
    }
  });

  it('bands each tower red and white, seven high from its top down, red first', () => {
    const { height } = STRUCTURES.find((b) => b.kind === 'tower')!;
    for (let band = 0; band * 7 + 3.5 < height; band++) {
      const middle = height - band * 7 - 3.5;
      for (const [k, { mesh }] of sorts.entries()) {
        const [r, g] = colourOf(mesh, ([, , z]) => Math.abs(z - middle) < 2.5);
        if (band % 2 === 0) expect(r, `band ${band} of sort ${k}`).toBeGreaterThan(2 * g);
        else expect(r, `band ${band} of sort ${k}`).toBeLessThan(1.6 * g);
      }
    }
  });

  it('has no two towers of a pair alike: of one sort and the same way round, or aged the same', () => {
    const towers = STRUCTURES.filter((s) => s.kind === 'tower');
    const looks = towers.map((_, k) => towerLook(k));
    for (let k = 0; k < looks.length; k += 2) {
      const [a, b] = [looks[k], looks[k + 1]];
      expect([a.sort, a.turn], `pair ${k / 2}`).not.toEqual([b.sort, b.turn]);
    }
    expect(new Set(looks.map(({ sort, turn }) => `${sort} ${turn}`)).size).toBeGreaterThan(5);
    const tones = looks.map(({ shade: [r, g, b] }) => brightness(r, g, b));
    expect(Math.max(...tones) - Math.min(...tones)).toBeGreaterThan(0.12);
    // and one pair of them all has been painted lately, both of it
    const pairs = looks.filter((_, k) => k % 2 === 0).map((a, k) => a.shade[0] === looks[2 * k + 1].shade[0]);
    expect(pairs.filter(Boolean)).toHaveLength(1);
    expect(count(TOWERS[0]) + count(TOWERS[1])).toBe(towers.length);
  });

  it('has more of its boards gone on the one sort than on the other, and neither with none', () => {
    const [kept, gone] = sorts.map(({ mesh }) => mesh.indices.length / 3);
    expect(gone).toBeLessThan(kept);
  });

  it('has its boards close up far off, where the gaps between them would be finer than a pixel, and stand open from near', () => {
    const { length } = STRUCTURES.find((b) => b.kind === 'tower')!;
    const face = length / 2;
    /** What of the line up one face, a metre to one side of its middle, the boards in it cover, from the lowest: `down` is how far they are let down. */
    const covered = ({ positions: p, normals, indices }: Mesh, down: number) => {
      const spans: [number, number][] = [];
      for (let k = 0; k < indices.length; k += 3) {
        const at = [0, 1, 2].map((c) => indices[k + c] * 3);
        if (at.some((o) => Math.abs(p[o] - face) > 0.05 || normals[o] < 0.9)) continue;
        // where the line goes into the triangle, and where it comes out
        const cuts = [0, 1, 2].flatMap((c) => {
          const [a, b] = [at[c], at[(c + 1) % 3]];
          const share = (1 - p[a + 1]) / (p[b + 1] - p[a + 1]);
          return share >= 0 && share <= 1 ? [p[a + 2] + (p[b + 2] - p[a + 2]) * share - down] : [];
        });
        if (cuts.length > 1) spans.push([Math.min(...cuts), Math.max(...cuts)]);
      }
      return spans.sort(([a], [b]) => a - b);
    };
    /** How many gaps there are as wide as those from board to board, and no wider: a board that is gone leaves more, and an open bay a good deal more. */
    const gaps = (spans: [number, number][]) => {
      let [top, n] = [-Infinity, 0];
      for (const [from, to] of spans) {
        if (from - top > 0.02 && from - top < 0.25) n++;
        top = Math.max(top, to);
      }
      return n;
    };
    TOWERS.forEach((name, sort) => {
      const [frame, behind] = [group(name).mesh, group(SHUTTERS[sort]).mesh];
      const open = gaps(covered(frame, 0));
      expect(open, `${name} from near`).toBeGreaterThan(20);
      const shut = covered(frame, 0)
        .concat(covered(behind, shutAt(500)))
        .sort(([a], [b]) => a - b);
      expect(gaps(shut), `${name} from far off`).toBeLessThan(open * 0.1);
      expect(count(SHUTTERS[sort]), 'and there is a set for each tower').toBe(count(name));
    });
  });

  it('closes them by degrees as one flies away, and writes nothing where nothing of it has changed', () => {
    let was = shutAt(0);
    expect(was).toBe(0);
    for (let d = 0; d < 600; d += 0.5) {
      expect(shutAt(d)).toBeGreaterThanOrEqual(was);
      expect(shutAt(d) - was, `${d} m off`).toBeLessThan(0.004);
      was = shutAt(d);
    }
    expect(shutAt(170), 'before a gap is as fine as a pixel').toBe(was);
    const stood = Float32Array.from([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 5, 1]);
    const boards = new Shutters(stood);
    const view = new View();
    const from = (x: number) => {
      view.look({ eye: [x, 0, 5], toward: [0, 0, 5], half: 0.6 }, [0, 0, 1]);
      return boards.step(view);
    };
    from(20);
    expect(noSize(boards.pool, 0), 'none from near').toBe(true);
    expect(from(30)).toBe(false);
    expect(from(120)).toBe(true);
    const part = boards.pool[14];
    expect(part).toBeLessThan(5);
    expect(boards.pool[10]).toBe(1);
    expect(from(400)).toBe(true);
    expect(boards.pool[14]).toBeCloseTo(5 - shutAt(400), 5);
    expect(boards.pool[14]).toBeLessThan(part);
    expect(from(900)).toBe(false);
    expect(from(20)).toBe(true);
    expect(noSize(boards.pool, 0)).toBe(true);
  });

  it('refuses towers that are not all of one size, since there is one pair of meshes for them', () => {
    const [a, b] = STRUCTURES.filter((s) => s.kind === 'tower');
    expect(() => new Scene().static(island, ground, [a, { ...b, height: b.height + 2 }])).toThrow(/one size/);
  });

  it('draws none where there are none', () => {
    const bare = new Scene();
    bare.static(island, ground, []);
    for (const name of [...TOWERS, 'bridge steel', 'bridge concrete']) expect(bare.names).not.toContain(name);
    bare.dynamic(island);
    expect(bare.movers).not.toContain('tower fittings');
  });
});

describe('the lamps’ housings', () => {
  it('are where the lamps are: every bulb stands within a hand of something that is made', () => {
    const made: V3[] = [];
    for (const name of ['pads', 'bridge steel', 'bridge concrete']) made.push(...cornersOf(group(name).mesh));
    for (const name of [...TOWERS, 'tower fittings', 'tower lamps'])
      for (let k = 0; k < count(name); k++)
        made.push(...cornersOf(group(name).mesh, group(name).matrices.subarray(16 * k, 16 * k + 16)));
    // sorted into squares, since there are a good many of both
    const squares = new Map<string, V3[]>();
    const key = (x: number, y: number) => `${Math.floor(x)},${Math.floor(y)}`;
    for (const p of made) {
      const k = key(p[0], p[1]);
      if (!squares.has(k)) squares.set(k, []);
      squares.get(k)!.push(p);
    }
    for (const b of bulbs) {
      let near = Infinity;
      for (const dx of [-1, 0, 1])
        for (const dy of [-1, 0, 1])
          for (const p of squares.get(key(b.x + dx, b.y + dy)) ?? [])
            near = Math.min(near, Math.hypot(p[0] - b.x, p[1] - b.y, p[2] - b.z));
      expect(near, `a ${b.kind} lamp at ${b.x}, ${b.y}, ${b.z}`).toBeLessThan(0.2);
    }
  });
});

describe('the crates', () => {
  const crateScene = new Scene();
  const groups = crateScene.dynamic(island);
  const pool = (name: string) => groups[crateScene.movers.indexOf(name)].matrices;
  const pads = island.pads;
  const far = pose({ x: pads[0].x, y: pads[0].y, z: pads[0].z });
  /** Whether slot `k` of the crates stands on `pad`, out from its middle past the ends of the H. */
  const onPad = (k: number, pad: number) => {
    const [x, y, z] = footOf(pool('crate'), k);
    const p = pads[pad];
    const out = Math.hypot(x - p.x, y - p.y);
    return out > p.radius * 0.5 && out < p.radius * 0.8 && Math.abs(z - p.z) < 1e-4;
  };
  const pickupOf = (level: Level) => (level.steps[0] as { pad: number }).pad;

  it('are a pool sized once: a place for the level going and one for each level that begins with a crate on a pad', () => {
    expect(crated).toHaveLength(5);
    expect(groups[crateScene.movers.indexOf('crate')].count).toBe(1 + crated.length);
    expect(groups[crateScene.movers.indexOf('crate straps')].count).toBe(1 + crated.length);
    expect(pool('crate')).toHaveLength((1 + crated.length) * 16);
  });

  it('stand on the five pads they wait on at boot, with nothing going, and none is carried', () => {
    crateScene.write(far, undefined, nothing);
    expect(noSize(pool('crate'), 0)).toBe(true);
    crated.forEach((level, k) => expect(onPad(1 + k, pickupOf(level)), level.id).toBe(true));
    expect(crated.map(pickupOf)).toEqual([4, 3, 7, 2, 8]);
    expect(Array.from(pool('crate straps'))).toEqual(Array.from(pool('crate')));
  });

  it("sling the going level's parcel under the helicopter, whole, and take its crate off its pickup pad", () => {
    const mission = new Mission(pads);
    mission.begin(LEVELS[0]);
    const flying = pose({ x: 40, y: -200, z: 60, yaw: 1.1, pitch: 0.2, roll: -0.1 });
    crateScene.write(flying, undefined, mission);
    const c = pool('crate');
    for (const o of [0, 4, 8]) expect(Math.hypot(c[o], c[o + 1], c[o + 2])).toBeCloseTo(1, 5);
    // clear of the skids and of the belly, by a sling no longer than two metres
    const [x, y, z] = footOf(c);
    expect(Math.hypot(x - 40, y + 200)).toBeLessThan(1);
    expect(z + CRATE.height).toBeLessThan(59.2);
    expect(z).toBeGreaterThan(60 - 3);
    // and the scene says how far down that is, or the settled picture would take it for the ground going by
    expect(crateScene.slungTo).toBeCloseTo(60 - z, 0);
    // its own pickup slot is empty, and the others stay where they were
    expect(noSize(c, 1)).toBe(true);
    for (const [k, level] of crated.slice(1).entries()) expect(onPad(2 + k, pickupOf(level)), level.id).toBe(true);
  });

  it('lay an orange panel by each that waits, clear of it and flat on the pad, and take it away with it', () => {
    const { mesh } = groups[crateScene.movers.indexOf('crate panels')];
    const { lo, hi } = boundsOf(cornersOf(mesh));
    expect(hi[0] - lo[0]).toBeGreaterThan(2.9);
    expect(lo[2]).toBeGreaterThan(0.004);
    expect(hi[2]).toBeLessThan(0.12);
    const [r, g, b] = colourOf(mesh, ([x]) => Math.abs(x) < 1);
    expect(r).toBeGreaterThan(2.5 * g);
    expect(r).toBeGreaterThan(5 * b);
    crateScene.write(far, undefined, nothing);
    crated.forEach((level, k) => {
      const pad = pads[pickupOf(level)];
      const m = pool('crate panels').subarray(16 * k, 16 * k + 16);
      const [cx, cy] = footOf(pool('crate'), 1 + k);
      for (const [x, y] of cornersOf(mesh, m)) {
        expect(Math.hypot(x - pad.x, y - pad.y)).toBeLessThan(pad.radius - 0.3);
        expect(Math.hypot(x - cx, y - cy)).toBeGreaterThan(0.8);
      }
    });
    crateScene.write(far, undefined, { ...nothing, level: LEVELS[0], carrying: true });
    expect(noSize(pool('crate panels'), 0)).toBe(true);
    expect(noSize(pool('crate panels'), 1)).toBe(false);
  });

  it('light an amber lamp on each that waits, from dusk, and all round the pad that is wanted, by day as well, until it is landed on', () => {
    const lamps = () => pool('amber lamps');
    const eye = [pads[1].x, pads[1].y, pads[1].z + 10] as const;
    const at = (going: Parameters<Scene['write']>[2], hour: number) =>
      crateScene.write(far, undefined, going, [], [], undefined, { t: 3, light: lightAt(hour, makeLight()), eye });
    const n = crated.length;
    const lit = (from: number, to: number) =>
      Array.from({ length: to - from }, (_, k) => from + k).filter((k) => !noSize(lamps(), k)).length;
    at(nothing, 12);
    expect(lit(0, n)).toBe(0);
    expect(lit(n, n + 12)).toBe(0);
    at(nothing, 0);
    expect(lit(0, n)).toBe(n);
    for (let k = 0; k < n; k++) {
      const [x, y, z] = footOf(lamps(), k);
      const [cx, cy, cz] = footOf(pool('crate'), 1 + k);
      expect(Math.hypot(x - cx, y - cy)).toBeLessThan(CRATE.side * 0.71);
      expect(z - cz - CRATE.height).toBeLessThan(0.1);
    }
    at({ level: LEVELS[0], next: 1, carrying: true, waiting: -1, target: 1 }, 12);
    expect(lit(n, n + 12)).toBe(12);
    const green = bulbs.filter((b) => b.kind === 'pad');
    for (let k = n; k < n + 12; k++) {
      const [x, y, z] = footOf(lamps(), k);
      const of = green.find((b) => Math.hypot(b.x - x, b.y - y, b.z - z) < 0.01)!;
      expect(of, `an amber lamp at ${x}, ${y} over a green one`).toBeDefined();
      expect(lamps()[16 * k]).toBeGreaterThan(2 * of.size);
    }
    at({ level: LEVELS[0], next: 2, carrying: false, waiting: 1, target: -1 }, 12);
    expect(lit(n, n + 12)).toBe(0);
  });

  it('set the crate on the drop pad once it is delivered, and leave nothing there after the level ends', () => {
    const mission = new Mission(pads);
    mission.begin(LEVELS[0]);
    const drop = (LEVELS[0].steps[1] as { pad: number }).pad;
    const d = pads[drop];
    const at = { x: d.x, y: d.y, z: d.z, landed: true };
    // down on the drop pad and waiting until the parcel is unloaded: the crate waits on that pad while the level is going
    mission.step(0.1, at);
    mission.step(1.6, at);
    expect(mission.level).toBeNull();
    // the parcel set down on the drop pad, drawn there on the last frame of the level
    crateScene.write(far, undefined, { level: LEVELS[0], next: 2, carrying: false, waiting: drop, target: -1 });
    expect(onPad(0, drop)).toBe(true);
    crateScene.write(far, undefined, nothing);
    // the level is over: its crate is back on its pickup pad and nothing is on the drop pad
    expect(onPad(1, pickupOf(LEVELS[0]))).toBe(true);
    for (let k = 0; k < 1 + crated.length; k++) {
      const [x, y] = footOf(pool('crate'), k);
      if (noSize(pool('crate'), k)) continue;
      expect(Math.hypot(x - d.x, y - d.y), `crate ${k} clear of the drop pad`).toBeGreaterThan(d.radius);
    }
  });

  it('hang one on its line where the game has it, by a cable that runs from the hook to its legs, and put the line away with it', () => {
    const level = LEVELS.find((l) => l.id === 'down-to-the-beach')!;
    const going = { level, next: 1, carrying: false, waiting: -1, target: 5 };
    const flying = pose({ x: 40, y: -200, z: 60, yaw: 1.1, pitch: 0.3, roll: -0.2 });
    // swung out behind it and to one side, and then stood on the ground with the line slack over it
    for (const load of [
      { hooked: true, x: 37, y: -198.5, z: 53.6, height: 30 },
      { hooked: true, x: 40.4, y: -200.2, z: 56, height: 0 },
    ]) {
      crateScene.write(flying, undefined, going, [], [], undefined, { t: 3, load });
      const c = pool('crate');
      const [x, y, z] = footOf(c);
      expect(Math.hypot(x - load.x, y - load.y, z - load.z)).toBeLessThan(1e-4);
      for (const o of [0, 4, 8]) expect(Math.hypot(c[o], c[o + 1], c[o + 2])).toBeCloseTo(1, 5);
      if (load.height === 0) expect(c[10], 'level on the ground').toBeCloseTo(1, 5);
      else expect(Math.sign(c[8]), 'leaned toward the hook').toBe(1);
      const body = pool('body');
      const hook = [0, 1, 2].map((k) => body[12 + k] + body[8 + k] * HOOK[2]);
      const line = pool('crate line');
      const legs = pool('sling');
      // the cable's foot is where the legs meet, and its top is at the hook
      for (let k = 0; k < 3; k++) {
        expect(line[12 + k], `foot ${k}`).toBeCloseTo(legs[12 + k] + legs[8 + k], 3);
        expect(line[12 + k] + line[8 + k], `top ${k}`).toBeCloseTo(hook[k], 3);
      }
      expect(crateScene.slungTo).toBeGreaterThan(60 - load.z - 0.5);
      expect(noSize(c, 1 + crated.indexOf(level)), 'gone from its pad').toBe(true);
    }
    crateScene.write(flying, undefined, nothing, [], [], undefined, {
      t: 3,
      load: { hooked: false, x: 0, y: 0, z: 0, height: 0 },
    });
    expect(noSize(pool('crate line'), 0)).toBe(true);
    expect(noSize(pool('crate'), 0)).toBe(true);
    expect(crateScene.slungTo).toBe(0);
    expect(onPad(1 + crated.indexOf(level), 8)).toBe(true);
  });

  it('wait on the drop pad of a level that is going, until it ends', () => {
    const going = { level: LEVELS[0], next: 2, carrying: false, waiting: 1, target: -1 };
    crateScene.write(far, undefined, going);
    expect(onPad(0, 1)).toBe(true);
    expect(noSize(pool('crate'), 1)).toBe(true);
  });

  it('are written every frame the level is told, and not at all without it', () => {
    const changed = () => ['crate', 'crate straps'].map((name) => crateScene.changed[crateScene.movers.indexOf(name)]);
    crateScene.write(far);
    expect(changed()).toEqual([0, 0]);
    crateScene.write(far, undefined, nothing);
    expect(changed()).toEqual([1, 1]);
  });
});

describe('the beacon', () => {
  const beaconScene = new Scene();
  beaconScene.dynamic(island);
  const pads = island.pads;
  const far = pose({ x: pads[0].x, y: pads[0].y, z: pads[0].z });
  const going = { level: LEVELS[0], next: 1, carrying: true, waiting: -1, target: 1 };

  it('stands over the pad wanted of the level going: down on it from afar, and up out of the way of who comes near', () => {
    beaconScene.write(far, undefined, going);
    expect(beaconScene.beacon).toEqual({ x: pads[1].x, y: pads[1].y, z: pads[1].z + 3, lit: true });
    let was = 3;
    for (let off = 90; off > 41; off -= 5) {
      beaconScene.write(pose({ x: pads[1].x + off, y: pads[1].y, z: pads[1].z + 10 }), undefined, going);
      const over = beaconScene.beacon.z - pads[1].z;
      expect(over).toBeGreaterThanOrEqual(was);
      was = over;
    }
    expect(was).toBeGreaterThan(17);
    expect(was).toBeLessThanOrEqual(20);
  });

  it('is out with nothing going, since the user chose no beacons for a start', () => {
    beaconScene.write(far, undefined, nothing);
    expect(beaconScene.beacon.lit).toBe(false);
  });

  it('is out once the helicopter is near the pad', () => {
    const p = pads[1];
    beaconScene.write(pose({ x: p.x + 30, y: p.y, z: p.z + 10 }), undefined, going);
    expect(beaconScene.beacon.lit).toBe(false);
    beaconScene.write(pose({ x: p.x + 60, y: p.y, z: p.z + 10 }), undefined, going);
    expect(beaconScene.beacon.lit).toBe(true);
  });

  it('is out where there is no island for it', () => {
    const bare = new Scene();
    bare.dynamic();
    bare.write(far, undefined, going);
    expect(bare.beacon.lit).toBe(false);
  });
});

describe('the rings', () => {
  const ringScene = new Scene();
  const ringGroups = ringScene.dynamic(island);
  const pool = (name: string) => ringGroups[ringScene.movers.indexOf(name)].matrices;
  const level = LEVELS.find((l) => l.id === 'ring-trial')!;
  const valley = LEVELS.find((l) => l.id === 'up-the-valley')!;
  const rings = level.steps as Ring[];
  const far = pose({ x: island.pads[0].x, y: island.pads[0].y, z: island.pads[0].z });
  const at = (r: Ring) => [r.x, r.y, r.z].map((v) => +v.toFixed(3));
  const going = (l: Level, next: number) => ({ level: l, next, carrying: false, waiting: -1, target: -1 });
  /** Where each white ring stands, in the slots that are used. */
  const whites = () => {
    const out: number[][] = [];
    for (let k = 0; k < RINGS.capacity; k++)
      if (!noSize(pool('rings'), k)) out.push(footOf(pool('rings'), k).map((v) => +v.toFixed(3)));
    return out;
  };

  it(`has room for ${RINGS.capacity} rings to come, and one lit`, () => {
    expect(ringGroups[ringScene.movers.indexOf('rings')].count).toBe(RINGS.capacity);
    expect(ringGroups[ringScene.movers.indexOf('ring next')].count).toBe(1);
  });

  it('draws every start ring white with nothing going, and none lit', () => {
    ringScene.write(far, undefined, nothing);
    expect(noSize(pool('ring next'), 0)).toBe(true);
    expect(whites()).toEqual([at(rings[0]), at(valley.steps[0] as Ring)]);
  });

  it('lights the ring wanted where it stands, turned the way it faces, draws the rings after it in white, and none passed', () => {
    ringScene.write(far, undefined, going(level, 2));
    const lit = pool('ring next');
    expect(footOf(lit).map((v) => +v.toFixed(3))).toEqual(at(rings[2]));
    expect(lit[0]).toBeCloseTo(Math.cos(rings[2].yaw), 6);
    expect(lit[1]).toBeCloseTo(Math.sin(rings[2].yaw), 6);
    const seen = whites();
    for (const r of rings.slice(3)) expect(seen, 'a ring to come').toContainEqual(at(r));
    for (const r of rings.slice(0, 3)) expect(seen, 'a ring passed or lit').not.toContainEqual(at(r));
  });

  it("draws every other level's start ring white while one goes, and not the going level's own once it is passed", () => {
    ringScene.write(far, undefined, going(level, 1));
    expect(whites()).toContainEqual(at(valley.steps[0] as Ring));
    expect(whites()).not.toContainEqual(at(rings[0]));
    ringScene.write(far, undefined, going(valley, 1));
    expect(whites()).toContainEqual(at(rings[0]));
    expect(whites()).not.toContainEqual(at(valley.steps[0] as Ring));
    // a delivery going leaves both starts drawn
    ringScene.write(far, undefined, going(LEVELS[0], 1));
    expect(whites()).toEqual([at(rings[0]), at(valley.steps[0] as Ring)]);
  });

  it('draws no ring lit once the last is passed, nor for a level of deliveries', () => {
    ringScene.write(far, undefined, going(level, rings.length));
    expect(noSize(pool('ring next'), 0)).toBe(true);
    ringScene.write(far, undefined, going(LEVELS[0], 1));
    expect(noSize(pool('ring next'), 0)).toBe(true);
  });

  it(`never has more than ${RINGS.capacity} drawn, whichever level goes and however far it has got`, () => {
    for (const l of [null, ...LEVELS]) {
      for (let next = 0; next <= (l?.steps.length ?? 0); next++) {
        ringScene.write(far, undefined, l ? going(l, next) : nothing);
        const lit = noSize(pool('ring next'), 0) ? 0 : 1;
        expect(whites().length + lit, `${l?.id ?? 'nothing'} at ${next}`).toBeLessThanOrEqual(RINGS.capacity);
      }
    }
    // the most there is: the valley's rings to come beside the trial's start
    ringScene.write(far, undefined, going(valley, 1));
    expect(whites().length + 1).toBe(valley.steps.length - 1 + 1);
  });

  it('draws a ring of another opening at its size, its tube scaled with it', () => {
    ringScene.write(far, undefined, going(valley, 1));
    const lit = pool('ring next');
    const size = ((valley.steps[1] as Ring).opening + RING.tube) / (10 + RING.tube);
    expect(Math.hypot(lit[0], lit[1])).toBeCloseTo(size, 5);
  });

  it('writes the rings only when what is going or the ring wanted has changed', () => {
    const [a, b] = [ringScene.movers.indexOf('rings'), ringScene.movers.indexOf('ring next')];
    ringScene.write(far, undefined, going(level, 1));
    expect([ringScene.changed[a], ringScene.changed[b]]).toEqual([1, 1]);
    ringScene.write(far, undefined, going(level, 1));
    expect([ringScene.changed[a], ringScene.changed[b]]).toEqual([0, 0]);
    ringScene.write(far, undefined, going(level, 2));
    expect([ringScene.changed[a], ringScene.changed[b]]).toEqual([1, 1]);
    ringScene.write(far, undefined, nothing);
    expect([ringScene.changed[a], ringScene.changed[b]]).toEqual([1, 1]);
  });
});

describe('the hoops', () => {
  it('are as big round as they are solid: the tube of every ring, and nothing in the opening', () => {
    for (const name of ['rings', 'ring next']) {
      const { mesh } = group(name);
      const middle = 10 + RING.tube;
      let [lo, hi] = [Infinity, -Infinity];
      for (const [x, y, z] of cornersOf(mesh)) {
        const off = Math.hypot(Math.hypot(y, z) - middle, x);
        lo = Math.min(lo, middle - Math.hypot(y, z));
        hi = Math.max(hi, off);
      }
      expect(hi, name).toBeGreaterThan(RING.tube * 0.93);
      expect(hi, name).toBeLessThan(RING.tube * 1.12);
      expect(lo, name).toBeLessThan(0);
    }
  });
});

describe('the start flags', () => {
  const flagScene = new Scene();
  const groups = flagScene.dynamic(island);
  const at = flagScene.movers.indexOf('flags');
  const pool = () => flagScene.pools[at];
  const far = pose({ x: island.pads[0].x, y: island.pads[0].y, z: island.pads[0].z });
  const level = (id: string) => LEVELS.find((l) => l.id === id)!;
  const going = (l: Level) => ({ level: l, next: 1, carrying: false, waiting: -1, target: -1 });
  /** Where the foot of each flag drawn stands. */
  const feet = () => {
    const out: number[][] = [];
    for (let k = 0; k < pool().length / 16; k++)
      if (!noSize(pool(), k)) out.push(footOf(pool(), k).map((v) => +v.toFixed(3)));
    return out;
  };
  const [west, east] = STRUCTURES.filter((b) => b.kind === 'tower');
  const top = (r: Ring) => [r.x, r.y, r.z + r.opening + 2 * RING.tube].map((v) => +v.toFixed(3));
  /** On a tower's top, and to one side of the lamp in the middle of it. */
  const { yaw } = level('under-and-between').steps[0] as Gate;
  const towerTop = (b: typeof west) =>
    [b.x + FLAG.aside * Math.sin(yaw), b.y - FLAG.aside * Math.cos(yaw), b.z + b.height].map((v) => +v.toFixed(3));

  it('are one pool sized once, to the most flags there are', () => {
    expect(groups[at].count).toBe(4);
    expect(pool()).toHaveLength(4 * 16);
  });

  it('stand on the ring tops and the tower tops with nothing going', () => {
    flagScene.write(far, undefined, nothing);
    expect(feet()).toHaveLength(4);
    expect(feet()).toContainEqual(top(level('ring-trial').steps[0] as Ring));
    expect(feet()).toContainEqual(top(level('up-the-valley').steps[0] as Ring));
    expect(feet()).toContainEqual(towerTop(west));
    expect(feet()).toContainEqual(towerTop(east));
    // its pole is on the tower, and clear of the lamp
    expect(FLAG.aside).toBeGreaterThan(LAMPS.tower.top + 0.5);
    expect(FLAG.aside).toBeLessThan(west.length / 2 - 0.5);
  });

  it('are a pole and a cloth of chequered squares hung across the way the opening faces, half of it dark and half pale', () => {
    const { mesh } = groups[at];
    const { lo, hi } = boundsOf(cornersOf(mesh));
    expect(hi[2]).toBeGreaterThan(FLAG.height);
    expect(hi[2]).toBeLessThan(FLAG.height + 0.4);
    expect(lo[2]).toBeGreaterThan(-0.2);
    const wide = FLAG.columns * FLAG.square;
    expect(hi[1]).toBeGreaterThan(wide * 0.9);
    expect(hi[1]).toBeLessThan(wide * 1.15);
    const square = (c: number, r: number) =>
      brightness(
        ...colourOf(mesh, ([, y, z]) => {
          const [i, j] = [y / FLAG.square, (FLAG.height - z) / FLAG.square];
          return Math.abs(i - (c + 0.55)) < 0.25 && Math.abs(j - (r + 0.55)) < 0.2;
        }),
      );
    for (let c = 0; c < FLAG.columns; c++)
      for (let r = 0; r < FLAG.rows; r++)
        if ((c + r) % 2 === 0) expect(square(c, r), `${c}, ${r}`).toBeGreaterThan(0.3);
        else expect(square(c, r), `${c}, ${r}`).toBeLessThan(0.08);
  });

  it("are gone while their level is going, and no other level's", () => {
    flagScene.write(far, undefined, going(level('ring-trial')));
    expect(feet()).toHaveLength(3);
    expect(feet()).not.toContainEqual(top(level('ring-trial').steps[0] as Ring));
    expect(feet()).toContainEqual(top(level('up-the-valley').steps[0] as Ring));
    expect(feet()).toContainEqual(towerTop(west));
    flagScene.write(far, undefined, going(level('under-and-between')));
    expect(feet()).toHaveLength(2);
    expect(feet()).not.toContainEqual(towerTop(west));
    expect(feet()).not.toContainEqual(towerTop(east));
    // a delivery going takes none of them
    flagScene.write(far, undefined, going(level('first-delivery')));
    expect(feet()).toHaveLength(4);
  });

  it('are written only when what is going changes', () => {
    flagScene.write(far, undefined, going(level('under-and-between')));
    flagScene.write(far, undefined, going(level('under-and-between')));
    expect(flagScene.changed[at]).toBe(0);
    flagScene.write(far, undefined, nothing);
    expect(flagScene.changed[at]).toBe(1);
  });
});

describe('the collected look', () => {
  const goldScene = new Scene();
  goldScene.dynamic(island);
  const [collarsAt, railsAt] = ['collected', 'collected rails'].map((name) => goldScene.movers.indexOf(name));
  const far = pose({ x: island.pads[0].x, y: island.pads[0].y, z: island.pads[0].z });
  const collectible = (id: string) => COLLECTIBLES.find((c) => c.id === id)!;
  const drawn = (at: number) => {
    const pool = goldScene.pools[at];
    return Array.from({ length: pool.length / 16 }, (_, k) => pool.subarray(16 * k, 16 * k + 16)).filter(
      (m) => !noSize(m, 0),
    );
  };
  const collect = (...ids: string[]) => goldScene.write(far, undefined, nothing, ids);
  const blocks = COLLECTIBLES.flatMap((c) => c.blocks);
  const towers = blocks.filter((b) => b.kind === 'tower').length;
  const rails = 2 * blocks.filter((b) => b.kind === 'deck').length;
  const all = COLLECTIBLES.map((c) => c.id);

  it('is a pool of collars and a pool of rails, each sized once to what there is', () => {
    expect([goldScene.pools[collarsAt].length, goldScene.pools[railsAt].length]).toEqual([towers * 16, rails * 16]);
    const before = [...goldScene.pools];
    collect(...all);
    goldScene.pools.forEach((p, k) => expect(p).toBe(before[k]));
    expect([drawn(collarsAt).length, drawn(railsAt).length]).toEqual([towers, rails]);
  });

  it('is gold', () => {
    for (const name of ['collected', 'collected rails']) {
      const [r, g, b] = colourOf(group(name).mesh);
      expect(r, name).toBeGreaterThan(1.3 * g);
      expect(g, name).toBeGreaterThan(2 * b);
    }
  });

  it('draws nothing with nothing collected, and nothing for a name it does not know', () => {
    collect();
    expect(goldScene.gold).toBe(0);
    collect('from-a-later-game');
    expect(goldScene.gold).toBe(0);
  });

  it('puts a collar round the top of each tower of a pair collected, clear of it and of what is fixed to it on every side', () => {
    collect('shoulder-towers');
    const collars = drawn(collarsAt);
    expect(collars).toHaveLength(2);
    const fittings = [...TOWERS, 'tower fittings', 'tower lamps'].flatMap((name) => [...cornersOf(group(name).mesh)]);
    for (const tower of collectible('shoulder-towers').blocks) {
      const m = collars.find((c) => Math.hypot(c[12] - tower.x, c[13] - tower.y) < 1e-3)!;
      expect(m, tower.name).toBeDefined();
      const places = [...cornersOf(group('collected').mesh, m)].map((p) => within(tower, p));
      const { lo, hi } = boundsOf(places);
      expect(hi[2]).toBeCloseTo(tower.height + COLLAR.over, 1);
      expect(lo[2]).toBeLessThan(tower.height - 1.5);
      const inside = Math.min(...places.map(([x, y]) => Math.max(Math.abs(x), Math.abs(y))));
      expect(inside).toBeGreaterThan(tower.length / 2);
      expect(hi[0]).toBeLessThan(tower.length / 2 + 0.7);
      for (const [x, y, z] of fittings)
        if (z > lo[2] && z < hi[2]) expect(Math.max(Math.abs(x), Math.abs(y)), `at ${z}`).toBeLessThan(inside);
    }
  });

  it('covers each rail of a bridge collected as far as it stands level, and nothing else of it', () => {
    const deck = collectible('gorge-bridge').blocks.find((b) => b.kind === 'deck')!;
    collect('gorge-bridge');
    expect(goldScene.gold).toBe(2);
    const sides = drawn(railsAt).map((m) => {
      const { lo, hi } = boundsOf([...cornersOf(group('collected rails').mesh, m)].map((p) => within(deck, p)));
      expect(hi[0] - lo[0]).toBeCloseTo(railed(deck.length), 0);
      expect(hi[0] - lo[0]).toBeGreaterThan(deck.length * 0.8);
      expect(hi[2]).toBeGreaterThan(deck.height);
      expect(hi[2]).toBeLessThan(deck.height + 0.15);
      expect(lo[2]).toBeGreaterThan(deck.height - 0.7);
      expect(Math.max(Math.abs(lo[1]), Math.abs(hi[1]))).toBeLessThan(deck.width / 2 + 0.1);
      expect(Math.min(Math.abs(lo[1]), Math.abs(hi[1]))).toBeGreaterThan(deck.width / 2 - 0.4);
      return Math.sign(lo[1]);
    });
    expect(sides.sort()).toEqual([-1, 1]);
  });

  it('draws nothing for a structure not collected, however many others are', () => {
    collect('gorge-bridge', 'lakeside-towers');
    expect([drawn(collarsAt).length, drawn(railsAt).length]).toEqual([2, 2]);
    collect('shoulder-towers');
    expect([drawn(collarsAt).length, drawn(railsAt).length]).toEqual([2, 0]);
  });

  it('is written only when what is collected changes', () => {
    const changed = () => goldScene.changed[collarsAt];
    collect();
    collect('gorge-bridge');
    expect(changed()).toBe(1);
    collect('gorge-bridge');
    expect(changed()).toBe(0);
    // a game begun again, with less collected, is written again, and a write with nothing handed leaves it alone
    collect();
    expect(changed()).toBe(1);
    collect('gorge-bridge');
    goldScene.write(far);
    expect(changed()).toBe(0);
    expect(goldScene.gold).toBe(2);
  });

  it('counts what is drawn, for the test API', () => {
    collect('gorge-bridge', 'shoulder-towers');
    expect(goldScene.gold).toBe(4);
    expect(new Scene().gold).toBe(0);
  });
});

describe('the hidden packages', () => {
  const packScene = new Scene();
  const groups = packScene.dynamic(island);
  const at = packScene.movers.indexOf('packages');
  const pool = packScene.pools[at];
  const far = pose({ x: island.pads[0].x, y: island.pads[0].y, z: island.pads[0].z });
  const show = (...found: string[]) => packScene.write(far, undefined, nothing, [], found);
  const drawn = () => PACKAGES.filter((_, k) => !noSize(pool, k)).map((p) => p.id);

  it('are one pool, sized once to the places there are', () => {
    expect(PACKAGES).toHaveLength(10);
    expect(groups[at].count).toBe(PACKAGES.length);
    show();
    show(...PACKAGES.map((p) => p.id));
    expect(packScene.pools[at]).toBe(pool);
    expect(pool).toHaveLength(PACKAGES.length * 16);
  });

  it('are cases in weathered blue-grey, bigger than they need be so that they are seen, and never as a parcel is', () => {
    const [r, , b] = colourOf(groups[at].mesh);
    expect(b).toBeGreaterThan(r);
    const [red, , blue] = colourOf(group('crate').mesh);
    expect(red).toBeGreaterThan(blue);
    const [l, w, h] = spanOf(groups[at].mesh);
    expect(Math.max(l, w)).toBeGreaterThan(1.4);
    expect(Math.max(l, w, h)).toBeLessThan(2.6);
  });

  it('lie on each place at its height, no two of them the same way', () => {
    show();
    expect(drawn()).toHaveLength(PACKAGES.length);
    PACKAGES.forEach((p, k) =>
      expect(footOf(pool, k).map((v) => +v.toFixed(3))).toEqual([p.x, p.y, p.z].map((v) => +v.toFixed(3))),
    );
    const yaw = (k: number) => Math.atan2(pool[16 * k + 1], pool[16 * k]).toFixed(3);
    expect(new Set(PACKAGES.map((_, k) => yaw(k))).size).toBe(PACKAGES.length);
  });

  it('draws none for a package that is found, and the others still', () => {
    show('east-wood', 'west-shore-wood');
    expect(drawn()).toHaveLength(PACKAGES.length - 2);
    expect(drawn()).not.toContain('east-wood');
    expect(drawn()).not.toContain('west-shore-wood');
    show(...PACKAGES.map((p) => p.id));
    expect(drawn()).toEqual([]);
    // a name the game does not have is not a case, and takes none away
    show('from-a-later-game');
    expect(drawn()).toHaveLength(PACKAGES.length);
  });

  it('are written only when what is found changes', () => {
    const changed = () => packScene.changed[at];
    show();
    show('east-wood');
    expect(changed()).toBe(1);
    show('east-wood');
    expect(changed()).toBe(0);
    show();
    expect(changed()).toBe(1);
    packScene.write(far);
    expect(changed()).toBe(0);
    expect(drawn()).toHaveLength(PACKAGES.length);
  });

  it('are counted, for the test API', () => {
    show();
    expect(packScene.packagesDrawn).toBe(PACKAGES.length);
    show('east-wood');
    expect(packScene.packagesDrawn).toBe(PACKAGES.length - 1);
  });
});

/** The levels that begin with somebody waiting, and what the scene is told of one. */
const rescues = LEVELS.filter((l) => l.steps[0].kind === 'winch' || l.steps[0].kind === 'board');
const spots = rescues.map((l) => l.steps[0] as { x: number; y: number; z: number; yaw?: number });
const begun = (level: Level | null) => ({
  level,
  next: level ? 1 : 0,
  carrying: false,
  waiting: -1,
  target: -1,
});
/** Where somebody's feet are at a spot: on the ground, or on the floor of their boat. */
const feetAt = ({ x, y, z, yaw }: (typeof spots)[number]): V3 =>
  yaw === undefined
    ? [x, y, z]
    : [x + Math.cos(yaw) * BOAT.sailor.forward, y + Math.sin(yaw) * BOAT.sailor.forward, z + BOAT.sailor.up];

describe('the rescues', () => {
  const rescueScene = new Scene();
  const groups = rescueScene.dynamic(island);
  const at = (name: string) => rescueScene.movers.indexOf(name);
  const poolOf = (name: string) => rescueScene.pools[at(name)];
  const hover = pose({ x: spots[0].x + 2, y: spots[0].y - 1, z: spots[0].z + 10, yaw: 0.8 });
  const show = (level: Level | null = null, winching = { spot: null as string | null, share: 0 }, t = 0, by = hover) =>
    rescueScene.write(by, undefined, begun(level), [], [], winching, { t });
  /** The two ends of the cable as it is drawn. */
  const cable = () => {
    const m = poolOf('winch');
    return { foot: translation(m) as V3, top: [m[8] + m[12], m[9] + m[13], m[10] + m[14]] as V3 };
  };
  const NAMES = ['people', 'sailors', 'people arms', 'winched', 'winch', 'winch hook'];
  /** Which of the three are drawn waiting: on land or in the boat, whichever they are. */
  const waiting = () => [0, 1, 2].map((k) => !noSize(poolOf('people'), k) || !noSize(poolOf('sailors'), k));

  it('are three spots, a person and an arm at each and another person on the winch, in pools sized once', () => {
    expect(rescues).toHaveLength(3);
    expect(NAMES.map((name) => groups[at(name)].count)).toEqual([3, 3, 3, 1, 1, 1]);
    const before = NAMES.map(poolOf);
    show();
    show(rescues[0], { spot: rescues[0].id, share: 0.5 });
    show();
    NAMES.forEach((name, k) => expect(poolOf(name)).toBe(before[k]));
  });

  it('stand a person at each spot, life’s own size, in a vest that is seen from afar', () => {
    show();
    spots.forEach((spot, k) => {
      const foot = feetAt(spot);
      const by = spot.yaw === undefined ? 'people' : 'sailors';
      footOf(poolOf(by), k).forEach((v, c) => expect(v).toBeCloseTo(foot[c], 3));
      expect(noSize(poolOf(by === 'people' ? 'sailors' : 'people'), k)).toBe(true);
    });
    expect(rescueScene.peopleDrawn).toBe(3);
    const { mesh } = groups[at('people')];
    const { lo, hi } = boundsOf(cornersOf(mesh));
    expect(lo[2]).toBeCloseTo(0, 1);
    expect(hi[2]).toBeGreaterThan(1.75);
    expect(hi[2]).toBeLessThan(1.9);
    const [r, g, b] = colourOf(mesh, ([x, , z]) => x > 0.02 && z > 1.1 && z < 1.16);
    expect(r).toBeGreaterThan(2.5 * g);
    expect(r).toBeGreaterThan(4 * b);
  });

  it('have an arm up that waves from the shoulder, and goes on waving past midnight', () => {
    const shoulders = spots.map((spot) => feetAt(spot)[2] + SHOULDER[2]);
    let was: Float32Array | undefined;
    let most = 0;
    // the day is twenty minutes of the game long, and it was by the hour that they waved
    for (let t = 1200 - 9; t < 1200 + 9; t += 1 / 60) {
      show(null, undefined, t);
      const arms = poolOf('people arms');
      shoulders.forEach((z, k) => expect(arms[16 * k + 14]).toBeCloseTo(z, 3));
      if (was) for (let k = 0; k < 48; k++) most = Math.max(most, Math.abs(arms[k] - was[k]));
      was = arms.slice();
    }
    expect(most).toBeGreaterThan(0.001);
    expect(most).toBeLessThan(0.08);
  });

  it('darken the ground under their feet where they stand on any, no higher on it than their soles are thick', () => {
    const { corners } = marks;
    const stains: V3[] = [];
    for (let k = 0; k < corners.length; k += MARK_FLOATS) stains.push([corners[k], corners[k + 1], corners[k + 2]]);
    for (const s of RESCUE_SPOTS) {
      const under = stains.filter(([x, y]) => Math.hypot(x - s.x, y - s.y) < 1);
      expect(under.length, s.id).toBeGreaterThan(8);
      for (const [x, y, z] of under) {
        const over = z - (s.yaw === undefined ? island.ground.heightAt(x, y) : feetAt(s)[2]);
        expect(over, s.id).toBeGreaterThan(0.003);
        expect(over, s.id).toBeLessThan(0.044);
      }
    }
  });

  it('draw no person at the level going, and still those of the others', () => {
    show(rescues[1]);
    expect(waiting()).toEqual([true, false, true]);
    expect([0, 1, 2].map((k) => noSize(poolOf('people arms'), k))).toEqual([false, true, false]);
    expect(rescueScene.peopleDrawn).toBe(2);
    // a level that is not a rescue takes none away
    show(LEVELS[0]);
    expect(rescueScene.peopleDrawn).toBe(3);
  });

  it('take the person off the ground at the spot being winched, and no other, and put them back when it is broken off', () => {
    show(null, { spot: rescues[0].id, share: 0.4 });
    expect(waiting()).toEqual([false, true, true]);
    expect(noSize(poolOf('winched'), 0)).toBe(false);
    expect(rescueScene.peopleDrawn).toBe(2);
    show();
    expect(waiting()).toEqual([true, true, true]);
    expect(noSize(poolOf('winched'), 0)).toBe(true);
    expect(rescueScene.peopleDrawn).toBe(3);
  });

  it('winch them up from where they stand: in under the hoist first, and then hung plumb below it but for a swing that is slight', () => {
    rescues.forEach((level, which) => {
      const foot = feetAt(spots[which]);
      const by = pose({ x: foot[0] + 3, y: foot[1] - 2, z: foot[2] + 10, yaw: 0.8 });
      let was = Infinity;
      for (let share = 0; share <= 1; share += 0.05)
        for (const t of [0, 1.1, 2.3]) {
          show(null, { spot: level.id, share }, t, by);
          const { foot: hook, top } = cable();
          // the hook is in their hands, and what holds them up goes to it
          translation(poolOf('winched')).forEach((v, k) => expect(v).toBeCloseTo(hook[k], 3));
          translation(poolOf('winch hook')).forEach((v, k) => expect(v).toBeCloseTo(hook[k], 3));
          const [a, across, up] = within({ ...by }, top);
          expect([a, across, up].map((v) => +v.toFixed(3))).toEqual([...WINCH_LINE.at].map((v) => +v.toFixed(3)));
          const off = Math.hypot(top[0] - hook[0], top[1] - hook[1]);
          const long = top[2] - hook[2];
          if (share === 0) {
            const [c, s] = [Math.cos(0.6), Math.sin(0.6)];
            const put = [foot[0] + c * HOOKED[0] - s * HOOKED[1], foot[1] + s * HOOKED[0] + c * HOOKED[1]];
            [...put, foot[2] + HOOKED[2]].forEach((v, k) => expect(v).toBeCloseTo(hook[k], 3));
          }
          if (share > 0.2 && share < 0.98) {
            expect(off / long).toBeLessThan(Math.tan(0.066));
            // and they lean as it does
            const m = poolOf('winched');
            const dot = (m[8] * (top[0] - hook[0]) + m[9] * (top[1] - hook[1]) + m[10] * long) / Math.hypot(off, long);
            expect(dot).toBeGreaterThan(0.9995);
          }
          if (t === 0) {
            expect(Math.hypot(off, long)).toBeLessThan(was);
            was = Math.hypot(off, long);
          }
        }
    });
  });

  it('hang whoever is winched by a strop under their arms, their middle under the hook, their knees up and no pack on them', () => {
    const hung = personMesh('hung');
    const { lo, hi } = boundsOf(cornersOf(hung));
    // from the hook down, no longer than somebody sitting
    expect(hi[2]).toBeLessThan(0.45);
    expect(lo[2]).toBeGreaterThan(-1.5);
    // what they weigh is under the hook, as near as skin says, or they would tip
    const middle = [0, 0];
    let n = 0;
    for (const [x, y] of cornersOf(hung)) {
      middle[0] += x;
      middle[1] += y;
      n++;
    }
    expect(Math.abs(middle[0] / n)).toBeLessThan(0.15);
    expect(Math.abs(middle[1] / n)).toBeLessThan(0.03);
    // and only who came on foot has a pack
    const back = (mesh: Mesh) => boundsOf(cornersOf(mesh)).lo[0];
    expect(back(personMesh())).toBeLessThan(-0.3);
    expect(back(personMesh('bare'))).toBeGreaterThan(-0.2);
  });

  it('never hand over a cable, or anything else, that has one way it goes of nothing beside another that is not', () => {
    for (const up of [6, 25])
      for (let share = 0; share <= 1.0001; share += 0.002) {
        const by = pose({ x: spots[0].x + 1, y: spots[0].y, z: spots[0].z + up, yaw: 2 });
        show(null, { spot: rescues[0].id, share: Math.min(1, share) }, share * 5, by);
        for (const name of NAMES) {
          const pool = poolOf(name);
          for (let k = 0; k < pool.length / 16; k++) {
            const m = pool.subarray(16 * k, 16 * k + 16);
            for (const v of m) expect(Number.isFinite(v)).toBe(true);
            const axes = [0, 4, 8].map((o) => Math.hypot(m[o], m[o + 1], m[o + 2]));
            if (Math.max(...axes) > 0) expect(Math.min(...axes), `${name} at ${share}`).toBeGreaterThan(1e-3);
          }
        }
      }
  });

  it('have a hook that is the same size however long the cable is, since it is no part of it', () => {
    for (const share of [0.05, 0.95]) {
      show(null, { spot: rescues[0].id, share });
      const m = poolOf('winch hook');
      for (const o of [0, 4, 8]) expect(Math.hypot(m[o], m[o + 1], m[o + 2])).toBeCloseTo(1, 5);
    }
    const cable = groups[at('winch')].mesh;
    expect(spanOf(cable)[0]).toBeLessThan(0.05);
  });

  it('write those who wait only when what is going or what is winched changes, and who is on the winch every frame', () => {
    const changed = () => [rescueScene.changed[at('people')], rescueScene.changed[at('winch')]];
    show();
    show();
    expect(changed()).toEqual([0, 0]);
    show(rescues[0]);
    expect(changed()[0]).toBe(1);
    show(null, { spot: rescues[0].id, share: 0.1 });
    show(null, { spot: rescues[0].id, share: 0.1 });
    expect(changed()).toEqual([0, 1]);
    // broken off: written once to put it away, and then not again
    show();
    expect(changed()).toEqual([1, 1]);
    show();
    expect(changed()).toEqual([0, 0]);
    rescueScene.write(hover);
    expect(changed()).toEqual([0, 0]);
  });

  it('are counted, for the test API: the people and the rope', () => {
    show();
    expect([rescueScene.peopleDrawn, rescueScene.ropeDrawn]).toEqual([3, false]);
    show(null, { spot: rescues[0].id, share: 0.5 });
    expect([rescueScene.peopleDrawn, rescueScene.ropeDrawn]).toEqual([2, true]);
    // to the very end of it, where there is no length of cable left to draw
    show(null, { spot: rescues[0].id, share: 1 });
    expect(rescueScene.ropeDrawn).toBe(true);
    show(rescues[2]);
    expect([rescueScene.peopleDrawn, rescueScene.ropeDrawn]).toEqual([2, false]);
    expect([new Scene().peopleDrawn, new Scene().ropeDrawn]).toEqual([0, false]);
  });

  it('are not drawn where there are none', () => {
    const bare = new Scene(LEVELS.filter((l) => l.kind !== 'rescue'));
    bare.dynamic(island);
    for (const name of NAMES) expect(bare.movers).not.toContain(name);
    bare.write(hover, undefined, nothing, [], [], { spot: null, share: 0 });
    expect(bare.peopleDrawn).toBe(0);
  });
});

describe('the boat', () => {
  const boatScene = new Scene();
  const groups = boatScene.dynamic(island);
  const level = rescues.find((l) => l.id === 'boat-rescue')!;
  const spot = level.steps[0] as { x: number; y: number; z: number; yaw: number };
  const at = boatScene.movers.indexOf('boat');
  const pool = boatScene.pools[at];
  const hover = pose({ x: spot.x + 2, y: spot.y - 1, z: spot.z + 10 });
  const show = (l: Level | null = null, winching = { spot: null as string | null, share: 0 }) =>
    boatScene.write(hover, undefined, begun(l), [], [], winching);
  /** How far up the swell lifts the sea at the most, and drops it. */
  const lift = CLEAR.waves.reduce((sum, w) => sum + w.amplitude, 0);
  const hull = [...cornersOf(groups[at].mesh)];

  it('is an orange inflatable with a dark motor on its stern, afloat at the spot and turned as it says', () => {
    expect(groups[at].count).toBe(1);
    expect(Math.atan2(pool[1], pool[0])).toBeCloseTo(Math.atan2(Math.sin(spot.yaw), Math.cos(spot.yaw)), 5);
    expect([pool[12], pool[13]]).toEqual([expect.closeTo(spot.x, 3), expect.closeTo(spot.y, 3)]);
    const [r, g, b] = colourOf(groups[at].mesh, ([x, y, z]) => x > -1 && x < 1 && Math.abs(y) > 0.8 && z > 0.3);
    expect(r).toBeGreaterThan(1.8 * g);
    expect(r).toBeGreaterThan(3 * b);
    const motor = colourOf(groups[at].mesh, ([x, y, z]) => x < -2.1 && Math.abs(y) < 0.2 && z > 0.7);
    expect(brightness(...motor)).toBeLessThan(0.1);
    expect(openWaterOf(island).surfaceAt(spot.x, spot.y)).toBeCloseTo(spot.z, 3);
  });

  it('sits in the water: its hull under where the swell drops to, its floor and its sailor over where it comes up to, and its tubes well out of it', () => {
    const up = pool[14] - spot.z;
    const { lo } = boundsOf(hull);
    expect(lo[2] + up).toBeLessThan(-lift);
    const tube = hull.filter(([x, y]) => x > -1 && x < 0.8 && Math.abs(y) > 0.7);
    const [low, high] = [Math.min(...tube.map((p) => p[2])), Math.max(...tube.map((p) => p[2]))];
    // a quarter of the tube and more is under, as a loaded one's is, and it is never drawn out of the water nor put under it
    expect(-(low + up) / (high - low)).toBeGreaterThan(0.25);
    expect(low + up).toBeLessThan(-lift);
    expect(high + up).toBeGreaterThan(lift + 0.15);
    show();
    const feet = footOf(boatScene.pools[boatScene.movers.indexOf('sailors')], rescues.indexOf(level));
    expect(feet[2] - spot.z).toBeGreaterThan(0.04);
    const floor = hull.filter(([x, y, z]) => x > -1.5 && x < 1 && Math.abs(y) < 0.5 && z > 0 && z < 0.35);
    const top = Math.max(...floor.map((p) => p[2])) + up;
    expect(feet[2] - spot.z).toBeCloseTo(top, 1);
  });

  it('stays when its sailor has been taken off it, empty on the sea, and is never written again', () => {
    show();
    show(null, { spot: level.id, share: 0.5 });
    expect(boatScene.boatsDrawn).toBe(1);
    show(level);
    expect(boatScene.boatsDrawn).toBe(1);
    show(LEVELS[0]);
    expect(boatScene.boatsDrawn).toBe(1);
    expect(boatScene.changed[at]).toBe(0);
  });

  it('is drawn for the rescue with a boat and for no other, and none where there is none', () => {
    const bare = new Scene(LEVELS.filter((l) => l.id !== 'boat-rescue'));
    bare.dynamic(island);
    expect(bare.movers).not.toContain('boat');
    expect(bare.boatsDrawn).toBe(0);
    expect(new Scene().boatsDrawn).toBe(0);
  });
});

/** A made thing's corners, their colours as they are and not as they are told over the plain one, and how much light each gives out. */
const facts = (mesh: Mesh) => {
  const n = mesh.positions.length / 3;
  const each = mesh.surface!.length / n;
  const colors = Array.from(
    { length: n * 3 },
    (_, k) => mesh.surface![Math.floor(k / 3) * each + (k % 3)] * BASE[k % 3],
  );
  return { ...mesh, colors, glow: (v: number) => mesh.surface![v * each + 7] };
};

describe('what is left lying where a fire burnt', () => {
  const fireScene = new Scene();
  const groups = fireScene.dynamic(island);
  const patches = FIRES.flatMap((f) => f.patches);
  const at = (name: string) => fireScene.movers.indexOf(name);
  const strewn = () => fireScene.pools[at('burnt litter')];
  const hover = pose({ x: 0, y: 0, z: 40 });
  /** Each fire's patches as these say, written to the scene, with nothing going. */
  const show = (states: (fire: number, patch: number) => number, scene = fireScene) =>
    scene.write(hover, undefined, nothing, [], [], undefined, {
      fires: FIRES.map((f, i) => ({ states: Uint8Array.from(f.patches, (_, k) => states(i, k)) })),
    });
  const burningAll = () => show(() => PATCH.burning);
  /** How many pieces lie on patch `k`. */
  const lying = (k: number) =>
    Array.from({ length: LITTER.pieces }, (_, p) => k * LITTER.pieces + p).filter((o) => !noSize(strewn(), o)).length;

  it('is a pool sized once to every piece of every fire’s patches, the same pool whatever is written', () => {
    expect(patches).toHaveLength(60);
    expect(groups[at('burnt litter')].count).toBe(60 * LITTER.pieces);
    const before = strewn();
    burningAll();
    show(() => PATCH.out);
    show(() => PATCH.unburnt);
    expect(strewn()).toBe(before);
    const again = new Scene();
    again.dynamic(island);
    again.dynamic(island);
    expect(again.movers.filter((m) => m === 'burnt litter')).toHaveLength(1);
  });

  it('lies on the land where it is, lower than a skid clears, on a patch that burns or is out and on none that has not caught', () => {
    show((_, k) => [PATCH.burning, PATCH.out, PATCH.unburnt][k % 3]);
    patches.forEach((p, k) => {
      expect(lying(k), `patch ${k}`).toBe((k % 20) % 3 === 2 ? 0 : LITTER.pieces);
      for (let o = k * LITTER.pieces; o < (k + 1) * LITTER.pieces; o++) {
        const [x, y, z] = footOf(strewn(), o);
        expect(z).toBeCloseTo(island.terrain.heightAt(x, y), 3);
        expect(Math.hypot(x - p.x, y - p.y)).toBeLessThan(PATCH.half);
      }
    });
    const { hi } = boundsOf(cornersOf(litterMesh()));
    expect(hi[2]).toBeLessThan(LITTER.high + 0.06);
  });

  it('is burnt black, gives out no light, and is little to draw', () => {
    const { positions, indices, colors, glow } = facts(litterMesh());
    let sum = 0;
    for (let v = 0; v < positions.length / 3; v++) {
      expect(glow(v)).toBe(0);
      sum += brightness(colors[3 * v], colors[3 * v + 1], colors[3 * v + 2]);
    }
    expect(sum / (positions.length / 3)).toBeLessThan(0.05);
    expect(indices.length / 3).toBeLessThan(1000);
  });

  it('is written only when a patch changes state, and not at all when none is handed', () => {
    const changed = () => fireScene.changed[at('burnt litter')];
    burningAll();
    burningAll();
    expect(changed()).toBe(0);
    show((f, k) => (f === 1 && k === 3 ? PATCH.out : PATCH.burning));
    expect(changed()).toBe(1);
    show((f, k) => (f === 1 && k === 3 ? PATCH.out : PATCH.burning));
    expect(changed()).toBe(0);
    fireScene.write(hover);
    expect(changed()).toBe(0);
    // the first write, for a scene that has not seen any, is a write
    const fresh = new Scene();
    fresh.dynamic(island);
    show(() => PATCH.unburnt, fresh);
    expect(fresh.changed[fresh.movers.indexOf('burnt litter')]).toBe(1);
  });

  it('counts what is drawn, for the test API: the patches alight and the patches burnt', () => {
    const fresh = new Scene();
    fresh.dynamic(island);
    show((_, k) => [PATCH.burning, PATCH.out, PATCH.unburnt][k % 3], fresh);
    // twenty patches a fire: seven burning, seven burnt and six not yet lit in a fire, as k % 3 falls
    const of = (state: number) => FIRES.reduce((n, f) => n + f.patches.filter((_, k) => k % 3 === state).length, 0);
    expect(fresh.groundDrawn).toEqual({ burning: of(0), burnt: of(1) });
    expect(new Scene().groundDrawn).toEqual({ burning: 0, burnt: 0 });
  });

  it('is not drawn where there are no fires', () => {
    const bare = new Scene(LEVELS, COLLECTIBLES, PACKAGES, []);
    bare.dynamic(island);
    expect(bare.movers).not.toContain('burnt litter');
    expect(bare.laid.burnt).toBeUndefined();
    bare.write(hover);
  });
});

describe('the bucket', () => {
  const bucketScene = new Scene();
  const groups = bucketScene.dynamic(island);
  const at = (name: string) => bucketScene.movers.indexOf(name);
  const poolOf = (name: string) => bucketScene.pools[at(name)];
  const NAMES = ['bucket line', 'bucket', 'bucket water'];
  const heli = pose({ x: 100, y: -50, z: 60, yaw: 0.7 });
  const hang = (line: number = BUCKET.line, over: Partial<BucketPose> = {}): BucketPose => ({
    out: true,
    hung: true,
    full: false,
    line,
    bottom: heli.z - line - BUCKET.height,
    ...over,
  });
  const stowed = hang(0, { hung: false, bottom: heli.z });
  const show = (bucket: BucketPose, p = heli) =>
    bucketScene.write(p, undefined, nothing, [], [], undefined, { bucket });
  const changed = () => NAMES.map((name) => bucketScene.changed[at(name)]);

  it('is three single placements, sized once: a cable, an orange bucket and the water in it', () => {
    for (const name of NAMES) {
      expect(groups[at(name)].count).toBe(1);
      expect(poolOf(name)).toHaveLength(16);
    }
    const [r, g, b] = colourOf(groups[at('bucket')].mesh, ([, , z]) => z < BUCKET.height * 0.6 && z > 0.3);
    expect(r).toBeGreaterThan(1.8 * g);
    expect(r).toBeGreaterThan(3 * b);
  });

  it('is as big as it is told, stood on nought, with the wires over its mouth that it hangs by', () => {
    const { mesh } = groups[at('bucket')];
    const bag = boundsOf([...cornersOf(mesh)].filter((p) => p[2] < BUCKET.height));
    expect(bag.hi[0] - bag.lo[0]).toBeCloseTo(BUCKET.width, 0);
    expect(bag.lo[2]).toBeGreaterThan(-0.05);
    const { hi } = boundsOf(cornersOf(mesh));
    expect(hi[2]).toBeGreaterThan(BUCKET.height + 0.3);
    expect(hi[2]).toBeLessThan(BUCKET.height + 0.7);
  });

  it('hangs plumb under the helicopter’s cargo hook, the cable from there to where its wires meet, at its own size however long that is', () => {
    const wires = boundsOf(cornersOf(groups[at('bucket')].mesh)).hi[2];
    for (const line of [BUCKET.line, 2, 0.6]) {
      show(hang(line));
      const [cable, bucket] = [poolOf('bucket line'), poolOf('bucket')];
      for (const m of [cable, bucket]) expect([m[12], m[13]]).toEqual([expect.closeTo(100, 4), expect.closeTo(-50, 4)]);
      expect(bucket[14]).toBeCloseTo(heli.z - line - BUCKET.height, 4);
      for (const o of [0, 4, 8])
        expect(Math.hypot(bucket[o], bucket[o + 1], bucket[o + 2]), `the bucket on ${line}`).toBeCloseTo(1, 5);
      expect(cable[14]).toBeCloseTo(bucket[14] + wires, 1);
      expect(cable[14] + cable[10]).toBeCloseTo(heli.z + CARGO_HOOK.up, 4);
      expect(changed()).toEqual([1, 1, 1]);
    }
  });

  it('never has a cable of no length, however short its line', () => {
    for (let line = 0; line < 1; line += 0.01) {
      show(hang(line));
      const m = poolOf('bucket line');
      const axes = [0, 4, 8].map((o) => Math.hypot(m[o], m[o + 1], m[o + 2]));
      if (Math.max(...axes) > 0) expect(Math.min(...axes), `on ${line}`).toBeGreaterThan(1e-3);
      expect(bucketScene.bucketDrawn.line).toBeCloseTo(line, 6);
      expect(bucketScene.bucketDrawn.hung).toBe(true);
    }
  });

  it('shows water at its rim with the tank full, inside the bucket, and none when empty', () => {
    show(hang());
    expect(noSize(poolOf('bucket water'), 0)).toBe(true);
    show(hang(BUCKET.line, { full: true }));
    const { hi } = boundsOf(cornersOf(groups[at('bucket water')].mesh, poolOf('bucket water')));
    const rim = heli.z - BUCKET.line;
    expect(hi[2]).toBeLessThan(rim + 0.001);
    expect(hi[2]).toBeGreaterThan(rim - 0.25);
    const span = spanOf(groups[at('bucket water')].mesh);
    expect(span[0]).toBeLessThan(BUCKET.width);
    expect(span[0]).toBeGreaterThan(BUCKET.width * 0.8);
  });

  it('is stowed when it does not hang: written once to put it away and then not again', () => {
    show(hang());
    show(stowed);
    for (const name of NAMES) expect(noSize(poolOf(name), 0), name).toBe(true);
    expect(changed()).toEqual([1, 1, 1]);
    show(stowed);
    expect(changed()).toEqual([0, 0, 0]);
    bucketScene.write(heli);
    expect(changed()).toEqual([0, 0, 0]);
  });

  it('says what is drawn, for the test API: whether it hangs, how long its line is and whether it holds water', () => {
    show(hang(3, { full: true }));
    expect(bucketScene.bucketDrawn).toEqual({ hung: true, full: true, line: 3, lean: 0 });
    show(stowed);
    expect(bucketScene.bucketDrawn).toEqual({ hung: false, full: false, line: 0, lean: 0 });
    expect(new Scene().bucketDrawn).toEqual({ hung: false, full: false, line: 0, lean: 0 });
  });
});

describe('the burnt trees', () => {
  const burntScene = new Scene();
  const groups = burntScene.dynamic(island);
  const found = treesOnPatches(FIRES, { trees: island.trees, stride: TREE_STRIDE, count: island.treeCount });
  const patches = FIRES.flatMap((f) => f.patches);
  const at = (name: string) => burntScene.movers.indexOf(name);
  const poles = () => burntScene.pools[at('burnt trees')];
  const hover = pose({ x: 0, y: 0, z: 40 });
  /** The patch each tree on a patch stands on, and where its placement is among the kinds' pools. */
  const treeOn = new Map<number, number>();
  for (let p = 0; p < patches.length; p++)
    for (let k = found.first[p]; k < found.first[p + 1]; k++) treeOn.set(found.tree[k], p);
  /** The trees the wood is told to leave out, by a scene: the wood draws every other one, whole and where it stands. */
  const leftOut = (scene: Scene) => {
    const out = new Set<number>();
    const { forest } = scene;
    const hide = forest!.hide.bind(forest);
    forest!.hide = (tree, hidden) => {
      hide(tree, hidden);
      if (hidden) out.add(tree);
      else out.delete(tree);
    };
    return out;
  };
  const hidden = leftOut(burntScene);
  /** Each fire's patches as these say, written to the scene, with nothing going and, if told, the sway. */
  const show = (states: (patch: number) => number, sway?: Parameters<Scene['write']>[1], scene = burntScene) =>
    scene.write(hover, sway, nothing, [], [], undefined, {
      fires: FIRES.map((f, i) => ({ states: Uint8Array.from(f.patches, (_, k) => states(i * 20 + k)) })),
    });
  /** The poles drawn, by the tree they are of: a pole is at its tree's foot, so a pole is found by where it stands. */
  const poleOf = (t: number) => {
    const o = t * TREE_STRIDE;
    for (let k = 0; k < found.tree.length; k++) {
      const m = poles().subarray(k * 16, k * 16 + 16);
      if (m[10] !== 0 && m[12] === island.trees[o + 1] && m[13] === island.trees[o + 2]) return Array.from(m);
    }
    return undefined;
  };
  const drawnPoles = () => {
    let n = 0;
    for (let k = 0; k < found.tree.length; k++) if (poles()[k * 16 + 10] !== 0) n++;
    return n;
  };

  it('are one group of its own after what lies on the ground, a pool sized once to every tree on any patch', () => {
    expect(found.tree.length).toBeGreaterThan(60);
    expect(groups[at('burnt trees')].count).toBe(found.tree.length);
    expect(poles()).toHaveLength(found.tree.length * 16);
    expect(burntScene.movers.filter((m) => m === 'burnt trees')).toHaveLength(1);
    expect(at('burnt trees')).toBe(at('burnt litter') + 1);
    // written to or not, it is the same pool, of the same size
    const before = poles();
    show(() => PATCH.burning);
    show(() => PATCH.out);
    show(() => PATCH.unburnt);
    expect(poles()).toBe(before);
    expect(poles()).toHaveLength(found.tree.length * 16);
    const again = new Scene();
    again.dynamic(island);
    again.dynamic(island);
    expect(again.movers.filter((m) => m === 'burnt trees')).toHaveLength(1);
    expect(burntScene.burntDrawn).toEqual({ trees: 0, pool: found.tree.length });
  });

  it('is black and matte, paler with ash on one side, and never as pale as a dead tree', () => {
    const { positions, colors } = facts(charredTrunk());
    const sides = [0, 0];
    const counts = [0, 0];
    for (let v = 0; v < positions.length / 3; v++) {
      const pale = (colors[3 * v] + colors[3 * v + 1] + colors[3 * v + 2]) / 3;
      expect(pale).toBeLessThan(0.25);
      // the ash is by which way it faces, which on the pole itself is which side of it a corner is
      const z = positions[3 * v + 2];
      const side = positions[3 * v] - 3.1 * z > 0 ? 1 : 0;
      sides[side] += pale;
      counts[side]++;
    }
    const [dark, ashen] = sides.map((n, k) => n / counts[k]);
    expect(dark).toBeLessThan(0.05);
    expect(ashen).toBeGreaterThan(1.2 * dark);
  });

  it('is a pole of height one for the placement to size, about as thick near its top as at its foot, or it was a thorn', () => {
    const { positions, indices } = charredTrunk();
    const zs = Array.from(positions).filter((_, k) => k % 3 === 2);
    expect(Math.min(...zs)).toBeGreaterThan(-0.05);
    expect(Math.min(...zs)).toBeLessThan(0);
    expect(Math.max(...zs)).toBeCloseTo(1, 1);
    // the pole itself is what is laid first, a ring of nine corners at each of its levels: how high each is and how far across
    const across = Array.from({ length: 10 }, (_, ring) => {
      const of = Array.from({ length: 9 }, (_, k) => 9 * ring + k);
      const xs = of.map((v) => positions[3 * v]);
      return { z: of.reduce((n, v) => n + zs[v], 0) / 9, wide: Math.max(...xs) - Math.min(...xs) };
    });
    const at_ = (from: number, to: number) => {
      const of = across.filter((c) => c.z >= from && c.z <= to);
      expect(of.length).toBeGreaterThan(0);
      return of.reduce((n, c) => n + c.wide, 0) / of.length;
    };
    expect(at_(0.7, 0.8)).toBeGreaterThan(0.6 * at_(0.1, 0.3));
    expect(at_(0.7, 0.8)).toBeLessThan(at_(0.1, 0.3));
    expect(indices.length % 3).toBe(0);
    expect(indices.length / 3).toBeLessThan(900);
    expect(charredFork().indices.length / 3).toBeLessThan(700);
  });

  it('leans, and is hung with the stubs of its boughs, most of them drooping', () => {
    const { positions } = charredTrunk();
    let [out, top] = [0, 0];
    for (let v = 0; v < positions.length; v += 3) {
      const z = positions[v + 2];
      if (z > 0.99) top = Math.max(top, positions[v]);
      out = Math.max(out, Math.hypot(positions[v] - 3.1 * z, positions[v + 1]));
    }
    expect(top).toBeGreaterThan(2);
    expect(out).toBeGreaterThan(3);
  });

  it('forked, where it is of a broad tree more often than not, and has its limbs off the same pole, or they hung in the air', () => {
    const all = Array.from({ length: 2000 }, (_, t) => t);
    expect(all.filter((t) => forked(t, true)).length / all.length).toBeGreaterThan(0.7);
    expect(all.filter((t) => forked(t, false)).length / all.length).toBeLessThan(0.25);
    show(() => PATCH.burning);
    const forks = burntScene.pools[at('burnt forks')];
    let n = 0;
    for (let k = 0; k < found.tree.length; k++) {
      if (noSize(forks, k)) continue;
      n++;
      expect(Array.from(forks.subarray(k * 16, k * 16 + 16))).toEqual(
        Array.from(poles().subarray(k * 16, k * 16 + 16)),
      );
    }
    expect(n).toBeGreaterThan(5);
    expect(n).toBeLessThan(found.tree.length);
    show(() => PATCH.unburnt);
    for (let k = 0; k < found.tree.length; k++) expect(noSize(forks, k)).toBe(true);
  });

  it('is broken off in one tree in so many, at a height of its own that is the same every time', () => {
    const all = Array.from({ length: 3000 }, (_, t) => standing(t));
    const broken = all.filter((h) => h < 1);
    expect(broken.length / all.length).toBeGreaterThan(0.8 / BROKEN.oneIn);
    expect(broken.length / all.length).toBeLessThan(1.2 / BROKEN.oneIn);
    for (const h of broken) {
      expect(h).toBeGreaterThanOrEqual(BROKEN.from);
      expect(h).toBeLessThanOrEqual(BROKEN.to);
    }
    expect(Array.from({ length: 3000 }, (_, t) => standing(t))).toEqual(all);
  });

  it('stands every tree whole, and no pole, while no patch has caught', () => {
    show(() => PATCH.unburnt);
    expect(drawnPoles()).toBe(0);
    expect(hidden.size).toBe(0);
    expect(burntScene.burntDrawn.trees).toBe(0);
  });

  it('draws each tree on a burning patch as a pole its tree’s height, or as much as is left of it, and thinner than its trunk was, and the tree itself not at all', () => {
    show((p) => (p % 20 < 10 ? PATCH.burning : PATCH.unburnt));
    let burnt = 0;
    for (const [t, p] of treeOn) {
      const o = t * TREE_STRIDE;
      const kind = TREE_KINDS[island.trees[o]];
      if (p % 20 >= 10) {
        // a patch not caught: its trees stand as they were
        expect(hidden.has(t), `unburnt ${t}`).toBe(false);
        continue;
      }
      burnt++;
      expect(hidden.has(t), `tree ${t}`).toBe(true);
      const pole = poleOf(t)!;
      expect(pole, `pole of ${t}`).toBeDefined();
      const scale = island.trees[o + 5];
      expect(pole[10]).toBeCloseTo(TREE_SHAPE[kind].top * scale * standing(t), 4);
      const wide = Math.hypot(pole[0], pole[1]);
      // a radius, of a pole some tens of centimetres through: the bark is burnt off it and a good deal of the wood
      expect(wide).toBeLessThan(0.6 * TREE_SHAPE[kind].trunk * scale);
      expect(wide).toBeGreaterThan(0.05);
      expect(wide).toBeLessThan(0.7);
      expect(pole[14]).toBeCloseTo(island.trees[o + 3], 5);
    }
    expect(burnt).toBeGreaterThan(30);
    expect(drawnPoles()).toBe(burnt);
    expect(burntScene.burntDrawn).toEqual({ trees: burnt, pool: found.tree.length });
  });

  it('draws them just the same while a patch is out, and whole again once a patch is lit again at its start', () => {
    show(() => PATCH.out);
    expect(drawnPoles()).toBe(found.tree.length);
    for (const t of treeOn.keys()) expect(hidden.has(t)).toBe(true);
    // the fires relit at their start: the first patches burn, the rest are unburnt
    show((p) => (p % 20 < 10 ? PATCH.burning : PATCH.unburnt));
    for (const [t, p] of treeOn) expect(hidden.has(t), `tree ${t}`).toBe(p % 20 < 10);
    show(() => PATCH.unburnt);
    expect(drawnPoles()).toBe(0);
    expect(hidden.size).toBe(0);
  });

  it('is written only when a patch changes between whole and burnt, and the wood told of only that patch’s trees', () => {
    show(() => PATCH.burning);
    show(() => PATCH.burning);
    expect(burntScene.changed[at('burnt trees')]).toBe(0);
    // a patch that goes out is drawn no differently from one that burns, so nothing is written for it
    const patch = 3;
    show((p) => (p === patch ? PATCH.out : PATCH.burning));
    expect(burntScene.changed[at('burnt trees')]).toBe(0);
    show((p) => (p === patch ? PATCH.unburnt : PATCH.burning));
    expect(burntScene.changed[at('burnt trees')]).toBe(1);
    const its = Array.from(found.tree.subarray(found.first[patch], found.first[patch + 1]));
    expect(its.length).toBeGreaterThan(0);
    expect([...treeOn.keys()].filter((t) => !hidden.has(t)).sort()).toEqual([...its].sort());
    show((p) => (p === patch ? PATCH.unburnt : PATCH.burning));
    expect(burntScene.changed[at('burnt trees')]).toBe(0);
  });

  it('is left out of the wood through the sway: a burnt tree the wash is moving is not given back, and the poles do not move', () => {
    // the wash straight over a burning fire, in the wood that is round it: its trees are the ones the sway moves
    show(() => PATCH.burning);
    const fire = FIRES[0];
    const source = {
      x: fire.x,
      y: fire.y,
      z: island.ground.heightAt(fire.x, fire.y) + 4,
      rotorSpeed: HELICOPTER.rotorFull,
      thrust: 1,
    };
    const sway = islandSway();
    let t = 0;
    for (let f = 0; f < 120; f++) sway.step(DT, source, (t += DT));
    const moving = new Set<number>();
    for (let k = 0; k < sway.count; k++) moving.add(sway.tree[k]);
    // the sway is moving trees that are burnt, which is what this is for
    expect([...moving].filter((tree) => treeOn.has(tree)).length).toBeGreaterThan(5);
    const poleBefore = Array.from(poles());
    show(() => PATCH.burning, sway);
    expect(hidden.size).toBe(treeOn.size);
    // and the ones it lets go: flown away until it is still
    const away = { ...source, z: HELICOPTER.ceiling };
    for (let f = 0; f < 600 && sway.count > 0; f++) sway.step(DT, away, (t += DT));
    expect(sway.count).toBe(0);
    show(() => PATCH.burning, sway);
    expect(hidden.size).toBe(treeOn.size);
    expect(Array.from(poles())).toEqual(poleBefore);
  });

  it('draws none where there are no fires, and none where no tree stands on a patch', () => {
    const bare = new Scene(LEVELS, COLLECTIBLES, PACKAGES, []);
    bare.dynamic(island);
    expect(bare.movers).not.toContain('burnt trees');
    expect(bare.burntDrawn).toEqual({ trees: 0, pool: 0 });
    bare.write(hover);
    expect(new Scene().burntDrawn).toEqual({ trees: 0, pool: 0 });
  });
});

describe('what gives out light', () => {
  /** What a player finds by night, and the light it gave out over all of it in the game as it was: so much a square metre, in its colour, by so many metres of it. */
  const pale = brightness(...(linear(0xe4e2d8) as V3)) * 0.16;
  const [round, tube] = [Math.PI * 2 * (10 + RING.tube), Math.PI * 2 * RING.tube];
  const WAS: Record<string, number> = {
    rings: pale * round * tube,
    'ring next': brightness(...(linear(0xffc23a) as V3)) * 1.2 * round * tube,
    flags: pale * 3 * 2 * FLAG.square ** 2,
    packages: brightness(...(linear(0x5f7d96) as V3)) * 0.4 * (1.5 * 1.5 + 4 * 1.5 * 1.1) * 1.4 ** 2,
    collected: brightness(...(linear(0xf0b429) as V3)) * 0.45 * 4 * 6.8 * 2.2,
  };

  it('is what a player must find, and as much of it as there ever was', () => {
    for (const [name, was] of Object.entries(WAS)) expect(lightOf(name).light, name).toBeGreaterThan(was);
    // the ring wanted is far the brightest, so that it is never taken for one to come
    expect(lightOf('ring next').light).toBeGreaterThan(4 * lightOf('rings').light);
    // and what waits to be found by its flare, or by its colour, is seen by it from near as well
    for (const name of ['crate straps', 'crate panels', 'people', 'sailors', 'boat'])
      expect(lightOf(name).light, name).toBeGreaterThan(0);
  });

  it('is nothing else: not the parcel, the pads, the bridges, the towers, nor the land', () => {
    for (const name of ['crate', 'pads', ...TOWERS, 'bridge steel', 'bridge concrete', 'burnt litter', ...LAND])
      expect(lightOf(name).light, name).toBe(0);
  });
});

describe('the meshes', () => {
  const NAMES = [
    'pads',
    'pad tufts',
    ...TOWERS,
    ...SHUTTERS,
    'tower fittings',
    'tower lamps',
    'fallen rock 1',
    'fallen rock 2',
    'bridge steel',
    'bridge concrete',
    'crate',
    'crate straps',
    'crate panels',
    'sling',
    'rings',
    'ring next',
    'flags',
    'collected',
    'collected rails',
    'packages',
    'people',
    'people arms',
    'sailors',
    'winched',
    'winch',
    'winch hook',
    'boat',
    'bucket line',
    'bucket',
    'bucket water',
  ];

  it('are whole: every triangle’s corners there, every number finite, every normal long, and eight numbers of surface to a corner', () => {
    for (const name of NAMES) {
      const { positions, normals, indices, surface, uvs } = group(name).mesh;
      const n = positions.length / 3;
      expect(indices.length % 3, name).toBe(0);
      expect(indices.length, name).toBeGreaterThan(0);
      expect(
        indices.every((i) => i < n),
        name,
      ).toBe(true);
      expect(normals.length, name).toBe(positions.length);
      expect(surface!.length, name).toBe(8 * n);
      expect(uvs.length, name).toBe(2 * n);
      for (const list of [positions, normals, surface!, uvs]) expect(list.every(Number.isFinite), name).toBe(true);
      // and nothing over what a corner has room for, which the renderer would cut off: a colour of twice the group's, a glow of the whole of it
      const room = [2, 2, 2, 1, 1, 1, 2, 1];
      const most = room.map((_, k) => surface!.reduce((m, v, i) => (i % 8 === k ? Math.max(m, v) : m), 0));
      most.forEach((v, k) => expect(v, `${name} ${k}`).toBeLessThan(room[k] + 0.01));
      let least = Infinity;
      for (let k = 0; k < normals.length; k += 3)
        least = Math.min(least, Math.hypot(normals[k], normals[k + 1], normals[k + 2]));
      expect(least, name).toBeGreaterThan(0.1);
    }
  });

  it('are the same made twice, to the bit', () => {
    const again = new Scene();
    const still = again.static(island, ground, STRUCTURES);
    const moving = again.dynamic(island, undefined, bulbs);
    for (const name of NAMES) {
      const k = again.names.indexOf(name);
      const { mesh } = k >= 0 ? still[k] : moving[again.movers.indexOf(name)];
      expect(mesh, name).toEqual(group(name).mesh);
    }
  });

  it('are together no more triangles than the picture can spare', () => {
    const all = NAMES.reduce((sum, name) => sum + (group(name).mesh.indices.length / 3) * count(name), 0);
    // the whole island's, and every place in every pool taken: a view has a small part of it
    expect(all).toBeLessThan(400_000);
  });
});
