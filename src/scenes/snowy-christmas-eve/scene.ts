import { lensflare } from 'three/addons/tsl/display/LensflareNode.js';
import { braziers } from './fires';
import { createGait } from './gait';
import { loadProps } from './props';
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
  type Node,
  type TextureNode,
} from 'three/webgpu';
import {
  float, getViewPosition, interleavedGradientNoise, pass, screenCoordinate, screenSize, screenUV,
  texture3D, uniform, vec2, vec3, vec4,
} from 'three/tsl';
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
} from './geometry';
import { heightAt, onSnow } from './terrain';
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
  const [maps, props] = await Promise.all([loadSurfaces(bag), loadProps(bag)]);
  if (bag.isDisposed) throw new DOMException('Scene closed', 'AbortError');
  const scene = new Scene();
  scene.environment = maps.environment;
  scene.environmentIntensity = 0.07;
  renderer.toneMappingExposure = 0.94;
  scene.background = new Color('#050a13');
  scene.fog = new FogExp2('#112343', 0.014);

  const camera = new PerspectiveCamera(34, ctx.width / ctx.height, 0.2, 400);
  camera.position.copy(start);
  camera.lookAt(startTarget);

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  // Static light is baked once into probes around the village.
  const light = createLightVolume({ cell: 1, min: [-58, -1, -74], max: [58, 25, 58] });
  bag.onDispose(light.dispose);

  /* ————— Lighting: cool moonlight, warm practicals ————— */
  // Keep the cool fill low enough to preserve warm pools of light on the snow.
  const moon = new DirectionalLight('#b2d3ff', 0.31);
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
  moon.shadow.radius = 1.65;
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
  const hearth = new PointLight('#ff9c43', 15, 9, 2);
  hearth.position.set(0, 3.4, 5.1);
  scene.add(hearth);
  // Integrate clusters of bulbs instead of adding hundreds of runtime lights.
  for (let i = 0; i < tree.lights.length; i += 23) {
    const { x, y, z } = tree.lights[i].clone().multiplyScalar(treeScale);
    light.emit({ x, y, z, r: 1, g: 0.42, b: 0.1, intensity: 1.65, range: 4.3 });
  }

  const softDot = makeSoftCircleTexture();
  const village = buildVillage(maps, heightAt, light, props, bag);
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
    village.sites.push({ x, z, cos: 1, sin: 0, halfWidth: 0.53, halfDepth: 0.53, height: z === 16 && props.lamp ? 3.56 : 2.4 });
    const lantern = buildLantern(ctx.isWebGPU && z === 16, !!props.lamp && z === 16);
    bag.onDispose(() => lantern.light.shadow.dispose());
    lantern.group.position.set(x, heightAt(x, z), z);
    scene.add(lantern.group);
    const at = lantern.light.getWorldPosition(new Vector3());
    village.lamps.push(at);
    const { r, g, b } = lantern.light.color;
    light.emit({ x, y: at.y, z, r, g, b, intensity: lantern.light.intensity, range: 0, bounce: 1 });
  }
  // The plaza lamp heads become real lights, so their glass and posts shade
  // the ground under them properly. Light mode keeps only the tree lanterns.
  const plaza = village.hero.map(at => {
    const lamp = new PointLight('#ffb877', 42, 13, 2);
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

  const forest = buildForest(maps);
  scene.add(forest.group);
  bag.onDispose(forest.dispose);
  scene.add(buildMountains());

  /* ————— FX ————— */
  const clock = createFxClock();
  const fires = braziers(village.fires, clock, softDot);
  scene.add(fires.group);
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
  const disablePoints = new URLSearchParams(location.search).has('nopoints');
  if (disablePoints) {
    outside.traverse(obj => { if (obj instanceof PointLight) obj.visible = false; });
  }
  light.strength.value = 0.74;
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
    renderer.toneMappingExposure = key ? 1 : 0.94;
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
  const gait = createGait();
  const right = new Vector3(), baseEye = new Vector3(), offset = new Vector3();
  function trackListener(step: number) {
    camera.updateMatrixWorld();
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    const p = camera.position;
    let distance = 10, pan = 0;
    if (!active) for (const fire of village.fires) {
      const d = offset.subVectors(fire, p).length();
      if (d < distance) {
        distance = d;
        pan = offset.dot(right) / Math.max(d, 0.5);
      }
    }
    hooks.ambience((1 - distance / 10) ** 2, pan, !!active, step, step !== 0 && onSnow(p.x, p.z));
  }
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
    // r187 calls the accessor getTextureNode. Its declaration still says getTexture.
    const glow = bloom(sceneColor, 0.17, 0.17, 1.35) as ReturnType<typeof bloom> & { getTextureNode(): TextureNode };
    const flare = lensflare(glow.getTextureNode(), {
      threshold: float(0.045), ghostSamples: float(3), ghostSpacing: float(0.31),
      ghostTint: vec3(0.17, 0.19, 0.22), ghostAttenuationFactor: float(6), downSampleRatio: 4,
    });
    const falloff = screenUV.sub(0.5).length().smoothstep(0.18, 0.78).mul(-0.32).add(1);
    // Reconstruct a ray up to the first opaque surface. Use the main camera's
    // uniforms, since the post pass itself renders with a screen-space camera.
    const depth = scenePass.getTextureNode('depth').r;
    const view = getViewPosition(screenUV, depth, uniform(camera.projectionMatrixInverse));
    const ray = uniform(camera.matrixWorld).mul(vec4(view, 0)).xyz;
    const eye = uniform(camera.position);
    const outdoors = uniform(1);
    const noise = interleavedGradientNoise(screenCoordinate);
    const steps = 12;
    const step = ray.normalize().mul(ray.length().min(44).div(steps));
    const distance = step.length();
    let mist: Node<'vec3'> = vec3(0);
    for (let i = 0; i < steps; i++) {
      const at = eye.add(step.mul(noise.add(i)));
      const coords = at.sub(vec3(light.origin)).div(vec3(light.extent));
      const energy = texture3D(light.light, coords).rgb.min(3);
      const density = at.y.max(0).mul(-0.27).exp();
      mist = mist.add(energy.mul(0.0021).add(vec3(0.00016, 0.00032, 0.00062)).mul(density));
    }
    // Thin lens approximation in reciprocal metres. Limit the blur radius so
    // the near lamp silhouettes soften while the plaza remains legible.
    const focus = uniform(0.05), aperture = uniform(0);
    const radius = view.z.negate().max(0.2).reciprocal().sub(focus).abs().mul(aperture).min(3.6);
    const stride = radius.div(screenSize);
    let lens = sceneColor.rgb.mul(2);
    for (let i = 0; i < 10; i++) {
      const r = Math.sqrt((i + 0.5) / 10), a = i * 2.39996;
      const tap = vec2(r * Math.cos(a), r * Math.sin(a));
      lens = lens.add(sceneColor.sample(screenUV.add(tap.mul(stride))).rgb);
    }
    const radiance = lens.div(12).mul(visibility).add(glow.rgb).add(mist.mul(distance).mul(outdoors));
    // Grain is multiplicative so deep shadows retain their black level.
    const phase = uniform(0);
    const grain = interleavedGradientNoise(screenCoordinate.add(vec2(phase, phase.mul(3.74))))
      .sub(0.5).mul(0.058).add(1);
    post.outputNode = radiance.add(flare.getTextureNode().rgb).sub(0.003).max(0).mul(falloff).mul(grain);
    return {
      render() {
        phase.value = Math.floor(clock.time.value * 24) % 127;
        outdoors.value = active ? 0 : 1;
        focus.value = roaming ? 1 / 7 : 1 / Math.max(2, camera.position.distanceTo(controls.target));
        aperture.value = hooks.reduced() ? 0 : roaming || active ? 3.2 : 18;
        post.render();
      },
      dispose() {
        post.dispose();
        flare.dispose();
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
    capture(done) {
      if (capture) return;
      capture = done;
      ctx.requestRender();
    },
    seek(time) {
      tour.reset();
      gait.reset();
      cinematicT = Math.max(0, time);
      cinematic = true;
      controls.enabled = false;
    },
    replay() {
      tour.reset();
      gait.reset();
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
        for (const lamp of plaza) lamp.visible = !economy && !disablePoints;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, economy ? 1 : 1.75));
      }
      snowfall.geometry.instanceCount = hooks.reduced() ? 1200 : economy ? 3500 : 9000;
      const time = hooks.reduced() ? 0 : elapsed;
      clock.time.value = time;
      crowd.breath.visible = !hooks.reduced() && !economy;
      fires.update(time);
      smoke.update(time);
      skyClock.time.value = time;
      farCurtain.visible = !economy;
      if (active) active.update(time);
      else if (time === 0 ? lastCrowdTime !== 0 : Math.abs(time - lastCrowdTime) >= 1 / (economy ? 24 : 48)) {
        crowd.update(time);
        lastCrowdTime = time;
      }
      tree.star.rotation.y = Math.sin(time * 0.4) * 0.3;
      let walked = 0;
      if (cinematic) {
        cinematicT = Math.min(cinematicT + dt, CINEMATIC_END);
        const progress = cinematicT / CINEMATIC_END;
        const t = progress * progress * (3 - 2 * progress);
        camera.position.lerpVectors(start, arrival, t);
        camera.position.y -= Math.sin(Math.PI * t) * 0.34;
        controls.target.lerpVectors(startTarget, arrivalTarget, t);
        camera.lookAt(controls.target);
        if (cinematicT >= CINEMATIC_END) finishCinematic();
      } else walked = tour.update(dt);
      const pose = cinematic || active ? gait.reset() : gait.advance(dt, walked, hooks.reduced());
      trackListener(pose.step);
      roaming = !active && !cinematic && tour.isRoaming();
      if (!active && !cinematic) village.updateProps(camera.position, economy);
      project(dt);
    },
    render() {
      baseEye.copy(camera.position);
      camera.position.addScaledVector(right, gait.pose.sway);
      camera.position.y += gait.pose.rise;
      try {
        if (usePost && !economy) {
          post ??= createPipeline();
          post.render();
        } else {
          post?.dispose();
          post = undefined;
          renderer.render(scene, camera);
        }
      } finally {
        camera.position.copy(baseEye);
        camera.updateMatrixWorld();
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
