import { TEXTURE_SPLICES } from 'artshape-render/game/texture';
import { LAYER } from '../detail';
import { GROUND_MAP, OPEN, SHUT } from '../ground-map';
import { swap } from '../splices';

/**
 * The land: close detail under the island's own picture, by what the ground is and how steep. It is half of what is seen and is drawn by the
 * pixel, so it is what the frame's time goes on: a picture is read by a level worked out once for all of them and not by its slopes, which
 * costs a third of the reading; stone is read from the one side it is seen to face, and from two only in the narrow band where it faces both; and what is
 * finer than a pixel is not read.
 *
 * That band is mixed, and not a scatter of pixels of the one and the other. A share of the pixels evens out where the two are nearly alike, as two tiles
 * of turf are; but the one side of a stone may be in the sun where the other is in shade, and too few frames fall near the middle of any one pixel to even
 * that out: it settles to a weave. It lies along the stone's own cracks, which hides it. A cliff's picture passes from its low size to its high one the same way.
 *
 * One thing lies over another as it does, from the bottom up: earth and broken stone, sand, grass, what falls from trees, the living rock, and snow. Each
 * comes through where it stands highest, by the grain of its own picture, so that turf thins out into gravel and gravel into the cracks of a cliff, and
 * nowhere is there a line where the one stops.
 *
 * Whatever is read from above is leaned with the height, or a cliff would be one long streak; and leaned to the side the triangle itself falls away to, since
 * along a spine the smoothed way is up and not out, and a face would be read standing still. A mountain is of greater forms than a sea cliff or a knoll, through beds
 * that dip one way across the whole island. The sand is wet as far up as the last wave came, by an edge of its own and not the line where the water's level cuts the
 * land's triangles. The snow is old and packed by the wind: it lies on what will hold it and in the clefts a good way below that, drifted, blue in its hollows, and
 * dirty where it is thin.
 *
 * What gives a face its size is that its great forms are the strongest thing on it. Each hollow a metre across is in three of the pictures and leans to the sun besides, so
 * each of those says only a little: said in full by them all, every metre went from white to black, and the mountain was marble. The clean slabs are smoother than the
 * broken stone beside them.
 *
 * How far a thing that is `much` of a place covers it, standing `h` over what is under it, is `ldOver`. `broad` is what differs from one hillside to the next, and
 * `crag` breaks up the lie of the land at the size of a boulder and of a gully.
 *
 * How far a tile is blurred lies between the pixel's long side and its short one: by the long alone a slope seen edge on is a smear, by the short it crawls; and it is
 * nearer the long on a steep face seen all but along itself, which would be drawn as hairs. What grows is read nearer the short one yet, since the frames laid over one
 * another even it out, and its tussocks lose their dark where they are seen edge on, each hidden by the one before it: or a hillside is brush strokes, all combed one
 * way. With less of a kind of ground than `LD_NONE` there is none to be seen however high it stands, and with more than `LD_ALL` nothing under it is, and neither is
 * then read. No two tiles of turf side by side are alike: which is read goes by the broad noise, and where that changes the pixels are shared; and so they are between
 * the blades in the open and what has fallen in a wood, so that only one of them is read. It is rock wherever it is too steep for anything to lie, and at a cliff's foot
 * in the sea whatever it was painted, black there where the tide has it and wet as far up as the swell throws. Higher up it is dark where water comes down it and with
 * what grows in the wet, with pale lichen on what lies open.
 *
 * What is said inside the shader is sent to the player with it, so the long of it is said here.
 */
const { side, border } = GROUND_MAP;
/** How much of a quarter's picture goes to the whole island's: the two are worn by the one number. */
const WHOLE = side / (2 * (side - 2 * border));

const LAND = /* wgsl */ `
struct Land { n: vec3f, colour: vec3f, rough: f32 };
/** How much of the land a pixel covers, as the level of a picture a metre wide. */
var<private> ldFoot: f32;
fn ldTap(p: vec2f, k: i32, tile: f32) -> vec4f { return textureSampleLevel(groundTexture, groundSampler, p / tile, k, ldFoot - log2(tile)); }
fn ldOver(much: f32, h: f32) -> f32 { return smoothstep(0.3, 0.7, much + clamp(h, -0.5, 0.5) * 0.8 * (1.0 - abs(2.0 * much - 1.0))); }
const LD_NONE = 0.166; const LD_ALL = 0.834;
fn landAt(w: vec3f, flat: vec3f, tex: vec4f, albedo: vec3f, dist: f32, grain: f32) -> Land {
  var out: Land;
  let dx = dpdx(w); let dy = dpdy(w);
  ldFoot = 0.25 * log2(max(dot(dx, dx) * dot(dy, dy), 1e-16)) + 10.0 - 0.4;
  let longer = log2(max(dot(dx, dx), 1e-8) / max(dot(dy, dy), 1e-8));
  ldFoot += 0.17 * max(abs(longer) - 2.5, 0.0) * smoothstep(0.12, 0.3, 1.0 - flat.z);
  let quarter = clamp(i32(tex.x + 0.5) - 1, 0, 3);
  let base = textureSampleLevel(groundTexture, groundSampler, w.xy * tex.y, quarter, ldFoot + log2(tex.y));
  var ground = albedo * base.rgb * 2.0;
  // a bed as deep as this is seen through too much water for any of it to be told
  if (w.z < -5.0) { out.n = flat; out.colour = ground; out.rough = 0.95; return out; }
  let kinds = textureSampleLevel(groundTexture, groundSampler, w.xy * tex.y * ${WHOLE}, ${LAYER.kinds}, ldFoot + log2(tex.y * ${WHOLE}));
  let shut = (1.0 - base.a) * ${(OPEN / SHUT).toFixed(3)};
  let far = smoothstep(35.0, 130.0, dist);
  let steep = 1.0 - flat.z;
  // the triangle's own way, which on a cliff is far from the smoothed one's
  let face = normalize(cross(dx, dy)) * sign(dot(cross(dx, dy), flat));
  let broad = ldTap(w.xy, ${LAYER.broad}, 430.0);
  // leaned with the height, to the side the triangle itself falls away to
  let falls = 0.4 * flat.xy + face.xy + (grain - 0.5) * 0.02;
  let sway = select(-1.0, 1.0, 0.45 * falls.x - 0.31 * falls.y > 0.0);
  let crag = ldTap(vec2f(w.y, -w.x) + sway * w.z * vec2f(0.31, 0.45), ${LAYER.rock}, 31.0);
  let lump = crag.z - 0.43;
  let snow = 1.0 - dot(kinds, vec4f(1.0));
  let cliff = kinds.a + max(snow, 0.0) * 0.35 + smoothstep(5.0, 2.0, w.z) * smoothstep(0.1, 0.2, max(steep, (0.9 - abs(face.z)) * smoothstep(-0.6, 0.2, w.z))) + smoothstep(0.2, 0.44, steep + lump * 0.24);
  var rock = clamp(cliff, 0.0, 1.0);
  // the picture has the stone's own colour, and what lies on its ledges is earth and thin grass
  let stony = smoothstep(0.35, 0.8, kinds.a + max(snow, 0.0));
  let own = mix(vec3f(0.155, 0.145, 0.128), ground, stony);
  ground = mix(ground, vec3f(0.125, 0.112, 0.066), stony);

  // ---- earth, with broken stone in it, and more of that by a cliff ----
  let near = 1.0 - far;
  var h = 0.3; var n2 = (vec2f(-crag.y, crag.x) + vec2f(0.5, -0.5)) * mix(0.9, 1.4, far);
  var colour = ground;
  let green = kinds.r;
  if (green < LD_ALL && kinds.b < LD_ALL) {
    // near, stones, and far off boulders and wash
    let s = ldTap(w.xy, ${LAYER.gravel}, select(5.3, 27.0, (crag.w - 0.5) * 1.6 + 0.4 + grain * 0.2 < far));
    h = s.z * 1.5 + lump * 0.25;
    let stones = smoothstep(0.4, 0.75, s.w) * clamp(rock * 1.5 + 0.25, 0.0, 1.0);
    colour = mix(ground * mix(0.55, 1.5, s.w) * mix(0.62, 1.3, smoothstep(0.3, 0.75, crag.w)), vec3f(0.2, 0.182, 0.158) * mix(0.55, 1.35, s.w), stones * 0.75);
    n2 = n2 * 0.7 + (s.xy - 0.5) * 2.2;
  }
  if (kinds.b > LD_NONE) {
    var s = vec4f(0.5, 0.5, 0.52, 0.45);
    let close = smoothstep(85.0, 30.0, dist);
    if (close > 0.0) { s = mix(s, ldTap(w.xy, ${LAYER.sand}, 6.5), close); }
    let k = ldOver(kinds.b, s.z - 0.5 + lump * 0.3);
    colour = mix(colour, ground * mix(0.78, 1.22, s.w) * mix(0.86, 1.1, crag.w), k);
    n2 = mix(n2, (s.xy - 0.5) * 1.5 + n2 * 0.25, k); h = mix(h, 0.3 + 0.3 * s.z, k);
  }

  // ---- what grows, and what it lies under in a wood ----
  if (green > LD_NONE) {
    // finer than all the rest is read, or what is seen edge on is drawn in strokes
    let foot = ldFoot; ldFoot -= 0.17 * abs(longer) * smoothstep(0.3, 0.12, steep);
    let which = floor(broad.g * 14.0 + grain * 0.2);
    let turned = select(w.xy, vec2f(-w.y, w.x), fract(which * 0.5) > 0.25) + which * vec2f(17.3, 9.1);
    let t = ldTap(turned, ${LAYER.turf}, 41.0);
    let lie = select(t.xy - 0.5, vec2f(t.y - 0.5, 0.5 - t.x), fract(which * 0.5) > 0.25);
    let litter = select(0.0, 1.0, grain < smoothstep(0.43, 0.59, shut + (t.w - 0.47) * 0.6));
    var g = mix(vec4f(0.5, 0.5, 0.3, 0.36), vec4f(0.5, 0.5, 0.33, 0.45), litter);
    // the same blades twice, those further off in a picture as much larger as they are smaller, and turned, or the one would be seen in the other
    let what = i32(mix(${LAYER.grass}.0, ${LAYER.litter}.0, litter)); let next = smoothstep(38.0, 48.0, dist); let told = smoothstep(130.0, 100.0, dist);
    var blade = vec4f(0.0);
    if (next < 1.0) { blade = ldTap(w.xy, what, mix(2.7, 3.4, litter)) * (1.0 - next); }
    if (next > 0.0 && told > 0.0) {
      let b = ldTap(vec2f(0.77 * w.x - 0.64 * w.y, 0.64 * w.x + 0.77 * w.y), what, 7.5); let to = b.xy - 0.5;
      blade += vec4f(0.77 * to.x + 0.64 * to.y + 0.5, 0.77 * to.y - 0.64 * to.x + 0.5, b.zw) * next;
    }
    g = mix(g, blade, told);
    // seen edge on, a tussock hides the dark behind it
    let open = mix(1.0, 0.4, smoothstep(1.5, 4.5, abs(longer)));
    // heath and bracken grow in clumps, and are told by their colour, dark or red
    let clumped = smoothstep(0.92, 1.12, ground.r / ground.g) * smoothstep(0.125, 0.075, ground.g);
    let daub = mix(0.55, 1.0, clumped) * mix(1.0, 0.6, smoothstep(60.0, 200.0, dist)) * open;
    let blades = mix(0.6, 1.48, g.w + 0.09) * mix(vec3f(1.0), mix(vec3f(0.42, 0.48, 0.46), mix(vec3f(1.0), vec3f(1.62, 1.5, 1.24), smoothstep(0.45, 0.95, t.w)), smoothstep(0.08, 0.5, t.w)), daub);
    let fallen = mix(ground, vec3f(0.062, 0.05, 0.035) * (1.0 - 0.5 * shut), 0.6) * mix(vec3f(0.45, 0.46, 0.48), vec3f(1.45, 1.32, 1.08), g.w) * mix(0.6, 1.35, t.w);
    let grown = mix(ground * blades, fallen, litter);
    let hg = mix(0.2 + 0.25 * g.z + 0.5 * t.z, 0.15 + 0.35 * g.z + 0.2 * t.z, litter);
    let k = ldOver(green, hg + 0.12 - h);
    colour = mix(colour, grown, k);
    n2 = mix(n2, n2 * 0.35 + lie * mix(mix(0.9, mix(1.2, 0.8, smoothstep(40.0, 120.0, dist)), clumped) * open, 0.7, litter) + (g.xy - 0.5) * mix(1.1, 1.6, litter), k);
    h = mix(h, hg + 0.1, k); ldFoot = foot;
  }
  var n = normalize(flat + vec3f(n2, 0.0));
  out.rough = 0.92;
  // what the last wave left wet
  let left = w.z - 0.42 - lump * 1.5 - (broad.r - 0.5) * 1.2;
  let damp = smoothstep(0.26, -0.2, left) * smoothstep(-0.5, 0.05, w.z);
  colour *= 1.0 - 0.27 * damp; out.rough -= 0.42 * damp;

  // ---- the living rock ----
  /** How far in a cleft of it a place is, and how high it stands out of what fills those. */
  var cleft = 0.0; var rib = h;
  if (rock > LD_NONE) {
    // from the side it looks to most, or from two of them where it looks to both, the one running into the other along the stone's own cracks
    var by = abs(flat) * vec3f(1.0, 1.0, 0.58) * vec3f(smoothstep(vec2f(0.16), vec2f(0.5), abs(mix(flat.xy, face.xy, 0.6))), 1.0); by *= by; by *= by; by *= by; by /= by.x + by.y + by.z;
    let few = min(by.x, min(by.y, by.z));
    let one = select(0, 1, few == by.x); let two = select(2, 1, few == by.z);
    let more = smoothstep(-0.3, 0.3, by[one] - by[two] + lump * 1.2);
    let bed = w.z + 0.12 * w.x + 0.07 * w.y;
    let high = smoothstep(43.0, 49.0, w.z + lump * 50.0);
    let beds = smoothstep(140.0, 70.0, dist); let close = smoothstep(60.0, 22.0, dist);
    var m = vec4f(0.0); var s = vec4f(0.0); var fine = vec4f(0.0); var runs = vec4f(0.0); var push = vec3f(0.0); var chimney = 0.0;
    for (var k = 0; k < 2; k++) {
      let much = select(more, 1.0 - more, k == 1); if (much <= 0.0) { continue; }
      let way = select(one, two, k == 1); let up = way == 2; let side = way == 0;
      let p = select(select(w.xz, w.yz, side), w.xy - select(vec2f(-0.7), vec2f(0.7), falls > vec2f(0.0)) * w.z, up);
      var a = vec4f(0.0); var slope = vec2f(0.0);
      if (up || beds > 0.0) { a = ldTap(p + 21.0, ${LAYER.rock}, 53.0); }
      var slab = a.w;
      if (up) { slope = (a.xy - 0.5) * mix(2.6, 3.3, far); } else {
        // a mountain is of greater forms than a knoll, and the beds and the ledges of it are laid over what the whole face is, nearer to
        let q = vec2f(p.x + select(0.0, 61.0, side) + (broad.r - 0.5) * 14.0, bed);
        var f = vec4f(0.0);
        if (high < 1.0) { f = ldTap(q, ${LAYER.face}, 64.0) * (1.0 - high); }
        if (high > 0.0) { f += ldTap(q, ${LAYER.face}, 150.0) * high; }
        slab = f.w; chimney += much * smoothstep(0.42, 0.14, f.z);
        slope = (f.xy - 0.5) * mix(2.6, 3.3, far) * (1.0 - 0.3 * beds) + (a.xy - 0.5) * (1.6 * beds);
        a = mix(f, a, 0.7 * beds);
      }
      var b = vec4f(0.5, 0.5, 0.43, 0.52); var c = vec4f(0.5, 0.5, 0.43, 0.47);
      if (near > 0.0) { b = mix(b, ldTap(p, ${LAYER.rock}, 10.0), near); }
      // and by the eye its cracks have cracks
      if (close > 0.0) { c = mix(c, ldTap(vec2f(0.83 * p.x - 0.56 * p.y, 0.56 * p.x + 0.83 * p.y), ${LAYER.rock}, 2.3), close); }
      slope += (b.xy - 0.5) * mix(2.5, 1.4, smoothstep(0.42, 0.6, slab)) + (c.xy - 0.5) * 1.6;
      push += much * select(select(vec3f(slope.x, 0.0, slope.y), vec3f(0.0, slope), side), vec3f(slope, 0.0), up);
      m += much * a; s += much * b; fine += much * c;
      runs += much * textureSampleLevel(groundTexture, groundSampler, vec2f((select(w.x, w.y, side) + (crag.x - 0.5) * 5.0) / 90.0, w.z * 0.0021 + 0.3), ${LAYER.broad}, clamp(ldFoot - 6.0, 1.5, 6.0));
    }
    // two of them laid together are flatter than either
    let lean = normalize(flat + push * inverseSqrt(more * more + (1.0 - more) * (1.0 - more)));
    let stand = 0.55 * m.z + 0.45 * s.z;
    // soil and turf lie on its ledges and in its hollows, and more of them low down than on the heights
    let ledge = smoothstep(0.62, 0.92, lean.z + (s.w - 0.5) * 0.35) * smoothstep(0.62, 0.3, steep) * mix(0.62, 0.42, smoothstep(40.0, 110.0, w.z));
    let through = ldOver(rock * (1.0 - ledge), stand - h + 0.06);
    if (through > 0.0) {
      cleft = chimney * chimney * through * smoothstep(0.18, 0.4, steep); rib = mix(rib, stand, through);
      let hue = mix(vec3f(0.93, 0.97, 1.0), vec3f(1.12, 1.0, 0.85), smoothstep(-0.9, 0.9, sin(bed * 0.17 + 1.9 * sin(bed * 0.063)) + (m.w - 0.45) * 2.0 + (broad.b - 0.5) * 3.0));
      var stone = own * hue * mix(0.55, 1.4, smoothstep(0.08, 0.92, 0.52 * m.w + 0.34 * s.w + 0.14 * fine.w)) * mix(0.6, 1.1, smoothstep(0.1, 0.48, fine.z));
      stone *= 1.0 - 0.38 * smoothstep(0.5, 0.66, runs.r) * smoothstep(0.25, 0.55, steep);
      stone = mix(stone, vec3f(0.215, 0.212, 0.17), 0.5 * smoothstep(0.52, 0.66, runs.b * 0.5 + s.w * 0.5) * smoothstep(0.2, 0.7, lean.z));
      stone *= (1.0 - 0.45 * chimney) * mix(0.6, 1.0, smoothstep(0.1, 0.46, s.z)) * (1.0 - 0.5 * shut);
      colour = mix(colour, stone, through);
      n = normalize(mix(n, lean, through));
      out.rough = mix(out.rough, 0.8, through);
      h = mix(h, 1.0, through);
    }
    let tide = w.z + lump * 2.6;
    let sea = smoothstep(LD_NONE, 0.6, rock);
    let wet = sea * smoothstep(3.4, 0.9, tide) * smoothstep(-3.0, -0.4, w.z);
    colour *= 1.0 - 0.55 * wet;
    colour = mix(colour, vec3f(0.022, 0.026, 0.014) * (0.6 + s.w), sea * smoothstep(1.3, 0.35, tide) * smoothstep(-3.0, -0.4, w.z) * 0.8);
    out.rough = mix(out.rough, mix(0.38, 0.5, far), wet * smoothstep(-0.2, 0.15, w.z));
  }

  // ---- snow ----
  let kept = max(snow, 0.0) * 1.12 + cleft * smoothstep(80.0, 116.0, w.z) * 1.3;
  if (kept > 0.02) {
    let lies = kept + (shut - 0.2) * 0.8 + lump * 0.7 + (broad.a - 0.5) * 1.1 - smoothstep(0.1, 0.45, mix(steep, 1.0 - n.z, 0.35)) * 0.8 - (rib - 0.42) * 0.6;
    let k = smoothstep(0.3, 0.72, lies);
    if (k > 0.0) {
      let ripple = mix(vec4f(0.5, 0.5, 0.5, 0.45), ldTap(vec2f(w.x * 0.8 + w.y * 0.6, (w.y * 0.8 - w.x * 0.6) * 0.33), ${LAYER.sand}, 9.0), smoothstep(120.0, 40.0, dist));
      let deep = smoothstep(0.55, 1.1, lies);
      let clean = 0.35 + 0.65 * deep - 0.45 * smoothstep(0.48, 0.66, broad.g + (crag.w - 0.5) * 0.4);
      let white = mix(vec3f(0.27, 0.305, 0.355), vec3f(0.44, 0.465, 0.5), clamp(0.5 + (crag.w - 0.5) * 1.6 + (ripple.w - 0.45) * 0.8, 0.0, 1.0));
      colour = mix(colour, mix(own * 1.45, white, clamp(clean, 0.0, 1.0)), k);
      n = normalize(mix(n, normalize(flat + vec3f(n2 * 0.4 + (ripple.xy - 0.5) * 0.9, 0.0)), k * 0.8));
      h = mix(h, 0.8, k);
    }
  }
  // hollows see less of the sky
  out.colour = colour * mix(0.62 + 0.55 * min(h, 0.8), 1.0, 0.2 + 0.5 * far);
  out.n = n;
  return out;
}
`;

/** The textured build of the scene's shader, which draws the land and nothing else, made of the above. */
export function landed(code: string): string {
  code = swap(code, 'fn ggx(', `${LAND}\nfn ggx(`);
  code = swap(code, TEXTURE_SPLICES.albedo.to.split('  let a = rough * rough;')[0], '');
  code = swap(code, '  lit = lit * mix(1.0, groundSample.a * 2.0, clamp(in.tex.w, 0.0, 1.0) * groundFade);\n', '');
  code = swap(
    code,
    '  let n = normalize(in.normal);\n',
    '  let land = landAt(in.world, normalize(in.normal), in.tex, in.albedo, distance(frame.camPos, in.world), grainAt(in.pos.xy));\n  let n = land.n;\n',
  );
  code = swap(code, '  var f0 = in.albedo;\n', '  var f0 = land.colour;\n');
  code = swap(code, 'clamp(in.roughness, 0.03, 1.0)', 'land.rough');
  // the land has no shine to speak of, and half the picture is land: its highlight, its mirror of the sky and the three readings they take are left out,
  // all but the sun's on what the sea has wetted, which comes in by degrees
  code = swap(
    code,
    'let sunSpec = ggx(n, v, l, ndv, a2, k) * fresnel(f0, max(dot(normalize(l + v), v), 0.0));',
    'var sunSpec = vec3f(0.0);\n  if (land.rough < 0.6) { sunSpec = ggx(n, v, l, ndv, a2, k) * fresnel(vec3f(0.04), max(dot(normalize(l + v), v), 0.0)) * smoothstep(0.6, 0.5, land.rough); }',
  );
  code = swap(
    code,
    'let spec = ggx(n, v, pl, ndv, a2, k) * fresnel(f0, max(dot(normalize(pl + v), v), 0.0));',
    'let spec = vec3f(0.0);',
  );
  return swap(
    code,
    '  let pre = textureSampleLevel(envSpecular, samp, r, rough * frame.maxLod).rgb;\n  let ab = textureSampleLevel(envBrdf, samp, vec2f(ndv, rough), 0.0).rg;\n',
    '  let pre = vec3f(0.0); let ab = vec2f(0.0);\n',
  );
}
