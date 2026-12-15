import { eyeHeight, navigation } from './navigation.ts';
import { Group, Mesh, MeshBasicNodeMaterial, Raycaster, SphereGeometry, Vector2, Vector3, type Object3D, type PerspectiveCamera } from 'three/webgpu';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { ViewportContext } from '@/engine/three/ThreeWebGPUViewport';
import type { buildCabin, buildChristmasTree, buildGift } from './geometry';
import type { buildVillage } from './village';

export const views = {
  plaza: ['中央广场', '沿双环石道散步，树下藏着七份礼物。', [-0.33, eyeHeight, 21.8], [0.12, 4.75, 0]],
  skyline: ['小镇全景', '西边是灯火集市，北面是邮政钟楼，冰湖在东边。', [4, 43, 54], [0, 0, -3]],
  aurora: ['北境极光', '从南坡看向钟楼，极光正在北方的山脊上方展开。', [0, 14.9, 42], [0, 14.7, -4]],
  grove: ['林间雪径', '沿着北边的杉林，看枝头的积雪和远山。', [0, 2.75, -35], [0, 4.45, -49]],
  cabin: ['灯火木屋', '炉火还旺，门前的雪刚刚扫过。愿你回家的路上，总有一盏灯。', [-6.45, 2.5, -6.4], [-11, 2.12, -14]],
  post: ['圣诞邮局', '钟楼下的红邮筒还在等今晚最后一封信。', [7, 6.8, 5.8], [12, 7.4, -23]],
  market: ['冬夜集市', '沿灯串走进市集，看看两边的松树、糖果和手作彩球。', [-21, 2.7, 21], [-21, 1.45, 1]],
  stalls: ['摊街漫游', '在摊位之间停一停，拖动环顾四周。', [-21, eyeHeight, 9], [-21, 1.53, 2]],
  hall: ['邮局大厅', '黄铜秤旁的信件已封好，分拣柜里还剩几格空位。拖动或缩放查看细节。', [0, 2.04, 5.8], [0, 2.08, -1]],
  bakery: ['街尾面包房', '最后一炉面包刚刚出炉。拖动看看烤炉两旁的面包架。', [0, 2.04, 5.8], [0, 2.08, -1]],
  lake: ['冰湖栈桥', '沿木桥走到灯光尽头，看雪落在冰面上。', [11, 4.2, 1], [20, 0.95, 3]],
} as const;
export type Place = keyof typeof views;
export type Action = Place | 'walk' | 'forward' | 'reverse' | 'gift' | 'star' | 'back' | 'skip';
export interface Hooks {
  onStop: (stop: number | null) => void;
  onCinematicEnd: () => void;
  onPanel: (key: Place | 'gift' | null) => void;
  chime: () => void;
  ambience: (fire: number, pan: number, indoors: boolean, step: number, snow: boolean) => void;
  paused: () => boolean;
  reduced: () => boolean;
  economy: () => boolean;
}

export function interactions(ctx: ViewportContext, camera: PerspectiveCamera, controls: OrbitControls,
  tree: ReturnType<typeof buildChristmasTree>, gifts: ReturnType<typeof buildGift>[],
  cabin: ReturnType<typeof buildCabin>, village: ReturnType<typeof buildVillage>, pond: Group, shop: Group,
  room: (place?: 'hall' | 'bakery') => void, hooks: Hooks, finish: () => void, playing: () => boolean) {
  let roaming = false;
  const snapshot = () => ({ roaming, pos: camera.position.clone(), target: controls.target.clone() });
  type Pose = ReturnType<typeof snapshot>;
  let saved: Pose | undefined;
  let flight: { from: Pose; to: Pose; time: number; walking?: boolean } | undefined;
  let gift: typeof gifts[number] | undefined;
  let pulse = 0;
  let stop = 0;
  let selected: Place | undefined;
  const sparks = new Group();
  const dot = new SphereGeometry(0.026, 6, 4);
  const gold = new MeshBasicNodeMaterial({ color: 0xffcf75 });
  gold.color.multiplyScalar(3);
  for (let i = 0; i < 24; i++) sparks.add(new Mesh(dot, gold));
  sparks.visible = false;
  let burst = 0;
  function sparkle(at: Vector3) {
    sparks.position.copy(at);
    burst = hooks.reduced() ? 0 : 1;
    hooks.chime();
  }
  const cabinBright = cabin.windowMaterial.color.clone().multiplyScalar(1.35);
  const postBright = village.postWindow.color.clone().multiplyScalar(1.25);
  const cabinColor = cabin.windowMaterial.color.clone();
  const postColor = village.postWindow.color.clone();
  function closeGift() {
    if (gift) gift.hinge.rotation.x = 0;
    gift = undefined;
  }
  let doorstep: { pose: Pose; place: Place | undefined } | undefined;
  function exitRoom() {
    if (!doorstep) return;
    const { pose, place } = doorstep;
    doorstep = undefined;
    room();
    camera.position.copy(pose.pos);
    controls.target.copy(pose.target);
    camera.lookAt(controls.target);
    selected = place;
    if (place === 'stalls') hooks.onStop(stop);
    controls.enabled = false;
    hooks.onPanel(place ?? null);
  }
  const free = navigation(ctx, camera, controls.target, village.sites,
    () => !doorstep && !hooks.paused(), (widen = true) => {
      interrupt();
      if (widen) roaming = true;
      if (selected || gift || saved) {
        closeGift();
        saved = selected = undefined;
        hooks.onPanel(null);
      }
    });
  function reset() {
    free.reset();
    roaming = false;
    exitRoom();
    closeGift();
    selected = saved = flight = undefined;
    pulse = burst = 0;
    sparks.visible = false;
    tree.star.material.emissiveIntensity = 2.6;
    tree.setWave(-1);
    cabin.windowMaterial.color.copy(cabinColor);
    village.postWindow.color.copy(postColor);
    hooks.onPanel(null);
  }
  function act(action: Action, box = gifts[0]) {
    if (hooks.paused() && action !== 'back') return;
    finish();
    free.reset();
    if (action === 'walk') {
      exitRoom();
      if (flight) {
        camera.position.copy(flight.to.pos);
        camera.lookAt(flight.to.target);
      }
      free.walk();
      return;
    }
    if (action === 'skip') {
      reset();
      camera.position.set(...views.plaza[2]);
      controls.target.set(...views.plaza[3]);
      camera.lookAt(controls.target);
      controls.enabled = false;
      return;
    }
    if (action === 'hall' || action === 'bakery') {
      closeGift();
      doorstep ??= { pose: flight?.to ?? snapshot(), place: selected };
      selected = action;
      flight = undefined;
      room(action);
      camera.position.set(...views[action][2]);
      controls.target.set(...views[action][3]);
      camera.lookAt(controls.target);
      controls.enabled = true;
      hooks.onPanel(action);
      hooks.chime();
      return;
    }
    if (doorstep) {
      exitRoom();
      if (action === 'back') return;
    }
    if (selected && (action === 'star' || action === 'gift') && selected !== 'plaza') {
      act('plaza');
    }
    if (action === 'star') {
      if (pulse > 0) return;
      pulse = 1;
      sparkle(tree.star.getWorldPosition(new Vector3()));
      return;
    }
    if (action === 'gift') {
      if (gift) return;
      gift = box;
      sparkle(box.group.position.clone().add(new Vector3(0, box.hinge.position.y * box.group.scale.y, 0)));
      hooks.onPanel('gift');
      return;
    }
    if (gift) {
      closeGift();
      if (action === 'back') {
        hooks.onPanel(selected ?? null);
        return;
      }
    }
    if (action === 'forward' || action === 'reverse') {
      if (selected !== 'stalls' || (flight && !flight.walking)) return;
      stop = Math.max(0, Math.min(5, stop + (action === 'forward' ? 1 : -1)));
      hooks.onStop(stop);
      const z = 9 - stop * 3.5;
      controls.enabled = false;
      flight = {
        from: snapshot(), time: 0, walking: true,
        to: { roaming: false, pos: new Vector3(-21, eyeHeight, z), target: new Vector3(-21, 1.53, z - 7) },
      };
      return;
    }
    let to: Pose;
    if (action === 'back') {
      if (!saved) return;
      to = saved;
      saved = selected = undefined;
      roaming = to.roaming;
    } else {
      if (selected === action) { hooks.onPanel(selected); return; }
      saved ??= snapshot();
      roaming = false;
      stop = 0;
      hooks.onStop(action === 'stalls' ? null : stop);
      selected = action;
      const [, , pos, target] = views[action];
      to = { roaming: false, pos: new Vector3(...pos), target: new Vector3(...target) };
      hooks.chime();
    }
    hooks.onPanel(selected ?? null);
    controls.enabled = false;
    flight = { from: snapshot(), to, time: 0 };
  }

  const ray = new Raycaster();
  const roots: Object3D[] = [tree.group, cabin.group, village.group, pond, shop, ...gifts.map(g => g.group)];
  const fingers = new Set<number>();
  let tap: PointerEvent | undefined;
  function interrupt() {
    if (hooks.paused()) return;
    finish();
    if (selected === 'stalls' && flight && !flight.walking) {
      selected = saved = undefined;
      hooks.onPanel(null);
    }
    flight = undefined;
    controls.enabled = !!doorstep;
  }
  function down(event: PointerEvent) {
    if (hooks.paused()) return;
    fingers.add(event.pointerId);
    tap = !playing() && fingers.size === 1 && event.button === 0 ? event : undefined;
    interrupt();
  }
  function move(event: PointerEvent) {
    if (tap && Math.hypot(tap.clientX - event.clientX, tap.clientY - event.clientY) > 6) tap = undefined;
  }
  function up(event: PointerEvent) {
    fingers.delete(event.pointerId);
    move(event);
    const start = tap;
    tap = undefined;
    if (doorstep || hooks.paused() || event.type !== 'pointerup' || !start || event.timeStamp - start.timeStamp > 550) return;
    const rect = ctx.canvas.getBoundingClientRect();
    ray.setFromCamera(new Vector2((event.clientX - rect.left) / rect.width * 2 - 1,
      1 - (event.clientY - rect.top) / rect.height * 2), camera);
    const hit = ray.intersectObjects(roots)[0];
    if (!hit) return;
    if (hit.object === tree.star) return act('star');
    const dest = hit.object.userData.destinations?.[hit.instanceId ?? -1];
    if (dest) return act(dest);
    for (let node: Object3D | null = hit.object; node; node = node.parent) {
      if (node === cabin.group) return act('cabin');
      if (node === pond) return act('lake');
      const box = gifts.find(g => g.group === node);
      if (box) return act('gift', box);
    }
  }
  const { canvas } = ctx;
  canvas.addEventListener('pointerdown', down, true);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  ctx.bag.onDispose(() => {
    canvas.removeEventListener('pointerdown', down, true);
    canvas.removeEventListener('pointermove', move);
    canvas.removeEventListener('pointerup', up);
    canvas.removeEventListener('pointercancel', up);
  });

  function update(dt: number) {
    let walked = 0;
    if (flight) {
      const oldZ = camera.position.z;
      const { from, to } = flight;
      flight.time = hooks.reduced() ? 1 : Math.min(1, flight.time + dt / (flight.walking ? 1.25 : 2.2));
      const t = (1 - Math.cos(Math.PI * flight.time)) / 2;
      const overRidge = Math.min(from.pos.z, to.pos.z) <= -34;
      const travel = overRidge ? t * t * (3 - 2 * t) : t;
      camera.position.lerpVectors(from.pos, to.pos, travel);
      // Rise over the tree and rooftops before descending into the next lane.
      if (!flight.walking) {
        const arc = Math.max(0, Math.sin(Math.PI * t));
        camera.position.y += overRidge ? 25 * Math.sqrt(arc) : arc * Math.min(16, from.pos.distanceTo(to.pos) * 0.58);
      }
      controls.target.lerpVectors(from.target, to.target, travel);
      camera.lookAt(controls.target);
      if (flight.walking && !hooks.reduced()) walked = Math.abs(camera.position.z - oldZ);
      if (flight.time === 1) {
        if (selected === 'stalls') hooks.onStop(stop);
        flight = undefined;
      }
    } else if (doorstep) controls.update();
    else walked = free.update(dt);
    if (gift) gift.hinge.rotation.x = hooks.reduced() ? -1.8 : Math.max(-1.8, gift.hinge.rotation.x - dt * 4);
    const gain = 1 - Math.exp(-dt * 5);
    cabin.windowMaterial.color.lerp(selected === 'cabin' ? cabinBright : cabinColor, gain);
    village.postWindow.color.lerp(selected === 'post' ? postBright : postColor, gain);
    if (pulse > 0) {
      pulse = Math.max(0, pulse - dt / 2.1);
      tree.star.material.emissiveIntensity = 2.6 + pulse * 7;
      tree.setWave(hooks.reduced() ? -1 : pulse * 10 - 1);
    }
    burst = Math.max(0, burst - dt);
    sparks.visible = burst > 0;
    if (burst) sparks.children.forEach((spark, i) => {
      const t = 1 - burst;
      spark.position.set(Math.sin(i * 2.4) * t, t * (1 + i % 5 * 0.36) - t * t, Math.cos(i * 2.4) * t);
      spark.scale.setScalar(burst);
    });
    return walked;
  }
  return { act, update, reset, sparks, isRoaming: () => roaming, steer: free.steer, stopMoving: free.reset };
}
