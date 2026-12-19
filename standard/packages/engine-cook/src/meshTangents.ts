/**
 * Per-vertex tangents from UV derivatives: each triangle's dP/du and dP/dv, normalised and weighted by
 * the triangle's area, are summed per vertex; the summed dP/du is orthogonalised against the normal and
 * the handedness (w) is the sign of dot(cross(n, t), summed dP/dv). A vertex that no triangle with a
 * usable UV mapping touches gets a unit vector perpendicular to its normal and handedness 1.
 */
export function computeTangents(positions: Float32Array, normals: Float32Array, uvs: Float32Array, indices: Uint32Array): Float32Array {
  const n = positions.length / 3;
  const sAcc = new Float64Array(n * 3);
  const tAcc = new Float64Array(n * 3);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2];
    const e1x = positions[b * 3] - positions[a * 3], e1y = positions[b * 3 + 1] - positions[a * 3 + 1], e1z = positions[b * 3 + 2] - positions[a * 3 + 2];
    const e2x = positions[c * 3] - positions[a * 3], e2y = positions[c * 3 + 1] - positions[a * 3 + 1], e2z = positions[c * 3 + 2] - positions[a * 3 + 2];
    const du1 = uvs[b * 2] - uvs[a * 2], dv1 = uvs[b * 2 + 1] - uvs[a * 2 + 1];
    const du2 = uvs[c * 2] - uvs[a * 2], dv2 = uvs[c * 2 + 1] - uvs[a * 2 + 1];
    const r = du1 * dv2 - du2 * dv1;
    if (!(Math.abs(r) > 0)) continue; // degenerate UV triangle (or NaN)
    const sx = (e1x * dv2 - e2x * dv1) / r, sy = (e1y * dv2 - e2y * dv1) / r, sz = (e1z * dv2 - e2z * dv1) / r;
    const tx = (e2x * du1 - e1x * du2) / r, ty = (e2y * du1 - e1y * du2) / r, tz = (e2z * du1 - e1z * du2) / r;
    const sl = Math.hypot(sx, sy, sz), tl = Math.hypot(tx, ty, tz);
    const area = Math.hypot(e1y * e2z - e1z * e2y, e1z * e2x - e1x * e2z, e1x * e2y - e1y * e2x) / 2;
    if (!(sl > 0) || !(tl > 0) || !Number.isFinite(sl) || !Number.isFinite(tl) || !(area > 0)) continue;
    const ks = area / sl, kt = area / tl;
    for (const v of [a, b, c]) {
      sAcc[v * 3] += sx * ks; sAcc[v * 3 + 1] += sy * ks; sAcc[v * 3 + 2] += sz * ks;
      tAcc[v * 3] += tx * kt; tAcc[v * 3 + 1] += ty * kt; tAcc[v * 3 + 2] += tz * kt;
    }
  }

  const out = new Float32Array(n * 4);
  for (let v = 0; v < n; v++) {
    let nx = normals[v * 3], ny = normals[v * 3 + 1], nz = normals[v * 3 + 2];
    const nl = Math.hypot(nx, ny, nz);
    if (nl > 0) { nx /= nl; ny /= nl; nz /= nl; } else { nx = 0; ny = 1; nz = 0; }
    const sx = sAcc[v * 3], sy = sAcc[v * 3 + 1], sz = sAcc[v * 3 + 2];
    const d = nx * sx + ny * sy + nz * sz;
    let x = sx - nx * d, y = sy - ny * d, z = sz - nz * d;
    const len = Math.hypot(x, y, z);
    let w = 1;
    if (len > 1e-12 && Number.isFinite(len)) {
      x /= len; y /= len; z /= len;
      const bx = ny * z - nz * y, by = nz * x - nx * z, bz = nx * y - ny * x; // cross(n, t)
      if (bx * tAcc[v * 3] + by * tAcc[v * 3 + 1] + bz * tAcc[v * 3 + 2] < 0) w = -1;
    } else {
      [x, y, z] = perpendicular(nx, ny, nz);
    }
    out[v * 4] = x; out[v * 4 + 1] = y; out[v * 4 + 2] = z; out[v * 4 + 3] = w;
  }
  return out;
}

/** A unit vector perpendicular to the unit vector n: the axis least aligned with n, orthogonalised. */
function perpendicular(nx: number, ny: number, nz: number): [number, number, number] {
  const [ax, ay, az] = Math.abs(nx) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const d = nx * ax + ny * ay + nz * az;
  const x = ax - nx * d, y = ay - ny * d, z = az - nz * d;
  const len = Math.hypot(x, y, z);
  return [x / len, y / len, z / len];
}
