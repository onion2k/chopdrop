/**
 * What covers the ground, as the page has it: the grass, the plants and the stones, made once from the island and
 * then moved with what is looking at them. The page tells it, each frame, the time, the helicopter and the way to the light.
 *
 * It stands where the renderer keeps its own grass, and answers to what that is asked: `grow` before anything is drawn,
 * `drawShadow` into the sun's map, `draw` into the scene. So all of it is drawn in the renderer's own passes, lit through the
 * scene's own bind group, and thinned and let go by the same ladder.
 *
 * It is made in two halves: its shaders, which want the renderer and nothing else, are asked for before the island is built (`coverBuilds`), so that
 * they compile beside it, and the rest once there is an island to cover. It is stood in the renderer's place only when it is whole
 * and has been told a frame (`stand`), so that the first picture has all of it.
 */
import type { GameRenderer } from 'artshape-render/game/renderer';
import type { Camera } from 'artshape-render/gpu/camera';
import { blowsAt, carriedAt } from './cover-air';
import { GrassPass, grassBuilds, type GrassBuilds } from './cover-grass-pass';
import type { CoverLand } from './cover-land';
import { ThingsPass, thingsBuilds, type CoverFrame, type ThingsBuilds } from './cover-things-pass';
import type { WashSource } from './downwash';
import type { GroundMap } from './ground-map';
import { HELICOPTER } from './helicopter';
import type { View } from './view';
import { WIND, windYaw, type Wind } from './wind';
import { within } from './within';

/** The wind as the grass has it: how far a metre a second of it bends long grass, in radians, and the size and the speed of its gusts. */
const GUST = { bend: 0.055, size: 26, speed: 9 };

export interface CoverBuilds {
  grass: GrassBuilds;
  things: ThingsBuilds;
}

/** Asks for every shader the cover is grown and drawn by: one of each for all the rungs, so that none is ever waited for in play. */
export async function coverBuilds(device: GPUDevice, renderer: GameRenderer): Promise<CoverBuilds> {
  const { sceneLayout } = within(renderer);
  const [grass, things] = await Promise.all([grassBuilds(device, sceneLayout), thingsBuilds(device, sceneLayout)]);
  return { grass, things };
}

export interface Covered {
  land: CoverLand;
  /** The ground's own picture, and the texture it was painted into, by which the grass is coloured. */
  map: GroundMap;
  ground: GPUTexture;
  /** What is on the screen, asked for what throws a shadow into it and is not. */
  view: Pick<View, 'shades'>;
  /** How far off a lamp is half what it was. */
  half: number;
}

export class Cover {
  /** As the renderer asks of its grass. */
  readonly live = true;
  readonly multisampled = true;
  readonly casts = true;

  private readonly grass: GrassPass;
  private readonly things: ThingsPass;
  private readonly view: Pick<View, 'shades'>;
  private readonly carried: Wind = { x: 0, y: 0 };
  private readonly frame: CoverFrame;
  private grown = false;
  /** Whether it has been told a frame yet. */
  private told = false;

  constructor(
    device: GPUDevice,
    private readonly renderer: GameRenderer,
    builds: CoverBuilds,
    { land, map, ground, view, half }: Covered,
  ) {
    const { passBuffers, lightBuffer } = within(renderer);
    this.view = view;
    this.grass = new GrassPass(device, builds.grass, land, map, ground, lightBuffer);
    this.things = new ThingsPass(device, builds.things, land, passBuffers[0], lightBuffer);
    this.frame = {
      // the mean of it: the gusts are the grass's own, that cross the land, and not the whole island's at once
      wind: new Float32Array([1, 0, GUST.bend * WIND.speed, GUST.size]),
      gust: new Float32Array(3),
      rotor: new Float32Array(4),
      sun: new Float32Array(3),
      lamps: 0,
      half,
      shadows: true,
    };
  }

  /** Everything round a place there is chosen for it, all at once: for the boot, where it is looked at from first. */
  settle(x: number, y: number): void {
    this.things.fill(x, y);
  }

  /** Put where the renderer draws its grass from, once there is a frame to draw. */
  stand(): void {
    if (!this.told) throw new Error('the cover is stood in the picture before it has been told of a frame');
    within(this.renderer).grass = this;
  }

  /** A frame's worth: the wind at the game's time `t`, that blows so many times as hard as on a clear day, the air of the rotor of `h`, and the way to the light. */
  write(t: number, h: Readonly<WashSource>, sun: ArrayLike<number>, blows = 1): void {
    const { wind, gust, rotor, sun: to } = this.frame;
    const yaw = windYaw(t);
    wind[0] = Math.cos(yaw);
    wind[1] = Math.sin(yaw);
    wind[2] = GUST.bend * WIND.speed * blows;
    carriedAt(t, GUST.speed, this.carried);
    gust[0] = this.carried.x;
    gust[1] = this.carried.y;
    gust[2] = t;
    rotor[0] = h.x;
    rotor[1] = h.y;
    rotor[2] = h.z + HELICOPTER.size.mastTop;
    rotor[3] = blowsAt(h);
    to[0] = sun[0];
    to[1] = sun[1];
    to[2] = sun[2];
    this.told = true;
  }
  /** How many pixels are drawn each way for one of the screen's, by which a blade is as thin as a pixel of the screen and not of the frame. */
  share = 1;

  /** `height` pixels high, and a share `density` of it all drawn, thinned evenly: a rung's to say (`GameEconomy.grass`). */
  grow(encoder: GPUCommandEncoder, camera: Camera, height: number, density: number): boolean {
    const { frame, renderer } = this;
    const { economy } = renderer;
    // a rung without lamps leaves the last it had where they were
    frame.lamps = economy.points === false ? 0 : within(renderer).lightCount;
    frame.shadows = economy.shadows !== false;
    this.grown = this.grass.grow(encoder, camera, height / this.share, density, frame);
    this.things.grow(camera, frame, density, this.view);
    return true;
  }

  drawShadow(pass: GPURenderPassEncoder): void {
    this.things.drawShadow(pass);
  }

  draw(pass: GPURenderPassEncoder, scene: GPUBindGroup): void {
    if (this.grown) this.grass.draw(pass, scene);
    this.things.draw(pass, scene);
  }

  /** The renderer waits for the builds that smooth its grass's edges, and this has none. */
  async multisample(): Promise<void> {}

  dispose(): void {
    this.grass.dispose();
    this.things.dispose();
  }
}
