import { buildInterior } from './interiors';
import { buildCrowd } from './crowd';
import {
  AdditiveBlending,
  Color,
  DirectionalLight,
  FogExp2,
  HemisphereLight,
  Group,
  PCFShadowMap,
  PointLight,
  PerspectiveCamera,
  RenderPipeline,
  Scene,
  Sprite,
  SpriteNodeMaterial,
  Vector3,
} from 'three/webgpu';
import { pass } from 'three/tsl';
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
  buildTerrain,
  heightAt,
} from './geometry';
import {
  createAurora,
  createFxClock,
  createIcePond,
  createLampGlows,
  createSmoke,
  createSnowfall,
  createStars,
  createSky,
} from './fx';
import { buildVillage } from './village';
import { makeSoftCircleTexture, makeWindowTexture, makeWoodTexture } from './textures';

import { interactions, views, type Action, type Hooks } from './interactions';

export interface SnowyEveHandle extends SceneController {
  steer: (x: number, forward: number, vertical?: number) => void;
  stopMoving: () => void;
  act: (action: Action) => void;
  capture: (done: (blob: Blob | null) => void) => void;
  replay: () => void;
}

const CINEMATIC_END = 10;
const SHOTS = [
  { t: 0, pos: new Vector3(9, 32, 52), target: new Vector3(-3, 1, -4) },
  { t: 4, pos: new Vector3(4, 12, 32), target: new Vector3(-3, 4, 0) },
  { t: 7, pos: new Vector3(-3, 4, 21), target: new Vector3(0, 5.3, 0) },
  { t: CINEMATIC_END, pos: new Vector3(...views.plaza[2]), target: new Vector3(...views.plaza[3]) },
];

const easeInOut = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2;

export function createSnowyChristmasScene(ctx: ViewportContext, hooks: Hooks): SnowyEveHandle {
  const { renderer, bag } = ctx;
  const scene = new Scene();
  scene.background = new Color('#050a13');
  scene.fog = new FogExp2('#142038', 0.012);

  const camera = new PerspectiveCamera(34, ctx.width / ctx.height, 0.2, 400);
  camera.position.copy(SHOTS[0].pos);
  camera.lookAt(SHOTS[0].target);

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  /* ————— Lighting: cool moonlight, warm practicals ————— */
  const moon = new DirectionalLight('#b9d2f2', 0.6);
  moon.position.set(-32, 51, -24);
  moon.castShadow = true;
  // Only fixed structures cast shadows. Moving lights, snowfall and gift lids do not.
  moon.shadow.autoUpdate = false;
  moon.shadow.needsUpdate = true;
  bag.onDispose(() => moon.shadow.dispose());
  moon.shadow.mapSize.set(2048, 2048);
  moon.shadow.camera.left = -37;
  moon.shadow.camera.right = 37;
  moon.shadow.camera.top = 37;
  moon.shadow.camera.bottom = -37;
  moon.shadow.camera.near = 1;
  moon.shadow.camera.far = 125;
  moon.shadow.bias = -0.0005;
  scene.add(moon);
  scene.add(new HemisphereLight('#95b4e2', '#75422a', 0.81));

  /* ————— World assembly ————— */
  scene.add(buildTerrain());
  scene.add(buildPath());

  const tree = buildChristmasTree();
  const treeScale = 1.55;
  tree.group.scale.setScalar(treeScale);
  scene.add(tree.group);
  const hearth = new PointLight('#ffac51', 28, 10, 2);
  hearth.position.set(0, 2, 4.4);
  scene.add(hearth);

  const wood = makeWoodTexture(), glass = makeWindowTexture();
  const softDot = makeSoftCircleTexture();
  const village = buildVillage(wood, glass, softDot, heightAt);
  const crowd = buildCrowd(softDot);
  scene.add(village.group, crowd.group);
  const shop = buildShop(wood, glass);
  shop.position.set(18, 0, -8);
  shop.rotation.y = -0.76;
  scene.add(shop);
  const cabin = buildCabin(wood, glass);
  cabin.group.position.set(-11, 0, -14);
  cabin.group.rotation.y = 0.55;
  scene.add(cabin.group);
  cabin.group.updateMatrixWorld(true);
  const chimneyTop = cabin.chimneyLocal.clone().applyMatrix4(cabin.group.matrixWorld);

  for (const [x, z] of [
    [-4, 16], [4, 16], [-9, 9], [9, 9], [6, -14],
  ]) {
    village.sites.push({ x, z, cos: 1, sin: 0, halfWidth: 0.53, halfDepth: 0.53, height: 2.4 });
    const lantern = buildLantern();
    lantern.position.set(x, heightAt(x, z), z);
    scene.add(lantern);
  }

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
    gift.group.rotation.y = heightAt(x, z * 3.1) * 8;
    scene.add(gift.group);
    return gift;
  });

  const forest = buildForest();
  scene.add(forest.group);
  scene.add(buildMountains());

  /* ————— FX ————— */
  const clock = createFxClock();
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
  scene.add(snowfall);
  scene.add(createStars(clock, softDot));
  const skyClock = createFxClock();
  const farCurtain = createAurora(skyClock, true);
  scene.add(createSky(), createAurora(skyClock), farCurtain);
  const pond = createIcePond(ctx.isWebGPU && !new URLSearchParams(window.location.search).has('noice'));
  scene.add(pond.group);
  bag.onDispose(pond.dispose);
  const smoke = createSmoke(chimneyTop, softDot);
  scene.add(smoke.group);

  // OrbitControls only owns the camera in the two enclosed rooms.
  const controls = new OrbitControls(camera, ctx.canvas);
  controls.target.copy(SHOTS[0].target);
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
  type Room = 'hall' | 'bakery';
  const rooms: Partial<Record<Room, ReturnType<typeof buildInterior>>> = {};
  let active: ReturnType<typeof buildInterior> | undefined;
  const fog = scene.fog;
  let roaming = false;
  function project(dt?: number) {
    const aspect = camera.aspect;
    const fov = active ? (aspect < 0.9 ? 76 : 51)
      : roaming ? (aspect < 0.9 ? 75 : 64)
      : aspect < 0.9 ? 65 : aspect < 1.4 ? 52 : 43;
    if (camera.fov === fov) return;
    camera.fov = dt && !hooks.reduced() && Math.abs(fov - camera.fov) > 0.05
      ? fov + (camera.fov - fov) * Math.exp(-dt * 10) : fov;
    camera.updateProjectionMatrix();
  }
  function room(key?: Room) {
    if (active) active.group.visible = false;
    outside.visible = !key;
    scene.fog = key ? null : fog;
    active = undefined;
    if (key) {
      if (!rooms[key]) {
        const inner = buildInterior(key === 'hall' ? 'post' : key, wood, softDot);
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
  const tour = interactions(ctx, camera, controls, tree, gifts, cabin, village, pond.group, shop, room, hooks, finishCinematic, () => cinematic);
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
    const glow = bloom(sceneColor, 0.5, 0.45, 1.0);
    post.outputNode = sceneColor.add(glow);
    return {
      render: () => post.render(),
      dispose() {
        post.dispose();
        glow.dispose();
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
      controls.target.copy(SHOTS[0].target);
      camera.position.copy(SHOTS[0].pos);
      camera.lookAt(SHOTS[0].target);
    },
    update(dt, elapsed) {
      if (hooks.reduced() && cinematic) tour.act('skip');
      if (economy !== hooks.economy()) {
        economy = hooks.economy();
        pond.setEconomy(economy);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, economy ? 1 : 1.75));
      }
      snowfall.geometry.instanceCount = hooks.reduced() ? 1200 : economy ? 3500 : 9000;
      clock.time.value = elapsed;
      smoke.update(elapsed);
      const time = hooks.reduced() ? 0 : elapsed;
      skyClock.time.value = time;
      forest.fine.visible = !economy;
      farCurtain.visible = !economy;
      if (active) active.update(time);
      else if (time === 0 ? lastCrowdTime !== 0 : Math.abs(time - lastCrowdTime) >= 1 / (economy ? 24 : 48)) {
        crowd.update(time);
        lastCrowdTime = time;
      }
      tree.star.rotation.y = Math.sin(elapsed * 0.4) * 0.3;
      if (cinematic) {
        cinematicT = Math.min(cinematicT + dt, CINEMATIC_END);
        let index = 0;
        while (index < SHOTS.length - 2 && cinematicT > SHOTS[index + 1].t) index++;
        const a = SHOTS[index];
        const b = SHOTS[index + 1];
        const t = easeInOut(Math.min(1, Math.max(0, (cinematicT - a.t) / (b.t - a.t))));
        camera.position.lerpVectors(a.pos, b.pos, t);
        const target = new Vector3().lerpVectors(a.target, b.target, t);
        camera.lookAt(target);
        controls.target.copy(target);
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
