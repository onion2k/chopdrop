import { SHORE, WATERS } from '../clear-water';
import { OURS, oursWGSL } from '../ours';
import { LANE } from './air';
import { swap, swapBetween } from '../splices';
import { GROUND_BINDINGS, ON_THINGS } from './clouds';

/** A colour as the shader has it. */
const colour = (c: readonly number[]) => `vec3f(${c.map((v) => v.toFixed(5)).join(', ')})`;

/** The share of the sky that is seen in fresh water from over it, by day and by night, and how much more or less of it there is where a ripple leans. */
const SKY_IN = { day: 0.115, night: 0.75, byDay: 0.1, byNight: 0.24 } as const;

/** How high the moon is, by the up of the way to it, where its path begins to be that of a high one, and where it wholly is. */
export const HIGH = { from: 0.23, to: 0.36 } as const;

/** How much of the beam's light water gives back for its colour, against what it gives back of the sun's and the sky's. */
const BEAM_IN = 0.3;

/**
 * The water: waves, froth and the light on its bed off the picture of water that is baked with the ground's, and what stands round it
 * seen in it, found in the frame already drawn.
 */
const WATER =
  /* wgsl */ `
const WAVES: i32 = 9;
` +
  /** What the sea comes to where it is deep, which a river is brought to as it comes down to it: with a colour of its own to its end there was a line across its mouth. */
  `const WT_SEA = ${colour(WATERS.sea.deep)};
const WT_RIVER = ${colour(WATERS.rivers.deep)};
` +
  /** The slope of the water about a place, from swell to ripple; the finer go as a pixel comes to hold them, and of the finest there is so much as `fine`, 0 to 1. */
  `fn wtSlope(p: vec2f, t: f32, dx: vec2f, dy: vec2f, fine: f32) -> vec2f {
  let a = textureSampleGrad(groundTexture, groundSampler, p / 31.0 + vec2f(0.013, 0.008) * t, WAVES, dx / 31.0, dy / 31.0).xy - 0.5;
  let b = textureSampleGrad(groundTexture, groundSampler, vec2f(p.y, -p.x) / 13.0 + vec2f(-0.021, 0.027) * t, WAVES, vec2f(dx.y, -dx.x) / 13.0, vec2f(dy.y, -dy.x) / 13.0).xy - 0.5;
  var s = a * 0.8 + vec2f(-b.y, b.x) * 0.75;
  if (fine > 0.05) {
    let c = textureSampleGrad(groundTexture, groundSampler, p / 4.7 + vec2f(0.06, -0.047) * t, WAVES, dx / 4.7, dy / 4.7).xy - 0.5;
    s += c * fine * 0.75 * (0.1 + 1.8 * mtBroad(p / 370.0 + t * 0.006, 1.0).r);
  }
  return s * 2.0;
}
fn wtLight(p: vec2f, t: f32, dx: vec2f, dy: vec2f) -> f32 {
  let a = textureSampleGrad(groundTexture, groundSampler, p / 9.0 + vec2f(0.021, 0.012) * t, WAVES, dx / 9.0, dy / 9.0).a;
  let b = textureSampleGrad(groundTexture, groundSampler, vec2f(-p.y, p.x) / 7.1 + vec2f(-0.017, 0.022) * t, WAVES, dx / 7.1, dy / 7.1).a;
  return min(a, b) * 1.6 + a * b;
}
fn wtStrands(w: vec3f, step: f32, t: f32, level: f32) -> f32 {
  let way = vec2f(cos(step * 0.19634954), sin(step * 0.19634954));
  let across = dot(w.xy, vec2f(-way.y, way.x)); let down = (dot(w.xy, way) - w.z) * 0.7;
  return textureSampleLevel(groundTexture, groundSampler, vec2f(across / 3.3, down / 26.0 - t * 0.2), WAVES, level).b * 0.55
    + textureSampleLevel(groundTexture, groundSampler, vec2f(across / 1.25 + 0.4, down / 11.0 - t * 0.47), WAVES, level).b * 0.45;
}
` +
  /**
   * Water falling, by how white it is at a place, 0 to 1: long strands drawn down it. The way down is one of thirty-two, and how far down is by the height
   * and the way along alike: by the very way the sheet falls here and there, the strands broke wherever it turned. Where it turns from one of
   * those to the next the one gives way to the other.
   */
  `fn wtStreaks(w: vec3f, n: vec3f, t: f32, foot: f32) -> f32 {
  let turn = atan2(n.y, n.x) * 5.0929582; let first = floor(turn); let over = smoothstep(0.3, 0.7, turn - first);
  let level = clamp(log2(foot * 420.0), 0.0, 6.0);
  if (over <= 0.0) { return wtStrands(w, first, t, level); }
  if (over >= 1.0) { return wtStrands(w, first + 1.0, t, level); }
  return mix(wtStrands(w, first, t, level), wtStrands(w, first + 1.0, t, level), over);
}
` +
  /** How much of a froth of so much, 0 to 1, is white just here: nothing at 0, lace, and then all of it. */
  `fn wtFroth(p: vec2f, much: f32, dx: vec2f, dy: vec2f) -> f32 {
  let a = textureSampleGrad(groundTexture, groundSampler, p / 5.3, WAVES, dx / 5.3, dy / 5.3).b;
  let b = textureSampleGrad(groundTexture, groundSampler, vec2f(p.y, -p.x) / 17.0, WAVES, dx / 17.0, dy / 17.0).b;
  let lace = a * 0.62 + b * 0.38;
  return smoothstep(1.02 - much, 1.32 - much, lace + 0.12) * min(1.0, much * 1.6);
}
` +
  /** A line of surf at `d` from the land, so much of its `ride` in from where it breaks to where it runs out: white at its front, and thinning behind it to seaward. */
  `fn wtBreaker(d: f32, ride: f32) -> f32 {
  let behind = d - 4.4 * (1.0 - ride) + 0.3;
  return smoothstep(-0.1, 0.12, behind) * exp(-max(behind, 0.0) * 1.0) * smoothstep(0.0, 0.4, ride) * (1.0 - smoothstep(0.8, 1.0, ride));
}
` +
  /**
   * The water under a rotor, which is told as the first of the rings, of no age: how it tilts, how rough it is and how white. It is scored outward
   * by the air running over it, in ripples too short to run far and streaks of froth between them, round a place in the middle where the air comes
   * straight down. It goes round by whole turns of the picture, or there would be a seam behind the helicopter.
   */
  `fn wtBlown(p: vec2f, t: f32, foot: f32) -> vec4f {
  let hub = cw.rings[0];
  if (hub.z >= 0.0) { return vec4f(0.0); }
  let out = p - hub.xy; let r = length(out);
  if (r > 20.0) { return vec4f(0.0); }
  let way = out / max(r, 0.1); let turn = atan2(out.y, out.x) / 6.2831853;
  // its edge is ragged, and goes in and out with the gusts of it
  let gust = 0.5 + 0.5 * sin(turn * 18.849556 + t * 2.1 - r * 0.35) * sin(turn * 31.415927 - t * 1.3 + r * 0.2);
  let hard = hub.w * smoothstep(0.4, 3.5, r) * (1.0 - smoothstep(6.0 + 5.0 * gust, 12.0 + 8.0 * gust, r));
  if (hard <= 0.01) { return vec4f(0.0); }
  // each is read once for the ripples of it and for its lace: the white is torn off them, and is thin, since most of what is seen is the ripples
  let a = textureSampleLevel(groundTexture, groundSampler, vec2f(turn * 6.0, r / 3.4 - t * 1.3), WAVES, clamp(log2(foot * 300.0), 0.0, 6.0)).xy - 0.5;
  let b = textureSampleLevel(groundTexture, groundSampler, vec2f(turn * 23.0 + 0.4, r / 2.6 - t * 1.6), WAVES, clamp(log2(foot * 520.0), 0.0, 6.0)).xyz - vec3f(0.5, 0.5, 0.0);
  let c = textureSampleLevel(groundTexture, groundSampler, p / 3.7 + vec2f(0.05, 0.03) * t, WAVES, clamp(log2(foot * 280.0), 0.0, 6.0)).b;
  let tilt = way * (a.x * 1.7 + b.x * 1.6) + vec2f(-way.y, way.x) * (a.y * 0.5 + b.y * 0.7);
  let white = smoothstep(0.5, 0.85, b.z * 0.5 + c * 0.5 + 0.1 * hard) * smoothstep(3.0, 6.5, r) * (1.0 - smoothstep(8.0, 15.0, r));
  return vec4f(tilt * hard, hard, white * hard);
}
` +
  /**
   * What is seen along a ray off the water, found by walking it through the frame: its colour, and how sure it is. A step is one read of
   * the depth: the ray is a straight line in the camera's own space, and so is told against it without turning either back into a place.
   * One that leaves the frame at a side goes on along the edge of it, or a mirrored hill ended in a wedge there.
   */
  `fn wtSeen(start: vec3f, way: vec3f, px: vec2f) -> vec4f {
  let c0 = frame.viewProj * vec4f(start, 1.0); let c1 = frame.viewProj * vec4f(way, 0.0);
  // how a depth in the frame is a distance ahead: z = a + b / w
  let a = c1.z / select(c1.w, 1e-6, abs(c1.w) < 1e-6); let b = c0.z - a * c0.w;
  var t0 = 0.0;
  // a step is as long as the water is far, or a far lake's rays give out before the hills over it and its mirror ends in a ragged line
  var t = max(2.0, c0.w * 0.022) * (1.0 + 0.12 * grainAt(px));
  for (var i = 0; i < 7; i++) {
    let c = c0 + c1 * t;
    if (c.w <= 0.1) { break; }
    let uv = vec2f(clamp(c.x / c.w * 0.5 + 0.5, 0.004, 0.996), 0.5 - c.y / c.w * 0.5);
    if (uv.y <= 0.0 || uv.y >= 1.0 || abs(c.x) > 1.6 * c.w) { break; }
    let d = textureLoad(opaqueDepth, vec2i(uv * cw.screen.xy), 0).r;
    let behind = c.w - b / (d - a);
    // and what stands nearer the eye than the water the ray left cannot have been met by it: it only hides what was, as the helicopter does the far bank of a lake
    let nearest = min(c0.w, c.w) - 1.0;
    if (d < 1.0 && behind > 0.0 && behind < 2.0 + (t - t0) * 2.2 && c.w - behind > nearest) {
      // halved down on to it, or the grain of the first step shows on the water as dots
      var lo = t0; var hi = t; var hit = uv;
      for (var j = 0; j < 4; j++) {
        let mid = 0.5 * (lo + hi); let e = c0 + c1 * mid;
        let u = vec2f(clamp(e.x / e.w * 0.5 + 0.5, 0.004, 0.996), clamp(0.5 - e.y / e.w * 0.5, 0.0, 0.999));
        let z = textureLoad(opaqueDepth, vec2i(u * cw.screen.xy), 0).r;
        let there = b / (z - a);
        if (z < 1.0 && e.w > there && there > nearest) { hi = mid; hit = u; } else { lo = mid; }
      }
      return vec4f(textureLoad(opaque, vec2i(hit * cw.screen.xy), 0).rgb, smoothstep(0.0, 0.08, min(hit.y, 1.0 - hit.y)));
    }
    t0 = t; t *= 2.05;
  }
  return vec4f(0.0);
}
` +
  /**
   * How the waves of a far sea catch the light, by dashes that lie across the way to the sun and are as long and as deep as the eye can tell apart
   * there: `share` of them are turned as they must be. In the middle of the path they run together, and to its sides there are fewer
   * and fewer of them, which is all the edge it has: drawn as so much light at each place, the path was a block with upright sides.
   */
  `fn wtDashes(p: vec2f, sun: vec2f, wide: f32, deep: f32, t: f32, share: f32) -> f32 {
  let q = vec2f(dot(p, vec2f(-sun.y, sun.x)), dot(p, sun));
  let size = vec2f(log2(max(wide, 0.02)), log2(max(deep, 0.02))); let whole = floor(size); let part = size - whole;
  // each is laid at twice the size at every doubling of how far off it is, and the one hands over to the other
  let a = textureSampleLevel(groundTexture, groundSampler, q / exp2(whole) + vec2f(0.0, t * 0.11), WAVES, 0.0).b;
  let b = textureSampleLevel(groundTexture, groundSampler, q / exp2(whole + 1.0) + vec2f(0.4, -t * 0.07), WAVES, 0.0).b;
  let least = mix(0.86, 0.4, share);
  return smoothstep(least, least + 0.2, mix(a, b, max(part.x, part.y))) * share;
}
` +
  /**
   * The sun given back by waves too small to be drawn: how many of them lie as they must to send it here, their slopes scattered round the slope that
   * is drawn. Near, it is a glitter; far off, the path of light that runs to the horizon, which is narrow there and wide under the eye.
   */
  `fn wtGlint(v: vec3f, toSun: vec3f, drawn: vec2f, scatter: f32) -> f32 {
  let h = normalize(v + toSun);
  let off = h.xy / max(h.z, 0.05) - drawn;
  let mirrored = 0.02 + 0.98 * pow(1.0 - max(dot(v, h), 0.0), 5.0);
  return mirrored * exp(-dot(off, off) / (2.0 * scatter)) / (25.0 * scatter * max(v.z, 0.08));
}
` +
  /**
   * How much of the sky fresh water gives back to an eye over it. As flat as glass it would give next to none, and be a dark stain on the grass: its
   * ripples tilt some of it to the eye, the more of it the further they `lean`. That goes by a slope that never quite levels off, since held between
   * a least and a most nearly all the water would be at the one or the other, two flat tones with an edge between. By night it is what there is to see of a lake at all.
   */
  `fn wtShare(lean: f32, dark: f32) -> f32 { return mix(${SKY_IN.day}, ${SKY_IN.night}, dark) + mix(${SKY_IN.byDay}, ${SKY_IN.byNight}, dark) * lean / (0.45 + abs(lean)); }
` +
  /**
   * What the beam under the helicopter's nose throws on the water at a place that faces `n`, spent on the way there as the scene's lamps are. It is always the
   * first of them (`lamps.ts`), and the one that has to show on deep water, where there is no bed to be lit: it is how high the bucket hangs over a lake.
   */
  `fn wtBeam(w: vec3f, n: vec3f) -> vec3f {
  // with no lamp lit there is nothing in the first of them to be read
  if (frame.lightCount < 1.0) { return vec3f(0.0); }
  let p = points[0]; let to = p.position - w; let d2 = dot(to, to); let way = to / sqrt(d2);
  // spent on the way as the renderer spends any lamp's
  let reach = max(1.0 - d2 / (p.radius * p.radius), 0.0);
  return p.colour * (p.intensity * smoothstep(p.cosOuter, p.cosInner, -dot(way, p.direction)) * max(dot(n, way), 0.0) * reach * reach / (1.0 + d2 / (frame.falloffHalf * frame.falloffHalf)) * ${BEAM_IN});
}
`;

/** The water's shader with the above in it. */
export function wet(code: string): string {
  code = swap(code, 'fn sunReaches(', `${GROUND_BINDINGS}${oursWGSL(OURS.scene)}${ON_THINGS}${WATER}\nfn sunReaches(`);
  // nothing here is told by where on its own mesh it is, and a fall by which way the sheet lies, which the swell's normal is put in the place of
  code = swap(code, 'out.local = position;', 'out.local = normal;');
  code = swap(
    code,
    'let slope = waterSlope(in.world.xy * in.pattern.y, frame.spare0 * in.pattern.z, perPixel * in.pattern.y);\n  let n0 = normalize(in.normal);\n',
    `let wdx = dpdx(in.world.xy); let wdy = dpdy(in.world.xy);
  let falling = normalize(in.local);
  // and how white it is where a fall lands, which is how much longer than one the sheet's way up is told: see \`falls.ts\`
  let told = length(in.local) - 1.0; let boils = max(told, 0.0);
  // how far the water is from the sea's own level: the sea has the colour, the clearness and the surf of a sea, and what is over it has none of them
  // but for what a river has brought down to it, which is told by a way up shorter than one, and goes out into it torn: see \`mouths.ts\`
  var fresh = smoothstep(0.3, 2.0, in.world.z);
  if (told < -0.004) {
    let brought = -2.0 * told; let mixed = mtBroad(in.world.xy / 37.0 + vec2f(frame.spare0 * 0.003, 0.0), 0.0);
    fresh = max(fresh, smoothstep(0.05, 0.85, brought + (mixed.g * 0.6 + mixed.a * 0.4 - 0.5) * 2.2 * brought * (1.0 - brought) * 2.0));
  }
  let distant = distance(in.world, frame.camPos);
  // the water under a rotor is worked out first, since what the air does to it is in the place of its own finest ripples
  var blown = vec4f(0.0);
  if (cw.ringShape.x > 0.5) { blown = wtBlown(in.world.xy, frame.spare0, perPixel); }
  let slope = wtSlope(in.world.xy, frame.spare0 * in.pattern.z, wdx, wdy, select(0.0, 1.0 - blown.z, ours.ripples > 0.5));
  // far off, where the sheet's squares are wider than the swell can be laid on, it is flat, or the light curled on every square
  let n0 = normalize(mix(in.normal, vec3f(0.0, 0.0, 1.0), smoothstep(180.0, 450.0, distant)));
  let toSun = normalize(frame.sunDir);
  // what the clouds let by of the sun, which the land has too
  let clouded = mtSun(in.world, toSun, frame.spare0);
`,
  );
  // the rings are broken by the water they run over, and what the rotor does under it is drawn with them
  code = swap(
    code,
    '    let rs = clearRings(in.world.xy, perPixel);\n',
    `    var rs = clearRings(in.world.xy, perPixel);
    if (dot(rs, rs) > 1e-6) {
      rs *= smoothstep(0.3, 0.62, textureSampleLevel(groundTexture, groundSampler, in.world.xy / 4.1 + frame.spare0 * 0.05, WAVES, clamp(log2(perPixel * 250.0), 0.0, 6.0)).b);
    }
`,
  );
  code = swap(
    code,
    '* cw.ringShape.y;\n  }\n',
    `* cw.ringShape.y;
    rn += normalize(in.tx) * -blown.x + normalize(in.ty) * -blown.y;
  }
`,
  );
  // the light on the bed: a net of it, finer than it was, gone within a few metres
  code = swapBetween(
    code,
    '    let cell = ',
    '    let over = max(in.world.z - floor1.z',
    '0.0;\n    let line = wtLight(floor1.xy, frame.spare0, wdx, wdy);\n',
  );
  code = swapBetween(code, 'exp2(-over / ', ' * sun', '2.2) * smoothstep(0.02, 0.5, over) * clouded * 0.75');
  code = swap(code, ' * CLEAR_SUN;', ' * CLEAR_SUN * clouded + beam * mix(0.35, 1.0, fresh);');
  code = swap(code, '  let lightOn = ', '  let beam = wtBeam(in.world, n);\n  let lightOn = ');
  // fresh water is of its own colour and holds more of what is in it, and is brought to the sea's as it comes down to it
  code = swapBetween(code, 'let body = ', ';', 'mix(WT_SEA, select(in.second, WT_RIVER, told < -0.004), fresh)');
  code = swap(code, 'let lasts = cw.water.x * mix(', 'let lasts = cw.water.x * mix(1.0, 0.55, fresh) * mix(');
  // by night a lake is seen by what it has of the pale sky low down, which is all the light there is in it: from over it there is only the black overhead
  code = swapBetween(
    code,
    'let folded = vec3f(rd.xy, ',
    ');',
    'mix(abs(rd.z), max(abs(rd.z) * 0.12, 0.03), fresh * ours.dark)',
  );
  code = swap(
    code,
    'sky = sky * cw.tint.rgb; }\n',
    `sky = sky * cw.tint.rgb; }
  // what stands over it is seen in the water as it lies, and not in the rotor's rings on it; and not at all where they are hard on each other
  let calm = normalize(n0 - (normalize(in.tx) * slope.x + normalize(in.ty) * slope.y) * in.pattern.w * 0.3);
  let still = reflect(-v, calm);
  // only where it mirrors enough to be seen, and near enough to land for there to be any
  let shown = smoothstep(0.52, 0.42, ndv) * (1.0 - smoothstep(700.0, 900.0, distant)) * (1.0 - blown.z);
  if (ours.ripples > 0.5 && shown > 0.03) {
    let seenIn = wtSeen(in.world, normalize(vec3f(still.xy, max(still.z, 0.03))), px);
    sky = mix(sky, seenIn.rgb, seenIn.a * shown);
  }
`,
  );
  // the light on a bed is gone long before this, and so is the reading of the sun's shadow for it
  code = swap(
    code,
    'cw.foam.w > 0.0 && depth < 1.0',
    'cw.foam.w > 0.0 && depth < 1.0 && in.world.z - floor1.z < mix(9.0, 5.0, fresh)',
  );
  // and there is no froth so far from a shore, nor on what is not thin, nor falls
  code = swap(
    code,
    '  if (width > 0.0 && inField) {',
    '  if (width > 0.0 && inField && shore > 14.0 && stand > 0.6 && falling.z > 0.985 && boils <= 0.0) {\n    colour = mix(colour, cw.foam.rgb * white * frame.exposure * (0.5 + 0.14 * blown.w), blown.w * 0.3);\n  } else if (width > 0.0 && inField) {',
  );
  // no glitter is asked for, and its waves were worked out all the same
  code = swapBetween(code, 'let fine = ', ';', 'vec2f(0.0)');
  code = swap(
    code,
    'colour = mix(colour, sky, reflectance * CLEAR_MIRROR * cw.mirror.x * mirror);',
    `let tilted = fresh * wtShare(dot(slope, vec2f(0.8, 0.6)), ours.dark);
  // by night what a lamp lights under it is hardly the less for what is mirrored on it
  let given = max(reflectance * mix(1.2, 0.75, blown.z), tilted) * CLEAR_MIRROR * cw.mirror.x * mirror;
  colour = colour * (1.0 - given * (1.0 - 0.7 * fresh * ours.dark)) + sky * given;
  // the beam broken on the ripples that lean the furthest toward it, of which there are few but where the rotor stirs them
  if (beam.x > 0.0) {
    let turned = clamp(dot(n.xy, normalize(points[0].position.xy - in.world.xy)) / in.pattern.w, 0.0, 1.0);
    colour += beam * turned * turned * turned * 0.07 * frame.exposure;
  }`,
  );
  // a bed is wet, and so darker than the same ground dry
  code = swap(code, 'var colour = below * ', 'var colour = below * 0.74 * ');
  // the sun in it, gold where it is low and silver where it is the moon, and held to that or it is all a white with a hard edge: near, off ripples a stride long as well as those that are drawn, and farther off, where they are under a pixel, by how many of them there are
  code = swap(
    code,
    'let lobe = pow(max(dot(rd, normalize(frame.sunDir)), 0.0), cw.extra.y);',
    `var drawn = n.xy / max(n.z, 0.2);
    // with the moon high its path is short and broad, and the most of what lies in it leans well enough to be as bright as it may be, which is a slab of foil: it
    // takes a truer lean then, and what is near gives way to what is far over a longer stretch, or there is a line where the one becomes the other
    let high = ours.dark * smoothstep(${HIGH.from}, ${HIGH.to}, toSun.z);
    let nearby = 1.0 - smoothstep(mix(0.03, 0.015, high), mix(0.3, 0.6, high), perPixel);
    let half = v + toSun; let astray = half.xy / max(half.z, 0.05) - drawn;
    // only where such ripples could turn it to the eye at all, which is not most of the water
    if (nearby > 0.0 && ours.ripples > 0.5 && dot(astray, astray) < 0.2) {
      let f = textureSampleLevel(groundTexture, groundSampler, in.world.xy / 1.9 + vec2f(-0.11, 0.16) * frame.spare0, WAVES, clamp(log2(perPixel * 540.0), 0.0, 6.0)).xy - 0.5;
      let g = textureSampleLevel(groundTexture, groundSampler, vec2f(in.world.y, -in.world.x) / 3.3 + vec2f(0.09, 0.05) * frame.spare0, WAVES, clamp(log2(perPixel * 310.0), 0.0, 6.0)).xy - 0.5;
      drawn += (f + vec2f(-g.y, g.x)) * 0.5 * nearby;
    }
    var lobe = 0.0;
    if (nearby > 0.0) { lobe = wtGlint(v, toSun, drawn, mix(0.0022, 0.0014, high)) * mix(1.0, 0.2, high); lobe = lobe / (1.0 + lobe * 0.16) * nearby; }
    // the farther off, the less of what the waves scatter is to the sides of the way to the sun, so that the path draws in to the horizon
    let path = exp(-dot(astray, astray) / mix(0.026, 0.012, smoothstep(150.0, 2500.0, distant)));
    if (nearby < 1.0 && path > 0.01) {
      let sunward = normalize(toSun.xy + vec2f(1e-5, 0.0));
      let glance = 0.02 + 0.98 * pow(1.0 - max(dot(v, normalize(half)), 0.0), 5.0);
      lobe += wtDashes(in.world.xy, sunward, perPixel * max(v.z, 0.01) * 160.0, perPixel * 26.0, frame.spare0, path) * (1.0 - nearby) * 12.0 * sqrt(glance);
    }
    let whites = dot(frame.sunColour, vec3f(0.2126, 0.7152, 0.0722)) * cw.extra.x * frame.exposure;
    let most = mix(${LANE.sun}, ${LANE.sun * 5}, smoothstep(0.12, 0.5, frame.sunDir.z)) * mix(1.0, ${(LANE.moon / LANE.sun).toFixed(3)}, ours.dark);
    lobe = lobe * clouded; lobe = lobe / (1.0 + lobe * whites / most);`,
  );
  // a low sun lays the longest path of all: it is faded at the horizon and not all the way down to it
  code = swapBetween(code, 'sunReaches(in.world) * ', ' * frame.exposure;', 'smoothstep(0.0, 0.07, frame.sunDir.z)');
  // by the moon white water is a paler grey than what is round it, and lit as the rest is it shone like a lamp
  code = swap(
    code,
    '  let away = ',
    `  // and from far up the valley, or with the sun down on the hills, a fall is less than white, or it was a mark on the hill and not water
  let white = lightOn * mix(1.0, 0.4, ours.dark) * mix(1.0, mix(1.0, 0.62, smoothstep(110.0, 300.0, distant)) * mix(0.4, 1.0, smoothstep(0.0, 0.4, toSun.z)), smoothstep(0.9, 2.2, in.world.z));
  let away = `,
  );
  // the froth, all of it lace and none of it a line
  return swapBetween(
    code,
    '    let ringed = ',
    '  } else if (width > 0.0) {',
    `0.0;
    let lit = white * frame.exposure;
    let fall = smoothstep(0.985, 0.86, falling.z);
    // the sea alone has a surf; what is near no sea and called a shore is a river coming down
    let sea = 1.0 - smoothstep(0.9, 2.2, in.world.z);
    let spill = (1.0 - sea) * (1.0 - smoothstep(0.6, 4.0, shore + (noise - 0.5) * 2.0));
    // a river's white goes down with it, in two goes that hand over to each other, or it would be drawn out for ever
    let churned = clamp(boils * 1.5 + (noise - 0.5) * 0.7, 0.0, 1.0) * smoothstep(0.0, 0.25, boils);
    let pours = max(max(spill, smoothstep(0.03, 0.3, fall) * (1.0 - sea)), churned);
    let down = falling.xy / max(length(falling.xy), 0.05) * min(1.0, length(falling.xy) * 6.0) * 5.0;
    let turn1 = fract(frame.spare0 * 0.55); let turn2 = fract(frame.spare0 * 0.55 + 0.5);
    let place = in.world.xy + vec2f(frame.spare0 * 0.12, noise * 0.4) * (1.0 - pours);
    // the surf comes in a line at a time, each broken along the beach, and leaves a lace of itself behind; against a rock it does not run
    let along = mtBroad(in.world.xy / 260.0 + 0.3, 1.0).g;
    let ride = fract(frame.spare0 * 0.09 + along * 3.0);
    let d2 = shore + wobble * 0.9;
    let shelf = 1.0 - 0.6 * smoothstep(0.5, 1.1, stand * SHORE_METRE / max(shore, 0.4));
    let rollers = max(wtBreaker(d2, ride), wtBreaker(d2, fract(ride + 0.5))) * shelf;
    let lap = (1.0 - smoothstep(0.0, 1.5, d2)) * (0.2 + 0.16 * sin(frame.spare0 * 0.7 + along * 30.0));
    let bank = 1.0 - smoothstep(0.02, 0.3, stand + (noise - 0.5) * 0.35);
    let much = min(max(max(rollers * 0.62, lap) * (1.0 - 0.7 * bank) * sea, max(pours * 0.56, churned * 0.63) * mix(1.0 - bank, smoothstep(0.0, 0.14, stand + (noise - 0.5) * 0.12), pours)), 0.7);
    var froth = wtFroth(place - down * turn1 * pours, much, wdx, wdy);
    if (pours > 0.02) { froth = mix(froth, wtFroth(place * 0.9 + 3.7 - down * turn2 * pours, much, wdx, wdy), abs(turn1 * 2.0 - 1.0)); }
    // where it falls it is drawn out into strands: few and thin where it goes over the lip and is still green, whiter as it goes, torn at
    // its edges, with the wet stone seen between them
    let drop = smoothstep(0.02, 0.16, fall) * (1.0 - sea);
    var torn = 0.5;
    if (drop > 0.01) {
      let bare = mix(0.66, 0.4, max(smoothstep(0.1, 0.9, fall), churned));
      torn = smoothstep(bare - 0.1, bare + 0.24, wtStreaks(in.world, falling, frame.spare0, perPixel));
      froth = mix(froth, torn * smoothstep(0.05, 0.7, stand + (torn - 0.5) * 0.7), drop);
    }
    froth = max(froth, blown.w * 0.34);
    // thin water is hardly there: it ends on the wet ground and not in a line, and is no darker than that ground at the very last of it
    let film = mix(1.0, 0.8, smoothstep(0.0, 0.12, stand + (noise - 0.5) * 0.12));
    colour = mix(textureLoad(opaque, vec2i(px), 0).rgb * film, colour, smoothstep(0.0, 0.35, stand));
    colour = mix(colour, cw.foam.rgb * lit * 0.55, much * 0.1 * (1.0 - drop));
    // foam is bubbles and holes, and none of it as white as paper
    colour = mix(colour, cw.foam.rgb * lit * mix((0.5 + 0.4 * froth) * (1.0 - 0.25 * pours), 0.3 + 0.42 * torn, drop), froth * mix(0.9, 0.86, drop));
`,
  ).replaceAll('SHORE_METRE', SHORE.scale.toFixed(2));
}
