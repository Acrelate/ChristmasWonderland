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
import { color, mix, mx_noise_float, positionWorld, texture, uv } from 'three/tsl';
import { mulberry32 } from './textures';
import { glazing, type Surfaces } from './surfaces';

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

/* ————— The Christmas tree ————— */

// A bent, folded shoot. The stem grows along +Z, and both sides drop below
// the spine. Reuse the geometry for branches facing out, sideways and up.
function buildBoughs(fir: Texture) {
  const geo = new PlaneGeometry(1, 1, 2, 3);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = 0.5 - pos.getY(i);
    pos.setXYZ(i, x, 0.16 * z * z - 0.21 * z - x * x * 0.52, z);
  }
  geo.computeVertexNormals();
  const mat = new MeshStandardNodeMaterial({ map: fir, alphaTest: 0.44, side: DoubleSide, roughness: 0.84 });
  const halo = mx_noise_float(positionWorld.mul(2.8)).add(0.2).max(0).pow(3);
  mat.emissiveNode = texture(fir, uv()).rgb.mul(color('#ffb643')).mul(halo.mul(1.3).add(0.025));
  const rng = mulberry32(50394);
  const temp = new Object3D();
  const layers = 30, arms = 14, forks = 5;
  const fronds = new InstancedMesh(geo, mat, layers * arms * forks);
  const tint = new Color();
  let index = 0;
  for (let i = 0; i < layers; i++) {
    const t = i / layers;
    const y = 1.16 + t * 5.79, r = 2.48 * (1 - t) + 0.15;
    for (let j = 0; j < arms; j++) {
      const a = i * 2.4 + (j + rng() * 0.55) * Math.PI * 2 / arms;
      const reach = r * (0.86 + rng() * 0.23);
      const rise = 0.19 - 0.25 * t + rng() * 0.18;
      for (let k = 0; k < forks; k++) {
        const at = k ? 0.25 + rng() * 0.49 : 0;
        const length = (1 - at) * reach + (k ? 0.17 : 0);
        const angle = k ? (k % 2 ? -1 : 1) * (0.22 + rng() * 0.64) : 0;
        temp.position.set(Math.sin(a) * at * reach, y - rise * at * reach + rng() * 0.12, Math.cos(a) * at * reach);
        temp.rotation.set(rise - rng() * 0.48 - t * t * 0.45, a + angle, (rng() - 0.5) * 1.87, 'YXZ');
        temp.scale.set(Math.min(0.81, length * 0.66), length * 0.67, length);
        temp.updateMatrix();
        fronds.setMatrixAt(index, temp.matrix);
        tint.set(k ? '#adc6b3' : '#405c51').multiplyScalar(0.56 + rng() * 0.67);
        fronds.setColorAt(index++, tint);
      }
    }
  }
  fronds.castShadow = fronds.receiveShadow = true;
  // Ignore the empty regions of the cutouts during gift picking.
  fronds.raycast = () => {};
  return fronds;
}

export function buildChristmasTree(fir: Texture) {
  rng = mulberry32(20261225);
  const group = new Group();
  const gold = new MeshStandardNodeMaterial({
    color: new Color('#d8b27c'),
    metalness: 0.84,
    roughness: 0.16,
    emissive: new Color('#8a6428'),
    emissiveIntensity: 0.35,
  });

  const trunk = new Mesh(new CylinderGeometry(0.16, 0.24, 6.85, 16), new MeshStandardNodeMaterial({ color: new Color('#3a2a1c'), roughness: 1 }));
  trunk.position.y = 3.425;
  trunk.castShadow = true;
  group.add(trunk);

  const pick = mulberry32(122501);
  group.add(buildBoughs(fir));

  // Golden garland, spiralling up the cone silhouette.
  const points: Vector3[] = [];
  for (let i = 0; i <= 420; i++) {
    const t = i / 420;
    const angle = t * 5.2 * Math.PI * 2;
    const r = (2.35 * (1 - t) + 0.22) * 1.03;
    points.push(new Vector3(Math.cos(angle) * r, 1.08 + t * 5.9 + 0.112 * Math.sin(angle * 7), Math.sin(angle) * r));
  }
  const garland = new Mesh(new TubeGeometry(new CatmullRomCurve3(points), 420, 0.008, 5, false), gold);
  group.add(garland);

  // Baubles: ruby, champagne gold, warm copper.
  const baubleGeometry = new SphereGeometry(0.12, 16, 12);
  const baubleMaterials = [
    gold,
    new MeshStandardNodeMaterial({ color: new Color('#b03040'), metalness: 0.61, roughness: 0.14, emissive: new Color('#400a12'), emissiveIntensity: 0.4 }),
    new MeshStandardNodeMaterial({ color: new Color('#cf8142'), metalness: 0.77, roughness: 0.16, emissive: new Color('#56200b'), emissiveIntensity: 0.4 }),
  ];
  const ornament = new Object3D();
  const balls = baubleMaterials.map(material => new InstancedMesh(baubleGeometry, material, 34));
  const caps = new InstancedMesh(new CylinderGeometry(0.031, 0.046, 0.054, 8), gold, 102);
  group.add(...balls, caps);
  for (let i = 0; i < caps.count; i++) {
    const t = rand(0.035, 0.92);
    const angle = rand(0, Math.PI * 2);
    const r = (2.39 * (1 - t) + 0.21) * rand(1, 1.065);
    ornament.position.set(Math.cos(angle) * r, 1 + t * 5.85, Math.sin(angle) * r);
    const size = rand(0.64, 1.18);
    ornament.scale.setScalar(size);
    ornament.updateMatrix();
    balls[i % 3].setMatrixAt(Math.floor(i / 3), ornament.matrix);
    ornament.position.y += 0.129 * size;
    ornament.updateMatrix();
    caps.setMatrixAt(i, ornament.matrix);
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
    bowRoot.scale.setScalar(0.84 - 0.23 * t);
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
  const bulbGeometry = new SphereGeometry(0.019, 6, 4);
  const warmBulb = new MeshBasicNodeMaterial();
  warmBulb.colorNode = color('#ffb04d').mul(10);
  const coolBulb = new MeshBasicNodeMaterial();
  coolBulb.colorNode = color('#ffebae').mul(7);
  const count = 1100;
  const coolCount = Math.ceil(count / 6);
  const warm = new InstancedMesh(bulbGeometry, warmBulb, count - coolCount);
  const cool = new InstancedMesh(bulbGeometry, coolBulb, coolCount);
  group.add(warm, cool);
  let w = 0, c = 0;
  for (let i = 0; i < count; i++) {
    const t = i < 250 ? rand(0.04, 0.97) : 0.993 - Math.pow(pick(), 0.65) * 0.99;
    const angle = (i < 250 ? rand(0, Math.PI * 2) : pick() * Math.PI * 2);
    const r = (2.38 * (1 - t) + 0.21) * (0.96 + pick() * 0.143);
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
  const starLight = new PointLight('#ffd9a0', 60, 26, 2);
  starLight.position.set(0, 7.4, 0);
  group.add(starLight);

  return { group, star, setWave, lights: bulbs.map(bulb => bulb.position) };
}

/* ————— Lantern-lit cabin ————— */

export function buildCabin(maps: Surfaces) {
  const group = new Group();
  const timber = new MeshStandardNodeMaterial({ map: maps.planks.diffuse ?? maps.wood, normalMap: maps.planks.normal ?? maps.woodNormal, roughness: 0.85 });
  const darkWood = new MeshStandardNodeMaterial({ color: new Color('#2c1e12'), roughness: 0.9 });
  const roofMat = new MeshStandardNodeMaterial({ map: maps.tiles.diffuse, normalMap: maps.tiles.normal, color: '#acb9cd', roughness: 0.76 });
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
    const snowSlab = new Mesh(new BoxGeometry(4.95, 0.16, 2.2, 20, 1, 7), snowMat);
    const crest = snowSlab.geometry.attributes.position;
    for (let j = 0; j < crest.count; j++) {
      crest.setY(j, crest.getY(j) + (valueNoise(crest.getX(j) * 3, crest.getZ(j) * 4) - 0.5) * 0.12);
    }
    snowSlab.geometry.computeVertexNormals();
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
  const windowMaterial = glazing(maps, 'cabin');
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

  const porchLight = new PointLight('#ffb46a', 24, 11, 2);
  porchLight.position.set(0, 2.0, 2.3);
  group.add(porchLight);

  return { group, windowMaterial, chimneyLocal: new Vector3(1.2, 4.55, -0.6) };
}

/* ————— Path lanterns ————— */

export function buildLantern(shadows: boolean, iron: boolean) {
  const group = new Group();
  if (!iron) {
    const metal = new MeshStandardNodeMaterial({ color: new Color('#3a3230'), metalness: 0.6, roughness: 0.5 });
    const post = new Mesh(new CylinderGeometry(0.05, 0.08, 1.5, 8), metal);
    post.position.y = 0.75;
    post.castShadow = true;
    group.add(post);
    const housing = new MeshBasicNodeMaterial();
    const hot = uv().sub(0.5).length().smoothstep(0.09, 0.69).oneMinus();
    housing.colorNode = mix(color('#fd8f22'), color('#ffe9ab').mul(3.4), hot);
    const glass = new Mesh(new BoxGeometry(0.3, 0.36, 0.3), housing);
    glass.position.y = 1.6;
    group.add(glass);
    const trim = [
      new BoxGeometry(0.39, 0.052, 0.39).translate(0, 1.4, 0),
      new BoxGeometry(0.41, 0.042, 0.41).translate(0, 1.79, 0),
      new CylinderGeometry(0.095, 0.16, 0.36, 12).translate(0, 0.25, 0),
      new CylinderGeometry(0.16, 0.062, 0.17, 12).translate(0, 1.29, 0),
      new SphereGeometry(0.054, 10, 8).translate(0, 2.08, 0),
    ];
    for (const x of [-0.152, 0.152]) for (const z of [-0.152, 0.152])
      trim.push(new BoxGeometry(0.032, 0.39, 0.032).translate(x, 1.6, z));
    group.add(new Mesh(mergeGeometries(trim), metal));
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
  }
  // A real street lamp: 30 cd. The shadow is rendered once, since the scene
  // around a lantern is fixed. WebGL2 keeps its texture budget for surfaces.
  const light = new PointLight('#ffb66c', 30, 13, 2);
  light.position.y = iron ? 3.26 * 0.83 : 1.6;
  light.castShadow = shadows;
  light.shadow.mapSize.set(512, 512);
  light.shadow.camera.near = 0.25;
  light.shadow.camera.far = 15;
  light.shadow.bias = -0.006;
  light.shadow.normalBias = 0.04;
  light.shadow.autoUpdate = false;
  light.shadow.needsUpdate = true;
  group.add(light);
  return { group, light };
}

/* ————— Gifts under the tree ————— */

export function buildGift(size: number, tint: string) {
  const group = new Group();
  const paper = new MeshStandardNodeMaterial({ color: new Color(tint), roughness: 0.5, metalness: 0.12 });
  const motif = uv().mul(9).fract().sub(0.5);
  const foil = motif.x.abs().add(motif.y.abs()).sub(0.27).abs().smoothstep(0.009, 0.041).oneMinus();
  paper.colorNode = mix(color(tint), color('#f8ca82'), foil.mul(0.58));
  paper.roughnessNode = foil.mul(-0.24).add(0.47);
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
  const cross = new Mesh(mergeGeometries([
    new BoxGeometry(size * 1.094, size * 0.167, size * 0.14),
    new BoxGeometry(size * 0.14, size * 0.168, size * 1.094),
  ]), ribbon);
  cross.position.copy(lid.position);
  hinge.add(lid, bow, other, cross);
  group.add(hinge);
  return { group, hinge };
}

/* ————— Forest edge, snow-laden spruce and alpine ridges ————— */

// Drooping whorls of boughs. A convex cross section catches moonlight
// along the spine, with deeper shadows where the branches meet the trunk.
function spruceGeometry(detail: number) {
  const random = mulberry32(797 + detail);
  const positions: number[] = [], colors: number[] = [], uvs: number[] = [], indices: number[] = [];
  const layers = [8, 12, 20][detail];
  const samples = detail < 2 ? 1 : 2;
  const tint = new Color();
  for (let i = 0; i < layers; i++) {
    const t = i / layers;
    const arms = [5, 7, 9][detail] - Math.floor(t * 3);
    const radius = (2.45 - 2.2 * t) * (0.88 + random() * 0.2);
    for (let j = 0; j < arms; j++) {
      const a = i * 2.4 + (j + random() * 0.5) * 2 * Math.PI / arms;
      const r = radius * (0.79 + random() * 0.4);
      const h = 2.33 + t * 7.87 + random() * 0.37;
      const drop = (0.42 + random() * 0.32) * r + 0.35;
      const tilt = (random() - 0.5) * 0.52;
      const width = r * (detail ? 0.63 : 0.85);
      const light = 0.68 + random() * 0.47;
      for (let v = 0; v <= samples; v++) {
        const u = v / samples;
        for (let k = -1; k <= 1; k++) {
          const x = k * width * (0.75 + u * 0.23);
          const z = u * r;
          positions.push(Math.sin(a) * z + Math.cos(a) * x, h - drop * u - Math.abs(x) * 0.56 + x * tilt - 0.19 * Math.sin(u * Math.PI),
            Math.cos(a) * z - Math.sin(a) * x);
          uvs.push((k + 1) / 2, 1 - u);
          tint.setRGB(0.8, 0.91, 1).multiplyScalar((k ? 0.41 : 1) * light * (0.42 + 0.58 * u));
          colors.push(tint.r, tint.g, tint.b);
          if (v && k !== -1) {
            const n = positions.length / 3 - 1;
            indices.push(n - 4, n - 1, n - 3, n - 1, n, n - 3);
          }
        }
      }
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildForest({ fir, bark: pine }: Surfaces) {
  const group = new Group();
  const random = mulberry32(752);
  const material = new MeshStandardNodeMaterial({
    map: fir, vertexColors: true, alphaTest: 0.43, side: DoubleSide, roughness: 0.94,
  });
  const needle = texture(fir, uv());
  const cover = mx_noise_float(positionWorld.mul(1.36)).add(needle.g.mul(2.1))
    .add(uv().y.mul(0.71)).smoothstep(0.25, 0.91);
  material.colorNode = mix(needle.rgb.mul(color('#83adba')), color('#e0efff'), cover);
  material.opacityNode = needle.a;
  const distant = new MeshBasicNodeMaterial({ map: fir, vertexColors: true, alphaTest: 0.36, side: DoubleSide });
  distant.colorNode = mix(color('#0b2034'), color('#486686'), needle.g.mul(2.1));
  distant.opacityNode = needle.a;
  const trunk = new CylinderGeometry(0.044, 0.202, 10.6, 7).translate(0, 4.58, 0);
  const bark = new MeshStandardNodeMaterial({ map: pine.diffuse, normalMap: pine.normal, color: pine.diffuse ? '#e3dbd0' : '#4d3429', roughness: 0.93 });
  const dummy = new Object3D();
  const bands: [number, number][][] = [[], [], []];
  // Near trees occupy gaps beside the houses, around the water and along the path.
  bands[2].push([-14.9, -13], [-8.35, -15.7], [-2.5, -19], [2.15, -16.5], [22, -7], [26, -9],
    [30, -5], [31, 10], [26, 13], [20, 11.5], [-15, 15], [14, 18], [-26, 16], [-8.8, 11.6], [8.8, 11.6], [-6.8, 18.8], [7.4, 19.8],
    [-13.9, -3.25], [14.1, -4.4], [-2.4, -25], [22.8, -20]);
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
  const near = new Group();
  group.add(near);
  bands.forEach((points, detail) => {
    const geo = spruceGeometry(detail);
    // Bounding spheres of whole rings contain the camera. Partition them into
    // sectors so the renderer can reject the forest behind the viewer.
    const sectors: typeof points[] = Array.from({ length: 8 }, () => []);
    for (const p of points) {
      const sector = Math.floor(Math.atan2(p[0], p[1]) * 4 / Math.PI + 8) % 8;
      sectors[sector].push(p);
    }
    for (const sector of sectors) {
      if (!sector.length) continue;
      const trees = new InstancedMesh(geo, detail === 2 ? material : distant, sector.length);
      const stems = new InstancedMesh(trunk, bark, sector.length);
      // The distant tree line contributes little to the broken reflections.
      if (detail < 2) {
        trees.layers.set(1);
        stems.layers.set(1);
      }
      sector.forEach(([x, z], index) => {
        const s = detail === 2 && z > -35 ? 0.51 + random() * 0.31 : 0.55 + random() * 0.92;
        const width = s * (0.71 + random() * 0.43);
        dummy.position.set(x, heightAt(x, z) - 0.08, z);
        dummy.rotation.set((random() - 0.5) * 0.09, random() * 6.28, (random() - 0.5) * 0.08);
        dummy.scale.set(width, s, width);
        dummy.updateMatrix();
        trees.setMatrixAt(index, dummy.matrix);
        stems.setMatrixAt(index, dummy.matrix);
        trees.setColorAt(index, new Color().setScalar(0.78 + random() * 0.34));
      });
      trees.castShadow = trees.receiveShadow = detail === 2;
      if (detail === 2) near.add(trees);
      else group.add(trees);
      group.add(stems);
    }
  });
  return {
    group,
    setEconomy(enabled: boolean) {
      for (const tree of near.children) (tree as InstancedMesh).material = enabled ? distant : material;
    },
    dispose() {
      if ((near.children[0] as InstancedMesh).material !== material) material.dispose();
    },
  };
}

export function buildMountains() {
  const group = new Group();
  for (let layer = 0; layer < 2; layer++) {
    const segments = 640, rows = 26;
    const geo = new PlaneGeometry(1, 1, segments, rows);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const a = (i % (segments + 1)) / segments * Math.PI * 2;
      const t = Math.floor(i / (segments + 1)) / rows;
      const u = Math.cos(a), v = Math.sin(a);
      const noise = (f: number, drift: number) => valueNoise(50 + u * f + layer * 38, 50 + v * f + drift);
      const ridge = 3 + layer * 6 + 9 * noise(5, 0) + 6 * noise(17, 0) + 4 * noise(48, 0);
      const radius = 63 + layer * 16 + (1 - t) * 43 + 8 * noise(9, t) + 2.2 * noise(72, 3 * t);
      const height = (1 - t) * ridge + (noise(32, 3 * t) - 0.5) * 5 - t * 6;
      pos.setXYZ(i, u * radius, height, v * radius);
    }
    geo.computeVertexNormals();
    const tint = new Color(), ice = new Color('#bbe0ff'), rgb = [];
    for (let i = 0; i < pos.count; i++) {
      const normals = geo.attributes.normal;
      const slope = Math.abs(normals.getY(i));
      const snow = smooth(0.42, 0.93, slope) * smooth(4, 18, pos.getY(i));
      const light = 0.49 + 0.35 * normals.getX(i) + 0.12 * normals.getZ(i);
      tint.set('#172d4d').lerp(ice, snow * 0.56).multiplyScalar(light);
      rgb.push(tint.r, tint.g, tint.b);
    }
    geo.setAttribute('color', new Float32BufferAttribute(rgb, 3));
    const rock = new MeshBasicNodeMaterial({ side: DoubleSide, vertexColors: true });
    rock.colorNode = mix(color('#6789b6'), color('#ffffff'), mx_noise_float(positionWorld.mul(0.67)).add(0.51));
    group.add(new Mesh(geo, rock));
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
    drifts.push(new SphereGeometry(1, 10, 6).scale(rand(0.57, 1.39), rand(0.08, 0.37), rand(0.3, 0.78))
      .rotateY(a).translate(x + rand(-0.24, 0.24), heightAt(x, z) - 0.054, z));
  }
  const bank = new Mesh(mergeGeometries(drifts), snow);
  bank.receiveShadow = true;
  group.add(bank);
  return group;
}

export function buildShop(maps: Surfaces) {
  const group = new Group();
  const timber = new MeshStandardNodeMaterial({ map: maps.planks.diffuse ?? maps.wood, normalMap: maps.planks.normal ?? maps.woodNormal });
  const spruce = new MeshStandardNodeMaterial({ color: '#174943' });
  const red = new MeshStandardNodeMaterial({ color: '#ad2937' });
  const cream = new MeshStandardNodeMaterial({ color: '#ffe7c4' });
  const snow = new MeshStandardNodeMaterial({ color: '#e2efff', roughness: 0.95 });
  const window = glazing(maps, 'shop');
  const bulb = new MeshBasicNodeMaterial({ color: new Color('#ffcb71').multiplyScalar(3) });
  const cube = new BoxGeometry();
  function block(mat: MeshStandardNodeMaterial | MeshBasicNodeMaterial, x: number, y: number, z: number, w: number, h: number, d: number) {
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
  const spill = new PointLight('#ffb055', 30, 12, 2);
  spill.position.set(0, 1.65, 2.55);
  group.add(lamps, spill);
  const wreath = new Mesh(new TorusGeometry(0.31, 0.09, 8, 28), spruce);
  wreath.position.set(0, 1.41, 1.79);
  group.add(wreath);
  block(red, 0, 1.69, 1.88, 0.29, 0.14, 0.09);
  return group;
}
