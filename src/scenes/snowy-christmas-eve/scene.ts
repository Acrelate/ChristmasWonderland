import {
  AdditiveBlending,
  Color,
  DirectionalLight,
  FogExp2,
  HemisphereLight,
  PCFShadowMap,
  PerspectiveCamera,
  PostProcessing,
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
import { makeSoftCircleTexture, makeWindowTexture, makeWoodTexture } from './textures';

interface SceneHooks {
  onCinematicEnd: () => void;
}

export interface SnowyEveHandle extends SceneController {
  replay: () => void;
}

const CINEMATIC_END = 10;
const SHOTS = [
  { t: 0, pos: new Vector3(2.0, 1.5, 17.0), target: new Vector3(0, 3.6, 0) },
  { t: 3.6, pos: new Vector3(6.2, 3.4, 12.5), target: new Vector3(0, 4.0, 0) },
  { t: 7.0, pos: new Vector3(11.8, 5.2, 5.0), target: new Vector3(0, 4.2, 0) },
  { t: CINEMATIC_END, pos: new Vector3(15.5, 6.8, 20.5), target: new Vector3(0, 4.2, 0) },
];

const easeInOut = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2;

export function createSnowyChristmasScene(ctx: ViewportContext, hooks: SceneHooks): SnowyEveHandle {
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
  moon.shadow.mapSize.set(2048, 2048);
  moon.shadow.camera.left = -20;
  moon.shadow.camera.right = 20;
  moon.shadow.camera.top = 20;
  moon.shadow.camera.bottom = -20;
  moon.shadow.camera.near = 1;
  moon.shadow.camera.far = 90;
  moon.shadow.bias = -0.0005;
  scene.add(moon);
  scene.add(new HemisphereLight('#7d95b8', '#0c1420', 0.32));

  /* ————— World assembly ————— */
  scene.add(buildTerrain());
  scene.add(buildPath());

  const tree = buildChristmasTree();
  scene.add(tree.group);

  const cabin = buildCabin(makeWoodTexture(), makeWindowTexture());
  cabin.group.position.set(-5.4, heightAt(-5.4, -3.2), -3.2);
  cabin.group.rotation.y = 0.55;
  scene.add(cabin.group);
  cabin.group.updateMatrixWorld(true);
  const chimneyTop = cabin.chimneyLocal.clone().applyMatrix4(cabin.group.matrixWorld);

  for (const [x, z] of [
    [1.9, 9.8],
    [-1.7, 6.4],
    [-1.8, 3.4],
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
  for (const [x, z, size, tint] of giftSpecs) {
    const gift = buildGift(size, tint);
    gift.position.set(x, heightAt(x, z), z);
    gift.rotation.y = heightAt(x, z * 3.1) * 8;
    scene.add(gift);
  }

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
  scene.add(createSnowfall(clock, softDot));
  scene.add(createStars(clock, softDot));
  scene.add(createAurora(clock));
  const auroraB = createAurora(clock, 4.2);
  auroraB.position.set(-48, 46, -120);
  auroraB.rotation.x = 0.35;
  auroraB.rotation.z = -0.1;
  scene.add(auroraB);
  scene.add(createIcePond(!new URLSearchParams(window.location.search).has('noice')));
  const smoke = createSmoke(chimneyTop, softDot);
  scene.add(smoke.group);

  /* ————— Camera: scripted dolly, then free orbit ————— */
  const controls = new OrbitControls(camera, ctx.canvas);
  controls.target.copy(SHOTS.at(-1)!.target);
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
  // A deliberate drag hands the camera over immediately.
  ctx.canvas.addEventListener('pointerdown', finishCinematic);
  bag.onDispose(() => ctx.canvas.removeEventListener('pointerdown', finishCinematic));

  /* ————— Post-processing: restrained bloom, AgX handles exposure ————— */
  // PostProcessing's async pass chain is unreliable on the WebGL2 backend;
  // that path renders directly (AgX still applies) and keeps all node materials.
  const usePost = ctx.isWebGPU && !new URLSearchParams(window.location.search).has('nopost');
  const post = new PostProcessing(renderer);
  const scenePass = pass(scene, camera);
  const sceneColor = scenePass.getTextureNode();
  // High threshold: only HDR emitters (bulbs, windows, star) may bloom.
  const glow = bloom(sceneColor, 0.5, 0.45, 1.0);
  post.outputNode = sceneColor.add(glow);
  bag.onDispose(() => post.dispose());

  return {
    scene,
    camera,
    replay() {
      cinematic = true;
      cinematicT = 0;
      controls.enabled = false;
      camera.position.copy(SHOTS[0].pos);
      camera.lookAt(SHOTS[0].target);
    },
    update(dt, elapsed) {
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
      } else {
        controls.update();
      }
    },
    render() {
      return usePost ? post.renderAsync() : renderer.render(scene, camera);
    },
    resize(width, height) {
      const aspect = width / height;
      camera.fov = aspect < 0.9 ? 52 : aspect < 1.4 ? 40 : 34;
      camera.updateProjectionMatrix();
    },
  };
}
