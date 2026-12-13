import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Expand,
  Pause,
  Play,
  RotateCcw,
  Snowflake,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { Link } from 'react-router';
import type { RegisteredScene } from '@/app/scene-types';
import { SceneRuntimeContext, type RenderBackend, type SceneRuntime } from '@/engine/core/scene-context';
import SceneErrorBoundary from '@/components/SceneErrorBoundary';

export default function SceneShell({ scene }: { scene: RegisteredScene }) {
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(true);
  const [hudVisible, setHudVisible] = useState(true);
  const [backend, setBackend] = useState<RenderBackend | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [replayToken, setReplayToken] = useState(0);
  const [cinematicEnded, setCinematicEnded] = useState(false);
  const [blessingDismissed, setBlessingDismissed] = useState(false);

  const replay = useCallback(() => {
    setReplayToken((token) => token + 1);
    setCinematicEnded(false);
    setBlessingDismissed(false);
    setPaused(false);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen().catch(() => undefined);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat) return;
      switch (event.key.toLowerCase()) {
        case ' ':
          event.preventDefault();
          setPaused((value) => !value);
          break;
        case 'm':
          setMuted((value) => !value);
          break;
        case 'f':
          toggleFullscreen();
          break;
        case 'h':
          setHudVisible((value) => !value);
          break;
        case 'r':
          replay();
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [replay, toggleFullscreen]);

  const runtime = useMemo<SceneRuntime>(
    () => ({
      paused,
      muted,
      hudVisible,
      backend,
      replayToken,
      cinematicEnded,
      setBackend,
      setReady: () => setReady(true),
      setCinematicEnded,
      reportError: setError,
    }),
    [paused, muted, hudVisible, backend, replayToken, cinematicEnded],
  );

  const { meta, Component: SceneComponent } = scene;

  return (
    <SceneRuntimeContext.Provider value={runtime}>
      <div className="scene-stage text-ink">
        <SceneErrorBoundary onError={setError}>
          <Suspense fallback={null}>
            <SceneComponent />
          </Suspense>
        </SceneErrorBoundary>

        {/* Loading veil */}
        {!ready && !error && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-5 bg-[#0a1622]">
            <Snowflake className="size-6 animate-spin text-gold [animation-duration:6s]" />
            <p className="font-mono text-[11px] tracking-[0.24em] text-ink-secondary">
              Christmas Wonderland
            </p>
            <p className="text-[12px] text-ink-faint">{backend ? '铺开雪地，等待第一帧…' : '正在点亮街灯…'}</p>
          </div>
        )}

        {error && (
          <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-5 bg-black px-6 text-center">
            <p className="font-mono text-[11px] tracking-[0.24em] text-ink-faint">RENDERER UNAVAILABLE</p>
            <p className="max-w-md text-[14px] leading-relaxed text-ink-secondary">
              This world needs a browser with WebGPU or WebGL2 enabled. Try a recent Chrome, Edge or
              Safari with hardware acceleration on.
            </p>
            <button className="hud-button" onClick={() => location.reload()}>重试</button>
            <p className="max-w-md font-mono text-[11px] text-ink-faint">{error}</p>
            <Link to="/gallery" className="hud-button hud-panel rounded-xl px-4 text-[13px]">
              <ArrowLeft className="size-4" /> Back to the gallery
            </Link>
          </div>
        )}

        {/* HUD */}
        {ready && !error && hudVisible && (
          <>
            <div className="absolute inset-x-0 top-0 z-10 flex items-start justify-between max-sm:flex-col max-sm:gap-2 p-4 sm:p-5">
              <div className="flex items-center gap-3">
                <Link to="/gallery" aria-label="Back to gallery" className="hud-button hud-panel">
                  <ArrowLeft className="size-4" />
                </Link>
                <div className="hud-panel max-w-[70vw] rounded-xl px-3.5 py-2 sm:max-w-none">
                  <p className="truncate text-[13px] font-medium leading-tight">{meta.id === 'snowy-christmas-eve' ? 'Christmas Wonderland' : meta.title}</p>
                  <p className="mt-0.5 text-[11px] text-ink-faint">{meta.id === 'snowy-christmas-eve' ? '圣诞奇境小镇 · Acrelate' : meta.titleZh}
                    <span className="block sm:hidden">{backend === 'webgpu' ? 'WebGPU' : 'WebGL2'}</span></p>
                </div>
              </div>
              <div className="flex items-center gap-2 max-sm:ml-12">
                <span className="badge hud-panel max-sm:!hidden !border-transparent">
                  {backend === 'webgpu' ? 'WebGPU · TSL' : 'WebGL2 · TSL'}
                </span>
                <div className="hud-panel flex items-center gap-0.5 rounded-xl p-0.5">
                  <button
                    className="hud-button"
                    data-active={!muted}
                    onClick={() => setMuted((value) => !value)}
                    aria-label={muted ? 'Unmute soundscape' : 'Mute soundscape'}
                    title="Soundscape (M)"
                  >
                    {muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
                  </button>
                  <button
                    className="hud-button"
                    onClick={() => setPaused((value) => !value)}
                    aria-label={paused ? 'Resume' : 'Pause'}
                    title="Pause (Space)"
                  >
                    {paused ? <Play className="size-4" /> : <Pause className="size-4" />}
                  </button>
                  <button
                    className="hud-button"
                    onClick={toggleFullscreen}
                    aria-label="Toggle fullscreen"
                    title="Fullscreen (F)"
                  >
                    <Expand className="size-4" />
                  </button>
                  <button
                    className="hud-button"
                    onClick={() => setHudVisible(false)}
                    aria-label="Hide interface"
                    title="Hide interface (H)"
                  >
                    <EyeOff className="size-4" />
                  </button>
                </div>
              </div>
            </div>

            <div className="absolute inset-x-0 bottom-0 z-10 flex items-end justify-between gap-3 p-4 sm:p-5">
              <p className="hud-panel hidden rounded-xl px-3.5 py-2 text-[11px] text-ink-secondary md:block">
                {meta.hint}
              </p>
              <div className="flex items-center gap-2">
                <span className="hidden gap-1.5 lg:flex">
                  <span className="hud-key">SPACE</span>
                  <span className="hud-key">M</span>
                  <span className="hud-key">F</span>
                  <span className="hud-key">H</span>
                  <span className="hud-key">R</span>
                </span>
                <button onClick={replay} className="hud-button hud-panel rounded-xl text-[12px]">
                  <RotateCcw className="size-3.5" /> Replay cinematic
                </button>
              </div>
            </div>
          </>
        )}

        {ready && !error && !hudVisible && (
          <button
            className="hud-button hud-panel absolute right-4 top-4 z-10 opacity-40 hover:opacity-100"
            onClick={() => setHudVisible(true)}
            aria-label="Show interface"
            title="Show interface (H)"
          >
            <Eye className="size-4" />
          </button>
        )}

        {/* Blessing, revealed after the cinematic */}
        {hudVisible && cinematicEnded && !blessingDismissed && !error && (
          <div className="fade-slow pointer-events-none absolute inset-x-0 bottom-16 z-10 flex flex-col items-center gap-2 px-6 text-center opacity-100 sm:bottom-24">
            <p className="text-[clamp(1rem,1.8vw,1.45rem)] font-medium tracking-[0.08em] text-white/95">
              Merry Christmas
            </p>
            <p className="blessing text-[clamp(0.85rem,1.5vw,1.05rem)] leading-relaxed text-white/75">
              但愿这个冬天，爱与好运同在。祝眉目舒展，顺问冬安。
            </p>
            <button
              className="hud-button pointer-events-auto mt-1 opacity-50 hover:opacity-100"
              onClick={() => setBlessingDismissed(true)}
              aria-label="Dismiss blessing"
            >
              <X className="size-3.5" />
            </button>
          </div>
        )}
      </div>
    </SceneRuntimeContext.Provider>
  );
}
