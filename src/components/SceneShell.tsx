import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft, Trees,
  Eye,
  EyeOff,
  Expand,
  Pause,
  Play,
  RotateCcw,
  Snowflake,
  Volume2,
  VolumeX,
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

  const replay = useCallback(() => {
    setReplayToken((token) => token + 1);
    setCinematicEnded(false);
    setPaused(false);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen().catch(() => undefined);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || event.target instanceof HTMLInputElement ||
        (event.key === ' ' && event.target instanceof HTMLButtonElement)) return;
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
      ready,
      setMuted,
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
    [ready, paused, muted, hudVisible, backend, replayToken, cinematicEnded],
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
          <div className="town-loading absolute inset-0 z-20 flex flex-col items-center justify-center gap-5 bg-[#0a1622]">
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
            <div className="town-header">
              <Link to="/gallery" aria-label="Back to gallery" title="作品集" className="town-sign">
                <span><Trees size={26} strokeWidth={1.35} /></span>
                <div>
                  <strong>{meta.id === 'snowy-christmas-eve' ? '圣诞奇境小镇' : meta.titleZh}</strong>
                  <small>Christmas Wonderland</small>
                </div>
              </Link>
              <div className="town-controls">
                <div className="hud-panel flex items-center">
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
            <div className="town-credit">ACRELATE　✦　{backend === 'webgpu' ? 'WebGPU' : 'WebGL2'}</div>

            <div className="replay-wrap absolute inset-x-0 bottom-0 z-10 flex items-end justify-end gap-3 pointer-events-none p-4 sm:p-5">
              <div className="pointer-events-auto">
                <button onClick={replay} aria-label="重播开场" className="hud-button hud-panel rounded-xl text-[12px] max-[375px]:!size-11">
                  <RotateCcw className="size-3.5" /><span className="max-[375px]:hidden">重播开场</span>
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


      </div>
    </SceneRuntimeContext.Provider>
  );
}
