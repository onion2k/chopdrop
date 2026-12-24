/** Letters as they are sprayed through a card: strokes with a gap where the card holds together, laid flat on a thing. */
import { Maker, add, cross, times, type Coating, type V2, type V3 } from './maker';

/** Each letter as the lines the paint is let through along, corners cut off, on a grid four wide and six tall; where a line stops short of another the card holds together. */
const LETTERS: Readonly<Record<string, readonly string[]>> = {
  A: ['0,0 1.65,6', '2.35,6 4,0', '1.35,1.9 2.65,1.9'],
  B: ['0,0 0,6', '1,6 3,6 3.9,5.2 3.9,3.9 3.1,3.15 1,3.15', '2.9,2.95 4,2.1 4,0.9 3.1,0 1,0'],
  C: ['4,4.7 4,5.1 3.1,6 0.9,6 0,5.1 0,3.35', '0,2.65 0,0.9 0.9,0 3.1,0 4,0.9 4,1.3'],
  D: ['0,0 0,6', '1,6 3,6 4,5 4,1 3,0 1,0'],
  E: ['3.8,6 0,6 0,3.35', '0,2.65 0,0 3.8,0', '1,3 3.2,3'],
  F: ['3.8,6 0,6 0,0', '1,3 3.2,3'],
  G: ['4,4.7 4,5.1 3.1,6 0.9,6 0,5.1 0,3.35', '0,2.65 0,0.9 0.9,0 3.1,0 4,0.9 4,2.6 2.4,2.6'],
  H: ['0,0 0,6', '4,0 4,6', '1,3 3,3'],
  I: ['2,0 2,6'],
  L: ['0,6 0,0 3.8,0'],
  N: ['0,0 0,6', '4,0 4,6', '0.9,5.4 3.1,0.6'],
  O: ['1.65,6 0.9,6 0,5.1 0,0.9 0.9,0 1.65,0', '2.35,0 3.1,0 4,0.9 4,5.1 3.1,6 2.35,6'],
  P: ['0,0 0,6', '1,6 3.1,6 4,5.1 4,3.6 3.1,2.7 1,2.7'],
  R: ['0,0 0,6', '1,6 3.1,6 4,5.1 4,3.6 3.1,2.7 1,2.7', '2.5,1.9 4,0'],
  S: ['4,4.9 3.1,6 0.9,6 0,5.1 0,4 0.9,3.1 1.65,3.1', '2.35,2.9 3.1,2.9 4,2 4,0.9 3.1,0 0.9,0 0,1.1'],
  T: ['0,6 4,6', '2,0 2,5.1'],
  U: ['0,6 0,0.9 0.9,0 1.65,0', '2.35,0 3.1,0 4,0.9 4,6'],
  '0': ['1.65,6 0.9,6 0,5.1 0,0.9 0.9,0 1.65,0', '2.35,0 3.1,0 4,0.9 4,5.1 3.1,6 2.35,6'],
  '1': ['0.9,4.9 2,6 2,0'],
  '2': ['0,4.9 0.9,6 3.1,6 4,5.1 4,4 2.4,2.5', '1.8,1.95 0,0.4 0,0 4,0'],
  '3': ['0,5 0.9,6 3.1,6 4,5.1 4,3.9 3.1,3.1 1.6,3.1', '2.9,2.9 4,2 4,0.9 3.1,0 0.9,0 0,1'],
  '4': ['3.1,0 3.1,6 0,1.8 2.1,1.8'],
  '5': ['4,6 0.2,6 0.2,3.5 3.1,3.5 4,2.6 4,0.9 3.1,0 2,0', '1.3,0 0.9,0 0,1'],
  '6': ['4,5 3.1,6 0.9,6 0,5.1 0,0.9 0.9,0 1.65,0', '2.35,0 3.1,0 4,0.9 4,2.4 3.1,3.3 1,3.3'],
  '7': ['0,6 4,6 4,5.3 1.7,0'],
  '8': [
    '1.65,6 0.9,6 0,5.2 0,4 0.9,3.1 3.1,3.1 4,4 4,5.2 3.1,6 2.35,6',
    '0.6,2.6 0,2 0,0.9 0.9,0 1.65,0',
    '2.35,0 3.1,0 4,0.9 4,2 3.4,2.6',
  ],
  '9': ['0,1 0.9,0 3.1,0 4,0.9 4,5.1 3.1,6 2.35,6', '1.65,6 0.9,6 0,5.1 0,3.6 0.9,2.7 3,2.7'],
  '-': ['1,3 3,3'],
  '^': ['2,0 2,4.4', '0.2,3.8 2,6 3.8,3.8'],
  ' ': [],
};
/** The same as numbers, x and y by turns, read once. */
const LINES = new Map(
  Object.entries(LETTERS).map(([letter, lines]) => [
    letter,
    lines.map((line) => line.split(' ').map((at) => at.split(',').map(Number) as V2)),
  ]),
);
/** How far either side of its line a stroke goes, and how long a piece of one is at the most, or it would not bend with what it is on. */
const STROKE = { half: 0.52, piece: 2 };

/** A line with its long pieces cut, and at each of its corners the way across it, longer there so that the stroke is as wide in both its arms. */
function ribbon(line: readonly V2[]): { at: V2; across: V2 }[] {
  const cut: V2[] = [line[0]];
  for (let k = 1; k < line.length; k++) {
    const [a, b] = [line[k - 1], line[k]];
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / STROKE.piece);
    for (let i = 1; i <= n; i++) cut.push([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
  }
  const side = (k: number): V2 => {
    const [a, b] = [cut[Math.max(0, k)], cut[Math.min(cut.length - 1, k + 1)]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  };
  return cut.map((at, k) => {
    const [p, q] = [side(Math.max(0, k - 1)), side(Math.min(cut.length - 2, k))];
    const more = STROKE.half / Math.max(0.5, 1 + p[0] * q[0] + p[1] * q[1]);
    return { at, across: [(p[0] + q[0]) * more, (p[1] + q[1]) * more] };
  });
}

/** Where a place on a card comes on the thing it is held to, so far `along` its words and `over` their feet, in metres, and which way the thing faces there. */
export type Laid = (along: number, over: number) => { at: V3; n: V3 };

/** Words `tall` high through a card bent to whatever it is held to. */
export function stencilOn(m: Maker, words: string, laid: Laid, tall: number, coat: Coating): void {
  const g = tall / 6;
  [...words].forEach((letter, k) => {
    const lines = LINES.get(letter);
    if (!lines) throw new Error(`there is no card for “${letter}”`);
    for (const line of lines) {
      let first = -1;
      const along = ribbon(line);
      for (const { at: on, across } of along)
        for (const side of [1, -1]) {
          const { at, n } = laid((on[0] + k * 5.6 + across[0] * side) * g, (on[1] + across[1] * side) * g);
          const i = m.corner(at, n, coat);
          if (first < 0) first = i;
        }
      for (let c = 0; c + 1 < along.length; c++)
        m.square(first + 2 * c + 1, first + 2 * c + 3, first + 2 * c + 2, first + 2 * c);
    }
  });
}

/** Words `tall` high, begun at `at`, going the way of `along` with their tops toward `up`, flat on the face they are on. */
export function stencil(m: Maker, words: string, at: V3, along: V3, up: V3, tall: number, coat: Coating): void {
  const n = cross(along, up);
  stencilOn(m, words, (x, y) => ({ at: add(at, add(times(along, x), times(up, y))), n }), tall, coat);
}
