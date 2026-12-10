import type { ComponentType, LazyExoticComponent } from 'react';

export interface SceneMeta {
  /** Directory name and route id, kebab-case. */
  id: string;
  title: string;
  /** Chinese companion title shown under the English one. */
  titleZh: string;
  category: string;
  subtitle: string;
  poster: string;
  backgroundColor: string;
  tags: string[];
  /** Short interaction hint shown on the scene HUD. */
  hint: string;
  createdAt: string;
}

export interface RegisteredScene {
  meta: SceneMeta;
  route: string;
  Component: LazyExoticComponent<ComponentType>;
  /** Starts fetching the lazy scene chunk; module caching makes it idempotent. */
  preload: () => Promise<unknown>;
}
