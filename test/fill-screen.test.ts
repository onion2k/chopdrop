/**
 * Which way there is for the game to fill the screen, in each browser it may be opened in: asked for, where the browser allows a page that; added to
 * the home screen, on an iPhone, which does not; and none where it fills it already or where there is no help to give.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { wayToFill } from '../src/fill-screen';

const android = { allowed: true, installed: false, apple: false };

it('is asked for wherever a page may ask', () => {
  expect(wayToFill(android)).toBe('ask');
  // an iPad may
  expect(wayToFill({ ...android, apple: true })).toBe('ask');
});

it('is by the home screen on an iPhone, where a page may not', () => {
  expect(wayToFill({ allowed: false, installed: false, apple: true })).toBe('add');
});

it('is not offered where it was opened from the home screen and fills it already', () => {
  for (const allowed of [true, false])
    for (const apple of [true, false]) expect(wayToFill({ allowed, installed: true, apple })).toBe('none');
});

it('is not offered where there is none, as in a frame that is not let', () => {
  expect(wayToFill({ allowed: false, installed: false, apple: false })).toBe('none');
});

it('has its icons as big as the manifest says they are, one of them to be cut to any shape', () => {
  const at = join(import.meta.dirname, '../public');
  const manifest = JSON.parse(readFileSync(join(at, 'manifest.webmanifest'), 'utf8')) as {
    start_url: string;
    display: string;
    icons: { src: string; sizes: string; purpose?: string }[];
  };
  expect(manifest.display).toBe('fullscreen');
  // from where it is, so that it can be put in a folder of a site
  expect(manifest.start_url).toBe('./');
  for (const { src, sizes } of manifest.icons) {
    const png = readFileSync(join(at, src));
    expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, src).toBe(sizes);
  }
  expect(manifest.icons.map((i) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
  expect(manifest.icons.some((i) => i.purpose === 'maskable')).toBe(true);
});
