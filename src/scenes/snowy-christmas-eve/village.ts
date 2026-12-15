import type { DisposableBag } from '@/engine/core/disposable';
import { localProps, type VillageProps } from './props';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Footprint } from './navigation';
import type { LightVolume } from './lightvolume';
import { color, normalMap, normalWorld, positionWorld, texture, vec2 } from 'three/tsl';
import { glazing, type Surfaces } from './surfaces';
import { clockFace, mulberry32 } from './textures';
import {
  BoxGeometry, CanvasTexture, DoubleSide, PlaneGeometry, TorusGeometry, CylinderGeometry, SRGBColorSpace, Color, ConeGeometry, ExtrudeGeometry, Group, InstancedMesh,
  Matrix4, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial, Object3D, Shape, SphereGeometry,
  type BufferGeometry, type Material, Vector3,
} from 'three/webgpu';

export const trailLights = Array.from({ length: 6 }, (_, i) =>
  [(i % 2 ? 1 : -1) * (2 + 0.14 * Math.sin(i * 4)), -39 - i * 4.5] as const);

// `light` receives the fixed emitters and the buildings that block them, for
// the baked light volume.
export function buildVillage(maps: Surfaces, terrain: (x: number, z: number) => number, volume: LightVolume, props: VillageProps, bag: DisposableBag) {
  const result = new Group();
  const placeholders = new Map<string, Group>();
  const details = localProps(result, volume, bag, id => {
    placeholders.get(id)?.removeFromParent();
    placeholders.delete(id);
  });
  const fires: Vector3[] = [];
  const cube = new BoxGeometry();
  const moulding = new RoundedBoxGeometry(1, 1, 1, 1, 0.066);
  const { wood } = maps;
  const lamps: Vector3[] = [];
  // Linear-light tints for the baked emitters.
  const warm = new Color('#ffb877'), cool = new Color('#9fc4ff');
  const sphere = new SphereGeometry(0.5, 7, 5);
  const bead = new SphereGeometry(0.5, 5, 3);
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
  const pane = glazing(maps, 'house');
  const postWindow = glazing(maps, 'post');
  const light = new MeshBasicNodeMaterial({ color: new Color('#ffbd65').multiplyScalar(3.4) });
  const random = mulberry32(421);
  const ice = new MeshStandardNodeMaterial({ color: '#badbee', roughness: 0.21 });
  const greenery = new MeshStandardNodeMaterial({ map: maps.fir, alphaTest: 0.41, side: DoubleSide, roughness: 0.84 });
  const branch = new PlaneGeometry();
  const point = new ConeGeometry(0.5, 1, 6).rotateX(Math.PI);
  if (maps.snow.normal) snow.normalNode = normalMap(texture(maps.snow.normal, positionWorld.xz.mul(0.57)).rgb, vec2(0.53));
  const roofSnow = new BoxGeometry(1, 1, 1, 7, 1, 3);
  const pos = roofSnow.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), y = pos.getY(i);
    const ripple = Math.sin(x * 36 + z * 7) * 0.09 + Math.cos(z * 20 + x * 9) * 0.16;
    const bulge = 1 + 0.018 * ripple + (y < 0 ? 0.013 : -0.008);
    pos.setXYZ(i, x * bulge, y + ripple * (y > 0 ? 1 : 0.57), z * bulge);
  }
  roofSnow.computeVertexNormals();
  function icicle(x: number, y: number, z: number) {
    const h = 0.085 + random() ** 2 * 0.29;
    add(ice, x, y - h * 0.42, z, 0.04 + 0.1 * h, h, 0.055, 0, point);
  }
  const softPane = pane.clone();
  softPane.color.multiplyScalar(0.27);
  const coolPane = pane.clone();
  coolPane.color.setRGB(0.12, 0.35, 0.66);
  const batches = new Map<BufferGeometry, Map<Material, Matrix4[]>>();
  const origin = new Object3D(), part = new Object3D();

  const destinations = new Map<Matrix4, string>();
  let destination = '';
  const sites: Footprint[] = [];
  // Positions of the plaza lamp heads, which the scene turns into real lights.
  const hero: Vector3[] = [];
  function footprint(front: number, offset: number) {
    const { x, z } = origin.position;
    const cos = Math.cos(origin.rotation.y), sin = Math.sin(origin.rotation.y);
    return { x: x + sin * front + cos * offset, z: z + cos * front - sin * offset, cos, sin };
  }
  function solid(width: number, depth: number, height: number, front = 0, offset = 0) {
    sites.push({ ...footprint(front, offset),
      halfWidth: width / 2 + 0.35, halfDepth: depth / 2 + 0.35, height: height + 0.4 });
  }
  // The true, unpadded box of a structure, as an obstacle to baked light.
  function occludes(width: number, depth: number, height: number, front = 0, offset = 0) {
    const { x, z, cos, sin } = footprint(front, offset);
    volume.occlude({ x, z, hw: width / 2, hd: depth / 2, h: height, c: cos, s: sin });
  }
  function site(x: number, z: number, yaw: number) {
    origin.position.set(x, 0, z);
    origin.rotation.y = yaw;
    origin.updateMatrix();
  }
  function detail(id: string, x: number, y: number, z: number, scale = 1, yaw = 0, pitch = 0) {
    details.put(id, origin.matrix, destination, x, y, z, scale, yaw, pitch);
  }
  // Keep colliders and objects resting on furniture visible while streaming,
  // even if a scan never arrives. All meshes reuse existing village resources.
  function placeholder(id: string, x: number, y: number, z: number, w: number, h: number, d: number, geo: BufferGeometry = cube) {
    let group = placeholders.get(id);
    if (!group) {
      group = new Group();
      group.position.copy(origin.position);
      group.rotation.copy(origin.rotation);
      placeholders.set(id, group);
      result.add(group);
    }
    const mesh = new Mesh(geo, timber);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  function pool(x: number, y: number, z: number, intensity: number) {
    const at = new Vector3(x, y, z).applyMatrix4(origin.matrix);
    lamps.push(at);
    volume.emit({ x: at.x, y: at.y, z: at.z, r: 1, g: 0.43, b: 0.14, intensity, range: 4.2 });
  }
  function add(mat: Material, x: number, y: number, z: number,
    w: number, h: number, d: number, roll = 0, geo: BufferGeometry = cube, pitch = 0) {
    if (geo === sphere && w < 0.19) geo = bead;
    part.position.set(x, y, z);
    part.rotation.set(pitch, 0, roll);
    part.scale.set(w, h, d);
    part.updateMatrix();
    if (!batches.has(geo)) batches.set(geo, new Map());
    const group = batches.get(geo)!;
    if (!group.has(mat)) group.set(mat, []);
    const matrix = new Matrix4().multiplyMatrices(origin.matrix, part.matrix);
    if (mat === light && h >= 0.16) lamps.push(new Vector3().setFromMatrixPosition(matrix));
    destinations.set(matrix, destination);
    group.get(mat)!.push(matrix);
    // Bulbs and lit windows feed the light volume. A bulb's strength follows
    // its size; a window shines from just outside the glass.
    if (mat === light && !quiet) {
      const at = new Vector3().setFromMatrixPosition(matrix);
      volume.emit({ x: at.x, y: at.y, z: at.z, r: warm.r, g: warm.g, b: warm.b,
        intensity: 92 * h ** 1.5, range: 1.7 + 14 * h, bounce: h >= 0.2 ? 1 : 0 });
    } else if (mat === pane || mat === softPane || mat === coolPane || mat === postWindow) {
      // Side panes are thin along local X. Stall windows face into the stall.
      const side = w < d;
      const sign = side ? Math.sign(x) : z < -1 ? -1 : 1;
      const out = new Vector3().setFromMatrixColumn(matrix, side ? 0 : 2).normalize().multiplyScalar(sign);
      const at = new Vector3().setFromMatrixPosition(matrix).addScaledVector(out, 0.32);
      const tint = mat === coolPane ? cool : warm, level = mat === coolPane ? 0.5 : mat === softPane ? 0.45 : 1;
      volume.emit({ x: at.x, y: at.y, z: at.z, r: tint.r, g: tint.g, b: tint.b,
        intensity: 7.5 * Math.max(w, d) * h * level, range: 5.2, bounce: 0.8, nx: out.x, nz: out.z });
    }
  }
  // Set while adding bulbs whose direct light comes from a real PointLight, so
  // the volume only receives their ground bounce.
  let quiet = false;
  function bounceOnly(x: number, y: number, z: number, intensity: number, tint: Color) {
    volume.emit({ x, y, z, r: tint.r, g: tint.g, b: tint.b, intensity, range: 0, bounce: 1 });
  }
  function place(parts: NonNullable<VillageProps['bench']>, x: number, y: number, z: number, w = 1, h = w, d = w) {
    for (const { material, geometry } of parts) add(material, x, y, z, w, h, d, 0, geometry);
  }
  function lights(width: number, y: number, z: number, sag: number) {
    const n = Math.ceil(width / 0.22);
    for (let i = 0; i <= n; i++) {
      const t = 2 * i / n - 1;
      add(light, width * t / 2, y - sag * (1 - t * t), z, 0.059, 0.091, 0.059, 0, sphere);
    }
  }
  const tiles = new MeshStandardNodeMaterial({ map: maps.tiles.diffuse, normalMap: maps.tiles.normal, roughness: 0.72, color: '#8594a9' });
  function roof(width: number, depth: number, base: number, rise: number, mat: Material) {
    add(mat, 0, base, 0, width, rise, depth, 0, attic);
    const angle = Math.atan2(rise, width / 2);
    const span = Math.hypot(width / 2, rise) + 0.38;
    for (const side of [-1, 1]) {
      const x = side * width / 4;
      add(tiles, x, base + rise / 2, 0, span, 0.16, depth + 0.64, -side * angle);
      add(frame, x, base + rise / 2 - 0.093, depth / 2 + 0.25, span, 0.12, 0.13, -side * angle, moulding);
      for (let j = -2; j <= 2; j++) {
        add(timber, side * (width / 2 - 0.08), base - 0.129, j * depth / 4.8, 0.56, 0.145, 0.16, -side * angle, moulding);
      }
      add(snow, x, base + rise / 2 + 0.17, 0, span + 0.06, 0.18, depth + 0.62, -side * angle, roofSnow);
      // Snow collects in uneven pillows where the roof overhangs the gable.
      const count = Math.ceil(span * 1.85);
      for (let i = 0; i < count; i++) {
        const t = (i + 0.43) / count;
        const size = 0.24 + 0.1 * Math.sin(i * 3.91 + base);
        add(snow, side * width * t * 0.5, base + rise * (1 - t) + 0.21, depth * 0.5 + 0.285,
          0.79, size, size * 1.3, -side * angle, sphere);
      }
    }
  }
  function windowBox(x: number, y: number, z: number, size: number) {
    add(frame, x, y, z, size + 0.16, size + 0.16, 0.09);
    const lightLevel = random();
    const glazing = destination === 'post' ? postWindow : y < 2.7 || lightLevel < 0.61 ? pane : lightLevel < 0.9 ? softPane : coolPane;
    add(glazing, x, y, z + 0.062, size, size, 0.045);
    const half = size / 2;
    for (const side of [-1, 1]) {
      add(frame, x + side * (half + 0.039), y, z + 0.134, 0.088, size + 0.11, 0.24, 0, moulding);
      add(cream, x + side * (half - 0.025), y, z + 0.114, 0.039, size, 0.064);
    }
    add(frame, x, y + half + 0.04, z + 0.15, size + 0.24, 0.111, 0.28, 0, moulding);
    add(timber, x, y - half - 0.065, z + 0.177, size + 0.3, 0.115, 0.365, 0, moulding);
    add(snow, x, y - half + 0.018, z + 0.231, size + 0.29, 0.065, 0.31, 0, roofSnow);
    add(frame, x, y, z + 0.124, 0.035, size, 0.07);
    add(frame, x, y, z + 0.124, size, 0.035, 0.07);
  }
  function house(x: number, z: number, yaw: number, eave: number, mat: Material, side: number) {
    site(x, z, yaw);
    solid(4.12, 4.1, eave + 2.3, 0.24);
    occludes(4, 3.2, eave + 2.1);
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
  const brick = new MeshStandardNodeMaterial({ roughness: 0.92 });
  const face = positionWorld.x.mul(normalWorld.z).sub(positionWorld.z.mul(normalWorld.x));
  const wallUV = vec2(face, positionWorld.y);
  const brickUV = wallUV.mul(0.31);
  const bond = texture(maps.brick, brickUV);
  brick.colorNode = bond.rgb.mul(1.25);
  if (maps.brickNormal) brick.normalNode = normalMap(texture(maps.brickNormal, brickUV).rgb, vec2(1.15));
  const woodUV = wallUV.mul(vec2(0.32, 0.56));
  const grain = texture(wood, woodUV);
  timber.colorNode = grain.rgb.mul(1.9);
  if (maps.woodNormal) timber.normalNode = normalMap(texture(maps.woodNormal, woodUV).rgb);
  const gold = new MeshStandardNodeMaterial({ color: '#e4ad58', roughness: 0.23, metalness: 0.75 });
  const slate = paint('#394759');
  const weather = texture(maps.painted.diffuse ?? wood, woodUV).rgb;
  const stain = positionWorld.y.smoothstep(0.15, 2.3).mul(0.35).add(0.65);
  frame.colorNode = color('#6e412c').mul(weather.r.mul(2.7).add(0.39)).mul(stain);
  if (maps.painted.normal) frame.normalNode = normalMap(texture(maps.painted.normal, woodUV).rgb, vec2(0.58));
  const siding = (tint: string, pair = maps.painted) => {
    const mat = paint(tint);
    const surface = texture(pair.diffuse ?? wood, brickUV).rgb;
    mat.colorNode = color(tint).mul(surface.g.mul(2.4).add(0.38)).mul(stain);
    mat.normalNode = pair.normal ? normalMap(texture(pair.normal, brickUV).rgb) : timber.normalNode;
    return mat;
  };
  const finishes = [brick, siding('#397068'), timber, siding('#617b9a', maps.blue), siding('#ad3e3b'), siding('#dec294', maps.plaster)];
  // Terraced streets enclose the square. Each plot has a shop and upper flats.
  function terrace(x: number, z: number, yaw: number, i: number) {
    const h = 5.8 + i % 3 * 1.25 + Math.sin(x * 17 + z) * 0.35;
    house(x, z, yaw, h, finishes[i % finishes.length], i % 2 ? -1 : 1);
    for (const side of [-1, 1]) {
      for (let y = 3.75; y < h - 0.45; y += 2.4) {
        windowBox(side * 0.98, y, 1.64, 1.05);
      }
    }
    // Carved verge boards, half timbering and projecting upper balconies.
    const rise = i % 2 ? 2.1 : 1.6;
    add(frame, 0, h, 1.68, 4.13, 0.17, 0.21);
    for (const side of [-1, 1]) {
      add(frame, side * 0.99, h + rise * 0.48, 1.68, Math.hypot(2, rise), 0.14, 0.18, -side * Math.atan2(rise, 2));
      add(cream, side * 0.75, h + rise * 0.29, 1.65, 0.095, rise * 0.6, 0.12);
      for (const z of [-0.8, 0.8]) {
        add(frame, side * 2, 3.7, z, 0.12, 1.2, 0.91);
        add(pane, side * 2.08, 3.7, z, 0.06, 1.08, 0.8);
      }
    }
    for (const y of [1.42, 3.82]) for (const x of [-1, 1]) {
      add(frame, x, y, -1.62, 1.16, 1.35, 0.18);
      add(pane, x, y, -1.73, 1, 1.19, 0.06);
      add(snow, x, y - 0.65, -1.75, 1.28, 0.12, 0.34);
    }
    if (i % 3) {
      add(timber, 0, 3.01, 1.96, 3.58, 0.16, 0.78);
      for (let j = -8; j <= 8; j++) add(copper, j * 0.21, 3.43, 2.31, 0.048, 0.82, 0.048);
      add(frame, 0, 3.86, 2.31, 3.54, 0.11, 0.11);
      add(snow, 0, 3.94, 2.31, 3.58, 0.07, 0.13);
      lights(3.46, 3.83, 2.4, 0.31);
    }
    // Recessed shop bays and a stone plinth below the timber floors.
    add(slate, 0, 0.216, 0, 4.055, 0.432, 3.26);
    add(timber, 0, 2.48, 1.69, 4.08, 0.17, 0.23);
    add(i % 3 ? spruce : red, 0, 0.99, 1.747, 0.8, 1.716, 0.081);
    add(pane, 0, 1.43, 1.793, 0.56, 0.65, 0.036);
    for (const x of [-0.174, 0.174]) {
      add(frame, x, 0.52, 1.8, 0.3, 0.65, 0.05, 0, moulding);
      add(i % 3 ? spruce : red, x, 0.52, 1.826, 0.24, 0.55, 0.04, 0, moulding);
    }
    if (i % 3 === 0) {
      detail('street_lamp_02', -0.57, 1.96, 1.89, 0.56);
      pool(-0.57, 2.34, 2.24, 4);
    }
    add(gold, 0.28, 0.91, 1.806, 0.085, 0.086, 0.065, 0, sphere);
    for (const side of [-1, 1]) {
      for (const offset of [0.58, 1.765]) {
        add(frame, side * offset, 1.25, 1.77, 0.095, 2.45, 0.21);
        add(cream, side * offset, 2.25, 1.79, 0.166, 0.167, 0.225);
      }
      const bay = side * 1.15;
      add(timber, bay, 0.605, 1.767, 1.14, 0.32, 0.37);
      add(snow, bay, 0.79, 1.796, 1.19, 0.101, 0.435);
      add(i % 2 ? red : spruce, bay, 2.01, 1.98, 1.36, 0.115, 0.79, 0, cube, 0.29);
      add(snow, bay, 2.105, 1.98, 1.39, 0.104, 0.824, 0, roofSnow, 0.29);
      for (let k = 0; k < 6; k++) {
        add(k % 2 ? cream : i % 2 ? red : spruce, bay + (k - 2.5) * 0.218, 1.846, 2.33, 0.218, 0.17, 0.084);
      }
      for (let j = 0; j < 6; j++) {
        const x = side * (j + 0.5) * 0.37;
        const y = h + rise * (1 - Math.abs(x) / 2);
        if (i % 3 === 1 || j % 2) icicle(x, y + 0.08, 1.9);
      }
      for (const y of [2.89, h - 0.37]) {
        add(frame, side * 1.58, y, 1.676, 0.13, 0.96, 0.144, side * (y === 2.89 ? 0.8 : -0.8));
      }
    }
    if (i % 3 === 2) {
      for (const x of [-1.58, -0.41, 0.41, 1.58]) add(frame, x, (h + 2.7) / 2, 1.65, 0.09, h - 2.7, 0.12);
      add(frame, 0, 4.92, 1.66, 4.05, 0.14, 0.15);
    }
    add(frame, 0, h + rise * 0.3, -1.642, 0.96, 0.91, 0.116);
    add(softPane, 0, h + rise * 0.3, -1.714, 0.82, 0.77, 0.05);
    add(frame, 0, h, -1.66, 4, 0.152, 0.145);
    add(cream, 0, 2.65, 1.63, 4.1, 0.17, 0.22);
  }
  for (let i = 0; i < 10; i++) {
    // Leave a passage from the high street to the northern trail.
    if (i !== 5) terrace(-25 + 4.65 * i, -31, 0, i + 3);
    terrace(-31, -22 + 4.65 * i, Math.PI / 2, i + 1);
    terrace(34, -21 + 4.65 * i, -Math.PI / 2, i + 4);
    if (i < 4) {
      terrace(-18 + i * 4.65, -21, 0, i);
      terrace(-25 + i * 4.65, 23, Math.PI, i + 2);
      terrace(11 + i * 4.65, 23, Math.PI, i + 4);
    }
  }
  terrace(-5.7, -17, 0.2, 4);
  terrace(17, 14, -2.1, 6);
  terrace(23, -13, -0.85, 7);
  terrace(-24, -16, 0.56, 8);

  // Clock and enamel signs are drawn locally, including at low graphics settings.
  function sign(label: string, x: number, y: number, z: number, w: number, h: number) {
    const canvas = document.createElement('canvas');
    canvas.width = 768;
    canvas.height = Math.round(768 * h / w);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#0c3532';
    ctx.fillRect(0, 0, 768, canvas.height);
    ctx.strokeStyle = ctx.fillStyle = '#ffda92';
    ctx.lineWidth = 5;
    ctx.strokeRect(8, 8, 752, canvas.height - 16);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold ' + Math.round(canvas.height * 0.62) + 'px Georgia, serif';
    ctx.fillText(label, 384, canvas.height * 0.54, 700);
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    add(new MeshBasicNodeMaterial({ map }), x, y, z, w, h, 0.075);
  }
  destination = 'post';
  site(12, -23, -0.42);
  solid(18.5, 7.1, 9.2);
  occludes(18, 6, 9.2);
  solid(5.4, 7.2, 16.6, 3.3);
  occludes(4.6, 4.2, 13.2, 2.6);
  add(brick, 0, 3.4, 0, 18, 6.9, 6);
  add(slate, 0, 0.38, 0, 18.3, 0.8, 6.2);
  for (const side of [-1, 1]) {
    add(copper, 0, 7.7, side * 1.6, 18.6, 0.3, 3.9, 0, cube, side * 0.5);
    add(snow, 0, 7.9, side * 1.6, 18.7, 0.19, 3.95, 0, cube, side * 0.5);
    for (let i = 0; i < 3; i++) {
      const x = side * (3.6 + 2.07 * i);
      for (const y of [1.98, 5.1]) {
        windowBox(x, y, 3.05, 1.32);
        add(frame, x, y, 3.18, 0.07, 1.32, 0.06);
        add(frame, x, y + 0.28, 3.18, 1.32, 0.065, 0.06);
        add(cream, x, y + 0.8, 3.11, 1.65, 0.16, 0.28);
      }
    }
    for (const x of [2.44, 8.78]) add(cream, side * x, 3.5, 3.1, 0.33, 6.8, 0.37);
    for (const z of [-1.8, 0, 1.8]) for (const y of [2, 5]) {
      add(frame, side * 9, y, z, 0.16, 1.7, 1.28);
      add(postWindow, side * 9.1, y, z, 0.05, 1.5, 1.12);
    }
  }
  for (const y of [3.55, 6.7]) add(cream, 0, y, 3.1, 18.4, 0.24, 0.42);
  trimEaves(18, 6.56, 3.39);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 12; i++) {
      add(cream, side * 8.76, 0.96 + i * 0.48, 3.24, i % 2 ? 0.52 : 0.75, 0.42, 0.2);
    }
    for (const x of [3.6, 5.67, 7.74]) {
      add(spruce, side * x, 7.27, 2.78, 1.35, 1.23, 1.28);
      add(spruce, side * x, 7.87, 2.78, 1.35, 0.79, 1.28, 0, attic);
      windowBox(side * x, 7.38, 3.46, 0.73);
      for (const edge of [-1, 1]) {
        add(snow, side * x + edge * 0.38, 8.29, 2.78, 1.27, 0.15, 1.63, -edge * 0.82);
      }
    }
  }
  add(brick, 0, 5.5, 2.6, 4.6, 11, 4.2);
  for (const y of [4.4, 7.6, 10.94]) {
    add(cream, 0, y, 2.6, 5, 0.26, 4.7);
    add(snow, 0, y + 0.18, 2.6, 5.1, 0.13, 4.77);
  }
  for (const side of [-1, 1]) {
    add(cream, side * 2.08, 5.5, 4.73, 0.28, 11, 0.25);
    add(spruce, side * 0.65, 1.87, 4.79, 1.28, 2.9, 0.19);
    windowBox(side * 0.65, 2.42, 4.91, 0.92);
    add(gold, side * 0.16, 1.54, 4.91, 0.09, 0.45, 0.1);
    add(cream, side * 1.85, 2, 6.15, 0.32, 3.5, 0.32);
    add(light, side * 1.85, 2.7, 6.4, 0.26, 0.5, 0.22);
  }
  for (let j = 0; j < 4; j++) add(slate, 0, 0.07 + j * 0.13, 5.9 - j * 0.2, 5.2 - j * 0.2, 0.14, 3.5 - j * 0.4);
  add(spruce, 0, 3.7, 5.62, 4.65, 0.3, 2.2);
  add(snow, 0, 3.92, 5.62, 4.73, 0.15, 2.25);
  sign('POST  OFFICE', 0, 3.87, 6.78, 4.5, 0.85);
  trimEaves(4.5, 3.42, 6.77);
  // A wreath of crossed cuttings beneath the clock.
  for (let i = 0; i < 56; i++) {
    const a = i * Math.PI / 28, x = Math.cos(a) * 0.91, y = 6.06 + Math.sin(a) * 0.91;
    add(greenery, x, y, 4.91, 0.62, 0.8, 1, a + 0.51, branch, -0.24);
    add(greenery, x, y, 4.99, 0.46, 0.71, 1, a - 0.42, branch, 0.41);
    if (i % 2) add(light, x, y, 5.14, 0.064, 0.073, 0.064, 0, sphere);
    else if (i % 4) add(red, x, y, 5.11, 0.162, 0.162, 0.162, 0, sphere);
  }
  for (const side of [-1, 1]) {
    add(red, side * 0.24, 5.17, 5.18, 0.54, 0.32, 0.25, side * 0.37, sphere);
    add(red, side * 0.19, 4.93, 5.16, 0.19, 0.54, 0.087, side * 0.45);
  }
  const dial = new CylinderGeometry(0.5, 0.5, 1, 48).rotateX(Math.PI / 2);
  add(gold, 0, 9.28, 4.76, 2.95, 2.95, 0.21, 0, dial);
  const pearl = new MeshBasicNodeMaterial({ map: clockFace(), color: new Color(2.1, 1.95, 1.9) });
  add(pearl, 0, 9.28, 4.9, 2.68, 2.68, 0.1, 0, dial);
  add(gold, 0, 9.28, 5.05, 0.216, 0.216, 0.12, 0, dial);
  add(frame, -0.32, 9.1, 5, 0.83, 0.12, 0.07, 0.5);
  add(frame, 0.25, 9.7, 5, 0.1, 1.04, 0.07, -0.54);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      add(gold, side * (1.98 + i * 0.05), 11.07, 2.6, 0.06, 0.16, 4.68);
    }
    for (const z of [0.54, 4.66]) {
      add(spruce, side * 2.15, 11.63, z, 0.74, 1.36, 0.74, 0, spire);
      add(gold, side * 2.15, 12.36, z, 0.18, 0.18, 0.18, 0, sphere);
    }
    for (let j = 0; j < 3; j++) {
      const x = side * (4.48 + j * 0.83);
      add(timber, x, 0.35, 4.3, 0.75, 0.69, 0.82);
      add(red, x, 0.35, 4.3, 0.11, 0.71, 0.85);
      add(cream, x, 0.46, 4.72, 0.25, 0.15, 0.02);
    }
  }
  add(copper, 0, 13.25, 2.6, 5.6, 4.6, 5.6, 0, spire);
  add(snow, 0, 13.92, 2.6, 4.17, 3.55, 4.17, 0, spire);
  add(gold, 0, 15.73, 2.6, 0.1, 1.45, 0.1);
  add(light, 0, 16.5, 2.6, 0.4, 0.4, 0.4, 0, sphere);
  for (const side of [-1, 1]) {
    add(red, side * 3.4, 0.73, 6.6, 0.76, 1.48, 0.74);
    add(frame, side * 3.4, 1.12, 6.99, 0.52, 0.11, 0.05);
    add(snow, side * 3.4, 1.5, 6.6, 0.86, 0.17, 0.86);
  }

  const mug = new CylinderGeometry(0.5, 0.42, 1, 12);
  const bell = new CylinderGeometry(0.22, 0.52, 1, 12);
  const handle = new TorusGeometry(0.4, 0.1, 8, 14);
  function stall(x: number, z: number, yaw: number, trim: Material, goods: Material) {
    site(x, z, yaw);
    solid(2.8, 2.3, 2.85, 0.2);
    // Only the counter blocks light; the canopy is open underneath.
    occludes(2.5, 1.5, 1.0);
    add(timber, 0, 0.42, 0, 2.35, 0.96, 1.34);
    for (let i = -5; i <= 5; i++) {
      add(timber, i * 0.21, 0.34, 0.673, 0.204, 0.6, 0.058, 0, moulding);
      for (const y of [0.13, 0.54]) add(copper, i * 0.21, y, 0.704, 0.022, 0.022, 0.009, 0, sphere);
    }
    add(frame, 0, 0.09, 0.681, 2.4, 0.094, 0.136, 0, moulding);
    add(snow, 0, 0.149, 0.73, 2.4, 0.043, 0.1, 0, roofSnow);
    add(frame, 0, 0.91, 0, 2.54, 0.13, 1.52, 0, moulding);
    for (const x of [-1.1, 1.1]) {
      add(frame, x, 1.88, 0.364, 0.072, 0.096, 1.32, 0, moulding, -0.39);
      add(gold, x, 1.94, 0.602, 0.16, 0.053, 0.16, 0, moulding);
    }
    for (const sign of [-1, 1]) {
      add(frame, sign * 1.08, 1.5, 0.54, 0.11, 1.66, 0.11);
      add(frame, sign * 1.08, 1.5, -0.54, 0.11, 1.66, 0.11);
    }
    add(light, 0, 1.936, 0.22, 0.17, 0.13, 0.17, 0, sphere);
    for (const x of [-1.04, 1.04]) {
      add(greenery, x, 1.72, 0.71, 0.36, 0.63, 1, x * 0.3, branch, -0.31);
      add(red, x, 1.77, 0.81, 0.105, 0.105, 0.105, 0, sphere);
    }
    add(trim, 0, 2.28, 0, 2.68, 0.17, 1.93, 0, cube, 0.18);
    add(snow, 0, 2.41, 0, 2.76, 0.14, 2, 0, cube, 0.18);
    // Warm back panel reads from the reverse orbit without additional point lights.
    add(frame, 0, 1.46, -0.59, 2.31, 1.05, 0.12);
    for (const x of [-0.71, 0, 0.71]) add(pane, x, 1.49, -0.59, 0.56, 0.71, 0.15);
    lights(2.48, 2.06, 0.93, 0.18);
    for (let i = -4; i <= 4; i++) {
      add(i % 2 ? trim : cream, i * 0.26, 0.74, 0.7, 0.26, 0.23, 0.06);
      const dx = i * 0.24, z = i % 2 ? 0.41 : 0.19;
      if (goods === cream) {
        add(i % 2 ? red : cream, dx, 1.09, z, 0.16, 0.22, 0.16, 0, mug);
        add(frame, dx, 1.202, z, 0.14, 0.01, 0.14, 0, mug);
        add(i % 2 ? red : cream, dx + 0.092, 1.11, z, 0.11, 0.14, 0.11, 0, handle);
      } else if (goods === gold) {
        add(gold, dx, 1.09, z, 0.19, 0.22, 0.19, 0, bell);
        add(gold, dx, 1.22, z, 0.07, 0.08, 0.06, 0, handle);
      } else if (goods === brick) {
        add(trim, dx, 1.082, z, 0.2, 0.2, 0.2);
        add(gold, dx, 1.082, z, 0.038, 0.21, 0.21);
        add(gold, dx, 1.082, z, 0.21, 0.038, 0.21);
      } else {
        add(goods, dx, 1.08, z, 0.19, goods === spruce ? 0.37 : 0.2, 0.19, 0, goods === spruce ? spire : sphere);
        add(goods === red ? spruce : gold, dx, goods === spruce ? 1.26 : 1.19, z, 0.055, 0.05, 0.055);
      }
    }
  }
  destination = 'market';
  const goods = [spruce, red, cream, gold, brick, copper];
  const signs = ['FIRS', 'APPLES', 'COCOA', 'BELLS', 'TOYS', 'BAUBLES'];
  const boards = signs.map(label => {
    const canvas = document.createElement('canvas');
    canvas.width = 384;
    canvas.height = 96;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#542920';
    ctx.fillRect(0, 0, 384, 96);
    ctx.font = 'bold 62px Georgia';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe3ac';
    ctx.fillText(label, 192, 70, 360);
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    return new MeshBasicNodeMaterial({ map });
  });
  for (const side of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const k = (i + (side > 0 ? 3 : 0)) % goods.length;
      const trim = [red, spruce, slate, brick][(i + side + 1) % 4];
      stall(-21 + side * 3.94, -10.5 + i * 3.5, -side * Math.PI / 2, trim, goods[k]);
      if (props.barrel && i % 2 === 0) {
        place(props.barrel, 1.68, 0, 0.54, 0.94);
        solid(0.7, 0.7, 1.62, 0.54, 1.68);
      }
      const candle = i % 2 ? 'wooden_lantern_01' : 'Lantern_01';
      detail(candle, -0.82, 0.98, 0.627, i % 2 ? 0.85 : 1.35, 0.28);
      pool(-0.82, 1.14, 0.627, 1.1);
      if (k === 1) detail('wicker_basket_01', 0.51, 0.98, 0.2, 1.29);
      if (k === 2) detail('CheeseBox_01', 0.56, 0.979, 0.586, 1.52, -0.12);
      if (i % 2) detail('wooden_stool_01', -1.64, 0, 0.32, 1, i * 0.48);
      for (const x of [-1.26, -1.16, 0.98, 1.19, 1.29]) icicle(x, 2.23, 1.04);
      add(snow, 0, 2.73, 1.03, 1.76, 0.08, 0.16, 0, roofSnow);
      add(boards[k], 0, 2.5, 1.03, 1.68, 0.42, 0.09);
      for (let j = -5; j <= 5; j++) {
        add(j % 2 ? cream : trim, j * 0.245, 2.09, 0.99, 0.245, 0.24, 0.1);
        add(j % 2 ? cream : trim, j * 0.245, 1.98, 0.99, 0.24, 0.21, 0.11, 0, sphere);
      }
      for (const x of [-0.86, 0.86]) {
        if (props.crate && (x > 0 || i % 2)) place(props.crate, x, 0.008, 1.06, 0.91, 1.36, 1.38);
        else add(timber, x, 0.24, 1.06, 0.56, 0.48, 0.56, 0, moulding);
        for (let j = 0; j < 4; j++) {
          add(goods[k], x + (j % 2 - 0.5) * 0.23, k === 0 ? 0.77 : 0.58, 0.94 + Math.floor(j / 2) * 0.23,
            0.21, k ? 0.22 : 0.6, 0.21, 0, k === 0 ? spire : k === 4 ? cube : sphere);
        }
      }
    }
  }
  // Keep the six walking stops clear along the centre of the market.
  for (const [x, z] of [[-22.62, 12.72], [-19.56, 5.36], [-22.45, -5.25], [2.74, 12.15]]) {
    site(x, z, 0);
    destination = x < 0 ? 'market' : '';
    solid(0.73, 0.73, 1.76);
    if (props.stove) place(props.stove, 0, 0, 0);
    else add(slate, 0, 0.43, 0, 0.6, 0.86, 0.6, 0, mug);
    fires.push(new Vector3(x, 0.86, z));
  }
  destination = 'bakery';
  site(-21, -14, 0);
  solid(6.3, 3.6, 6);
  add(timber, 0, 1.75, 0, 6, 3.5, 3);
  roof(6, 3, 3.5, 2.3, timber);
  occludes(6, 3, 5.8);
  for (const x of [-1.85, 0, 1.85]) windowBox(x, 1.55, 1.55, 1.36);
  trimEaves(6, 3.35, 1.74);
  sign('BAKERY', 0, 2.82, 1.78, 2.6, 0.64);

  destination = 'market';
  function festoon(width: number, h: number) {
    for (const side of [-1, 1]) {
      add(frame, side * width / 2, h / 2, 0, 0.14, h, 0.14);
      add(light, side * width / 2, h, 0, 0.24, 0.32, 0.24, 0, sphere);
    }
    const count = Math.ceil(width * 5);
    for (let j = 0; j < count; j++) {
      const t = (j + 0.5) / count;
      const x = width * (t - 0.5), y = h - 0.13 - 3.8 * t * (1 - t);
      add(frame, x, y, 0, width / count * 1.15, 0.025, 0.025, Math.atan((7.6 * t - 3.8) / width));
      if (j % 2) add(light, x, y - 0.09, 0, 0.115, 0.18, 0.115, 0, sphere);
    }
  }
  for (let i = 0; i <= 7; i++) {
    site(-21, -12.25 + i * 3.5, 0);
    festoon(6.25, i === 7 ? 5.3 : 4.5);
  }
  add(spruce, 0, 3.88, 0, 6.5, 0.68, 0.32);
  add(snow, 0, 4.26, 0, 6.6, 0.12, 0.4);
  sign('CHRISTMAS  MARKET', 0, 3.88, 0.21, 5.4, 0.73);
  trimEaves(6.3, 3.48, 0.19);

  destination = '';
  for (let i = 0; i < 12; i++) {
    const a = (i + 0.5) * Math.PI / 6;
    if (i === 7) continue; // Keep the cabin porch clear.
    site(Math.sin(a) * 14.9, Math.cos(a) * 14.9, a + Math.PI);
    solid(2.05, 0.6, 1.68);
    if (props.bench) {
      place(props.bench, 0, 0, 0, 1.67, 1.1, 1.24);
      add(snow, 0, 0.978, -0.288, 1.96, 0.052, 0.086, 0, roofSnow);
    } else {
      for (const side of [-1, 1]) add(slate, side * 0.83, 0.2, 0, 0.079, 0.49, 0.42);
      for (let slat = 0; slat < 4; slat++) {
        add(timber, 0, 0.49, slat * 0.14 - 0.22, 2.08, 0.095, 0.127);
        add(timber, 0, 0.65 + 0.106 * slat, -0.24 - slat * 0.024, 2.08, 0.091, 0.069, 0, cube, -0.2);
      }
      for (const x of [-0.83, 0.83]) {
        add(slate, x, 0.65, -0.31, 0.055, 0.85, 0.073, 0, cube, -0.2);
        add(slate, x, 0.43, 0, 0.071, 0.083, 0.61);
      }
      add(snow, 0, 1.04, -0.31, 2.11, 0.084, 0.145, 0, roofSnow);
    }
    // Leave the central approach open between the two benches.
    if (i === 0 || i === 11) continue;
    solid(0.28, 0.28, 4, 0, 1.63);
    const head = new Vector3(1.63, 3.43, 0).applyMatrix4(origin.matrix);
    hero.push(head);
    bounceOnly(head.x, head.y, head.z, 42, warm);
    if (props.lamp) {
      place(props.lamp, 1.63, 0, 0, 1.05);
      lamps.push(head);
      continue;
    }
    add(slate, 1.63, 1.65, 0, 0.115, 3.3, 0.115, 0, mug);
    for (const h of [0.13, 0.67, 2.87, 3.12, 3.73]) {
      const r = h < 0.5 ? 0.45 : h === 2.87 ? 0.2 : 0.5;
      add(slate, 1.63, h, 0, r, 0.087, r, 0, mug);
      add(gold, 1.63, h + 0.053, 0, r * 0.9, 0.027, r * 0.9, 0, mug);
    }
    for (const dx of [-0.18, 0.18]) for (const dz of [-0.18, 0.18])
      add(slate, 1.63 + dx, 3.43, dz, 0.04, 0.62, 0.04);
    add(gold, 1.63, 4.16, 0, 0.12, 0.22, 0.12, 0, sphere);
    add(slate, 1.63, 0.32, 0, 0.25, 0.64, 0.25);
    quiet = true;
    add(light, 1.63, 3.43, 0, 0.34, 0.56, 0.34);
    quiet = false;
    add(slate, 1.63, 3.88, 0, 0.71, 0.36, 0.71, 0, spire);
    add(snow, 1.63, 3.96, 0, 0.58, 0.31, 0.58, 0, spire);
  }
  if (props.lamp) {
    for (const side of [-1, 1]) {
      site(side * 4, 16, 0);
      place(props.lamp, 0, 0, 0, 0.83);
    }
  }
  destination = 'lake';
  site(19.3, 11.2, Math.PI);
  detail('modular_street_seating', 1.16, 0, 0);
  placeholder('modular_street_seating', 0, 0.43, 0, 2.32, 0.09, 0.6);
  for (const x of [-1.1, 1.1]) placeholder('modular_street_seating', x, 0.21, 0, 0.1, 0.42, 0.52);
  solid(2.4, 0.84, 1.7);
  site(17.7, 3, 0);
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

  // Festive trim shares the village batches and follows each facade's local axes.
  function trimEaves(width: number, y: number, z: number) {
    const n = Math.ceil(width * 10);
    for (let i = 0; i <= n; i++) {
      const x = (i / n - 0.5) * width;
      const h = y - 0.17 * Math.abs(Math.sin(i / n * Math.PI * 3));
      add(greenery, x, h, z, 0.38, 0.46, 1, 1.07 + 0.56 * Math.sin(i * 2), branch, 0.37 * Math.sin(i));
      add(greenery, x, h, z + 0.04, 0.29, 0.36, 1, -1.1 + 0.5 * Math.cos(i), branch, 0.52 * Math.cos(i * 3));
      if (i % 3 === 0) add(light, x, h - 0.06, z + 0.13, 0.07, 0.09, 0.07, 0, sphere);
      if (i % 7 === 1) add(red, x, h, z + 0.11, 0.115, 0.115, 0.115, 0, sphere);
    }
  }
  destination = 'cabin';
  site(-11, -14, 0.55);
  solid(4.85, 4.6, 4.7, 0.3);
  occludes(4.4, 3.6, 4.4);
  detail('wooden_ladder', -2.78, 0, 0.95, 1.2, 0.42);
  detail('wooden_bucket_01', 1.9, 0, 2.28, 1, -0.23);
  placeholder('wooden_crate_02', -2.65, 0.2, 2.23, 1.16, 0.4, 0.67);
  detail('wooden_crate_02', -2.65, 0, 2.23, 0.88, 1.37);
  detail('vintage_oil_lamp', -2.62, 0.397, 2.2, 0.72);
  pool(-2.62, 0.76, 2.2, 2.1);
  solid(1.16, 0.67, 1.6, 2.23, -2.65);
  // A projecting gable, carved porch and stacked log ends on the fireside cabin.
  const log = new CylinderGeometry(0.5, 0.5, 1, 9).rotateZ(Math.PI / 2);
  const trunk = new CylinderGeometry(0.5, 0.5, 1, 9).rotateX(Math.PI / 2);
  const cedar = new MeshStandardNodeMaterial({ color: '#ce8953', map: wood, roughness: 0.79 });
  for (let j = 0; j < 13; j++) {
    const y = 0.105 + j * 0.203;
    for (const x of [-2.17, 2.17]) {
      add(cedar, x, y, 0, 0.22, 0.223, 3.68 + j % 2 * 0.15, 0, trunk);
      add(timber, x, y, 1.855 + j % 2 * 0.075, 0.17, 0.17, 0.014, 0, trunk);
    }
    if (y < 0.93 || y > 2.06) add(timber, 0, y, 1.68, 4.65, 0.22, 0.175, 0, log);
  }
  for (const side of [-1, 1]) {
    const x = side * 1.15;
    for (const s of [-1, 1]) {
      for (let i = 0; i < 7; i++) add(spruce, x + s * 0.59, 1.09 + i * 0.132, 1.806, 0.215, 0.107, 0.055, 0, cube, -0.26);
      add(cream, x + s * 0.432, 1.5, 1.793, 0.057, 1.03, 0.065);
    }
    add(cream, x, 1.52, 1.8, 0.83, 0.041, 0.073);
    add(cream, x, 1.5, 1.8, 0.043, 0.93, 0.069);
    add(timber, x, 2.066, 1.83, 1.15, 0.122, 0.23);
    add(snow, x, 2.15, 1.84, 1.18, 0.083, 0.255);
    add(gold, side * 0.393, 1, 1.783, 0.03, 1.82, 0.025);
    add(timber, side * 0.643, 1.983, 2.36, 0.21, 0.19, 0.22);
    add(timber, side * 0.497, 1.955, 2.37, 0.083, 0.58, 0.095, side * 0.69);
    add(brick, side * 0.65, 0.26, 2.41, 0.25, 0.47, 0.23);
    add(snow, side * 0.65, 0.53, 2.41, 0.27, 0.08, 0.26);
    add(timber, side * 1.57, 0.39, 2.34, 0.16, 0.78, 0.16);
    add(snow, side * 1.57, 0.81, 2.34, 0.19, 0.09, 0.19);
    for (let j = 0; j < 4; j++) add(frame, side * (0.81 + j * 0.207), 0.43, 2.34, 0.052, 0.54, 0.06);
    add(timber, side * 1.1, 0.72, 2.34, 1, 0.1, 0.13);
    add(snow, side * 1.1, 0.79, 2.34, 1, 0.066, 0.14);
  }
  for (const side of [-1, 1]) {
    const x = side * 1.575;
    add(frame, x, 0.91, 2.34, 0.22, 0.07, 0.22);
    add(light, x, 1.095, 2.34, 0.169, 0.294, 0.169);
    add(spruce, x, 1.31, 2.34, 0.34, 0.16, 0.34, 0, spire);
    for (const dx of [-0.088, 0.088]) add(frame, x + dx, 1.094, 2.432, 0.022, 0.31, 0.022);
  }
  add(timber, 0, 0.083, 2.05, 3.38, 0.17, 0.96);
  add(timber, 0, 0.042, 2.7, 1.39, 0.093, 0.38);
  add(red, 0, 0.178, 2.22, 1.01, 0.024, 0.52);
  add(timber, 0, 0.55, 1.785, 0.65, 0.49, 0.025);
  add(gold, 0, 0.64, 1.81, 0.31, 0.061, 0.029);
  add(cream, 0, 3.27, 1.02, 1.55, 0.72, 1.62);
  add(spruce, 0, 3.62, 1.02, 1.57, 0.79, 1.63, 0, attic);
  for (const side of [-1, 1]) {
    add(frame, side * 0.43, 4.04, 1.02, 1.37, 0.16, 1.97, -side * 0.77);
    add(snow, side * 0.43, 4.16, 1.02, 1.42, 0.17, 2.02, -side * 0.77, roofSnow);
    add(frame, side * 0.71, 3.29, 1.87, 0.13, 0.79, 0.11);
    windowBox(side * 0.286, 3.306, 1.85, 0.49);
    add(frame, side * 1.65, 2.638, 1.74, 1.59, 0.18, 0.24);
    add(snow, side * 1.65, 2.784, 1.79, 1.68, 0.19, 0.26, 0, roofSnow);
  }
  add(gold, 0, 3.885, 1.88, 0.203, 0.203, 0.058, Math.PI / 4);
  trimEaves(1.52, 2.99, 2.02);
  for (let j = 0; j < 33; j++) {
    const x = (j - 16) * 0.15;
    if (Math.abs(x) > 0.85) icicle(x, 2.73, 1.94);
  }
  trimEaves(4.8, 2.57, 1.87);
  for (let i = 0; i < 24; i++) {
    const a = i * Math.PI / 12;
    add(greenery, Math.cos(a) * 0.24, 1.19 + Math.sin(a) * 0.24, 1.86, 0.21, 0.26, 1, a + 0.4, branch, -0.34);
    if (i % 3 === 0) add(i % 2 ? gold : red, Math.cos(a) * 0.24, 1.19 + Math.sin(a) * 0.24, 1.92, 0.068, 0.068, 0.068, 0, sphere);
  }
  for (const sign of [-1, 1]) {
    add(frame, sign * 2.11, 1.3, 1.72, 0.15, 2.65, 0.15);
    add(frame, sign * 0.65, 1.09, 2.4, 0.09, 2.18, 0.09);
    add(red, sign * 0.08, 1.38, 1.91, 0.19, 0.13, 0.07, sign * 0.5);
  }
  destination = '';
  site(-27.13, -9.45, 0.12);
  for (const x of [-0.8, 0, 0.8]) placeholder('wooden_barrels_01', x, 0.41, 0, 0.77, 0.82, 0.77, mug);
  detail('wooden_barrels_01', 0, 0, 0, 0.66);
  solid(3.04, 2.2, 1.72);
  site(17.45, -3.66, -0.74);
  placeholder('wooden_picnic_table', 0, 0.6, 0, 1.92, 0.1, 1.08);
  for (const x of [-0.68, 0.68]) placeholder('wooden_picnic_table', x, 0.29, 0, 0.12, 0.58, 1.93);
  for (const z of [-0.95, 0.95]) placeholder('wooden_picnic_table', 0, 0.34, z, 1.92, 0.09, 0.4);
  detail('wooden_picnic_table', 0, 0, 0, 0.86);
  detail('wooden_lantern_01', 0, 0.65, 0);
  pool(0, 0.86, 0, 2.4);
  solid(1.99, 2.63, 1.79);
  site(18, -8, -0.76);
  solid(5.4, 4.4, 4.4, 0.36);
  occludes(5, 3, 3.6);
  trimEaves(5.26, 2.93, 1.9);
  for (const sign of [-1, 1]) {
    for (const z of [-0.72, 0.72]) {
      add(frame, sign * 2.51, 1.54, z, 0.12, 1.24, 0.89);
      add(pane, sign * 2.58, 1.54, z, 0.05, 1.06, 0.74);
      add(snow, sign * 2.62, 0.94, z, 0.24, 0.1, 1.02);
    }
  }
  for (const side of [-1, 1]) {
    site(side * 11.5, -6.8, -side * 0.7);
    festoon(3.1, 4.8);
    site(side * 9.65, 18.5, 0);
    festoon(6.7, 5);
    // Continue the two entrance cables to the tree. Each segment uses the
    // same catenary approximation for the wire, socket and suspended bulb.
    const dx = -side * 6.3, dz = -18.5, span = Math.hypot(dx, dz);
    const segments = 66;
    for (let i = 0; i < segments; i++) {
      const t = (i + 0.5) / segments;
      const h = 4.94 + t * 4.68 - 7.2 * t * (1 - t);
      site(side * 6.3 + dx * t, dz * t + 18.5, Math.atan2(-dz, dx));
      const pitch = Math.atan2(4.68 + 7.2 * (2 * t - 1), span);
      add(slate, 0, h, 0, span * 1.01 / (segments * Math.cos(pitch)), 0.014, 0.014, pitch);
      if (i % 2) continue;
      const drop = 0.09 + 0.07 * Math.cos(i * 1.53);
      add(slate, 0, h - drop / 2, 0, 0.027, drop, 0.027);
      add(light, 0, h - drop - 0.058, 0, 0.084, 0.127, 0.084, 0, sphere);
      lamps.push(new Vector3(origin.position.x, h - drop - 0.058, origin.position.z));
    }
  }

  site(-1.71, -41.6, 0.24);
  const high = terrain(-1.71, -41.6) - 0.017;
  placeholder('tree_stump_01', 0, high + 0.325, 0, 0.83, 0.65, 0.83, mug);
  detail('tree_stump_01', 0, high, 0, 0.91);
  detail('wooden_axe_03', 0, high + 0.65, 0, 1, 0.4, Math.PI - 0.34);
  solid(1.08, 1.02, high + 1.64);
  // Snow trail with low lanterns laid on the actual terrain.
  for (const [x, z] of trailLights) {
    site(x, z, 0);
    const y = terrain(x, z);
    solid(0.18, 0.18, y + 1.53);
    add(frame, 0, y + 0.36, 0, 0.18, 0.95, 0.18);
    add(copper, 0, y + 0.82, 0, 0.41, 0.092, 0.41);
    add(light, 0, y + 1.04, 0, 0.256, 0.36, 0.256);
    add(copper, 0, y + 1.37, 0, 0.62, 0.36, 0.62, 0, spire);
    add(snow, 0, y + 1.45, 0, 0.51, 0.31, 0.51, 0, spire);
    for (const dx of [-0.14, 0.14]) add(frame, dx, y + 1.04, 0.14, 0.034, 0.38, 0.034);
  }

  for (const side of [-1, 1]) {
    const x = side * 2.58;
    for (let i = 0; i < 10; i++) {
      const z = -38 - i * 2.54;
      site(x, z, 0);
      const y = terrain(x, z);
      add(timber, 0, y + 0.31, 0, 0.18, 1.03, 0.18);
      add(snow, 0, y + 0.85, 0, 0.21, 0.096, 0.21, 0, roofSnow);
      if (i === 9) break;
      const rise = terrain(x, z - 2.54) - y;
      const span = Math.hypot(2.54, rise);
      const slope = Math.atan2(rise, 2.54);
      for (const h of [0.26, 0.64]) add(timber, 0, y + h + rise / 2, -1.27, 0.105, 0.135, span, 0, cube, slope);
      add(snow, 0, y + 0.737 + rise / 2, -1.27, 0.126, 0.08, span, 0, cube, slope);
    }
  }

  for (const [geometry, materials] of batches) {
    for (const [material, matrices] of materials) {
      const mesh = new InstancedMesh(geometry, material, matrices.length);
      matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
      mesh.userData.destinations = matrices.map(matrix => destinations.get(matrix));
      mesh.receiveShadow = material instanceof MeshStandardNodeMaterial;
      // A bulb inside an opaque shadow caster would occlude its own light.
      mesh.castShadow = mesh.receiveShadow && !props.lamp?.some(p => p.geometry === geometry);
      result.add(mesh);
    }
  }
  return { group: result, postWindow, sites, lamps, hero, fires, updateProps: details.update };
}
