# Christmas Wonderland · 圣诞奇境小镇

[Open the village](https://acrelate.github.io/ChristmasWonderland/) · [V2 plan](docs/planning/christmas-wonderland-v2-plan.md) · [Local performance report](docs/planning/phase-5-validation.md)

![The plaza on the realism branch, captured in WebGPU](public/previews/realism.png)

[On foot](public/previews/realism-walk.png) · [Market](public/previews/realism-market.png) · [Forest trail](public/previews/realism-trail.png) · [Rendering notes and local measurements](docs/planning/realism-update.md)

The `realism` branch opens straight into a real-time winter village. Follow the lanterns past the market and frozen pond, or skip the opening shot and explore freely. Legacy introduction links open the village directly. The original `#/scenes/snowy-christmas-eve` link still works. The public links reflect the last deployed version.

## Fireside room · 松影平安夜

**壁炉小屋** in the dock or the cabin card opens `#/parlour`. This route loads [xuxufei12’s live Christmas Parlour](https://xuxufei12.github.io/christmas-parlour/) in an isolated cross-origin frame only on request. [Upstream project](https://github.com/xuxufei12/christmas-parlour). Its code and artwork are hosted by the author and are outside this repository’s MIT license. Network access is required. Use **原站打开** if embedding, browser storage or file downloads are restricted.

## Explore

- Choose **北境极光** for the northern skyline or **林间雪径** for the lantern trail. See the [landscape notes and local measurements](docs/planning/winter-landscape.md).
- Open **圣诞邮局 → 进入邮局大厅** for the sorting room, or **冬夜集市 → 进入面包房** for the bakery. Both interiors are generated locally on first entry. Drag to orbit, zoom to inspect the counter and press **返回** to restore your previous view.
- **摊街漫游** offers six stops along the market. **减少动态效果** freezes the pedestrians and oven flicker and skips camera flights.
- Click a gift to lift its lid and read a greeting. Click the star to send a wave of light down the tree.
- Select the cabin or post office to brighten its windows. Use **探索** for keyboard-friendly access to the plaza, cabin, post office, market and pier. **返回** restores the saved view.
- **截图** saves a PNG without the interface. **设置** offers a lighter rendering mode and reduced motion. Sound begins muted. Enable it with **M** for directional fire crackle and footfalls. Reduced motion disables camera bob while retaining footsteps.
- Standard WebGPU uses directional light probes, ambient occlusion, bloom, mist, depth of field, a half-resolution planar reflection and 9,000 falling snowflakes. WebGL2 uses direct rendering and procedural ice. Light mode also skips bloom and reflection, caps DPR at 1 and uses 3,500 flakes. Reduced motion skips camera flights and limits snow to 1,200 flakes.

## Tech stack

- **Three.js 0.187 WebGPU + TSL** node materials (automatic **WebGL2 fallback**)
- **React 19 + TypeScript + Vite 8 + Tailwind 4**, pnpm (Node ≥ 22)
- **Web Audio** procedural soundscape
- The village combines instanced geometry, local [Poly Haven assets](public/assets-manifest.json) under [CC0](https://polyhaven.com/license), generated textures and procedural audio. The interface can use Google Fonts.

## Run locally

```bash
pnpm install --frozen-lockfile
pnpm dev        # http://localhost:5173
```

```bash
pnpm typecheck  # strict TypeScript
pnpm test       # lighting, walking, asset integrity and download recovery (tested on Node 22.18)
pnpm build      # production build → dist/
pnpm preview    # serve the production build
```

> Windows note: on exFAT drives pnpm's symlinks fail — this repo pins `node-linker=hoisted` in `.npmrc` to avoid that.

## Controls

| Input | Result |
| --- | --- |
| Drag / scroll or pinch | Look around in place / move along the viewing direction outdoors. Orbit / zoom indoors. |
| WASD or arrow keys | Move relative to the current heading. Hold Shift to move faster. |
| Q / E | Descend / ascend |
| 步行 / 回到广场 | Drop to street level near the current location / reset the camera |
| Touch | Use the left stick to move, drag the scene to look, and hold the right arrows for altitude. Tap 步行 to leave a viewpoint card. |
| `Esc` | Close a menu or greeting, or return from a viewpoint |
| `Space` | Pause / resume |
| `M` | Toggle the soundscape (starts muted, unlocks on your gesture) |
| `F` | Fullscreen |
| `H` | Hide / show the HUD |
| `R` | Replay the cinematic |

### Debug & QA URL parameters

Place query flags before the hash, e.g. `?stats=1&webgl=1#/scenes/snowy-christmas-eve`. Omit a flag to disable it.

| Parameter | Effect |
| --- | --- |
| `?lite=1` | Start in light mode without allocating bloom and reflection targets. |
| `?stats=1` | Show local frame and resource counters in five-second windows. No telemetry is sent. |
| `?webgl=1` | Force the WebGL2 backend (bloom post-processing is skipped there; AgX still applies) |
| `?nopost=1` | Disable post-processing on any backend |
| `?noice=1` | Disable the shared planar reflection on ice and wet stones |
| `?nopoints=1` | Hide the outdoor point lights while retaining baked light and luminous meshes |

Read the current camera position and orientation with `__STAGE__.viewpoint()`. Pause live playback before stepping manually. `await __STAGE__.setTime(5)` resets interactions and seeks the opening. `window.__STAGE__` exposes deterministic stepping for throttled embedded browsers and QA: `await __STAGE__.step(dt)` advances simulation time and renders one frame. Some in-app browsers freeze `requestAnimationFrame`; use stepping there instead of judging the live playback.

## Project structure

```text
src/
├── main.tsx / styles/index.css
├── app/                 # HashRouter, scene registry (eager meta + lazy scenes)
├── components/          # SceneShell (HUD), ErrorBoundary
├── pages/               # ParlourPage, SceneRoutePage
├── engine/
│   ├── core/            # DisposableBag, scene runtime context, soundscape
│   └── three/           # ThreeWebGPUViewport (renderer lifecycle), dispose helpers
└── scenes/snowy-christmas-eve/
    ├── meta.ts          # Scene metadata
    ├── index.tsx        # React adapter: viewport, sound, replay
    ├── scene.ts         # Assembly, lighting, cinematography, post-processing
    ├── village.ts       # Building batches, market, pier and path coordinates
    ├── fires.ts         # Volumetric flames, smoke, embers and flickering lights
    ├── gait.ts          # Distance-based camera motion and footfalls
    ├── props.ts         # glTF street furniture and market props
    ├── ground.ts        # Snow, paving, ice and planar reflections
    ├── lightvolume.ts   # Baked irradiance and sky visibility
    ├── surfaces.ts      # PBR maps, environment and window parallax
    ├── crowd.ts         # Animated pedestrians
    ├── interiors.ts     # Post office and bakery
    ├── navigation.ts    # Outdoor free camera, touch and keyboard controls, building clearance
    ├── interactions.ts  # Raycasting, camera flights and gift/star responses
    ├── geometry.ts      # Tree, cabin, lanterns, forest, terrain, mountains
    ├── textures.ts      # Seeded canvas textures (wood, windows, soft dots)
    └── fx.ts            # Snowfall, stars, aurora, chimney smoke
```

Add a scene by creating `src/scenes/<id>/{meta.ts,index.tsx}` — the registry discovers it automatically.

## Deployment

GitHub Pages, via `.github/workflows/deploy-pages.yml`: pnpm install → `pnpm build` → publish `dist/`. The Vite `base` is `/ChristmasWonderland/` in production (override with `VITE_BASE_PATH`); routing uses a `HashRouter` so deep links work on static hosting.

## History & credits

The earlier interactive aurora-tree page lives in this repository's Git history; the noel.js particle film grew into its own project. Architecture and visual direction inspired by [Vitrine](https://github.com/felixpy/vitrine) (MIT, © Felix Yang).

## 致谢与社区

- [LINUX DO](https://linux.do/) — 新的理想型社区。

## License

MIT
