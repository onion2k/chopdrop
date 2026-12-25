/**
 * How fine the picture is, on a phone and as the player would have it: every step of a phone's ladder drawn, stepped down by itself where the
 * phone cannot keep up and never where the player has chosen, and the choice worked in the panel by key and by tap, and there on coming back.
 */
import { expect, test, type Page } from '@playwright/test';
import { PHONE_RUNGS, RUNGS, pixelsFor, shareFor } from '../src/quality';
import { SAVE_KEY, ready, start, watch } from './game';

const picture = (page: Page) => page.evaluate(() => window.game!.state().picture);
const kept = (page: Page) =>
  page.evaluate((key) => (JSON.parse(localStorage.getItem(key) ?? '{}') as { picture?: string }).picture, SAVE_KEY);
const select = (page: Page) => page.getByLabel('Picture');

/** A machine too slow for the game: held up for a fifteenth of a second as each frame is handed over. */
const slowed = (page: Page) =>
  page.addInitScript(() => {
    const queue = GPUQueue.prototype;
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const { submit } = queue;
    queue.submit = function (buffers) {
      if (window.game?.ready) for (const from = performance.now(); performance.now() - from < 65;);
      submit.call(this, buffers);
    };
  });

test('is chosen in the panel by key alone, held, and there on coming back', async ({ page }) => {
  const problems = watch(page);
  await start(page, { seed: 11 });
  await page.keyboard.press('Escape');
  await expect(select(page)).toHaveValue('auto');
  await expect(page.locator('#pictureNow')).toHaveText('As sharp as it goes, unless flying gets slow');
  await select(page).focus();
  // by its first letters, which are the game's keys as well: S is held to brake
  await page.keyboard.press('s');
  await page.keyboard.press('m');
  await expect(select(page)).toHaveValue('smooth');
  await expect(page.locator('#pictureNow')).toContainText('Always');
  expect(await picture(page)).toMatchObject({ rung: RUNGS.length - 1, unmet: [] });
  expect(await kept(page)).toBe('smooth');
  // and what is drawn is really less: fewer pixels each way for a point of the screen
  expect((await picture(page)).share).toBeCloseTo(shareFor(RUNGS[RUNGS.length - 1], 1), 9);
  // the arrows and Space, which work it, are kept from the page while flying
  for (const key of ['ArrowDown', ' '])
    expect(
      await select(page).evaluate(
        (el, key) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })),
        key,
      ),
      `"${key}" is left to it`,
    ).toBe(true);
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => window.game!.state().screen)).toBe('flying');
  expect(await page.evaluate(() => window.game!.state().input.controls), 'and none of it flew').toMatchObject({
    forward: 0,
  });
  await page.reload();
  await ready(page);
  expect((await picture(page)).rung).toBe(RUNGS.length - 1);
  await page.keyboard.press('Escape');
  await expect(select(page)).toHaveValue('smooth');
  await select(page).selectOption('auto');
  expect((await picture(page)).rung, 'from the top again').toBe(0);
  expect(problems).toEqual([]);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });

  for (const [k, rung] of PHONE_RUNGS.entries())
    test(`is drawn on step ${k}, by day and by night, with nothing wrong`, async ({ page }) => {
      const problems = watch(page);
      await page.goto(`/?seed=11&paused=1&rung=${k}`);
      await ready(page);
      for (const hour of [23, 12])
        await page.evaluate((h) => {
          window.game!.hour(h);
          window.game!.step(30);
        }, hour);
      const pixels = pixelsFor(rung, 3);
      expect(await picture(page)).toMatchObject({
        rung: k,
        width: 390 * pixels,
        height: 844 * pixels,
        share: shareFor(rung, 3),
        unmet: [],
      });
      expect(await page.evaluate(() => window.game!.state().water.ripples)).toBe(rung.ripples);
      expect(problems).toEqual([]);
    });

  test('is chosen by tap, the choice whole on the screen and a thumb high', async ({ page }) => {
    const problems = watch(page);
    await start(page, { seed: 11 });
    await page.getByRole('button', { name: /levels/i }).tap();
    const box = (await select(page).boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    await select(page).selectOption('balanced');
    expect((await picture(page)).rung).toBe(2);
    expect(await kept(page)).toBe('balanced');
    expect(problems).toEqual([]);
  });

  test('is turned down by itself on a phone too slow for it, says so, and is left alone once the player has chosen', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await slowed(page);
    await start(page, { seed: 11 });
    const last = PHONE_RUNGS.length - 1;
    await expect.poll(async () => (await picture(page)).rung, { timeout: 45_000 }).toBe(last);
    await page.getByRole('button', { name: /levels/i }).tap();
    await expect(page.locator('#pictureNow')).toHaveText(`Turned down ${last} of ${last} steps, to keep flying smooth`);
    await select(page).selectOption('sharp');
    expect((await picture(page)).rung).toBe(0);
    await page.waitForTimeout(8000);
    expect((await picture(page)).rung, 'held, however slow').toBe(0);
  });
});
