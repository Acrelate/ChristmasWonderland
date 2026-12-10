# Christmas Wonderland

**Real-time worlds, rendered live.** A lantern-lit Christmas Eve, built entirely in code — every snowflake, pine needle and reflection is rendered live on your GPU. Nothing here is a video.

Inspired by [Vitrine](https://github.com/felixpy/vitrine), this project pairs a dark gallery with a flagship real-time 3D scene: **Snowy Christmas Eve · 雪夜圣诞**.

## The world

- **A 7 m Christmas tree** — seven snowy tiers, a golden spiral garland, ruby/champagne/ice baubles, HDR fairy lights and a glowing star topper.
- **A lantern-lit path** leading past warm stone lanterns to a timber cabin with mullioned glowing windows and drifting chimney smoke.
- **Weather & sky** — 9,000 vertex-animated snowflakes, twinkling stars and two soft aurora ribbons.
- **A frozen pond** with real planar reflection and subtle ice cracks.
- **A cinematic dolly** (10 s: approach → orbit → pull-back), then free orbit. A blessing fades in at the end: *Merry Christmas · 但愿这个冬天，爱与好运同在。*
- **A synthesized soundscape** — filtered-noise wind, an original music-box motif and an algorithmic "fresh snow" convolution reverb. No audio assets.

## Tech stack

- **Three.js 0.187 WebGPU + TSL** node materials (automatic **WebGL2 fallback**)
- **React 19 + TypeScript + Vite 8 + Tailwind 4**, pnpm (Node ≥ 22)
- **Web Audio** procedural soundscape
- Zero runtime CDN dependencies; all geometry and textures are procedural.

## Run locally

```bash
pnpm install
pnpm dev        # http://localhost:5173
```

```bash
pnpm typecheck  # strict TypeScript
pnpm build      # production build → dist/
pnpm preview    # serve the production build
```

> Windows note: on exFAT drives pnpm's symlinks fail — this repo pins `node-linker=hoisted` in `.npmrc` to avoid that.

## Controls

| Input | Result |
| --- | --- |
| Drag / scroll | Orbit / zoom (hands over from the cinematic on first drag) |
| `Space` | Pause / resume |
| `M` | Toggle the soundscape (starts muted, unlocks on your gesture) |
| `F` | Fullscreen |
| `H` | Hide / show the HUD |
| `R` | Replay the cinematic |

### Debug & QA URL parameters

| Parameter | Effect |
| --- | --- |
| `?webgl=1` | Force the WebGL2 backend (bloom post-processing is skipped there; AgX still applies) |
| `?nopost=1` | Disable post-processing on any backend |
| `?noice=1` | Replace the reflective pond with a plain ice material |

`window.__STAGE__` exposes deterministic stepping for throttled embedded browsers and QA: `await __STAGE__.step(dt)` advances simulation time and renders one frame. Some in-app browsers freeze `requestAnimationFrame`; use stepping there instead of judging the live playback.

## Project structure

```text
src/
├── main.tsx / styles/index.css
├── app/                 # HashRouter, scene registry (eager meta + lazy scenes)
├── components/          # Gallery chrome, DioramaCard, SceneShell (HUD), ErrorBoundary
├── pages/               # GalleryPage, SceneRoutePage
├── engine/
│   ├── core/            # DisposableBag, scene runtime context, soundscape
│   └── three/           # ThreeWebGPUViewport (renderer lifecycle), dispose helpers
└── scenes/snowy-christmas-eve/
    ├── meta.ts          # Gallery card metadata
    ├── index.tsx        # React adapter: viewport, sound, replay
    ├── scene.ts         # Assembly, lighting, cinematography, post-processing
    ├── geometry.ts      # Tree, cabin, lanterns, forest, terrain, mountains
    ├── textures.ts      # Seeded canvas textures (wood, windows, soft dots)
    └── fx.ts            # Snowfall, stars, aurora, ice reflection, chimney smoke
```

Add a scene by creating `src/scenes/<id>/{meta.ts,index.tsx}` — the registry discovers it automatically.

## Deployment

GitHub Pages, via `.github/workflows/deploy-pages.yml`: pnpm install → `pnpm build` → publish `dist/`. The Vite `base` is `/ChristmasWonderland/` in production (override with `VITE_BASE_PATH`); routing uses a `HashRouter` so deep links work on static hosting.

## History & credits

The earlier interactive aurora-tree page lives in this repository's Git history; the noel.js particle film grew into its own project. Architecture and visual direction inspired by [Vitrine](https://github.com/felixpy/vitrine) (MIT, © Felix Yang).

## License

MIT
