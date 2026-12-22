import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { V3, TAU } from './core';

export type Sdf = (x: number, y: number, z: number) => number;

export const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);
export const sdEllipsoid = (x: number, y: number, z: number, rx: number, ry: number, rz: number) => {
  const k0 = Math.hypot(x / rx, y / ry, z / rz); if (k0 < 1e-6) return -Math.min(rx, ry, rz);
  const k1 = Math.hypot(x / (rx * rx), y / (ry * ry), z / (rz * rz)); return (k0 * (k0 - 1)) / k1;
};
export const sdCapsule = (x: number, y: number, z: number, a: number[], b: number[], ra: number, rb = ra) => {
  const bx = b[0]! - a[0]!, by = b[1]! - a[1]!, bz = b[2]! - a[2]!; const px = x - a[0]!, py = y - a[1]!, pz = z - a[2]!;
  const h = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
  return Math.hypot(px - bx * h, py - by * h, pz - bz * h) - (ra + (rb - ra) * h);
};

/** Sparse naive surface nets with analytic-gradient normals. */
/** Writes distances straight into the sample grid: f[(z*ny+y)*nx+x] at min + index*h. */
export type Fill = (f: Float32Array, n: [number, number, number], h: number) => void;
export function surfaceNets(sdf_: Sdf | null, min: number[], max: number[], res: number, fill?: Fill): THREE.BufferGeometry {
  let sdf: Sdf = sdf_ ?? (() => 1); const size = [max[0]! - min[0]!, max[1]! - min[1]!, max[2]! - min[2]!]; const h = Math.max(...size) / res;
  const B = 4; const n = size.map((s) => Math.ceil(s / h / B) * B + 1); const [nx, ny, nz] = n as [number, number, number];
  const f = new Float32Array(nx * ny * nz).fill(1e3); const id = (x: number, y: number, z: number) => (z * ny + y) * nx + x;
  const active: number[] = []; const reach = h * B * 0.87 * 1.7;
  if (fill) { fill(f, [nx, ny, nz], h); const top = 3 * h; for (let i = 0; i < f.length; i++) if (f[i]! > top) f[i] = top; // band-limit so interpolated gradients stay clean
    sdf = (x, y, z) => { const a = Math.min(nx - 1.001, Math.max(0, (x - min[0]!) / h)), b = Math.min(ny - 1.001, Math.max(0, (y - min[1]!) / h)), c = Math.min(nz - 1.001, Math.max(0, (z - min[2]!) / h)); const i = a | 0, j = b | 0, k = c | 0, u = a - i, v = b - j, w = c - k; const o = id(i, j, k), p = o + nx * ny; const L4 = (q: number) => (f[q]! * (1 - u) + f[q + 1]! * u) * (1 - v) + (f[q + nx]! * (1 - u) + f[q + nx + 1]! * u) * v; return L4(o) * (1 - w) + L4(p) * w; };
    for (let bz = 0; bz < nz - 1; bz += B) for (let by = 0; by < ny - 1; by += B) for (let bx = 0; bx < nx - 1; bx += B) { let neg = false, pos_ = false; for (let z = bz; z <= bz + B && !(neg && pos_); z++) for (let y = by; y <= by + B; y++) for (let x = bx; x <= bx + B; x++) { if (f[id(x, y, z)]! < 0) neg = true; else pos_ = true; } if (neg && pos_) active.push(bx, by, bz); } }
  else for (let bz = 0; bz < nz - 1; bz += B) for (let by = 0; by < ny - 1; by += B) for (let bx = 0; bx < nx - 1; bx += B) {
    const d = sdf(min[0]! + (bx + B / 2) * h, min[1]! + (by + B / 2) * h, min[2]! + (bz + B / 2) * h);
    const near = Math.abs(d) < reach; if (near) active.push(bx, by, bz);
    for (let z = bz; z <= bz + B; z++) for (let y = by; y <= by + B; y++) for (let x = bx; x <= bx + B; x++) {
      const i = id(x, y, z); if (near) { if (Math.abs(f[i]!) >= 500) f[i] = sdf(min[0]! + x * h, min[1]! + y * h, min[2]! + z * h); } else if (f[i] === 1e3 && d < 0) f[i] = -1e3;
    }
  }
  const pos: number[] = [], idx: number[] = []; const vid = new Int32Array(nx * ny * nz).fill(-1);
  const E = [[0,1],[2,3],[4,5],[6,7],[0,2],[1,3],[4,6],[5,7],[0,4],[1,5],[2,6],[3,7]]; const cv = new Float32Array(8);
  for (let a = 0; a < active.length; a += 3) for (let z = active[a + 2]!; z < active[a + 2]! + B; z++) for (let y = active[a + 1]!; y < active[a + 1]! + B; y++) for (let x = active[a]!; x < active[a]! + B; x++) {
    let mask = 0; for (let c = 0; c < 8; c++) { const v = f[id(x + (c & 1), y + ((c >> 1) & 1), z + (c >> 2))]!; cv[c] = v; if (v < 0) mask |= 1 << c; }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, k = 0;
    for (const [p, q] of E as [number, number][]) { const a0 = cv[p]!, b0 = cv[q]!; if (a0 < 0 === b0 < 0) continue; const t = a0 / (a0 - b0); sx += (p & 1) + ((q & 1) - (p & 1)) * t; sy += ((p >> 1) & 1) + (((q >> 1) & 1) - ((p >> 1) & 1)) * t; sz += (p >> 2) + ((q >> 2) - (p >> 2)) * t; k++; }
    vid[id(x, y, z)] = pos.length / 3; pos.push(min[0]! + (x + sx / k) * h, min[1]! + (y + sy / k) * h, min[2]! + (z + sz / k) * h);
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
  for (let a = 0; a < active.length; a += 3) for (let z = active[a + 2]!; z < active[a + 2]! + B; z++) for (let y = active[a + 1]!; y < active[a + 1]! + B; y++) for (let x = active[a]!; x < active[a]! + B; x++) {
    const s = f[id(x, y, z)]! < 0;
    if (y > 0 && z > 0 && s !== f[id(x + 1, y, z)]! < 0) quad(vid[id(x, y - 1, z - 1)]!, vid[id(x, y, z - 1)]!, vid[id(x, y, z)]!, vid[id(x, y - 1, z)]!, !s);
    if (x > 0 && z > 0 && s !== f[id(x, y + 1, z)]! < 0) quad(vid[id(x - 1, y, z - 1)]!, vid[id(x, y, z - 1)]!, vid[id(x, y, z)]!, vid[id(x - 1, y, z)]!, s);
    if (x > 0 && y > 0 && s !== f[id(x, y, z + 1)]! < 0) quad(vid[id(x - 1, y - 1, z)]!, vid[id(x, y - 1, z)]!, vid[id(x, y, z)]!, vid[id(x - 1, y, z)]!, !s);
  }
  const nrm = new Float32Array(pos.length); const e = h * 0.6;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i]!, y = pos[i + 1]!, z = pos[i + 2]!;
    const a = sdf(x + e, y - e, z - e), b = sdf(x - e, y - e, z + e), c = sdf(x - e, y + e, z - e), d = sdf(x + e, y + e, z + e);
    let gx = a - b - c + d, gy = -a - b + c + d, gz = -a + b - c + d; const l = Math.hypot(gx, gy, gz) || 1; nrm[i] = gx / l; nrm[i + 1] = gy / l; nrm[i + 2] = gz / l;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((pos.length / 3) * 2), 2)); g.setIndex(idx); return g;
}

/** Swept tube with parallel-transport frames. uv.x runs along the length, uv.y around. */
export function tube(pts: THREE.Vector3[], radius: number | ((t: number, a: number) => number), radial = 8, caps: boolean | 'round' = true, flat = 1): THREE.BufferGeometry {
  const m0 = pts.length, ts = pts.map((_, i) => i / (m0 - 1)), ks = pts.map(() => 1);
  if (caps === 'round') { // domed ends: grown tissue, not a cut pipe
    const R = typeof radius === 'number' ? () => radius : radius; const K = 5; const a = pts[0]!, b = pts[m0 - 1]!; const da = a.clone().sub(pts[1]!).normalize(), db = b.clone().sub(pts[m0 - 2]!).normalize(); const head: THREE.Vector3[] = [], tail: THREE.Vector3[] = []; const kk: number[] = [];
    for (let i = 0; i < K; i++) { const f = ((K - i) / K) * 1.5; kk.push(Math.cos(f)); head.push(a.clone().addScaledVector(da, R(0, 0) * Math.sin(f))); tail.unshift(b.clone().addScaledVector(db, R(1, 0) * Math.sin(f))); }
    pts = [...head, ...pts, ...tail]; ts.unshift(...kk.map(() => 0)); ts.push(...kk.map(() => 1)); ks.unshift(...kk); ks.push(...kk.slice().reverse());
  }
  const n = pts.length; const pos: number[] = [], uv: number[] = [], idx: number[] = []; const T = V3(), Nn = V3(), Bn = V3(), prev = V3();
  const tan = (i: number, o: THREE.Vector3) => o.subVectors(pts[Math.min(n - 1, i + 1)]!, pts[Math.max(0, i - 1)]!).normalize();
  tan(0, T); Nn.set(Math.abs(T.y) < 0.9 ? 0 : 1, Math.abs(T.y) < 0.9 ? 1 : 0, 0).cross(T).normalize(); prev.copy(T); const q = new THREE.Quaternion();
  for (let i = 0; i < n; i++) {
    tan(i, T); q.setFromUnitVectors(prev, T); Nn.applyQuaternion(q).addScaledVector(T, -Nn.dot(T)).normalize(); Bn.crossVectors(T, Nn); prev.copy(T); const t = ts[i]!;
    for (let j = 0; j <= radial; j++) { const a = (j / radial) * TAU; const r = (typeof radius === 'number' ? radius : radius(t, a)) * ks[i]!; const c = Math.cos(a) * r, s = Math.sin(a) * r * flat; pos.push(pts[i]!.x + Nn.x * c + Bn.x * s, pts[i]!.y + Nn.y * c + Bn.y * s, pts[i]!.z + Nn.z * c + Bn.z * s); uv.push(t, j / radial); }
  }
  const w = radial + 1; for (let i = 0; i < n - 1; i++) for (let j = 0; j < radial; j++) { const a = i * w + j, b = a + w; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  if (caps) for (const [e, fl] of [[0, true], [n - 1, false]] as [number, boolean][]) { const c = pos.length / 3; pos.push(pts[e]!.x, pts[e]!.y, pts[e]!.z); uv.push(e ? 1 : 0, 0.5); for (let j = 0; j < radial; j++) { const a = e * w + j; fl ? idx.push(c, a + 1, a) : idx.push(c, a, a + 1); } }
  return finish(pos, uv, idx, radial, n);
}

function finish(pos: number[], uv: number[], idx: number[], radial: number, rows: number) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const nn = g.getAttribute('normal') as THREE.BufferAttribute; const w = radial + 1; const v = V3(), u = V3();
  for (let i = 0; i < rows; i++) { v.fromBufferAttribute(nn, i * w); u.fromBufferAttribute(nn, i * w + radial); v.add(u).normalize(); nn.setXYZ(i * w, v.x, v.y, v.z); nn.setXYZ(i * w + radial, v.x, v.y, v.z); }
  return g;
}

/** Parametric grid. wrapU/wrapV smooth the seam normals. */
export function grid(nu: number, nv: number, f: (u: number, v: number, o: THREE.Vector3) => void, wrapU = false, wrapV = false): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = []; const o = V3();
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { f(i / nu, j / nv, o); pos.push(o.x, o.y, o.z); uv.push(i / nu, j / nv); }
  const w = nv + 1; for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * w + j, b = a + w; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const nn = g.getAttribute('normal') as THREE.BufferAttribute; const a = V3(), b = V3(); const join = (p: number, q: number) => { a.fromBufferAttribute(nn, p); b.fromBufferAttribute(nn, q); a.add(b).normalize(); nn.setXYZ(p, a.x, a.y, a.z); nn.setXYZ(q, a.x, a.y, a.z); };
  if (wrapV) for (let i = 0; i <= nu; i++) join(i * w, i * w + nv);
  if (wrapU) for (let j = 0; j <= nv; j++) join(j, nu * w + j);
  return g;
}

/**
 * Lens-shaped solid from a 2D silhouette: used wherever the outline is what makes the organism recognisable.
 * half(x, y) is the half thickness at the medial line.
 */
export function lens(outline: THREE.Vector3[], centre: THREE.Vector3, half: (x: number, y: number) => number, rings = 22, power = 2.4): THREE.BufferGeometry {
  const m = outline.length; const pos: number[] = [], uv: number[] = [], idx: number[] = []; const row = m; const rows = rings * 2 - 1;
  // rings from +z pole, over the rim, to the -z pole
  for (let s = 1; s <= rows; s++) {
    const k = s <= rings ? s / rings : (rings * 2 - s) / rings; const sg = s <= rings ? 1 : -1; const r = Math.sin(k * Math.PI * 0.5);
    for (let i = 0; i < m; i++) { const x = centre.x + (outline[i]!.x - centre.x) * r, y = centre.y + (outline[i]!.y - centre.y) * r; pos.push(x, y, centre.z + sg * half(x, y) * Math.sqrt(Math.max(0, 1 - Math.pow(r, power)))); uv.push(i / m, r); }
  }
  for (let s = 0; s < rows - 1; s++) for (let i = 0; i < m; i++) { const j = (i + 1) % m; const a = s * row + i, b = s * row + j, c = a + row, d = b + row; idx.push(a, c, b, b, c, d); }
  const top = pos.length / 3; pos.push(centre.x, centre.y, centre.z + half(centre.x, centre.y)); uv.push(0, 0); const bot = top + 1; pos.push(centre.x, centre.y, centre.z - half(centre.x, centre.y)); uv.push(0, 0);
  for (let i = 0; i < m; i++) { const j = (i + 1) % m; idx.push(top, i, j); idx.push(bot, (rows - 1) * row + j, (rows - 1) * row + i); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  // guarantee outward winding regardless of outline direction
  const n0 = g.getAttribute('normal') as THREE.BufferAttribute; if (n0.getZ(top) < 0) { const ix = g.getIndex()!; for (let i = 0; i < ix.count; i += 3) { const t = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, t); } g.computeVertexNormals(); }
  return g;
}

export const sphere = (r = 1, w = 24, h = 16) => mergeSeam(new THREE.SphereGeometry(r, w, h));
export const ico = (r = 1, d = 2) => { const g = new THREE.IcosahedronGeometry(r, d); g.deleteAttribute('uv'); g.deleteAttribute('normal'); const m = mergeVertices(g, 1e-5); m.computeVertexNormals(); m.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(m.getAttribute('position').count * 2), 2)); m.userData.ico = [r, d]; return m; };
const lowIco = new Map<string, THREE.BufferGeometry>(); const icoLod = (r: number, d: number) => { const k = r.toFixed(5) + '/' + d; let g = lowIco.get(k); if (!g) lowIco.set(k, (g = ico(r * (d === 0 ? 1.12 : 1.02), d))); return g; };
/** Untouched icospheres can drop to 80 or 20 triangles when they cover only a few pixels. */
function attachLods(m: THREE.InstancedMesh, src: THREE.BufferGeometry, mean: number) { const t = src.userData.ico as [number, number] | undefined; if (!t || t[1] < 1) return; src.computeBoundingBox(); const b = src.boundingBox!; const ok = [b.min.x + b.max.x, b.min.y + b.max.y, b.min.z + b.max.z].every((v) => Math.abs(v) < t[0] * 0.08) && [b.max.x, b.max.y, b.max.z].every((v) => Math.abs(v - t[0]) < t[0] * 0.17); if (!ok) return; const ax = m.geometry.getAttribute('aX'); const mk = (d: number) => { let g = icoLod(t[0], d); if (ax) { g = g.clone(); g.setAttribute('aX', ax); } return g; }; m.userData.lods = [mk(0), t[1] > 1 ? mk(1) : m.geometry, m.geometry, t[1] < 3 && m.count < 1500 ? mk(3) : m.geometry]; m.userData.er = t[0] * mean; }
/** Picks detail from the on-screen radius of one element, in pixels. */
export function setLod(m: THREE.Object3D, pxPerUnit: number) { const l = m.userData.lods as THREE.BufferGeometry[] | undefined; if (!l) return; const px = (m.userData.er as number) * pxPerUnit; const [a, b] = (m.userData.lodPx as [number, number] | undefined) ?? [1.7, 5]; const g = l[px < a ? 0 : px < b ? 1 : px < 30 || !l[3] ? 2 : 3]!; if ((m as THREE.Mesh).geometry !== g) (m as THREE.Mesh).geometry = g; }
const mergeSeam = (g: THREE.BufferGeometry) => g;
export const merge = (gs: THREE.BufferGeometry[]) => { const list = gs.map((g) => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); return g.index ? g : mergeVertices(g); }); const m = mergeGeometries(list, false); if (!m) throw new Error('merge failed'); return m; };
export const xf = (g: THREE.BufferGeometry, p = V3(), r = new THREE.Euler(), s: number | THREE.Vector3 = 1) => g.applyMatrix4(new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromEuler(r), typeof s === 'number' ? V3(s, s, s) : s));

/** Instanced mesh from placements. */
export interface Place { p: THREE.Vector3; q?: THREE.Quaternion; s?: number | THREE.Vector3; c?: THREE.Color; x?: number[] }
export function instances(g: THREE.BufferGeometry, mat: THREE.Material, list: Place[]): THREE.InstancedMesh {
  const m = new THREE.InstancedMesh(g, mat, list.length); const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = V3(1, 1, 1); const hasC = list.some((l) => l.c), hasX = list.some((l) => l.x); const X = hasX ? new Float32Array(list.length * 4) : null;
  list.forEach((l, i) => { S.setScalar(1); if (typeof l.s === 'number') S.setScalar(l.s); else if (l.s) S.copy(l.s); M.compose(l.p, l.q ?? Q.identity(), S); m.setMatrixAt(i, M); if (hasC) m.setColorAt(i, l.c ?? new THREE.Color(1, 1, 1)); if (X && l.x) for (let k = 0; k < 4; k++) X[i * 4 + k] = l.x[k] ?? 0; });
  if (X) { m.geometry = g.clone(); m.geometry.setAttribute('aX', new THREE.InstancedBufferAttribute(X, 4)); (mat as THREE.ShaderMaterial).defines = { ...(mat as THREE.ShaderMaterial).defines, HAS_AX: 1 }; }
  { const u = (mat as THREE.ShaderMaterial).uniforms?.uBR; if (u && !X) { g.computeBoundingSphere(); const b = g.boundingSphere!; u.value = (b.center.length() + b.radius) * 1.15; } }
  let mean = 0; const step = Math.max(1, Math.floor(list.length / 40)); let cnt = 0; for (let i = 0; i < list.length; i += step) { const s = list[i]!.s; mean += typeof s === 'number' ? s : s ? Math.max(s.x, s.y, s.z) : 1; cnt++; } attachLods(m, g, cnt ? mean / cnt : 1);
  m.frustumCulled = false; return m;
}
export const quatTo = (dir: THREE.Vector3, from = V3(0, 1, 0)) => new THREE.Quaternion().setFromUnitVectors(from, dir.clone().normalize());
