import { createContext, useContext } from 'react';

export type RenderBackend = 'webgpu' | 'webgl2';

export interface SceneRuntime {
  ready: boolean;
  setMuted: (muted: boolean) => void;
  paused: boolean;
  muted: boolean;
  hudVisible: boolean;
  backend: RenderBackend | null;
  /** Increments when the user asks to replay the cinematic. */
  replayToken: number;
  cinematicEnded: boolean;
  setBackend: (backend: RenderBackend) => void;
  setReady: () => void;
  setCinematicEnded: (ended: boolean) => void;
  reportError: (message: string) => void;
}

export const SceneRuntimeContext = createContext<SceneRuntime | null>(null);

export function useSceneRuntime() {
  const runtime = useContext(SceneRuntimeContext);
  if (!runtime) throw new Error('useSceneRuntime must be used inside SceneShell');
  return runtime;
}
