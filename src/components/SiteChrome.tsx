import { ArrowUpRight, Github, Snowflake } from 'lucide-react';
import { Link } from 'react-router';

export function SiteHeader() {
  return (
    <header className="relative z-10 border-b border-[var(--hairline)]">
      <div className="mx-auto flex h-16 max-w-[1360px] items-center justify-between px-4 sm:px-8 lg:px-10">
        <Link to="/" className="group flex items-center gap-2.5">
          <Snowflake className="size-4 text-gold transition-transform duration-500 group-hover:rotate-90" />
          <span className="text-[13px] font-semibold tracking-[0.18em]">
            CHRISTMAS <span className="text-ink-secondary">WONDERLAND</span>
          </span>
        </Link>
        <nav className="flex items-center gap-5 text-[13px] text-ink-secondary">
          <span className="hidden items-center gap-2 sm:flex">
            <span className="size-1.5 rounded-full bg-success" />
            <span className="font-mono text-[11px]">Rendered live · WebGPU / WebGL2</span>
          </span>
          <a
            href="https://github.com/Acrelate/ChristmasWonderland"
            target="_blank"
            rel="noreferrer"
            aria-label="GitHub repository"
            className="transition-colors hover:text-ink"
          >
            <Github className="size-4" />
          </a>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="relative z-10 mt-20 border-t border-[var(--hairline)]">
      <div className="mx-auto flex max-w-[1360px] flex-col gap-3 px-4 py-8 text-[12px] text-ink-faint sm:flex-row sm:items-center sm:justify-between sm:px-8 lg:px-10">
        <p>
          © 2026 Christmas Wonderland · MIT · Inspired by{' '}
          <a
            href="https://github.com/felixpy/vitrine"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-0.5 text-ink-secondary transition-colors hover:text-gold"
          >
            Vitrine <ArrowUpRight className="size-3" />
          </a>
        </p>
        <p className="font-mono text-[11px]">Made of light, snow & wonder — no video files, just code.</p>
      </div>
    </footer>
  );
}
