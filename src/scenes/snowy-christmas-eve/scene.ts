import {
  AdditiveBlending,
  Color,
  DirectionalLight,
  FogExp2,
  HemisphereLight,
  PCFShadowMap,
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
  createSmoke,
  createSnowfall,
  createStars,
} from './fx';
import { buildVillage } from './village';
import { makeSoftCircleTexture, makeWindowTexture, makeWoodTexture } from './textures';

import { interactions, type Action, type Hooks } from './interactions';

export interface SnowyEveHandle extends SceneController {
  act: (action: Action) => void;
  capture: (done: (blob: Blob | null) => void) => void;
  replay: () => void;
}

const CINEMATIC_END = 10;
const SHOTS = [
  { t: 0, pos: new Vector3(5, 15, 29), target: new Vector3(0, 3.6, 0) },
  { t: 3.6, pos: new Vector3(0, 3.5, 17), target: new Vector3(0, 4.0, 0) },
  { t: 7.0, pos: new Vector3(-3.8, 3.2, 15), target: new Vector3(0, 3.5, 0) },
  { t: 8.6, pos: new Vector3(-2, 5.2, 16), target: new Vector3(-4, 2.8, -2) },
  { t: CINEMATIC_END, pos: new Vector3(0.6, 8.5, 22.5), target: new Vector3(0, 3.5, 0) },
];

const easeInOut = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2;

export function createSnowyChristmasScene(ctx: ViewportContext, hooks: Hooks): SnowyEveHandle {
  const { renderer, bag } = ctx;
  const scene = new Scene();
  scene.background = new Color('#050a13');
  scene.fog = new FogExp2('#0a1420', 0.02);

  const camera = new PerspectiveCamera(34, ctx.width / ctx.height, 0.2, 400);
  camera.position.copy(SHOTS[0].pos);
  camera.lookAt(SHOTS[0].target);

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  /* ————— Lighting: cool moonlight, warm practicals ————— */
  const moon = new DirectionalLight('#b9d2f2', 0.6);
  moon.position.set(-18, 26, -12);
  moon.castShadow = true;
  // Only fixed structures cast shadows. Moving lights, snowfall and gift lids do not.
  moon.shadow.autoUpdate = false;
  moon.shadow.needsUpdate = true;
  bag.onDispose(() => moon.shadow.dispose());
  moon.shadow.mapSize.set(2048, 2048);
  moon.shadow.camera.left = -20;
  moon.shadow.camera.right = 20;
  moon.shadow.camera.top = 20;
  moon.shadow.camera.bottom = -20;
  moon.shadow.camera.near = 1;
  moon.shadow.camera.far = 90;
  moon.shadow.bias = -0.0005;
  scene.add(moon);
  scene.add(new HemisphereLight('#abc8ef', '#614741', 0.72));

  /* ————— World assembly ————— */
  scene.add(buildTerrain());
  scene.add(buildPath());

  const tree = buildChristmasTree();
  scene.add(tree.group);

  const wood = makeWoodTexture(), glass = makeWindowTexture();
  const village = buildVillage(wood, glass);
  scene.add(village.group);
  const shop = buildShop(wood, glass);
  shop.position.set(7.3, 0, -4.4);
  shop.rotation.y = -0.76;
  scene.add(shop);
  const cabin = buildCabin(wood, glass);
  cabin.group.position.set(-7.6, heightAt(-7.6, -4.2), -4.2);
  cabin.group.rotation.y = 0.55;
  scene.add(cabin.group);
  cabin.group.updateMatrixWorld(true);
  const chimneyTop = cabin.chimneyLocal.clone().applyMatrix4(cabin.group.matrixWorld);

  for (const [x, z] of [
    [1.9, 9.8],
    [-1.7, 6.4],
    [-4.9, 4.2], [4.9, 4.2], [1.1, -8.1],
  ]) {
    const lantern = buildLantern();
    lantern.position.set(x, heightAt(x, z), z);
    scene.add(lantern);
  }

  const giftSpecs: Array<[number, number, number, string]> = [
    [-0.9, 1.5, 0.55, '#9b3038'],
    [0.9, 1.1, 0.45, '#164c42'],
    [0.2, 1.95, 0.35, '#c69a52'],
    [-1.35, 0.4, 0.4, '#294b68'],
  ];
  const gifts = giftSpecs.map(([x, z, size, tint]) => {
    const gift = buildGift(size, tint);
    gift.group.position.set(x, heightAt(x, z), z);
    gift.group.rotation.y = heightAt(x, z * 3.1) * 8;
    scene.add(gift.group);
    return gift;
  });

  scene.add(buildForest());
  scene.add(buildMountains());

  /* ————— FX ————— */
  const clock = createFxClock();
  const softDot = makeSoftCircleTexture();
  const starGlowMaterial = new SpriteNodeMaterial({
    map: softDot,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  starGlowMaterial.color = new Color('#ffd9a0');
  starGlowMaterial.opacity = 0.35;
  const starGlow = new Sprite(starGlowMaterial);
  starGlow.position.set(0, 7.4, 0);
  starGlow.scale.set(1.6, 1.6, 1);
  scene.add(starGlow);
  const snowfall = createSnowfall(clock, softDot);
  scene.add(snowfall);
  scene.add(createStars(clock, softDot));
  scene.add(createAurora(clock));
  const auroraB = createAurora(clock, 4.2);
  auroraB.position.set(-48, 46, -120);
  auroraB.rotation.x = 0.35;
  auroraB.rotation.z = -0.1;
  scene.add(auroraB);
  const pond = createIcePond(ctx.isWebGPU && !new URLSearchParams(window.location.search).has('noice'));
  scene.add(pond.group);
  bag.onDispose(pond.dispose);
  const smoke = createSmoke(chimneyTop, softDot);
  scene.add(smoke.group);

  /* ————— Camera: scripted dolly, then free orbit ————— */
  const controls = new OrbitControls(camera, ctx.canvas);
  controls.target.copy(SHOTS[0].target);
  controls.enableDamping = true;
  controls.dampingFactor = 0.055;
  controls.minDistance = 6;
  controls.maxDistance = 46;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.enablePan = false;
  controls.enabled = false;
  bag.onDispose(() => controls.dispose());

  let cinematic = true;
  let cinematicT = 0;
  const finishCinematic = () => {
    if (!cinematic) return;
    cinematic = false;
    controls.enabled = true;
    hooks.onCinematicEnd();
  };
  const tour = interactions(ctx, camera, controls, tree, gifts, cabin, village, pond.group, shop, hooks, finishCinematic, () => cinematic);
  scene.add(tour.sparks);
  let capture: ((blob: Blob | null) => void) | undefined;

  /* ————— Post-processing: restrained bloom, AgX handles exposure ————— */
  const usePost = ctx.isWebGPU && !new URLSearchParams(window.location.search).has('nopost');
  let economy = false;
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
      const aspect = width / height;
      camera.fov = aspect < 0.9 ? 48 : aspect < 1.4 ? 40 : 34;
      camera.updateProjectionMatrix();
    },
  };
}
