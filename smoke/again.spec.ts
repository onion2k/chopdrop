/**
 * A level flown again, and a new player shown where to begin, in the page: R puts the level going, or the last one flown,
 * back at its start; so do the button on the toast that tells its end and the panel's "Fly from its start"; and a player
 * with nothing in their save is shown the way to the first delivery, and one with anything in it is not. Worked by key,
 * by click and by tap, with the game paused and stepped.
 */
import { expect, test, type Page } from '@playwright/test';
import { events, finish, fingers, start, watch } from './game';

const state = (page: Page) => page.evaluate(() => window.game!.state());
const step = (page: Page, frames: number) => page.evaluate((n) => window.game!.step(n), frames);
const place = async (page: Page) => {
  const { x, y } = (await state(page)).helicopter;
  return [x, y];
};
/** Where the helicopter is put for a level, and then sent home, so that nothing is left of having asked. */
const startOf = async (page: Page, id: string) => {
  await page.evaluate((level) => window.game!.play(level), id);
  const at = await place(page);
  await page.evaluate(() => window.game!.home());
  return at;
};

test('R puts the level going back at its start, and flown on it begins again with its clock from nothing', async ({
  page,
}) => {
  const problems = watch(page);
  await start(page, { seed: 11, paused: true });
  const at = await startOf(page, 'ring-trial');
  const home = await place(page);
  // with nothing flown yet there is nothing to fly again
  await page.keyboard.press('r');
  expect(await place(page)).toEqual(home);

  await page.evaluate(() => {
    const g = window.game!;
    g.play('ring-trial');
    g.fly(1, 0, 0);
    g.step(300);
  });
  expect((await state(page)).mission.level).toBe('ring-trial');
  expect((await state(page)).mission.time).toBeGreaterThan(1);
  await events(page);
  // not behind the panel, which holds the game
  await page.keyboard.press('Escape');
  await page.keyboard.press('r');
  expect((await state(page)).mission.level).toBe('ring-trial');
  await page.keyboard.press('Escape');

  await page.keyboard.press('r');
  const s = await state(page);
  expect([s.helicopter.x, s.helicopter.y]).toEqual(at);
  expect([s.mission.level, s.guided, s.mission.time]).toEqual([null, 'ring-trial', 0]);
  expect(await events(page)).toEqual(['abandoned ring-trial']);
  await page.evaluate(() => window.game!.release());
  await step(page, 1);
  await expect(page.locator('#hud .goal')).toHaveText('To the start · Ring trial');
  // flown on by the key, it begins
  await page.keyboard.down('w');
  await step(page, 240);
  await page.keyboard.up('w');
  const again = await state(page);
  expect([again.mission.level, again.guided]).toEqual(['ring-trial', null]);
  expect(again.mission.time).toBeLessThan(4);
  expect(await page.evaluate(() => window.game!.invariants())).toEqual([]);
  expect(problems).toEqual([]);
});

test('the toast of a level done has a button to fly it again, put away once pressed or once another begins', async ({
  page,
}) => {
  const problems = watch(page);
  await start(page, { seed: 11, paused: true });
  const at = await startOf(page, 'first-delivery');
  await page.evaluate(() => window.game!.begin('first-delivery'));
  await finish(page);
  const toast = page.locator('#hud .toast');
  await expect(toast.locator('.again')).toHaveText(/^Fly it again/);
  await toast.locator('.again').click();
  expect(await place(page)).toEqual(at);
  expect((await state(page)).guided).toBe('first-delivery');
  // not left with the focus, or the Space that lifts the helicopter would press it
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  await step(page, 1);
  await expect(toast).toBeHidden();
  // stood on its pad, it loads and begins
  await step(page, 100);
  expect((await state(page)).mission.level).toBe('first-delivery');

  await finish(page);
  await expect(toast).toBeVisible();
  await page.evaluate(() => window.game!.begin('ring-trial'));
  await step(page, 1);
  await expect(toast, 'gone as another begins').toBeHidden();
  expect(problems).toEqual([]);
});

test('the panel puts the helicopter at the start of any level, and of the one going again', async ({ page }) => {
  const problems = watch(page);
  await start(page, { seed: 11, paused: true });
  const at = await startOf(page, 'up-the-valley');
  await page.keyboard.press('Escape');
  await page.locator('#panel .row').nth(4).locator('.fly').click();
  await expect(page.locator('#panel')).toBeHidden();
  expect(await place(page)).toEqual(at);
  expect((await state(page)).guided).toBe('up-the-valley');

  await page.evaluate(() => window.game!.begin('up-the-valley'));
  await page.evaluate(() => {
    window.game!.fly(1, 0, 1);
    window.game!.step(120);
  });
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel .row.going .fly')).toHaveText('Start again');
  await page.locator('#panel .row.going .fly').click();
  expect(await place(page)).toEqual(at);
  expect((await state(page)).mission.level).toBeNull();
  expect(problems).toEqual([]);
});

test('a new player is shown the way to the first delivery until it begins', async ({ page }) => {
  const problems = watch(page);
  await start(page, { seed: 11, paused: true, shown: true });
  await step(page, 1);
  expect((await state(page)).guided).toBe('first-delivery');
  await expect(page.locator('#hud .goal')).toHaveText('Land on the meadow pad');
  await expect(page.locator('#hud .arrow')).toBeVisible();
  await expect(page.locator('#hud .far')).toHaveText(/^\d+ m$/);
  const pad = await page.evaluate(() => window.game!.content().pads[4]);
  await page.evaluate((p) => {
    window.game!.teleport(p.x, p.y, 0, p.yaw);
    window.game!.step(100);
  }, pad);
  expect((await state(page)).mission.level).toBe('first-delivery');
  expect((await state(page)).guided).toBeNull();
  expect(problems).toEqual([]);
});

test('a player with anything in their save is shown nothing', async ({ page }) => {
  await start(page, { seed: 11, paused: true, shown: true, save: { best: {}, found: ['east-wood'] } });
  await step(page, 1);
  expect((await state(page)).guided).toBeNull();
  await expect(page.locator('#hud .hint')).toBeVisible();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('the way is shown in the room there is, and the toast has a button for a thumb that a tap presses', async ({
    page,
  }) => {
    const problems = watch(page);
    await start(page, { seed: 11, paused: true, shown: true });
    await step(page, 1);
    const bar = (await page.locator('#hud .bar').boundingBox())!;
    const corner = (await page.locator('#hud .to-levels').boundingBox())!;
    expect(corner.x + corner.width).toBeLessThanOrEqual(bar.x);
    expect(bar.x + bar.width).toBeLessThanOrEqual(390 - 14 - 44);

    const at = await startOf(page, 'first-delivery');
    await page.evaluate(() => window.game!.begin('first-delivery'));
    await finish(page);
    const button = page.locator('#hud .toast .again');
    const box = (await button.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    await expect(button.locator('.key'), 'a finger has no key').toBeHidden();
    const hand = await fingers(page);
    await hand.down(1, box.x + box.width / 2, box.y + box.height / 2);
    await hand.up(1);
    expect(await place(page)).toEqual(at);
    expect(problems).toEqual([]);
  });
});
