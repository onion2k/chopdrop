/**
 * The crate on a line in the page: hooked by hovering over it, with no landing; swinging behind the helicopter as it is flown off by key and through ahead
 * of it as it stops; set down in the wrong place and lifted again, still hooked; and let down onto the beach pad, where it unhooks itself and the level is
 * done. Given up and flown again from its start, by key, and the whole of it by touch on a phone. Stepped, never waited on.
 */
import { expect, test, type Page } from '@playwright/test';
import { LOAD } from '../src/load';
import { events, fingers, leverTravel, start, watch } from './game';

const state = (page: Page) => page.evaluate(() => window.game!.state());
const step = (page: Page, frames: number) => page.evaluate((n) => window.game!.step(n), frames);
const BEACH = 'down-to-the-beach';

/** So many frames flown with what is held; how far ahead of the helicopter the crate was in each, with the rules checked and the line measured as it goes. */
const flown = (page: Page, frames: number) =>
  page.evaluate((frames) => {
    const g = window.game!;
    return Array.from({ length: frames }, () => {
      g.step(1);
      const broken = g.invariants();
      if (broken.length) throw new Error(broken.join('\n'));
      const { load, helicopter: h } = g.state();
      return {
        ahead: (load.x - h.x) * Math.cos(h.yaw) + (load.y - h.y) * Math.sin(h.yaw),
        reach: load.reach,
        height: load.height,
      };
    });
  }, frames);

/** Put over the beach pad with what it has on its line. */
const overBeach = (page: Page, up = 9) =>
  page.evaluate((up) => {
    const g = window.game!;
    const pad = g.content().pads[5];
    g.teleport(pad.x, pad.y, up, pad.yaw);
    g.step(30);
  }, up);

test('hooked at the hover, flown off and stopped by key, put down in the wrong place, and let down onto the beach pad', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const problems = watch(page);
  await start(page, { seed: 11, paused: true, save: { best: {} } });
  await page.evaluate((id) => window.game!.play(id), BEACH);
  await step(page, 30);
  const loader = page.locator('#hud .loader');
  await expect(loader).toBeVisible();
  await expect(loader.locator('.what')).toHaveText('Hooking the crate');
  expect((await state(page)).load.hooked).toBe(false);
  await step(page, 40);
  let now = await state(page);
  expect([now.mission.level, now.load.hooked, now.load.resting, now.helicopter.landed]).toEqual([
    BEACH,
    true,
    true,
    false,
  ]);
  expect(await events(page)).toEqual([`started ${BEACH}`, 'loaded 8']);
  await expect(page.locator('#hud .goal')).toHaveText('Lower the crate onto the beach pad');
  await expect(page.locator('#hud .arrow')).toBeVisible();

  // up, until it hangs, and off: it trails, and swings through as she stops
  await page.keyboard.down('Space');
  await flown(page, 150);
  await page.keyboard.up('Space');
  await flown(page, 60);
  await page.keyboard.down('w');
  const off = await flown(page, 90);
  await page.keyboard.up('w');
  const stopping = await flown(page, 180);
  expect(Math.min(...off.map((f) => f.ahead))).toBeLessThan(-1.5);
  expect(Math.max(...stopping.map((f) => f.ahead))).toBeGreaterThan(1.2);
  for (const f of [...off, ...stopping]) {
    expect(f.reach).toBeLessThan(LOAD.line + 0.05);
    expect(f.height).toBeGreaterThanOrEqual(-1e-6);
  }

  // let down in the wrong place it stays on the line, and she does not land
  await page.evaluate(() => {
    const g = window.game!;
    const { home } = g.content();
    g.teleport(home.x, home.y, 10, home.yaw);
  });
  await page.keyboard.down('Shift');
  await flown(page, 200);
  await page.keyboard.up('Shift');
  now = await state(page);
  expect([now.load.hooked, now.load.resting, now.helicopter.landed, now.mission.next]).toEqual([true, true, false, 1]);
  await expect(loader).toBeHidden();
  await page.keyboard.down('Space');
  await flown(page, 150);
  await page.keyboard.up('Space');
  expect((await state(page)).load.resting).toBe(false);

  // and onto the pad it is wanted on
  await overBeach(page);
  await page.keyboard.down('Shift');
  await page.evaluate(() => {
    const g = window.game!;
    for (let k = 0; k < 300 && g.state().mission.loading === 0; k++) g.step(1);
    g.step(20);
  });
  await expect(loader.locator('.what')).toHaveText('Unhooking the crate');
  expect((await state(page)).mission.level).toBe(BEACH);
  await step(page, 60);
  await page.keyboard.up('Shift');
  now = await state(page);
  expect([now.mission.level, now.load.hooked]).toEqual([null, false]);
  const told = await events(page);
  expect(told[0]).toBe('delivered 5');
  expect(told[1]).toMatch(/^finished down-to-the-beach \d+\.\d\d best$/);
  await expect(page.locator('#hud .toast')).toBeVisible();
  // the crate is waiting on the hilltop again, and with nothing on the hook the helicopter can land
  await page.keyboard.down('Shift');
  await step(page, 120);
  await page.keyboard.up('Shift');
  expect((await state(page)).helicopter.landed).toBe(true);
  expect(problems).toEqual([]);
});

test('given up with the crate on the line, it is unhooked; and flown again by key, it waits to be hooked once more', async ({
  page,
}) => {
  const problems = watch(page);
  await start(page, { seed: 11, paused: true, save: { best: {} } });
  await page.evaluate((id) => window.game!.begin(id), BEACH);
  await step(page, 5);
  expect((await state(page)).load.hooked).toBe(true);
  // the bucket has no hook to hang from
  await page.keyboard.press('b');
  await step(page, 5);
  expect((await state(page)).bucket.out).toBe(false);
  await page.evaluate(() => window.game!.abandon());
  await step(page, 1);
  expect((await state(page)).load.hooked).toBe(false);
  await page.evaluate((id) => window.game!.begin(id), BEACH);
  await step(page, 30);
  await page.keyboard.press('r');
  await step(page, 1);
  const again = await state(page);
  expect([again.mission.level, again.load.hooked]).toEqual([null, false]);
  await expect(page.locator('#hud .goal')).toHaveText('Hover over the crate on the hilltop pad');
  await step(page, 70);
  expect((await state(page)).load.hooked).toBe(true);
  expect(problems).toEqual([]);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('hooked and let down onto the beach by the lever, the words in view', async ({ page }) => {
    const problems = watch(page);
    await start(page, { seed: 11, paused: true, save: { best: {} } });
    await page.evaluate((id) => window.game!.play(id), BEACH);
    await step(page, 70);
    expect((await state(page)).load.hooked).toBe(true);
    const goal = page.locator('#hud .goal');
    await expect(goal).toHaveText('Lower the crate onto the beach pad');
    const box = (await page.locator('#hud .bar').boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    const hand = await fingers(page);
    const travel = await leverTravel(page);
    // up, over to the beach, and down, all on the lever
    await hand.down(1, 350, 560);
    await hand.move(1, 350, 560 - travel / 2);
    await step(page, 120);
    expect((await state(page)).load.resting).toBe(false);
    await hand.move(1, 350, 560);
    await overBeach(page);
    await events(page);
    await hand.move(1, 350, 560 + travel / 3);
    await step(page, 300);
    await hand.up(1);
    expect((await events(page))[0]).toBe('delivered 5');
    expect((await state(page)).load.hooked).toBe(false);
    expect(problems).toEqual([]);
  });
});
