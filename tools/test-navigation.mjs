import test from 'node:test';
import assert from 'node:assert/strict';
import { Color, Group, PerspectiveCamera, Vector3 } from 'three/webgpu';
import { interactions } from '../src/scenes/snowy-christmas-eve/interactions.ts';
import { onSnow } from '../src/scenes/snowy-christmas-eve/terrain.ts';
import { DisposableBag } from '../src/engine/core/disposable.ts';

function town(t) {
  const bag = new DisposableBag();
  globalThis.window = new EventTarget();
  globalThis.document = new EventTarget();
  t.after(() => {
    bag.dispose();
    delete globalThis.window;
    delete globalThis.document;
  });
  const ctx = { canvas: new EventTarget(), bag };
  const camera = new PerspectiveCamera();
  const controls = { target: new Vector3() };
  const stops = [];
  const tour = interactions(ctx, camera, controls,
    { group: new Group(), star: { material: {} }, setWave() {} }, [],
    { group: new Group(), windowMaterial: { color: new Color() } },
    { group: new Group(), postWindow: { color: new Color() }, sites: [] },
    new Group(), new Group(), () => {}, {
      reduced: () => false, paused: () => false, onPanel() {}, chime() {},
      onStop: stop => stops.push(stop),
    }, () => {}, () => false);
  tour.act('skip');
  return { tour, stops, pos: camera.position };
}

test('entering the market cannot trigger footsteps, all six stops allow walking', t => {
  const { tour, stops, pos } = town(t);
  tour.act('stalls');
  assert.equal(stops.at(-1), null);
  assert.equal(tour.update(0.5), 0);
  tour.act('forward');
  assert.equal(tour.update(2), 0);
  assert.equal(stops.at(-1), 0);
  assert.equal(pos.z, 9);
  for (let n = 1; n <= 5; n++) {
    tour.act('forward');
    assert.equal(tour.update(1.25), 3.5);
    assert.equal(stops.at(-1), n);
    assert.equal(pos.y, 1.68);
  }
  tour.steer(0, 1);
  assert.ok(Math.abs(tour.update(0.1) - 0.22) < 1e-8);
});

test('descending on the ground preserves walking speed and distance, ascending is silent', t => {
  const { tour, pos } = town(t);
  tour.steer(0, 1);
  tour.steer(0, 0, -1);
  let distance = 0;
  for (let i = 0; i < 60; i++) distance += tour.update(1 / 60);
  assert.ok(Math.abs(distance - 2.2) < 1e-8);
  assert.equal(pos.y, 1.68);
  tour.steer(0, 0, 1);
  assert.equal(tour.update(0.1), 0);
  assert.ok(pos.y > 1.68);
});

test('footfalls follow the ring, paths and snowy trail', () => {
  for (const [x, z] of [[10, 18], [-21, -8], [0, 22], [10, 0]]) assert.equal(onSnow(x, z), false);
  for (const [x, z] of [[0, 40], [0, -46], [0, 0], [6, 23]]) assert.equal(onSnow(x, z), true);
});
