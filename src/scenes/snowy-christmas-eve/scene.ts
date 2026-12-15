import { buildInterior } from './interiors';
import { buildCrowd } from './crowd';
import {
  AdditiveBlending,
  Color,
  DirectionalLight,
  FogExp2,
  HemisphereLight,
  Group,
  Mesh,
  PCFShadowMap,
  PointLight,
  PerspectiveCamera,
  RenderPipeline,
  Scene,
  Sprite,
  SpriteNodeMaterial,
  Vector3,
  type MeshStandardNodeMaterial,
} from 'three/webgpu';
import { pass, screenUV } from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { buildTerrain } from './ground';
import { createLightVolume } from './lightvolume';
import { loadSurfaces } from './surfaces';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { SceneController, ViewportContext } from '@/engine/three/ThreeWebGPUViewport';
import {
  buildCabin,
  buildChristmasTree,
  buildForest,
  buildGift,
  buildLantern,
  buildMountains,
  buildPath,
  buildShop,
  heightAt,
} from './geometry';
import {
  createAurora,
  createFxClock,
  moonDirection,
  createLampGlows,
  createSmoke,
  createSnowfall,
  createStars,
  createSky,
} from './fx';
import { buildVillage } from './village';
import { makeSoftCircleTexture } from './textures';

import { interactions, views, type Action, type Hooks } from './interactions';

export interface SnowyEveHandle extends SceneController {
  steer: (x: number, forward: number, vertical?: number) => void;
  stopMoving: () => void;
  act: (action: Action) => void;
  capture: (done: (blob: Blob | null) => void) => void;
  replay: () => void;
}

const CINEMATIC_END = 8;
const start = new Vector3(-1.65, 2.76, 27.4);
const startTarget = new Vector3(-1.4, 4.74, 0);
const arrival = new Vector3(...views.plaza[2]);
const arrivalTarget = new Vector3(...views.plaza[3]);

export async function createSnowyChristmasScene(ctx: ViewportContext, hooks: Hooks): Promise<SnowyEveHandle> {
  const { renderer, bag } = ctx;
  const maps = await loadSurfaces(bag);
  const scene = new Scene();
  scene.environment = maps.environment;
  scene.environmentIntensity = 0.07;
  scene.background = new Color('#050a13');
  scene.fog = new FogExp2('#112343', 0.012);

  const camera = new PerspectiveCamera(34, ctx.width / ctx.height, 0.2, 400);
  camera.position.copy(start);
  camera.lookAt(startTarget);

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  // Static light is baked once into probes around the village.
  const light = createLightVolume({ cell: 1, min: [-58, -1, -74], max: [58, 25, 58] });
  bag.onDispose(light.dispose);

  /* ————— Lighting: cool moonlight, warm practicals ————— */
  // A full moon is roughly 0.25 lux; the lamps below are 45-70 cd, as in a real
  // street, so warm pools dominate and the shadows fall back to blue.
  const moon = new DirectionalLight('#a8ccff', 0.26);
  moon.position.copy(moonDirection).multiplyScalar(110);
  moon.castShadow = true;
  // Only fixed structures cast shadows. Moving lights, snowfall and gift lids do not.
  moon.shadow.autoUpdate = false;
  moon.shadow.needsUpdate = true;
  bag.onDispose(() => moon.shadow.dispose());
  moon.shadow.mapSize.set(4096, 4096);
  moon.shadow.camera.left = -64;
  moon.shadow.camera.right = 64;
  moon.shadow.camera.top = 64;
  moon.shadow.camera.bottom = -72;
  moon.shadow.camera.near = 1;
  moon.shadow.camera.far = 230;
  moon.shadow.bias = -0.00018;
  moon.shadow.normalBias = 0.05;
  moon.shadow.radius = 2.4;
  scene.add(moon);
  scene.add(new HemisphereLight('#86adff', '#5c6c8c', 0.13));

  /* ————— World assembly ————— */
  const terrain = buildTerrain(maps, light, ctx.isWebGPU && !new URLSearchParams(window.location.search).has('noice'), heightAt);
  camera.layers.enable(1);
  terrain.prepareReflection(camera);
  scene.add(terrain.ground, terrain.pond);
  bag.onDispose(terrain.dispose);

  const tree = buildChristmasTree(maps.fir);
  scene.add(buildPath());
  const treeScale = 1.55;
  tree.group.scale.setScalar(treeScale);
  scene.add(tree.group);
  const hearth = new PointLight('#ff9c43', 9, 9, 2);
  hearth.position.set(0, 3.4, 5.1);
  scene.add(hearth);
  // Integrate clusters of bulbs instead of adding hundreds of runtime lights.
  for (let i = 0; i < tree.lights.length; i += 23) {
    const { x, y, z } = tree.lights[i].clone().multiplyScalar(treeScale);
    light.emit({ x, y, z, r: 1, g: 0.42, b: 0.1, intensity: 1.65, range: 4.3 });
  }

  const softDot = makeSoftCircleTexture();
  const village = buildVillage(maps, heightAt, light);
  const crowd = buildCrowd(softDot);
  scene.add(village.group, crowd.group);
  const shop = buildShop(maps);
  shop.position.set(18, 0, -8);
  shop.rotation.y = -0.76;
  scene.add(shop);
  const cabin = buildCabin(maps);
  cabin.group.position.set(-11, 0, -14);
  cabin.group.rotation.y = 0.55;
  scene.add(cabin.group);
  cabin.group.updateMatrixWorld(true);
  const chimneyTop = cabin.chimneyLocal.clone().applyMatrix4(cabin.group.matrixWorld);

  for (const [x, z] of [
    [-4, 16], [4, 16], [-9, 9], [9, 9], [6, -14],
  ]) {
    village.sites.push({ x, z, cos: 1, sin: 0, halfWidth: 0.53, halfDepth: 0.53, height: 2.4 });
    const lantern = buildLantern(ctx.isWebGPU && z === 16);
    lantern.traverse(obj => {
      if (obj instanceof PointLight) bag.onDispose(() => obj.shadow.dispose());
    });
    village.lamps.push(new Vector3(x, 1.6, z));
    lantern.position.set(x, heightAt(x, z), z);
    scene.add(lantern);
    // The lantern itself is a real light; only its snow bounce is baked.
    light.emit({ x, y: heightAt(x, z) + 1.6, z, r: 1, g: 0.62, b: 0.32, intensity: 45, range: 0, bounce: 1 });
  }
  // The plaza lamp heads become real lights, so their glass and posts shade
  // the ground under them properly. Light mode keeps only the tree lanterns.
  const plaza = village.hero.map(at => {
    const lamp = new PointLight('#ffc98a', 70, 17, 2);
    lamp.position.copy(at);
    scene.add(lamp);
    return lamp;
  });

  const giftSpecs: Array<[number, number, number, string]> = [
    [-0.95, 2.02, 0.72, '#9b3038'],
    [1.14, 1.91, 0.61, '#164c42'],
    [0.17, 2.45, 0.5, '#c69a52'],
    [-1.83, 1.43, 0.52, '#294b68'],
    [1.91, 1.2, 0.74, '#922534'],
    [-0.43, 2.76, 0.39, '#275740'],
    [1.56, 2.28, 0.32, '#c59443'],
  ];
  const gifts = giftSpecs.map(([x, z, size, tint]) => {
    const gift = buildGift(size, tint);
    gift.group.position.set(x * treeScale, 0, z * treeScale);
    gift.group.scale.setScalar(1.28);
    gift.group.rotation.y = Math.sin(x * 31) * 0.29;
    scene.add(gift.group);
    return gift;
  });

  const forest = buildForest(maps.fir);
  scene.add(forest.group);
  bag.onDispose(forest.dispose);
  scene.add(buildMountains());

  /* ————— FX ————— */
  const clock = createFxClock();
  scene.add(createLampGlows(village.lamps, softDot, clock, 2.35));
  scene.add(createLampGlows(tree.lights.map(p => p.clone().multiplyScalar(treeScale)), softDot, clock));
  const starGlowMaterial = new SpriteNodeMaterial({
    map: softDot,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  starGlowMaterial.color = new Color('#ffd9a0');
  starGlowMaterial.opacity = 0.35;
  const starGlow = new Sprite(starGlowMaterial);
  starGlow.position.set(0, 7.4 * treeScale, 0);
  starGlow.scale.set(1.6, 1.6, 1);
  scene.add(starGlow);
  const snowfall = createSnowfall(clock, softDot);
  snowfall.layers.set(1);
  scene.add(snowfall);
  const stars = createStars(clock, softDot);
  stars.layers.set(1);
  scene.add(stars);
  const skyClock = createFxClock();
  const farCurtain = createAurora(skyClock, true);
  scene.add(createSky(), createAurora(skyClock), farCurtain);
  const smoke = createSmoke(chimneyTop, softDot);
  scene.add(smoke.group);

  // OrbitControls only owns the camera in the two enclosed rooms.
  const controls = new OrbitControls(camera, ctx.canvas);
  controls.target.copy(startTarget);
  controls.enableDamping = true;
  controls.dampingFactor = 0.055;
  controls.minDistance = 6;
  controls.maxDistance = 76;
  controls.maxPolarAngle = Math.PI * 0.499;
  controls.enablePan = false;
  controls.enabled = false;
  bag.onDispose(() => controls.dispose());

  let cinematic = true;
  let cinematicT = 0;
  const finishCinematic = () => {
    if (!cinematic) return;
    cinematic = false;
    controls.enabled = false;
    hooks.onCinematicEnd();
  };
  // Build indoor geometry on first visit and retain it for repeat visits and disposal.
  const outside = new Group();
  outside.add(...scene.children.slice());
  scene.add(outside);
  // Every lit outdoor material reads the baked probes. Interiors keep their own lights.
  const started = performance.now();
  if (new URLSearchParams(location.search).has('nopoints')) {
    outside.traverse(obj => { if (obj instanceof PointLight) obj.visible = false; });
  }
  light.bake();
  outside.traverse(object => {
    const { material } = object as Mesh;
    for (const mat of Array.isArray(material) ? material : material ? [material] : []) {
      if ((mat as MeshStandardNodeMaterial).isMeshStandardNodeMaterial) light.apply(mat as MeshStandardNodeMaterial);
    }
  });
  console.info(`Light volume baked in ${Math.round(performance.now() - started)} ms: ${light.emitters.length} emitters, ${light.occluders.length} occluders`);
  type Room = 'hall' | 'bakery';
  const rooms: Partial<Record<Room, ReturnType<typeof buildInterior>>> = {};
  let active: ReturnType<typeof buildInterior> | undefined;
  const fog = scene.fog;
  let roaming = false;
  function project(dt?: number) {
    const aspect = camera.aspect;
    const fov = active ? (aspect < 0.9 ? 76 : 51)
      : roaming ? (aspect < 0.9 ? 74 : 61)
      : aspect < 0.9 ? 68 : aspect < 1.4 ? 56 : 49;
    if (camera.fov === fov) return;
    camera.fov = dt && !hooks.reduced() && Math.abs(fov - camera.fov) > 0.05
      ? fov + (camera.fov - fov) * Math.exp(-dt * 10) : fov;
    camera.updateProjectionMatrix();
  }
  function room(key?: Room) {
    if (active) active.group.visible = false;
    outside.visible = !key;
    scene.fog = key ? null : fog;
    scene.environmentIntensity = key ? 0.045 : 0.07;
    active = undefined;
    if (key) {
      if (!rooms[key]) {
        const inner = buildInterior(key === 'hall' ? 'post' : key, maps, softDot);
        rooms[key] = inner;
        scene.add(inner.group);
      }
      active = rooms[key];
      active.group.visible = true;
    }
    controls.minDistance = key ? 2.45 : 6;
    controls.maxDistance = key ? 7.4 : 76;
    controls.minPolarAngle = key ? 1.26 : 0;
    controls.maxPolarAngle = key ? 1.71 : Math.PI * 0.499;
    controls.minAzimuthAngle = key ? -0.68 : -Infinity;
    controls.maxAzimuthAngle = key ? 0.68 : Infinity;
    project();
  }
  const tour = interactions(ctx, camera, controls, tree, gifts, cabin, village, terrain.pond, shop, room, hooks, finishCinematic, () => cinematic);
  outside.add(tour.sparks);
  let capture: ((blob: Blob | null) => void) | undefined;

  /* ————— Post-processing: restrained bloom, AgX handles exposure ————— */
  const usePost = ctx.isWebGPU && !new URLSearchParams(window.location.search).has('nopost');
  let economy = false;
  let lastCrowdTime = 0;
  function createPipeline() {
    const post = new RenderPipeline(renderer);
    const scenePass = pass(scene, camera);
    const sceneColor = scenePass.getTextureNode();
    // Reconstruct view normals from depth to avoid another village pass.
    // r187 allows a null normal input at runtime, unlike the type declaration.
    const ambient = ao(scenePass.getTextureNode('depth'), null!, camera);
    ambient.resolutionScale = 0.6;
    ambient.radius.value = 0.67;
    ambient.thickness.value = 0.74;
    const visibility = ambient.getTextureNode().r.mul(0.72).add(0.28);
    const glow = bloom(sceneColor, 0.27, 0.2, 1.26);
    const falloff = screenUV.sub(0.5).length().smoothstep(0.18, 0.78).mul(-0.32).add(1);
    const radiance = sceneColor.rgb.mul(visibility).add(glow.rgb);
    post.outputNode = radiance.sub(0.003).max(0).mul(falloff);
    return {
      render: () => post.render(),
      dispose() {
        post.dispose();
        glow.dispose();
        ambient.dispose();
        scenePass.dispose();
      },
    };
  }
  let post: ReturnType<typeof createPipeline> | undefined;
  bag.onDispose(() => post?.dispose());

  return {
    scene,
    camera,
    act: tour.act,
    steer: tour.steer,
    stopMoving: tour.stopMoving,
    capture(done) { capture = done; },
    seek(time) {
      tour.reset();
      cinematicT = Math.max(0, time);
      cinematic = true;
      controls.enabled = false;
    },
    replay() {
      tour.reset();
      cinematic = true;
      cinematicT = 0;
      controls.enabled = false;
      controls.target.copy(startTarget);
      camera.position.copy(start);
      camera.lookAt(startTarget);
    },
    update(dt, elapsed) {
      if (hooks.reduced() && cinematic) tour.act('skip');
      if (economy !== hooks.economy()) {
        economy = hooks.economy();
        terrain.setEconomy(economy);
        forest.setEconomy(economy);
        for (const lamp of plaza) lamp.visible = !economy;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, economy ? 1 : 1.75));
      }
      snowfall.geometry.instanceCount = hooks.reduced() ? 1200 : economy ? 3500 : 9000;
      clock.time.value = elapsed;
      smoke.update(elapsed);
      const time = hooks.reduced() ? 0 : elapsed;
      skyClock.time.value = time;
      farCurtain.visible = !economy;
      if (active) active.update(time);
      else if (time === 0 ? lastCrowdTime !== 0 : Math.abs(time - lastCrowdTime) >= 1 / (economy ? 24 : 48)) {
        crowd.update(time);
        lastCrowdTime = time;
      }
      tree.star.rotation.y = Math.sin(elapsed * 0.4) * 0.3;
      if (cinematic) {
        cinematicT = Math.min(cinematicT + dt, CINEMATIC_END);
        const progress = cinematicT / CINEMATIC_END;
        const t = progress * progress * (3 - 2 * progress);
        camera.position.lerpVectors(start, arrival, t);
        camera.position.y -= Math.sin(Math.PI * t) * 0.34;
        controls.target.lerpVectors(startTarget, arrivalTarget, t);
        camera.lookAt(controls.target);
        if (cinematicT >= CINEMATIC_END) finishCinematic();
      } else tour.update(dt);
      roaming = !active && !cinematic && tour.isRoaming();
      project(dt);
    },
    render() {
      if (usePost && !economy) {
        post ??= createPipeline();
        post.render();
      } else {
        post?.dispose();
        post = undefined;
        renderer.render(scene, camera);
      }
      if (capture) {
        const done = capture;
        capture = undefined;
        try { ctx.canvas.toBlob(done); } catch { done(null); }
      }
    },
    resize(width, height) {
      camera.aspect = width / height;
      project();
      camera.updateProjectionMatrix();
    },
  };
}
