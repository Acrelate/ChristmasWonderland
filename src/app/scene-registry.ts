import { lazy, type ComponentType } from 'react';
import type { RegisteredScene, SceneMeta } from '@/app/scene-types';

// Scene metadata is loaded eagerly for the gallery; scene bundles stay lazy.
const metaModules = import.meta.glob('../scenes/*/meta.ts', { eager: true });
const sceneModules = import.meta.glob('../scenes/*/index.tsx');

export const scenes: RegisteredScene[] = Object.entries(metaModules)
  .map(([path, module]) => {
    const id = path.split('/').at(-2) ?? '';
    const meta = (module as { meta: SceneMeta }).meta;
    if (meta.id !== id) throw new Error(`Scene id "${meta.id}" must match directory "${id}"`);
    const loader = sceneModules[path.replace('meta.ts', 'index.tsx')];
    if (!loader) throw new Error(`Scene "${id}" is missing index.tsx`);
    return {
      meta,
      route: `/scenes/${meta.id}`,
      Component: lazy(loader as () => Promise<{ default: ComponentType }>),
      preload: loader,
    };
  })
  .sort((a, b) => b.meta.createdAt.localeCompare(a.meta.createdAt));

export function getSceneById(id: string | undefined) {
  return scenes.find((scene) => scene.meta.id === id);
}

/** Poster URLs live in public/ and must respect the Pages base path. */
export function withBaseUrl(path: string) {
  const base = import.meta.env.BASE_URL || '/';
  return `${base.replace(/\/$/, '')}${path}`;
}
