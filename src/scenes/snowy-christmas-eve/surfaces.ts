import {
  Color, EquirectangularReflectionMapping, MeshBasicNodeMaterial, RepeatWrapping, SRGBColorSpace,
  TextureLoader,
} from 'three/webgpu';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { cameraPosition, color, equirectUV, reflect, instanceIndex, materialColor, mix, normalWorld, positionWorld, uv, vec2, texture } from 'three/tsl';
import type { DisposableBag } from '@/engine/core/disposable';
import { makeBrick, makeFirSpray, makeWindowTexture, makeWoodTexture } from './textures';

// Colour is decoded to linear light. Normal and height data must stay untransformed.
export async function loadSurfaces(bag: DisposableBag) {
  const base = import.meta.env.BASE_URL + 'materials/';
  const loader = new TextureLoader();
  const read = async (file: string, srgb = false, repeat = true) => {
    try {
      const map = await loader.loadAsync(base + file);
      if (srgb) map.colorSpace = SRGBColorSpace;
      if (repeat) map.wrapS = map.wrapT = RepeatWrapping;
      map.anisotropy = 4;
      // Shader-only maps are not visible to the scene graph disposer.
      bag.onDispose(() => map.dispose());
      return map;
    } catch {
      console.warn('Missing surface', file);
      return null;
    }
  };
  async function pair(name: string) {
    const [diffuse, normal] = await Promise.all([
      read(name + '_diff_1k.jpg', true), read(name + '_nor_gl_1k.jpg'),
    ]);
    return { diffuse, normal };
  }
  const [stone, snow, brick, boards, height, atlas, fir, environment, painted, planks, plaster, blue, tiles, bark] = await Promise.all([
    pair('patterned_cobblestone'), pair('snow_02'), pair('red_brick'), pair('wood_plank_wall'),
    read('patterned_cobblestone_disp_1k.jpg'), read('interiors.png', true, false), read('fir.png', true, false),
    new HDRLoader().loadAsync(base + 'blaubeuren_night_1k.hdr').catch(() => null),
    pair('distressed_painted_planks'), pair('brown_planks_03'), pair('clay_plaster'),
    pair('blue_plaster_wall'), pair('roof_slates_02'), pair('pine_bark'),
  ]);
  if (environment) {
    environment.mapping = EquirectangularReflectionMapping;
    bag.onDispose(() => environment.dispose());
  }
  return {
    stone, snow, height, environment, atlas, painted, planks, plaster, blue, tiles, bark,
    wood: boards.diffuse ?? makeWoodTexture(), woodNormal: boards.normal,
    brick: brick.diffuse ?? makeBrick(), brickNormal: brick.normal, fir: fir ?? makeFirSpray(),
  };
}

export type Surfaces = Awaited<ReturnType<typeof loadSurfaces>>;

// Each pane has a shallow virtual room behind it. Limit the offset at grazing
// angles to keep the lookup within its own quadrant, even on small dormers.
export function glazing({ atlas, environment }: Surfaces, room: 'house' | 'post' | 'cabin' | 'shop') {
  if (!atlas) return new MeshBasicNodeMaterial({ map: makeWindowTexture() });
  const glass = new MeshBasicNodeMaterial({ color: new Color(2.94, 2.56, 2.29) });
  const eye = cameraPosition.sub(positionWorld).normalize();
  const tangent = vec2(normalWorld.z, normalWorld.x.negate());
  const offset = vec2(eye.xz.dot(tangent), eye.y).mul(-0.125);
  const variation = room === 'house' || room === 'post'
    ? instanceIndex.toFloat().mul(0.619).fract().sub(0.5) : positionWorld.x.add(11).mul(0.27).clamp(-0.48, 0.48);
  const coords = uv().sub(0.5).mul(vec2(0.51, 0.69)).add(0.5).add(offset)
    .add(vec2(variation.mul(0.17), 0));
  const tile = room === 'house'
    ? vec2(instanceIndex.toFloat().mod(3).equal(1).select(1, 0), instanceIndex.toFloat().mod(3).equal(0).select(0, 1))
    : room === 'post' ? vec2(1, 0) : room === 'shop' ? vec2(1, 1) : vec2(0, 1);
  const interior = texture(atlas, coords.add(tile).mul(0.5)).rgb;
  const edge = uv().sub(0.5).abs();
  const bars = edge.x.min(edge.y).smoothstep(0.012, 0.023).mul(edge.x.max(edge.y).smoothstep(0.455, 0.493).oneMinus());
  const fresnel = eye.dot(normalWorld).abs().oneMinus().pow(4).mul(0.83);
  const lit = interior.add(color('#321804')).mul(materialColor.rgb);
  const ray = reflect(eye.negate(), normalWorld);
  const sky = color('#6085ac').mul(ray.y.smoothstep(-0.23, 0.42).mul(0.8).add(0.25));
  const reflection = environment
    ? texture(environment, equirectUV(ray)).rgb.min(5).mul(0.45).add(sky)
    : sky;
  const rim = edge.x.max(edge.y).smoothstep(0.36, 0.49);
  const glazing = mix(lit, reflection, fresnel.add(0.075)).add(rim.mul(0.064));
  glass.colorNode = mix(color('#221711'), glazing, bars);
  return glass;
}
