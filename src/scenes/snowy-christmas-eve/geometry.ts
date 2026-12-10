import {
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  BoxGeometry,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  Mesh,  MeshStandardNodeMaterial,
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
import { color, mix, mx_noise_float, positionWorld } from 'three/tsl';
import { mulberry32 } from './textures';

const rng = mulberry32(20261225);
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
  const mask = smooth(10, 28, distance);
  return (valueNoise(x * 0.09, z * 0.09) - 0.5) * 3.2 * mask + (valueNoise(x * 0.6, z * 0.6) - 0.5) * 0.1;
}

function snowMaterial() {
  const material = new MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 });
  const drift = mx_noise_float(positionWorld.mul(0.35)).mul(0.5).add(0.5);
  const base = mix(color('#c7d6e8'), color('#eef4fc'), drift);
  // Sparse glints on the snow; clamp keeps pow() away from negative bases.
  const glint = mx_noise_float(positionWorld.mul(140)).clamp(0, 1).pow(24).mul(0.85);
  material.colorNode = base.add(glint);
  return material;
}

export function buildTerrain() {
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

  for (let i = 0; i < 7; i++) {
    const y0 = 0.9 + i * 0.78;
    const h = 2.0 - i * 0.16;
    const r = 2.35 - i * 0.3;
    const tier = new Mesh(new ConeGeometry(r, h, 12), green);
    tier.position.y = y0 + h / 2;
    tier.castShadow = true;
    group.add(tier);
    const cap = new Mesh(new ConeGeometry(r * 0.47, h * 0.47, 12), snow);
    cap.position.y = y0 + h - h * 0.235 + 0.03;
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
  for (let i = 0; i < 42; i++) {
    const t = rand(0.06, 0.94);
    const angle = rand(0, Math.PI * 2);
    const r = (2.3 * (1 - t) + 0.2) * rand(0.98, 1.06);
    const ball = new Mesh(baubleGeometry, baubleMaterials[i % 3]);
    ball.position.set(Math.cos(angle) * r, 1.0 + t * 5.85, Math.sin(angle) * r);
    group.add(ball);
  }

  // Fairy lights: HDR colors so the bloom pass picks them up, not the snow.
  const bulbGeometry = new SphereGeometry(0.035, 8, 6);
  const warmBulb = new MeshBasicNodeMaterial();
  warmBulb.colorNode = color('#ffd9a0').mul(2.6);
  const coolBulb = new MeshBasicNodeMaterial();
  coolBulb.colorNode = color('#bfe3ff').mul(2.1);
  for (let i = 0; i < 70; i++) {
    const t = rand(0.04, 0.97);
    const angle = rand(0, Math.PI * 2);
    const r = (2.32 * (1 - t) + 0.2) * 1.04;
    const bulb = new Mesh(bulbGeometry, i % 3 === 0 ? coolBulb : warmBulb);
    bulb.position.set(Math.cos(angle) * r, 0.95 + t * 5.9, Math.sin(angle) * r);
    group.add(bulb);
  }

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

  return { group, star };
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
    slab.rotation.x = -side * pitch;
    slab.castShadow = true;
    group.add(slab);
    const snowSlab = new Mesh(new BoxGeometry(4.95, 0.1, 2.2), snowMat);
    snowSlab.position.set(0, 3.47, side * 0.85);
    snowSlab.rotation.x = -side * pitch;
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
  }
  const door = new Mesh(new BoxGeometry(0.82, 1.55, 0.08), darkWood);
  door.position.set(0, 0.78, 1.72);
  group.add(door);
  const knob = new Mesh(new SphereGeometry(0.04, 8, 6), new MeshStandardNodeMaterial({ color: new Color('#d8b27c'), metalness: 0.8, roughness: 0.3 }));
  knob.position.set(0.26, 0.85, 1.78);
  group.add(knob);

  const porchLight = new PointLight('#ffb46a', 18, 11, 2);
  porchLight.position.set(0, 2.0, 2.3);
  group.add(porchLight);

  return { group, chimneyLocal: new Vector3(1.2, 4.55, -0.6) };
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
  bow.position.y = size * 0.76;
  bow.rotation.x = Math.PI / 2;
  group.add(bow);
  return group;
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
    new ConeGeometry(0.55, 1.0, 8).translate(0, 2.25, 0),
    new ConeGeometry(0.42, 0.85, 8).translate(0, 3.5, 0),
    new ConeGeometry(0.28, 0.7, 8).translate(0, 4.5, 0),
  ]);
  const count = 34;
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
    dummy.position.set(x, heightAt(x, z) - 0.05, z);
    dummy.rotation.set(0, rand(0, Math.PI * 2), 0);
    dummy.scale.setScalar(rand(0.9, 2.3));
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

/** Trampled-snow footsteps leading to the tree. */
export function buildPath() {
  const group = new Group();
  const material = new MeshStandardNodeMaterial({ color: new Color('#aebfd4'), roughness: 1 });
  for (let i = 0; i < 7; i++) {
    const z = 2.5 + i * 1.7;
    const x = (i % 2 === 0 ? -1 : 1) * 0.35;
    const print = new Mesh(new CircleGeometry(0.8, 20), material);
    print.rotation.x = -Math.PI / 2;
    print.scale.set(0.75, 1, 1.15);
    print.position.set(x, heightAt(x, z) + 0.02, z);
    group.add(print);
  }
  return group;
}
