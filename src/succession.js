import { clamp, smooth, neighboursMean } from './globe.js';

// A transient, accelerated response to the new carrying capacity. Established
// canopy is disrupted by moving ground. Seed sources on adjacent land speed
// up recolonisation. No vegetation can survive permanent inundation.
export class Succession {
  constructor(grid) {
    this.grid = grid;
    const { count } = grid;
    this.cover = new Float32Array(count);
    this.buffer = new Float32Array(count);
    this.active = new Int32Array(count);
    this.rate = new Float32Array(count);
    this.length = 0;
    this.area = 0;
    this.land = 0;
    this.elapsed = 0;
    this.carry = 0;
  }
  get running() {
    return this.length > 0;
  }
  get fraction() {
    return this.land > 0.1 ? clamp(this.area / this.land) : 0;
  }
  start(state, oldBed, newBed, reset = false) {
    this.target = state.veg;
    this.land = state.stats.land * this.grid.count;
    if (reset || !oldBed) {
      this.settle();
      return;
    }
    const { veg, temp, rain, water } = state;
    this.length = 0;
    this.area = 0;
    this.elapsed = 0;
    this.carry = 0;
    for (let i = 0; i < this.grid.count; i++) {
      const disruption = Math.abs(oldBed[i] - newBed[i]);
      let v = water[i] > 0.008 ? 0 : this.cover[i] * Math.exp(-disruption * 1.17);
      if (Math.abs(v - veg[i]) > 0.002) {
        this.active[this.length++] = i;
        const climate = smooth(-5, 18, temp[i]) * smooth(140, 1580, rain[i]);
        this.rate[i] = v > veg[i] ? 1.48 : 0.33 + 0.53 * climate;
      } else v = veg[i];
      this.cover[i] = v;
      this.area += v * this.grid.area[i];
    }
  }
  settle() {
    if (!this.target) return;
    this.cover.set(this.target);
    this.length = 0;
    this.area = 0;
    for (let i = 0; i < this.grid.count; i++) this.area += this.cover[i] * this.grid.area[i];
  }
  step(dt) {
    if (!this.running) return false;
    this.carry += dt;
    if (this.carry < 0.09999) return false;
    while (this.carry >= 0.09999 && this.running) {
      this.carry -= 0.1;
      this.elapsed += 0.1;
      this.buffer.set(this.cover);
      let size = 0;
      for (let j = 0; j < this.length; j++) {
        const i = this.active[j],
          prev = this.buffer[i],
          target = this.target[i];
        let rate = this.rate[i];
        if (target > prev) rate += 0.61 * neighboursMean(this.grid, this.buffer, i);
        let next = target + (prev - target) * Math.exp(-rate * 0.1);
        if (Math.abs(next - target) < 0.002 || this.elapsed > 18) next = target;
        else this.active[size++] = i;
        this.cover[i] = next;
        this.area += (this.cover[i] - prev) * this.grid.area[i];
      }
      this.length = size;
    }
    return true;
  }
}
