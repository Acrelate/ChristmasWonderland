import type { Material, Object3D, Texture, WebGPURenderer } from 'three/webgpu';

/** Deep-dispose an object graph's geometries, materials and textures. */
export function disposeObject(root: Object3D) {
  const geometries = new Set<{ dispose(): void }>();
  const textures = new Set<Texture>();
  const materials = new Set<Material>();
  root.traverse((object) => {
    const mesh = object as Object3D & {
      geometry?: { dispose: () => void };
      material?: Material | Material[];
    };
    if ('isInstancedMesh' in object && 'dispose' in object && typeof object.dispose === 'function') object.dispose();
    if (mesh.geometry) geometries.add(mesh.geometry);
    const list = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const material of list) materials.add(material);
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) {
    for (const value of Object.values(material)) {
      if (value && typeof value === 'object' && 'isTexture' in value) textures.add(value as Texture);
    }
    material.dispose();
  }
  for (const texture of textures) texture.dispose();
}

export function disposeRenderer(renderer: WebGPURenderer) {
  renderer.dispose();
}
