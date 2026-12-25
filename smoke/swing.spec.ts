/**
 * What gives and swings, in the page: the bucket behind the helicopter as it is flown off, through ahead of it as it stops and still in the water; the
 * skids as it lands and lifts off; the hover; and all of it held while the game is behind the panel, and stiller for a player who wants less motion.
 */
import { expect, test, type Page } from '@playwright/test';
import { start, watch } from './game';
import { WEST } from './fire';

const state = (page: Page) => page.evaluate(() => window.game!.state());

/** Flown by the key down for so many drawn frames; how far ahead of the skids the bucket's foot was drawn in each, by the way the helicopter faces, and all else that is seen to move. */
const flown = (page: Page, frames: number) =>
  page.evaluate((frames) => {
    const g = window.game!;
    return Array.from({ length: frames }, () => {
      g.stepDrawn(1);
      const { bucket, helicopter: h, stance } = g.state();
      const ahead = bucket.foot.x * Math.cos(h.yaw) + bucket.foot.y * Math.sin(h.yaw);
      return { ahead, lean: bucket.lean, ...stance, landed: h.landed, z: h.z };
    });
  }, frames);

test('the bucket trails as the helicopter is flown off by key, swings through as it stops, and is still in the water', async ({
  page,
}) => {
  const problems = watch(page);
  await start(page, { seed: 11, paused: true, save: { best: {} } });
  await page.evaluate(() => {
    const g = window.game!;
    const { home } = g.content();
    g.teleport(home.x, home.y, 90, home.yaw);
    g.step(60);
  });
  await page.keyboard.press('b');
  const still = await flown(page, 30);
  expect(Math.max(...still.map((f) => f.lean))).toBeLessThan(0.03);
  await page.keyboard.down('w');
  const off = await flown(page, 150);
  expect(Math.min(...off.map((f) => f.ahead))).toBeLessThan(-1.2);
  await page.keyboard.up('w');
  const stopping = await flown(page, 240);
  expect(Math.max(...stopping.map((f) => f.ahead))).toBeGreaterThan(1.2);
  expect(Math.max(...[...off, ...stopping].map((f) => f.lean))).toBeLessThan(Math.PI / 4 + 1e-6);

  await page.evaluate((id) => window.game!.play(id), WEST.id);
  await page.evaluate(() => window.game!.bucket(true));
  await flown(page, 60);
  const now = await state(page);
  expect(now.helicopter.overWater).toBe(true);
  expect(now.bucket.lean).toBeLessThan(0.03);
  expect(now.water.rings).toBeGreaterThan(0);
  expect(problems).toEqual([]);
});

test('its skids give as it lands and are drawn out as it lifts off, and it stands on them as ever between', async ({
  page,
}) => {
  const problems = watch(page);
  await start(page, { seed: 11, paused: true, save: { best: {} } });
  await flown(page, 5);
  expect((await state(page)).stance).toEqual({ up: 0, pitch: 0, roll: 0, lift: 0 });
  await page.keyboard.down('Space');
  const up = await flown(page, 90);
  await page.keyboard.up('Space');
  expect(up.filter((f) => f.landed).at(-1)!.lift).toBeGreaterThan(0.01);
  expect(up.at(-1)!).toMatchObject({ landed: false });
  await page.keyboard.down('Shift');
  const down = await flown(page, 240);
  await page.keyboard.up('Shift');
  const at = down.findIndex((f) => f.landed);
  expect(at).toBeGreaterThan(0);
  const [before, after] = [down[at - 1].lift, Math.min(...down.slice(at, at + 40).map((f) => f.lift))];
  expect(before - after).toBeGreaterThan(0.03);
  expect((await flown(page, 200)).at(-1)!.lift).toBeCloseTo(0, 3);
  expect(problems).toEqual([]);
});

test('a hover is seen to breathe while its height is held, is held behind the panel, and is still with less motion asked for', async ({
  page,
}) => {
  const problems = watch(page);
  await start(page, { seed: 11, paused: true, save: { best: {} } });
  await page.evaluate(() => {
    const g = window.game!;
    const { home } = g.content();
    g.teleport(home.x, home.y, 40, home.yaw);
    g.bucket(true);
  });
  const frames = await flown(page, 420);
  expect(new Set(frames.map((f) => f.z)).size).toBe(1);
  const ups = frames.map((f) => f.up);
  expect(Math.max(...ups) - Math.min(...ups)).toBeGreaterThan(0.05);
  expect(Math.max(...ups.map(Math.abs))).toBeLessThanOrEqual(0.06);

  await page.evaluate(() => window.game!.resume());
  await page.keyboard.press('Escape');
  const seen = async () => {
    const { stance, bucket } = await state(page);
    return { stance, bucket };
  };
  await expect.poll(async () => (await state(page)).screen).toBe('panel');
  const held = await seen();
  await page.waitForTimeout(400);
  expect(await seen()).toEqual(held);
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.game!.pause());

  await page.emulateMedia({ reducedMotion: 'reduce' });
  // the page is told of it with its next frame
  await page.evaluate(() => new Promise((next) => requestAnimationFrame(() => requestAnimationFrame(next))));
  for (const f of await flown(page, 60)) expect([f.up, f.pitch, f.roll]).toEqual([0, 0, 0]);
  expect(problems).toEqual([]);
});
