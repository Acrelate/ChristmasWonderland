// One phase unit is a footfall. Distance is measured after collision resolution.
// Offsets are in metres and apply only while drawing, never to navigation state.
export function createGait() {
  let phase = 0, amount = 0;
  const pose = { rise: 0, sway: 0, step: 0 };
  function reset() {
    phase = amount = pose.step = pose.rise = pose.sway = 0;
    return pose;
  }
  function advance(dt: number, distance: number, reduced: boolean) {
    const speed = dt > 0 ? distance / dt : 0;
    const stride = Math.min(1.65, 0.62 + speed * 0.14);
    const next = phase + distance / stride;
    pose.step = Math.floor(next) > Math.floor(phase) ? (Math.floor(next) % 2 ? -1 : 1) : 0;
    phase = next % 2;
    amount += (Math.min(1, speed / 1.7) - amount) * (1 - Math.exp(-dt * 16));
    if (reduced || amount < 0.001) amount = 0;
    pose.rise = -Math.cos(phase * Math.PI * 2) * amount * 0.018;
    pose.sway = Math.sin(phase * Math.PI) * amount * 0.024;
    return pose;
  }
  return { pose, advance, reset };
}
