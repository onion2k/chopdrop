/**
 * The game filling a phone's screen: the button in the corner asks for it and gives it back, by a tap; an iPhone, whose browser lets no page have it,
 * is told how to put the game on its home screen, the game held while it reads; and there is no button where there is nothing for it to do.
 * What an iPhone's browser says of itself is stood in for here, since this one is Chromium: only a real one shows that its bars go.
 */
import { expect, test, type Page } from '@playwright/test';
import { start, watch } from './game';

const button = (page: Page) => page.locator('#hud .fill-screen');
const full = (page: Page) => page.evaluate(() => document.fullscreenElement !== null);
const time = (page: Page) => page.evaluate(() => window.game!.state().t);

/** The browser as an iPhone's is, opened from its home screen or not. */
const asPhone = (page: Page, standalone: boolean) =>
  page.addInitScript((standalone) => {
    Object.defineProperty(Document.prototype, 'fullscreenEnabled', { get: () => false });
    Object.defineProperty(Navigator.prototype, 'standalone', { get: () => standalone });
  }, standalone);

for (const [name, viewport] of [
  ['upright', { width: 390, height: 844 }],
  ['sideways', { width: 844, height: 390 }],
] as const)
  test.describe(`on a phone, ${name}`, () => {
    test.use({ viewport, hasTouch: true, isMobile: true });

    test('a tap fills the screen and another gives it back, the game flown on all the while', async ({ page }) => {
      const problems = watch(page);
      await start(page);
      await expect(button(page)).toHaveAttribute('aria-label', 'Fill the screen');
      const box = (await button(page).boundingBox())!;
      expect(Math.min(box.width, box.height), 'a thumb wide').toBeGreaterThanOrEqual(44);
      await button(page).tap();
      await expect.poll(() => full(page)).toBe(true);
      await expect(button(page)).toHaveAttribute('aria-label', 'Leave the full screen');
      const t = await time(page);
      await expect.poll(() => time(page)).toBeGreaterThan(t);
      // it is not left to be pressed again by a key
      expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
      await button(page).tap();
      await expect.poll(() => full(page)).toBe(false);
      await expect(button(page)).toHaveAttribute('aria-label', 'Fill the screen');
      expect(problems).toEqual([]);
    });

    test('left by the phone’s own way out, the button says so', async ({ page }) => {
      await start(page);
      await button(page).tap();
      await expect.poll(() => full(page)).toBe(true);
      await page.evaluate(() => document.exitFullscreen());
      await expect(button(page)).toHaveAttribute('aria-label', 'Fill the screen');
    });

    test('an iPhone is told how, all of it on the screen, and the game waits', async ({ page }) => {
      const problems = watch(page);
      await asPhone(page, false);
      await start(page);
      await button(page).tap();
      const told = page.getByRole('dialog');
      await expect(told).toContainText('Add to Home Screen');
      const box = (await told.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
      const t = await time(page);
      await page.waitForTimeout(300);
      expect(await time(page), 'held').toBe(t);
      await told.getByRole('button').tap();
      await expect(told).toBeHidden();
      await expect.poll(() => time(page)).toBeGreaterThan(t);
      expect(problems).toEqual([]);
    });

    test('opened from the home screen there is no button', async ({ page }) => {
      await asPhone(page, true);
      await start(page);
      await expect(page.locator('#hud .to-levels')).toBeVisible();
      await expect(button(page)).toBeHidden();
    });
  });

test('flown by the keys there is no button', async ({ page }) => {
  await start(page);
  await expect(page.locator('#hud .to-levels')).toBeVisible();
  await expect(button(page)).toBeHidden();
});

test('it can be put on a home screen: its name, its icons and its colours are there', async ({ page }) => {
  await page.goto('/?free=1');
  const found = await page.evaluate(async () => {
    const link = document.querySelector<HTMLLinkElement>('link[rel=manifest]')!;
    const manifest = (await (await fetch(link.href)).json()) as { short_name: string; icons: { src: string }[] };
    const icons = [
      ...manifest.icons.map((i) => new URL(i.src, link.href).href),
      document.querySelector<HTMLLinkElement>('link[rel=apple-touch-icon]')!.href,
    ];
    const types = await Promise.all(icons.map(async (src) => (await fetch(src)).headers.get('content-type')));
    return { name: manifest.short_name, types };
  });
  expect(found.name).toBe('Chopdrop');
  expect(found.types).toEqual(Array(4).fill('image/png'));
});
