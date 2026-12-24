/** The trees as they are built: the same tree at every detail, as big as the game has it, and with nothing of one left out where it is wanted. */
import { describe, expect, it } from 'vitest';
import { TREE_KINDS, TREE_SHAPE } from '../src/arena';
import { DEAD_VARIANT, treeModels } from '../src/trees/models';
import { VARIANTS } from '../src/trees/atlas';
import { COMING, FALLS, SHARES, WHOLE_TO, drawnIn, grownAt, partFor, partsOf, shareAt } from '../src/trees/distances';
import { WIDE } from '../src/trees/forest';
import { DETAILS, LEAVES, SHADE, STICKS, WOOD } from '../src/trees/leaves';
import { OFFSET_MOST, OFFSET_STEP, packOffset, packSelf, packWay, stepped, type V3 } from '../src/trees/packed';

const models = treeModels(TREE_KINDS);
/** What the shader reads of a corner, read as it reads it. */
const order = (told: number) => (told & 1023) / 1023;
const offsetOf = (told: number): V3 =>
  [told & 255, (told >> 8) & 255, told >> 16].map((c) => (c - 127) * OFFSET_STEP) as V3;
function wayOf(told: number): V3 {
  const [u, v] = [(told & 4095) / 2047.5 - 1, (told >> 12) / 2047.5 - 1];
  const z = 1 - Math.abs(u) - Math.abs(v);
  const fold = Math.max(-z, 0);
  const at: V3 = [u + (u >= 0 ? -fold : fold), v + (v >= 0 ? -fold : fold), z];
  const long = Math.hypot(...at);
  return at.map((c) => c / long) as V3;
}
/** How big a card is of its own size, where that is the share left: what `trSize` works out. */
const sizeOf = (rank: number, share: number) =>
  rank === 0 ? 1 : grownAt(share) * Math.max(0, Math.min(1, (share - rank) / (share * COMING)));
const DISTANCES = [5, 24, WHOLE_TO, WHOLE_TO + 1, 46, 60, 75, 90, 110, 130, 180, 260, 400, 900, 2000];

describe('what a corner of a leaf’s card says of itself', () => {
  it('is read again as it was said, to a hair', () => {
    for (let k = 0; k < 400; k++) {
      const [a, z] = [k * 2.39996, 1 - (2 * (k + 0.5)) / 400];
      const s = Math.sqrt(1 - z * z);
      const n: V3 = [s * Math.cos(a), s * Math.sin(a), z];
      const back = wayOf(packWay(n));
      expect(n[0] * back[0] + n[1] * back[1] + n[2] * back[2]).toBeGreaterThan(0.99999);
      const o = stepped([n[0] * 2.4, n[1] * 0.7, n[2] * 1.6]);
      offsetOf(packOffset(o)).forEach((c, q) => expect(c).toBeCloseTo(o[q], 9));
    }
    const told = packSelf(0.25, 0.6, 0.5, true);
    expect([order(told), ((told >> 10) & 255) / 255, ((told >> 18) & 31) / 31, told >> 23]).toEqual([
      expect.closeTo(0.25, 2),
      expect.closeTo(0.6, 2),
      expect.closeTo(0.5, 1),
      1,
    ]);
  });

  it('is a whole number a single float holds to the last bit, at the most there is of each', () => {
    const most = OFFSET_MOST + 9;
    for (const told of [packWay([1, 1, 1]), packOffset([most, most, most]), packSelf(1, 1, 1, true)]) {
      expect(Number.isInteger(told)).toBe(true);
      expect(Math.fround(told)).toBe(told);
      expect(told).toBeLessThan(2 ** 24);
    }
  });
});

describe('how much of a tree is drawn', () => {
  it('is all of it near by, less the farther off it is, never under the least, and never by a step', () => {
    expect(shareAt(WHOLE_TO, 0.1)).toBe(1);
    let last = 1;
    for (let far = WHOLE_TO; far < 3000; far += 0.25) {
      const share = shareAt(far, 0.1);
      expect(share).toBeLessThanOrEqual(last);
      expect(last - share).toBeLessThan(0.01);
      expect(share).toBeGreaterThanOrEqual(0.1);
      last = share;
    }
    expect(last).toBe(0.1);
    expect(FALLS).toBeGreaterThan(0);
  });

  it('is drawn from the smallest of the meshes with every card that has begun to come', () => {
    for (const { least } of models) {
      const parts = partsOf(least);
      expect(parts[0]).toBe(1);
      for (let far = 1; far < 2000; far += 1) {
        const share = shareAt(far, least);
        const k = partFor(share, parts);
        expect(parts[k]).toBeGreaterThanOrEqual(share);
        if (k + 1 < parts.length && parts[k + 1] < parts[k]) expect(parts[k + 1]).toBeLessThan(share);
      }
    }
  });
});

describe('every tree', () => {
  it('is one of its kind’s variants, named by both, and there is no other', () => {
    expect(models.map((m) => TREE_KINDS[m.kind])).toEqual(
      TREE_KINDS.flatMap((kind) => Array.from({ length: VARIANTS[kind] }, () => kind)),
    );
    expect(new Set(models.map((m) => m.name)).size).toBe(models.length);
    expect(models.filter((m) => m.name.startsWith('dead'))).toHaveLength(Object.keys(DEAD_VARIANT).length);
  });

  it('is the same built twice', () => {
    const again = treeModels(TREE_KINDS);
    models.forEach((m, k) => {
      m.meshes.forEach((mesh, d) => {
        expect(again[k].meshes[d].positions).toEqual(mesh.positions);
        expect(again[k].meshes[d].indices).toEqual(mesh.indices);
      });
    });
  });

  it('has something to be seen of it at every distance, and something to cast its shadow', () => {
    for (const { name, meshes } of models) {
      for (const detail of [...LEAVES, SHADE])
        expect(meshes[detail].indices.length, `${name} ${detail}`).toBeGreaterThan(0);
      if (name.startsWith('bush')) continue;
      for (const detail of [WOOD, STICKS])
        expect(meshes[detail].indices.length, `${name} ${detail}`).toBeGreaterThan(0);
    }
  });

  it('has in each of its fewer leaves the first of all of them and no other, each where it was', () => {
    const cards = (m: (typeof models)[number], detail: number) => {
      const { normals, positions } = m.meshes[detail];
      const out = new Map<number, Set<string>>();
      for (let k = 0; k < normals.length; k += 3) {
        const rank = normals[k + 2] & 1023;
        const o = offsetOf(normals[k + 1]);
        const pivot = o.map((c, q) => (positions[k + q] - c).toFixed(2)).join();
        if (!out.has(rank)) out.set(rank, new Set());
        out.get(rank)!.add(pivot);
      }
      return out;
    };
    for (const m of models) {
      const parts = partsOf(m.least);
      const all = cards(m, LEAVES[0]);
      parts.forEach((part, p) => {
        const some = cards(m, LEAVES[p]);
        for (const rank of all.keys()) {
          if (rank / 1023 < part - 0.001) expect(some.has(rank), `${m.name}, ${rank} of ${part}`).toBe(true);
          if (rank / 1023 > part + 0.001) expect(some.has(rank), `${m.name}, ${rank} of ${part}`).toBe(false);
        }
      });
    }
  });

  it('is as big as the game has it, however far off: no more than a metre outside that, nor much smaller', () => {
    for (const { name, kind, meshes, least, middle, inward } of models) {
      const size = TREE_SHAPE[TREE_KINDS[kind]];
      const dead = name.startsWith('dead');
      for (const far of DISTANCES) {
        const share = shareAt(far, least);
        const { positions, normals } = meshes[LEAVES[partFor(share, partsOf(least))]];
        let [top, out] = [0, 0];
        for (let k = 0; k < positions.length; k += 3) {
          const grown = sizeOf(order(normals[k + 2]), share);
          const drawn = drawnIn(share, inward);
          const at = offsetOf(normals[k + 1]).map((c, q) => {
            const pivot = positions[k + q] - c - (q === 2 ? middle : 0);
            return (q === 2 ? middle : 0) + pivot * drawn + c * grown;
          });
          top = Math.max(top, at[2]);
          out = Math.max(out, Math.hypot(at[0], at[1]));
        }
        expect(top, `${name}’s top at ${far} m`).toBeLessThan(size.top + 0.5);
        expect(out * WIDE[1], `${name}’s reach at ${far} m`).toBeLessThan(size.radius + 1);
        if (dead) continue;
        expect(top, `${name}’s top at ${far} m`).toBeGreaterThan(size.top * 0.8);
        expect(out * WIDE[1], `${name}’s reach at ${far} m`).toBeGreaterThan(size.radius * 0.75);
      }
    }
  });

  it('has no tuft of leaves in the air by itself, over it or beside it, as its cards come and go', () => {
    // near by there may be a sprig with a hand of sky about it; from where its cards go one by one, there is none
    for (const { name, meshes, least, middle, inward } of models.filter((m) => m.inward > 0)) {
      for (let far = 80; far < 400; far += 12) {
        const share = shareAt(far, least);
        const { positions, normals } = meshes[LEAVES[partFor(share, partsOf(least))]];
        // each card that is there: where its middle is drawn, and how far its leaves go from that
        const cards = new Map<number, { at: V3; reach: number }>();
        for (let k = 0; k < positions.length; k += 3) {
          const rank = normals[k + 2] & 1023;
          const size = sizeOf(rank / 1023, share);
          if (size < 0.03) continue;
          const o = offsetOf(normals[k + 1]);
          const reach = 0.6 * Math.hypot(...o) * size;
          const mine = cards.get(rank);
          if (mine) mine.reach = Math.max(mine.reach, reach);
          else {
            const at = o.map((c, q) => (positions[k + q] - c - (q === 2 ? middle : 0)) * drawnIn(share, inward)) as V3;
            cards.set(rank, { at, reach });
          }
        }
        for (const a of cards.values()) {
          let sky = Infinity;
          for (const b of cards.values())
            if (b !== a) sky = Math.min(sky, Math.hypot(...a.at.map((c, q) => c - b.at[q])) - a.reach - b.reach);
          expect(sky, `${name} at ${far} m`).toBeLessThan(0.3);
        }
      }
    }
    // and the shader draws a crown in by how many are left, and not each card by how much of it is there
    expect(SHARES).toContain('fn trDrawnIn(share: f32, inward: f32)');
  });

  it('is built with fewer and fewer triangles, and few enough at the last', () => {
    for (const { name, meshes } of models) {
      const count = DETAILS.map((d) => meshes[d].indices.length / 3);
      expect(count[STICKS], name).toBeLessThanOrEqual(count[WOOD]);
      LEAVES.slice(1).forEach((d, k) => expect(count[d], name).toBeLessThanOrEqual(count[LEAVES[k]]));
      expect(count[STICKS] + count[LEAVES[4]], `${name} far off`).toBeLessThan(600);
      expect(count[WOOD] + count[LEAVES[0]], `${name} near by`).toBeLessThan(4000);
    }
  });

  it('that is dead has bare twigs at the ends of its limbs, and no two limbs the same', () => {
    for (const { name, meshes } of models.filter((m) => m.name.startsWith('dead'))) {
      const { uvs, indices } = meshes[LEAVES[0]];
      expect(indices.length, name).toBeGreaterThan(20 * 3);
      // painted as wood is, and not as leaves are
      for (let k = 1; k < uvs.length; k += 2) expect(uvs[k], name).toBeGreaterThanOrEqual(16);
    }
  });
});
