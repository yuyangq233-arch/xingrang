import { icon, mark } from './icons.js';
import { BRUSHES } from './terrain.js';

export const $ = (id) => document.getElementById(id);
export const find = (selector) => Array.from(document.querySelectorAll(selector));
export const LAYERS = ['自然', '地形', '气温', '降水', '水系', '植被'];
export const TOOLS = ['rotate', 'raise', 'lower', 'smooth', 'impact', 'probe'];
export const TOOL_NAMES = ['旋转', '抬升', '下沉', '平滑', '陨击', '探针'];
export const LEGENDS = [
  null,
  ['海拔', '−6 km', '0', '+5 km', '#051537,#28b6c4 49%,#407d4d 50%,#b3ba63,#df9d53,#8c5842,#fff2df'],
  ['近地气温', '−35°C', '0°C', '40°C', '#27277b,#2d90f5,#82dcd3,#ffb845,#e32a29'],
  ['年化降水', '0', '900', '3,650 mm', '#b05d30,#edc682,#45c8ae,#1188de,#472cad'],
  ['地表径流', '支流', '流量', '干流', '#299be3,#70def6,#bcffff'],
  ['植被覆盖', '0%', '50%', '100%', '#b08353,#cec460,#79be4d,#1b9549,#025035'],
];
export const configSliders = [
  ['sea', '海平面', 'waves', -3500, 3500, 50],
  ['heat', '温度偏移', 'thermo', -35, 35, 1],
  ['vapor', '水汽含量', 'droplet', 0, 220, 5],
];
export const tips = {
  rotate: '拖动旋转，滚轮缩放，单击查看地表',
  probe: '单击放置探针，追踪当地变化',
};
for (const [key, b] of Object.entries(BRUSHES)) tips[key] = b.help;

export function iconBtn(id, key, tip, size = 19, cls = '') {
  return `<button id="${id}" class="icon-btn ${cls}" data-tip="${tip}" aria-label="${tip}">${icon(key, size)}</button>`;
}
function slider(id, name, key, min, max, step, value) {
  return `<label class="slider" for="${id}"><span class="slider-line">${key ? icon(key, 16) : ''}<span>${name}</span><output id="${id}Out" for="${id}"></output></span>
  <input type="range" min="${min}" max="${max}" step="${step}" id="${id}" aria-label="${name}" value="${value ?? min}"></label>`;
}
function metric(id, key, name, color, help) {
  return `<div class="metric" data-tip="${help}" style="--tone:${color}">${icon(key, 17)}<span>${name}</span><b id="${id}">—</b></div>`;
}
function textBtn(id, key, name) {
  return `<button class="text-btn" id="${id}" aria-pressed="false">${icon(key, 18)}<span>${name}</span></button>`;
}
const monitors = [
  ['statTemp', 'thermo', '平均气温', '#f1b486', '全球近地气温的面积加权平均值'],
  ['statSea', 'waves', '海洋占比', '#75bbff', '与最大连通海域相连的面积占比'],
  ['statGreen', 'leaf', '植被覆盖', '#74d6a3', '陆地当前的植被覆盖率，不含湖泊和海洋'],
  ['statIce', 'snow', '冰雪覆盖', '#aed6f5', '冰川与海冰占星球总面积的比例'],
];
export function initUI() {
  $('ui').innerHTML = `
  <header id="bar">
    <div class="identity">
      <div class="brand"><div class="brand-mark">${mark}</div><div><h1>星壤</h1><span>XINGRANG</span></div></div>
      <div class="rule"></div>
      <button id="worlds" data-tip="选择星球或生成新世界" aria-label="选择星球">
        <span id="worldName">苍屿</span>${icon('chevron', 15)}
      </button>
    </div>
    <div class="action-group">
      ${iconBtn('undo', 'undo', '撤销  Ctrl Z', 21)}
      ${iconBtn('redo', 'redo', '重做  Ctrl Y', 21)}
      ${iconBtn('compare', 'split', '对比上次改造  B', 19, 'wide')}
      <i class="rule wide"></i>
      ${iconBtn('archives', 'folder', '本地存档  Ctrl S', 20, 'wide')}
      ${iconBtn('photo', 'camera', '写真、地图与三维模型  P', 21, 'wide')}
      ${iconBtn('help', 'help', '操作指南  ?', 20, 'wide')}
      <i class="rule wide"></i>
      ${iconBtn('clean', 'eye', '沉浸模式  H', 20, 'wide')}
      ${iconBtn('full', 'expand', '全屏  F', 19, 'wide')}
      ${iconBtn('togglePanel', 'sliders', '行星数据与环境调节', 20, 'narrow')}
      ${iconBtn('menu', 'more', '更多功能', 21, 'tiny')}
    </div>
  </header>

  <nav class="glass" id="toolDock" aria-label="改造工具">
    ${TOOLS.map((key, i) => `<button data-tool="${key}" aria-label="${TOOL_NAMES[i]}" aria-pressed="false" data-tip="${tips[key]}  [${i + 1}]">${icon(key, 24)}<span>${TOOL_NAMES[i]}</span></button>`).join('')}
  </nav>

  <section id="brush" class="glass" hidden>
    <div class="section-head"><strong id="brushTitle">抬升</strong>${iconBtn('brushClose', 'close', '返回旋转  Esc', 16)}</div>
    <div class="brush-row">
      ${slider('radius', '半径', null, 2, 25, 1, 8)}${slider('power', '强度', null, 5, 100, 1, 50)}
    </div>
    <div class="brush-foot">右键拖动可旋转</div>
  </section>

  <div id="panel">
    <section id="monitor" class="glass">
      <div class="section-head">
        <strong><i class="dot" id="liveDot"></i>行星监测</strong>
        <button id="live" aria-live="polite" disabled>正在演算</button>
        ${iconBtn('hidePanel', 'hide', '收起侧栏  Tab', 17)}
      </div>
      <div class="metrics">${monitors.map((m) => metric(...m)).join('')}</div>
    </section>
    <section id="probe" class="glass" hidden>
      <div class="section-head"><strong>${icon('probe', 18)}地表探针</strong>${iconBtn('unpin', 'close', '移除探针', 17)}</div>
      <div id="sample"></div>
      <div class="profile-actions">
        <button id="trace" class="secondary" aria-pressed="false">${icon('erosion', 16)}<span>追踪水路</span></button>
        <button id="windProfile" class="secondary" aria-pressed="false">${icon('wind', 16)}<span>风雨剖面</span></button>
      </div>
    </section>
    <section id="profile" class="glass" hidden>
      <div class="section-head"><strong id="profileName"></strong>${iconBtn('closeProfile', 'close', '返回环境调节', 16)}</div>
      <div id="profileData"></div>
    </section>
    <section id="conditions" class="glass">
      <div class="section-head"><strong>环境调节</strong>${iconBtn('resetEnv', 'reset', '还原初始环境', 16)}</div>
      <div class="sliders">
        ${configSliders.map((m) => slider(...m)).join('')}
      </div>
      <div id="seasons" role="group" aria-label="季节">
      ${['春分', '夏至', '秋分', '冬至'].map((s, i) => `<button data-season="${i * 90}" aria-pressed="false">${s}</button>`).join('')}
      </div>
      <button id="erode" class="secondary" data-tip="按当前流量和坡度进行三轮河床冲刷、泥沙沉积与水系重算">${icon('erosion', 17)}<span>模拟侵蚀</span>${icon('right', 14)}</button>
    </section>
    <button id="panelDone" class="secondary narrow">${icon('check', 16)}完成</button>
  </div>
  ${iconBtn('showPanel', 'hide', '展开侧栏  Tab', 19, 'glass')}

  <div id="bottom">
    <div id="zoom" class="glass">
      ${iconBtn('minus', 'minus', '缩小  −', 18)}
      <button id="scale" data-tip="恢复 100% 缩放">100%</button>
      ${iconBtn('plus', 'plus', '放大  +', 18)}<i class="rule"></i>
      ${iconBtn('home', 'home', '视角归位  R', 19)}
    </div>
    <nav id="layers" class="glass" aria-label="显示图层">
      ${LAYERS.map((name, i) => `<button data-layer="${i}" aria-label="${name}" aria-pressed="false"><canvas class="orb" width="80" height="80"></canvas><span>${name}</span></button>`).join('')}
    </nav>
    <div id="display" class="glass">
      ${textBtn('spin', 'spin', '自转')}${textBtn('clouds', 'clouds', '云层')}${textBtn('diurnal', 'diurnal', '昼夜')}
    </div>
  </div>

  <div id="legend" class="glass" hidden></div>
  <button id="windToggle" class="glass" hidden aria-label="显示主导风向" data-tip="显示主导风向，亮端指向下风处">${icon('wind', 18)}风向</button>
  <div id="hint">${icon('mouse', 16)}<span id="hintText"></span></div>
  <div id="pin" hidden></div>
  <div id="dotCursor" hidden></div>
  <div id="editReport" class="glass" hidden><span></span><button id="reportCompare">对比 ${icon('split', 15)}</button></div>
  <div id="compareBar" hidden>
    <div id="beforeTag">改造前</div><div id="afterTag">改造后</div>
    <input type="range" id="splitRange" min="0" max="100" step="0.2" value="50" aria-label="调整对比分界">
    <div id="grip"><span>‹</span><span>›</span></div>
  </div>
  <div id="compExit" hidden><button class="secondary">退出对比 ${icon('close', 16)}</button></div>
  `;
  $('leave').innerHTML = icon('shrink', 19) + '<span>退出沉浸</span>';
  $('loadingMark').innerHTML = mark.replaceAll('logo', 'bootlogo');
  $('closeDialog').innerHTML = icon('close', 20);
}

export function setRange(id, value, text) {
  const el = $(id);
  el.value = String(value);
  const frac = (el.valueAsNumber - Number(el.min)) / (Number(el.max) - Number(el.min));
  el.style.setProperty('--percent', frac * 100 + '%');
  el.setAttribute('aria-valuetext', text);
  $(id + 'Out').textContent = text;
}
export function selectGroup(key, selected) {
  for (const el of find('[data-' + key + ']'))
    el.setAttribute('aria-pressed', String(el.dataset[key] === String(selected)));
}
export function legend(layer) {
  selectGroup('layer', layer);
  const el = $('legend');
  el.hidden = !layer;
  if (!layer) return;
  const [title, left, mid, right, gradient] = LEGENDS[layer];
  el.innerHTML = `<b>${title}</b><div class="bar-key"><div class="ramp" style="background:linear-gradient(90deg,${gradient})"></div><div><span>${left}</span><span>${mid}</span><span>${right}</span></div></div>`;
}
export function renderStats(stats) {
  const num = (id, v, unit) => {
    $(id).innerHTML = v.toFixed(1) + ` <small>${unit}</small>`;
  };
  num('statTemp', stats.meanT, '°C');
  num('statSea', stats.ocean * 100, '%');
  num('statGreen', stats.green * 100, '%');
  num('statIce', stats.ice * 100, '%');
}

let toastTimer;
export function toast(text, timeout = 2700) {
  clearTimeout(toastTimer);
  const el = $('toast');
  el.textContent = text;
  el.classList.add('on');
  toastTimer = setTimeout(() => el.classList.remove('on'), timeout);
}
export function tooltips() {
  const tip = $('tip');
  let timer;
  const clear = () => {
    clearTimeout(timer);
    tip.hidden = true;
  };
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    const button = e.target.closest('[data-tip]');
    if (!button) return;
    clear();
    timer = setTimeout(() => {
      if (!button.isConnected || !button.matches(':hover') || button.disabled) return;
      tip.textContent = button.dataset.tip;
      tip.hidden = false;
      const b = button.getBoundingClientRect();
      const x = Math.max(
        10,
        Math.min(innerWidth - tip.offsetWidth - 10, b.left + b.width * 0.5 - tip.offsetWidth * 0.5)
      );
      const y = b.top > tip.offsetHeight + 14 ? b.top - tip.offsetHeight - 9 : b.bottom + 9;
      tip.style.transform = 'translate(' + x + 'px,' + y + 'px)';
    }, 520);
  });
  document.addEventListener('pointerout', clear);
  document.addEventListener('pointerdown', clear);
  window.addEventListener('blur', clear);
}
export function modal(title, content, kind = '') {
  const d = $('dialog');
  d.className = kind;
  $('dialogTitle').textContent = title;
  $('dialogBody').innerHTML = content;
  if (!d.open) d.showModal();
  $('dialogBody').scrollTop = 0;
}
