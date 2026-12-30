import { computeSmoothNormals } from './normals.js';
import * as THREE from 'three';
import { clamp, smooth, random, RAD } from './globe.js';
import { HEIGHT_SCALE } from './orbit.js';
import { rivers } from './waterways.js';
import { makeWinds } from './winds.js';
import common from './glsl/common.glsl';
import planetVert from './glsl/planet.vert.glsl';
import planetFrag from './glsl/planet.frag.glsl';
import cloudVert from './glsl/cloud.vert.glsl';
import cloudFrag from './glsl/cloud.frag.glsl';
import haloFrag from './glsl/halo.frag.glsl';

function volume() {
  const n = 96,
    r = random(546456),
    data = new Uint8Array(n ** 3 * 4);
  for (let i = 0; i < data.length; i++) data[i] = r() * 256;
  const tex = new THREE.Data3DTexture(data, n, n, n);
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.UnsignedByteType;
  tex.wrapR = tex.wrapT = tex.wrapS = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.unpackAlignment = 1;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}
function meteorTrail(uniforms) {
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    vertexShader: `
      uniform vec4 uEvent;
      uniform float uAge;
      varying vec2 v;
      varying float front;
      void main(){
        v=uv;
        vec3 q=(modelViewMatrix*vec4(uEvent.xyz*1.045,1.)).xyz;
        front=smoothstep(.02,.3,(normalMatrix*uEvent.xyz).z);
        float scale=clamp(uEvent.w*5.,.52,1.45);
        vec2 dir=normalize(vec2(-.73+uEvent.y*.42,.94));
        vec2 perp=vec2(dir.y,-dir.x);
        q.xy+=dir*uv.y*scale+perp*(uv.x-.5)*(.11+.19*uv.y+uAge*.12)*scale;
        q.z+=.12+uv.y;
        gl_Position=projectionMatrix*vec4(q,1.);
      }`,
    fragmentShader: `
      varying vec2 v;
      varying float front;
      uniform float uAge;
      void main(){
        float d=abs(v.x-.5+.009*sin(v.y*27.+uAge*4.)*v.y);
        float fade=1.-smoothstep(.0,.65,uAge+v.y*.32);
        float taper=pow(1.-v.y,1.47);
        vec3 pale=vec3(.93,.894,.72)*exp(-d*61.)*2.5;
        vec3 hot=vec3(1.43,.47,.114)*exp(-d*12.);
        gl_FragColor=vec4(hot+pale,front*fade*taper);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return mesh;
}
function emitters(uniforms) {
  const g = new THREE.BufferGeometry(),
    arr = new Float32Array(900 * 3);
  const r = random(492);
  for (let i = 0; i < arr.length; i++) arr[i] = r();
  g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      uniform vec4 uEvent;
      uniform float uAge;
      uniform float uZoom;
      uniform float uDpr;
      varying float vLight;
      void main(){
        vec3 p=uEvent.xyz;
        vec3 t=normalize(cross(p,abs(p.y)<.87?vec3(0.,1.,0.):vec3(1.,0.,0.)));
        vec3 b=cross(p,t);
        float a=position.x*6.2831853;
        float clock=max(0.,uAge-position.z*.115);
        float s=clock*(.73+position.y*.8);
        vec3 d=t*sin(a)+b*cos(a);
        float r=uEvent.w;
        float h=r*s*(1.85-1.02*s)*(.44+position.z*.81);
        p=normalize(p+d*(s*r*(.56+position.y*1.34)))*(1.+h);
        vLight=(1.-smoothstep(.55,1.86,s))*smoothstep(.0,.04,clock);
        vec4 m=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*m;
        gl_PointSize=uDpr*(1.+position.y*3.8)*sqrt(uZoom)*vLight;
      }`,
    fragmentShader: `
      varying float vLight;
      void main(){
        float s=length(gl_PointCoord-.5);
        gl_FragColor=vec4(mix(vec3(.98,.26,.04),vec3(1.,.94,.62),vLight),vLight*(1.-smoothstep(.06,.5,s)));
      }`,
  });
  const points = new THREE.Points(g, mat);
  points.frustumCulled = false;
  points.renderOrder = 4;
  return points;
}
export function updateElevation(grid, bed, env, state, oldBed, alt, coords, fields) {
  const { count, pos, adj, degree } = grid;
  for (let i = 0; i < count; i++) {
    const h = bed[i] - env.sea;
    let d = -Math.max(0.34, Math.abs(h));
    if (state.ocean[i]) d = -h;
    else if (state.water[i] > 0.008) d = state.water[i] + oldBed[i] - bed[i];
    let curvature = 0;
    for (let k = i * 6, end = k + degree[i]; k < end; k++) {
      const j = adj[k];
      curvature += Math.max(0, bed[j] - bed[i]);
      if (!state.ocean[i] && state.water[j] > 0.008 && state.water[i] < 0.008) {
        const datum = state.ocean[j] ? env.sea : oldBed[j] + state.water[j];
        d = Math.max(d, Math.min(-0.04, datum - bed[i]));
      }
    }
    alt[i] = clamp(h + Math.max(0, d), -3, 11);
    const r = 1 + alt[i] * HEIGHT_SCALE;
    if (coords) {
      coords[3 * i] = pos[3 * i] * r;
      coords[3 * i + 1] = pos[3 * i + 1] * r;
      coords[3 * i + 2] = pos[3 * i + 2] * r;
      fields[4 * i] = h;
      fields[4 * i + 1] = d;
      fields[4 * i + 2] = state.flow[i];
      fields[4 * i + 3] = 1 - clamp(curvature * 0.36) * (d > 0 ? 0.1 : 1);
    }
  }
}
export class View {
  constructor(canvas, grid, orbit, context, shared = null) {
    this.canvas = canvas;
    this.grid = grid;
    this.orbit = orbit;
    this.renderer =
      shared?.renderer ||
      new THREE.WebGLRenderer({
        canvas,
        context,
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    this.renderer.setClearColor(0, 0);
    this.scene = new THREE.Scene();
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.camera = new THREE.OrthographicCamera(-2, 2, 2, -2, 0.1, 15);
    this.camera.position.z = 5;
    this.alt = new Float32Array(grid.count);
    this.geometry = new THREE.BufferGeometry();
    const attrs = { position: 3, normal: 3, aTerrain: 4, aClimate: 4, aHistory: 3, aMark: 2 };
    for (const [name, size] of Object.entries(attrs)) {
      const a = new THREE.BufferAttribute(new Float32Array(grid.count * size), size);
      a.setUsage(THREE.DynamicDrawUsage);
      this.geometry.setAttribute(name, a);
    }
    this.geometry.setIndex(new THREE.BufferAttribute(grid.tris, 1));
    this.a = this.geometry.attributes;
    this.uniforms = Object.fromEntries(
      Object.entries({
        uVolume: shared?.uniforms.uVolume.value || volume(),
        uCloud: 1,
        uZoom: 1,
        uClock: 0,
        uBlend: 1,
        uLayer: 0,
        uPixels: 1,
        uDpr: 1,
        uRelief: HEIGHT_SCALE,
        uSunset: 0,
        uLayerMix: 1,
        uLight: new THREE.Vector3(),
        uLocalLight: new THREE.Vector3(),
        uBrush: new THREE.Vector4(0, 0, 0, 0),
        uTint: new THREE.Vector3(0.51, 1, 0.87),
        uEvent: new THREE.Vector4(0, 0, 1, 0.2),
        uAge: 10,
      }).map(([k, value]) => [k, { value }])
    );
    const uniforms = this.uniforms;
    const surfaceMat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: common + planetVert,
      fragmentShader: common + planetFrag,
    });
    this.sphere = new THREE.Mesh(this.geometry, surfaceMat);
    this.sphere.frustumCulled = false;
    this.group.add(this.sphere);
    const cloudMat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: common + cloudVert,
      fragmentShader: common + cloudFrag,
      transparent: true,
      depthWrite: false,
    });
    this.clouds = new THREE.Mesh(this.geometry, cloudMat);
    this.clouds.frustumCulled = false;
    this.clouds.renderOrder = 3;
    this.group.add(this.clouds);
    const halo = new THREE.Mesh(
      new THREE.PlaneGeometry(3.5, 3.5),
      new THREE.ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader:
          'varying vec2 vUV; void main(){vUV=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: haloFrag,
      })
    );
    halo.position.z = -1.25;
    halo.renderOrder = 1;
    this.scene.add(halo);
    this.sparks = emitters(uniforms);
    this.group.add(this.sparks);
    this.trail = meteorTrail(uniforms);
    this.group.add(this.trail);
    this.lastImpact = -15;
    this.clock = 0;
    this.blendAt = -10;
    this.path = [];
  }
  resize(w, h, dpr) {
    this.dpr = dpr;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
  }
  compare(world, state) {
    if (!this.before) this.before = new View(this.canvas, this.grid, this.orbit, null, this);
    this.before.setState(world.bed, world.env, state, null, true);
  }
  releaseCompare() {
    if (!this.before) return;
    this.before.scene.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose();
    });
    this.before = null;
  }
  frame(clock, config, split = null) {
    if (!this.before || split === null) {
      this.draw(clock, config);
      return;
    }
    const r = this.renderer,
      w = this.orbit.width,
      h = this.orbit.height;
    this.before.dpr = this.dpr;
    try {
      r.setScissorTest(true);
      r.setScissor(0, 0, split, h);
      this.before.draw(clock, config);
      r.setScissor(split, 0, w - split, h);
      this.draw(clock, config);
    } finally {
      r.setScissorTest(false);
    }
  }
  projection(orbit) {
    const c = this.camera,
      r = orbit.radius;
    c.left = -orbit.cx / r;
    c.right = (orbit.width - orbit.cx) / r;
    c.top = orbit.cy / r;
    c.bottom = (orbit.cy - orbit.height) / r;
    c.updateProjectionMatrix();
  }
  surface(bed, env, scorch) {
    if (!this.state) return;
    const a = this.a;
    updateElevation(
      this.grid,
      bed,
      env,
      this.state,
      this.solvedBed,
      this.alt,
      a.position.array,
      a.aTerrain.array
    );
    computeSmoothNormals(this.grid, a.position.array, a.normal.array);
    a.position.needsUpdate = a.normal.needsUpdate = a.aTerrain.needsUpdate = true;
    if (scorch) this.marks(scorch, this.basin);
  }
  marks(scorch, mask) {
    this.basin = mask;
    const a = this.a.aMark;
    for (let i = 0; i < this.grid.count; i++) {
      a.array[i * 2] = scorch?.[i] || 0;
      a.array[i * 2 + 1] = mask?.[i] || 0;
    }
    a.needsUpdate = true;
  }
  vegetation(cover) {
    const A = this.a.aClimate,
      B = this.a.aHistory;
    for (let i = 0; i < cover.length; i++) {
      A.array[i * 4 + 2] = B.array[i * 3 + 2] = cover[i];
    }
    A.needsUpdate = B.needsUpdate = true;
  }
  setState(bed, env, state, scorch, reset = false, solvedBed = bed) {
    const past = this.state && !reset;
    const A = this.a.aClimate,
      B = this.a.aHistory;
    const t = this.uniforms.uBlend.value;
    for (let i = 0; i < this.grid.count; i++) {
      const a = i * 4,
        b = i * 3;
      if (past) for (let j = 0; j < 3; j++) B.array[b + j] += t * (A.array[a + j] - B.array[b + j]);
      A.array[a] = state.temp[i];
      A.array[a + 1] = state.rain[i];
      A.array[a + 2] = state.veg[i];
      A.array[a + 3] = state.ocean[i];
      if (!past) {
        B.array[b] = state.temp[i];
        B.array[b + 1] = state.rain[i];
        B.array[b + 2] = state.veg[i];
      }
    }
    this.blendAt = this.clock - (past ? 0 : 5);
    A.needsUpdate = B.needsUpdate = true;
    this.state = state;
    this.solvedBed = solvedBed.slice();
    this.surface(bed, env, scorch);
    this.makeLines();
  }
  makeLines() {
    if (this.rivers) {
      this.group.remove(this.rivers);
      this.rivers.geometry.dispose();
      this.rivers.material.dispose();
    }
    this.rivers = rivers(this.grid, this.state, this.alt, this.uniforms, this.path);
    this.group.add(this.rivers);
  }
  selection(path, mask, scorch) {
    this.path = path;
    this.marks(scorch, mask);
    this.makeLines();
  }
  brush(point, radius, mode) {
    const { uBrush, uTint } = this.uniforms;
    if (!point) {
      uBrush.value.w = 0;
      return;
    }
    uBrush.value.set(...point, 2 * Math.sin((radius * RAD) / 2));
    uTint.value.set(
      ...(mode === 'impact' ? [1, 0.634, 0.25] : mode === 'lower' ? [0.355, 0.804, 1] : [0.557, 1, 0.83])
    );
  }
  impact(point, radius) {
    this.lastImpact = this.clock;
    this.uniforms.uEvent.value.set(...point, 2 * Math.sin((radius * RAD) / 2));
  }
  draw(clock, config, layout = this.orbit) {
    if (!this.state) return;
    this.clock = clock;
    const { orbit, uniforms: u } = this;
    this.projection(layout);
    this.group.quaternion.copy(orbit.q);
    u.uBlend.value = smooth(0, 0.97, clock - this.blendAt);
    u.uLayer.value = config.layer;
    u.uClock.value = config.time;
    u.uPixels.value = 1 / layout.radius;
    u.uZoom.value = orbit.zoom;
    u.uDpr.value = this.dpr;
    u.uCloud.value = config.clouds && config.layer === 0 ? config.cloudiness : 0;
    u.uAge.value = clock - this.lastImpact;
    u.uLight.value.copy(orbit.sun(config.sunTime, config.diurnal));
    u.uLocalLight.value.copy(u.uLight.value).applyQuaternion(orbit.q.clone().invert());
    u.uLayerMix.value = config.layer === 0 ? 1 : 0.53;
    this.clouds.visible = u.uCloud.value > 0.01;
    if (config.layer === 3 && config.winds && !this.winds) {
      this.winds = makeWinds(u);
      this.group.add(this.winds);
    }
    if (this.winds) this.winds.visible = config.layer === 3 && config.winds;
    this.sparks.visible = u.uAge.value < 2.85;
    this.trail.visible = u.uAge.value < 0.65;
    this.renderer.render(this.scene, this.camera);
  }
  renderPhoto(ctx, size, clock, cfg, zoom = 1) {
    const saved = this.dpr,
      old = this.uniforms.uBrush.value.w;
    this.uniforms.uBrush.value.w = 0;
    try {
      this.resize(size, size, 1);
      this.draw(clock, cfg, {
        width: size,
        height: size,
        radius: size * 0.397 * zoom,
        cx: size * 0.5,
        cy: size * 0.5,
      });
      ctx.drawImage(this.canvas, 0, 0);
    } finally {
      this.resize(this.orbit.width, this.orbit.height, saved);
      this.uniforms.uBrush.value.w = old;
      this.draw(clock, cfg);
    }
  }
}
