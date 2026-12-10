import { useCallback, useEffect, useRef } from 'react';
import ThreeWebGPUViewport, {
  type ViewportContext,
} from '@/engine/three/ThreeWebGPUViewport';
import { useSceneRuntime } from '@/engine/core/scene-context';
import { SoundscapeController } from '@/engine/core/soundscape';
import { createSnowyChristmasScene, type SnowyEveHandle } from './scene';

export default function SnowyChristmasEveScene() {
  const runtime = useSceneRuntime();
  const soundRef = useRef<SoundscapeController | null>(null);
  const handleRef = useRef<SnowyEveHandle | null>(null);
  const endRef = useRef(runtime.setCinematicEnded);
  endRef.current = runtime.setCinematicEnded;

  const setup = useCallback((ctx: ViewportContext) => {
    const handle = createSnowyChristmasScene(ctx, {
      onCinematicEnd: () => endRef.current(true),
    });
    handleRef.current = handle;
    return handle;
  }, []);

  useEffect(() => {
    const sound = new SoundscapeController();
    soundRef.current = sound;
    return () => {
      soundRef.current = null;
      void sound.dispose();
    };
  }, []);

  useEffect(() => {
    void soundRef.current?.setMuted(runtime.muted);
  }, [runtime.muted]);

  useEffect(() => {
    handleRef.current?.replay();
  }, [runtime.replayToken]);

  return (
    <ThreeWebGPUViewport
      setup={setup}
      paused={runtime.paused}
      onBackend={runtime.setBackend}
      onReady={runtime.setReady}
      onError={runtime.reportError}
    />
  );
}
