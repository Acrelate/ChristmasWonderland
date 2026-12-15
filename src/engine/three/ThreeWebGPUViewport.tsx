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
  requestRender: () => void;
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
  /** Save the next rendered frame, when the scene supports it. */
  capture?: (done: (blob: Blob | null) => void) => void;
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

        let redraw = false;
        const controller = await setupRef.current({
          renderer,
          canvas,
          isWebGPU,
          width: host.clientWidth,
          height: host.clientHeight,
          bag,
          requestRender: () => { redraw = true; },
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
          redraw = true;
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
          // Repaint a paused frame without advancing controls, walking or effects.
          if (!announced || !pausedRef.current || dt || seek) controller.update(dt, elapsed);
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
          if (announced && pausedRef.current && !redraw) { metrics?.clear(); return; }
          redraw = false;
          void draw(pausedRef.current ? 0 : dt).catch(fail);
        };
        // Deterministic stepping for QA/recording and throttled embedded browsers.
        const stage = {
          viewpoint: () => ({ position: controller.camera.position.toArray(), rotation: controller.camera.quaternion.toArray() }),
          step: (dt = 1 / 60) => draw(dt),
          setTime: (time: number) => draw(0, time, true),
          backend: (isWebGPU ? 'webgpu' : 'webgl2') as RenderBackend,
          ...(import.meta.env.DEV ? {
            scene: controller.scene,
            camera: controller.camera,
            renderer,
            act: (action: string) => (controller as { act?: (action: string) => void }).act?.(action),
            // Renders one frame and resolves with a JPEG of the canvas alone. It
            // copies the swap chain texture, so it also works while the tab is
            // hidden and toBlob() would return black.
            async snapshot(quality = 0.86) {
              await draw(0);
              const device = (renderer!.backend as { device?: GPUDevice }).device;
              const context = canvas.getContext('webgpu');
              if (!device || !context) return null;
              const texture = context.getCurrentTexture();
              const width = texture.width, height = texture.height;
              const bytesPerRow = Math.ceil(width * 4 / 256) * 256;
              const buffer = device.createBuffer({ size: bytesPerRow * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
              try {
                const encoder = device.createCommandEncoder();
                encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow }, { width, height });
                device.queue.submit([encoder.finish()]);
                await buffer.mapAsync(GPUMapMode.READ);
                const source = new Uint8Array(buffer.getMappedRange());
                const bgra = texture.format.startsWith('bgra');
                const page = document.createElement('canvas');
                page.width = width; page.height = height;
                const ctx2d = page.getContext('2d')!;
                const image = ctx2d.createImageData(width, height);
                for (let y = 0; y < height; y++) {
                  const row = y * bytesPerRow, out = y * width * 4;
                  for (let x = 0; x < width; x++) {
                    const s = row + x * 4, o = out + x * 4;
                    image.data[o] = source[s + (bgra ? 2 : 0)];
                    image.data[o + 1] = source[s + 1];
                    image.data[o + 2] = source[s + (bgra ? 0 : 2)];
                    image.data[o + 3] = 255;
                  }
                }
                ctx2d.putImageData(image, 0, 0);
                return page.toDataURL('image/jpeg', quality);
              } finally {
                buffer.destroy();
              }
            },
          } : {}),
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
