/**
 * What the page does when the graphics card goes from under it, as one does when its driver starts again, a laptop wakes or a phone wants its
 * memory back. Nothing can be drawn after that, and nothing throws: so the game is held where it is and the player told, where it once flew on
 * behind a picture that had stopped. And that everything the renderer makes that is changed on its way was met, by the name it has there.
 */
import { expect, test } from '@playwright/test';
import { start, watch } from './game';

declare global {
  interface Window {
    /** The browser's device, as it was given to the page. */
    lentDevice?: GPUDevice;
  }
}

test('a game whose graphics card is lost is held and says so, and begins again when it is asked to', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const adapters: { requestDevice: (this: GPUAdapter, asked?: GPUDeviceDescriptor) => Promise<GPUDevice> } =
      GPUAdapter.prototype;
    const ask = adapters.requestDevice;
    adapters.requestDevice = async function (asked) {
      return (window.lentDevice = await ask.call(this, asked));
    };
  });
  await start(page, { seed: 11 });
  const at = () =>
    page.evaluate(() => {
      const { x, y, z } = window.game!.state().helicopter;
      return [x, y, z];
    });
  await page.keyboard.down('Space');
  await expect.poll(() => page.evaluate(() => window.game!.state().helicopter.height)).toBeGreaterThan(3);
  await expect(page.locator('#again')).toBeHidden();
  await page.evaluate(() => window.lentDevice!.destroy());
  await expect(page.locator('#boot')).toContainText('graphics');
  const again = page.locator('#again');
  await expect(again).toBeVisible();
  // the key is still down, and it goes nowhere
  const held = await at();
  await page.waitForTimeout(500);
  expect(await at()).toEqual(held);
  await page.keyboard.up('Space');
  // a key held to climb as it happened has not pressed it, and it is over everything else there is on the page
  await expect(again).toBeVisible();
  await again.click();
  await expect.poll(() => page.evaluate(() => window.game?.ready ?? false), { timeout: 60_000 }).toBe(true);
  await expect(page.locator('#boot')).toHaveClass(/gone/);
});

test('all that is changed of the renderer on its way to the card is met there by name', async ({ page }) => {
  const problems = watch(page);
  await start(page, { seed: 11, paused: true });
  await page.evaluate(() => window.game!.step(2));
  expect(await page.evaluate(() => window.game!.state().picture.unmet)).toEqual([]);
  expect(problems).toEqual([]);
});
