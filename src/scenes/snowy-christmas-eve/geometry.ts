import {
  CatmullRomCurve3, BufferGeometry, DoubleSide, Float32BufferAttribute,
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
import { lanes, trailLights } from './village';
import { vec2, color, mix, mx_noise_float, positionWorld } from 'three/tsl';
import { makeFirSpray, mulberry32 } from './textures';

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
  const mask = smooth(39, 54, distance);
  if (Math.hypot(x - 24, z - 3) < 9) return 0;
  return ((valueNoise(x * 0.09, z * 0.09) - 0.5) * 3.2 + (valueNoise(x * 0.6, z * 0.6) - 0.5) * 0.1) * mask;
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
  const ring = p.length().sub(10).abs().add(edge).smoothstep(4.6, 5.2).oneMinus();
  const street = p.x.abs().add(edge).smoothstep(2.8, 3.1).oneMinus()
    .mul(p.y.smoothstep(3.8, 4.4)).mul(p.y.smoothstep(32, 36).oneMinus());
  const compact = mix(color('#8496ac'), color('#b9c9df'), drift);
  let path = ring.max(street);
  for (const [x, z, endX, endZ] of lanes) {
    const offset = p.sub(vec2(x, z));
    const delta = vec2(endX - x, endZ - z);
    const t = offset.dot(delta).div(delta.dot(delta)).clamp(0, 1);
    const dist = offset.sub(delta.mul(t)).length();
    path = path.max(dist.add(edge).smoothstep(1.6, 1.95).oneMinus());
  }

  // Staggered paving under patchy snow, with two bands of contrasting setts.
  const row = p.y.mul(2.8);
  const col = p.x.mul(1.55).add(row.floor().mul(0.5));
  const joint = col.fract().sub(0.5).abs().max(row.fract().sub(0.5).abs()).smoothstep(0.44, 0.5);
  const border = p.length().sub(10).abs().sub(4.25).abs().smoothstep(0.12, 0.17).oneMinus();
  const stone = compact.mul(joint.mul(-0.29).add(0.87)).mul(border.mul(-0.48).add(1));
  const paving = mix(base.add(glint), stone, path.mul(drift.smoothstep(0.57, 0.88).oneMinus()));
  // Packed snow and a staggered line of footprints beyond the north street.
  const foot = p.y.mul(1.55);
  const x = p.x.sub(foot.floor().mod(2).add(2).mod(2).sub(0.5).mul(0.21)).add(p.y.mul(0.47).sin().mul(0.49));
  const boot = vec2(x.mul(12), foot.fract().sub(0.5).mul(4.6)).length().smoothstep(0.58, 1).oneMinus();
  const trail = base.mul(path.mul(-0.16).add(1)).mul(boot.mul(path).mul(-0.36).add(1));
  material.colorNode = mix(trail, paving, p.y.smoothstep(-34, -32));
  let pools = p.sub(vec2(...trailLights[0])).length().mul(-1.43).exp();
  for (const light of trailLights.slice(1)) {
    pools = pools.add(p.sub(vec2(...light)).length().mul(-1.43).exp());
  }
  material.emissiveNode = color('#ffb05c').mul(pools).mul(1.55);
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
    const cap = new Mesh(bough(r * 0.59, h * 0.59, i), snow);
    cap.position.y = y0 + h - h * 0.295 + 0.065;
    group.add(cap);
  }

  // Tapered sprays surround a solid core. A separate seed keeps the forest layout stable.
  const pick = mulberry32(122501);
  const sprays = new InstancedMesh(new ConeGeometry(1, 1, 5),
    new MeshStandardNodeMaterial({ roughness: 0.87 }), 3600);
  const twig = new Object3D();
  const up = new Vector3(0, 1, 0);
  const tint = new Color();
  for (let i = 0; i < sprays.count; i++) {
    const level = Math.floor(i / 6);
    const t = 1 - Math.sqrt(1 - (level + 0.5) / 600);
    const a = level * 2.39996;
    const length = 0.27 + 0.34 * (1 - t);
    const r = (2.31 * (1 - t) + 0.14) * (0.88 + 0.07 * Math.sin(level * 18));
    const y = 1.01 + t * 5.97;
    const b = a + (pick() - 0.5) * 1.7;
    twig.position.set(r * Math.cos(a), y, r * Math.sin(a));
    const direction = new Vector3(Math.cos(b), pick() - 0.64 + t * 0.6, Math.sin(b)).normalize();
    twig.position.addScaledVector(direction, length * 0.29);
    twig.quaternion.setFromUnitVectors(up, direction);
    twig.scale.set(length * 0.135, length * (0.65 + pick() * 0.51), length * 0.18);
    twig.updateMatrix();
    sprays.setMatrixAt(i, twig.matrix);
    tint.set(i % 6 === 0 && direction.y > 0.17 ? '#b9cace' : pick() > 0.4 ? '#185339' : '#346849');
    sprays.setColorAt(i, tint.multiplyScalar(0.55 + pick() * 0.8));
  }
  group.add(sprays);

  // Golden garland, spiralling up the cone silhouette.
  const points: Vector3[] = [];
  for (let i = 0; i <= 420; i++) {
    const t = i / 420;
    const angle = t * 5.2 * Math.PI * 2;
    const r = (2.35 * (1 - t) + 0.22) * 1.03;
    points.push(new Vector3(Math.cos(angle) * r, 0.95 + t * 5.9, Math.sin(angle) * r));
  }
  const garland = new Mesh(new TubeGeometry(new CatmullRomCurve3(points), 420, 0.016, 6, false), gold);
  group.add(garland);

  // Baubles: ruby, champagne gold, warm copper.
  const baubleGeometry = new SphereGeometry(0.119, 12, 10);
  const baubleMaterials = [
    gold,
    new MeshStandardNodeMaterial({ color: new Color('#b03040'), metalness: 0.45, roughness: 0.25, emissive: new Color('#400a12'), emissiveIntensity: 0.4 }),
    new MeshStandardNodeMaterial({ color: new Color('#cf8142'), metalness: 0.65, roughness: 0.22, emissive: new Color('#56200b'), emissiveIntensity: 0.4 }),
  ];
  const ornament = new Object3D();
  const balls = baubleMaterials.map(material => new InstancedMesh(baubleGeometry, material, 14));
  group.add(...balls);
  for (let i = 0; i < 42; i++) {
    const t = rand(0.035, 0.92);
    const angle = rand(0, Math.PI * 2);
    const r = (2.39 * (1 - t) + 0.21) * rand(1, 1.065);
    ornament.position.set(Math.cos(angle) * r, 1 + t * 5.85, Math.sin(angle) * r);
    ornament.updateMatrix();
    balls[i % 3].setMatrixAt(Math.floor(i / 3), ornament.matrix);
  }

  // Folded velvet bows placed in staggered rows around the outer boughs.
  const velvet = new MeshStandardNodeMaterial({ color: '#bb1327', roughness: 0.71, emissive: '#430812' });
  const loops = new InstancedMesh(new SphereGeometry(1, 10, 6), velvet, 54);
  const tails = new InstancedMesh(new BoxGeometry(), velvet, 36);
  const bowRoot = new Object3D();
  bowRoot.add(ornament);
  for (let i = 0; i < 18; i++) {
    const t = 0.07 + (i % 6) * 0.146;
    const angle = i * 2.4 + Math.floor(i / 6) * 0.28;
    const radius = (2.34 * (1 - t) + 0.28) * 1.06;
    bowRoot.position.set(Math.sin(angle) * radius, 1.04 + t * 5.94, Math.cos(angle) * radius);
    bowRoot.rotation.set(0, angle, 0.17 * Math.sin(i));
    bowRoot.scale.setScalar(1.16 - 0.37 * t);
    bowRoot.updateMatrixWorld();
    for (let j = 0; j < 3; j++) {
      const side = j - 1;
      ornament.position.set(side * 0.124, side ? 0.04 : 0, side ? 0 : 0.046);
      ornament.rotation.z = side * 0.36;
      ornament.scale.set(side ? 0.135 : 0.062, side ? 0.09 : 0.056, 0.05);
      ornament.updateMatrixWorld();
      loops.setMatrixAt(i * 3 + j, ornament.matrixWorld);
      if (side) {
        ornament.position.set(side * 0.065, -0.11, 0);
        ornament.scale.set(0.085, 0.24, 0.024);
        ornament.updateMatrixWorld();
        tails.setMatrixAt(i * 2 + (side > 0 ? 1 : 0), ornament.matrixWorld);
      }
    }
  }
  bowRoot.remove(ornament);
  ornament.rotation.set(0, 0, 0);
  group.add(loops, tails);

  // Fairy lights: HDR colors so the bloom pass picks them up, not the snow.
  const bulbs: { batch: InstancedMesh; index: number; position: Vector3 }[] = [];
  const bulbGeometry = new SphereGeometry(0.032, 6, 4);
  const warmBulb = new MeshBasicNodeMaterial();
  warmBulb.colorNode = color('#ffce79').mul(5.2);
  const coolBulb = new MeshBasicNodeMaterial();
  coolBulb.colorNode = color('#fff3cd').mul(4);
  const count = 420;
  const coolCount = Math.ceil(count / 6);
  const warm = new InstancedMesh(bulbGeometry, warmBulb, count - coolCount);
  const cool = new InstancedMesh(bulbGeometry, coolBulb, coolCount);
  group.add(warm, cool);
  let w = 0, c = 0;
  for (let i = 0; i < count; i++) {
    const t = i < 130 ? rand(0.04, 0.97) : pick() * 0.94 + 0.03;
    const angle = (i < 130 ? rand(0, Math.PI * 2) : pick() * Math.PI * 2);
    const r = (2.34 * (1 - t) + 0.21) * (0.985 + pick() * 0.103);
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

  return { group, star, setWave, lights: bulbs.map(bulb => bulb.position) };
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
  windowMaterial.color = new Color(1.03, 0.87, 0.65);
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
  const door = new Mesh(new BoxGeometry(0.89, 1.95, 0.08), darkWood);
  door.position.set(0, 0.975, 1.72);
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

  const porchLight = new PointLight('#ffb46a', 7, 6, 2);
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
  bow.position.set(-size * 0.135, size * 0.24, size / 2);
  bow.scale.y = 0.52;
  bow.rotation.z = -0.4;
  const other = bow.clone();
  other.position.x *= -1;
  other.rotation.z = 0.4;
  hinge.add(lid, bow, other);
  group.add(hinge);
  return { group, hinge };
}

/* ————— Forest edge, snow-laden spruce and alpine ridges ————— */

// Build one reusable crown per distance band. Each bough has a dark underside,
// a raised spine and a broken upper snow shelf. Vertex colours keep the tree
// in one draw, including the exposed bark.
function spruceGeometry(detail: number) {
  const random = mulberry32(797 + detail);
  const positions: number[] = [], colors: number[] = [], needles: number[] = [], uvs: number[] = [];
  const c = new Color();
  function tri(a: Vector3, b: Vector3, d: Vector3, hex: string, brightness: number) {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, d.x, d.y, d.z);
    c.set(hex).multiplyScalar(brightness);
    for (let i = 0; i < 3; i++) colors.push(c.r, c.g, c.b);
  }
  const radial = (a: number, r: number, y: number) => new Vector3(Math.sin(a) * r, y, Math.cos(a) * r);
  for (let i = 0; i < 7; i++) {
    const a = i * Math.PI * 2 / 7, b = a + Math.PI * 2 / 7;
    tri(radial(a, 0.21, -0.3), radial(b, 0.21, -0.3), radial(0, 0, 9.8), '#533a2a', 0.9);
  }
  const layers = [7, 9, 14][detail];
  for (let i = 0; i < layers; i++) {
    const t = i / layers, y = 1.25 + t * 8.7;
    const arms = [6, 8, 11][detail] - Math.floor(t * 3);
    const radius = (2.12 - 1.86 * t) * (0.93 + random() * 0.18);
    const start = i * 2.4;
    for (let j = 0; j < arms; j++) {
      const a = start + j * 2 * Math.PI / arms;
      const r = radius * (0.78 + random() * 0.35);
      const h = y + random() * 0.46;
      const drop = (0.08 + random() * 0.32) * r;
      const reach = 3.55 / arms;
      const point = (u: number, lateral: number, up: number) =>
        radial(a, r * u, h - drop * u + up).add(radial(a + Math.PI / 2, lateral * r * reach, 0));
      const top = point(0, 0, Math.min(10.2 - h, 11 / layers + 0.53));
      const tip = point(1, 0, 0.02);
      const mid = point(0.61, 0, 0.32);
      const light = 0.6 + random() * 0.45;
      const snow = random() > (detail === 0 ? 0.3 : 0.19);
      for (const side of [-1, 1]) {
        const edge = point(0.7, side * 0.91, -0.09);
        const shoulder = point(0.65, side * 0.54, 0.18);
        if (!detail) {
          tri(top, tip, edge, '#18393e', light);
          if (snow) tri(shoulder, point(1.02, 0, 0.06), point(0.7, side * 0.86, 0.02), '#97b4c5', light);
          continue;
        }
        tri(top, edge, tip, '#103434', light);
        tri(top, shoulder, mid, snow ? '#d0e2f5' : '#225349', light);
        tri(mid, shoulder, point(0.96, 0, 0.1), snow ? '#e7f3ff' : '#214239', light);
        if (snow) {
          // Overhanging snow is also visible when looking up from the path.
          const lip = point(1.04, side * 0.12, -0.01);
          const flank = point(0.8, side * 0.76, 0.015);
          const rim = point(0.92, side * 0.48, -0.025 - random() * 0.14);
          tri(shoulder, flank, lip, '#d2e7f9', light);
          tri(flank, rim, lip, '#adc6dc', light);
          tri(shoulder, mid, lip, '#e1f2ff', light);
        }
        if (detail === 2) {
          const left = point(0.29, side * 0.04, 0.44);
          const right = point(0.43, side * 0.94, 0.28);
          const outer = point(1.13, side * 0.83, -0.31 * r);
          const inner = point(1.04, -side * 0.09, -0.23 * r);
          for (const p of [left, right, outer, left, outer, inner]) needles.push(p.x, p.y, p.z);
          uvs.push(0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0);
        }
      }
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const fronds = new BufferGeometry();
  if (detail === 2) {
    fronds.setAttribute('position', new Float32BufferAttribute(needles, 3));
    fronds.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
    fronds.computeVertexNormals();
  }
  return { geo, fronds };
}

export function buildForest() {
  const group = new Group();
  const random = mulberry32(752);
  const material = new MeshStandardNodeMaterial({ vertexColors: true, side: DoubleSide, roughness: 0.98, emissive: '#07131b' });
  const dummy = new Object3D();
  const bands: [number, number][][] = [[], [], []];
  // Near trees occupy gaps beside the houses, around the water and along the path.
  bands[2].push([-14.9, -13], [-8.35, -15.7], [-2.5, -19], [2.15, -16.5], [22, -7], [26, -9],
    [30, -5], [31, 10], [26, 13], [20, 11.5], [-15, 15], [14, 18], [-26, 16]);
  for (let i = 0; i < 11; i++) {
    for (const side of [-1, 1]) bands[2].push([side * (3.75 + random() * 3.4), -36 - i * 3.66 + random()]);
  }
  for (let i = 0; i < 580; i++) {
    const a = random() * Math.PI * 2, r = 39 + random() * 38;
    const x = Math.sin(a) * r, z = Math.cos(a) * r;
    if ((z > 0 && Math.abs(x) < 10) || (z < -32 && Math.abs(x) < 8) ||
        (Math.abs(z) < 35 && Math.abs(x) < 37)) continue;
    const nearTrail = z < -34 && z > -64 && Math.abs(x) < 15;
    bands[nearTrail ? 2 : r < 51 ? 1 : 0].push([x, z]);
  }
  for (let i = 0; i < 24; i++) {
    bands[i < 8 ? 2 : 1].push([(random() - 0.5) * 23, -64 - random() * 12]);
  }
  const spray = new MeshStandardNodeMaterial({ map: makeFirSpray(), alphaTest: 0.32, side: DoubleSide, roughness: 1 });
  const fine = new Group();
  group.add(fine);
  bands.forEach((points, detail) => {
    const { geo, fronds } = spruceGeometry(detail);
    // Bounding spheres of whole rings contain the camera. Partition them into
    // sectors so the renderer can reject the forest behind the viewer.
    const sectors: typeof points[] = Array.from({ length: 8 }, () => []);
    for (const p of points) {
      const sector = Math.floor(Math.atan2(p[0], p[1]) * 4 / Math.PI + 8) % 8;
      sectors[sector].push(p);
    }
    for (const sector of sectors) {
      if (!sector.length) continue;
      const trees = new InstancedMesh(geo, material, sector.length);
      const tips = detail === 2 ? new InstancedMesh(fronds, spray, sector.length) : null;
      sector.forEach(([x, z], index) => {
        const s = detail === 2 && z > -35 ? 0.4 + random() * 0.28 : 0.55 + random() * 0.92;
        const width = s * (0.71 + random() * 0.43);
        dummy.position.set(x, heightAt(x, z) - 0.08, z);
        dummy.rotation.set((random() - 0.5) * 0.09, random() * 6.28, (random() - 0.5) * 0.08);
        dummy.scale.set(width, s, width);
        dummy.updateMatrix();
        trees.setMatrixAt(index, dummy.matrix);
        tips?.setMatrixAt(index, dummy.matrix);
        trees.setColorAt(index, new Color().setScalar(0.78 + random() * 0.34));
      });
      trees.castShadow = trees.receiveShadow = detail === 2;
      group.add(trees);
      if (tips) fine.add(tips);
    }
  });
  return { group, fine };
}

export function buildMountains() {
  const group = new Group();
  for (let layer = 0; layer < 2; layer++) {
    const segments = 448, rows = 10;
    const geo = new PlaneGeometry(1, 1, segments, rows);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const a = (i % (segments + 1)) / segments * Math.PI * 2;
      const t = Math.floor(i / (segments + 1)) / rows;
      const u = Math.cos(a), v = Math.sin(a);
      const noise = (f: number, drift: number) => valueNoise(50 + u * f + layer * 38, 50 + v * f + drift);
      const ridge = 3 + layer * 6 + 9 * noise(5, 0) + 6 * noise(17, 0) + 4 * noise(48, 0);
      const radius = 63 + layer * 16 + (1 - t) * 43 + 8 * noise(9, t);
      const height = (1 - t) * ridge + (noise(32, 3 * t) - 0.5) * 5 - t * 6;
      pos.setXYZ(i, u * radius, height, v * radius);
    }
    const faces = geo.toNonIndexed();
    geo.dispose();
    faces.computeVertexNormals();
    const tint = new Color(), ice = new Color('#a9ccee'), rgb = [];
    for (let i = 0; i < faces.attributes.position.count; i++) {
      const slope = Math.abs(faces.attributes.normal.getY(i));
      const snow = smooth(0.42, 0.84, slope) * smooth(4, 17, faces.attributes.position.getY(i));
      tint.set('#152643').lerp(ice, snow * 0.53);
      rgb.push(tint.r, tint.g, tint.b);
    }
    faces.setAttribute('color', new Float32BufferAttribute(rgb, 3));
    group.add(new Mesh(faces, new MeshBasicNodeMaterial({ side: DoubleSide, vertexColors: true })));
  }
  return group;
}

/** Snow banks break at the street and the two shopfront approaches. */
export function buildPath() {
  const group = new Group();
  const snow = new MeshStandardNodeMaterial({ color: '#dae6f4', roughness: 1 });
  const drifts = [];
  for (let i = 0; i < 112; i++) {
    if (i >= 67 && i <= 69) continue;
    const a = i * Math.PI / 56;
    if (Math.abs(Math.cos(a)) > 0.94 || Math.abs(Math.cos(a) - 0.31) < 0.18 || (Math.sin(a) < 0 && Math.abs(Math.cos(a)) < 0.17) || Math.abs(Math.cos(a) + 0.48) < 0.24) continue;
    const x = 15.6 * Math.sin(a), z = 15.6 * Math.cos(a);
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
