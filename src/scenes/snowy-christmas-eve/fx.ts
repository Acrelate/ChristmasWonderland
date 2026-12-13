import {
  AdditiveBlending,
  InstancedBufferGeometry,
  InstancedBufferAttribute,
  CircleGeometry,
  Color,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  RingGeometry,
  Sprite,
  SpriteNodeMaterial,
  Vector3,
} from 'three/webgpu';
import type { Texture } from 'three/webgpu';
import {
  attribute,
  color,
  mix,
  mx_noise_float,
  normalView,
  positionLocal,
  positionWorld,
  reflector,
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

function billboardGeometry(count: number) {
  const plane = new PlaneGeometry();
  const geometry = new InstancedBufferGeometry();
  geometry.setIndex(plane.index);
  geometry.setAttribute('position', plane.attributes.position);
  geometry.setAttribute('uv', plane.attributes.uv);
  geometry.instanceCount = count;
  return geometry;
}

/** One soft amber aura per fairy light, including on the direct WebGL path. */
export function createLampGlows(lamps: Vector3[], softDot: Texture, clock: FxClock) {
  const geometry = billboardGeometry(lamps.length);
  geometry.setAttribute('aLamp', new InstancedBufferAttribute(new Float32Array(lamps.flatMap(p => p.toArray())), 3));
  const center = attribute('aLamp', 'vec3') as unknown as ReturnType<typeof vec3>;
  const material = new SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, map: softDot });
  material.positionNode = center;
  material.scaleNode = vec2(0.31);
  material.colorNode = color('#ffad49');
  const shimmer = sin(center.y.mul(18).add(clock.time.mul(1.8))).mul(0.11).add(0.39);
  material.opacityNode = texture(softDot, uv()).a.pow(2).mul(shimmer);
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

function snowMesh(geometry: InstancedBufferGeometry, clock: FxClock, softDot: Texture, HEIGHT: number) {

  // attribute() is untyped for custom attributes; assert the vec4 swizzle shape.
  const seed = attribute('aSeed', 'vec4') as unknown as ReturnType<typeof vec4>;
  const t = clock.time;
  const material = new SpriteNodeMaterial({ transparent: true, depthWrite: false, map: softDot });
  material.scaleNode = vec2(seed.w.mul(0.045));
  material.colorNode = color('#e8f1ff');
  material.opacityNode = texture(softDot, uv()).a.mul(0.72);
  // Double mod keeps y positive on both GLSL and WGSL remainder semantics.
  const y = seed.y.sub(t.mul(seed.w)).mod(HEIGHT).add(HEIGHT).mod(HEIGHT);
  const x = seed.x.add(sin(t.mul(0.35).add(seed.y)).mul(1.1));
  const z = seed.z.add(sin(t.mul(0.27).add(seed.x)).mul(0.9));
  material.positionNode = vec3(x, y, z);

  const points = new Mesh(geometry, material);
  points.frustumCulled = false;
  return points;
}

/* ————— Stars on a distant dome ————— */

export function createStars(clock: FxClock, softDot: Texture, count = 650) {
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
  material.scaleNode = vec2(0.34);
  material.fog = false;
  material.colorNode = color('#cfe0ff');
  const twinkle = sin(clock.time.mul(1.4).add(star.x.mul(13.7))).mul(0.28).add(0.75);
  material.opacityNode = texture(softDot, uv()).a.mul(twinkle);
  const points = new Mesh(geometry, material);
  points.frustumCulled = false;
  return points;
}

/* ————— Aurora ribbons ————— */

export function createAurora(clock: FxClock, phase = 0) {
  const t = clock.time.add(phase);
  const material = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
  });
  material.fog = false;
  material.positionNode = positionLocal.add(
    vec3(0, sin(uv().x.mul(7).add(t.mul(0.25))).mul(3.4), 0),
  );
  const hue = uv().x.mul(0.85).add(sin(t.mul(0.1)).mul(0.15)).clamp(0, 1);
  material.colorNode = mix(color('#37d6a5'), color('#6a5cff'), hue);
  const band = uv().y.sub(0.5).abs().mul(2).oneMinus().clamp(0, 1).pow(1.7);
  const ripple = sin(uv().x.mul(11).add(t.mul(0.4))).mul(0.25).add(0.75);
  const edgeX = sin(uv().x.mul(Math.PI)).clamp(0, 1).pow(1.3);
  material.opacityNode = band.mul(ripple).mul(edgeX).mul(0.42);

  const mesh = new Mesh(new PlaneGeometry(150, 30, 96, 1), material);
  mesh.position.set(-15, 40, -125);
  mesh.rotation.x = 0.35;
  mesh.frustumCulled = false;
  return mesh;
}

/* ————— Frozen pond with real planar reflection ————— */

export function createIcePond(useReflection = true) {
  const group = new Group();
  const material = new MeshBasicNodeMaterial();
  const ice = new Mesh(new CircleGeometry(7.6, 64), material);
  const reflection = useReflection ? reflector({ target: ice, resolutionScale: 0.5, bounces: false }) : null;
  if (reflection) {
    const fresnel = normalView.z.abs().oneMinus().clamp(0, 1).pow(2.2).mul(0.72).add(0.2);
    const tint = mix(
      color('#0d1c2c'),
      color('#1c3247'),
      mx_noise_float(positionWorld.mul(1.4)).mul(0.5).add(0.5),
    );
    const cracks = mx_noise_float(positionWorld.mul(2.2)).abs().oneMinus().clamp(0, 1).pow(85).mul(0.012);
    material.colorNode = mix(tint, reflection.rgb.mul(color('#9fb6cc')), fresnel).add(cracks);
  }
  const fallback = new MeshBasicNodeMaterial();
  fallback.colorNode = mix(
      color('#101f30'),
      color('#22394f'),
      mx_noise_float(positionWorld.mul(1.4)).mul(0.5).add(0.5),
    );
  if (!reflection) ice.material = fallback;
  ice.rotation.x = -Math.PI / 2;
  ice.position.set(24, 0.03, 3.0);
  group.add(ice);

  const rim = new Mesh(
    new RingGeometry(7.55, 8.0, 64),
    new MeshStandardNodeMaterial({ color: new Color('#aebfd4'), roughness: 0.95 }),
  );
  rim.rotation.x = -Math.PI / 2;
  rim.position.set(24, 0.035, 3.0);
  group.add(rim);
  return {
    group,
    setEconomy(enabled: boolean) {
      ice.material = reflection && !enabled ? material : fallback;
    },
    dispose() {
      reflection?.dispose();
      // The active material belongs to the scene graph.
      (ice.material === material ? fallback : material).dispose();
    },
  };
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
