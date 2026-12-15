import {
  CircleGeometry, DataTexture, Group, LinearFilter, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial,
  PlaneGeometry, type PerspectiveCamera, type Texture,
} from 'three/webgpu';
import {
  cameraPosition, color, float, mix, mx_noise_float, normalMap, positionWorld, reflector, screenUV,
  texture, vec2, vec3,
} from 'three/tsl';
import type { DisposableBag } from '@/engine/core/disposable';
import type { Surfaces } from './surfaces';
import { lanes, trailLights } from './village';

// The red channel accumulates light from shop fronts and lanterns, green stores
// contact occlusion. Stamp the footprints once, in metres, in the builders.
export function streetLighting(bag: DisposableBag) {
  const n = 1024, density = n / 80;
  const pixels = new Uint8Array(n * n * 4);
  const map = new DataTexture(pixels, n, n);
  map.minFilter = map.magFilter = LinearFilter;
  map.needsUpdate = true;
  bag.onDispose(() => map.dispose());
  function stamp(channel: 0 | 1, x: number, z: number, width: number, depth: number, strength: number, yaw = 0) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const r = Math.max(width, depth) * density * 0.6;
    const u = n / 2 + x * density, v = n / 2 + z * density;
    for (let j = Math.max(0, Math.floor(v - r)); j < Math.min(n, v + r); j++) {
      for (let i = Math.max(0, Math.floor(u - r)); i < Math.min(n, u + r); i++) {
        const dx = (i + 0.5 - u) * 2 / density, dz = (j + 0.5 - v) * 2 / density;
        const a = (dx * c - dz * s) / width, b = (dz * c + dx * s) / depth;
        const f = Math.max(0, 1 - a * a - b * b);
        const k = (j * n + i) * 4 + channel;
        pixels[k] = Math.min(255, pixels[k] + strength * f * f * 255);
      }
    }
  }
  return { map, stamp };
}
export type StreetLighting = ReturnType<typeof streetLighting>;

const lakeX = 24, lakeZ = 3, radius = 7.6;

function groundMaterial(maps: Surfaces, field: Texture, mirror: ReturnType<typeof reflector> | null) {
  const material = new MeshStandardNodeMaterial();
  const p = positionWorld.xz;
  const drift = mx_noise_float(p.mul(0.59));
  const grain = mx_noise_float(p.mul(4.8));
  const edge = drift.mul(0.76).add(grain.mul(0.2));
  // Blend across the shoulders of cleared paths, including the northern trail.
  const ring = p.length().sub(10).abs().add(edge).smoothstep(3.5, 5.35).oneMinus();
  const street = p.x.abs().add(edge).smoothstep(1.7, 3.35).oneMinus()
    .mul(p.y.smoothstep(3.8, 5.4)).mul(p.y.smoothstep(32, 36).oneMinus());
  let path = ring.max(street);
  for (const [x, z, endX, endZ] of lanes) {
    const offset = p.sub(vec2(x, z));
    const delta = vec2(endX - x, endZ - z);
    const t = offset.dot(delta).div(delta.dot(delta)).clamp(0, 1);
    const dist = offset.sub(delta.mul(t)).length();
    path = path.max(dist.add(edge).smoothstep(1.05, 2.46).oneMinus());
  }
  const st = p.mul(vec2(1, -1));
  const stoneUV = st.div(4.25);
  const snowUV = st.div(3.27).add(drift.mul(0.035));
  const stone = maps.stone.diffuse ? texture(maps.stone.diffuse, stoneUV).rgb : color('#69788d').rgb;
  const snow = maps.snow.diffuse ? texture(maps.snow.diffuse, snowUV).rgb : color('#dce8f5').rgb;
  const relief = maps.height ? texture(maps.height, stoneUV).r : float(0.5);
  const flat = vec3(0.5, 0.5, 1);
  const rockN = maps.stone.normal ? texture(maps.stone.normal, stoneUV).rgb : flat;
  const snowN = maps.snow.normal ? texture(maps.snow.normal, snowUV).rgb : flat;
  // Stone peaks emerge first as foot traffic wears away the snow.
  const traffic = path.mul(0.91).add(edge.mul(0.66)).add(relief.mul(0.68)).add(snow.r.mul(-0.25));
  const clear = traffic.smoothstep(0.68, 1.08).mul(path).mul(p.y.smoothstep(-35, -30));
  const melt = drift.add(grain.mul(0.35)).smoothstep(-0.48, 0.48);
  const wet = clear.mul(melt.mul(0.6).add(0.29));
  const bootRow = p.y.mul(1.55);
  const footX = p.x.sub(bootRow.floor().mod(2).add(2).mod(2).sub(0.5).mul(0.21)).add(p.y.mul(0.47).sin().mul(0.49));
  const boot = vec2(footX.mul(12), bootRow.fract().sub(0.5).mul(4.6)).length().smoothstep(0.58, 1).oneMinus();
  const print = boot.mul(p.y.smoothstep(-35, -31).oneMinus());
  const powder = snow.mul(drift.mul(0.13).add(1.23)).mul(print.mul(-0.44).add(1)).mul(path.mul(-0.22).add(1));
  const cobble = mix(vec3(1.4, 1.5, 1.72), vec3(0.65, 0.76, 0.88), wet).mul(stone);
  const lights = texture(field, p.div(80).add(0.5));
  const occlusion = lights.g.mul(-0.88).add(1);
  const ground = mix(powder, cobble, clear).mul(occlusion);
  let pools = p.sub(vec2(...trailLights[0])).length().mul(-1.43).exp();
  for (const light of trailLights.slice(1)) pools = pools.add(p.sub(vec2(...light)).length().mul(-1.43).exp());
  const warmth = color('#ff9b45').mul(lights.r.mul(1.8).add(pools.mul(1.55))).mul(ground.add(0.055));

  // The pond and wet paving occupy one plane. A single virtual camera renders
  // both. Distort its sampling coordinates by the local normals and meltwater.
  const dist = p.sub(vec2(lakeX, lakeZ)).length().add(edge.mul(0.53));
  const ice = dist.smoothstep(radius - 0.62, radius + 0.1).oneMinus();
  const cracks = mx_noise_float(p.mul(1.56)).abs().oneMinus().clamp(0, 1).pow(100).mul(0.21);
  const frozen = mix(color('#0f2d45'), color('#527d94'), drift.mul(0.47).add(0.5)).add(cracks);
  material.colorNode = mix(ground, frozen, ice);
  material.roughnessNode = mix(mix(float(0.87), relief.mul(-0.21).add(0.55), wet), float(0.21), ice);
  const n = mix(snowN, rockN, clear);
  material.normalNode = normalMap(n, vec2(ice.mul(-0.74).add(0.92)));
  material.aoNode = occlusion;
  material.emissiveNode = warmth;
  if (mirror) {
    const grazing = cameraPosition.sub(positionWorld).normalize().y.abs().oneMinus().clamp(0, 1);
    const fresnel = grazing.pow(3.5).mul(0.49).add(0.039);
    const ripples = rockN.xy.sub(0.5).mul(vec2(0.04, 0.14)).add(grain.mul(0.004));
    const distortion = mix(ripples, snowN.xy.sub(0.5).mul(0.022), ice);
    const reflected = mirror.sample(screenUV.flipX().add(distortion).clamp(0.002, 0.998)).rgb;
    // Keep very bright glints, attenuate broad sky reflections on rough stone.
    const luminance = reflected.dot(vec3(0.21, 0.72, 0.07));
    const sheen = luminance.smoothstep(0.15, 1.1).mul(0.72).add(0.28);
    const amount = mix(wet.mul(fresnel).mul(sheen), fresnel.add(0.22), ice).mul(occlusion);
    material.emissiveNode = warmth.add(reflected.mul(amount));
  }
  return material;
}

export function buildTerrain(maps: Surfaces, field: Texture, reflect: boolean, heightAt: (x: number, z: number) => number) {
  const geometry = new PlaneGeometry(160, 160, 162, 162);
  geometry.rotateX(-Math.PI / 2);
  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
  geometry.computeVertexNormals();
  const pond = new Group();
  // The pick surface also supplies the reflection plane's origin and normal.
  const disc = new Mesh(new CircleGeometry(radius, 64), new MeshBasicNodeMaterial({ visible: false }));
  disc.rotation.x = -Math.PI / 2;
  disc.position.set(lakeX, 0, lakeZ);
  pond.add(disc);
  const mirror = reflect ? reflector({ target: disc, resolutionScale: 0.5, bounces: false }) : null;
  const basic = groundMaterial(maps, field, null);
  const full = mirror ? groundMaterial(maps, field, mirror) : basic;
  const ground = new Mesh(geometry, full);
  ground.receiveShadow = true;
  return {
    ground, pond,
    prepareReflection(camera: PerspectiveCamera) {
      mirror?.reflector.getVirtualCamera(camera).layers.disable(1);
    },
    setEconomy: (enabled: boolean) => { ground.material = enabled ? basic : full; },
    dispose() {
      mirror?.dispose();
      if (full !== basic) (ground.material === basic ? full : basic).dispose();
    },
  };
}
