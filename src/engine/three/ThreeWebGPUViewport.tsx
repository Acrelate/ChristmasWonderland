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
        await renderer.init();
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
          const { clientWidth: width, clientHeight: height } = host;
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
          if (controller.render) await controller.render();
          else await renderer?.render(controller.scene, controller.camera);
          if (!announced) {
            announced = true;
            callbacksRef.current.onReady();
          }
        };
        const loop = (now: number) => {
          if (disposed) return;
          frameId = requestAnimationFrame(loop);
          const dt = Math.min((now - last) / 1000, 0.05);
          last = now;
          if (pausedRef.current) return;
          elapsed += dt;
          controller.update(dt, elapsed);
          void renderFrame();
        };
        // Deterministic stepping for QA/recording and throttled embedded browsers.
        const stage = {
          step: async (dt = 1 / 60) => {
            elapsed += dt;
            controller.update(dt, elapsed);
            await renderFrame();
          },
          setTime: async (time: number) => {
            elapsed = time;
            controller.update(0, time);
            await renderFrame();
          },
          backend: (isWebGPU ? 'webgpu' : 'webgl2') as RenderBackend,
        };
        (window as unknown as { __STAGE__?: typeof stage }).__STAGE__ = stage;
        bag.onDispose(() => {
          delete (window as unknown as { __STAGE__?: typeof stage }).__STAGE__;
        });
        frameId = requestAnimationFrame(loop);
      } catch (error) {
        console.error('[wonderland] renderer boot failed', error);
        callbacksRef.current.onError(error instanceof Error ? error.message : String(error));
      }
    };

    void boot();
    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      bag.dispose();
      renderer?.dispose();
    };
  }, []);

  return <div ref={hostRef} className="absolute inset-0" />;
}
