import { clamp, RAD, nearest } from './globe.js';
import { applyBrush, arcPoints, BRUSHES } from './terrain.js';
import { $, find, TOOLS, TOOL_NAMES, tips, setRange, selectGroup } from './interface.js';
import * as THREE from 'three';

export class Interaction {
  constructor(app) {
    this.app = app;
    this.canvas = app.canvas;
    this.mode = 'rotate';
    this.brushes = Object.fromEntries(
      Object.entries(BRUSHES).map(([k, v]) => [k, { radius: v.initial, power: v.power }])
    );
    this.pointers = new Map();
    this.attach();
    this.setTool('rotate');
  }
  setTool(key) {
    const { app } = this;
    if (app.comparing) app.endCompare();
    this.finish();
    this.mode = key;
    selectGroup('tool', key);
    this.canvas.classList.toggle('editing', key !== 'rotate');
    $('brush').hidden = !BRUSHES[key];
    if (BRUSHES[key]) {
      this.updateBrushUI();
      app.orbit.rotation = false;
      app.config.spin = false;
      app.updateToggles();
    }
    app.view.brush(null);
    app.hint(tips[key]);
    if (innerWidth < 990) app.setPanel(false);
    if (key === 'probe') app.config.spin = app.orbit.rotation = false;
    app.updateToggles();
    app.invalidate();
  }
  updateBrushUI() {
    const b = this.brushes[this.mode];
    if (!b) return;
    $('brushTitle').textContent = TOOL_NAMES[TOOLS.indexOf(this.mode)];
    setRange('radius', b.radius, b.radius + '°');
    setRange('power', b.power, b.power + '%');
  }
  attach() {
    const { app, canvas } = this;
    // A touch tap can open a panel under the finger between pointerup and
    // the compatibility click. Never let that same gesture trigger a second
    // command in the new panel. Keyboard and subsequent taps still work.
    let fromGlobe = false;
    document.addEventListener(
      'pointerdown',
      (e) => {
        fromGlobe = e.target === canvas;
      },
      true
    );
    document.addEventListener(
      'click',
      (e) => {
        if (fromGlobe && e.detail) {
          e.stopImmediatePropagation();
          e.preventDefault();
        }
        fromGlobe = false;
      },
      true
    );
    find('[data-tool]').forEach((b) => (b.onclick = () => this.setTool(b.dataset.tool)));
    $('brushClose').onclick = () => this.setTool('rotate');
    for (const id of ['radius', 'power'])
      $(id).oninput = () => {
        const b = this.brushes[this.mode];
        if (!b) return;
        b[id] = $(id).valueAsNumber;
        this.updateBrushUI();
        app.invalidate();
      };
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => this.down(e));
    canvas.addEventListener('pointermove', (e) => this.move(e));
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
      canvas.addEventListener(type, (e) => this.up(e));
    canvas.addEventListener('pointerleave', () => {
      if (!this.pointers.size) {
        app.view.brush(null);
        app.invalidate();
      }
    });
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const delta = e.deltaY * (e.deltaMode ? 17 : 1);
        app.orbit.zoomTo(app.orbit.targetZoom * Math.exp(-clamp(delta, -300, 300) * 0.00144), [
          e.clientX,
          e.clientY,
        ]);
        app.invalidate();
      },
      { passive: false }
    );
    window.addEventListener('keydown', (e) => this.keys(e));
    window.addEventListener('blur', () => {
      this.pointers.clear();
      this.finish();
    });
  }
  pick(x, y) {
    return this.app.orbit.pick(x, y, this.app.view.alt);
  }
  get pinch() {
    const [a, b] = this.pointers.values();
    return {
      distance: Math.max(4, Math.hypot(a.x - b.x, a.y - b.y)),
      centre: [(a.x + b.x) * 0.5, (a.y + b.y) * 0.5],
    };
  }
  down(e) {
    const { app, canvas } = this;
    if (!app.world || !app.state || e.button > 2) return;
    e.preventDefault();
    canvas.focus({ preventScroll: true });
    if (innerWidth < 990 && app.panel) {
      app.setPanel(false);
      return;
    }
    canvas.setPointerCapture(e.pointerId);
    const x = e.clientX,
      y = e.clientY,
      p = this.pick(x, y);
    this.pointers.set(e.pointerId, { x, y });
    if (this.pointers.size >= 2) {
      if (this.pointers.size === 2) {
        if (this.action?.kind === 'brush' && !this.action.started) this.action = null;
        this.finish();
        this.action = { kind: 'pinch', ...this.pinch };
      }
      return;
    }
    const canEdit =
      !app.locked && !app.comparing && !app.hidden && e.button === 0 && !e.shiftKey && !e.altKey;
    const kind = p && canEdit && BRUSHES[this.mode] ? 'brush' : 'rotate';
    this.action = {
      kind,
      x,
      y,
      ox: x,
      oy: y,
      when: e.timeStamp,
      p,
      wasMoved: false,
      started: false,
      tap: p && canEdit && (this.mode === 'rotate' || this.mode === 'probe'),
      touch: e.pointerType === 'touch',
      start: performance.now(),
    };
    app.orbit.velocity = 0;
    if (kind === 'rotate') {
      canvas.classList.add('dragging');
      app.view.brush(null);
    } else if (e.pointerType !== 'touch') this.apply(p, 1, true);
    app.invalidate();
  }
  move(e) {
    const { app } = this,
      x = e.clientX,
      y = e.clientY;
    const p = this.pick(x, y),
      b = this.brushes[this.mode];
    if (
      b &&
      !app.hidden &&
      !app.comparing &&
      !app.locked &&
      this.action?.kind !== 'rotate' &&
      this.action?.kind !== 'pinch'
    ) {
      app.view.brush(p, b.radius, this.mode);
      app.invalidate();
    }
    if (!this.pointers.has(e.pointerId) || !this.action) return;
    this.pointers.set(e.pointerId, { x, y });
    const act = this.action;
    if (act.kind === 'pinch' && this.pointers.size >= 2) {
      const { distance, centre } = this.pinch;
      const zoom = app.orbit.targetZoom * (distance / act.distance);
      app.orbit.zoomTo(zoom, centre);
      app.orbit.rotate(act.centre, centre, 0.027);
      app.orbit.velocity = 0;
      this.action = { kind: 'pinch', distance, centre };
      app.invalidate();
      return;
    }
    const dt = (e.timeStamp - act.when) * 0.001;
    const dist = Math.hypot(x - act.ox, y - act.oy);
    if (dist > 4) act.wasMoved = true;
    if (act.kind === 'rotate') {
      if (act.wasMoved) app.orbit.rotate([act.x, act.y], [x, y], dt);
    } else if (act.kind === 'brush' && p) {
      if (!act.started && act.wasMoved && this.mode !== 'impact') this.apply(act.p, 1, true);
      act.target = p;
    } else act.target = null;
    act.x = x;
    act.y = y;
    act.when = e.timeStamp;
    app.invalidate();
  }
  up(e) {
    if (!this.pointers.has(e.pointerId)) return;
    this.pointers.delete(e.pointerId);
    const act = this.action;
    if (!act) return;
    const valid = e.type === 'pointerup';
    if (act.kind === 'rotate') {
      if (valid && act.tap && !act.wasMoved) {
        this.app.pin(nearest(this.app.grid, act.p));
        this.app.orbit.velocity = 0;
      }
      if (e.timeStamp - act.when > 95) this.app.orbit.velocity = 0;
    } else if (act.kind === 'brush' && valid) {
      if (!act.started) this.apply(act.target || act.p, 1, true);
      if (this.mode !== 'impact' && act.target) this.flush(0.01, true);
    }
    this.finish();
    if (e.pointerType === 'touch') this.app.view.brush(null);
    this.app.invalidate();
  }
  apply(p, amount, first = false) {
    if (!p) return;
    const { app, mode, action } = this;
    const b = this.brushes[mode];
    if (!b || app.locked || app.comparing) return;
    if (!action.started) {
      app.record();
      action.started = true;
      app.orbit.velocity = 0;
    }
    if (mode === 'impact') {
      if (!first) return;
      if (!app.reduced) app.view.impact(p, b.radius);
    }
    applyBrush(
      app.grid,
      app.world.bed,
      mode,
      p,
      b.radius,
      b.power,
      amount,
      app.world.seed,
      app.reduced ? null : app.scorch
    );
    action.p = p;
    app.surfaceDirty = true;
    app.modified = true;
    app.invalidate();
  }
  flush(dt, last = false) {
    const a = this.action;
    if (!a || a.kind !== 'brush') return;
    if (!a.started && performance.now() - a.start > 130) this.apply(a.p, 1, true);
    if (!a.started || this.mode === 'impact' || !a.p) return;
    if (a.target === null) return;
    const b = this.brushes[this.mode];
    const p = a.target || a.p;
    const dist = Math.hypot(p[0] - a.p[0], p[1] - a.p[1], p[2] - a.p[2]);
    const step = b.radius * RAD;
    const amount = Math.max(last ? 0 : dt * 2.26, (dist / step) * 0.91);
    if (amount < 0.001) return;
    const pts = arcPoints(a.p, p, Math.max(step * 0.26, 0.012));
    for (const point of pts) this.apply(point, amount / pts.length);
    if (!last && performance.now() - a.start > 240) {
      a.start = performance.now();
      this.app.recalculate(false);
    }
  }
  finish() {
    const a = this.action;
    this.action = null;
    this.canvas.classList.remove('dragging');
    if (a?.started) this.app.recalculate(true);
  }
  keys(e) {
    const { app } = this;
    if ($('dialog').open || !app.world || e.isComposing) return;
    const key = e.key.toLowerCase(),
      ctrl = e.ctrlKey || e.metaKey;
    if (ctrl) {
      if (!['z', 'y', 's'].includes(key)) return;
      e.preventDefault();
      if (e.repeat) return;
      if (key === 's') app.dialogs.archive();
      else app.undo(key === 'y' || e.shiftKey);
      return;
    }
    if (e.altKey) return;
    if (key === 'escape') {
      if (app.comparing) app.endCompare();
      else if (app.hidden) app.clean(false);
      else if (app.panel && innerWidth < 990) app.setPanel(false);
      else if (this.mode !== 'rotate') this.setTool('rotate');
      else if (app.probe !== null) app.unpin();
      return;
    }
    if (
      e.target.tagName === 'INPUT' &&
      ['arrowup', 'arrowdown', 'arrowright', 'arrowleft', 'home', 'end'].includes(key)
    )
      return;
    if (key === 'h' && !e.repeat) {
      app.clean(!app.hidden);
      return;
    }
    if (key === 'f' && !e.repeat) {
      app.fullscreen();
      return;
    }
    if (['+', '=', '-', '_'].includes(key)) {
      e.preventDefault();
      app.orbit.zoomTo(app.orbit.targetZoom * (key === '-' || key === '_' ? 0.83 : 1.2));
      app.invalidate();
      return;
    }
    if (key === 'r') {
      app.home();
      return;
    }
    if (key.startsWith('arrow')) {
      e.preventDefault();
      const x = +(key === 'arrowdown') - +(key === 'arrowup'),
        y = +(key === 'arrowright') - +(key === 'arrowleft');
      app.orbit.q
        .premultiply(
          new THREE.Quaternion().setFromEuler(
            new THREE.Euler((0.08 * x) / app.orbit.zoom, (0.08 * y) / app.orbit.zoom, 0)
          )
        )
        .normalize();
      app.invalidate();
      return;
    }
    if (app.hidden || e.repeat) return;
    if (key === 'b') {
      app.toggleCompare();
      return;
    }
    if (key === 'p') {
      app.dialogs.photo();
      return;
    }
    if (key === '?' || key === '/') {
      e.preventDefault();
      app.dialogs.help();
      return;
    }
    if (key === 'tab' && e.target === this.canvas && !e.shiftKey) {
      e.preventDefault();
      app.setPanel(!app.panel);
      ($('togglePanel').offsetWidth ? $('togglePanel') : $('worlds')).focus();
      return;
    }
    if (key.length === 1 && key >= '1' && key <= '6' && !app.comparing) {
      this.setTool(TOOLS[Number(key) - 1]);
      return;
    }
    if (key === 'c') app.toggle('clouds');
    if (key === ' ' && e.target.tagName !== 'BUTTON') {
      e.preventDefault();
      app.toggle('spin');
    }
    const b = this.brushes[this.mode];
    if ((key === '[' || key === ']') && b) {
      b.radius = clamp(b.radius + (key === ']' ? 1 : -1), 2, 25);
      this.updateBrushUI();
      app.invalidate();
    }
    if (key === 'enter' && e.target === this.canvas && !this.action && !app.comparing && !app.locked) {
      const p = this.pick(app.orbit.cx, app.orbit.cy);
      if (b) {
        this.action = { kind: 'brush' };
        this.apply(p, 1, true);
        this.finish();
      } else app.pin(nearest(app.grid, p));
    }
  }
}
