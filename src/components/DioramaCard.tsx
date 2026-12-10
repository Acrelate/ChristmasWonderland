import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router';
import { withBaseUrl } from '@/app/scene-registry';
import type { RegisteredScene } from '@/app/scene-types';

export default function DioramaCard({ scene, index = 0 }: { scene: RegisteredScene; index?: number }) {
  const [posterFailed, setPosterFailed] = useState(false);
  const { meta } = scene;

  return (
    <article
      className="vitrine-card vitrine-reveal group relative flex flex-col overflow-hidden rounded-2xl"
      style={{ animationDelay: `${80 + index * 55}ms` }}
      onMouseEnter={() => void scene.preload()}
    >
      <Link to={scene.route} className="block outline-none" aria-label={`Explore ${meta.title}`}>
        <div
          className="relative aspect-[16/10] overflow-hidden"
          style={{ background: meta.backgroundColor }}
        >
          {!posterFailed && (
            <img
              src={withBaseUrl(meta.poster)}
              alt={`${meta.title} preview`}
              loading="lazy"
              onError={() => setPosterFailed(true)}
              className="card-poster absolute inset-0 h-full w-full object-cover"
            />
          )}
          <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/55 to-transparent" />
          <span className="badge absolute left-4 top-4 !border-white/15 !bg-black/35 !text-white/75 backdrop-blur-md">
            {meta.category}
          </span>
        </div>
      </Link>

      <div className="flex flex-1 flex-col gap-2 px-5 pb-4 pt-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="truncate text-[15px] font-medium tracking-[-0.01em]">{meta.title}</h2>
          <span className="shrink-0 text-[12px] text-ink-faint">{meta.titleZh}</span>
        </div>
        <p className="line-clamp-2 text-[13px] leading-relaxed text-ink-secondary">{meta.subtitle}</p>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {meta.tags.map((tag) => (
            <span key={tag} className="badge">
              {tag}
            </span>
          ))}
        </div>
      </div>

      <div className="flex h-12 items-center justify-between border-t border-[var(--hairline)] px-5">
        <span className="font-mono text-[11px] text-ink-faint">Three.js · WebGPU / TSL</span>
        <Link
          to={scene.route}
          className="flex items-center gap-1.5 text-[13px] text-ink-secondary transition-colors group-hover:text-gold"
        >
          Explore
          <ArrowRight className="size-3.5 transition-transform duration-300 group-hover:translate-x-0.5" />
        </Link>
      </div>
    </article>
  );
}
