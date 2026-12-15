import type { DisposableBag } from '@/engine/core/disposable';
import { disposeObject } from '@/engine/three/dispose';
import type { LightVolume } from './lightvolume';
import { Group, InstancedMesh, Matrix4, Vector3, MeshStandardNodeMaterial, type Mesh, type MeshStandardMaterial, type Texture } from 'three/webgpu';
import { color, materialColor, mix, mx_noise_float, normalWorld, positionWorld } from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Preserve the original UVs, transforms and packed PBR channels.
async function load(bag: DisposableBag, id: string, size = 1024) {
  const originals = new Set<ImageBitmap>();
  const loader = new GLTFLoader();
  try {
    const { scene } = await loader.loadAsync(import.meta.env.BASE_URL + 'models/' + id + '/' + id + '_1k.gltf');
    scene.updateMatrixWorld(true);
    const parts: Array<{ geometry: Mesh['geometry']; material: MeshStandardNodeMaterial }> = [];
    const materials = new Map<MeshStandardMaterial, MeshStandardNodeMaterial>();
    scene.traverse(object => {
      const mesh = object as Mesh<Mesh['geometry'], MeshStandardMaterial>;
      if (!mesh.isMesh) return;
      const src = mesh.material;
      for (const value of Object.values(src)) {
        if (value?.isTexture && value.image?.close) originals.add(value.image);
      }
      // The scan includes loose connectors and an unassembled second seat.
      if (id === 'modular_street_seating' &&
          (/^connector_/.test(mesh.name) || mesh.name === 'seat_bench' || mesh.name === 'suspended_support_02')) return;
      let mat = materials.get(src);
      if (!mat) {
        mat = new MeshStandardNodeMaterial({
          color: src.color, map: src.map, normalMap: src.normalMap, normalScale: src.normalScale,
          roughness: src.roughness, roughnessMap: src.roughnessMap,
          metalness: src.metalness, metalnessMap: src.metalnessMap, side: src.side,
        });
        if (src.name.match(/_(bulb|flame)$/)) {
          mat.emissive.set('#ffd19a').multiplyScalar(18);
        } else if (src.name.endsWith('_glass')) {
          mat.transparent = true;
          mat.depthWrite = false;
          mat.opacity = 0.33;
          mat.emissive.set('#ffb75b').multiplyScalar(2.8);
        } else if (!['barrel_stove', 'CheeseBox_01', 'wicker_basket_01'].includes(id)) {
          // Fresh snow catches the upper edges of iron scrolls and slats.
          const patch = mx_noise_float(positionWorld.mul(5.2));
          const snow = normalWorld.y.add(patch.mul(0.52)).smoothstep(0.79, 1.12);
          mat.colorNode = mix(materialColor.rgb, color('#dce6f1'), snow);
        }
        materials.set(src, mat);
      }
      parts.push({ geometry: mesh.geometry.clone().applyMatrix4(mesh.matrixWorld), material: mat });
    });
    // A counter prop rarely occupies more than a few hundred pixels. Limit
    // the uploaded size of its maps, including the shared packed ORM texture.
    const maps = new Set<Texture>();
    for (const mat of materials.values()) {
      for (const map of [mat.map, mat.normalMap, mat.roughnessMap, mat.metalnessMap]) {
        if (map) maps.add(map);
      }
    }
    if (size < 1024 && typeof createImageBitmap === 'function') {
      await Promise.all(Array.from(maps, async map => {
        const image = map.image as ImageBitmap;
        if (image.width <= size) return;
        const small = await createImageBitmap(image, {
          resizeWidth: size, resizeHeight: Math.max(1, Math.round(image.height * size / image.width)),
          resizeQuality: 'high', colorSpaceConversion: 'none',
        }).catch(() => null);
        if (small) {
          map.image = small;
          map.needsUpdate = true;
          originals.add(small);
        }
      }));
    }
    // GLTFLoader may share a bitmap across several PBR maps. Keep only the
    // final images until scene teardown, including full-size startup models.
    const retained = new Set<ImageBitmap>();
    for (const map of maps) {
      const image = map.image as ImageBitmap;
      if (originals.delete(image)) retained.add(image);
    }
    bag.onDispose(() => { for (const bitmap of retained) bitmap.close(); });
    return parts.length ? parts : null;
  } catch (error) {
    if (!bag.isDisposed) console.warn('Could not load village prop', id, error);
    return null;
  } finally {
    for (const bitmap of originals) bitmap.close();
  }
}

export async function loadProps(bag: DisposableBag) {
  const [bench, lamp, crate, barrel, stove] = await Promise.all([
    load(bag, 'painted_wooden_bench'), load(bag, 'street_lamp_01'), load(bag, 'wooden_crate_01'), load(bag, 'wine_barrel_01'), load(bag, 'barrel_stove'),
  ]);
  return { bench, lamp, crate, barrel, stove };
}

export type VillageProps = Awaited<ReturnType<typeof loadProps>>;

// Batch placements by asset, including multi-part glTFs with shared geometry.
// Start at most two new downloads at once and keep loaded props for repeat visits.
export function localProps(parent: Group, light: LightVolume, bag: DisposableBag, onReady: (id: string) => void) {
  const jobs = new Map<string, { at: Vector3; matrix: Matrix4; destination: string }[]>();
  const detail = new Group();
  parent.add(detail);
  let loading = 0;

  function put(id: string, origin: Matrix4, destination: string,
    x: number, y: number, z: number, scale = 1, yaw = 0, pitch = 0) {
    const local = new Matrix4().makeRotationY(yaw).multiply(new Matrix4().makeRotationX(pitch));
    local.scale(new Vector3(scale, scale, scale)).setPosition(x, y, z).premultiply(origin);
    const placements = jobs.get(id) ?? [];
    placements.push({ at: new Vector3().setFromMatrixPosition(local), matrix: local, destination });
    jobs.set(id, placements);
  }

  function update(eye: Vector3, economy: boolean) {
    if (bag.isDisposed || loading >= 2 || !jobs.size) return;
    const radius = economy ? 10 : 18;
    for (const [id, placements] of jobs) {
      if (!placements.some(p => p.at.distanceToSquared(eye) < radius * radius)) continue;
      jobs.delete(id);
      loading++;
      void load(bag, id, economy ? 256 : 512).then(parts => {
        if (!parts) return;
        const group = new Group();
        group.name = id;
        for (const part of parts) {
          const mesh = new InstancedMesh(part.geometry, part.material, placements.length);
          placements.forEach((p, i) => mesh.setMatrixAt(i, p.matrix));
          mesh.userData.destinations = placements.map(p => p.destination);
          mesh.receiveShadow = true;
          group.add(mesh);
        }
        if (bag.isDisposed) { disposeObject(group); return; }
        for (const part of parts) light.apply(part.material);
        detail.add(group);
        onReady(id);
      }).finally(() => { loading--; });
      if (loading >= 2) break;
    }
  }
  return { put, update };
}
