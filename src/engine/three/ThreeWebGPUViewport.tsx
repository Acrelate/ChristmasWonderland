import { useEffect, useRef } from 'react';
import {
  AgXToneMapping,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  WebGPURenderer,
} from 'three/webgpu';
import type { RenderBackend } from '@/engine/core/scene-context';
import { DisposableBag } from '@/engine/core/disposable';
import { monitor } from './metrics';
import { disposeObject } from '@/engine/three/dispose';

export interface ViewportContext {
  renderer: WebGPURenderer;
  canvas: HTMLCanvasElement;
  isWebGPU: boolean;
  width: number;
  height: number;
  bag: DisposableBag;
}

export interface SceneController {
  scene: Scene;
  camera: PerspectiveCamera;
  /** Advance simulation time; dt is clamped and zero while paused. */
  update: (dt: number, elapsed: number) => void;
  /** Custom render path (e.g. post-processing). Defaults to renderer.render. */
  seek?: (time: number) => void;
  render?: () => void | Promise<void>;
  resize?: (width: number, height: number) => void;
}

interface ThreeWebGPUViewportProps {
  setup: (ctx: ViewportContext) => SceneController | Promise<SceneController>;
  paused: boolean;
  onBackend: (backend: RenderBackend) => void;
  onReady: () => void;
  onError: (message: string) => void;
}

/**
 * Owns the WebGPURenderer lifecycle. WebGPURenderer transparently falls back
 * to a WebGL2 backend when WebGPU is unavailable — TSL materials keep working.
 */
export default function ThreeWebGPUViewport({
  setup,
  paused,
  onBackend,
  onReady,
  onError,
}: ThreeWebGPUViewportProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const callbacksRef = useRef({ onBackend, onReady, onError });
  callbacksRef.current = { onBackend, onReady, onError };
  const setupRef = useRef(setup);
  setupRef.current = setup;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let disposed = false;
    let frameId = 0;
    let renderer: WebGPURenderer | null = null;
    const bag = new DisposableBag();

    let active: Promise<unknown> | undefined;
    const stop = () => {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(frameId);
      const release = () => {
        bag.dispose();
        renderer?.dispose();
      };
      if (active) void active.then(release, release);
      else release();
    };
    const fail = (error: unknown) => {
      if (disposed) return;
      stop();
      callbacksRef.current.onError(error instanceof Error ? error.message : String(error));
    };

    const boot = async () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.setAttribute('aria-label', 'Live 3D winter scene');
        host.appendChild(canvas);
        bag.onDispose(() => canvas.remove());

        renderer = new WebGPURenderer({
          canvas,
          antialias: true,
          powerPreference: 'high-performance',
          // ?webgl=1 forces the WebGL2 backend for compatibility testing.
          forceWebGL: new URLSearchParams(window.location.search).has('webgl'),
        });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
        renderer.setSize(host.clientWidth, host.clientHeight);
        renderer.toneMapping = AgXToneMapping;
        renderer.toneMappingExposure = 1.0;
        renderer.outputColorSpace = SRGBColorSpace;
        renderer.onDeviceLost = () => fail('图形设备连接中断，请重试。');
        const lost = () => fail('WebGL 上下文丢失，请重试。');
        canvas.addEventListener('webglcontextlost', lost);
        bag.onDispose(() => canvas.removeEventListener('webglcontextlost', lost));
        const metrics = new URLSearchParams(location.search).has('stats') ? monitor(renderer, host, bag) : null;
        active = renderer.init();
        await active;
        active = undefined;
        if (disposed) return;

        const isWebGPU = Boolean((renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend);
        callbacksRef.current.onBackend(isWebGPU ? 'webgpu' : 'webgl2');

        const controller = await setupRef.current({
          renderer,
          canvas,
          isWebGPU,
          width: host.clientWidth,
          height: host.clientHeight,
          bag,
        });
        if (disposed) {
          disposeObject(controller.scene);
          return;
        }
        bag.onDispose(() => disposeObject(controller.scene));

        const handleResize = () => {
          if (!renderer || disposed) return;
          metrics?.clear();
          const { clientWidth: width, clientHeight: height } = host;
          if (!width || !height) return;
          renderer.setSize(width, height);
          controller.camera.aspect = width / height;
          controller.camera.updateProjectionMatrix();
          controller.resize?.(width, height);
        };
        window.addEventListener('resize', handleResize);
        bag.onDispose(() => window.removeEventListener('resize', handleResize));
        handleResize();

        let last = performance.now();
        let elapsed = 0;
        let announced = false;
        const renderFrame = async () => {
          if (metrics) renderer?.info.reset();
          if (controller.render) await controller.render();
          else await renderer?.render(controller.scene, controller.camera);
          if (!disposed) metrics?.frame();
          if (!disposed && !announced) {
            announced = true;
            callbacksRef.current.onReady();
          }
        };
        const draw = async (dt: number, time = elapsed + dt, seek = false) => {
          if (disposed || active) throw new Error('Viewport unavailable or busy');
          elapsed = time;
          if (seek) controller.seek?.(time);
          controller.update(dt, elapsed);
          active = renderFrame();
          try {
            await active;
          } finally {
            active = undefined;
          }
        };
        const loop = (now: number) => {
          if (disposed) return;
          frameId = requestAnimationFrame(loop);
          if (active) return;
          // Account for skipped frames on slow devices without jumping after tab suspension.
          const dt = Math.max(0, Math.min((now - last) / 1000, 0.25));
          last = now;
          if (announced && pausedRef.current) { metrics?.clear(); return; }
          void draw(pausedRef.current ? 0 : dt).catch(fail);
        };
        // Deterministic stepping for QA/recording and throttled embedded browsers.
        const stage = {
          viewpoint: () => ({ position: controller.camera.position.toArray(), rotation: controller.camera.quaternion.toArray() }),
          step: (dt = 1 / 60) => draw(dt),
          setTime: (time: number) => draw(0, time, true),
          backend: (isWebGPU ? 'webgpu' : 'webgl2') as RenderBackend,
        };
        (window as unknown as { __STAGE__?: typeof stage }).__STAGE__ = stage;
        bag.onDispose(() => {
          const target = window as unknown as { __STAGE__?: typeof stage };
          if (target.__STAGE__ === stage) delete target.__STAGE__;
        });
        frameId = requestAnimationFrame(loop);
      } catch (error) {
        fail(error);
      }
    };

    void boot();
    return stop;
  }, []);

  return <div ref={hostRef} className="absolute inset-0" />;
}
