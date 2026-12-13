import type { WebGPURenderer } from 'three/webgpu';
import type { DisposableBag } from '@/engine/core/disposable';

/** Opt-in, local only. Report frame submissions, not GPU completion times. */
export function monitor(renderer: WebGPURenderer, host: HTMLElement, bag: DisposableBag) {
  const mounted = performance.now();
  const panel = document.createElement('output');
  panel.style.cssText = 'position:absolute;inset:26% auto auto 4px;z-index:15;pointer-events:none;background:#061021df;color:white;font:11px monospace;max-width:96%;padding:6px';
  host.append(panel);
  renderer.info.autoReset = false;
  bag.onDispose(() => panel.remove());
  let last = 0, start = 0, first = 0;
  let intervals: number[] = [];
  const clear = () => { last = start = 0; intervals = []; };
  document.addEventListener('visibilitychange', clear);
  bag.onDispose(() => document.removeEventListener('visibilitychange', clear));
  return {
    clear,
    frame() {
      const now = performance.now();
      first ||= now;
      if (!last) {
        start = last = now;
        return;
      }
      if (now - last > 5000) {
        start = last = now;
        intervals = [];
        return;
      }
      intervals.push(now - last);
      last = now;
      const ms = now - start;
      if (ms < 5000) return;
      const { render, memory } = renderer.info;
      const n = intervals.length;
      intervals.sort((a, b) => a - b);
      const canvas = renderer.domElement;
      panel.textContent = [
        canvas.width + 'x' + canvas.height + ' DPR ' + renderer.getPixelRatio(),
        'first ' + Math.round(first - mounted) + 'ms',
        Math.round((now - first) / 1000) + 's',
        (n * 1000 / ms).toFixed(1) + ' fps (' + n + ')',
        'p50/p95 ' + [0.5, 0.95].map(p => Math.round(intervals[Math.ceil(n * p) - 1])).join('/') + 'ms',
        render.drawCalls + ' draws', render.triangles + ' tris',
        memory.geometries + ' geo', memory.textures + ' tex',
        (memory.total / 1048576).toFixed(1) + ' MiB',
      ].join(' · ');
      start = now;
      intervals = [];
    },
  };
}
