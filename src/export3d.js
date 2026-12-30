import { clamp, TAU } from './globe.js';
import { MIN_H, MAX_H, PRESETS } from './terrain.js';
import { project, sampleScalar } from './projection.js';
import { HEIGHT_SCALE } from './orbit.js';
import { computeSmoothNormals } from './normals.js';

const utf8 = new TextEncoder();
const align4 = (n) => (n + 3) & ~3;

// Split only seam and polar UVs. Positions and smooth normals are shared
// verbatim across duplicated vertices so the model remains visually closed.
export function meshData(grid, world, state) {
  const { tris, pos, count } = grid;
  const coords = new Float32Array(pos.length),
    normals = new Float32Array(pos.length),
    uv = new Float32Array(count * 2);
  const pole = new Uint8Array(count);
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < count; i++) {
    const h = clamp(world.bed[i] - world.env.sea + state.water[i], -3, 11);
    const r = 1 + HEIGHT_SCALE * h;
    for (let j = 0; j < 3; j++) {
      const k = i * 3 + j;
      coords[k] = pos[k] * r;
      min[j] = Math.min(min[j], coords[k]);
      max[j] = Math.max(max[j], coords[k]);
    }
    uv[2 * i] = 0.5 + Math.atan2(pos[3 * i], pos[3 * i + 2]) / TAU;
    uv[2 * i + 1] = 0.5 - Math.asin(clamp(pos[3 * i + 1], -1, 1)) / Math.PI;
    if (Math.abs(pos[3 * i + 1]) > 0.9999999) pole[i] = 1;
  }
  computeSmoothNormals(grid, coords, normals);
  const rows = [],
    index = tris.slice(),
    cache = new Map(),
    usedPole = new Set();
  for (let k = 0; k < index.length; k += 3) {
    let lo = 2,
      hi = -1,
      p = -1;
    for (let j = 0; j < 3; j++) {
      const i = tris[k + j],
        u = uv[2 * i];
      if (pole[i]) {
        p = j;
        continue;
      }
      lo = Math.min(lo, u);
      hi = Math.max(hi, u);
    }
    if (hi - lo <= 0.5 && p < 0) continue;
    let avg = 0;
    for (let j = 0; j < 3; j++) {
      const i = tris[k + j];
      if (j === p) continue;
      let u = uv[2 * i];
      if (hi - lo > 0.5 && u < 0.5) {
        u += 1;
        let copy = cache.get(i);
        if (copy === undefined) {
          copy = count + rows.length;
          rows.push([i, u]);
          cache.set(i, copy);
        }
        index[k + j] = copy;
      }
      avg += u * 0.5;
    }
    if (p >= 0) {
      const i = tris[k + p];
      if (!usedPole.has(i)) {
        uv[i * 2] = avg;
        usedPole.add(i);
      } else {
        index[k + p] = count + rows.length;
        rows.push([i, avg]);
      }
    }
  }
  function extend(array, stride) {
    const out = new Float32Array((count + rows.length) * stride);
    out.set(array);
    for (let n = 0; n < rows.length; n++) {
      const [i, u] = rows[n];
      for (let j = 0; j < stride; j++)
        out[(count + n) * stride + j] = stride === 2 && j === 0 ? u : array[i * stride + j];
    }
    return out;
  }
  return { position: extend(coords, 3), normal: extend(normals, 3), uv: extend(uv, 2), index, min, max };
}

export function glb(grid, world, state, jpeg, layerName) {
  const { position, normal, uv, index, min, max } = meshData(grid, world, state);
  const chunks = [position, normal, uv, index, jpeg];
  let offset = 0;
  const bufferViews = chunks.map((data, i) => {
    const result = { buffer: 0, byteOffset: offset, byteLength: data.byteLength };
    if (i !== 4) result.target = i === 3 ? 34963 : 34962;
    offset += align4(data.byteLength);
    return result;
  });
  const count = position.length / 3;
  const name = PRESETS[world.preset].name + ' · ' + layerName;
  const meta = {
    asset: { version: '2.0', generator: 'Xingrang offline planet studio 1.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [
      {
        mesh: 0,
        name,
        extras: {
          seed: world.seed,
          climate: world.env,
          radialScalePerKm: HEIGHT_SCALE,
          meshRadius: 1,
        },
      },
    ],
    meshes: [
      {
        name,
        primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0 }],
      },
    ],
    buffers: [{ byteLength: offset }],
    bufferViews,
    accessors: [
      { bufferView: 0, componentType: 5126, count, type: 'VEC3', min, max },
      { bufferView: 1, componentType: 5126, count, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count, type: 'VEC2' },
      { bufferView: 3, componentType: 5125, count: index.length, type: 'SCALAR' },
    ],
    materials: [
      {
        name,
        pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.91 },
      },
    ],
    textures: [{ source: 0, sampler: 0 }],
    samplers: [{ wrapS: 10497, wrapT: 33071, minFilter: 9987, magFilter: 9729 }],
    images: [{ bufferView: 4, mimeType: 'image/jpeg' }],
  };
  const header = utf8.encode(JSON.stringify(meta)),
    n = align4(header.length);
  const bin = new Uint8Array(12 + 8 + n + 8 + offset),
    view = new DataView(bin.buffer);
  const write = (k, v) => view.setUint32(k, v, true);
  write(0, 0x46546c67);
  write(4, 2);
  write(8, bin.length);
  write(12, n);
  write(16, 0x4e4f534a);
  bin.fill(32, 20, 20 + n);
  bin.set(header, 20);
  write(20 + n, offset);
  write(24 + n, 0x004e4942);
  chunks.forEach((chunk, i) =>
    bin.set(
      new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength),
      28 + n + bufferViews[i].byteOffset
    )
  );
  return new Blob([bin], { type: 'model/gltf-binary' });
}

const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  let x = i;
  for (let j = 0; j < 8; j++) x = (x >>> 1) ^ (x & 1 ? 0xedb88320 : 0);
  return x >>> 0;
});
function pngChunk(name, data) {
  const chunk = new Uint8Array(data.length + 12),
    d = new DataView(chunk.buffer);
  chunk.set(utf8.encode(name), 4);
  chunk.set(data, 8);
  d.setUint32(0, data.length);
  let crc = 0xffffffff;
  for (let i = 4; i < chunk.length - 4; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ chunk[i]) & 255];
  d.setUint32(chunk.length - 4, (crc ^ 0xffffffff) >>> 0);
  return chunk;
}
// Stored DEFLATE blocks are the portable fallback when CompressionStream
// is absent. Scanlines always contain big-endian, un-gamma-corrected samples.
function storeBlocks(data) {
  const length = data.length,
    payload = new Uint8Array(length + 6 + 5 * Math.ceil(length / 65535));
  const view = new DataView(payload.buffer);
  payload[0] = 120;
  payload[1] = 1;
  let p = 2,
    a = 1,
    b = 0;
  for (let i = 0; i < length; i += 65535) {
    const n = Math.min(65535, length - i);
    payload[p++] = +(i + n === length);
    view.setUint16(p, n, true);
    view.setUint16(p + 2, n ^ 65535, true);
    p += 4;
    payload.set(data.subarray(i, i + n), p);
    p += n;
  }
  for (let i = 0; i < length; i++) {
    a = (a + data[i]) % 65521;
    b = (b + a) % 65521;
  }
  view.setUint32(p, b * 65536 + a);
  return payload;
}
export async function heightPNG(grid, world, width = 2048, stored = false) {
  const height = width / 2,
    stride = 1 + width * 2,
    rows = new Uint8Array(height * stride);
  const view = new DataView(rows.buffer);
  project(grid, width, (i, hit) => {
    const h = sampleScalar(world.bed, hit);
    const k = Math.floor(i / width) * stride + 1 + 2 * (i % width);
    view.setUint16(k, Math.round(65535 * clamp((h - MIN_H) / (MAX_H - MIN_H))));
  });
  const header = new Uint8Array(13);
  const ihdr = new DataView(header.buffer);
  ihdr.setUint32(0, width);
  ihdr.setUint32(4, height);
  header[8] = 16;
  header[9] = 0;
  let stream;
  if (!stored && typeof CompressionStream !== 'undefined') {
    const zipped = new Blob([rows]).stream().pipeThrough(new CompressionStream('deflate'));
    stream = new Uint8Array(await new Response(zipped).arrayBuffer());
  } else stream = storeBlocks(rows);
  const info = utf8.encode(
    'Description\0Xingrang equirectangular terrain. height_m = value * 21000 / 65535 - 11000. Sea datum: ' +
      Math.round(world.env.sea * 1000) +
      ' m. North up.'
  );
  return new Blob(
    [
      new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
      pngChunk('IHDR', header),
      pngChunk('tEXt', info),
      pngChunk('IDAT', stream),
      pngChunk('IEND', new Uint8Array()),
    ],
    { type: 'image/png' }
  );
}
