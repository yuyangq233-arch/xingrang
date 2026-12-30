import { normal, nearest, vectorAt, clamp, PLANET_KM } from './globe.js';
import { windAt } from './climate.js';
import { $ } from './interface.js';

// The exact same tangent field supplies atmosphere transport, tracer
// animation and user-selected upwind/downwind profiles. Midpoint RK2 on S².
export function advect(p, step) {
  const [x, y, z] = p;
  const [a, b, c] = windAt(x, y, z);
  const mid = normal(x + a * step * 0.5, y + b * step * 0.5, z + c * step * 0.5);
  const [u, v, w] = windAt(...mid);
  return normal(x + u * step, y + v * step, z + w * step);
}
export function airPath(grid, origin, reach = 2000) {
  const sides = [];
  for (const sign of [-1, 1]) {
    let p = vectorAt(grid, origin),
      i = origin;
    const side = [],
      step = sign * grid.spacing * 0.45;
    for (let j = 0; j < Math.ceil(reach / (Math.abs(step) * PLANET_KM)); j++) {
      p = advect(p, step);
      const u = nearest(grid, p, i);
      if (u !== i) side.push(u);
      i = u;
    }
    sides.push(side);
  }
  return [...sides[0].reverse(), origin, ...sides[1]];
}
export function samplePath(grid, world, state, path, probe, air) {
  const results = [];
  let distance = 0;
  const cellKm2 = (4 * Math.PI * PLANET_KM * PLANET_KM) / grid.count;
  for (let t = 0; t < path.length; t++) {
    const i = path[t],
      p = vectorAt(grid, i);
    if (t) {
      const a = results[t - 1].p;
      distance += Math.acos(clamp(a[0] * p[0] + a[1] * p[1] + a[2] * p[2], -1, 1)) * PLANET_KM;
    }
    results.push({
      i,
      p,
      distance,
      h: (world.bed[i] - world.env.sea + state.water[i]) * 1000,
      metric: air ? state.rain[i] : (state.flow[i] * cellKm2) / 1000,
    });
  }
  const at = Math.max(0, path.indexOf(probe)),
    offset = results[at].distance;
  for (const r of results) {
    r.u = distance > 0 ? r.distance / distance : 0.5;
    r.distance -= offset;
  }
  return { results, at, distance };
}
const niceMax = (v) => {
  if (v < 1) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return Math.ceil(v / p) * p;
};
export function profileGraph(grid, world, state, path, probe, air, onPoint) {
  const { results, at, distance } = samplePath(grid, world, state, path, probe, air);
  const height = Math.max(...results.map((r) => r.h), 500),
    low = Math.min(...results.map((r) => r.h), 0);
  const high = niceMax(height),
    lowMark = low < 0 ? -niceMax(-low) : 0;
  const maxM = niceMax(Math.max(...results.map((r) => r.metric)));
  const W = 230,
    H = 108;
  const row = (fn) => results.map((r) => [+(r.u * W).toFixed(2), +fn(r).toFixed(2)].join(',')).join(' ');
  const highline = row((r) => H - 5 - ((H - 13) * (r.h - lowMark)) / (high - lowMark));
  const metric = row((r) => H - 5 - ((H - 13) * r.metric) / maxM);
  const panel = $('profileData');
  $('profileName').textContent = air ? '沿风向剖面' : '沿程剖面';
  if (results.length < 2) {
    panel.innerHTML = '<p class="muted">这里是内陆汇水终点，水流在此止步。试着移到附近的山坡。</p>';
    return;
  }
  const label = air ? '降水' : '径流量';
  const unit = air ? 'mm' : 'km³/年';
  const end = state.ocean[path.at(-1)] ? '入海口' : '汇水点';
  panel.innerHTML = `
    <div class="profile-key"><span>水陆表面</span><span>${label}</span></div>
    <div class="section-plot" tabindex="0" role="slider" aria-label="沿剖面移动读数" aria-valuemin="0" aria-valuemax="${results.length - 1}">
      <svg viewBox="0 0 ${W} ${H}" width="100%" preserveAspectRatio="none" fill="none" aria-hidden="true">
        <defs><linearGradient id="hill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#c2cbd4" stop-opacity=".68"/><stop offset="1" stop-color="#859cb1" stop-opacity=".1"/>
        </linearGradient></defs>
        <path d="M0 11H230M0 42H230M0 73H230M0 104H230" stroke="#749ac0" opacity=".24" stroke-dasharray="3 4"/>
        <polygon points="0,108 ${highline} 230,108" fill="url(#hill)"/>
        <polyline points="${highline}" stroke="#c2d3db" stroke-width="1.2" stroke-linejoin="round"/>
        <polyline points="${metric}" stroke="#73dcbf" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M${results[at].u * W} 0V108" stroke="#ffce87" stroke-dasharray="3 2" opacity=".74"/>
        <path id="sectionMarker" d="M0 0V108" stroke="#ddf4ff" opacity=".85"/>
      </svg>
    </div>
    <div class="plot-caps"><span>${air ? '上风向' : '探针'}</span><span>${Math.round(distance).toLocaleString('en-US')} km</span><span>${air ? '下风向' : end}</span></div>
    <div class="section-detail"></div>
    <p class="section-foot">${air ? '沿主导风向穿过探针，观察山脊两侧的降水差异。' : '沿金线向下游取样，径流量按模型年化估算。'}</p>
  `;
  const chart = panel.querySelector('.section-plot'),
    labelEl = panel.querySelector('.section-detail');
  let sample = at;
  function set(k, mark = true) {
    sample = clamp(k, 0, results.length - 1);
    const r = results[sample];
    $('sectionMarker').setAttribute('transform', 'translate(' + W * r.u + ' 0)');
    const location =
      sample === at
        ? '探针处'
        : (air ? (r.distance < 0 ? '上风 ' : '下风 ') : '下游 ') + Math.abs(Math.round(r.distance)) + ' km';
    const val = air ? Math.round(r.metric) : r.metric < 10 ? r.metric.toFixed(1) : Math.round(r.metric);
    const altitude = Math.round(r.h);
    labelEl.innerHTML = `<div>${location}</div><div class="sample-row">表面海拔 <b>${altitude.toLocaleString('en-US')} m</b></div><div class="sample-row">${label} <b>${val.toLocaleString('en-US')} ${unit}</b></div>`;
    chart.setAttribute('aria-valuenow', sample);
    chart.setAttribute('aria-valuetext', location + '，表面海拔' + altitude + '米，' + label + val + unit);
    onPoint(mark ? r.i : null);
  }
  chart.onpointermove = chart.onpointerdown = (e) => {
    const rect = chart.getBoundingClientRect();
    const u = clamp((e.clientX - rect.left) / rect.width);
    let k = 0;
    for (let j = 1; j < results.length; j++)
      if (Math.abs(results[j].u - u) < Math.abs(results[k].u - u)) k = j;
    set(k);
  };
  chart.onpointerleave = chart.onblur = () => set(at, false);
  chart.onkeydown = (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.stopPropagation();
      e.preventDefault();
      set(sample + (e.key === 'ArrowLeft' ? -1 : 1));
    }
  };
  set(at, false);
}

// Summaries compare whole solved states. Units refer to the area of a
// 6,371 km radius sphere, and all cell areas are geometry-weighted.
export function describeChange(grid, previous, world, state) {
  const { state: before, bed } = previous;
  if (!before) return '';
  let rise = 0,
    loss = 0,
    wet = 0,
    green = 0,
    changed = 0,
    dt = 0,
    dr = 0;
  const km2 = (4 * Math.PI * PLANET_KM ** 2) / grid.count;
  for (let i = 0; i < grid.count; i++) {
    const dh = world.bed[i] - bed[i];
    rise = Math.max(rise, dh);
    loss = Math.min(loss, dh);
    const m = grid.area[i] * km2;
    wet += ((state.water[i] > 0.008) - (before.water[i] > 0.008)) * m;
    green += (state.veg[i] - before.veg[i]) * m;
    if (
      before.next[i] !== state.next[i] &&
      before.flow[i] > grid.count / 5500 &&
      !before.ocean[i] &&
      before.water[i] < 0.008
    )
      changed++;
    const change = state.temp[i] - before.temp[i],
      rain = state.rain[i] - before.rain[i];
    if (Math.abs(change) > Math.abs(dt)) dt = change;
    if (Math.abs(rain) > Math.abs(dr)) dr = rain;
  }
  const bits = [];
  const km = (n) => (Math.abs(n) / 1e4).toFixed(1) + ' 万 km²';
  if (Math.max(rise, -loss) > 0.001)
    bits.push(
      (rise > -loss ? '最高抬升 ' : '最深下切 ') +
        Math.round(Math.max(rise, -loss) * 1000).toLocaleString('en-US') +
        ' m'
    );
  if (changed > 0) bits.push(changed + ' 段河道转向');
  if (Math.abs(wet) > 1000) bits.push((wet > 0 ? '水域增加 ' : '水域减少 ') + km(wet));
  if (Math.abs(green) > 1000) bits.push((green > 0 ? '预计复绿 ' : '预计植被减少 ') + km(green));
  if (Math.abs(dt) >= 0.1) bits.push('最大温差 ' + Math.abs(dt).toFixed(1) + ' °C');
  if (Math.abs(dr) > 1) bits.push('最大雨量差 ' + Math.round(Math.abs(dr)) + ' mm');
  return bits.slice(0, 2).join('　·　');
}
