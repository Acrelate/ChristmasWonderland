import {
  Data3DTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat, Vector3,
  type MeshStandardNodeMaterial, type Node,
} from 'three/webgpu';
import { diffuseColor, materialEmissive, max, mix, normalWorld, positionWorld, texture3D, uniform, float, vec3 } from 'three/tsl';

// A static point light. Intensity is in candela so the same number can drive a
// real PointLight; range is where the contribution reaches zero.
export interface Emitter {
  x: number; y: number; z: number;
  r: number; g: number; b: number;
  intensity: number;
  range: number;
  /** Strength of the ground bounce it casts (0 = none). */
  bounce?: number;
  /** Outward wall normal for window emitters; the bounce lands in front of it. */
  nx?: number; nz?: number;
}

// A yawed box that light cannot pass through: buildings, stalls and towers.
export interface Occluder {
  x: number; z: number;
  hw: number; hd: number;
  h: number;
  c: number; s: number;
}

export interface VolumeOptions {
  cell: number;
  min: [number, number, number];
  max: [number, number, number];
}

const CELL = 8;
// Six upward directions, one vertical and five at 52 degrees.
const SKY: [number, number, number][] = [[0, 1, 0]];
for (let k = 0; k < 5; k++) SKY.push([Math.cos(k * 1.2566) * 0.62, 0.78, Math.sin(k * 1.2566) * 0.62]);

/**
 * Bakes the village's fixed lights into a probe grid once, at load time. Each
 * probe stores the irradiance summed over lights, the direction they arrive
 * from and how open the sky is. Materials sample the result as diffuse light,
 * so every window, string light and stall lamp lights its surroundings without
 * a per-fragment light loop. See docs/planning/realism-plan.md §2.
 */
export function createLightVolume({ cell, min, max: bound }: VolumeOptions) {
  const size: [number, number, number] = [bound[0] - min[0], bound[1] - min[1], bound[2] - min[2]];
  const nx = Math.ceil(size[0] / cell), ny = Math.ceil(size[1] / cell), nz = Math.ceil(size[2] / cell);
  const count = nx * ny * nz;
  const irradiance = new Float32Array(count * 3);
  const heading = new Float32Array(count * 3);
  const openness = new Float32Array(count).fill(1);
  const emitters: Emitter[] = [];
  const occluders: Occluder[] = [];

  const gw = Math.ceil(size[0] / CELL) + 1, gh = Math.ceil(size[2] / CELL) + 1;
  const grid: number[][] = Array.from({ length: gw * gh }, () => []);
  const rooftop = new Float32Array(gw * gh);
  let stamp = 0;
  const seen = new Int32Array(4096);
  const clampI = (i: number) => Math.min(gw - 1, Math.max(0, i));
  const clampJ = (j: number) => Math.min(gh - 1, Math.max(0, j));

  function occlude(o: Occluder) {
    occluders.push(o);
    const index = occluders.length - 1;
    const reach = Math.hypot(o.hw, o.hd);
    const i0 = Math.floor((o.x - reach - min[0]) / CELL), i1 = Math.floor((o.x + reach - min[0]) / CELL);
    const j0 = Math.floor((o.z - reach - min[2]) / CELL), j1 = Math.floor((o.z + reach - min[2]) / CELL);
    for (let j = Math.max(0, j0); j <= Math.min(gh - 1, j1); j++) {
      for (let i = Math.max(0, i0); i <= Math.min(gw - 1, i1); i++) {
        grid[j * gw + i].push(index);
        rooftop[j * gw + i] = Math.max(rooftop[j * gw + i], o.h);
      }
    }
  }

  // True when a building lies between two points. The walk visits only the
  // grid cells the segment crosses.
  function blocked(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const id = ++stamp;
    let i = clampI(Math.floor((ax - min[0]) / CELL));
    let j = clampJ(Math.floor((az - min[2]) / CELL));
    const si = dx > 0 ? 1 : -1, sj = dz > 0 ? 1 : -1;
    const ti = dx !== 0 ? Math.abs(CELL / dx) : Infinity, tj = dz !== 0 ? Math.abs(CELL / dz) : Infinity;
    let nextI = dx !== 0 ? (dx > 0 ? (min[0] + (i + 1) * CELL - ax) : (ax - (min[0] + i * CELL))) / Math.abs(dx) : Infinity;
    let nextJ = dz !== 0 ? (dz > 0 ? (min[2] + (j + 1) * CELL - az) : (az - (min[2] + j * CELL))) / Math.abs(dz) : Infinity;
    for (let step = 0; step < 96; step++) {
      for (const index of grid[j * gw + i]) {
        if (seen[index] === id) continue;
        seen[index] = id;
        const o = occluders[index];
        // Segment vs yawed box, in the box's own axes.
        const ox = ax - o.x, oz = az - o.z;
        const lx = o.c * ox - o.s * oz, lz = o.s * ox + o.c * oz;
        const ldx = o.c * dx - o.s * dz, ldz = o.s * dx + o.c * dz;
        let enter = 0, leave = 1, hit = true;
        const slabs = [lx, ldx, -o.hw, o.hw, lz, ldz, -o.hd, o.hd, ay, dy, 0, o.h];
        for (let k = 0; k < 12 && hit; k += 4) {
          const origin = slabs[k], direction = slabs[k + 1], low = slabs[k + 2], high = slabs[k + 3];
          if (direction === 0) { if (origin < low || origin > high) hit = false; continue; }
          let a = (low - origin) / direction, b = (high - origin) / direction;
          if (a > b) { const t = a; a = b; b = t; }
          if (a > enter) enter = a;
          if (b < leave) leave = b;
          if (enter > leave) hit = false;
        }
        if (hit && leave > 0.001) return true;
      }
      if (nextI < nextJ) { if (nextI > 1) break; i += si; nextI += ti; } else { if (nextJ > 1) break; j += sj; nextJ += tj; }
      if (i < 0 || j < 0 || i >= gw || j >= gh) break;
    }
    return false;
  }

  function inside(x: number, z: number) {
    for (const o of occluders) {
      const ox = x - o.x, oz = z - o.z;
      if (Math.abs(o.c * ox - o.s * oz) < o.hw && Math.abs(o.s * ox + o.c * oz) < o.hd) return true;
    }
    return false;
  }

  const emit = (e: Emitter) => { emitters.push(e); };

  function splat(e: Emitter) {
    if (e.range <= 0) return;
    const r2 = e.range * e.range;
    const reach = e.range + cell;
    const i0 = Math.max(0, Math.floor((e.x - reach - min[0]) / cell)), i1 = Math.min(nx - 1, Math.ceil((e.x + reach - min[0]) / cell));
    const j0 = Math.max(0, Math.floor((e.y - reach - min[1]) / cell)), j1 = Math.min(ny - 1, Math.ceil((e.y + reach - min[1]) / cell));
    const k0 = Math.max(0, Math.floor((e.z - reach - min[2]) / cell)), k1 = Math.min(nz - 1, Math.ceil((e.z + reach - min[2]) / cell));
    const lum = 0.2126 * e.r + 0.7152 * e.g + 0.0722 * e.b;
    for (let k = k0; k <= k1; k++) {
      const dz = min[2] + (k + 0.5) * cell - e.z;
      for (let j = j0; j <= j1; j++) {
        const dy = min[1] + (j + 0.5) * cell - e.y;
        for (let i = i0; i <= i1; i++) {
          const dx = min[0] + (i + 0.5) * cell - e.x;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > r2) continue;
          const x = min[0] + (i + 0.5) * cell, y = min[1] + (j + 0.5) * cell, z = min[2] + (k + 0.5) * cell;
          if (blocked(x, y, z, e.x, e.y, e.z)) continue;
          // Inverse square with a smooth cutoff at the range.
          const f = 1 - (d2 / r2) ** 2;
          const power = e.intensity * f * f / (d2 + 0.06);
          const p = ((k * ny + j) * nx + i) * 3;
          irradiance[p] += e.r * power; irradiance[p + 1] += e.g * power; irradiance[p + 2] += e.b * power;
          // dx points away from the source, but the cosine uses the incident direction.
          const w = -power * lum / Math.sqrt(Math.max(d2, 1e-8));
          heading[p] += dx * w; heading[p + 1] += dy * w; heading[p + 2] += dz * w;
        }
      }
    }
  }

  // Snow reflects most of the light that reaches it. Model the bright ground
  // under each lamp and window as a few weak sources shining upwards.
  function bounce(e: Emitter) {
    const strength = e.bounce ?? 0;
    if (!strength) return;
    const window = e.nx !== undefined;
    const along = window ? Math.atan2(e.nz!, e.nx!) : 0;
    const patches = window ? 3 : 6;
    for (let k = 0; k < patches; k++) {
      const angle = along + (window ? (k - 1) * 0.75 : k * 1.047 + e.x * 0.7);
      const radius = window ? 0.9 : 1.1 + (k % 3) * 0.85;
      const x = e.x + Math.cos(angle) * radius, z = e.z + Math.sin(angle) * radius;
      if (inside(x, z) || blocked(e.x, e.y, e.z, x, 0.03, z)) continue;
      const dy = 0.03 - e.y;
      const d2 = radius * radius + dy * dy;
      const ground = e.intensity / (d2 + 0.06) * (-dy / Math.sqrt(d2));
      // Radiance of the lit patch times its area, split evenly over the samples.
      const power = ground * 0.72 * strength * (window ? 1.2 : 3.0) / Math.PI;
      emit({ x, y: 0.03, z, r: e.r * 0.92, g: e.g * 0.96, b: e.b, intensity: power, range: 3.4 });
    }
  }

  function sky() {
    for (let k = 0; k < nz; k++) {
      for (let j = 0; j < ny; j++) {
        const y = min[1] + (j + 0.5) * cell;
        if (y > 17) continue;
        for (let i = 0; i < nx; i++) {
          const x = min[0] + (i + 0.5) * cell, z = min[2] + (k + 0.5) * cell;
          const ci = clampI(Math.floor((x - min[0]) / CELL)), cj = clampJ(Math.floor((z - min[2]) / CELL));
          // Above every roof within reach, the sky is unobstructed.
          let top = 0;
          for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) top = Math.max(top, rooftop[(cj + b) * gw + ci + a] ?? 0);
          if (y > top + 1) continue;
          let clear = 0;
          for (const [sx, sy, sz] of SKY) if (!blocked(x, y, z, x + sx * 70, y + sy * 70, z + sz * 70)) clear++;
          openness[(k * ny + j) * nx + i] = clear / SKY.length;
        }
      }
    }
  }

  const makeTexture = () => {
    const map = new Data3DTexture(new Uint16Array(count * 4), nx, ny, nz);
    map.type = HalfFloatType;
    map.format = RGBAFormat;
    map.minFilter = map.magFilter = LinearFilter;
    map.generateMipmaps = false;
    map.needsUpdate = true;
    return map;
  };
  // The textures exist before the bake so materials can reference them.
  const light = makeTexture();
  const aim = makeTexture();

  let baked = false;
  function bake() {
    if (baked) return;
    baked = true;
    for (const e of emitters.slice()) bounce(e);
    for (const e of emitters) splat(e);
    sky();
    // Outgoing radiance of a white diffuse surface is irradiance over pi.
    const inverse = 1 / Math.PI;
    const confidence = new Float32Array(count);
    for (let p = 0; p < count; p++) {
      const q = p * 3;
      const length = Math.hypot(heading[q], heading[q + 1], heading[q + 2]);
      if (length > 1e-9) {
        heading[q] /= length; heading[q + 1] /= length; heading[q + 2] /= length;
        const lum = 0.2126 * irradiance[q] + 0.7152 * irradiance[q + 1] + 0.0722 * irradiance[q + 2];
        // heading was weighted by length, so this ratio is 1 for a single lamp.
        confidence[p] = lum > 1e-9 ? Math.min(1, length / lum) : 0;
      } else heading[q + 1] = 1;
      irradiance[q] *= inverse; irradiance[q + 1] *= inverse; irradiance[q + 2] *= inverse;
    }
    const half = DataUtils.toHalfFloat;
    const fill = (map: Data3DTexture, values: Float32Array, extra: Float32Array) => {
      const data = map.image.data as Uint16Array;
      for (let p = 0; p < count; p++) {
        data[p * 4] = half(values[p * 3]);
        data[p * 4 + 1] = half(values[p * 3 + 1]);
        data[p * 4 + 2] = half(values[p * 3 + 2]);
        data[p * 4 + 3] = half(extra[p]);
      }
      map.needsUpdate = true;
    };
    fill(light, irradiance, openness);
    fill(aim, heading, confidence);
  }

  const origin = new Vector3(...min);
  const extent = new Vector3(nx * cell, ny * cell, nz * cell);
  const strength = uniform(1);
  const wired = new Set<MeshStandardNodeMaterial>();
  const offset = vec3(origin), span = vec3(extent);

  /** Diffuse outgoing radiance of a white surface here, before albedo. */
  function sample(at: Node<"vec3"> = positionWorld) {
    const cellUv = at.sub(offset).div(span);
    const total = texture3D(light, cellUv);
    const toward = texture3D(aim, cellUv);
    // Between light from every side (a quarter of the total) and a single lamp.
    return total.rgb.mul(mix(float(0.25), max(normalWorld.dot(toward.xyz), 0), toward.w)) as Node<"vec3">;
  }

  /** Fraction of the sky visible from a point: 1 in the open, 0 indoors. */
  const opennessAt = (at: Node<"vec3"> = positionWorld) => texture3D(light, at.sub(offset).div(span)).a;

  /** Adds the baked light to a lit material, plus any extra glow. Safe to repeat. */
  function apply(material: MeshStandardNodeMaterial, extra?: Node<"vec3">, weight = 1) {
    if (wired.has(material)) return material;
    wired.add(material);
    const own = (material.emissiveNode ?? materialEmissive) as Node<"vec3">;
    const bakedLight = sample(positionWorld.add(normalWorld.mul(cell * 0.45)))
      .mul(diffuseColor.rgb).mul(strength).mul(weight);
    material.emissiveNode = (extra ? bakedLight.add(extra) : bakedLight).add(own);
    return material;
  }

  return {
    bake, emit, occlude, apply, sample, openness: opennessAt, strength, light, aim, origin, extent, cell,
    emitters, occluders,
    dispose() { light.dispose(); aim.dispose(); },
  };
}

export type LightVolume = ReturnType<typeof createLightVolume>;
