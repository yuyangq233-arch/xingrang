import { makeGlobe, clamp, vectorAt, toLL, PLANET_KM } from './globe.js';
import { PRESETS, conditions } from './terrain.js';
import { BIOMES, biome } from './climate.js';
import { Succession } from './succession.js';
import { catchment, trace } from './hydrology.js';
import { sky, makeSatellite } from './space.js';
import { View } from './view.js';
import { SoftwareView } from './software.js';
import { Orbit } from './orbit.js';
import { Engine } from './engine.js';
import { History, loadWorld, storeWorld } from './save.js';
import { miniatures } from './atlas.js';
import { airPath, profileGraph, describeChange } from './profile.js';
import { Interaction } from './interaction.js';
import { Dialogs } from './dialogs.js';
import { icon } from './icons.js';
import {
  initUI,
  find,
  $,
  setRange,
  selectGroup,
  configSliders,
  renderStats,
  toast,
  tooltips,
  legend,
  tips,
} from './interface.js';

const pressed = (id, on) => $(id).setAttribute('aria-pressed', String(!!on));
const sign = (n) => (n > 0 ? '+' + n : String(n));
const wide = () => innerWidth >= 990;
const now = () => performance.now() * 0.001;
function fail(message) {
  $('bootText').textContent = message;
  $('boot').hidden = false;
  $('boot').classList.remove('ready');
}
class PlanetLab {
  constructor() {
    initUI();
    tooltips();
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.world = null;
    this.state = null;
    this.panel = wide();
    this.hidden = false;
    this.probe = null;
    this.compareX = 0.5;
    this.comparing = false;
    this.tracing = false;
    this.locked = true;
    this.config = {
      layer: 0,
      clouds: true,
      spin: false,
      diurnal: false,
      winds: !this.reduced,
      cloudiness: 0.77,
      time: 0,
      sunTime: 0,
    };
    this.grid = makeGlobe();
    this.orbit = new Orbit(this.grid);
    this.forest = new Succession(this.grid);
    this.history = new History();
    this.scorch = new Float32Array(this.grid.count);
    this.canvas = $('globe');
    this.setupView();
    this.engine = new Engine(
      this.grid,
      (data, req, done) => this.receive(data, req, done),
      (task, value) => this.status(task, value)
    );
    this.last = now();
    this.lastDraw = 0;
    this.lastSurface = 0;
    this.needsFrame = true;
    this.fade = 0;
    this.dialogs = new Dialogs(this);
    this.controls = new Interaction(this);
    this.attach();
    this.resize();
    this.setLayer(0);
    this.setPanel(this.panel);
    $('satellite').append(makeSatellite(192));
    let restored;
    try {
      restored = loadWorld('auto', this.grid.count);
    } catch {}
    if (restored) this.restore(restored, false);
    else this.generate(0, PRESETS[0].seed, false);
    this.frame = this.frame.bind(this);
    requestAnimationFrame(this.frame);
  }
  setupView() {
    const gl = this.canvas.getContext('webgl2', {
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    if (!gl) {
      this.view = new SoftwareView(this.canvas, this.grid, this.orbit);
      return;
    }
    this.view = new View(this.canvas, this.grid, this.orbit, gl);
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.contextLost = true;
      toast('图形设备连接中断，正在等待恢复', 7000);
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      this.resize();
      this.invalidate();
      toast('图形设备已恢复');
    });
  }
  attach() {
    $('worlds').onclick = () => this.dialogs.worlds();
    $('archives').onclick = () => this.dialogs.archive();
    $('help').onclick = () => this.dialogs.help();
    $('photo').onclick = () => this.dialogs.photo();
    $('menu').onclick = () => this.dialogs.menu();
    $('live').onclick = () => {
      if (!this.forest.running) return;
      this.forest.settle();
      this.scorch.fill(0);
      this.burned = false;
      this.view.marks(this.scorch, this.view.basin);
      this.refreshForest();
    };
    $('unpin').onclick = () => this.unpin();
    $('trace').onclick = () => this.traceToggle();
    $('windProfile').onclick = () => this.windToggle();
    $('closeProfile').onclick = () => this.clearProfile();
    $('windToggle').onclick = () => {
      this.config.winds = !this.config.winds;
      pressed('windToggle', this.config.winds);
      this.invalidate();
    };
    $('reportCompare').onclick = () => this.toggleCompare();
    $('undo').onclick = () => this.undo(false);
    $('redo').onclick = () => this.undo(true);
    $('compare').onclick = () => this.toggleCompare();
    $('plus').onclick = () => {
      this.orbit.zoomTo(this.orbit.targetZoom * 1.25);
      this.invalidate();
    };
    $('minus').onclick = () => {
      this.orbit.zoomTo(this.orbit.targetZoom * 0.8);
      this.invalidate();
    };
    $('scale').onclick = () => {
      this.orbit.zoomTo(1);
      this.invalidate();
    };
    $('home').onclick = () => this.home();
    $('clean').onclick = () => this.clean(true);
    $('leave').onclick = () => this.clean(false);
    $('full').onclick = () => this.fullscreen();
    document.addEventListener('fullscreenchange', () => {
      $('full').innerHTML = icon(document.fullscreenElement ? 'shrink' : 'expand');
      this.resize();
    });
    for (const id of ['spin', 'clouds', 'diurnal']) $(id).onclick = () => this.toggle(id);
    for (const el of find('[data-layer]')) el.onclick = () => this.setLayer(Number(el.dataset.layer));
    $('showPanel').onclick = () => this.setPanel(true);
    $('hidePanel').onclick = () => this.setPanel(false);
    $('togglePanel').onclick = () => this.setPanel(!this.panel);
    $('panelDone').onclick = () => this.setPanel(false);
    $('resetEnv').onclick = () => {
      if (!this.canEdit()) return;
      const env = conditions(PRESETS[this.world.preset]);
      if (Object.keys(env).every((k) => this.world.env[k] === env[k])) return;
      this.record();
      this.world.env = env;
      this.updateEnv();
      this.recalculate(true);
    };
    $('erode').onclick = () => {
      if (!this.canEdit() || this.engine.busy) return;
      if (this.state.stats.land < 0.0001) {
        toast('先抬升一片陆地，让河流有地方流淌');
        return;
      }
      this.record();
      this.setLock(true);
      const { bed, env } = this.world;
      this.engine.request('erode', { bed, env, passes: 3 }, true);
    };
    for (const el of find('[data-season]')) {
      el.onclick = () => {
        if (!this.canEdit()) return;
        const v = Number(el.dataset.season);
        if (v === this.world.env.season) return;
        this.record();
        this.world.env.season = v;
        this.updateEnv();
        this.recalculate(true);
      };
    }
    for (const [id] of configSliders) {
      const elem = $(id);
      elem.oninput = () => {
        if (!this.canEdit()) return;
        if (!this.sliding) {
          this.record();
          this.sliding = id;
        }
        this.world.env[id] = elem.valueAsNumber / (id === 'sea' ? 1000 : id === 'vapor' ? 100 : 1);
        this.updateEnv();
        if (id === 'sea') this.surfaceDirty = true;
        this.invalidate();
        clearTimeout(this.slideTimer);
        this.slideTimer = setTimeout(() => {
          if (this.sliding) this.recalculate(false);
        }, 115);
      };
      elem.onchange = elem.onblur = () => {
        clearTimeout(this.slideTimer);
        if (this.sliding === id) {
          this.sliding = null;
          this.recalculate(true);
        }
      };
    }
    const grip = $('grip');
    grip.onpointerdown = (e) => {
      grip.setPointerCapture(e.pointerId);
      e.preventDefault();
    };
    grip.onpointermove = (e) => {
      if (!grip.hasPointerCapture(e.pointerId)) return;
      const orb = this.orbit;
      this.compareX = clamp(0.5 + (e.clientX - orb.cx) / (2 * orb.radius), 0.03, 0.97);
      this.invalidate();
    };
    $('splitRange').oninput = () => {
      this.compareX = $('splitRange').valueAsNumber / 100;
      this.invalidate();
    };
    $('compExit').querySelector('button').onclick = () => this.endCompare();
    let large = wide(),
      resizeTimer;
    window.addEventListener('resize', () => {
      if (wide() !== large) {
        large = wide();
        this.panel = large;
      }
      this.setPanel(this.panel);
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => this.resize(), 80);
    });
    document.addEventListener('visibilitychange', () => {
      this.last = now();
      if (document.hidden) this.save();
      this.invalidate();
    });
    window.addEventListener('pagehide', () => {
      if (this.world && this.state && !this.locked) this.modified = true;
      this.save();
    });
    $('dialog').addEventListener('close', () => this.invalidate());
  }
  invalidate() {
    this.needsFrame = true;
  }
  pose() {
    return { q: this.orbit.q.toArray(), zoom: this.orbit.zoom };
  }
  save() {
    clearTimeout(this.saveTimer);
    if (!this.world || !this.modified) return;
    try {
      storeWorld('auto', this.world, this.pose());
      this.modified = false;
    } catch {
      if (!this.storageWarning) {
        toast('浏览器未能自动保存，可从存档菜单导出文件', 5200);
        this.storageWarning = true;
      }
    }
  }
  saveSoon() {
    this.modified = true;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.save(), 630);
  }
  resize() {
    const w = innerWidth,
      h = innerHeight;
    if (!w || !h) return;
    this.layout();
    const dpr = clamp(Math.min(devicePixelRatio, Math.sqrt(2800000 / (w * h))), 0.72, 2);
    this.view.resize(w, h, dpr);
    sky($('sky'), w, h, Math.min(1.65, devicePixelRatio));
    this.invalidate();
  }
  layout() {
    this.orbit.setSize(innerWidth, innerHeight, this.panel, this.hidden);
    const css = document.documentElement.style;
    css.setProperty('--globe-x', this.orbit.cx + 'px');
    css.setProperty('--globe-y', this.orbit.cy + 'px');
    this.invalidate();
  }
  setPanel(open) {
    this.panel = open;
    $('panel').hidden = !open;
    $('showPanel').hidden = open || !wide();
    pressed('togglePanel', open);
    this.layout();
  }
  clean(hidden) {
    if (this.comparing) this.endCompare();
    this.hidden = hidden;
    $('ui').hidden = hidden;
    $('leave').hidden = !hidden;
    this.canvas.classList.toggle('editing', !hidden && this.controls.mode !== 'rotate');
    this.view.brush(null);
    this.layout();
  }
  async fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      toast('当前窗口未开放全屏，可按 H 进入沉浸模式');
    }
  }
  hint(text, permanent = false) {
    clearTimeout(this.hintTimer);
    $('hintText').textContent = text;
    $('hint').hidden = !!this.config.layer || this.comparing;
    if (!permanent)
      this.hintTimer = setTimeout(() => {
        $('hint').hidden = true;
      }, 6600);
  }
  home() {
    if (!this.world) return;
    const p = PRESETS[this.world.preset];
    this.orbit.aim(p.lon, p.lat);
    this.view.brush(null);
    this.invalidate();
  }
  toggle(id) {
    this.config[id] = !this.config[id];
    if (id === 'spin') {
      this.orbit.rotation = this.config.spin;
      this.orbit.velocity = 0;
    }
    if (id === 'clouds' && this.config.layer !== 0) {
      this.config.clouds = true;
      this.setLayer(0);
    }
    if (id === 'diurnal') {
      this.config.sunTime = 0;
      if (this.config.layer !== 0) this.setLayer(0);
    }
    this.updateToggles();
    this.invalidate();
  }
  updateToggles() {
    pressed('spin', this.config.spin);
    pressed('clouds', this.config.clouds && !this.config.layer);
    pressed('diurnal', this.config.diurnal);
  }
  setLayer(layer) {
    this.config.layer = layer;
    legend(layer);
    $('hint').hidden = true;
    $('windToggle').hidden = layer !== 3 || this.view.software;
    pressed('windToggle', this.config.winds);
    if ((layer !== 4 && this.tracing) || (layer !== 3 && this.wind)) this.clearProfile();
    this.updateToggles();
    this.invalidate();
  }
  setLock(on) {
    this.locked = on;
    const disabled = on || this.comparing;
    for (const el of find('#conditions button,#conditions input,#brush input')) el.disabled = disabled;
    $('worlds').disabled = $('archives').disabled = disabled;
    this.refreshButtons();
  }
  refreshButtons() {
    const no = this.locked || !this.world,
      busy = no || this.engine.busy;
    $('undo').disabled = no || !this.history.past.length || this.comparing;
    $('redo').disabled = no || !this.history.future.length || this.comparing;
    $('compare').disabled = busy || !this.history.past.length;
    $('erode').disabled = busy || this.comparing;
    $('photo').disabled = busy || this.comparing;
    $('trace').disabled = no || this.comparing;
  }
  canEdit() {
    return !!this.world && !this.locked && !this.comparing;
  }
  record() {
    this.history.push(this.world);
    this.refreshButtons();
    this.hideReport();
    this.baseline = this.engine.busy ? null : { state: this.state, bed: this.history.past.at(-1).bed };
  }
  hideReport() {
    clearTimeout(this.reportTimeout);
    $('editReport').hidden = true;
  }
  showReport() {
    if (!this.baseline || this.comparing || this.hidden || this.locked) return;
    const content = describeChange(this.grid, this.baseline, this.world, this.state);
    if (!content) return;
    $('editReport').querySelector('span').textContent = content;
    $('editReport').hidden = false;
    this.reportTimeout = setTimeout(() => this.hideReport(), 5200);
  }
  generate(preset, seed, record = true) {
    if (record) this.controls.setTool('rotate');
    if (record && this.world) this.record();
    this.setLock(true);
    this.clearPin();
    this.baseline = null;
    this.engine.request('build', { preset, seed, env: conditions(PRESETS[preset]) }, true);
  }
  restore(world, record = true, keepPose = false) {
    if (record && !keepPose) this.controls.setTool('rotate');
    if (record && this.world) this.record();
    const change = this.world?.seed !== world.seed || this.world?.preset !== world.preset;
    if (change || !keepPose) this.clearPin();
    this.world = world;
    this.baseline = null;
    this.hideReport();
    this.scorch.fill(0);
    this.view.lastImpact = -15;
    this.surfaceDirty = false;
    this.updateEnv();
    if (world.pose) {
      this.orbit.velocity = 0;
      this.config.spin = this.orbit.rotation = false;
      this.updateToggles();
      this.orbit.q.fromArray(world.pose.q).normalize();
      this.orbit.targetZoom = this.orbit.zoom = world.pose.zoom;
    } else if (change || !keepPose) this.home();
    if (change) this.setLock(true);
    if (this.state && !change) {
      this.view.surface(world.bed, world.env, this.scorch);
      this.invalidate();
    }
    this.engine.request(
      'solve',
      { bed: world.bed, env: world.env, reset: change || !keepPose, restored: true },
      true
    );
    if (record || keepPose) this.saveSoon();
  }
  undo(redo) {
    if (!this.canEdit()) return;
    this.controls.finish();
    const world = this.history.move(this.world, redo);
    if (!world) return;
    this.restore(world, false, true);
    this.refreshButtons();
    toast(redo ? '已重做' : '已撤销', 1150);
  }
  recalculate(final) {
    if (!this.canEdit()) return;
    const { bed, env } = this.world;
    this.engine.request('solve', { bed, env, final }, final);
    if (final) this.saveSoon();
  }
  updateEnv() {
    const { preset, seed, env } = this.world;
    $('worldName').textContent = PRESETS[preset].name;
    $('worlds').dataset.tip = PRESETS[preset].kind + ' · 种子 ' + seed + '　选择星球';
    const sea = Math.round(env.sea * 1000);
    setRange('sea', sea, sign(sea) + ' m');
    setRange('heat', env.heat, sign(env.heat) + ' °C');
    setRange('vapor', Math.round(env.vapor * 100), Math.round(env.vapor * 100) + '%');
    selectGroup('season', env.season);
  }
  status(task, value) {
    this.task = task;
    const loading = !this.state;
    $('monitor').classList.toggle('busy', !!task);
    let msg =
      task === 'build'
        ? '生成中'
        : task === 'erode'
          ? '侵蚀 ' + Math.round(100 * (value || 0)) + '%'
          : task === 'solve'
            ? '演算中'
            : '已稳定';
    if (task === 'error') {
      this.setLock(false);
      this.comparePending = false;
      msg = '演算中断';
      if (loading) fail('生成失败，请重新打开。' + value);
      else toast('演算中断，' + value);
    } else if (loading) $('bootText').textContent = '正在计算气候、河流与植被';
    $('live').textContent = msg;
    $('live').disabled = true;
    delete $('live').dataset.tip;
    if (!task) this.liveStatus();
    if (task === 'erode') $('erode').querySelector('span').textContent = msg;
    else if (!task) $('erode').querySelector('span').textContent = '模拟侵蚀';
    this.refreshButtons();
  }
  liveStatus() {
    if (this.task) return;
    const on = this.forest.running;
    const message = on ? '演替中 »' : '已稳定';
    if ($('live').textContent === message && $('live').disabled === !on) return;
    $('live').textContent = message;
    $('live').disabled = !on;
    if (on) $('live').dataset.tip = '点击跳到植被稳定时';
    else delete $('live').dataset.tip;
  }
  refreshForest() {
    this.view.vegetation(this.forest.cover);
    const v = (this.forest.fraction * 100).toFixed(1);
    if ($('statGreen').dataset.v !== v) {
      $('statGreen').innerHTML = v + ' <small>%</small>';
      $('statGreen').dataset.v = v;
    }
    this.liveStatus();
    if (this.probe !== null) this.refreshProbeCover();
    this.invalidate();
  }
  localBiome(i) {
    const s = this.state;
    return BIOMES[
      biome(
        s.water[i],
        s.ocean[i],
        s.temp[i],
        s.rain[i],
        this.forest.cover[i],
        this.world.bed[i] - this.world.env.sea,
        s.flow[i],
        this.grid.count / 5500
      )
    ];
  }
  refreshProbeCover() {
    const row = $('sample').querySelector('[data-field="3"]');
    if (!row) return;
    const val = Math.round(this.forest.cover[this.probe] * 100);
    const diff = val - this.baseSample[3];
    row.innerHTML =
      '<span>植被覆盖</span><b>' +
      val +
      ' %</b>' +
      (diff
        ? '<em class="' +
          (diff < 0 ? 'neg' : '') +
          '" data-tip="相对放置探针时的百分点变化">' +
          sign(diff) +
          '</em>'
        : '');
    $('sample').querySelector('.location b').textContent = this.localBiome(this.probe);
  }
  receive({ bed, state }, req, done) {
    const initial = !this.state;
    if (req.comparison) {
      this.comparePending = false;
      this.view.compare(req.world, state);
      this.comparing = true;
      this.setLock(false);
      this.setCompareUI();
      return;
    }
    if (req.task === 'build') {
      this.world = { bed, env: req.env, preset: req.preset, seed: req.seed };
      this.scorch.fill(0);
      this.view.lastImpact = -15;
      this.home();
      this.setLayer(0);
      this.updateEnv();
      if (!initial) this.saveSoon();
    } else if (req.task === 'erode') {
      this.world.bed = bed;
      this.saveSoon();
    }
    this.forest.start(
      state,
      this.view.solvedBed,
      bed || req.bed,
      initial || req.task === 'build' || req.restored || this.reduced
    );
    this.state = state;
    this.surfaceDirty = false;
    this.view.setState(
      this.world.bed,
      this.world.env,
      state,
      this.scorch,
      initial || req.task === 'build' || req.reset || this.reduced,
      bed || req.bed
    );
    this.fade = now() + 1.2;
    renderStats(state.stats);
    delete $('statGreen').dataset.v;
    this.refreshForest();
    if (this.probe !== null) this.inspect();
    if (req.task === 'build' || req.reset || initial) miniatures(this.grid, this.world, state);
    this.invalidate();
    this.setLock(false);
    if (done && (req.final || req.task === 'erode')) {
      this.showReport();
      this.baseline = null;
    }
    if (initial) {
      $('bootText').textContent = '正在绘制星球';
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          $('boot').classList.add('ready');
          setTimeout(() => ($('boot').hidden = true), 550);
          this.hint(tips.rotate);
          if (this.view.software) toast('已启用兼容画面，地形与气候计算保持不变', 4400);
        })
      );
    }
  }
  clearPin() {
    this.probe = null;
    this.tracing = this.wind = false;
    this.baseSample = null;
    this.cursor = null;
    $('profile').hidden = true;
    $('conditions').hidden = false;
    $('probe').hidden = true;
    $('monitor').hidden = false;
    $('pin').hidden = true;
    if (this.view.state && (this.view.path.length || this.view.basin || this.view.mask))
      this.view.selection([], null, this.scorch);
  }
  pin(i) {
    this.probe = i;
    this.baseSample = this.readout(i);
    this.config.spin = this.orbit.rotation = false;
    this.updateToggles();
    this.setPanel(true);
    $('probe').hidden = false;
    $('monitor').hidden = true;
    $('panel').scrollTop = 0;
    this.inspect();
  }
  unpin() {
    this.clearPin();
    if (!wide()) this.setPanel(false);
    this.invalidate();
  }
  readout(i) {
    const { world, state } = this;
    return [
      Math.round(1000 * (world.bed[i] - world.env.sea)),
      +state.temp[i].toFixed(1),
      Math.round(state.rain[i]),
      Math.round(this.forest.cover[i] * 100),
    ];
  }
  inspect() {
    if (this.probe === null) return;
    const i = this.probe,
      s = this.state,
      values = this.readout(i);
    const [lat, lon] = toLL(vectorAt(this.grid, i));
    let rows = `<div class="location"><b>${this.localBiome(i)}</b><span class="coords">${Math.abs(lat).toFixed(1)}°${lat < 0 ? 'S' : 'N'}　${Math.abs(lon).toFixed(1)}°${lon < 0 ? 'W' : 'E'}</span></div>`;
    const names = ['地表海拔', '气温', '年化降水', '植被覆盖'],
      units = ['m', '°C', 'mm', '%'];
    values.forEach((v, j) => {
      const diff = +(v - this.baseSample[j]).toFixed(j === 1 ? 1 : 0);
      rows += `<div class="sample-row" data-field="${j}"><span>${names[j]}</span><b>${v} ${units[j]}</b>${diff ? `<em class="${diff < 0 ? 'neg' : ''}" data-tip="相对放置探针时的变化">${sign(diff)}</em>` : ''}</div>`;
    });
    if (s.water[i] > 0.008)
      rows += `<div class="sample-row"><span>水深</span><b>${Math.round(s.water[i] * 1000)} m</b></div>`;
    if (s.ocean[i]) this.tracing = false;
    this.cursor = null;
    let section = null;
    if (this.tracing) {
      const path = trace(s.next, i),
        { total, mask } = catchment(this.grid, s.next, i);
      const km2 = (4 * Math.PI * PLANET_KM ** 2 * total) / this.grid.count;
      rows += `<div class="sample-row"><span>上游集水面积</span><b>${(km2 / 10000).toFixed(1)} 万 km²</b></div>`;
      this.view.selection(path, mask, this.scorch);
      section = path;
    } else if (this.wind) {
      section = airPath(this.grid, i);
      this.view.selection(section, null, this.scorch);
    } else if (this.view.path.length) this.view.selection([], null, this.scorch);
    $('sample').innerHTML = rows;
    $('trace').hidden = !!s.ocean[i];
    $('trace').querySelector('span').textContent = this.tracing ? '隐藏水路' : '追踪水路';
    pressed('trace', this.tracing);
    this.invalidate();
    pressed('windProfile', this.wind);
    $('profile').hidden = !section;
    $('conditions').hidden = !!section;
    if (section)
      profileGraph(this.grid, this.world, s, section, i, this.wind, (value) => {
        this.cursor = value;
        this.invalidate();
      });
  }
  traceToggle() {
    this.tracing = !this.tracing;
    this.wind = false;
    if (this.tracing) {
      this.setLayer(4);
      toast('金线沿下游延伸，金色区域是上游集水区', 4000);
    }
    this.inspect();
  }
  windToggle() {
    this.wind = !this.wind;
    this.tracing = false;
    if (this.wind) this.setLayer(3);
    this.inspect();
  }
  clearProfile() {
    this.wind = this.tracing = false;
    this.inspect();
  }
  toggleCompare() {
    if (this.comparing) {
      this.endCompare();
      return;
    }
    if (!this.canEdit() || this.engine.busy || this.controls.action) return;
    const world = this.history.past.at(-1);
    if (!world) {
      toast('先改造一次星球，就可以对比变化');
      return;
    }
    this.controls.finish();
    this.view.brush(null);
    this.hideReport();
    this.clearPin();
    this.comparePending = true;
    this.setLock(true);
    this.engine.request('solve', { bed: world.bed, env: world.env, world, comparison: true }, true);
  }
  setCompareUI() {
    pressed('compare', this.comparing);
    $('compareBar').hidden = $('compExit').hidden = !this.comparing;
    $('ui').classList.toggle('comparing', this.comparing);
    this.compareX = 0.5;
    this.setLock(false);
    this.invalidate();
    if (!wide()) this.setPanel(false);
  }
  endCompare() {
    if (!this.comparing) return;
    this.comparing = false;
    this.view.releaseCompare();
    this.setCompareUI();
  }
  overlay() {
    const { orbit } = this;
    $('ui').classList.toggle('near', orbit.zoom > 1.15);
    $('scale').textContent = Math.round(orbit.zoom * 100) + '%';
    $('dotCursor').hidden = true;
    if (this.cursor != null) {
      const [x, y, z] = orbit.screen(vectorAt(this.grid, this.cursor), this.view.alt[this.cursor]);
      $('dotCursor').hidden = z < 0.025;
      $('dotCursor').style.left = x + 'px';
      $('dotCursor').style.top = y + 'px';
    }
    if (this.probe !== null) {
      const [x, y, z] = orbit.screen(vectorAt(this.grid, this.probe), this.view.alt[this.probe]);
      $('pin').hidden = z < 0.035;
      $('pin').style.left = x + 'px';
      $('pin').style.top = y + 'px';
    }
    if (this.comparing) {
      this.split = clamp(orbit.cx + (this.compareX - 0.5) * orbit.radius * 2, 45, innerWidth - 45);
      $('compareBar').style.left = this.split + 'px';
      $('splitRange').value = this.compareX * 100;
    }
  }
  frame(t) {
    requestAnimationFrame(this.frame);
    const sec = t * 0.001,
      dt = clamp(sec - this.last, 0, 0.064);
    this.last = sec;
    if (document.hidden || !this.world || !this.state || this.contextLost) return;
    const dialog = $('dialog').open,
      action = this.controls.action;
    if (action?.kind === 'brush') this.controls.flush(dt);
    const cfg = this.config;
    if (!dialog) {
      if (!this.comparing && !this.locked && !this.engine.busy && this.forest.step(dt))
        this.refreshForest();
      if (!this.reduced) cfg.time += dt;
      if (cfg.diurnal) cfg.sunTime += dt;
      if (this.orbit.step(dt, !!action || this.sliding)) this.invalidate();
    }
    if (this.surfaceDirty && (sec - this.lastSurface > 0.026 || !action)) {
      this.view.surface(this.world.bed, this.world.env, this.scorch);
      this.surfaceDirty = false;
      this.lastSurface = sec;
      this.invalidate();
    }
    if (sec - this.view.lastImpact < 3.12) this.invalidate();
    if (this.burned || sec - this.view.lastImpact < 3) {
      if (!this.lastBurn || sec - this.lastBurn > 0.09) {
        let max = 0;
        for (let i = 0; i < this.scorch.length; i++) {
          this.scorch[i] *= 0.97;
          max = Math.max(max, this.scorch[i]);
        }
        this.burned = max > 0.01;
        this.lastBurn = sec;
        this.view.marks(this.scorch, this.view.basin);
        this.invalidate();
      }
    }
    const elapsed = sec - this.lastDraw;
    const active =
      action ||
      cfg.spin ||
      cfg.diurnal ||
      this.orbit.velocity > 0.002 ||
      Math.abs(this.orbit.zoom - this.orbit.targetZoom) > 0.001;
    const limit = this.view.software
      ? active
        ? 24
        : 9
      : active || sec < this.fade || sec - this.view.lastImpact < 2.7
        ? 60
        : 26;
    const dynamic = !dialog && ((!this.reduced && !this.view.software) || cfg.diurnal || sec < this.fade);
    if ((!this.needsFrame && !dynamic) || elapsed < 1 / limit - 0.0018) return;
    this.lastDraw = sec;
    this.needsFrame = false;
    if (this.reduced && this.view.blendAt !== undefined) this.view.blendAt = sec - 5;
    this.overlay();
    this.view.frame(sec, cfg, this.comparing ? this.split : null);
  }
}
try {
  const lab = new PlanetLab();
  if (new URLSearchParams(location.search).has('qa')) window.__lab = lab;
} catch (e) {
  console.error(e);
  fail('启动遇到问题，' + e.message);
}
