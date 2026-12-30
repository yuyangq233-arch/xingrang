import { PRESETS, MIN_H, MAX_H } from './terrain.js';
const saveKey = 'xingrang.1.';
export const FILE_LIMIT = 1200000;
function pack(field) {
  const bytes = new Uint8Array(field.buffer, field.byteOffset, field.byteLength);
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}
function unpack(s, count) {
  if (typeof s !== 'string' || s.length > count * 6) throw Error('高度数据有误');
  const binary = atob(s);
  if (binary.length !== count * 4) throw Error('星球分辨率不匹配');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const bed = new Float32Array(bytes.buffer);
  for (const h of bed) if (!Number.isFinite(h) || h < MIN_H || h > MAX_H) throw Error('地形高度超出范围');
  return bed;
}
export function encode(world, view = null, now = Date.now()) {
  const { preset, seed, bed, env } = world;
  return JSON.stringify({
    format: 'XINGRANG',
    version: 1,
    preset,
    seed,
    env,
    saved: now,
    view,
    height: pack(bed),
  });
}
export function decode(source, count) {
  if (typeof source !== 'string' || source.length > FILE_LIMIT) throw Error('存档大小不合要求');
  let s;
  try {
    s = JSON.parse(source);
  } catch {
    throw Error('请选择星壤导出的存档文件');
  }
  if (!s || s.format !== 'XINGRANG' || s.version !== 1) throw Error('未知的存档版本');
  const { preset, seed, env, view } = s;
  if (
    !Number.isInteger(preset) ||
    !PRESETS[preset] ||
    !Number.isInteger(seed) ||
    seed < 0 ||
    seed > 999999999
  )
    throw Error('星球编号或种子有误');
  const valid = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi;
  if (
    !env ||
    !valid(env.sea, -3.5, 3.5) ||
    !valid(env.heat, -35, 35) ||
    !valid(env.vapor, 0, 2.2) ||
    ![0, 90, 180, 270].includes(env.season)
  )
    throw Error('存档环境数据有误');
  const bed = unpack(s.height, count);
  let pose = null;
  if (
    view &&
    Array.isArray(view.q) &&
    view.q.length === 4 &&
    view.q.every((v) => valid(v, -1.001, 1.001)) &&
    Math.abs(Math.hypot(...view.q) - 1) < 0.01 &&
    valid(view.zoom, 0.67, 5.5)
  ) {
    pose = { q: view.q, zoom: view.zoom };
  }
  return {
    preset,
    seed,
    env: { sea: env.sea, heat: env.heat, vapor: env.vapor, season: env.season },
    bed,
    pose,
  };
}
export function storeWorld(key, world, view) {
  localStorage.setItem(saveKey + key, encode(world, view));
}
export function loadWorld(key, count) {
  const s = localStorage.getItem(saveKey + key);
  return s ? decode(s, count) : null;
}
export function describeSlot(i) {
  try {
    const raw = localStorage.getItem(saveKey + i);
    if (!raw) return null;
    const { preset, saved, seed } = JSON.parse(raw);
    if (!Number.isInteger(seed)) return null;
    return {
      name: PRESETS[preset].name,
      seed,
      time: new Date(saved).toLocaleString('zh-CN', {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }),
    };
  } catch {
    return null;
  }
}
export function cloneWorld({ preset, seed, env, bed }) {
  return { preset, seed, env: { ...env }, bed: bed.slice() };
}
export class History {
  constructor(cap = 32) {
    this.past = [];
    this.future = [];
    this.cap = cap;
  }
  keep(stack, w) {
    if (stack.length >= this.cap) stack.shift();
    stack.push(cloneWorld(w));
  }
  push(w) {
    this.keep(this.past, w);
    this.future.length = 0;
  }
  move(w, redo = false) {
    const src = redo ? this.future : this.past,
      dst = redo ? this.past : this.future;
    if (!src.length) return null;
    this.keep(dst, w);
    return src.pop();
  }
}
export function download(blob, name) {
  const url = URL.createObjectURL(blob),
    a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
