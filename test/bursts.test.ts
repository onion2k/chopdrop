/** The list of bursts of a frame: filled from a look and in the light there is, made once, and never written past its end. */
import { describe, expect, it } from 'vitest';
import { Bursts, longest, type Look } from '../src/bursts';
import { KINDS } from '../src/matter/smoke';

const SMOKE: Look = {
  kind: 'smoke',
  spread: 1,
  life: 2,
  lifeSpread: 0.5,
  size: 1,
  growth: 1,
  colour: [0.4, 0.4, 0.4],
  fade: [0.8, 0.8, 0.8],
  alpha: 0.5,
  gravity: 0,
  hot: [0.3, 0.1, 0],
  keeps: 0.5,
  hides: 0.5,
};
const NIGHT = { air: [0.1, 0.1, 0.2] as [number, number, number], dark: 1 };
const DAY = { air: [1, 1, 1] as [number, number, number], dark: 0 };
const put = (out: Bursts, look = SMOKE) => out.put(look, 1, 2, 3, 4, 5, 6, 7, 0);

describe('a burst', () => {
  it('is what its look says, where it is put, and says what it is by what is added to its alpha', () => {
    const out = new Bursts(2);
    out.begin(DAY);
    const r = put(out);
    expect(r).toMatchObject({ position: [1, 2, 3], velocity: [4, 5, 6], count: 7, life: 2, floor: 0, shape: 'disc' });
    expect(r.colour).toEqual(SMOKE.colour);
    expect(r.fade).toEqual(SMOKE.fade);
    expect(put(out, { ...SMOKE, kind: 'leaf', tumble: 2 })).toMatchObject({
      alpha: KINDS.leaf + 0.5,
      shape: 'leaf',
      tumble: 2,
    });
    expect(longest(SMOKE)).toBe(3);
  });

  it('has by night the light it comes from over what the air has, its own colour taken down for that, and a share of it when it is old', () => {
    const out = new Bursts(1);
    out.begin(NIGHT);
    const r = put(out);
    r.colour.forEach((v, c) => expect(v).toBeCloseTo(0.4 * NIGHT.air[c] * 0.5 + SMOKE.hot![c], 9));
    r.fade!.forEach((v, c) => expect(v).toBeCloseTo(0.8 * NIGHT.air[c] + SMOKE.hot![c] * 0.5, 9));
  });

  it('is its own light where it is a flame or a spark, whatever the hour', () => {
    const out = new Bursts(1);
    out.begin(NIGHT);
    expect(put(out, { ...SMOKE, kind: 'flame', hot: undefined }).colour).toEqual(SMOKE.colour);
  });

  it('can be put in another colour, which has no pale to come to', () => {
    const out = new Bursts(1);
    out.begin(DAY);
    const r = put(out);
    out.tint(SMOKE, [1, 0.5, 0.25]);
    expect(r.colour).toEqual([1, 0.5, 0.25]);
    expect(r.fade).toBeUndefined();
  });
});

it('makes nothing after it is made, and past its room loses the burst and not the frame', () => {
  const out = new Bursts(2);
  const [a, b] = out.records;
  for (let frame = 0; frame < 3; frame++) {
    out.begin(DAY);
    expect(out.used).toBe(0);
    expect(put(out)).toBe(a);
    expect(put(out)).toBe(b);
    expect(put(out)).toBe(b);
    expect(out.used).toBe(2);
  }
  expect(out.records).toEqual([a, b]);
});
