/** The ground as what grows on it reads it: the very triangles that are drawn, the water where it is drawn, and room round everything a player has to find. */
import { describe, expect, it } from 'vitest';
import { theIsland } from '../src/arena';
import { BARE, keptBare } from '../src/cover-kept';
import { FAR, newSite } from '../src/cover-land';
import { LITTER } from '../src/props/burnt';
import { placed, spread, theGround } from './cover-ground';

const { land } = theGround();
const { terrain, bounds, seaLevel } = theIsland();

describe('the ground under the cover', () => {
  it('is as high and as steep as the triangle that is drawn there', () => {
    const s = newSite();
    for (let k = 0; k < 4000; k++) {
      const x = bounds.minX + spread(k, 0) * (bounds.maxX - bounds.minX) * 0.99,
        y = bounds.minY + spread(k, 1) * (bounds.maxY - bounds.minY) * 0.99;
      land.at(x, y, s);
      expect(s.z).toBeCloseTo(terrain.heightAt(x, y), 5);
      // a step the way it says is up goes up by what it says, on the same triangle or the next
      const e = 1e-3;
      const rise = (terrain.heightAt(x + e, y) - terrain.heightAt(x, y)) / e;
      if (Math.abs(rise + s.nx / s.nz) > 0.01) {
        const back = (terrain.heightAt(x, y) - terrain.heightAt(x - e, y)) / e;
        expect(Math.abs(back + s.nx / s.nz)).toBeLessThan(0.01);
      }
      expect(Math.hypot(s.nx, s.ny, s.nz)).toBeCloseTo(1, 6);
    }
  });

  it('says how deep the water is on both sides of the line it leaves off at', () => {
    const s = newSite();
    const s0 = { x: 0, y: 0 };
    let [wet, dry, shore] = [0, 0, 0];
    for (let k = 0; k < 60000; k++) {
      s0.x = bounds.minX + spread(k, 0) * 1500;
      s0.y = bounds.minY + spread(k, 1) * 1500;
      land.at(s0.x, s0.y, s);
      if (s.fresh === 0 && s.under > 0) wet++;
      if (s.fresh > 0 && s.fresh < 4 && s.under > -0.5 && s.under < 0) dry++;
      if (s.sea < 4 && Math.abs(s.under - (seaLevel - s.z)) < 1e-6) shore++;
      // a sheet of water goes on under its banks, and is over none of the ground there
      if (s.fresh > 9 && s.sea > 9) expect(land.waterAt(s0.x, s0.y) - s.z).toBeLessThan(0.02);
      if (s.fresh === FAR && s.sea === FAR) expect(s.under).toBe(-9);
    }
    expect(wet).toBeGreaterThan(100);
    expect(dry).toBeGreaterThan(50);
    expect(shore).toBeGreaterThan(300);
  });
});

describe('what is kept bare', () => {
  const kept = keptBare(placed);

  it('is every pad to past its rim, every package, person and flag, and every fire as far as its black ground is laid', () => {
    for (const { x, y, radius } of placed.pads)
      for (let a = 0; a < 6.28; a += 0.1)
        for (const r of [0, radius / 2, radius, radius + BARE.pad - 0.1])
          expect(land.isBare(x + Math.cos(a) * r, y + Math.sin(a) * r)).toBe(true);
    for (const [spots, round] of [
      [placed.packages, BARE.package],
      [placed.people, BARE.person],
      [placed.flags, BARE.flag],
      [placed.fires, BARE.fire],
    ] as const)
      for (const { x, y } of spots)
        for (let a = 0; a < 6.28; a += 0.1)
          for (let r = 0; r < round; r += 0.4)
            expect(land.isBare(x + Math.cos(a) * r, y + Math.sin(a) * r), `${x}, ${y}`).toBe(true);
    // the furthest anything a fire leaves may lie, by half the way across it
    expect(BARE.fire).toBeGreaterThanOrEqual(LITTER.out.to + LITTER.across / 2);
  });

  it('is the foot of every structure to its corners, whichever way it is turned', () => {
    expect(placed.blocks.length).toBeGreaterThan(10);
    for (const { x, y, yaw, length, width } of placed.blocks)
      for (const u of [-1, -0.5, 0, 0.5, 1])
        for (const v of [-1, 0, 1]) {
          const [a, b] = [(u * length) / 2, (v * width) / 2];
          const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
          expect(land.isBare(x + a * c - b * s, y + a * s + b * c)).toBe(true);
        }
  });

  it('is no more of the island than that', () => {
    let bare = 0;
    for (const b of land.bare) if (b === 1) bare++;
    const most = kept.reduce(
      (sum, { long, wide, round }) => sum + 2 * (long + round + 2) * (2 * (wide + round + 2)),
      0,
    );
    expect(bare * 1.5 * 1.5).toBeLessThan(most);
    expect(bare).toBeGreaterThan(500);
  });

  it('is kept clear of anything that would lean over it', () => {
    const { x, y, radius } = placed.pads[0];
    const past = radius + BARE.pad + 2.5;
    expect(land.crowds(x + past, y, 0.3)).toBe(false);
    expect(land.crowds(x + past, y, 3)).toBe(true);
  });
});
