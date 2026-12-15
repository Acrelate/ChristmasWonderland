// node --experimental-strip-types --test tools/test-lightvolume.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DataUtils } from 'three/webgpu';
import { createLightVolume } from '../src/scenes/snowy-christmas-eve/lightvolume.ts';

const lamp = { x: 1.5, y: 2.5, z: 1.5, r: 1, g: 0.5, b: 0.2, range: 5, intensity: 4 };
const volume = () => createLightVolume({ min: [0, 0, 0], max: [5, 4, 3], cell: 1 });
function read(map, x, y, z) {
  const { data, width, height } = map.image;
  const offset = 4 * ((z * height + y) * width + x);
  return Array.from(data.slice(offset, offset + 4), DataUtils.fromHalfFloat);
}

test('probe centres align with texture coordinates and normals point toward the lamp', () => {
  const v = volume();
  v.emit(lamp);
  v.bake();
  assert.deepEqual(v.extent.toArray(), [5, 4, 3]);
  assert.equal(v.light.image.width, 5);
  assert.deepEqual(read(v.aim, 1, 0, 1), [0, 1, 0, 1]);
  assert.equal(read(v.aim, 2, 2, 1)[0], -1);
  assert.ok(read(v.light, 1, 1, 1)[0] > read(v.light, 1, 0, 1)[0]);
  for (const map of [v.light, v.aim]) {
    assert.ok(Array.from(map.image.data, DataUtils.fromHalfFloat).every(Number.isFinite));
  }
  v.dispose();
});

test('a wall cuts off the light behind it and leaves the sky open above it', () => {
  const v = volume();
  v.occlude({ x: 2.5, z: 1.5, hw: 0.25, hd: 0.9, h: 3, c: 1, s: 0 });
  v.emit(lamp);
  v.bake();
  assert.equal(read(v.light, 3, 2, 1)[0], 0);
  assert.equal(read(v.light, 2, 1, 1)[3], 0);
  assert.equal(read(v.light, 2, 3, 1)[3], 1);
  v.dispose();
});

test('bounce-only lights never double their direct contribution when re-baked', () => {
  const v = volume();
  v.emit({ ...lamp, range: 0, bounce: 1 });
  v.bake();
  const n = v.emitters.length;
  assert.ok(n > 1);
  const data = v.light.image.data.slice();
  v.bake();
  assert.equal(v.emitters.length, n);
  assert.deepEqual(v.light.image.data, data);
  v.dispose();
});
