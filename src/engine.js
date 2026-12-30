import { solve, circulation } from './climate.js';
import { buildTerrain, PRESETS } from './terrain.js';
import { erode } from './hydrology.js';
import workerSource from 'virtual:worker';

// At most one computation plus the latest request is kept. Stroke samples
// supersede each other. Loads, restores and planet changes invalidate all
// earlier results, even if the worker was already solving for another world.
export class Engine {
  constructor(grid, receive, notify) {
    this.grid = grid;
    this.receive = receive;
    this.notify = notify;
    this.serial = 0;
    this.floor = 0;
    this.active = null;
    this.pending = null;
    try {
      const url = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }));
      this.worker = new Worker(url);
      URL.revokeObjectURL(url);
      this.worker.onmessage = ({ data }) => this.handle(data);
      this.worker.onerror = (e) => {
        e.preventDefault();
        this.worker?.terminate();
        this.worker = null;
        if (this.active) this.local(this.active);
      };
      const { tris: _tris, ...simulation } = grid;
      this.worker.postMessage({ task: 'init', grid: simulation });
    } catch {
      this.worker = null;
    }
  }
  request(task, data, invalidate = false) {
    const id = ++this.serial;
    if (invalidate) this.floor = id;
    this.pending = { task, id, ...data, env: { ...data.env } };
    this.pump();
    return id;
  }
  pump() {
    if (this.active || !this.pending) return;
    this.active = this.pending;
    this.pending = null;
    const req = this.active;
    if (req.bed) req.bed = req.bed.slice();
    this.notify(req.task);
    if (this.worker) this.worker.postMessage(req);
    else this.local(req);
  }
  local(req) {
    const { grid } = this;
    setTimeout(() => {
      try {
        this.air ??= circulation(grid);
        const { id, task, env } = req;
        const bed = task === 'build' ? buildTerrain(grid, PRESETS[req.preset], req.seed) : req.bed.slice();
        let state = solve(grid, bed, env, this.air);
        if (task === 'erode')
          for (let i = 0; i < req.passes; i++) {
            erode(grid, bed, state, 1.8);
            state = solve(grid, bed, env, this.air);
          }
        this.handle({ id, state, env, bed: task === 'solve' ? null : bed });
      } catch (e) {
        this.handle({ id: req.id, error: e.message });
      }
    }, 15);
  }
  handle(data) {
    const { active } = this;
    if (!active || data.id !== active.id) return;
    if (data.progress !== undefined) {
      if (data.id >= this.floor) this.notify(active.task, data.progress);
      return;
    }
    this.active = null;
    if (data.id >= this.floor) {
      if (data.error) this.notify('error', data.error);
      else this.receive(data, active, this.pending === null);
    }
    if (!this.pending && !this.active) this.notify('');
    this.pump();
  }
  get busy() {
    return !!(this.active || this.pending);
  }
}
