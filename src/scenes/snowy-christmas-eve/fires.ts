import {
  AdditiveBlending, BoxGeometry, CircleGeometry, Group, Mesh, MeshBasicNodeMaterial, PointLight,
  SpriteNodeMaterial, type Texture, type Vector3,
} from 'three/webgpu';
import {
  Fn, Loop, cameraPosition, color, float, uniform, instanceIndex, mix, mx_noise_float, positionLocal, positionWorld,
  sin, texture, uv, vec2, vec3,
} from 'three/tsl';
import { billboardGeometry, type FxClock } from './fx';

// Integrate rising turbulence inside the drum opening. Each camera ray starts
// on the near face of the box, so a sideways view still sees a full flame.
export function braziers(centres: Vector3[], clock: FxClock, dot: Texture) {
  const group = new Group();
  const flameShape = new BoxGeometry(0.74, 0.91, 0.74);
  const coals = new CircleGeometry(0.265, 28).rotateX(-Math.PI / 2);
  const sparks = billboardGeometry(31);
  const smoke = billboardGeometry(9);
  // A uniform loop keeps the driver from expanding the turbulence kernel
  // into a separate copy for each step during shader compilation.
  const samples = uniform(11, 'int');
  const lights = centres.map((centre, index) => {
    const stove = new Group();
    stove.position.copy(centre);
    group.add(stove);
    const t = clock.time.add(index * 7.91);
    const mat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending });
    const direction = positionWorld.sub(cameraPosition).normalize();
    const start = positionLocal.add(vec3(0, 0.374, 0));
    mat.colorNode = Fn(() => {
      const fire = vec3(0).toVar();
      Loop(samples, ({ i }) => {
        const p = start.add(direction.mul(float(i).add(0.5).mul(0.086)));
        const y = p.y;
        const eddy = mx_noise_float(vec3(p.x.mul(10), y.mul(3.1).sub(t.mul(2.9)), p.z.mul(10).add(t.mul(0.35))));
        const drift = y.mul(sin(t.mul(2.3).sub(y.mul(5))).mul(0.14).add(0.12));
        const radius = p.xz.sub(vec2(drift, 0)).length();
        const heat = eddy.mul(0.54).add(0.619).sub(y.mul(1.24)).sub(radius.mul(2.55));
        const shape = heat.smoothstep(-0.09, 0.21).mul(y.smoothstep(-0.076, 0.04))
          .mul(y.smoothstep(0.55, 0.82).oneMinus()).mul(radius.smoothstep(0.225, 0.31).oneMinus());
        const hot = mix(color('#fd3003'), color('#ffcb58'), heat.smoothstep(0.21, 0.77));
        fire.addAssign(hot.mul(shape));
      });
      return fire.mul(0.68);
    })();
    const flame = new Mesh(flameShape, mat);
    flame.position.y = 0.374;
    stove.add(flame);
    const coal = new MeshBasicNodeMaterial();
    const char = mx_noise_float(positionLocal.mul(32)).mul(0.71).add(0.49).clamp(0, 1);
    coal.colorNode = mix(color('#251005'), color('#ff4903').mul(2.3), char);
    const bed = new Mesh(coals, coal);
    bed.position.y = -0.045;
    stove.add(bed);

    for (const spark of [true, false]) {
      const particles = new SpriteNodeMaterial({ transparent: true, depthWrite: false, map: dot });
      if (spark) particles.blending = AdditiveBlending;
      const seed = instanceIndex.toFloat().mul(2.39996).add(index);
      const age = t.mul(spark ? 0.76 : 0.35).add(seed.mul(0.414)).fract();
      const angle = seed.add(age.mul(2.8));
      const drift = age.mul(age).mul(spark ? 0.31 : 0.85);
      const x = sin(angle).mul(0.157).add(drift);
      const y = age.mul(spark ? sin(seed).mul(0.7).add(1.06) : float(2.18)).add(spark ? 0.14 : 0.36);
      particles.positionNode = vec3(x, y, angle.cos().mul(0.155));
      particles.scaleNode = spark ? vec2(0.016, 0.045) : vec2(age.mul(0.95).add(0.31));
      particles.colorNode = spark ? color('#ff6823').mul(4) : color('#9a8e83');
      particles.opacityNode = texture(dot, uv()).a.mul(sin(age.mul(Math.PI))).mul(spark ? 0.87 : 0.129);
      const plume = new Mesh(spark ? sparks : smoke, particles);
      plume.frustumCulled = false;
      plume.layers.set(1);
      stove.add(plume);
    }
    const light = new PointLight('#ff8539', 6, 4.8, 2);
    light.position.y = 0.28;
    stove.add(light);
    return light;
  });
  return {
    group,
    update(time: number) {
      lights.forEach((light, i) => {
        const t = time + i * 7.91;
        light.intensity = 6.4 + Math.sin(t * 9.2) * 0.78 + Math.sin(t * 16.7) * 0.65 + Math.sin(t * 4.3);
      });
    },
  };
}
