/** Stepping the picture down on a slow machine: a rung at a time, for frames that are slow and stay slow, and never back up by itself. */
import { describe, expect, it } from 'vitest';
import { FULL_ECONOMY } from 'artshape-render/game/renderer';
import { FRAME_BUDGET_MS, Governor, PHONE_RUNGS, RUNGS, ladderFor, pixelsFor, shareFor } from '../src/quality';

/**
 * Frames `gap` apart, `n` of them, into the governor, each of which cost `work` to draw and have the GPU finish (as
 * long as the gap unless said); how many times it stepped.
 */
function feed(g: Governor, gap: number, n: number, work = gap) {
  let stepped = 0;
  for (let i = 0; i < n; i++) if (g.frame(gap, work)) stepped++;
  return stepped;
}

describe('the quality ladder', () => {
  it('has rungs that only ever take things away: the pixels drawn, then the lamps, the fine ripples and half of what covers the ground, then the shadows', () => {
    /** How much of each thing a rung has. */
    const has = RUNGS.map(({ economy: e, pixels, drawn, ripples, cover }) => [
      drawn,
      e.points ? 1 : 0,
      ripples ? 1 : 0,
      cover,
      e.shadows ? 1 : 0,
      pixels,
    ]);
    expect(has[0]).toEqual([1.08, 1, 1, 1, 1, 1.5]);
    // the first step is taken in pixels alone, and what each rung after it takes is of a kind the ones before it left
    expect(has[1].slice(1)).toEqual(has[0].slice(1));
    // each draws fewer of the drops, and the last still enough to be rain
    expect(RUNGS.map((r) => r.rain)).toEqual([1, 0.75, 0.5, 0.3]);
    // the fine ripples go on the rung the lamps' light does
    expect(RUNGS.map((r) => r.ripples)).toEqual([true, true, false, false]);
    expect(RUNGS.map((r) => r.economy.points)).toEqual([true, true, false, false]);
    for (let r = 1; r < has.length; r++) {
      has[r].forEach((much, k) => expect(much, `rung ${r}`).toBeLessThanOrEqual(has[r - 1][k]));
      expect(has[r][0], `rung ${r} draws fewer pixels`).toBeLessThan(has[r - 1][0]);
    }
    expect(has[has.length - 1]).toEqual([0.6, 0, 0, 0.25, 0, 1]);
  });

  it('names no way of smoothing an edge, which is done over the frames on every rung alike', () => {
    for (const { economy } of RUNGS) expect(economy.antialias).toBeUndefined();
  });

  it('thins what covers the ground through the one number the renderer hands it, and leaves some on every rung', () => {
    for (const { economy, cover } of RUNGS) {
      expect(economy.grass).toBe(cover);
      expect(cover).toBeGreaterThan(0);
    }
  });

  it('is all the renderer can draw on the first rung', () => {
    expect(RUNGS[0].economy).toEqual({ ...FULL_ECONOMY, shadows: true, grass: 1 });
  });

  it('never takes what the game is played by: the smoke a fire is found by, and the haze that hides the edge of the sea', () => {
    for (const { economy } of RUNGS) {
      expect(economy.particles).toBe(true);
      expect(economy.fog).toBe(true);
      expect(economy.post).toBe(true);
      expect(economy.effects).toBe(1);
    }
    // the helicopter's own shadow is what says where over the ground it is, so it is the last to go
    expect(RUNGS.slice(0, -1).every(({ economy }) => economy.shadows)).toBe(true);
  });

  it('shows no more pixels than the screen has, nor than its rung allows', () => {
    expect(RUNGS.map((r) => pixelsFor(r, 1))).toEqual([1, 1, 1, 1]);
    expect(RUNGS.map((r) => pixelsFor(r, 3))).toEqual([1.5, 1.5, 1.5, 1]);
    // a browser that does not say has one to a point
    expect(pixelsFor(RUNGS[0], 0)).toBe(1);
  });

  it('draws about seven tenths of a sharp screen each way, all of one with a pixel to a point, and never more than is shown', () => {
    expect(shareFor(RUNGS[0], 2)).toBeCloseTo(0.72, 9);
    expect(shareFor(RUNGS[0], 1), 'which has few enough, and shows what is missing').toBe(1);
    for (const rung of RUNGS)
      for (const screen of [0, 1, 1.25, 1.5, 2, 3]) {
        const share = shareFor(rung, screen);
        expect(share).toBeLessThanOrEqual(1);
        // under half each way there is less than one drawn to four that are shown, and leaves come and go
        expect(share, `${rung.drawn} on ${screen}`).toBeGreaterThanOrEqual(0.5);
      }
  });

  it('stays where it is on a machine that keeps up', () => {
    const g = new Governor();
    expect(feed(g, 8, 2000)).toBe(0);
    expect(g.at).toBe(0);
    expect(g.rung).toBe(RUNGS[0]);
  });

  it('steps down a rung for frames that stay slow, waits to see before the next, and stops at the last', () => {
    const g = new Governor();
    const slow = FRAME_BUDGET_MS * 1.5;
    expect(feed(g, slow, g.window - 1), 'not before it has seen enough').toBe(0);
    expect(feed(g, slow, 1)).toBe(1);
    expect(g.at).toBe(1);
    expect(feed(g, slow, g.window - 1), 'it waits a window after a step').toBe(0);
    feed(g, slow, 10_000);
    expect(g.at).toBe(RUNGS.length - 1);
    expect(g.rung).toBe(RUNGS[RUNGS.length - 1]);
    feed(g, 8, 10_000);
    expect(g.at, 'never back up by itself').toBe(RUNGS.length - 1);
  });

  it('stays where it is when the frames come slowly but cost little: a page given thirty a second, a throttled pane', () => {
    expect(feed(new Governor(), 33, 10_000, 2)).toBe(0);
    expect(feed(new Governor(), 40, 10_000, 15)).toBe(0);
    // the GPU says a frame is done no sooner than the screen's next refresh, so a fast machine given half its screen's
    // frames reads one refresh and its drawing: over half the gap
    expect(feed(new Governor(), 33.3, 10_000, 19.5)).toBe(0);
  });

  it('steps down when the drawing is what takes the time, on any screen', () => {
    for (const [gap, work] of [
      [48, 45],
      [33.3, 24],
      [24, 22],
    ]) {
      const slow = new Governor();
      feed(slow, gap, 10_000, work);
      expect(slow.at, `${gap}`).toBe(RUNGS.length - 1);
    }
    const kept = new Governor();
    feed(kept, 8, 10_000, 6);
    expect(kept.at).toBe(0);
  });

  it('pays no mind to a stall, or to a gap where the page was hidden', () => {
    const g = new Governor();
    for (let i = 0; i < 2000; i++) g.frame(i % 100 === 0 ? 60 : 8, i % 100 === 0 ? 60 : 8);
    expect(g.at, 'a hitch now and then').toBe(0);
    // hidden and come back to now and then: one long gap, and the frame that was being drawn when it went seems to have taken as long
    for (let i = 0; i < 5000; i++) g.frame(i % 90 === 0 ? 40_000 : 8, i % 90 < 8 ? 40_000 : 6);
    expect(g.at, 'the page hidden').toBe(0);
    for (let i = 0; i < 5000; i++) g.frame(i % 200 === 0 ? 40_000 : 33.3, i % 200 < 8 ? 40_000 : 10);
    expect(g.at, 'and on a page given thirty a second').toBe(0);
    // a page that is hidden is drawn once a second by some browsers, with next to nothing to it
    feed(g, 1000, 500, 18);
    expect(g.at, 'drawn once a second').toBe(0);
  });

  it('steps down on a machine so slow that every frame is as long as a stall, and does not keep it waiting', () => {
    for (const gap of [101, 150, 400]) {
      const g = new Governor();
      let gone = 0;
      for (; g.at < RUNGS.length - 1 && gone < 200_000; gone += gap) g.frame(gap, gap * 0.95);
      expect(g.at, `${gap}`).toBe(RUNGS.length - 1);
      expect(gone, `${gap}`).toBeLessThan(60_000);
    }
  });

  it('takes no screen for a slow machine: one that draws forty-eight frames a second is given all of them', () => {
    const g = new Governor();
    // most of the gap, as where the GPU says it is done only as the screen goes round, and a frame dropped now and then
    for (let i = 0; i < 5000; i++) g.frame(i % 60 === 0 ? 41.7 : 20.83, 18);
    expect(g.at).toBe(0);
  });

  it('can be put on a rung and held there, for a test or a player who asks, and only on one there is', () => {
    const g = new Governor(2);
    expect(g.at).toBe(2);
    feed(g, 90, 10_000);
    expect(g.at).toBe(2);
    expect(new Governor(99).at, 'no lower than the last').toBe(RUNGS.length - 1);
    expect(new Governor(-3).at).toBe(0);
    expect(new Governor(1.6).at, 'a rung is a whole one').toBe(1);
    const lost = new Governor(NaN);
    expect(lost.at, 'one that is no number is none asked for').toBe(0);
    feed(lost, 90, 10_000);
    expect(lost.at).toBe(RUNGS.length - 1);
  });
});

describe('a phone’s ladder', () => {
  it('is for a small screen, either way up, and not for a tablet’s or a desk’s', () => {
    for (const [w, h] of [
      [390, 844],
      [844, 390],
      [430, 932],
      [360, 640],
    ])
      expect(ladderFor(w, h), `${w} by ${h}`).toBe(PHONE_RUNGS);
    for (const [w, h] of [
      [1280, 800],
      [820, 1180],
      [744, 1133],
      [1728, 1000],
    ])
      expect(ladderFor(w, h), `${w} by ${h}`).toBe(RUNGS);
  });

  it('begins with a picture over three times as fine as a desk’s to a point, and draws fewer pixels in all than a desk’s big window', () => {
    const drawn = (rung: (typeof RUNGS)[number], w: number, h: number, screen: number) =>
      w * h * (pixelsFor(rung, screen) * shareFor(rung, screen)) ** 2;
    expect(drawn(PHONE_RUNGS[0], 390, 844, 3) / drawn(RUNGS[0], 390, 844, 3)).toBeGreaterThan(3);
    // the biggest there are
    expect(drawn(PHONE_RUNGS[0], 440, 956, 3)).toBeLessThan(drawn(RUNGS[0], 1728, 1000, 1.5));
  });

  it('only ever takes things away, pixels first and shadows last, and is no blurrier at its worst than a desk’s', () => {
    const has = PHONE_RUNGS.map(({ economy: e, pixels, drawn, ripples, cover, rain }) => [
      drawn,
      pixels,
      cover,
      rain,
      +ripples,
      e.points ? 1 : 0,
      e.shadows ? 1 : 0,
    ]);
    for (let r = 1; r < has.length; r++) {
      has[r].forEach((much, k) => expect(much, `rung ${r}`).toBeLessThanOrEqual(has[r - 1][k]));
      expect(has[r][0]).toBeLessThan(has[r - 1][0]);
    }
    expect(has[1].slice(1)).toEqual(has[0].slice(1));
    expect(PHONE_RUNGS.slice(0, -1).every((r) => r.economy.shadows)).toBe(true);
    const worst = PHONE_RUNGS[PHONE_RUNGS.length - 1];
    expect(worst.drawn).toBeGreaterThan(RUNGS[RUNGS.length - 1].drawn);
    // drawn with nothing the desk's is not, or there would be shaders to compile that nothing waits for
    const looks = (rungs: readonly (typeof RUNGS)[number][]) =>
      new Set(rungs.map((r) => JSON.stringify({ ...r.economy, grass: 0 })));
    expect(looks(PHONE_RUNGS)).toEqual(looks(RUNGS));
    for (const rung of PHONE_RUNGS)
      for (const screen of [1, 2, 2.6, 3, 4]) expect(shareFor(rung, screen)).toBeGreaterThanOrEqual(0.5);
  });
});

describe('a picture the player chose', () => {
  it('is held however slow it is, at the top, the middle or the bottom of whichever ladder', () => {
    for (const ladder of [RUNGS, PHONE_RUNGS])
      for (const [picture, at] of [
        ['sharp', 0],
        ['balanced', 2],
        ['smooth', ladder.length - 1],
      ] as const) {
        const g = new Governor(undefined, ladder);
        g.choose(picture);
        expect(g.at, picture).toBe(at);
        feed(g, 90, 10_000);
        expect(g.at, picture).toBe(at);
        expect(g.rung).toBe(ladder[at]);
      }
  });

  it('is given back to be chosen for them, from the top again, and judged afresh', () => {
    const g = new Governor(undefined, PHONE_RUNGS);
    feed(g, 90, 10_000);
    expect(g.at).toBe(PHONE_RUNGS.length - 1);
    g.choose('auto');
    expect(g.at).toBe(0);
    // most of the way to a step, which is forgotten as it is chosen again
    expect(feed(g, FRAME_BUDGET_MS * 1.5, g.window - 1)).toBe(0);
    g.choose('auto');
    expect(feed(g, FRAME_BUDGET_MS * 1.5, g.window - 1)).toBe(0);
    expect(feed(g, FRAME_BUDGET_MS * 1.5, 1)).toBe(1);
  });
});
