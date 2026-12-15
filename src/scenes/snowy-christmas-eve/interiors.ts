import {
  DoubleSide, BoxGeometry, CanvasTexture, Color, CylinderGeometry, Group, HemisphereLight, InstancedMesh, Matrix4,
  MeshBasicNodeMaterial, MeshStandardNodeMaterial, Object3D, PlaneGeometry, PointLight, SphereGeometry,
  SRGBColorSpace, TorusGeometry, type BufferGeometry, type Material, type Texture,
} from 'three/webgpu';
import { color, mix, mx_noise_float, normalMap, normalWorld, positionWorld, texture, uniform, uv, vec2 } from 'three/tsl';
import type { Surfaces } from './surfaces';
import { mulberry32 } from './textures';

function artwork(kind: 'menu' | 'rug' | 'view' | 'post' | 'bakery') {
  const canvas = document.createElement('canvas');
  const rand = mulberry32(79);
  canvas.width = 1024;
  canvas.height = kind === 'menu' || kind === 'rug' || kind === 'view' ? 1024 : 228;
  const c = canvas.getContext('2d')!;
  const h = canvas.height;
  c.fillStyle = kind === 'rug' ? '#83262c' : '#0e3732';
  c.fillRect(0, 0, 1024, h);
  c.strokeStyle = c.fillStyle = '#f9cf88';
  for (const margin of [9, 22, 31]) {
    c.lineWidth = margin === 22 ? 6 : 2;
    c.strokeRect(margin, margin, 1024 - 2 * margin, h - 2 * margin);
  }
  if (kind === 'menu') {
    c.textAlign = 'center';
    c.font = 'italic bold 132px Georgia';
    c.fillText('Café Noël', 512, 200);
    c.font = '60px Georgia';
    c.fillText('✧    •    ✧    •    ✧', 512, 315);
    c.font = 'italic 90px Georgia';
    for (const [i, text] of ['Spiced Cocoa', 'Cinnamon Rolls', 'Berry Cake', 'Gingerbread'].entries()) {
      c.fillStyle = i % 2 ? '#f9cf88' : '#fff8df';
      c.fillText(text, 512, 460 + i * 141);
    }
  } else if (kind === 'view') {
    const sky = c.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#071636');
    sky.addColorStop(1, '#80a2c9');
    c.fillStyle = sky;
    c.fillRect(0, 0, 1024, h);
    for (let i = 0; i < 23; i++) {
      const x = rand() * 1024, y = 240 + rand() * 490;
      c.fillStyle = i < 13 ? '#203856' : '#12263c';
      for (let j = 0; j < 6; j++) {
        c.beginPath();
        c.moveTo(x, y + j * 75);
        c.lineTo(x + 54 + j * 22, y + j * 75 + 180);
        c.lineTo(x - 54 - j * 22, y + j * 75 + 180);
        c.fill();
      }
    }
    for (let i = 0; i < 490; i++) {
      c.fillStyle = i % 8 ? '#d7ebffac' : '#ffd087';
      c.beginPath();
      c.arc(rand() * 1024, rand() * 1024, rand() * 5, 0, 2 * Math.PI);
      c.fill();
    }
  } else if (kind === 'rug') {
    for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) {
      c.save();
      c.translate(80 + 72 * i, 80 + 72 * j);
      c.strokeStyle = (i + j) % 2 ? '#dea656' : '#f4d6a8';
      c.lineWidth = 3;
      for (let k = 0; k < 8; k++) {
        c.rotate(Math.PI / 4);
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(-7, 14);
        c.lineTo(0, 30);
        c.lineTo(7, 14);
        c.closePath();
        c.stroke();
      }
      c.restore();
    }
  } else {
    c.textAlign = 'center';
    c.font = 'bold 91px Georgia';
    c.fillText(kind === 'post' ? 'NORTH POLE POST' : 'HOLLY & RYE', 512, 123, 865);
    c.font = '32px Georgia';
    c.fillText(kind === 'post' ? '✦    LETTERS    •    PARCELS    ✦' : '✦    BAKERY    •    SINCE 1896    ✦', 512, 177);
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

export function buildInterior(kind: 'post' | 'bakery', maps: Surfaces, soft: Texture) {
  const bakery = kind === 'bakery';
  const group = new Group(), rand = mulberry32(994);
  const cube = new BoxGeometry(), ball = new SphereGeometry(0.5, 16, 12);
  const cylinder = new CylinderGeometry(0.5, 0.5, 1, 24);
  const shade = new CylinderGeometry(0.19, 0.5, 1, 24);
  const ring = new TorusGeometry(0.4, 0.1, 10, 36);
  const plane = new PlaneGeometry();
  const paint = (color: string) => new MeshStandardNodeMaterial({ color, roughness: 0.81 });
  const walnut = new MeshStandardNodeMaterial({ map: maps.wood, normalMap: maps.woodNormal, roughness: 0.49 });
  const oak = paint('#874026'), dark = paint('#351914'), red = paint('#a42330'), blue = paint('#224a58');
  const green = paint('#104437'), spruce = paint('#236042'), paper = paint('#ffdfa7'), kraft = paint('#bd7542');
  const wall = paint(bakery ? '#a95735' : '#24504b');
  const brass = new MeshStandardNodeMaterial({ color: '#f7bc67', roughness: 0.21, metalness: 0.77 });
  const leaves = new MeshStandardNodeMaterial({ map: maps.fir, side: DoubleSide, alphaTest: 0.49, roughness: 0.9 });
  const face = positionWorld.x.mul(normalWorld.z).sub(positionWorld.z.mul(normalWorld.x));
  const wallUV = vec2(face, positionWorld.y).mul(0.39);
  if (bakery) {
    wall.colorNode = texture(maps.brick, wallUV).rgb;
    if (maps.brickNormal) wall.normalNode = normalMap(texture(maps.brickNormal, wallUV).rgb);
  }
  const grain = texture(maps.wood, vec2(positionWorld.x, positionWorld.y.add(positionWorld.z)).mul(0.65));
  for (const mat of [oak, red, green, dark, blue]) {
    mat.colorNode = color(mat.color).mul(grain.r.mul(6.2).add(0.47));
    mat.roughnessNode = grain.r.mul(1.4).add(0.31);
  }
  const glow = new MeshBasicNodeMaterial({ color: new Color('#ffb457').multiplyScalar(3.2) });
  const shadow = new MeshBasicNodeMaterial({ map: soft, transparent: true, color: '#1c0800', opacity: 0.83, depthWrite: false });
  const batches = new Map<BufferGeometry, Map<Material, Matrix4[]>>();
  const obj = new Object3D();
  function add(mat: Material, x: number, y: number, z: number, w: number, h: number, d: number,
    geo: BufferGeometry = cube, roll = 0, pitch = 0, yaw = 0) {
    obj.position.set(x, y, z);
    obj.rotation.set(pitch, yaw, roll);
    obj.scale.set(w, h, d);
    obj.updateMatrix();
    if (!batches.has(geo)) batches.set(geo, new Map());
    const bin = batches.get(geo)!;
    if (!bin.has(mat)) bin.set(mat, []);
    bin.get(mat)!.push(obj.matrix.clone());
  }
  function lamp(x: number, y: number, z: number, power: number, color = '#ffb45c') {
    const light = new PointLight(color, power, 9, 1.75);
    light.position.set(x, y, z);
    group.add(light);
    return light;
  }
  group.add(new HemisphereLight('#c0cef0', '#a45735', 0.63));
  add(wall, 0, 2.6, -4.1, 12, 5.2, 0.2);
  add(walnut, 0, 5.14, 1.5, 12, 0.3, 11);
  for (let j = -12; j <= 12; j++) {
    add(j % 3 ? walnut : dark, j * 0.48, -0.06, 1.5, 0.478, 0.12, 11);
    add(walnut, j * 0.48, 0.82, -3.94, 0.47, 1.64, 0.12);
  }
  for (let j = 0; j < 6; j++) add(dark, 0, 4.85, -3.8 + j * 2, 12, 0.31, 0.23);
  add(new MeshStandardNodeMaterial({ map: artwork('rug') }), 0, 0.012, 2.06, 4.15, 5.6, 1, plane, 0, -Math.PI / 2);
  const sky = new MeshBasicNodeMaterial({ map: artwork('view') });
  for (const side of [-1, 1]) {
    add(wall, side * 6, 2.5, 1.5, 0.18, 5, 11);
    for (const y of [0.15, 1.6, 4.6, 4.81]) {
      add(oak, 0, y, -3.86, 12, 0.14, 0.22);
      add(brass, 0, y + 0.075, -3.75, 12, 0.022, 0.04);
      add(oak, side * 5.83, y, 1.5, 0.22, 0.15, 11);
    }
    for (const x of [2, 3.88, 5.6]) add(walnut, side * x, 2.5, -3.84, 0.2, 5, 0.26);
    const wx = side * 4.74;
    add(dark, wx, 2.74, -3.72, 1.64, 3.35, 0.18);
    add(sky, wx, 2.74, -3.61, 1.46, 3.14, 1, plane);
    add(walnut, wx, 2.74, -3.55, 0.07, 3.2, 0.12);
    for (const y of [1.15, 2.2, 3.25, 4.33]) add(walnut, wx, y, -3.54, 1.6, 0.09, 0.16);
    for (const x of [-0.69, 0.69]) for (let j = -1; j <= 1; j++) {
      add(red, wx + x + j * 0.068, 2.8, -3.42, 0.113, 3.18, 0.14, cylinder);
    }
    // Pendant lights with fluted brass collars.
    const lx = side * 2.25;
    add(dark, lx, 4.22, -0.9, 0.026, 1.45, 0.026, cylinder);
    add(brass, lx, 3.5, -0.9, 0.145, 0.26, 0.145, cylinder);
    add(green, lx, 3.29, -0.9, 0.84, 0.32, 0.84, shade);
    add(brass, lx, 3.13, -0.9, 0.87, 0.048, 0.87, cylinder);
    add(glow, lx, 3.09, -0.9, 0.57, 0.26, 0.57, ball);
    lamp(lx, 2.83, -0.87, 10);
  }
  lamp(0, 3.2, -2.96, 4);
  lamp(0, 2.8, 2.4, 5, '#ffce92');
  add(new MeshBasicNodeMaterial({ map: artwork(kind) }), 0, 3.84, -3.61, 3.79, 0.84, 0.08);
  for (let i = 0; i <= 110; i++) {
    const x = (i - 55) * 0.104, y = 4.8 - Math.abs(Math.sin(i / 110 * Math.PI * 5)) * 0.39;
    add(leaves, x, y, -3.43, 0.61, 0.5, 1, plane, Math.sin(i * 2) * 2, -0.32, Math.sin(i));
    add(leaves, x, y + 0.04, -3.35, 0.44, 0.48, 1, plane, 1.24 + Math.cos(i), -0.45, 0.3);
    if (i % 2 === 0) add(glow, x, y - 0.08, -3.23, 0.071, 0.081, 0.071, ball);
    if (i % 5 === 0) add(i % 10 ? brass : red, x, y - 0.17, -3.29, 0.16, 0.16, 0.16, ball);
  }

  function parcel(x: number, y: number, z: number, w: number, mat: Material) {
    add(mat, x, y + w * 0.35, z, w, w * 0.7, w * 0.87);
    add(paper, x, y + w * 0.35, z, w * 1.01, w * 0.052, w * 0.88);
    add(brass, x, y + w * 0.35, z, w * 0.076, w * 0.71, w * 0.89);
    for (const side of [-1, 1]) add(red, x + side * w * 0.105, y + w * 0.77, z, w * 0.25, w * 0.12, w * 0.16, ring, side * 0.42);
  }
  const crust = paint('#b36121');
  const baked = mx_noise_float(positionWorld.mul(45)).mul(0.11).add(mx_noise_float(positionWorld.mul(11)).mul(0.2));
  crust.colorNode = mix(color('#75280c'), color('#fbd293'), baked.add(normalWorld.y.mul(0.39)).add(0.27).clamp(0, 1));
  function roll(x: number, y: number, z: number, w: number) {
    add(crust, x, y + w * 0.17, z, w, w * 0.41, w * 0.56, ball, 0, 0, (rand() - 0.5) * 0.32);
    for (let i = -1; i <= 1; i++) add(paper, x + i * w * 0.18, y + w * (0.36 - Math.abs(i) * 0.022), z,
      w * 0.052, w * 0.05, w * 0.27, ball, 0, 0, -0.45);
  }
  // Built-in cabinets and a central oven or letter sorting wall.
  for (const side of [-1, 1]) {
    const x = side * 2.96;
    add(dark, x, 1.8, -3.58, 1.79, 3.61, 0.54);
    for (let j = 0; j < 6; j++) {
      const y = 0.43 + j * 0.58;
      add(oak, x, y, -3.12, 1.8, 0.065, 0.58);
      if (bakery) for (let i = -1; i <= 1; i++) roll(x + i * 0.54, y + 0.04, -3.09, 0.5);
      else for (const k of [-1, 1]) parcel(x + k * 0.41, y + 0.04, -3.1, 0.42 + 0.21 * rand(), [kraft, red, blue, green][(j + k + 1) % 4]);
    }
    for (const offset of [-0.88, 0.88]) add(walnut, x + offset, 1.8, -3.19, 0.105, 3.6, 0.81);
  }
  const movingFire = new Group();
  group.add(movingFire);
  const fireTime = uniform(0);
  const flame = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
  // Rising turbulence shapes the hot core and the cool, tapering flame tips.
  const q = uv();
  const turbulence = mx_noise_float(vec2(q.x.mul(7), q.y.mul(3).sub(fireTime.mul(2.6))))
    .add(mx_noise_float(vec2(q.x.mul(21), q.y.mul(8).sub(fireTime.mul(5.3)))).mul(0.42));
  const heat = turbulence.mul(0.53).sub(q.y).sub(q.x.sub(0.5).abs().pow(2).mul(2)).add(0.56);
  flame.colorNode = mix(color('#f33405'), color('#ffe497'), heat.smoothstep(0.04, 0.63)).mul(4.4);
  flame.opacityNode = heat.smoothstep(-0.28, 0.15).mul(q.y.smoothstep(0.81, 1).oneMinus());
  const fire = lamp(0, 1.92, -2.1, 2, '#ff7626');
  if (bakery) {
    add(wall, 0, 1.65, -3.51, 3.45, 3.3, 0.78);
    add(dark, 0, 1.81, -3.08, 2.49, 0.1, 2.32, cylinder, 0, Math.PI / 2);
    for (let i = 0; i <= 20; i++) {
      const a = i * Math.PI / 20;
      add(i % 2 ? dark : oak, Math.cos(a) * 1.29, 1.74 + Math.sin(a) * 1.29, -2.97,
        0.29, 0.19, 0.35, cube, a);
    }
    for (let j = 0; j < 3; j++) {
      add(flame, 0, 1.97 - j * 0.07, -2.96 + j * 0.09, 1.91 - j * 0.24, 1.13 - j * 0.14, 1, plane, 0, -0.08 * j, (j - 1) * 0.12);
    }
    for (let j = -2; j <= 2; j++) {
      add(walnut, j * 0.38, 1.52, -2.67, 0.17, 0.49, 0.17, cylinder, 1.31);
      add(glow, j * 0.38, 1.6, -2.69, 0.11, 0.28, 0.12, ball);
    }
    add(dark, 0, 0.71, -2.99, 2.85, 1.34, 0.58);
    add(oak, 0, 1.38, -2.82, 3, 0.12, 0.89);
  } else {
    add(dark, 0, 1.81, -3.6, 3.8, 3, 0.41);
    for (let i = -4; i <= 4; i++) {
      add(oak, i * 0.46, 1.9, -3.24, 0.048, 2.8, 0.45);
      if (i === 4) continue;
      for (let j = 0; j < 8; j++) {
        const x = i * 0.46 + 0.23, y = 0.55 + j * 0.34;
        add(oak, x, y, -3.24, 0.46, 0.043, 0.45);
        if (rand() > 0.56) {
          add(walnut, x, y + 0.17, -3.09, 0.4, 0.29, 0.08);
          add(brass, x, y + 0.17, -3.03, 0.15, 0.07, 0.06);
        } else for (let k = 0; k < 3; k++) {
          add(k % 2 ? kraft : paper, x, y + 0.05 + k * 0.04, -3.12, 0.34, 0.035, 0.27, cube, 0, 0, rand() * 0.3);
        }
      }
    }
  }

  add(shadow, 0, 0.023, -0.46, 10, 4, 1, plane, 0, -Math.PI / 2);
  add(walnut, 0, 0.56, -0.92, 6.8, 1.12, 1.08);
  for (let i = -2; i <= 2; i++) {
    add(brass, i * 1.32, 0.57, -0.36, 1.21, 0.86, 0.035);
    add(bakery ? red : green, i * 1.32, 0.57, -0.33, 1.16, 0.8, 0.04);
    add(brass, i * 1.32, 0.57, -0.295, 0.16, 0.16, 0.05, cube, 0.785);
  }
  add(oak, 0, 1.15, -0.92, 7.06, 0.14, 1.26);
  add(brass, 0, 1.15, -0.272, 7, 0.036, 0.035);
  for (const side of [-1, 1]) {
    const x = side * 2.82;
    add(brass, x, 1.26, -0.9, 0.36, 0.078, 0.36, cylinder);
    add(brass, x, 1.55, -0.9, 0.052, 0.61, 0.052, cylinder);
    add(glow, x, 1.79, -0.9, 0.34, 0.19, 0.34, ball);
    add(green, x, 1.94, -0.9, 0.64, 0.32, 0.6, shade);
    add(brass, x, 1.79, -0.9, 0.63, 0.035, 0.62, cylinder);
    lamp(x, 1.62, -0.78, 1.3);
  }
  if (bakery) {
    for (let i = -2; i <= 2; i++) {
      const x = i * 0.95;
      add(paper, x, 1.26, -0.78, 0.84, 0.065, 0.84, cylinder);
      if (i % 2) {
        for (let j = -1; j <= 1; j++) roll(x, 1.3, -0.78 + 0.21 * j, 0.57);
      } else {
        add(dark, x, 1.43, -0.78, 0.65, 0.28, 0.65, cylinder);
        for (const y of [1.41, 1.57]) add(paper, x, y, -0.78, 0.67, 0.055, 0.67, cylinder);
        for (let j = 0; j < 8; j++) add(red, x + Math.cos(j * 0.785) * 0.24, 1.64, -0.78 + Math.sin(j * 0.785) * 0.24, 0.11, 0.14, 0.11, ball);
      }
    }
  } else {
    parcel(-1.84, 1.22, -0.86, 0.84, kraft);
    parcel(-1.85, 1.81, -0.87, 0.48, red);
    parcel(-1.13, 1.22, -0.76, 0.44, blue);
    for (let i = 0; i < 6; i++) add(i % 2 ? paper : kraft, 0.35, 1.24 + i * 0.032, -0.87, 0.64, 0.029, 0.42, cube, 0, 0, rand() * 0.47);
    add(red, 0.35, 1.42, -0.87, 0.1, 0.03, 0.1, cylinder);
    // Ink pot and split feather on the letter desk.
    add(blue, -0.49, 1.32, -0.68, 0.21, 0.2, 0.21, cylinder);
    add(brass, -0.49, 1.43, -0.68, 0.17, 0.046, 0.17, cylinder);
    add(brass, -0.34, 1.77, -0.68, 0.016, 0.82, 0.016, cylinder, -0.42);
    for (let i = 0; i < 14; i++) {
      const y = i / 14;
      add(paper, -0.36 + y * 0.25, 1.72 + y * 0.53, -0.68, 0.18 * Math.sin(Math.PI * y) + 0.032, 0.055, 0.025, ball, 0.28);
    }
    add(green, 1.71, 1.49, -0.88, 0.76, 0.54, 0.6);
    add(brass, 1.71, 1.8, -0.88, 0.9, 0.08, 0.7);
    add(brass, 1.71, 2, -0.88, 0.45, 0.11, 0.43, cylinder, 0, Math.PI / 2);
    add(paper, 1.71, 2, -0.81, 0.38, 0.06, 0.38, cylinder, 0, Math.PI / 2);
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6;
      add(dark, 1.71 + 0.153 * Math.sin(a), 2 + 0.153 * Math.cos(a), -0.767, 0.009, 0.044, 0.02, cube, -a);
    }
    add(red, 1.76, 2.06, -0.76, 0.019, 0.17, 0.02, cube, -0.6);
  }
  if (bakery) {
    const menu = new MeshBasicNodeMaterial({ map: artwork('menu') });
    add(walnut, -3.46, 2.42, 0.14, 1.35, 1.47, 0.12);
    add(menu, -3.46, 2.42, 0.22, 1.21, 1.33, 0.05);
    for (const x of [-3.93, -2.99]) add(brass, x, 3.99, 0.14, 0.021, 1.84, 0.021, cylinder);
    add(shadow, -3.09, 0.022, 0.9, 2.5, 2.5, 1, plane, 0, -Math.PI / 2);
    add(dark, -3.09, 0.1, 0.9, 0.85, 0.18, 0.85, cylinder);
    add(brass, -3.09, 0.56, 0.9, 0.14, 1.02, 0.14, cylinder);
    add(oak, -3.09, 1.03, 0.9, 1.36, 0.14, 1.36, cylinder);
    add(brass, -3.09, 1.05, 0.9, 1.37, 0.024, 1.37, cylinder);
    for (const x of [-3.35, -2.85]) {
      add(paper, x, 1.12, 0.93, 0.41, 0.044, 0.41, cylinder);
      add(red, x, 1.28, 0.93, 0.27, 0.28, 0.27, cylinder);
      add(dark, x, 1.423, 0.93, 0.25, 0.014, 0.25, cylinder);
      add(red, x + 0.159, 1.3, 0.93, 0.18, 0.18, 0.18, ring);
      for (let i = -1; i <= 1; i++) add(paper, x + i * 0.053, 1.448, 0.93, 0.061, 0.055, 0.07, ball);
    }
    for (let j = 0; j < 7; j++) {
      const y = 3.66 + Math.abs(3 - j) * 0.083;
      const x = (j - 3) * 0.48;
      add(brass, x, (y + 5) / 2, 0.45, 0.012, 5 - y, 0.012, cylinder);
      for (let k = 0; k < 3; k++) add(j % 2 ? brass : glow, x, y, 0.45, 0.043, 0.255, 0.036, cube, k * Math.PI / 3);
    }
  }
  // A dressed fir and wrapped parcels flank the entrance to the counter.
  for (const side of [-1, 1]) {
    if (bakery && side < 0) continue;
    const x = side * 3.95;
    add(shadow, x, 0.024, 0, 3.7, 2.6, 1, plane, 0, -Math.PI / 2);
    add(walnut, x, 0.32, 0, 0.53, 0.65, 0.53, cylinder);
    for (let j = 0; j < 6; j++) {
      const r = 0.93 - j * 0.132, y = 0.46 + j * 0.42;
      add(spruce, x, y + 0.38, 0, r * 1.43, 0.83, r * 1.43, shade);
      for (let i = 0; i < 27; i++) {
        const a = i * Math.PI * 2 / 27 + j;
        add(leaves, x + Math.sin(a) * r * 0.63, y + rand() * 0.45, Math.cos(a) * r * 0.63,
          r * 0.63, r + 0.23, 1, plane, (rand() - 0.5) * 0.7, -0.88, a);
      }
      for (let k = 0; k < 19; k++) {
        const a = k * Math.PI * 2 / 19 + j;
        const size = k % 2 ? 0.076 : 0.145;
        add(k % 2 ? glow : k % 4 ? red : brass, x + Math.cos(a) * r, y + 0.05 + Math.sin(a * 3) * 0.085,
          Math.sin(a) * r, size, size, size, ball);
      }
    }
    add(glow, x, 3.46, 0, 0.18, 0.18, 0.18, ball);
    parcel(x - side * 0.51, 0, 0.7, 0.54, red);
    parcel(x, 0, 0.79, 0.42, blue);
  }
  for (const [geo, materials] of batches) for (const [mat, matrices] of materials) {
    const mesh = new InstancedMesh(geo, mat, matrices.length);
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    if (mat === flame) movingFire.add(mesh);
    else group.add(mesh);
  }
  return { group, update(time: number) {
    if (bakery) {
      const flicker = 0.13 * Math.sin(time * 8) + 0.084 * Math.sin(time * 13);
      fireTime.value = time;
      movingFire.scale.y = 1 + flicker * 0.32;
      movingFire.position.y = -1.34 * flicker * 0.32;
    }
    fire.intensity = bakery ? 3 + Math.sin(time * 8) * 0.44 + Math.sin(time * 17) * 0.27 : 0.6;
  } };
}
