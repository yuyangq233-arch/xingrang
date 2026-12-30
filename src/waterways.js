import * as THREE from 'three';
import { normal, lerp, random } from './globe.js';
import { riverThreshold } from './hydrology.js';
import { HEIGHT_SCALE } from './orbit.js';

// Screen-width strips follow curved offset segments on the displaced globe.
// A small camera-space depth bias keeps them attached on steep terrain.
const riverVS = `
  attribute vec3 aOther;
  attribute vec3 aParams;
  uniform float uPixels;
  uniform float uZoom;
  uniform int uLayer;
  uniform vec3 uLight;
  varying vec4 vParams;
  varying float vLight;
  void main() {
    vec4 p=modelViewMatrix*vec4(position,1.);
    vec3 b=(modelViewMatrix*vec4(aOther,1.)).xyz;
    vec2 d=b.xy-p.xy;
    vec2 n=vec2(-d.y,d.x)/max(length(d),.000001);
    float strength=aParams.y;
    float analysis=uLayer==4?1.:0.;
    float w=(.38+min(1.29,strength*.43)+analysis*.45)*sqrt(uZoom);
    if(strength>8.)w=2.3;
    p.xy+=n*aParams.x*uPixels*w;
    p.z+=.0026;
    vParams=vec4(aParams,(normalMatrix*normalize(position)).z);
    vLight=smoothstep(-.12,.36,dot(normalMatrix*normalize(position),uLight));
    gl_Position=projectionMatrix*p;
  }
`;
const riverFS = `
  varying vec4 vParams;
  varying float vLight;
  uniform int uLayer;
  uniform float uClock;
  void main(){
    float s=vParams.y;
    float show=uLayer==4?smoothstep(.25,.98,s):smoothstep(.46,1.32,s);
    float edge=1.-smoothstep(.54,1.,abs(vParams.x));
    float fade=smoothstep(.09,.36,vParams.w);
    if(uLayer==0&&s<=8.) fade*=vLight*.78;
    float ripple=.5+.5*sin((vParams.z-uClock*1.48)*5.45);
    vec3 color=uLayer==4?mix(vec3(.137,.61,.91),vec3(.61,1.,1.),smoothstep(.25,2.2,s)):mix(vec3(.048,.39,.58),vec3(.278,.854,.95),smoothstep(.15,3.,s));
    if(uLayer!=0&&uLayer!=4) show*=.38;
    if(s>8.){show=1.;color=vec3(1.,.72,.27);}
    color+=ripple*ripple*vec3(.083,.126,.145);
    gl_FragColor=vec4(color,show*edge*fade*.96);
  }
`;
export function rivers(grid, state, alt, uniforms, path = []) {
  const { count, pos } = grid,
    { flow, next, water } = state;
  const limit = riverThreshold(grid),
    threshold = limit * 0.21;
  const segs = [],
    upstream = new Int32Array(count).fill(-1);
  for (let i = 0; i < count; i++) {
    const j = next[i];
    if (j < 0) continue;
    if (upstream[j] < 0 || flow[i] > flow[upstream[j]]) upstream[j] = i;
  }
  const length = new Int32Array(count).fill(-1),
    stack = new Int32Array(count);
  // Phase is continuous at confluences and through adjacent segments.
  function distance(i) {
    let k = i,
      t = 0;
    while (k >= 0 && length[k] < 0 && t < count) {
      stack[t++] = k;
      k = next[k];
    }
    let d = k < 0 ? 0 : length[k];
    while (t) length[stack[--t]] = ++d;
    return length[i];
  }
  for (let i = 0; i < count; i++)
    if (flow[i] > threshold && next[i] >= 0 && water[i] < 0.008) {
      segs.push([i, next[i], Math.log2(1 + flow[i] / limit)]);
    }
  for (let i = 1; i < path.length; i++) segs.push([path[i - 1], path[i], 10]);
  const pieces = 6,
    vertices = segs.length * 2 * (pieces + 1);
  const coords = new Float32Array(vertices * 3),
    other = new Float32Array(vertices * 3),
    params = new Float32Array(vertices * 3);
  const indices = new Uint32Array(segs.length * pieces * 6);
  let v = 0,
    e = 0;
  const rng = random(35);
  for (const [i, j, s] of segs) {
    const x = pos[i * 3],
      y = pos[i * 3 + 1],
      z = pos[i * 3 + 2];
    const a = pos[j * 3],
      b = pos[j * 3 + 1],
      c = pos[j * 3 + 2];
    const ox = y * c - z * b,
      oy = z * a - x * c,
      oz = x * b - y * a;
    const bend = s > 8 ? 0 : rng() * 0.122 - 0.061;
    const prev = upstream[i] < 0 ? i : upstream[i];
    const px = pos[prev * 3],
      py = pos[prev * 3 + 1],
      pz = pos[prev * 3 + 2];
    const more = next[j] >= 0 ? next[j] : j;
    const qx = pos[more * 3],
      qy = pos[more * 3 + 1],
      qz = pos[more * 3 + 2];
    const phase = -distance(i);
    for (let t = 0; t <= pieces; t++) {
      const f = t / pieces;
      const curve = Math.sin(f * Math.PI * 2) * Math.sin(f * Math.PI) * bend;
      // Use tangents from the largest upstream tributary and the downstream
      // reach. This smooths six-neighbour turns without moving junctions.
      const A = s > 8 ? 0 : 0.42 * f * (1 - f) * (1 - f),
        B = s > 8 ? 0 : 0.42 * f * f * (1 - f);
      const r = 1 + HEIGHT_SCALE * lerp(alt[i], alt[j], f) + 0.00015;
      const [X, Y, Z] = normal(
        lerp(x, a, f) + ox * curve + A * (2 * x - px - a) - B * (qx + x - 2 * a),
        lerp(y, b, f) + oy * curve + A * (2 * y - py - b) - B * (qy + y - 2 * b),
        lerp(z, c, f) + oz * curve + A * (2 * z - pz - c) - B * (qz + z - 2 * c)
      );
      for (let k = 0; k < 2; k++) {
        const w = v * 3;
        coords[w] = X * r;
        coords[w + 1] = Y * r;
        coords[w + 2] = Z * r;
        params[w] = k * 2 - 1;
        params[w + 1] = s > 8 ? s : lerp(s, Math.min(s + 0.33, Math.log2(1 + flow[j] / limit)), f);
        params[w + 2] = phase + f;
        if (t > 0) {
          const prev = w - 6;
          other[prev] = coords[w];
          other[prev + 1] = coords[w + 1];
          other[prev + 2] = coords[w + 2];
        }
        if (t === pieces) {
          other[w] = 2 * coords[w] - coords[w - 6] + (qx - a) * 0.065;
          other[w + 1] = 2 * coords[w + 1] - coords[w - 5] + (qy - b) * 0.065;
          other[w + 2] = 2 * coords[w + 2] - coords[w - 4] + (qz - c) * 0.065;
        }
        v++;
      }
      if (t) {
        const p = v - 4;
        indices[e++] = p;
        indices[e++] = p + 1;
        indices[e++] = p + 2;
        indices[e++] = p + 1;
        indices[e++] = p + 3;
        indices[e++] = p + 2;
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(coords, 3));
  geo.setAttribute('aOther', new THREE.BufferAttribute(other, 3));
  geo.setAttribute('aParams', new THREE.BufferAttribute(params, 3));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: riverVS,
    fragmentShader: riverFS,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    forceSinglePass: true,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  return mesh;
}
