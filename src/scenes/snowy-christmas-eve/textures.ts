import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three/webgpu';

/** Deterministic PRNG so the world is identical on every visit. */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTexture(size: number, draw: (ctx: CanvasRenderingContext2D, size: number) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  draw(ctx, size);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Soft radial dot used for snowflakes, glows and chimney smoke. */
export function makeSoftCircleTexture() {
  return canvasTexture(64, (ctx, size) => {
    const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.4, 'rgba(255,255,255,0.7)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  });
}

/** Vertical plank wood grain for the cabin walls. */
export function makeWoodTexture() {
  const rng = mulberry32(20261224);
  const texture = canvasTexture(256, (ctx, size) => {
    ctx.fillStyle = '#4a3423';
    ctx.fillRect(0, 0, size, size);
    const planks = 6;
    for (let p = 0; p < planks; p++) {
      const x0 = (p * size) / planks;
      const shade = 0.82 + rng() * 0.36;
      ctx.fillStyle = `rgb(${Math.round(88 * shade)},${Math.round(62 * shade)},${Math.round(40 * shade)})`;
      ctx.fillRect(x0 + 1, 0, size / planks - 2, size);
      for (let g = 0; g < 26; g++) {
        const gx = x0 + rng() * (size / planks);
        ctx.strokeStyle = `rgba(30,18,10,${0.08 + rng() * 0.16})`;
        ctx.lineWidth = 0.6 + rng();
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.bezierCurveTo(gx + rng() * 4 - 2, size * 0.3, gx + rng() * 4 - 2, size * 0.7, gx + rng() * 3 - 1.5, size);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(x0, 0, 1, size);
    }
  });
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  return texture;
}

/** Warm glowing window with a dark mullion cross. */
export function makeWindowTexture() {
  return canvasTexture(128, (ctx, size) => {
    const gradient = ctx.createRadialGradient(size / 2, size * 0.42, 6, size / 2, size / 2, size * 0.75);
    gradient.addColorStop(0, '#ffe9b8');
    gradient.addColorStop(0.55, '#ffc06a');
    gradient.addColorStop(1, '#c97a2e');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#2a1a10';
    ctx.fillRect(size / 2 - 3, 0, 6, size);
    ctx.fillRect(0, size / 2 - 3, size, 6);
    ctx.strokeStyle = '#2a1a10';
    ctx.lineWidth = 10;
    ctx.strokeRect(0, 0, size, size);
  });
}
