import {
  BoxGeometry, Color, MeshBasicNodeMaterial, PlaneGeometry, type Texture, CylinderGeometry, DynamicDrawUsage, Group, InstancedMesh, MeshStandardNodeMaterial,
  Object3D, SphereGeometry, type BufferGeometry,
} from 'three/webgpu';

// One batch per silhouette. Joint transforms are evaluated in each pedestrian's local frame.
export function buildCrowd(soft: Texture) {
  const group = new Group();
  const wool = new MeshStandardNodeMaterial({ roughness: 0.93 });
  const root = new Object3D(), bone = new Object3D();
  const tint = new Color();
  const batches: { mesh: InstancedMesh; cursor: number }[] = [];
  function batch(geometry: BufferGeometry, material: MeshStandardNodeMaterial | MeshBasicNodeMaterial = wool) {
    const mesh = new InstancedMesh(geometry, material, 1024);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.raycast = () => {};
    group.add(mesh);
    const entry = { mesh, cursor: 0 };
    batches.push(entry);
    return entry;
  }
  const shadow = batch(new PlaneGeometry().rotateX(-Math.PI / 2),
    new MeshBasicNodeMaterial({ map: soft, transparent: true, opacity: 0.79, depthWrite: false }));
  const round = batch(new SphereGeometry(0.5, 12, 8));
  const box = batch(new BoxGeometry());
  const flare = batch(new CylinderGeometry(0.39, 0.53, 1, 12));
  let init = true;
  function part(batch: typeof round, color: string, x: number, y: number, z: number,
    w: number, h: number, d: number, pitch = 0, roll = 0, yaw = 0) {
    bone.position.set(x, y, z);
    bone.scale.set(w, h, d);
    bone.rotation.set(pitch, yaw, roll);
    bone.updateMatrix();
    bone.matrix.premultiply(root.matrix);
    if (init) batch.mesh.setColorAt(batch.cursor, tint.set(color));
    batch.mesh.setMatrixAt(batch.cursor++, bone.matrix);
  }

  const coats = ['#a32934', '#216058', '#b57435', '#293e60', '#763449', '#446a77'];
  const accessories = ['#ffc660', '#f7e2b9', '#b92b38', '#78ad9a'];
  const skins = ['#ffbf8d', '#b46a48', '#e99e70', '#fdd2a2'];
  const boots = '#361f20', dark = '#202238';
  function person(n: number, x: number, z: number, yaw: number, t: number, speed = 0) {
    const coat = coats[n % 6], scarf = accessories[n % 4], skin = skins[(n * 7) % 4];
    const size = n % 9 === 2 ? 0.78 : 0.94 + (n % 5) * 0.027;
    root.position.set(x, 0, z);
    root.rotation.y = yaw;
    root.scale.setScalar(size);
    root.updateMatrix();
    part(shadow, '#140b17', 0, 0.026, 0, 1.1, 1, 1.28);
    const phase = t * speed / (1.14 * size) + n * 0.317;
    const bob = speed ? -0.021 * Math.cos(phase * Math.PI * 4) : 0.009 * Math.sin(t * 2 + n);
    const hip = (speed ? 0.824 : 0.872) + bob;
    const turn = Math.sin(t * 0.97 + n) * (speed ? 0.12 : 0.43);
    const hair = n % 2 ? '#673726' : '#301d21';
    for (const side of [-1, 1]) {
      // Constant stance velocity prevents sliding. The free foot clears the ground on its return.
      const u = (phase + (side > 0 ? 0.5 : 0)) % 1;
      const swing = Math.max(0, 2 * u - 1);
      const ankleZ = speed ? (u < 0.5 ? 0.285 - 1.14 * u : -0.285 * Math.cos(swing * Math.PI)) : 0.045 * side;
      const ankleY = 0.12 + (speed ? 0.125 * Math.sin(Math.PI * swing) : 0);
      const dy = hip - ankleY, length = Math.hypot(dy, ankleZ);
      const bend = speed ? Math.sqrt(Math.max(0, 0.38 ** 2 - length ** 2 / 4)) : 0.025;
      const ky = (hip + ankleY) / 2 + bend * ankleZ / length;
      const kz = ankleZ / 2 + bend * dy / length;
      const leg = side * 0.105;
      part(round, dark, leg, (hip + ky) / 2, kz / 2, 0.182, 0.49, 0.18, -Math.atan2(kz, hip - ky));
      part(round, dark, leg, (ky + ankleY) / 2, (kz + ankleZ) / 2, 0.15, 0.49, 0.15, Math.atan2(kz - ankleZ, ky - ankleY));
      part(round, boots, leg, ankleY - 0.037, ankleZ + 0.052, 0.175, 0.166, 0.3);
      part(flare, boots, leg, ankleY + 0.045, ankleZ, 0.174, 0.18, 0.18);
      const arm = speed ? ankleZ * 1.35 : -0.23 - 0.13 * Math.sin(n + side * t * 1.7);
      const handZ = 0.085 - Math.sin(arm) * 0.5;
      const handY = hip + 0.43 - Math.cos(arm) * 0.5;
      part(round, coat, side * 0.247, hip + 0.19, handZ / 2, 0.176, 0.67, 0.198, arm - 0.15, side * 0.12);
      part(round, scarf, side * 0.276, handY, handZ, 0.145, 0.187, 0.155);
      if (side === 1 && n % 3 === 0) {
        part(box, '#b98454', 0.36, handY - 0.235, handZ, 0.19, 0.32, 0.34);
        for (const offset of [-0.09, 0.09]) part(box, boots, 0.34, handY - 0.04, handZ + offset, 0.02, 0.18, 0.02);
      }
    }
    part(flare, coat, 0, hip + 0.12, 0, 0.535, 0.66, 0.43);
    part(round, coat, 0, hip + 0.398, 0, 0.486, 0.29, 0.364);
    for (let i = 0; i < 4; i++) part(round, '#f1c782', 0, hip - 0.08 + i * 0.118, 0.222 - i * 0.009, 0.035, 0.035, 0.035);
    part(round, scarf, 0, hip + 0.524, 0, 0.47, 0.176, 0.41);
    part(box, scarf, 0.108, hip + 0.348, 0.195, 0.112, 0.34, 0.052, -0.08, 0.13);
    root.rotation.y += turn;
    root.updateMatrix();
    part(round, skin, 0, hip + 0.715, 0.02, 0.355, 0.407, 0.354);
    part(round, hair, 0, hip + 0.75, -0.062, 0.394, 0.411, 0.326);
    for (const side of [-1, 1]) {
      part(round, hair, side * 0.157, hip + 0.736, 0.051, 0.076, 0.182, 0.12);
      part(round, dark, side * 0.068, hip + 0.724, 0.181, 0.03, 0.047, 0.025);
      part(round, '#d67560', side * 0.099, hip + 0.676, 0.158, 0.055, 0.03, 0.019);
    }
    part(round, skin, 0, hip + 0.677, 0.193, 0.053, 0.049, 0.056);
    part(round, coat, 0, hip + 0.882, 0, 0.412, 0.306, 0.423);
    part(flare, scarf, 0, hip + 0.835, 0, 0.427, 0.087, 0.447);
    part(round, scarf, 0, hip + 1.051, 0, 0.132, 0.132, 0.132);
  }

  function update(t: number) {
    for (const batch of batches) batch.cursor = 0;
    for (let i = 0; i < 11; i++) {
      const side = i % 2 ? 1 : -1;
      person(i, -21 + side * (1.42 + (i % 3) * 0.32), -10 + i * 2, side * 1.35, t);
    }
    for (let i = 0; i < 12; i++) {
      const r = i % 2 ? 8.1 : 10.7;
      const v = i % 2 ? 0.96 : -1.18;
      const a = i * Math.PI / 6 + t * v / r;
      person(i + 11, Math.sin(a) * r, Math.cos(a) * r, a + Math.sign(v) * Math.PI / 2, t, Math.abs(v));
    }
    person(25, 8.3, -14, 2.7, t);
    person(26, 9.1, -14.7, -1, t);
    person(27, -5, -2, 1.2, t);
    for (const { mesh, cursor } of batches) {
      mesh.count = cursor;
      mesh.instanceMatrix.needsUpdate = true;
    }
    init = false;
  }
  update(0);
  return { group, update };
}
