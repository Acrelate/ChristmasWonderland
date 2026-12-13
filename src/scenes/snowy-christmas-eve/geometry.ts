import {
  CatmullRomCurve3,
  Color,
  ConeGeometry,
  CylinderGeometry,
  BoxGeometry,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  Mesh,
  MeshStandardNodeMaterial,
  MeshBasicNodeMaterial,
  Object3D,
  PlaneGeometry,
  PointLight,
  Shape,
  SphereGeometry,
  Texture,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lanes } from './village';
import { vec2, color, mix, mx_noise_float, positionWorld } from 'three/tsl';
import { mulberry32 } from './textures';

let rng = mulberry32(20261225);
const rand = (a: number, b: number) => a + rng() * (b - a);

/* ————— Terrain height field (shared by geometry and object placement) ————— */

function hash2(x: number, y: number) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function valueNoise(x: number, y: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi);
  const b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1);
  const d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Flat near the village, gently rolling towards the forest. */
export function heightAt(x: number, z: number) {
  const distance = Math.hypot(x, z);
  const mask = smooth(16, 30, distance);
  if (Math.hypot(x - 11, z - 2) < 5.6) return 0;
  return (valueNoise(x * 0.09, z * 0.09) - 0.5) * 3.2 * mask + (valueNoise(x * 0.6, z * 0.6) - 0.5) * 0.1;
}

function snowMaterial() {
  const material = new MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 });
  const drift = mx_noise_float(positionWorld.mul(0.35)).mul(0.5).add(0.5);
  const base = mix(color('#c7d6e8'), color('#eef4fc'), drift);
  // Sparse glints on the snow; clamp keeps pow() away from negative bases.
  const glint = mx_noise_float(positionWorld.mul(140)).clamp(0, 1).pow(24).mul(0.85);
  // Stamp the plaza and approach into the snow itself so the paths follow the terrain.
  const p = positionWorld.xz;
  const edge = drift.sub(0.5).mul(0.38);
  const ring = p.length().sub(5).abs().add(edge).smoothstep(1.05, 1.24).oneMinus();
  const street = p.x.abs().add(edge).smoothstep(1.35, 1.55).oneMinus()
    .mul(p.y.smoothstep(3.8, 4.4)).mul(p.y.smoothstep(15, 18).oneMinus());
  const compact = mix(color('#8496ac'), color('#b9c9df'), drift);
  let path = ring.max(street);
  for (const [x, z, endX, endZ] of lanes) {
    const offset = p.sub(vec2(x, z));
    const delta = vec2(endX - x, endZ - z);
    const t = offset.dot(delta).div(delta.dot(delta)).clamp(0, 1);
    const dist = offset.sub(delta.mul(t)).length();
    path = path.max(dist.add(edge).smoothstep(0.63, 0.85).oneMinus());
  }
  material.colorNode = mix(base.add(glint), compact, path);
  return material;
}

export function buildTerrain() {
  rng = mulberry32(20261225);
  const geometry = new PlaneGeometry(160, 160, 150, 150);
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    positions.setY(i, heightAt(positions.getX(i), positions.getZ(i)));
  }
  geometry.computeVertexNormals();
  const ground = new Mesh(geometry, snowMaterial());
  ground.receiveShadow = true;
  return ground;
}

/* ————— The Christmas tree (7m, the hero) ————— */

export function buildChristmasTree() {
  const group = new Group();
  const green = new MeshStandardNodeMaterial({ color: new Color('#173d2e'), roughness: 0.85 });
  const snow = new MeshStandardNodeMaterial({ color: new Color('#e8f0fa'), roughness: 0.9 });
  const gold = new MeshStandardNodeMaterial({
    color: new Color('#d8b27c'),
    metalness: 0.72,
    roughness: 0.28,
    emissive: new Color('#8a6428'),
    emissiveIntensity: 0.35,
  });

  const trunk = new Mesh(new CylinderGeometry(0.16, 0.3, 1.6, 10), new MeshStandardNodeMaterial({ color: new Color('#3a2a1c'), roughness: 1 }));
  trunk.position.y = 0.8;
  trunk.castShadow = true;
  group.add(trunk);

  // Scalloped, staggered boughs with snow resting on their outer edges.
  function bough(radius: number, height: number, phase: number) {
    const geo = new ConeGeometry(radius, height, 80, 5);
    const pos = geo.attributes.position;
    for (let j = 0; j < pos.count; j++) {
      const x = pos.getX(j), z = pos.getZ(j);
      const a = Math.atan2(x, z) + phase;
      const d = Math.hypot(x, z) / radius;
      const tip = (Math.cos(a * 16) + Math.cos(a * 7) * 0.45) * d;
      const scale = 0.92 + 0.08 * tip + 0.08 * d * d;
      pos.setXYZ(j, x * scale, pos.getY(j) - tip * 0.09 * d, z * scale);
    }
    geo.computeVertexNormals();
    return geo;
  }
  for (let i = 0; i < 7; i++) {
    const y0 = 0.9 + i * 0.78;
    const h = 2.0 - i * 0.08;
    const r = 2.35 - i * 0.31;
    const tier = new Mesh(bough(r, h, i), green);
    tier.position.y = y0 + h / 2;
    tier.castShadow = true;
    group.add(tier);
    const cap = new Mesh(bough(r * 0.8, h * 0.8, i), snow);
    cap.position.y = y0 + h - h * 0.4 + 0.085;
    group.add(cap);
  }

  // Golden garland, spiralling up the cone silhouette.
  const points: Vector3[] = [];
  for (let i = 0; i <= 420; i++) {
    const t = i / 420;
    const angle = t * 5.2 * Math.PI * 2;
    const r = (2.35 * (1 - t) + 0.22) * 1.03;
    points.push(new Vector3(Math.cos(angle) * r, 0.95 + t * 5.9, Math.sin(angle) * r));
  }
  const garland = new Mesh(new TubeGeometry(new CatmullRomCurve3(points), 420, 0.028, 6, false), gold);
  group.add(garland);

  // Baubles: ruby, champagne gold, ice blue.
  const baubleGeometry = new SphereGeometry(0.09, 12, 10);
  const baubleMaterials = [
    gold,
    new MeshStandardNodeMaterial({ color: new Color('#b03040'), metalness: 0.45, roughness: 0.25, emissive: new Color('#400a12'), emissiveIntensity: 0.4 }),
    new MeshStandardNodeMaterial({ color: new Color('#9fc8e8'), metalness: 0.65, roughness: 0.22, emissive: new Color('#1c3c50'), emissiveIntensity: 0.4 }),
  ];
  const ornament = new Object3D();
  const balls = baubleMaterials.map(material => new InstancedMesh(baubleGeometry, material, 14));
  group.add(...balls);
  for (let i = 0; i < 42; i++) {
    const t = rand(0.06, 0.94);
    const angle = rand(0, Math.PI * 2);
    const r = (2.3 * (1 - t) + 0.2) * rand(0.98, 1.06);
    ornament.position.set(Math.cos(angle) * r, 1 + t * 5.85, Math.sin(angle) * r);
    ornament.updateMatrix();
    balls[i % 3].setMatrixAt(Math.floor(i / 3), ornament.matrix);
  }

  // Fairy lights: HDR colors so the bloom pass picks them up, not the snow.
  const bulbs: { batch: InstancedMesh; index: number; position: Vector3 }[] = [];
  const bulbGeometry = new SphereGeometry(0.049, 8, 6);
  const warmBulb = new MeshBasicNodeMaterial();
  warmBulb.colorNode = color('#ffd9a0').mul(2.6);
  const coolBulb = new MeshBasicNodeMaterial();
  coolBulb.colorNode = color('#bfe3ff').mul(2.1);
  const count = 130;
  const coolCount = Math.ceil(count / 6);
  const warm = new InstancedMesh(bulbGeometry, warmBulb, count - coolCount);
  const cool = new InstancedMesh(bulbGeometry, coolBulb, coolCount);
  group.add(warm, cool);
  let w = 0, c = 0;
  for (let i = 0; i < count; i++) {
    const t = rand(0.04, 0.97);
    const angle = rand(0, Math.PI * 2);
    const r = (2.32 * (1 - t) + 0.2) * 1.04;
    const position = new Vector3(Math.cos(angle) * r, 0.95 + t * 5.9, Math.sin(angle) * r);
    bulbs.push({ batch: i % 6 ? warm : cool, index: i % 6 ? w++ : c++, position });
  }
  function setWave(height: number) {
    for (const { position, batch, index } of bulbs) {
      const wave = Math.max(0, 1 - Math.abs(position.y - height) / 1.7);
      ornament.position.copy(position);
      ornament.scale.setScalar(1 + wave * 1.8);
      ornament.updateMatrix();
      batch.setMatrixAt(index, ornament.matrix);
    }
    warm.instanceMatrix.needsUpdate = cool.instanceMatrix.needsUpdate = true;
  }
  setWave(-1);

  // Star topper.
  const shape = new Shape();
  for (let i = 0; i < 10; i++) {
    const angle = Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? 0.44 : 0.2;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const starMaterial = new MeshStandardNodeMaterial({
    color: new Color('#ffd878'),
    metalness: 0.6,
    roughness: 0.25,
    emissive: new Color('#ffc35e'),
    emissiveIntensity: 2.6,
  });
  const star = new Mesh(new ExtrudeGeometry(shape, { depth: 0.1, bevelEnabled: true, bevelSegments: 2, steps: 1, bevelSize: 0.03, bevelThickness: 0.03 }), starMaterial);
  star.position.set(0, 7.35, 0);
  group.add(star);
  const starLight = new PointLight('#ffd9a0', 26, 16, 2);
  starLight.position.set(0, 7.4, 0);
  group.add(starLight);

  return { group, star, setWave };
}

/* ————— Lantern-lit cabin ————— */

export function buildCabin(woodMap: Texture, windowMap: Texture) {
  const group = new Group();
  const timber = new MeshStandardNodeMaterial({ map: woodMap, roughness: 0.85 });
  const darkWood = new MeshStandardNodeMaterial({ color: new Color('#2c1e12'), roughness: 0.9 });
  const roofMat = new MeshStandardNodeMaterial({ color: new Color('#2c3644'), roughness: 0.8 });
  const snowMat = new MeshStandardNodeMaterial({ color: new Color('#e6eef8'), roughness: 0.9 });

  const walls = new Mesh(new BoxGeometry(4.4, 2.7, 3.4), timber);
  walls.position.y = 1.35;
  walls.castShadow = true;
  walls.receiveShadow = true;
  group.add(walls);

  // Gabled roof: two pitched slabs with snow on top.
  const pitch = Math.atan2(1.2, 1.7);
  for (const side of [-1, 1]) {
    const slab = new Mesh(new BoxGeometry(4.9, 0.14, 2.2), roofMat);
    slab.position.set(0, 3.32, side * 0.85);
    slab.rotation.x = side * pitch;
    slab.castShadow = true;
    group.add(slab);
    const snowSlab = new Mesh(new BoxGeometry(4.95, 0.1, 2.2), snowMat);
    snowSlab.position.set(0, 3.47, side * 0.85);
    snowSlab.rotation.x = side * pitch;
    group.add(snowSlab);
  }
  // Gable triangles close the roof at both ends.
  const gableShape = new Shape();
  gableShape.moveTo(-1.7, 0);
  gableShape.lineTo(1.7, 0);
  gableShape.lineTo(0, 1.2);
  gableShape.closePath();
  const gableGeo = new ExtrudeGeometry(gableShape, { depth: 0.08, bevelEnabled: false });
  for (const side of [-1, 1]) {
    const gable = new Mesh(gableGeo, timber);
    gable.rotation.y = Math.PI / 2;
    gable.position.set(side * 2.2 - (side > 0 ? 0 : 0.08), 2.7, 0);
    group.add(gable);
  }

  const chimney = new Mesh(new BoxGeometry(0.55, 1.5, 0.55), new MeshStandardNodeMaterial({ color: new Color('#5a4638'), roughness: 0.95 }));
  chimney.position.set(1.2, 3.6, -0.6);
  group.add(chimney);
  const chimneyLip = new Mesh(new BoxGeometry(0.72, 0.16, 0.72), darkWood);
  chimneyLip.position.set(1.2, 4.4, -0.6);
  group.add(chimneyLip);

  // Two glowing windows and a door on the front wall.
  const windowMaterial = new MeshBasicNodeMaterial({ map: windowMap });
  windowMaterial.color = new Color(1.35, 1.35, 1.35);
  for (const x of [-1.15, 1.15]) {
    const frame = new Mesh(new BoxGeometry(0.95, 1.05, 0.07), darkWood);
    frame.position.set(x, 1.5, 1.72);
    group.add(frame);
    const pane = new Mesh(new PlaneGeometry(0.8, 0.9), windowMaterial);
    pane.position.set(x, 1.5, 1.765);
    group.add(pane);
    const sill = new Mesh(new BoxGeometry(1.08, 0.11, 0.27), snowMat);
    sill.position.set(x, 0.98, 1.83);
    group.add(sill);
    for (const side of [-1, 1]) {
      const shutter = new Mesh(new BoxGeometry(0.23, 1.03, 0.09), darkWood);
      shutter.position.set(x + side * 0.6, 1.5, 1.74);
      group.add(shutter);
    }
  }
  const door = new Mesh(new BoxGeometry(0.82, 1.55, 0.08), darkWood);
  door.position.set(0, 0.78, 1.72);
  group.add(door);
  const knob = new Mesh(new SphereGeometry(0.04, 8, 6), new MeshStandardNodeMaterial({ color: new Color('#d8b27c'), metalness: 0.8, roughness: 0.3 }));
  knob.position.set(0.26, 0.85, 1.78);
  group.add(knob);

  const awning = new Mesh(new BoxGeometry(1.45, 0.14, 0.92), snowMat);
  awning.position.set(0, 2.25, 2.06);
  awning.rotation.x = 0.2;
  group.add(awning);
  const step = new Mesh(new BoxGeometry(1.38, 0.16, 0.64), darkWood);
  step.position.set(0, 0.04, 1.98);
  group.add(step);

  const porchLight = new PointLight('#ffb46a', 18, 11, 2);
  porchLight.position.set(0, 2.0, 2.3);
  group.add(porchLight);

  return { group, windowMaterial, chimneyLocal: new Vector3(1.2, 4.55, -0.6) };
}

/* ————— Path lanterns ————— */

export function buildLantern() {
  const group = new Group();
  const metal = new MeshStandardNodeMaterial({ color: new Color('#3a3230'), metalness: 0.6, roughness: 0.5 });
  const post = new Mesh(new CylinderGeometry(0.05, 0.08, 1.5, 8), metal);
  post.position.y = 0.75;
  post.castShadow = true;
  group.add(post);
  const housing = new MeshBasicNodeMaterial();
  housing.colorNode = color('#ffc98a').mul(2.0);
  const glass = new Mesh(new BoxGeometry(0.3, 0.36, 0.3), housing);
  glass.position.y = 1.6;
  group.add(glass);
  const roof = new Mesh(new ConeGeometry(0.32, 0.26, 4), metal);
  roof.position.y = 1.92;
  roof.rotation.y = Math.PI / 4;
  group.add(roof);
  const snowCap = new Mesh(new ConeGeometry(0.33, 0.1, 4), new MeshStandardNodeMaterial({ color: new Color('#e6eef8'), roughness: 0.9 }));
  snowCap.position.y = 2.02;
  snowCap.rotation.y = Math.PI / 4;
  group.add(snowCap);
  const base = new Mesh(new BoxGeometry(0.3, 0.1, 0.3), metal);
  base.position.y = 0.05;
  group.add(base);
  const light = new PointLight('#ffc98a', 7, 6.5, 2);
  light.position.y = 1.6;
  group.add(light);
  return group;
}

/* ————— Gifts under the tree ————— */

export function buildGift(size: number, tint: string) {
  const group = new Group();
  const paper = new MeshStandardNodeMaterial({ color: new Color(tint), roughness: 0.4, metalness: 0.1 });
  const ribbon = new MeshStandardNodeMaterial({ color: new Color('#d8b27c'), metalness: 0.65, roughness: 0.3, emissive: new Color('#6a4a1c'), emissiveIntensity: 0.3 });
  const box = new Mesh(new BoxGeometry(size, size * 0.72, size), paper);
  box.position.y = size * 0.36;
  box.castShadow = true;
  group.add(box);
  const bandA = new Mesh(new BoxGeometry(size * 0.14, size * 0.74, size * 1.02), ribbon);
  bandA.position.y = size * 0.36;
  group.add(bandA);
  const bandB = new Mesh(new BoxGeometry(size * 1.02, size * 0.74, size * 0.14), ribbon);
  bandB.position.y = size * 0.36;
  group.add(bandB);
  const bow = new Mesh(new TorusGeometry(size * 0.15, size * 0.04, 6, 14), ribbon);
  const hinge = new Group();
  hinge.position.set(0, size * 0.72, -size / 2);
  const lid = new Mesh(new BoxGeometry(size * 1.08, size * 0.16, size * 1.08), paper);
  lid.position.set(0, size * 0.08, size / 2);
  bow.position.set(0, size * 0.19, size / 2);
  bow.rotation.x = Math.PI / 2;
  hinge.add(lid, bow);
  group.add(hinge);
  return { group, hinge };
}

/* ————— Distant forest (instanced) ————— */

export function buildForest() {
  const group = new Group();
  const greenGeo = mergeGeometries([
    new ConeGeometry(1.2, 2.2, 8).translate(0, 1.5, 0),
    new ConeGeometry(0.9, 1.9, 8).translate(0, 2.9, 0),
    new ConeGeometry(0.6, 1.6, 8).translate(0, 4.0, 0),
  ]);
  const snowGeo = mergeGeometries([
    new ConeGeometry(1.08, 2, 12).translate(0, 1.72, 0),
    new ConeGeometry(0.78, 1.7, 12).translate(0, 3.13, 0),
    new ConeGeometry(0.54, 1.5, 12).translate(0, 4.19, 0),
  ]);
  const count = 112;
  const pines = new InstancedMesh(greenGeo, new MeshStandardNodeMaterial({ color: new Color('#122c22'), roughness: 0.95 }), count);
  const caps = new InstancedMesh(snowGeo, new MeshStandardNodeMaterial({ color: new Color('#cfdceb'), roughness: 0.95 }), count);
  const dummy = new Object3D();
  let placed = 0;
  while (placed < count) {
    const angle = rand(0, Math.PI * 2);
    const radius = rand(19, 44);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (z > 10 && Math.abs(x) < 7) continue; // keep the approach path clear
    if (z < 0 && Math.abs(x - z * 0.15) < 4) continue;
    dummy.position.set(x, heightAt(x, z) - 0.05, z);
    dummy.rotation.set(0, rand(0, Math.PI * 2), 0);
    dummy.scale.setScalar(rand(0.6, 1.65));
    dummy.updateMatrix();
    pines.setMatrixAt(placed, dummy.matrix);
    caps.setMatrixAt(placed, dummy.matrix);
    placed++;
  }
  pines.instanceMatrix.needsUpdate = true;
  caps.instanceMatrix.needsUpdate = true;
  group.add(pines, caps);
  return group;
}

export function buildMountains() {
  const group = new Group();
  const rock = new MeshStandardNodeMaterial({ color: new Color('#131f30'), roughness: 1 });
  const snow = new MeshStandardNodeMaterial({ color: new Color('#7e93ab'), roughness: 1 });
  for (let i = 0; i < 6; i++) {
    const angle = Math.PI * (0.65 + i * 0.28);
    const radius = rand(120, 165);
    const height = rand(24, 42);
    const r = rand(28, 44);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const peak = new Mesh(new ConeGeometry(r, height, 5), rock);
    peak.position.set(x, height / 2 - 4, z);
    peak.rotation.y = rand(0, Math.PI);
    group.add(peak);
    const cap = new Mesh(new ConeGeometry(r * 0.32, height * 0.32, 5), snow);
    cap.position.set(x, height * 0.84 - 4, z);
    cap.rotation.y = peak.rotation.y;
    group.add(cap);
  }
  return group;
}

/** Snow banks break at the street and the two shopfront approaches. */
export function buildPath() {
  const group = new Group();
  const snow = new MeshStandardNodeMaterial({ color: '#dae6f4', roughness: 1 });
  const drifts = [];
  for (let i = 0; i < 112; i++) {
    const a = i * Math.PI / 56;
    if (Math.abs(Math.cos(a)) > 0.94 || Math.abs(Math.cos(a) - 0.31) < 0.18 || (Math.sin(a) < 0 && Math.abs(Math.cos(a)) < 0.17) || Math.abs(Math.cos(a) + 0.48) < 0.24) continue;
    const x = 6.35 * Math.sin(a), z = 6.35 * Math.cos(a);
    drifts.push(new SphereGeometry(1, 10, 6).scale(0.48, rand(0.1, 0.24), 0.26)
      .rotateY(a).translate(x, heightAt(x, z), z));
  }
  const bank = new Mesh(mergeGeometries(drifts), snow);
  bank.receiveShadow = true;
  group.add(bank);
  return group;
}

export function buildShop(wood: Texture, glass: Texture) {
  const group = new Group();
  const timber = new MeshStandardNodeMaterial({ map: wood });
  const spruce = new MeshStandardNodeMaterial({ color: '#174943' });
  const red = new MeshStandardNodeMaterial({ color: '#ad2937' });
  const cream = new MeshStandardNodeMaterial({ color: '#ffe7c4' });
  const snow = new MeshStandardNodeMaterial({ color: '#e2efff', roughness: 0.95 });
  const window = new MeshStandardNodeMaterial({ map: glass, emissiveMap: glass, emissive: '#ffc177', emissiveIntensity: 2 });
  const bulb = new MeshBasicNodeMaterial({ color: new Color('#ffcb71').multiplyScalar(3) });
  const cube = new BoxGeometry();
  function block(mat: MeshStandardNodeMaterial, x: number, y: number, z: number, w: number, h: number, d: number) {
    const mesh = new Mesh(cube, mat);
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }
  block(timber, 0, 1.5, 0, 5, 3, 3);
  block(spruce, 0, 1.2, 1.51, 5, 2.4, 0.12);
  block(red, 0, 1, 1.6, 0.86, 2, 0.12);
  block(window, 0, 1.45, 1.68, 0.56, 0.77, 0.05);
  for (const side of [-1, 1]) {
    block(window, side * 1.47, 1.23, 1.63, 1.65, 1.42, 0.1);
    block(spruce, side * 1.47, 1.23, 1.7, 0.06, 1.44, 0.08);
    block(snow, side * 1.47, 0.5, 1.76, 1.83, 0.11, 0.32);
    block(spruce, 0, 3.48, side * 0.87, 5.5, 0.22, 2.2).rotation.x = side * 0.51;
    block(snow, 0, 3.65, side * 0.87, 5.56, 0.21, 2.25).rotation.x = side * 0.51;
  }
  const lamps = new InstancedMesh(new SphereGeometry(0.055, 8, 6), bulb, 17);
  const dummy = new Object3D();
  for (let i = -8; i <= 8; i++) {
    block(i % 2 ? cream : red, i * 0.3, 2.38, 1.96, 0.301, 0.11, 1).rotation.x = 0.32;
    dummy.position.set(i * 0.3, 2.16, 2.44);
    dummy.updateMatrix();
    lamps.setMatrixAt(i + 8, dummy.matrix);
  }
  const spill = new PointLight('#ffb055', 9, 5, 2);
  spill.position.set(0, 1.65, 2.55);
  group.add(lamps, spill);
  const wreath = new Mesh(new TorusGeometry(0.31, 0.09, 8, 28), spruce);
  wreath.position.set(0, 1.41, 1.79);
  group.add(wreath);
  block(red, 0, 1.69, 1.88, 0.29, 0.14, 0.09);
  return group;
}
