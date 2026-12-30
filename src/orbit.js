import * as THREE from 'three';
import { clamp, nearest, RAD } from './globe.js';

export const HEIGHT_SCALE = 0.0059;
export class Orbit {
  constructor(grid) {
    this.grid = grid;
    this.q = new THREE.Quaternion();
    this.zoom = 1;
    this.rotation = false;
    this.targetZoom = 1;
    this.guess = 0;
    this.velocity = 0;
    this.axis = new THREE.Vector3();
    this.setSize(1200, 800, false, false);
  }
  setSize(w, h, panel, hidden = false) {
    this.width = w;
    this.height = h;
    const mobile = w <= 780;
    const side = !hidden && panel && !mobile && w >= 990;
    const top = hidden ? 0 : mobile ? 60 : 74;
    const bot = hidden ? 0 : mobile ? 153 : 111;
    const left = hidden || mobile ? 0 : 94;
    const right = side ? Math.min(305, w * 0.237) : hidden || mobile ? 0 : 58;
    const aw = w - left - right,
      ah = h - top - bot;
    this.baseRadius = hidden
      ? Math.min(h * 0.402, w * 0.4)
      : Math.min(Math.max(ah * 0.456, Math.min(h * 0.361, ah * 0.492)), aw * (mobile ? 0.421 : 0.445));
    this.cx = left + aw * 0.5;
    this.cy = top + ah * 0.5;
    if (mobile && !hidden) this.cy += 2;
  }
  get radius() {
    return this.baseRadius * this.zoom;
  }
  aim(lon, lat) {
    this.q.setFromEuler(new THREE.Euler(lat * RAD, -lon * RAD, 0, 'XYZ'));
    this.velocity = 0;
    this.zoom = this.targetZoom = 1;
  }
  world(point) {
    return new THREE.Vector3(...point).applyQuaternion(this.q);
  }
  screen(point, alt = 0) {
    const u = this.world(point);
    const r = this.radius * (1 + alt * HEIGHT_SCALE);
    return [this.cx + r * u.x, this.cy - r * u.y, u.z];
  }
  local(dir) {
    return dir.clone().applyQuaternion(this.q.clone().invert()).toArray();
  }
  track(x, y) {
    const a = (x - this.cx) / this.radius,
      b = (this.cy - y) / this.radius;
    const d = a * a + b * b;
    return new THREE.Vector3(a, b, d < 0.68 ? Math.sqrt(1 - d) : 0.466 / Math.sqrt(d)).normalize();
  }
  // Approximate the front intersection with the displaced surface.
  pick(x, y, heights) {
    const a = (x - this.cx) / this.radius,
      b = (this.cy - y) / this.radius;
    const d = a * a + b * b;
    if (d > 1.172) return null;
    let scale = 1,
      p;
    for (let k = 0; k < 3; k++) {
      p = this.local(new THREE.Vector3(a, b, Math.sqrt(Math.max(0, scale * scale - d))).normalize());
      this.guess = nearest(this.grid, p, this.guess);
      const r = 1 + (heights?.[this.guess] ?? 0) * HEIGHT_SCALE;
      if (Math.abs(scale - r) < 0.0005) break;
      scale = r;
    }
    if (d > scale * scale) return null;
    return p;
  }
  rotate(from, to, elapsed) {
    const a = this.track(...from),
      b = this.track(...to);
    const delta = new THREE.Quaternion().setFromUnitVectors(a, b);
    this.q.premultiply(delta).normalize();
    this.axis.crossVectors(a, b).normalize();
    this.velocity = Math.min(2.4, Math.acos(clamp(a.dot(b), -1, 1)) / Math.max(0.016, elapsed));
  }
  step(dt, hold) {
    let delta = false;
    if (!hold && this.velocity > 0.002) {
      this.q.premultiply(new THREE.Quaternion().setFromAxisAngle(this.axis, this.velocity * dt));
      this.velocity *= Math.exp(-dt * 6.6);
      delta = true;
    }
    if (!hold && this.rotation) {
      this.q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.041 * dt));
      delta = true;
    }
    if (Math.abs(this.zoom - this.targetZoom) > 0.0002) {
      const old = this.zoom;
      this.zoom += (this.targetZoom - this.zoom) * (1 - Math.exp(-dt * 15));
      if (this.anchor && this.zoom > old) {
        const [x, y] = this.anchor;
        const a = (x - this.cx) / this.baseRadius,
          b = (this.cy - y) / this.baseRadius;
        const dir = (s) =>
          new THREE.Vector3(
            a / s,
            b / s,
            Math.sqrt(Math.max(0, 1 - (a * a + b * b) / (s * s)))
          ).normalize();
        if (a * a + b * b < old * old)
          this.q.premultiply(new THREE.Quaternion().setFromUnitVectors(dir(old), dir(this.zoom)));
      }
      delta = true;
    }
    return delta;
  }
  zoomTo(z, anchor = null) {
    this.anchor = anchor;
    this.targetZoom = clamp(z, 0.67, 5.5);
  }
  sun(time, diurnal) {
    if (diurnal) {
      const a = time * 0.067 - 0.72;
      return new THREE.Vector3(Math.sin(a), 0.38, Math.cos(a)).normalize();
    }
    return new THREE.Vector3(-0.705, 0.645, 0.842).normalize();
  }
}
