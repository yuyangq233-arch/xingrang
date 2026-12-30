export function computeSmoothNormals(grid, p, out) {
  out.fill(0);
  const { tris } = grid;
  for (let i = 0; i < tris.length; i += 3) {
    const a = tris[i] * 3,
      b = tris[i + 1] * 3,
      c = tris[i + 2] * 3;
    const x = p[b] - p[a],
      y = p[b + 1] - p[a + 1],
      z = p[b + 2] - p[a + 2];
    const u = p[c] - p[a],
      v = p[c + 1] - p[a + 1],
      w = p[c + 2] - p[a + 2];
    const I = y * w - z * v,
      J = z * u - x * w,
      K = x * v - y * u;
    out[a] += I;
    out[a + 1] += J;
    out[a + 2] += K;
    out[b] += I;
    out[b + 1] += J;
    out[b + 2] += K;
    out[c] += I;
    out[c + 1] += J;
    out[c + 2] += K;
  }
  for (let i = 0; i < out.length; i += 3) {
    const f = 1 / Math.sqrt(out[i] ** 2 + out[i + 1] ** 2 + out[i + 2] ** 2);
    out[i] *= f;
    out[i + 1] *= f;
    out[i + 2] *= f;
  }
}
