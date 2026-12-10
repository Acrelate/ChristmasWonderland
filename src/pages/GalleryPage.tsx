import { SiteFooter, SiteHeader } from '@/components/SiteChrome';
import DioramaCard from '@/components/DioramaCard';
import { scenes } from '@/app/scene-registry';

const CRAFT_NOTES = [
  { label: 'Renderer', value: 'Three.js WebGPU · TSL node materials' },
  { label: 'Fallback', value: 'Automatic WebGL2 backend' },
  { label: 'Weather', value: 'GPU snowfall, aurora, chimney smoke' },
  { label: 'Surfaces', value: 'Procedural snow, ice reflection, warm lanterns' },
  { label: 'Sound', value: 'Synthesized winter soundscape · Web Audio' },
  { label: 'Camera', value: 'Cinematic dolly, then free orbit' },
];

export default function GalleryPage() {
  return (
    <div className="relative min-h-dvh">
      <div className="gallery-aurora" />
      <SiteHeader />

      <div className="relative z-10 mx-auto max-w-[1360px] px-4 sm:px-8 lg:px-10">
        <section className="grid grid-cols-1 gap-8 pb-14 pt-16 lg:grid-cols-12 lg:gap-10 lg:pt-24">
          <div className="vitrine-reveal lg:col-span-7">
            <p className="mb-5 font-mono text-[11px] tracking-[0.22em] text-gold">
              A LITTLE MAGIC FOR THE HOLIDAYS
            </p>
            <h1 className="text-[clamp(2.15rem,3.5vw,3.15rem)] font-medium leading-[1.06] tracking-[-0.04em]">
              Real-time worlds,
              <br />
              rendered live.
            </h1>
          </div>
          <div className="vitrine-reveal flex flex-col justify-end gap-4 lg:col-span-5" style={{ animationDelay: '120ms' }}>
            <p className="max-w-md text-[15px] leading-relaxed text-ink-secondary">
              A winter vignette built entirely in code — every snowflake, lantern and pine needle is
              rendered live on your GPU. Nothing here is a video.
            </p>
            <p className="max-w-md text-[13px] leading-relaxed text-ink-faint">
              一整个雪夜，由代码实时绘成。点进场景，等一场雪落进心里。
            </p>
          </div>
        </section>

        <main className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-7">
          <div className="lg:col-span-8">
            {scenes.map((scene, index) => (
              <DioramaCard key={scene.meta.id} scene={scene} index={index} />
            ))}
          </div>
          <aside
            className="vitrine-reveal rounded-2xl border border-[var(--hairline)] bg-surface p-6 lg:col-span-4"
            style={{ animationDelay: '200ms' }}
          >
            <h2 className="text-[13px] font-medium tracking-[0.14em] text-ink-secondary">INSIDE THIS WORLD</h2>
            <dl className="mt-5 flex flex-col gap-4">
              {CRAFT_NOTES.map((note) => (
                <div key={note.label} className="flex flex-col gap-1 border-b border-[var(--hairline)] pb-4 last:border-0 last:pb-0">
                  <dt className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-faint">{note.label}</dt>
                  <dd className="text-[13px] leading-relaxed text-ink-secondary">{note.value}</dd>
                </div>
              ))}
            </dl>
          </aside>
        </main>
      </div>

      <SiteFooter />
    </div>
  );
}
