# Christmas Wonderland

**An interactive 3D Christmas tree experience, made of light, snow and wonder.**

Christmas Wonderland is a browser-based winter scene built with Three.js. The project focuses on one thing: a Christmas tree that is unmistakably a Christmas tree — with a layered evergreen silhouette, dense pine foliage, ornaments, glowing garlands, snowfall and an aurora-lit night.

## Features

- **Layered 3D evergreen tree** — seven overlapping foliage tiers, radial branch sprays and thousands of instanced pine needles.
- **Aurora garlands** — two luminous spiral ribbons winding around the tree.
- **Christmas ornaments** — ruby, champagne-gold and icy-blue baubles, plus a dimensional star topper.
- **Winter atmosphere** — animated snowfall, distant aurora lines, snowy ground, soft fog and gift boxes.
- **Interactive camera** — drag to orbit, scroll to zoom, and click the star or ornaments.
- **Three scene modes** — Calm, Magic and Showcase.
- **Bloom lighting** — glow around the star, garlands and tiny lights.

## Run locally

No build step or backend is required. The project uses native ES modules and an import map.

~~~bash
git clone https://github.com/Acrelate/ChristmasWonderland.git
cd ChristmasWonderland
python -m http.server 8000
~~~

Open http://localhost:8000.

Opening index.html directly with a file URL may be blocked by browser module security. Use a local HTTP server instead.

## Controls

| Action | Result |
| --- | --- |
| Drag | Rotate the camera |
| Mouse wheel / trackpad | Zoom |
| Click the star | Trigger a magical glow |
| Click an ornament | Highlight the ornament |
| Calm | Slow automatic rotation |
| Magic | Brighter lights and faster rotation |
| Showcase | Automatic camera orbit |

## Tech stack

- Three.js — 3D rendering
- OrbitControls — camera interaction
- EffectComposer and UnrealBloomPass — post-processing glow
- Native HTML, CSS and JavaScript — no framework or build tooling

Three.js is loaded from jsDelivr via an import map. An internet connection is required.

## Project structure

~~~text
.
├── index.html
├── src/
│   ├── main.js
│   └── style.css
└── README.md
~~~

## Project history

This repository previously contained an unrelated pet adoption demo. That implementation remains available in earlier Git commits; the current default branch is dedicated to Christmas Wonderland.

## License

MIT
