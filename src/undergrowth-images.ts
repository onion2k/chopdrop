/**
 * What grows on the ground, drawn leaf by leaf by code, eleven things to the one card image (`CARD_LAYER.undergrowth`).
 * Every leaf is drawn as its two halves, each turned its own way from the midrib, and each leaf as light as it likes, so that
 * a sprig of thirty is not one flat shape. Red is how light it is, a half being the plant's own colour; green and blue are the way the
 * leaf is turned in the card's own plane; and alpha is the cut. Where each thing is on the sheet is `SHEET`, which `cover-meshes.ts`
 * cuts its cards from.
 */
import type { Painter } from './card-images';
import { seeded } from './random';

/** Where each thing is, as left, top, width and height in shares of the sheet: its foot at the bottom of it, but the creeper and the mound, which are seen from over them. */
export const SHEET = {
  fern: [0, 0, 0.2, 0.5],
  bracken: [0.2, 0, 0.3, 0.5],
  bramble: [0.5, 0, 0.25, 0.5],
  tuft: [0.75, 0, 0.25, 0.5],
  bush: [0, 0.5, 0.3, 0.39],
  creeper: [0.3, 0.5, 0.29, 0.39],
  rush: [0.59, 0.5, 0.17, 0.39],
  mound: [0.76, 0.5, 0.24, 0.24],
  dock: [0.76, 0.75, 0.1, 0.14],
  twig: [0.87, 0.75, 0.13, 0.14],
  sword: [0, 0.9, 1, 0.08],
} as const satisfies Record<string, readonly [number, number, number, number]>;

/** How light each is on the mean, which is what is put between its leaves: a small picture of the sheet has the two run together, and with a grey there every plant went pale as it was flown away from. */
const MEAN: Record<keyof typeof SHEET, number> = {
  fern: 0.5,
  bracken: 0.48,
  bramble: 0.44,
  tuft: 0.44,
  bush: 0.38,
  creeper: 0.44,
  dock: 0.5,
  twig: 0.4,
  rush: 0.44,
  mound: 0.42,
  sword: 0.45,
};

type G = OffscreenCanvasRenderingContext2D;

/** Red as light as `light`, green and blue the way it is turned. */
const ink = (light: number, tx: number, ty: number): string => {
  const c = (x: number) => Math.round(255 * Math.min(1, Math.max(0, x)));
  return `rgb(${c(light)},${c(0.5 + 0.5 * tx)},${c(0.5 + 0.5 * ty)})`;
};

/** A leaf from (x, y), pointing the way `turn` does, as its two halves and its rib. `belly` is how far along it is at its widest. */
function leaf(g: G, x: number, y: number, turn: number, long: number, wide: number, light: number, belly = 0.4): void {
  const [cx, cy] = [Math.cos(turn), Math.sin(turn)];
  for (const s of [-1, 1]) {
    const [nx, ny] = [-cy * s, cx * s];
    g.fillStyle = ink(light * (s > 0 ? 1.08 : 0.88), nx * 0.55, ny * 0.55);
    g.beginPath();
    g.moveTo(x, y);
    g.bezierCurveTo(
      x + cx * long * belly * 0.4 + nx * wide,
      y + cy * long * belly * 0.4 + ny * wide,
      x + cx * long * (belly + 0.25) + nx * wide * 0.9,
      y + cy * long * (belly + 0.25) + ny * wide * 0.9,
      x + cx * long,
      y + cy * long,
    );
    g.lineTo(x, y);
    g.fill();
  }
  g.strokeStyle = ink(light * 1.25, 0, 0);
  g.lineWidth = Math.max(0.6, wide * 0.09);
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x + cx * long * 0.86, y + cy * long * 0.86);
  g.stroke();
}

function stem(g: G, points: readonly (readonly [number, number])[], width: number, light: number): void {
  g.strokeStyle = ink(light, 0, 0);
  g.lineCap = 'round';
  for (let i = 1; i < points.length; i++) {
    g.lineWidth = Math.max(0.8, width * (1 - (0.75 * i) / points.length));
    g.beginPath();
    g.moveTo(...points[i - 1]);
    g.lineTo(...points[i]);
    g.stroke();
  }
}

/** A frond: a rib up the middle, and leaflets down both sides, longest a third of the way up. */
function frond(
  g: G,
  x0: number,
  y0: number,
  turn: number,
  long: number,
  wide: number,
  pairs: number,
  light: number,
  next: () => number,
  toothed = true,
): void {
  const [cx, cy] = [Math.cos(turn), Math.sin(turn)];
  for (let i = 0; i < pairs; i++) {
    const t = (i + 0.6) / pairs;
    const reach =
      wide * Math.pow(Math.sin(Math.PI * Math.min(1, 0.16 + 0.84 * Math.pow(t, 0.72))), 0.85) * (0.9 + 0.2 * next());
    for (const s of [-1, 1]) {
      const at = turn + s * (1.28 - 0.35 * t);
      const [px, py] = [x0 + cx * long * t, y0 + cy * long * t];
      const l = light * (0.75 + 0.5 * next()) * (0.85 + 0.3 * t);
      if (!toothed || reach < 9) leaf(g, px, py, at, reach, Math.max(1.5, (long / pairs) * 0.56), l, 0.3);
      else {
        // each leaflet is itself cut into leaflets
        const n = Math.max(4, Math.round(reach / 5));
        for (let k = 0; k < n; k++) {
          const v = (k + 0.4) / n;
          const len = (long / pairs) * 0.5 * (1 - 0.7 * v) + 1.4;
          for (const e of [-1, 1])
            leaf(
              g,
              px + Math.cos(at) * reach * v,
              py + Math.sin(at) * reach * v,
              at + e * 1.05,
              len,
              len * 0.42,
              l * (0.92 + 0.16 * next()),
              0.3,
            );
        }
        stem(
          g,
          [
            [px, py],
            [px + Math.cos(at) * reach, py + Math.sin(at) * reach],
          ],
          1.6,
          l * 1.1,
        );
      }
    }
  }
  stem(
    g,
    [
      [x0, y0],
      [x0 + cx * long, y0 + cy * long],
    ],
    3,
    light * 0.8,
  );
}

export const undergrowthImage: Painter = (g, side) => {
  const next = seeded(61);
  /** Inside one thing's own part of the sheet, in pixels from its left and top. */
  const within = (name: keyof typeof SHEET, draw: (w: number, h: number) => void) => {
    const [x, y, w, h] = SHEET[name].map((v) => v * side);
    g.save();
    g.beginPath();
    g.rect(x + 1, y + 1, w - 2, h - 2);
    g.clip();
    g.translate(x, y);
    // as little of its colour as can be there, so that a smaller picture of it has no rim of another
    const mean = Math.round(255 * MEAN[name]);
    g.fillStyle = `rgba(${mean},128,128,0.06)`;
    g.fillRect(0, 0, w, h);
    draw(w, h);
    g.restore();
  };
  const up = -Math.PI / 2;

  within('fern', (w, h) => frond(g, w / 2, h - 2, up, h * 0.96, w * 0.46, 16, 0.5, next));
  within('bracken', (w, h) => {
    // broad at the foot of its blade and narrowing to its tip, each of its side fronds a frond itself, held a little up from square and drooping at the end
    const joints = 7;
    for (let i = 0; i < joints; i++) {
      const t = 0.1 + 0.62 * (i / joints) ** 0.92;
      for (const s of [-1, 1])
        frond(
          g,
          w / 2,
          h * (1 - t - 0.012 * s),
          up + s * (1.18 - 0.42 * t + 0.1 * (next() - 0.5)),
          w * (0.5 - 0.52 * t) * (0.92 + 0.14 * next()),
          h * (0.054 - 0.035 * t),
          10 - Math.floor(i / 2),
          0.4 + 0.2 * next(),
          next,
          false,
        );
    }
    frond(g, w / 2, h * 0.31, up, h * 0.29, w * 0.085, 11, 0.55, next, false);
    stem(
      g,
      [
        [w / 2, h],
        [w / 2, h * 0.3],
      ],
      3.4,
      0.4,
    );
  });
  within('bramble', (w, h) => {
    // a cane, shoots off it to either side, and a leaf at every joint of them, with room to see between
    const shoot = (x: number, y: number, a: number, joints: number, step: number, size: number, bend: number): void => {
      const line: [number, number][] = [[x, y]];
      const leaves: [number, number, number, number][] = [];
      for (let i = 0; i < joints; i++) {
        a += bend + (next() - 0.5) * 0.24;
        x += Math.cos(a) * step;
        y += Math.sin(a) * step;
        line.push([x, y]);
        const s = i % 2 ? 1 : -1;
        const big = size * (1.1 - (0.5 * i) / joints) * (0.8 + 0.4 * next());
        leaves.push([x, y, a + s * (0.85 + 0.4 * next()), big]);
        if (i === joints - 1) leaves.push([x, y, a, big * 1.1]);
      }
      stem(g, line, 2.6, 0.36);
      for (const [lx, ly, t, big] of leaves) leaf(g, lx, ly, t, big, big * 0.34, 0.36 + 0.3 * next(), 0.38);
    };
    shoot(w * 0.5, h, up, 11, h * 0.083, h * 0.115, 0);
    for (const [k, s] of [
      [0.2, -1],
      [0.3, 1],
      [0.44, -1],
      [0.53, 1],
      [0.68, -1],
      [0.75, 1],
    ] as const)
      shoot(w * 0.5, h * (1 - k), up + s * 0.8, 5, w * (0.105 - 0.05 * k), h * 0.1, s * 0.06);
  });
  within('bush', (w, h) => {
    // sprays of small leaves standing out of a dark heart, the lit ones over the rest, with the sky seen between them all round the edge
    const spray = (x: number, y: number, a: number, long: number, light: number): void => {
      const leaves = 7;
      const line: [number, number][] = [[x, y]];
      for (let i = 0; i < leaves; i++) {
        a += (next() - 0.5) * 0.3;
        x += (Math.cos(a) * long) / leaves;
        y += (Math.sin(a) * long) / leaves;
        line.push([x, y]);
      }
      stem(g, line, 1.8, 0.24);
      line.forEach(([lx, ly], i) => {
        if (!i) return;
        const size = h * (0.045 + 0.035 * next()) * (1.1 - (0.4 * i) / leaves);
        for (const s of [-1, 1])
          if (next() < 0.8)
            leaf(g, lx, ly, a + s * (0.7 + 0.6 * next()), size, size * 0.34, light * (0.7 + 0.6 * next()));
        if (i === leaves) leaf(g, lx, ly, a, size, size * 0.36, light * 1.15);
      });
    };
    const [cx, cy] = [w / 2, h * 0.5];
    for (let i = 0; i < 90; i++) {
      const [a, r] = [i * 2.4 + next(), Math.sqrt(next()) * 0.27];
      const size = h * (0.06 + 0.04 * next());
      leaf(g, cx + Math.cos(a) * r * w, cy + Math.sin(a) * r * h, next() * 6.3, size, size * 0.36, 0.2 + 0.16 * next());
    }
    const sprays = 34;
    for (let i = 0; i < sprays; i++) {
      const far = i / sprays;
      const a = i * 2.4 + 0.7 * next();
      // the first go furthest and are half in the shade, and the last lie over the heart of it in the light
      const [from, to] = [0.24 * (1 - far) * next() + 0.04, 0.47 - 0.24 * far * next() - 0.1 * next()];
      spray(
        cx + Math.cos(a) * from * w,
        cy + Math.sin(a) * from * h,
        a + (next() - 0.5) * 0.5,
        h * (to - from) * Math.hypot(Math.cos(a) * (w / h), Math.sin(a)),
        0.26 + 0.24 * far + 0.12 * next(),
      );
    }
  });
  within('creeper', (w, h) => {
    // runners from near the foot of it, and leaves all along them, the smaller the nearer to its edge, or each patch of it on the ground was cut off square
    for (let k = 0; k < 6; k++) {
      let [x, y, a] = [w * (0.3 + 0.4 * next()), h * (0.94 - 0.14 * next()), up + (next() - 0.5) * 1.7];
      const line: [number, number][] = [[x, y]];
      const steps = 8 + Math.floor(8 * next());
      for (let i = 0; i < steps; i++) {
        a += (next() - 0.5) * 0.8 + (w / 2 - x) * 0.003;
        x = Math.min(w * 0.9, Math.max(w * 0.1, x + Math.cos(a) * h * 0.062));
        y = Math.max(h * 0.06, y + Math.sin(a) * h * 0.062);
        line.push([x, y]);
      }
      stem(g, line, 2.4, 0.34);
      line.forEach(([px, py], i) => {
        for (const e of [-1, 1]) {
          if (next() < 0.18) continue;
          const room = Math.min(px, w - px, py, h - py) / h;
          const size = Math.min(h * (0.055 + 0.045 * next()) * (1.1 - (0.45 * i) / steps), h * (0.02 + 0.45 * room));
          const t = a + e * (0.7 + 0.8 * next());
          const light = 0.34 + 0.26 * next();
          leaf(g, px, py, t, size * 1.15, size * 0.62, light, 0.3);
          leaf(
            g,
            px + Math.cos(t) * size * 0.3,
            py + Math.sin(t) * size * 0.3,
            t + e * 0.8,
            size * 0.8,
            size * 0.4,
            light * 1.08,
            0.3,
          );
        }
      });
    }
  });
  /** A blade of grass from its foot, bowed over by `bow` of its length, narrowing to a point. */
  const blade = (
    x: number,
    y: number,
    a: number,
    long: number,
    wide: number,
    bow: number,
    low: number,
    high: number,
  ) => {
    const parts = 7;
    let [px, py] = [x, y];
    for (let i = 0; i < parts; i++) {
      const t = i / parts;
      const turn = a + bow * t * t;
      const [qx, qy] = [px + (Math.cos(turn) * long) / parts, py + (Math.sin(turn) * long) / parts];
      g.strokeStyle = ink(low + (high - low) * t ** 0.7, Math.sin(turn) * 0.5, 0.1);
      g.lineWidth = Math.max(0.8, wide * (1 - t * 0.85));
      g.beginPath();
      g.moveTo(px, py);
      g.lineTo(qx, qy);
      g.stroke();
      [px, py] = [qx, qy];
    }
    return [px, py] as const;
  };
  within('tuft', (w, h) => {
    // a lock of it and not a fan: blades nearly side by side from a narrow foot, no two as long, bowed over the more the further out they are, and parted toward their tips so that what is behind them is seen between
    g.lineCap = 'butt';
    const blades = 44;
    for (let i = 0; i < blades; i++) {
      const side = next() * 2 - 1;
      const far = i / blades;
      blade(
        w * (0.5 + side * 0.13),
        h,
        up + side * 0.13 + (next() - 0.5) * 0.1,
        h * (0.4 + 0.58 * next()) * (1 - 0.24 * side * side),
        2 + 1.1 * next(),
        side * 0.42 + (next() - 0.5) * 0.5,
        0.2 + 0.14 * far,
        0.36 + 0.36 * next() + 0.12 * far,
      );
    }
  });
  within('mound', (_, h) => {
    // a tuft from straight over it: its blades fall away all round from a heart that is in their own shade, no two as far, each curled some way of its own,
    // and go into the shade again under each other where they end
    g.lineCap = 'butt';
    const parting = next() * 6;
    const [parts, tufts] = [8, 190];
    for (let i = 0; i < tufts; i++) {
      let a = next() * Math.PI * 2;
      const far = i / tufts;
      // the last are drawn over the first, and begin nearer the heart
      const from = h * 0.2 * (1 - far) * next();
      let [x, y] = [h * 0.5 + Math.cos(a) * from, h * 0.5 + Math.sin(a) * from];
      const most = h * (0.4 + 0.05 * Math.sin(a * 3 + parting) + 0.035 * Math.sin(a * 7 - parting)) - from;
      const long = most * (0.2 + 0.85 * next()) * (1 - 0.3 * far);
      const [curl, bright, wide] = [(next() - 0.5) * 1.5, 0.42 + 0.34 * next(), 1.2 + 0.9 * next()];
      for (let k = 0; k < parts; k++) {
        const t = (k + 0.5) / parts;
        const out = Math.hypot(x / h - 0.5, y / h - 0.5) / 0.45;
        a += (curl * t) / parts;
        const [qx, qy] = [x + (Math.cos(a) * long) / parts, y + (Math.sin(a) * long) / parts];
        const light =
          (0.22 + (bright - 0.22) * Math.sin(Math.PI * Math.min(1, 0.12 + 0.75 * t))) * (1.12 - 0.5 * out * out);
        g.strokeStyle = ink(light, Math.cos(a) * 0.4, Math.sin(a) * 0.4);
        g.lineWidth = Math.max(0.8, wide * (1 - t * 0.7));
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(qx, qy);
        g.stroke();
        [x, y] = [qx, qy];
      }
    }
  });
  within('rush', (w, h) => {
    g.lineCap = 'butt';
    for (let i = 0; i < 42; i++) {
      const side = next() * 2 - 1;
      // the tallest of them in the middle, or a stand of them is cut off level
      const long = h * (0.42 + 0.55 * next()) * (1 - 0.34 * side * side);
      const light = 0.36 + 0.26 * next();
      const [x, y] = [w * (0.5 + side * 0.24), h];
      const a = up + side * 0.05 + (next() - 0.5) * 0.05;
      blade(x, y, a, long, 1.7 + 0.8 * next(), side * 0.08, 0.2, light);
      // a brown head stands out of one in three, a hand under its tip
      if (i % 3 === 0) {
        g.fillStyle = ink(0.24, side > 0 ? 0.3 : -0.3, 0);
        g.beginPath();
        g.ellipse(x + Math.cos(a) * long * 0.82 + 2, y + Math.sin(a) * long * 0.82, 2.6, 5.5, 0, 0, 7);
        g.fill();
      }
    }
  });
  within('dock', (w, h) => {
    leaf(g, w / 2, h - 1, up, h * 0.97, w * 0.6, 0.5, 0.35);
    g.lineWidth = 1;
    for (let i = 1; i < 10; i++)
      for (const s of [-1, 1]) {
        g.strokeStyle = ink(0.6, 0, 0);
        g.beginPath();
        g.moveTo(w / 2, h * (1 - i * 0.085));
        g.lineTo(w / 2 + s * w * 0.4 * Math.sin((i / 10) * Math.PI), h * (1 - i * 0.085 - 0.09));
        g.stroke();
      }
  });
  within('twig', (w, h) => {
    const branch = (x: number, y: number, a: number, long: number, wide: number, deep: number): void => {
      const [ex, ey] = [x + Math.cos(a) * long, y + Math.sin(a) * long];
      stem(
        g,
        [
          [x, y],
          [ex, ey],
        ],
        wide,
        0.4 + 0.2 * next(),
      );
      if (deep)
        for (let i = 0; i < 3; i++)
          branch(
            x + (ex - x) * (0.4 + 0.3 * i),
            y + (ey - y) * (0.4 + 0.3 * i),
            a + (i % 2 ? 1 : -1) * (0.4 + 0.4 * next()),
            long * 0.55,
            wide * 0.6,
            deep - 1,
          );
    };
    branch(w / 2, h, up, h * 0.5, 5, 3);
  });
  // a sword of a leaf, from its foot on the left to its tip on the right, all of it there: its shape is cut by the mesh
  within('sword', (w, h) => {
    for (let i = 0; i < 26; i++) {
      const v = i / 25;
      g.fillStyle = ink(0.4 + 0.14 * next() + 0.16 * Math.abs(v - 0.5), 0, (v - 0.5) * 0.9);
      g.fillRect(0, v * h - 1, w, h / 12);
    }
  });
};
