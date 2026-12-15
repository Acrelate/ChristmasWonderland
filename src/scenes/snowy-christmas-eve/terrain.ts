/* ————— Terrain height field (shared by geometry and object placement) ————— */

function hash2(x: number, y: number) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function valueNoise(x: number, y: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi);
  const b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1);
  const d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Flat near the village, gently rolling towards the forest. */
export function heightAt(x: number, z: number) {
  const distance = Math.hypot(x, z);
  const mask = smooth(39, 54, distance);
  if (Math.hypot(x - 24, z - 3) < 9) return 0;
  return ((valueNoise(x * 0.09, z * 0.09) - 0.5) * 3.2 + (valueNoise(x * 0.6, z * 0.6) - 0.5) * 0.1) * mask;
}

// World-space centre lines, shared with the ground shader. Keep paths clear of the lake.
export const lanes = [
  [0, -33, 0, -62], [-10, -6, -11, -14], [-14, 0, -21, 0], [-21, -13, -21, 13],
  [-21, 13, -10, 10], [6, -10, 11, -21], [-16, -17, 8, -17],
  [11, 2, 18, 3], [10, -6, 18, -8], [-17, 18, 18, 18],
] as const;

// Approximate the shader's blended shoulders at their midpoint for footfalls.
export function onSnow(x: number, z: number) {
  if (z < -32.5) return true;
  if (Math.abs(Math.hypot(x, z) - 10) < 4.4) return false;
  if (Math.abs(x) < 2.5 && z > 4.6 && z < 34) return false;
  for (const [ax, az, bx, bz] of lanes) {
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    if (Math.hypot(x - ax - dx * t, z - az - dz * t) < 1.75) return false;
  }
  return true;
}
