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
  return canvasTexture(256, (ctx, size) => {
    const gradient = ctx.createRadialGradient(size / 2, size * 0.42, 6, size / 2, size / 2, size * 0.75);
    gradient.addColorStop(0, '#ffe9b8');
    gradient.addColorStop(0.55, '#ffc06a');
    gradient.addColorStop(1, '#c97a2e');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
    // Gathered translucent curtains, dark valance and lamplight at the sill.
    for (const side of [-1, 1]) {
      ctx.save();
      if (side < 0) { ctx.translate(size, 0); ctx.scale(-1, 1); }
      for (let j = 0; j < 6; j++) {
        ctx.fillStyle = j % 2 ? 'rgba(118,44,23,0.36)' : 'rgba(161,62,22,0.21)';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(94 - j * 12, 0);
        ctx.quadraticCurveTo(82 - j * 10, 78, 38 - j * 5, 158);
        ctx.lineTo(52 - j * 7, size);
        ctx.lineTo(0, size);
        ctx.fill();
      }
      ctx.fillStyle = '#81411f';
      ctx.fillRect(0, 156, 42, 6);
      ctx.restore();
    }
    ctx.fillStyle = '#4f291c';
    ctx.fillRect(0, 41, size, 5);
    for (const x of [46, 94, 166, 214]) ctx.fillRect(x, 0, 4, 42);
    ctx.fillStyle = '#2a1a10';
    ctx.fillRect(size / 2 - 3, 0, 6, size);
    ctx.fillRect(0, size / 2 - 3, size, 6);
    ctx.strokeStyle = '#2a1a10';
    ctx.lineWidth = 10;
    ctx.strokeRect(0, 0, size, size);
  });
}

// Seamless running bond with individual fired-clay tones and recessed mortar.
export function makeBrick() {
  const rng = mulberry32(31);
  const map = canvasTexture(512, ctx => {
    ctx.fillStyle = '#907366';
    ctx.fillRect(0, 0, 512, 512);
    for (let row = 0; row < 16; row++) for (let col = -1; col < 8; col++) {
      const x = col * 64 + row % 2 * 32, y = row * 32;
      ctx.fillStyle = 'hsl(' + (8 + rng() * 10) + ' 46% ' + (31 + rng() * 13) + '%)';
      ctx.beginPath();
      ctx.roundRect(x + 1, y + 1, 62, 30, 3);
      ctx.fill();
      ctx.fillStyle = '#3a161859';
      ctx.fillRect(x + 2, y + 28, 60, 3);
      ctx.fillStyle = '#ffdcad44';
      ctx.fillRect(x + 2, y + 1, 60, 2);
    }
    for (let j = 0; j < 33000; j++) {
      ctx.fillStyle = j % 2 ? '#250b0050' : '#ffdfa436';
      ctx.fillRect(rng() * 512, rng() * 512, 1 + rng() * 2, 1);
    }
  });
  map.wrapS = map.wrapT = RepeatWrapping;
  return map;
}

// One cutout per spray. Side twigs and needles use a fixed seed so close-up
// silhouettes remain stable as the camera moves.
export function makeFirSpray() {
  const random = mulberry32(308);
  return canvasTexture(256, c => {
    c.lineCap = 'round';
    function line(x: number, y: number, u: number, v: number, width: number, tint: string) {
      c.strokeStyle = tint;
      c.lineWidth = width;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(u, v);
      c.stroke();
    }
    line(128, 0, 128, 244, 6, '#244336');
    for (let i = 0; i < 16; i++) {
      for (const side of [-1, 1]) {
        const y = 5 + i * 13 + random() * 7;
        const dx = side * (0.67 + random() * 0.31) * (110 - i * 6.7);
        const dy = 35 + (15 - i) * 2 + random() * 8;
        line(128, y, 128 + dx, y + dy, 4, '#275446');
        const snowy = random() < 0.56;
        for (let j = 0; j < 34; j++) {
          const t = j / 34, x = 128 + t * dx, z = y + t * dy;
          const tint = snowy && j < 26 ? (j % 2 ? '#adc6d4' : '#e3f1f7') : (j % 2 ? '#396858' : '#1e483e');
          line(x, z, x + side * (random() - 0.19) * 22, z + 5 + random() * 14, snowy ? 3.9 : 2.5, tint);
        }
      }
    }
  });
}
