import test from 'node:test';
import assert from 'node:assert/strict';
import { createGait } from '../src/scenes/snowy-christmas-eve/gait.ts';

test('footfalls alternate and depend on distance at different frame rates', () => {
  for (const hz of [30, 60, 120]) {
    const gait = createGait();
    const steps = [];
    for (let i = 0; i < 2 * hz; i++) {
      const pose = gait.advance(1 / hz, 2.2 / hz, false);
      if (pose.step) steps.push(pose.step);
      assert.ok(Math.abs(pose.rise) <= 0.018 && Math.abs(pose.sway) <= 0.024);
    }
    assert.deepEqual(steps, [-1, 1, -1, 1]);
    for (let i = 0; i < hz; i++) assert.equal(gait.advance(1 / hz, 0, false).step, 0);
    assert.ok(!gait.pose.sway && !gait.pose.rise);
  }
});

test('reduced motion silences camera movement even when a step is heard', () => {
  const gait = createGait();
  for (let i = 0; i < 30; i++) gait.advance(1 / 60, 0.03, false);
  let footfalls = 0;
  for (let i = 0; i < 60; i++) {
    const { rise, sway, step } = gait.advance(1 / 60, 0.03, true);
    assert.ok(!rise && !sway);
    if (step) footfalls++;
  }
  assert.equal(footfalls, 2);
  assert.deepEqual(gait.reset(), { rise: 0, sway: 0, step: 0 });
});
