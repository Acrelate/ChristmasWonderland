import {
  AdditiveBlending, BackSide, SphereGeometry,
  InstancedBufferGeometry,
  InstancedBufferAttribute,
  Color,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  PlaneGeometry,
  Sprite,
  SpriteNodeMaterial,
  Vector3,
} from 'three/webgpu';
import type { Texture } from 'three/webgpu';
import {
  attribute, cameraPosition,
  color,
  mix,
  mx_noise_float,
  positionLocal,
  positionWorld,
  sin,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { mulberry32 } from './textures';

const createTimeUniform = () => uniform(0);
export interface FxClock {
  /** Simulated seconds, driven by the viewport (pauses with the scene). */
  time: ReturnType<typeof createTimeUniform>;
}
export const createFxClock = (): FxClock => ({ time: createTimeUniform() });

/* ————— Snowfall: vertex-animated billboards, identical on WebGPU and WebGL2 ————— */

export function createSnowfall(clock: FxClock, softDot: Texture, count = 9000) {
  const rng = mulberry32(1224);
  const AREA = 70;
  const HEIGHT = 26;
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    seeds[i * 4] = (rng() - 0.5) * AREA;
    seeds[i * 4 + 1] = rng() * HEIGHT;
    seeds[i * 4 + 2] = (rng() - 0.5) * AREA;
    seeds[i * 4 + 3] = 0.55 + rng() * 1.15; // fall speed, m/s
  }
  const geometry = billboardGeometry(count);
  geometry.setAttribute('aSeed', new InstancedBufferAttribute(seeds, 4));
  return snowMesh(geometry, clock, softDot, HEIGHT);
}

export function billboardGeometry(count: number) {
  const plane = new PlaneGeometry();
  const geometry = new InstancedBufferGeometry();
  geometry.setIndex(plane.index);
  geometry.setAttribute('position', plane.attributes.position);
  geometry.setAttribute('uv', plane.attributes.uv);
  geometry.instanceCount = count;
  return geometry;
}

/** One soft amber aura per fairy light, including on the direct WebGL path. */
export function createLampGlows(lamps: Vector3[], softDot: Texture, clock: FxClock, size = 0.35) {
  const geometry = billboardGeometry(lamps.length);
  geometry.setAttribute('aLamp', new InstancedBufferAttribute(new Float32Array(lamps.flatMap(p => p.toArray())), 3));
  const center = attribute('aLamp', 'vec3') as unknown as ReturnType<typeof vec3>;
  const material = new SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, map: softDot });
  material.positionNode = center;
  material.scaleNode = vec2(size);
  material.colorNode = color('#ffad49');
  const shimmer = sin(center.y.mul(18).add(clock.time.mul(1.8))).mul(0.07).add(size > 1 ? 0.113 : 0.23);
  material.opacityNode = texture(softDot, uv()).a.pow(3.5).mul(shimmer);
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

function snowMesh(geometry: InstancedBufferGeometry, clock: FxClock, softDot: Texture, HEIGHT: number) {

  // attribute() is untyped for custom attributes; assert the vec4 swizzle shape.
  const seed = attribute('aSeed', 'vec4') as unknown as ReturnType<typeof vec4>;
  const t = clock.time;
  const material = new SpriteNodeMaterial({ transparent: true, depthWrite: false, map: softDot });
  // Advect the layers in the same wind field. Slow flakes flutter more,
  // foreground flakes defocus and distant snow fades into the ground mist.
  const gust = sin(t.mul(0.63).add(seed.y.mul(0.12))).mul(1.16).add(t.mul(0.41));
  const sway = sin(t.mul(seed.w).add(seed.z)).mul(0.43);
  const x = seed.x.add(gust).add(sway);
  const z = seed.z.add(sin(t.mul(0.52).add(seed.x)).mul(0.74)).add(t.mul(0.13));
  // Double mod keeps y positive on both GLSL and WGSL remainder semantics.
  const y = seed.y.sub(t.mul(seed.w)).mod(HEIGHT).add(HEIGHT).mod(HEIGHT);
  const wrapped = vec2(x, z).sub(cameraPosition.xz).add(35).mod(70).add(70).mod(70).sub(35).add(cameraPosition.xz);
  const centre = vec3(wrapped.x, y, wrapped.y);
  const distance = centre.sub(cameraPosition).length();
  const near = distance.smoothstep(0.42, 5.2).oneMinus();
  const far = distance.smoothstep(16, 34);
  const scale = seed.w.mul(0.031).mul(near.mul(1.9).add(1)).mul(far.mul(-0.35).add(1));
  material.positionNode = centre;
  material.scaleNode = vec2(scale, scale.mul(sway.add(1.23)));
  material.rotationNode = sway.add(gust.mul(0.074));
  material.colorNode = mix(color('#fff8ea'), color('#b6d4ff'), far);
  material.opacityNode = texture(softDot, uv()).a.mul(near.mul(-0.73).add(0.85))
    .mul(distance.smoothstep(0.43, 1.65)).mul(far.oneMinus()).mul(y.smoothstep(0, 0.3));

  const points = new Mesh(geometry, material);
  points.frustumCulled = false;
  return points;
}

/* ————— Stars on a distant dome ————— */

export function createStars(clock: FxClock, softDot: Texture, count = 1700) {
  const rng = mulberry32(77);
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const theta = rng() * Math.PI * 2;
    const phi = Math.acos(1 - rng() * 0.92); // upper hemisphere
    const r = 150;
    positions[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
    positions[i * 3 + 1] = Math.cos(phi) * r + 4;
    positions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
  }
  const geometry = billboardGeometry(count);
  geometry.setAttribute('aStar', new InstancedBufferAttribute(positions, 3));
  const star = attribute('aStar', 'vec3') as unknown as ReturnType<typeof vec3>;
  const material = new SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, map: softDot });
  material.positionNode = star;
  material.scaleNode = vec2(sin(star.x.mul(12)).mul(0.11).add(0.21));
  material.fog = false;
  material.colorNode = color('#cfe0ff');
  const twinkle = sin(clock.time.mul(1.4).add(star.x.mul(13.7))).mul(0.28).add(0.75);
  material.opacityNode = texture(softDot, uv()).a.mul(twinkle);
  const points = new Mesh(geometry, material);
  points.frustumCulled = false;
  return points;
}

/* ————— Night sky and folded curtains ————— */

export const moonDirection = new Vector3(-0.45, 0.42, -1).normalize();

export function createSky() {
  const material = new MeshBasicNodeMaterial({ fog: false, side: BackSide, depthWrite: false });
  const ray = positionWorld.sub(cameraPosition).normalize();
  const elevation = ray.y.max(0);
  const sky = mix(color('#345678'), color('#0a1d38'), elevation.smoothstep(0, 0.45));
  const zenith = mix(sky, color('#02071b'), elevation.smoothstep(0.19, 0.83));
  const distance = ray.sub(vec3(moonDirection)).length();
  const halo = distance.mul(-9).exp().mul(0.16).add(distance.mul(-60).exp().mul(0.66));
  const moon = distance.smoothstep(0.0041, 0.0052).oneMinus();
  const q = ray.xz.div(elevation.add(0.11));
  const cloud = mx_noise_float(q.mul(1.42)).add(mx_noise_float(q.mul(4.71)).mul(0.51))
    .add(mx_noise_float(q.mul(13.9)).mul(0.23)).add(mx_noise_float(q.mul(45)).mul(0.085));
  const wisps = cloud.smoothstep(-0.46, 0.72).mul(elevation.smoothstep(0, 0.17));
  const light = color('#9bcbff').mul(halo).mul(wisps.add(0.43));
  material.colorNode = zenith.add(light).add(color('#3c5576').mul(wisps).mul(0.37))
    .add(color('#def2ff').mul(moon.mul(4)));
  const dome = new Mesh(new SphereGeometry(248, 40, 24), material);
  dome.renderOrder = -10;
  return dome;
}

// A curved strip folds back on itself in depth. Thin filaments travel along
// the strip while their upper ends taper into a much softer violet layer.
export function createAurora(clock: FxClock, second = false) {
  const geometry = new PlaneGeometry(1, 1, 384, 1);
  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const u = geometry.attributes.uv.getX(i);
    const v = geometry.attributes.uv.getY(i);
    const a = (u - 0.5) * 3.3 + (second ? 0.45 : -0.18);
    const fold = a * 12 + (second ? 1.4 : 0);
    const r = (second ? 178 : 156) + 20 * Math.sin(fold * 0.51) + 9 * Math.sin(fold);
    const angle = a + 0.041 * Math.cos(fold) + 0.021 * Math.sin(2.2 * fold);
    const floor = (second ? 47 : 29) + Math.sin(fold * 0.74) * 10 + Math.cos(fold * 1.94) * 3.7;
    pos.setXYZ(i, r * Math.sin(angle) - v * 9, floor + v * 60, -r * Math.cos(angle));
  }
  const mat = new MeshBasicNodeMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, fog: false,
  });
  mat.forceSinglePass = true;
  const t = clock.time.mul(second ? 0.12 : 0.16);
  const u = uv().x, v = uv().y;
  const wave = sin(u.mul(32).add(t)).add(sin(u.mul(73).sub(t.mul(1.7))).mul(0.33));
  mat.positionNode = positionLocal.add(vec3(wave.mul(3.2), wave.mul(2.2), sin(u.mul(43).sub(t)).mul(6)));
  const flow = u.add(t.mul(0.004)).add(wave.mul(0.006));
  const noise = (scale: number) => mx_noise_float(vec2(flow.mul(scale), t.mul(0.56)));
  const strands = noise(540).mul(0.38).add(noise(1230).mul(0.2)).add(noise(185).mul(0.35)).add(0.73);
  const density = noise(21).mul(0.58).add(0.6).clamp(0.08, 1);
  const h = v.sub(0.086).sub(noise(95).mul(0.025));
  const peak = h.smoothstep(-0.056, 0.025).mul(h.max(0).mul(-4.7).exp());
  const glow = h.abs().mul(-6.2).exp().mul(0.16);
  const edge = u.smoothstep(0, 0.19).mul(u.smoothstep(0.81, 1).oneMinus());
  const base = mix(color('#4fffc3'), color('#39a1db'), u.smoothstep(0.42, 0.76));
  mat.colorNode = mix(second ? color('#63aaff') : base, color('#be66e6'), v.smoothstep(0.16, 0.56));
  mat.opacityNode = peak.mul(strands.max(0)).add(glow).mul(density).mul(edge)
    .mul(v.smoothstep(0, 0.065)).mul(v.smoothstep(0.67, 1).oneMinus()).mul(second ? 0.115 : 0.295);
  const mesh = new Mesh(geometry, mat);
  mesh.frustumCulled = false;
  return mesh;
}

/* ————— Chimney smoke: a dozen sprites with individual lifecycles ————— */

export function createSmoke(origin: Vector3, softDot: Texture) {
  const group = new Group();
  const puffs: Array<{ sprite: Sprite; material: SpriteNodeMaterial; offset: number }> = [];
  for (let i = 0; i < 12; i++) {
    const material = new SpriteNodeMaterial({ map: softDot, transparent: true, depthWrite: false });
    material.color = new Color('#8e9aae');
    const sprite = new Sprite(material);
    group.add(sprite);
    puffs.push({ sprite, material, offset: i / 12 });
  }
  const update = (elapsed: number) => {
    for (const puff of puffs) {
      const life = (elapsed * 0.2 + puff.offset) % 1;
      puff.sprite.position.set(
        origin.x + Math.sin(life * 3 + puff.offset * 9) * 0.25 + life * 1.4,
        origin.y + life * 4.4,
        origin.z + life * 0.5,
      );
      const scale = 0.45 + life * 1.5;
      puff.sprite.scale.set(scale, scale, 1);
      puff.material.opacity = Math.sin(life * Math.PI) * 0.12;
    }
  };
  return { group, update };
}
