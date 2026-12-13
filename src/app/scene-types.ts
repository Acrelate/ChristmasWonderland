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
  Component: LazyExoticComponent<ComponentType>;
}
