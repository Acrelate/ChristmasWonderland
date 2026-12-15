import { MathUtils, Vector2, Vector3, type PerspectiveCamera } from 'three/webgpu';
import type { ViewportContext } from '@/engine/three/ThreeWebGPUViewport';
import { heightAt } from './terrain.ts';

export interface Footprint {
  x: number; z: number; cos: number; sin: number; halfWidth: number; halfDepth: number; height: number;
}

const directions = new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyQ', 'KeyE']);
const clamp = MathUtils.clamp;
export const eyeHeight = 1.68;

// Outdoor navigation shares the camera and look target with guided shots.
// A short horizontal step slides along walls instead of clipping through them.
export function navigation(ctx: ViewportContext, camera: PerspectiveCamera, target: Vector3, sites: Footprint[],
  enabled: () => boolean, takeControl: (widen?: boolean) => void) {
  const keys = new Set<string>();
  const pointers = new Map<number, Vector2>();
  const stick = new Vector2();
  const direction = new Vector3();
  let lift = 0;
  let fast = false;
  const pos = camera.position;
  function clearance(x: number, z: number) {
    let floor = heightAt(x, z) + eyeHeight;
    const radius = Math.hypot(x, z);
    if (radius < 6) floor = Math.max(floor, 14 - radius * 1.8);
    for (const site of sites) {
      if (floor > site.height) continue;
      const dx = x - site.x, dz = z - site.z;
      if (Math.abs(dx * site.cos - dz * site.sin) < site.halfWidth &&
          Math.abs(dx * site.sin + dz * site.cos) < site.halfDepth) floor = site.height;
    }
    return floor;
  }
  function look(yaw: number, pitch: number) {
    camera.rotation.set(clamp(pitch, -1.45, 1.45), yaw, 0, 'YXZ');
    target.copy(pos).addScaledVector(camera.getWorldDirection(direction), 8);
  }
  function move(dx: number, dy: number, dz: number) {
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy, dz) / 0.16));
    for (let i = 0; i < steps; i++) {
      const x = clamp(pos.x + dx / steps, -46, 46);
      const z = clamp(pos.z + dz / steps, -65, 49);
      const ground = heightAt(pos.x, pos.z) + eyeHeight;
      const follow = pos.y <= ground + 0.02 && dy <= 0;
      if (clearance(x, pos.z) <= pos.y + 0.14) pos.x = x;
      if (clearance(pos.x, z) <= pos.y + 0.14) pos.z = z;
      const floor = clearance(pos.x, pos.z);
      pos.y = clamp(follow ? floor : pos.y + dy / steps, floor, 52);
    }
    target.copy(pos).addScaledVector(camera.getWorldDirection(direction), 8);
  }
  function walk() {
    takeControl();
    camera.getWorldDirection(direction);
    const yaw = Math.atan2(-direction.x, -direction.z);
    // Above a roof, land on the nearest open ground facing the building.
    for (let r = 0; r <= 16; r += 0.5) {
      for (let i = 0; i < (r ? 24 : 1); i++) {
        const angle = yaw + i * Math.PI / 12;
        const x = pos.x + r * Math.sin(angle), z = pos.z + r * Math.cos(angle);
        if (clearance(x, z) > heightAt(x, z) + eyeHeight) continue;
        pos.set(x, heightAt(x, z) + eyeHeight, z);
        look(angle, 0.05);
        return;
      }
    }
  }
  function down(event: KeyboardEvent) {
    if (!enabled() || event.ctrlKey || event.altKey || event.metaKey ||
        event.target instanceof HTMLInputElement || event.isComposing) return;
    fast = event.shiftKey;
    if (!directions.has(event.code)) return;
    event.preventDefault();
    if (!event.repeat) {
      takeControl();
      keys.add(event.code);
    }
  }
  function up(event: KeyboardEvent) {
    fast = event.shiftKey;
    keys.delete(event.code);
  }
  function reset() {
    keys.clear();
    pointers.clear();
    stick.set(0, 0);
    lift = 0;
    fast = false;
  }
  function wheel(event: WheelEvent) {
    if (!enabled() || event.ctrlKey) return;
    event.preventDefault();
    dolly(-event.deltaY * (event.deltaMode === 0 ? 0.014 : 0.36));
  }
  function dolly(amount: number) {
    takeControl(false);
    camera.getWorldDirection(direction).multiplyScalar(clamp(amount, -4, 4));
    move(direction.x, direction.y, direction.z);
  }
  function start(event: PointerEvent) {
    if (!enabled() || event.button !== 0) return;
    ctx.canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, new Vector2(event.clientX, event.clientY));
  }
  function drag(event: PointerEvent) {
    const last = pointers.get(event.pointerId);
    if (!last || !enabled()) return;
    const dx = event.clientX - last.x, dy = event.clientY - last.y;
    if (pointers.size === 2) {
      const other = Array.from(pointers.values()).find(p => p !== last)!;
      const old = other.distanceTo(last);
      last.set(event.clientX, event.clientY);
      dolly((other.distanceTo(last) - old) * 0.038);
      return;
    }
    last.set(event.clientX, event.clientY);
    const rate = Math.PI / Math.max(480, ctx.canvas.clientHeight);
    camera.getWorldDirection(direction);
    look(Math.atan2(-direction.x, -direction.z) - dx * rate, Math.asin(clamp(direction.y, -1, 1)) - dy * rate);
  }
  function end(event: PointerEvent) { pointers.delete(event.pointerId); }
  function steer(x: number, forward: number, vertical?: number) {
    if (!enabled()) return;
    if (x || forward || vertical) takeControl();
    if (vertical === undefined) stick.set(x, forward);
    else lift = vertical;
  }
  function update(dt: number) {
    if (!enabled()) { reset(); return 0; }
    const held = (key: string, arrow?: string) => Number(keys.has(key) || (!!arrow && keys.has(arrow)));
    const right = held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft') + stick.x;
    const forward = held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown') + stick.y;
    const liftInput = held('KeyE') - held('KeyQ') + lift;
    const grounded = liftInput <= 0 && pos.y <= heightAt(pos.x, pos.z) + eyeHeight + 0.02;
    const vertical = grounded ? 0 : liftInput;
    if (!right && !forward && !vertical) return 0;
    const { x, z } = pos;
    const speed = grounded ? (fast ? 5.6 : 2.2) : (fast ? 12 : 5);
    const step = Math.min(dt, 0.1) * speed / Math.max(1, Math.hypot(right, forward, vertical));
    camera.getWorldDirection(direction);
    direction.y = 0;
    direction.normalize();
    move((direction.x * forward - direction.z * right) * step, vertical * step,
      (direction.z * forward + direction.x * right) * step);
    return grounded ? Math.hypot(pos.x - x, pos.z - z) : 0;
  }

  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', reset);
  document.addEventListener('visibilitychange', reset);
  ctx.canvas.addEventListener('wheel', wheel, { passive: false });
  ctx.canvas.addEventListener('pointerdown', start);
  ctx.canvas.addEventListener('pointermove', drag);
  ctx.canvas.addEventListener('lostpointercapture', end);
  ctx.canvas.addEventListener('pointerup', end);
  ctx.canvas.addEventListener('pointercancel', end);
  ctx.bag.onDispose(() => {
    window.removeEventListener('keydown', down);
    window.removeEventListener('keyup', up);
    window.removeEventListener('blur', reset);
    document.removeEventListener('visibilitychange', reset);
    ctx.canvas.removeEventListener('wheel', wheel);
    ctx.canvas.removeEventListener('pointerdown', start);
    ctx.canvas.removeEventListener('pointermove', drag);
    ctx.canvas.removeEventListener('lostpointercapture', end);
    ctx.canvas.removeEventListener('pointerup', end);
    ctx.canvas.removeEventListener('pointercancel', end);
  });
  return { update, reset, walk, steer };
}
