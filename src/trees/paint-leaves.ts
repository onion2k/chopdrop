/**
 * The leaves the trees are made of, painted by code when the page loads: sprays of broad leaves, boughs of needles, the poplar's
 * small round leaves, a palm's fronds, and the bark each stands on.
 *
 * An image here is not a colour. Its red is how light the leaf is at that point, a half being the tree's own colour; its green and
 * blue the way the leaf is turned in the card's plane, a half being not at all; and its alpha whether there is a leaf there. So one image
 * serves every shade of tree, and a leaf turned toward the sun is lit and its neighbour is not, which is what a crown is to the eye.
 *
 * Each leaf is drawn as two halves folded a little about its rib. Those behind are drawn first and darker.
 */
import { seeded } from '../random';

type G = OffscreenCanvasRenderingContext2D;
type Random = () => number;

const TAU = Math.PI * 2;
const between = (r: Random, a: number, b: number): number => a + (b - a) * r();
/** A number about nought, most of them small. */
const about = (r: Random, spread: number): number => (r() + r() - 1) * spread;
const byte = (share: number): number => Math.max(0, Math.min(255, Math.round(share * 255)));

/** The paint for a leaf this light and turned this far, `tu` toward the image's right and `tv` toward its foot, each -1 to 1. */
const paint = (light: number, tu: number, tv: number): string =>
  `rgb(${byte(light)},${byte(0.5 + tu * 0.5)},${byte(0.5 + tv * 0.5)})`;

export interface LeafShape {
  /** How wide it is for its length, and how far along it the widest part is. */
  wide: number;
  widest: number;
  /** How far it is folded about its rib. */
  fold: number;
}

/** A leaf from (x, y) pointing along `angle`, `length` long: two halves about a rib, each turned its own way. */
function leaf(g: G, r: Random, x: number, y: number, angle: number, length: number, light: number, s: LeafShape): void {
  const c = Math.cos(angle);
  const n = Math.sin(angle);
  const half = length * s.wide * 0.5;
  // the leaf turned as a whole, and drooping toward its tip
  const tu = about(r, 0.75) + c * 0.1;
  const tv = about(r, 0.75) + n * 0.1;
  // a rib that bends a little
  const bend = about(r, 0.16) * length;
  const at = (along: number, across: number): [number, number] => {
    const b = across + bend * along * along;
    return [x + c * along * length - n * b, y + n * along * length + c * b];
  };
  const tip = at(1, 0);
  const rib = at(0.5, 0);
  for (const side of [1, -1]) {
    const a = at(s.widest * 0.45, side * half * 0.95);
    const b = at(s.widest + (1 - s.widest) * 0.45, side * half * 0.95);
    g.fillStyle = paint(light * (side > 0 ? 1.07 : 0.93), tu - n * side * s.fold, tv + c * side * s.fold);
    g.beginPath();
    g.moveTo(x, y);
    g.bezierCurveTo(a[0], a[1], b[0], b[1], tip[0], tip[1]);
    g.quadraticCurveTo(rib[0], rib[1], x, y);
    g.fill();
  }
  // the rib itself, which is paler
  g.strokeStyle = paint(Math.min(0.9, light * 1.3), tu, tv);
  g.lineWidth = 0.9;
  g.lineCap = 'butt';
  g.beginPath();
  g.moveTo(x, y);
  g.quadraticCurveTo(rib[0], rib[1], ...at(0.86, 0));
  g.stroke();
}

interface Point {
  x: number;
  y: number;
  angle: number;
}

/** A twig as points along it, bending as it goes. */
function twig(x: number, y: number, angle: number, length: number, bend: number, steps: number): Point[] {
  const out: Point[] = [{ x, y, angle }];
  for (let k = 0; k < steps; k++) {
    angle += bend / steps;
    x += (Math.cos(angle) * length) / steps;
    y += (Math.sin(angle) * length) / steps;
    out.push({ x, y, angle });
  }
  return out;
}

function strokeTwig(g: G, points: readonly Point[], from: number, to: number, light: number): void {
  g.strokeStyle = paint(light, 0, 0);
  g.lineCap = 'round';
  for (let k = 1; k < points.length; k++) {
    g.lineWidth = from + ((to - from) * k) / points.length;
    g.beginPath();
    g.moveTo(points[k - 1].x, points[k - 1].y);
    g.lineTo(points[k].x, points[k].y);
    g.stroke();
  }
}

export interface Spray {
  shape: LeafShape;
  /** How long a leaf is, in texels, and how far apart they are along a twig. */
  leaf: number;
  apart: number;
  /** How far from the twig's own way a leaf points. */
  splay: number;
  /** How many side twigs to a side, how long the lowest is as a share of the cell and how far they lean out from the stem. */
  twigs: number;
  reach: number;
  lean: number;
  /** How far up the cell the stem goes. */
  tall: number;
  /** How light the leaves are at the back and at the front. */
  light: readonly [number, number];
}

/** A spray of leaves on twigs growing from the middle of the bottom of a square cell of `side` texels at (x0, y0). */
export function spray(g: G, seed: number, x0: number, y0: number, side: number, s: Spray): void {
  const r = seeded(seed);
  g.save();
  g.beginPath();
  g.rect(x0 + 1, y0 + 1, side - 2, side - 2);
  g.clip();
  const lines: { points: Point[]; order: number }[] = [];
  const stem = twig(
    x0 + side * 0.5,
    y0 + side * 0.995,
    -Math.PI / 2 + about(r, 0.08),
    side * s.tall,
    about(r, 0.24),
    16,
  );
  for (let k = 0; k < s.twigs * 2; k++) {
    const way = k % 2 ? 1 : -1;
    const t = 0.08 + (0.84 * (k + r() * 0.8)) / (s.twigs * 2);
    const p = stem[Math.min(stem.length - 1, Math.floor(t * stem.length))];
    // the lowest are the longest, and stand out the most
    const long = side * s.reach * (1 - 0.58 * t) * between(r, 0.74, 1.1);
    lines.push({
      points: twig(
        p.x,
        p.y,
        p.angle + way * s.lean * (1.25 - 0.6 * t) * between(r, 0.8, 1.15),
        long,
        -way * between(r, 0.1, 0.8),
        10,
      ),
      order: r(),
    });
  }
  lines.sort((a, b) => a.order - b.order);
  lines.push({ points: stem, order: 1 });
  const total = lines.length;
  // three passes: the leaves behind, big and dark, then the twigs, then those in front, from the bottom of the pile up
  for (let pass = 0; pass < 2; pass++) {
    lines.forEach(({ points }, n) => {
      if (pass === 1) strokeTwig(g, points, n === total - 1 ? 3.4 : 2.2, 0.8, 0.3);
      const depth = pass === 0 ? 0 : 0.35 + (0.65 * n) / total;
      const long = points.length - 1;
      const run = Math.hypot(points[long].x - points[0].x, points[long].y - points[0].y);
      const count = Math.max(3, Math.round((run / s.apart) * (pass === 0 ? 0.8 : 1)));
      for (let k = 0; k <= count; k++) {
        const t = Math.min(1, (k + about(r, 0.35)) / count);
        if (t < 0.06) continue;
        const p = points[Math.max(0, Math.min(long, Math.round(t * long)))];
        const way = k === count ? about(r, 0.3) : (k % 2 ? 1 : -1) * s.splay * between(r, 0.55, 1.35);
        const size = s.leaf * between(r, 0.68, 1.2) * (1 - 0.25 * t);
        const light = (s.light[0] + (s.light[1] - s.light[0]) * depth) * between(r, 0.78, 1.24);
        leaf(g, r, p.x + about(r, 3), p.y + about(r, 3), p.angle + way, size, light, s.shape);
      }
    });
  }
  g.restore();
}

/**
 * A bough of needles from above, growing from the middle of the bottom of its cell: a stem, twigs either side of it and twigs off those,
 * each a brush of needles with air between it and the next, pale where it has grown this year and dark at its root.
 */
export function bough(g: G, seed: number, x0: number, y0: number, side: number, dense: number): void {
  const r = seeded(seed);
  g.save();
  g.beginPath();
  g.rect(x0 + 1, y0 + 1, side - 2, side - 2);
  g.clip();
  g.lineCap = 'round';
  const lines: { points: Point[]; needle: number; tu: number; tv: number; back: boolean }[] = [];
  const stem = twig(x0 + side * 0.5, y0 + side * 0.995, -Math.PI / 2 + about(r, 0.08), side * 0.93, about(r, 0.24), 24);
  const pairs = 9;
  for (let k = 0; k < pairs * 2; k++) {
    const way = k % 2 ? 1 : -1;
    const t = 0.04 + (0.88 * (k + r() * 0.7)) / (pairs * 2);
    const p = stem[Math.min(stem.length - 1, Math.floor(t * stem.length))];
    // longest a third of the way out, as a bough is
    const long = side * 0.52 * Math.sin(Math.PI * Math.min(1, 0.36 + t * 0.6)) * between(r, 0.72, 1.08);
    const angle = p.angle + way * between(r, 0.78, 1.12);
    const [tu, tv] = [about(r, 0.5), about(r, 0.5)];
    const back = r() < 0.3;
    const main = twig(p.x, p.y, angle, long, -way * between(r, 0.2, 0.7), 14);
    lines.push({ points: main, needle: 10, tu, tv, back });
    for (let q = 3; q < 12; q += 2) {
      const from = main[q];
      const turn = (q % 4 === 1 ? 1 : -1) * between(r, 0.55, 0.9);
      const short = long * 0.34 * (1.1 - q / 15) * between(r, 0.7, 1.25);
      lines.push({
        points: twig(from.x, from.y, from.angle + turn, short, -turn * 0.3, 6),
        needle: 9,
        tu: tu + about(r, 0.3),
        tv: tv + about(r, 0.3),
        back,
      });
    }
  }
  lines.sort((a, b) => Number(b.back) - Number(a.back));
  lines.push({ points: stem, needle: 11, tu: 0, tv: 0, back: false });
  for (const { points, needle, tu, tv, back } of lines) {
    const last = points.length - 1;
    const run = Math.hypot(points[last].x - points[0].x, points[last].y - points[0].y);
    const count = Math.max(6, Math.round(run * dense));
    strokeTwig(g, points, points === stem ? 4 : 1.8, 0.8, 0.24);
    // under, then over: needles in brushes of one paint, so that there is not a stroke to set up for each
    for (let pass = 0; pass < 2; pass++)
      for (let k = 0; k < count; k += 6) {
        const along = k / count;
        const light = pass === 0 ? 0.26 : (0.38 + 0.36 * along ** 1.6) * (back ? 0.6 : 1) * between(r, 0.8, 1.2);
        g.strokeStyle = paint(light, tu + about(r, 0.3), tv + about(r, 0.3));
        g.lineWidth = pass === 0 ? 1.7 : between(r, 0.8, 1.25);
        g.beginPath();
        for (let q = 0; q < 6; q++) {
          const t = Math.min(1, ((k + q) / count) * 1.02);
          const at = t * last;
          const i = Math.min(last - 1, Math.floor(at));
          const f = at - i;
          const x = points[i].x + (points[i + 1].x - points[i].x) * f;
          const y = points[i].y + (points[i + 1].y - points[i].y) * f;
          const way = points[i].angle + (q % 2 ? 1 : -1) * between(r, 0.3, 0.95);
          const long = needle * between(r, 0.65, 1.1);
          g.moveTo(x, y);
          g.lineTo(x + Math.cos(way) * long, y + Math.sin(way) * long);
        }
        g.stroke();
      }
  }
  g.restore();
}

/** Bare twigs, branching, for what is dead or has lost its leaves. */
export function bareTwigs(g: G, seed: number, x0: number, y0: number, side: number): void {
  const r = seeded(seed);
  g.save();
  g.beginPath();
  g.rect(x0 + 1, y0 + 1, side - 2, side - 2);
  g.clip();
  const grow = (x: number, y: number, angle: number, long: number, wide: number, left: number) => {
    const points = twig(x, y, angle, long, about(r, 0.7), 7);
    strokeTwig(g, points, wide, wide * 0.5, between(r, 0.4, 0.62));
    if (left === 0) return;
    for (let k = 0; k < 4; k++) {
      const p = points[2 + k + Math.floor(r() * 2)];
      grow(
        p.x,
        p.y,
        p.angle + (k % 2 ? 1 : -1) * between(r, 0.35, 0.9),
        long * between(r, 0.42, 0.66),
        wide * 0.55,
        left - 1,
      );
    }
  };
  grow(x0 + side / 2, y0 + side, -Math.PI / 2, side * 0.62, side * 0.026, 3);
  g.restore();
}

/** Furrowed bark, worked out a texel at a time so that it meets itself round the trunk: long plates with dark cracks between them. */
export function bark(
  g: G,
  seed: number,
  x0: number,
  y0: number,
  w: number,
  h: number,
  plates: number,
  long: number,
  ringed = 0,
): void {
  const r = seeded(seed);
  const phase = Array.from({ length: 12 }, () => r() * TAU);
  const height = new Float32Array(w * h);
  // the plates: cells of points jittered on a grid that goes round, stretched up the trunk
  const down = Math.max(2, Math.round(h / long));
  const [px, py] = [new Float32Array(plates * down), new Float32Array(plates * down)];
  for (let k = 0; k < plates * down; k++) {
    px[k] = ((k % plates) + 0.5 + about(r, 0.42)) / plates;
    py[k] = (Math.floor(k / plates) + 0.5 + about(r, 0.45)) / down;
  }
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const u = i / w;
      const v = j / h;
      const a = u * TAU;
      const wander =
        0.014 * Math.sin(v * TAU * 2 + phase[0]) +
        0.01 * Math.sin(v * TAU * 5 + a + phase[1]) +
        0.008 * Math.sin(v * TAU * 17 + a * 3 + phase[10]) +
        0.005 * Math.sin(v * TAU * 37 + a * 8 + phase[11]);
      let [near, next] = [9, 9];
      const ci = Math.floor((u + wander) * plates);
      const cj = Math.floor(v * down);
      for (let q = -1; q <= 1; q++)
        for (let p = -1; p <= 1; p++) {
          const k = ((cj + q + down) % down) * plates + ((((ci + p) % plates) + plates) % plates);
          let dx = Math.abs(u + wander - px[k]);
          dx = Math.abs(dx - Math.round(dx)) * plates;
          let dy = Math.abs(v - py[k]);
          dy = Math.abs(dy - Math.round(dy)) * down;
          const d = Math.hypot(dx, dy * 0.8);
          if (d < near) [near, next] = [d, near];
          else if (d < next) next = d;
        }
      const crack = Math.min(1, (next - near) * 2.6);
      const grain =
        0.5 +
        0.2 * Math.sin(a * 7 + 3 * Math.sin(v * TAU * 3 + phase[2]) + phase[3]) +
        0.16 * Math.sin(a * 17 + 4 * Math.sin(v * TAU * 4 + phase[4]) + phase[5]) +
        0.12 * Math.sin(a * 5 + v * TAU * 31 + phase[6]);
      let up = Math.sqrt(crack) * 0.7 + 0.3 * grain;
      if (ringed) {
        // a palm's: the scars its fronds left, a dark step at each
        const at = v * ringed + 0.05 * Math.sin(a * 2 + phase[7]) + 0.03 * Math.sin(a * 5 + phase[8]);
        const f = at - Math.floor(at);
        up = 0.35 + 0.4 * Math.min(1, f * 5) * (1 - 0.45 * f) + 0.3 * grain * (0.6 + 0.4 * crack);
      }
      height[j * w + i] = up;
    }
  const image = g.createImageData(w, h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const at = (a: number, b: number) => height[((b + h) % h) * w + ((a + w) % w)];
      const here = at(i, j);
      const o = (j * w + i) * 4;
      const patch = 0.88 + 0.12 * Math.sin((i / w) * TAU + 2 * Math.sin((j / h) * TAU + phase[9])) + 0.06 * (r() - 0.5);
      image.data[o] = byte((0.14 + 0.52 * here * here) * patch);
      image.data[o + 1] = byte(0.5 + (at(i - 1, j) - at(i + 1, j)) * 0.75);
      image.data[o + 2] = byte(0.5 + (at(i, j - 1) - at(i, j + 1)) * 0.75);
      image.data[o + 3] = 255;
    }
  g.putImageData(image, x0, y0);
}

/** An aspen's bark: smooth and pale, with short dark marks across it and a black scar where each bough has been shed. It meets itself round the trunk. */
export function paleBark(g: G, seed: number, x0: number, y0: number, w: number, h: number): void {
  const r = seeded(seed);
  g.save();
  g.beginPath();
  g.rect(x0, y0, w, h);
  g.clip();
  g.fillStyle = paint(0.52, 0, 0);
  g.fillRect(x0, y0, w, h);
  /** A mark at (u, v), drawn again a trunk's width either side so that one over the edge goes on round, and over the top and the foot. */
  const mark = (u: number, v: number, wide: number, tall: number, light: number, tv: number) => {
    g.fillStyle = paint(light, 0, tv);
    for (const du of [-w, 0, w])
      for (const dv of [-h, 0, h]) {
        g.beginPath();
        g.ellipse(x0 + u + du, y0 + v + dv, wide, tall, about(r, 0.06), 0, TAU);
        g.fill();
      }
  };
  // greyer and greener in patches, then the marks, then the scars
  for (let k = 0; k < 46; k++)
    mark(r() * w, r() * h, between(r, 8, 30), between(r, 4, 16), between(r, 0.43, 0.58), about(r, 0.2));
  for (let k = 0; k < 90; k++)
    mark(r() * w, r() * h, between(r, 2, 13), between(r, 0.5, 1.3), between(r, 0.16, 0.36), about(r, 0.5));
  for (let k = 0; k < 7; k++) {
    const [u, v, size] = [r() * w, ((k + r()) / 7) * h, between(r, 5, 10)];
    mark(u, v, size * 1.5, size * 0.55, 0.3, 0.5);
    mark(u, v + size * 0.2, size, size * 0.4, 0.1, -0.5);
  }
  g.restore();
}

/**
 * Half a palm's frond, seen square on: the rib along the top edge from the root at the left to the tip at the right, and its leaflets
 * hanging from it, short at the root, longest at a third and short again at the tip, each leaning toward the tip.
 */
export function halfFrond(g: G, seed: number, x0: number, y0: number, w: number, h: number, ragged: number): void {
  const r = seeded(seed);
  g.save();
  g.beginPath();
  g.rect(x0 + 1, y0 + 1, w - 2, h - 2);
  g.clip();
  const rib = y0 + 3;
  const count = Math.round(w / 5.2);
  for (let pass = 0; pass < 2; pass++)
    for (let k = 0; k < count; k++) {
      const t = (k + 0.5 + about(r, 0.4)) / count;
      if (t < 0.09 || r() < ragged * (pass === 0 ? 1.4 : 1)) continue;
      const long =
        h *
        1.02 *
        Math.min(1, 0.45 + (t - 0.09) * 3.2) *
        Math.sqrt(Math.max(0.03, 1 - ((t - 0.3) / 0.72) ** 2 * (t > 0.3 ? 1 : 0)));
      // more toward the tip the further out it is
      const angle = Math.PI / 2 - (0.42 + 0.75 * t) + about(r, 0.16 + ragged * 0.8);
      const size = long * between(r, 0.8, 1.04);
      const light = pass === 0 ? between(r, 0.24, 0.36) : between(r, 0.4, 0.68);
      const wide = Math.max(4.2, 7.4 * (1 - 0.35 * t));
      leaf(g, r, x0 + t * w * 0.94, rib, angle, size, light, { wide: wide / size, widest: 0.3, fold: 0.5 });
    }
  g.fillStyle = paint(0.72, 0, 0);
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x0 + w * 0.97, y0);
  g.lineTo(x0 + w * 0.97, y0 + 2);
  g.lineTo(x0, y0 + 6.5);
  g.fill();
  g.restore();
}

/**
 * What is between the leaves, painted a middling grey that is all but clear. The renderer's own copying of an image holds its colour
 * times its alpha, so a texel with none at all comes back black, and the leaves' edges with it at every smaller size: this much is kept,
 * and is far under what is cut.
 */
export function fillClear(g: G, side: number): void {
  const image = g.getImageData(0, 0, side, side);
  const d = image.data;
  for (let o = 0; o < d.length; o += 4) {
    if (d[o + 3] >= 8) continue;
    d[o] = d[o + 1] = d[o + 2] = 128;
    d[o + 3] = 4;
  }
  g.putImageData(image, 0, 0);
}
