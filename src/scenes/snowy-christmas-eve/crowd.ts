import { billboardGeometry } from './fx';
import { attribute, texture, vec2, vec4, cameraPosition, materialColor, mx_noise_float, normalWorld, positionWorld, uv } from 'three/tsl';
import {
  Mesh, InstancedBufferAttribute, SpriteNodeMaterial, BoxGeometry, Color, LatheGeometry, Vector2, MeshBasicNodeMaterial, PlaneGeometry, type Texture, CylinderGeometry, DynamicDrawUsage, Group, InstancedMesh, MeshStandardNodeMaterial,
  Object3D, SphereGeometry, type BufferGeometry,
} from 'three/webgpu';

// One batch per silhouette. Joint transforms are evaluated in each pedestrian's local frame.
export function buildCrowd(soft: Texture) {
  const group = new Group();
  // Three soft puffs per exhalation share one draw call and follow each head.
  const breathGeometry = billboardGeometry(96);
  const puffs = new InstancedBufferAttribute(new Float32Array(96 * 4), 4).setUsage(DynamicDrawUsage);
  breathGeometry.setAttribute('aBreath', puffs);
  const puff = attribute('aBreath', 'vec4') as unknown as ReturnType<typeof vec4>;
  const vapour = new SpriteNodeMaterial({ map: soft, transparent: true, depthWrite: false });
  vapour.positionNode = puff.xyz;
  vapour.scaleNode = vec2(puff.w.mul(0.35).add(0.087), puff.w.mul(0.226).add(0.083));
  vapour.opacityNode = texture(soft, uv()).a.mul(puff.w.mul(Math.PI).sin()).mul(0.155)
    .mul(cameraPosition.sub(puff.xyz).length().smoothstep(7, 16).oneMinus());
  vapour.color.set('#c1d4e4');
  const breath = new Mesh(breathGeometry, vapour);
  breath.layers.set(1);
  breath.frustumCulled = false;
  group.add(breath);
  let exhaled = 0;
  // Lighting comes from the baked volume, wired in by the scene.
  const wool = new MeshStandardNodeMaterial({ roughness: 0.93 });
  const weave = mx_noise_float(uv().mul(83)).mul(0.17).add(1);
  const grazing = cameraPosition.sub(positionWorld).normalize().dot(normalWorld).abs().oneMinus();
  wool.colorNode = materialColor.rgb.mul(weave).mul(grazing.pow(3).mul(0.64).add(1));
  const root = new Object3D(), bone = new Object3D();
  const tint = new Color();
  const batches: { mesh: InstancedMesh; cursor: number }[] = [];
  function batch(geometry: BufferGeometry, material: MeshStandardNodeMaterial | MeshBasicNodeMaterial = wool) {
    const mesh = new InstancedMesh(geometry, material, geometry instanceof SphereGeometry ? 640 : 256);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.receiveShadow = material === wool;
    mesh.raycast = () => {};
    group.add(mesh);
    const entry = { mesh, cursor: 0 };
    batches.push(entry);
    return entry;
  }
  const shadow = batch(new PlaneGeometry().rotateX(-Math.PI / 2),
    new MeshBasicNodeMaterial({ map: soft, transparent: true, opacity: 0.79, depthWrite: false }));
  const round = batch(new SphereGeometry(0.5, 9, 6));
  const box = batch(new BoxGeometry());
  // Elliptical profiles, rounded shoulders, a cinched waist and quilt seams.
  const parka = batch(new LatheGeometry([
    [0, 0], [0.47, 0], [0.5, 0.028], [0.48, 0.14], [0.46, 0.15], [0.48, 0.17],
    [0.44, 0.3], [0.42, 0.31], [0.436, 0.33], [0.4, 0.46], [0.39, 0.5],
    [0.435, 0.58], [0.42, 0.6], [0.45, 0.62], [0.48, 0.76], [0.47, 0.78],
    [0.49, 0.8], [0.48, 0.89], [0.4, 0.955], [0.25, 1], [0, 1],
  ].map(([x, y]) => new Vector2(x, y)), 14));
  const sleeve = batch(new LatheGeometry([
    [0, -0.5], [0.39, -0.5], [0.41, -0.42], [0.48, -0.39], [0.46, -0.19],
    [0.49, 0.01], [0.47, 0.07], [0.48, 0.24], [0.45, 0.42], [0.33, 0.48], [0, 0.5],
  ].map(([r, y]) => new Vector2(r, y)), 10));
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

  const coats = ['#711b28', '#203731', '#966336', '#202c40', '#58313c', '#455265', '#392f2a', '#b49c78'];
  const accessories = ['#9a6147', '#dbc6ac', '#7e1e28', '#4a5961', '#232026'];
  const skins = ['#ffbf8d', '#b46a48', '#e99e70', '#fdd2a2'];
  const boots = '#211c1a', dark = '#171c26';
  function person(n: number, x: number, z: number, yaw: number, t: number, speed = 0) {
    const coat = coats[n % coats.length], scarf = accessories[n % accessories.length], skin = skins[(n * 7) % 4];
    const size = n % 9 === 2 ? 0.78 : 0.94 + (n % 5) * 0.027;
    root.position.set(x, 0, z);
    root.rotation.y = yaw;
    root.scale.setScalar(size);
    root.updateMatrix();
    part(shadow, '#140b17', 0, 0.026, 0, 0.92, 1, 1.04);
    const phase = t * speed / (1.14 * size) + n * 0.317;
    const bob = speed ? -0.021 * Math.cos(phase * Math.PI * 4) : 0.009 * Math.sin(t * 2 + n);
    const hip = (speed ? 0.845 : 0.882) + bob;
    const turn = Math.sin(t * 0.97 + n) * (speed ? 0.12 : 0.43);
    const drinking = !speed && n % 3 === 1;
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
      part(sleeve, dark, leg, (hip + ky) / 2, kz / 2, 0.176, 0.47, 0.194, -Math.atan2(kz, hip - ky));
      part(sleeve, dark, leg, (ky + ankleY) / 2, (kz + ankleZ) / 2, 0.152, 0.435, 0.165, Math.atan2(kz - ankleZ, ky - ankleY));
      part(round, boots, leg, ankleY - 0.037, ankleZ + 0.052, 0.134, 0.137, 0.284);
      part(flare, boots, leg, ankleY + 0.045, ankleZ, 0.15, 0.21, 0.155);
      const arm = speed ? ankleZ * 1.03 : -0.16 - 0.075 * Math.sin(n + side * t * 1.7);
      const elbowZ = -Math.sin(arm + 0.15) * 0.31;
      const elbowY = hip + 0.51 - Math.cos(arm + 0.15) * 0.31;
      const holding = drinking && side === 1;
      const wrist = holding ? -1.92 + 0.15 * Math.sin(t + n) : arm - 0.32;
      const handZ = elbowZ - Math.sin(wrist) * 0.29;
      const handY = elbowY - Math.cos(wrist) * 0.29;
      part(round, coat, side * 0.211, (hip + 0.51 + elbowY) / 2, elbowZ / 2, 0.144, 0.412, 0.168, arm + 0.15, side * 0.14);
      part(sleeve, coat, side * 0.239, (elbowY + handY) / 2, (elbowZ + handZ) / 2, 0.148, 0.354, 0.164, wrist);
      part(round, boots, side * 0.24, handY, handZ, 0.103, 0.158, 0.12, wrist);
      if (holding) {
        part(flare, '#b03928', 0.18, handY + 0.048, handZ, 0.095, 0.125, 0.095, Math.PI);
        part(flare, '#f6ebda', 0.18, handY + 0.112, handZ, 0.101, 0.024, 0.101);
      }
      if (side === 1 && n % 3 === 0) {
        part(box, '#b98454', 0.28, handY - 0.235, handZ, 0.19, 0.32, 0.34);
        for (const offset of [-0.09, 0.09]) part(box, boots, 0.26, handY - 0.04, handZ + offset, 0.02, 0.18, 0.02);
      }
    }
    const hem = n % 3 === 0 ? 0.31 : n % 3 === 1 ? 0.11 : 0.215;
    part(parka, coat, 0, hip - hem, 0, 0.44, 0.605 + hem, 0.342, 0.037);
    // Hood and muffler nest around the neck, leaving a small exposed face.
    part(round, coat, 0, hip + 0.547, -0.125, 0.343, 0.193, 0.218, -0.4);
    for (let i = 0; i < 5; i++) part(round, '#b88d54', 0.029, hip - 0.038 + i * 0.12, 0.162, 0.016, 0.016, 0.016);
    part(round, scarf, 0, hip + 0.598, 0.043, 0.322, 0.149, 0.32, -0.26, 0.1);
    if (n % 2) part(box, scarf, 0.081, hip + 0.423, 0.172, 0.086, 0.343, 0.032, -0.16, 0.13);
    root.rotation.y += turn;
    root.updateMatrix();
    for (let k = 0; k < 3; k++) {
      const age = ((t + n * 1.39 - k * 0.125) % (3.35 + 0.16 * (n % 5))) / 0.96;
      if (age <= 0 || age >= 1) continue;
      const reach = (0.164 + 0.37 * age) * size, angle = yaw + turn;
      puffs.setXYZW(exhaled++, x + reach * Math.sin(angle) + age * age * 0.14,
        (hip + 0.66 + age * age * 0.224) * size, z + reach * Math.cos(angle), age);
    }
    part(round, hair, 0, hip + 0.703, 0.001, 0.222, 0.255, 0.224);
    part(round, skin, 0, hip + 0.695, 0.054, 0.182, 0.241, 0.184);
    for (const side of [-1, 1]) {
      part(round, hair, side * 0.088, hip + 0.688, 0.045, 0.047, 0.14, 0.08);
      part(round, dark, side * 0.037, hip + 0.716, 0.137, 0.026, 0.009, 0.009);
    }
    part(round, skin, 0, hip + 0.687, 0.146, 0.032, 0.045, 0.036);
    if (n % 4 === 0) {
      part(round, coat, 0, hip + 0.73, -0.022, 0.306, 0.34, 0.291);
      part(round, scarf, 0, hip + 0.74, 0.037, 0.274, 0.297, 0.174);
    } else {
      part(round, n % 2 ? scarf : dark, 0, hip + 0.804, 0, 0.235, 0.202, 0.246);
      part(flare, n % 2 ? scarf : dark, 0, hip + 0.771, 0.01, 0.25, 0.067, 0.267, 0.12);
    }
  }

  // Leave the centre of the aisle clear. Some shoppers face each other.
  const shoppers = [
    [0, -1.88, -9.8, -1.07], [1, 1.91, -7.35, 1.68], [2, 1.44, -6.85, 2.15],
    [3, -1.86, -3.13, -2.02], [4, -1.26, -2.6, -2.52], [5, 1.97, -1.81, 0.86],
    [6, -1.96, 1.52, -1.68], [7, 1.84, 3.71, 2.42], [8, 1.65, 2.78, 0.24],
    [9, -1.76, 6.91, -1.25], [10, 1.86, 10.24, 2.06],
  ];
  const walkers = [
    [11, 6.9, -1.75, 0.8], [12, 7.61, -1.71, 0.882], [13, 9.3, 1.4, -0.98],
    [14, 8.31, 2.96, -1.18], [15, 10.5, 2.8, 1.07], [16, 11.24, 2.84, 1.145],
  ];
  function update(t: number) {
    exhaled = 0;
    for (const batch of batches) batch.cursor = 0;
    for (const [id, offset, depth, heading] of shoppers) {
      person(id, -21 + offset, depth, heading, t);
    }
    // Short groups share a pace. Keep the south approach and the gifts clear.
    for (const [id, r, start, v] of walkers) {
      const a = start + t * v / r;
      person(id, Math.sin(a) * r, Math.cos(a) * r, a + Math.sign(v) * Math.PI / 2, t, Math.abs(v));
    }
    person(17, -5.7, 5.7, 2.54, t);
    person(18, -5.04, 6.02, 2.89, t);
    person(19, 6.26, 4.61, -1.89, t);
    person(20, 7.06, 4.12, -1.15, t);
    person(21, 7.58, 4.66, -2.63, t);
    person(25, 8.3, -14, 2.7, t);
    person(26, 9.1, -14.7, -1, t);
    person(27, -5, -2, 1.2, t);
    for (const { mesh, cursor } of batches) {
      mesh.count = cursor;
      mesh.instanceMatrix.needsUpdate = true;
    }
    breathGeometry.instanceCount = exhaled;
    puffs.needsUpdate = true;
    init = false;
  }
  update(0);
  return { group, update, breath };
}
