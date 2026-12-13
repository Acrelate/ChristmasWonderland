import {
  BoxGeometry, Color, ConeGeometry, ExtrudeGeometry, Group, InstancedMesh,
  Matrix4, MeshBasicNodeMaterial, MeshStandardNodeMaterial, Object3D, Shape, SphereGeometry,
  type BufferGeometry, type Material, type Texture,
} from 'three/webgpu';

// World-space centre lines, shared with the ground shader. Keep paths clear of the lake.
export const lanes = [
  [-4, -2, -6.6, -2.7], [4, -2, 6, -3],
  [0, -5, 0, -9], [-9, -9, 0, -9], [-4.5, -9, -4.5, -10.6], [0, -9, 3.8, -9.4],
  [-5, 0, -6.2, 4.6], [-6.2, 4.6, -3, 8], [-3, 8, 3.5, 8],
  [3.5, 8, 6, 5], [6, 5, 7.6, 2], [4.6, 1.4, 7.6, 2],
] as const;

export function buildVillage(wood: Texture, glass: Texture) {
  const result = new Group();
  const cube = new BoxGeometry();
  const sphere = new SphereGeometry(0.5, 10, 8);
  const spire = new ConeGeometry(0.72, 1, 4).rotateY(Math.PI / 4);
  const triangle = new Shape();
  triangle.moveTo(-0.5, 0);
  triangle.lineTo(0.5, 0);
  triangle.lineTo(0, 1);
  triangle.closePath();
  const attic = new ExtrudeGeometry(triangle, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5);
  const timber = new MeshStandardNodeMaterial({ map: wood, roughness: 0.88 });
  const paint = (color: string) => new MeshStandardNodeMaterial({ color, roughness: 0.85 });
  const snow = paint('#e4efff'), frame = paint('#4e2a20'), cream = paint('#ffddaf');
  const spruce = paint('#18544d'), red = paint('#ae2e36'), copper = paint('#425965');
  const pane = new MeshBasicNodeMaterial({ map: glass, color: new Color(1.6, 1.4, 1.25) });
  const postWindow = pane.clone();
  const light = new MeshBasicNodeMaterial({ color: new Color('#ffbd65').multiplyScalar(3.4) });
  const batches = new Map<BufferGeometry, Map<Material, Matrix4[]>>();
  const origin = new Object3D(), part = new Object3D();

  const destinations = new Map<Matrix4, string>();
  let destination = '';
  function site(x: number, z: number, yaw: number) {
    origin.position.set(x, 0, z);
    origin.rotation.y = yaw;
    origin.updateMatrix();
  }
  function add(mat: Material, x: number, y: number, z: number,
    w: number, h: number, d: number, roll = 0, geo: BufferGeometry = cube, pitch = 0) {
    part.position.set(x, y, z);
    part.rotation.set(pitch, 0, roll);
    part.scale.set(w, h, d);
    part.updateMatrix();
    if (!batches.has(geo)) batches.set(geo, new Map());
    const group = batches.get(geo)!;
    if (!group.has(mat)) group.set(mat, []);
    const matrix = new Matrix4().multiplyMatrices(origin.matrix, part.matrix);
    destinations.set(matrix, destination);
    group.get(mat)!.push(matrix);
  }
  function lights(width: number, y: number, z: number, sag: number) {
    const n = Math.ceil(width / 0.26);
    for (let i = 0; i <= n; i++) {
      const t = 2 * i / n - 1;
      add(light, width * t / 2, y - sag * (1 - t * t), z, 0.085, 0.12, 0.085, 0, sphere);
    }
  }
  function roof(width: number, depth: number, base: number, rise: number, mat: Material) {
    add(mat, 0, base, 0, width, rise, depth, 0, attic);
    const angle = Math.atan2(rise, width / 2);
    const span = Math.hypot(width / 2, rise) + 0.38;
    for (const side of [-1, 1]) {
      const x = side * width / 4;
      add(frame, x, base + rise / 2, 0, span, 0.14, depth + 0.54, -side * angle);
      add(snow, x, base + rise / 2 + 0.17, 0, span + 0.06, 0.18, depth + 0.62, -side * angle);
    }
  }
  function windowBox(x: number, y: number, z: number, size: number) {
    add(frame, x, y, z, size + 0.16, size + 0.16, 0.15);
    add(destination === 'post' ? postWindow : pane, x, y, z + 0.09, size, size, 0.045);
    add(snow, x, y - size / 2, z + 0.15, size + 0.27, 0.1, 0.29);
  }
  function house(x: number, z: number, yaw: number, eave: number, mat: Material, side: number) {
    site(x, z, yaw);
    add(mat, 0, eave / 2 - 0.05, 0, 4, eave + 0.1, 3.2);
    roof(4, 3.2, eave, side > 0 ? 1.6 : 2.1, mat);
    add(frame, 0, 0.92, 1.65, 0.91, 1.84, 0.14);
    add(cream, 0, 1.91, 1.72, 1.15, 0.13, 0.22);
    add(timber, 0, 0.07, 1.96, 1.45, 0.2, 0.68);
    add(red, side * 1.26, eave + 0.96, -0.5, 0.48, 1.96, 0.51);
    add(snow, side * 1.26, eave + 1.96, -0.5, 0.63, 0.12, 0.65);
    for (const sign of [-1, 1]) {
      windowBox(1.15 * sign, 1.23, 1.63, 0.84);
      add(frame, sign * 1.9, eave / 2, 1.64, 0.14, eave, 0.16);
    }
    windowBox(0, eave + 0.35, 1.63, 0.68);
    lights(3.8, eave - 0.1, 1.82, 0.23);
  }
  house(-9.9, -11, 0.35, 2.6, spruce, 1);
  house(-4.9, -12.3, 0.17, 3.2, timber, -1);

  // Post office: a lantern tower, a sealed letter over the entrance and a roadside box.
  destination = 'post';
  site(4, -11.8, -0.23);
  add(red, 0, 1.46, 0, 4.5, 3.1, 3.3);
  roof(4.5, 3.3, 3, 1.4, red);
  add(spruce, 0, 2.28, 1.44, 1.73, 4.62, 1.52);
  add(timber, 0, 1, 2.25, 1.04, 2, 0.14);
  for (const sign of [-1, 1]) {
    windowBox(sign * 1.53, 1.46, 1.7, 0.89);
    add(cream, sign * 0.78, 2.29, 2.23, 0.12, 4.58, 0.12);
  }
  add(cream, 0, 2.92, 2.26, 1.22, 0.76, 0.09);
  for (const sign of [-1, 1]) add(red, sign * 0.29, 3.02, 2.32, 0.68, 0.055, 0.04, sign * 0.56);
  add(red, 0, 2.82, 2.36, 0.22, 0.22, 0.08, 0, sphere);
  windowBox(0, 4.03, 2.24, 0.69);
  add(copper, 0, 5.49, 1.44, 2.32, 1.94, 2.32, 0, spire);
  add(snow, 0, 5.78, 1.44, 1.96, 1.65, 1.96, 0, spire);
  add(light, 0, 6.62, 1.44, 0.22, 0.22, 0.22, 0, sphere);
  add(red, 1.4, 0.62, 2.67, 0.52, 1.25, 0.52);
  add(frame, 1.4, 0.95, 2.95, 0.34, 0.09, 0.04);
  add(snow, 1.4, 1.26, 2.67, 0.6, 0.12, 0.6);

  function stall(x: number, z: number, yaw: number, trim: Material, goods: Material) {
    site(x, z, yaw);
    add(timber, 0, 0.42, 0, 2.35, 0.96, 1.34);
    add(frame, 0, 0.91, 0, 2.54, 0.13, 1.52);
    for (const sign of [-1, 1]) {
      add(frame, sign * 1.08, 1.5, 0.54, 0.11, 1.66, 0.11);
      add(frame, sign * 1.08, 1.5, -0.54, 0.11, 1.66, 0.11);
    }
    add(trim, 0, 2.28, 0, 2.68, 0.17, 1.93, 0, cube, 0.18);
    add(snow, 0, 2.41, 0, 2.76, 0.14, 2, 0, cube, 0.18);
    // Warm back panel reads from the reverse orbit without additional point lights.
    add(frame, 0, 1.46, -0.59, 2.31, 1.05, 0.12);
    for (const x of [-0.71, 0, 0.71]) add(pane, x, 1.49, -0.59, 0.56, 0.71, 0.15);
    lights(2.48, 2.06, 0.93, 0.18);
    for (let i = -4; i <= 4; i++) {
      add(i % 2 ? trim : cream, i * 0.26, 0.74, 0.7, 0.26, 0.23, 0.06);
      add(goods, i * 0.22, 1.1, 0.29, 0.18, 0.26, 0.18, 0, goods === spruce ? spire : sphere);
      add(cream, i * 0.22, 1.24, 0.29, 0.055, 0.05, 0.055);
    }
  }
  destination = 'market';
  stall(-8.78, 0.68, 0.88, red, spruce);
  stall(-7.85, 4.56, 1.35, spruce, red);
  stall(5.32, 8.6, -1.48, red, cream);

  site(-4.8, 7.75, 2.48);
  for (const side of [-1, 1]) add(frame, side * 0.74, 0.2, 0, 0.14, 0.53, 0.46);
  add(timber, 0, 0.5, 0, 2.08, 0.15, 0.57);
  add(timber, 0, 0.81, -0.25, 2.08, 0.42, 0.11);
  add(snow, 0, 1.04, -0.25, 2.12, 0.09, 0.15);

  destination = 'lake';
  site(8.7, 2, 0);
  for (let i = -6; i <= 6; i++) add(timber, i * 0.24, 0.17, 0, 0.225, 0.18, 1.85);
  for (const side of [-1, 1]) {
    add(frame, 0, 0.88, side * 0.87, 3, 0.08, 0.09);
    add(snow, 0, 0.94, side * 0.87, 3, 0.06, 0.11);
    for (const x of [-1.42, 0, 1.42]) {
      add(frame, x, 0.52, side * 0.87, 0.14, 1.2, 0.14);
      add(light, x, 1.17, side * 0.87, 0.16, 0.16, 0.16, 0, sphere);
    }
  }
  add(timber, -1.63, 0.06, 0, 0.36, 0.15, 1.86);

  for (const [geometry, materials] of batches) {
    for (const [material, matrices] of materials) {
      const mesh = new InstancedMesh(geometry, material, matrices.length);
      matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
      mesh.userData.destinations = matrices.map(matrix => destinations.get(matrix));
      mesh.castShadow = mesh.receiveShadow = material !== light && material !== pane;
      result.add(mesh);
    }
  }
  return { group: result, postWindow };
}
