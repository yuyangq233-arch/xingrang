import * as THREE from 'three';
import { random, TAU } from './globe.js';
import { advect } from './profile.js';

// Streamlets use the climate model's own directional field. Speed is a
// visual convention. They carry no meteorological velocity measurement.
export function makeWinds(uniforms) {
  const n = 1320,
    steps = 18,
    r = random(81993);
  const p = new Float32Array(n * steps * 6),
    s = new Float32Array(n * steps * 4);
  let v = 0;
  function push(point, phase, seed) {
    p[3 * v] = point[0];
    p[3 * v + 1] = point[1];
    p[3 * v + 2] = point[2];
    s[2 * v] = phase;
    s[2 * v + 1] = seed;
    v++;
  }
  for (let i = 0; i < n; i++) {
    const y = ((i + r()) / n) * 2 - 1,
      theta = TAU * ((i * 0.61803399 + r() * 0.023) % 1);
    const f = Math.sqrt(1 - y * y),
      seed = r();
    let a = [Math.cos(theta) * f, y, Math.sin(theta) * f];
    for (let k = 0; k < steps; k++) {
      const b = advect(a, 0.013);
      push(a, k / steps, seed);
      push(b, (k + 1) / steps, seed);
      a = b;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('progress', new THREE.BufferAttribute(s, 2));
  const m = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute vec2 progress;
      varying vec3 v;
      void main(){
        vec3 d=normalMatrix*position;
        v=vec3(progress,d.z);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position*1.028,1.);
      }`,
    fragmentShader: `
      uniform float uClock;
      varying vec3 v;
      void main(){
        float head=fract(v.y+uClock*(.29+.09*v.y));
        float delta=head-v.x;
        float taper=smoothstep(.0,.12,head)*(1.-smoothstep(.81,1.,head));
        float alpha=smoothstep(.12,.49,v.z)*taper*(1.-smoothstep(.0,.24,delta))*smoothstep(-.044,.005,delta);
        gl_FragColor=vec4(.94,1.,1.,alpha*.74);
      }`,
  });
  const obj = new THREE.LineSegments(g, m);
  obj.frustumCulled = false;
  obj.renderOrder = 1.5;
  return obj;
}
