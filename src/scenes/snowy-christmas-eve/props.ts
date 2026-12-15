import { MeshStandardNodeMaterial, type Mesh, type MeshStandardMaterial } from 'three/webgpu';
import { color, materialColor, mix, mx_noise_float, normalWorld, positionWorld } from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// These four assets use metres, Y up and +Z forward. Keep the original UVs,
// normals and packed roughness/metalness data when converting to node materials.
export async function loadProps() {
  const loader = new GLTFLoader();
  async function load(id: string) {
    try {
      const { scene } = await loader.loadAsync(import.meta.env.BASE_URL + 'models/' + id + '/' + id + '_1k.gltf');
      scene.updateMatrixWorld(true);
      const parts: Array<{ geometry: Mesh['geometry']; material: MeshStandardNodeMaterial }> = [];
      const materials = new Map<MeshStandardMaterial, MeshStandardNodeMaterial>();
      scene.traverse(object => {
        const mesh = object as Mesh<Mesh['geometry'], MeshStandardMaterial>;
        if (!mesh.isMesh) return;
        const src = mesh.material;
        let mat = materials.get(src);
        if (!mat) {
          mat = new MeshStandardNodeMaterial({
            color: src.color, map: src.map, normalMap: src.normalMap, normalScale: src.normalScale,
            roughness: src.roughness, roughnessMap: src.roughnessMap,
            metalness: src.metalness, metalnessMap: src.metalnessMap, side: src.side,
          });
          if (src.name.endsWith('_bulb')) {
            mat.emissive.set('#ffd19a').multiplyScalar(18);
          } else if (src.name.endsWith('_glass')) {
            mat.transparent = true;
            mat.depthWrite = false;
            mat.opacity = 0.33;
            mat.emissive.set('#ffb75b').multiplyScalar(2.8);
          } else {
            // Fresh snow catches the upper edges of iron scrolls and slats.
            const patch = mx_noise_float(positionWorld.mul(5.2));
            const snow = normalWorld.y.add(patch.mul(0.52)).smoothstep(0.79, 1.12);
            mat.colorNode = mix(materialColor.rgb, color('#dce6f1'), snow);
          }
          materials.set(src, mat);
        }
        parts.push({ geometry: mesh.geometry.applyMatrix4(mesh.matrixWorld), material: mat });
      });
      return parts.length ? parts : null;
    } catch {
      console.warn('Using simple village prop for', id);
      return null;
    }
  }
  const [bench, lamp, crate, barrel] = await Promise.all([
    load('painted_wooden_bench'), load('street_lamp_01'), load('wooden_crate_01'), load('wine_barrel_01'),
  ]);
  return { bench, lamp, crate, barrel };
}

export type VillageProps = Awaited<ReturnType<typeof loadProps>>;
