import * as THREE from 'three';
import { Stage, LOOK, tx, type Look } from '../engine/stage';
import { bio, type BioOpts } from '../engine/material';
import { instances, surfaceNets, smin, tube, merge, xf, ico, sphere, grid, quatTo, type Place, type Sdf } from '../engine/geometry';
import { Rng, V3, TAU, spline, smooth, clamp, lerp, fibonacciSphere, pack } from '../engine/core';
export { THREE, Stage, tx, bio, instances, surfaceNets, smin, tube, merge, xf, ico, sphere, grid, quatTo, Rng, V3, TAU, spline, smooth, clamp, lerp, fibonacciSphere, pack };
export type { BioOpts, Place, Sdf, Look };

export const DEEP: Look = { ...LOOK, bgA: 0x0a2233, bgB: 0x02060c, key: 0xfff1dc, keyI: 1.0, rim: 0x8fd0ff, rimI: 0.9, ambHi: 0x7f9fb8, ambLo: 0x2a2430, ambI: 0.55, ring: 0xcfe6ff, ringI: 0.55, fog: 0x061521, fogStart: 0.35, fogDensity: 0.9, aperture: 0.05, ao: 1, exposure: 1, bloom: 0.8, slab: 0.035, backdrop: 1 };

export abstract class Deep extends Stage {
  constructor() { super(); this.parts.autoLod = true; }
  protected rng = new Rng(4242);
  protected solid(geo: THREE.BufferGeometry, o: BioOpts, p: Parameters<Stage['parts']['add']>[1] = {}, parent: THREE.Object3D = this.scene) { return this.parts.mesh(parent, geo, { alpha: 1, rim: 0.22, rimPow: 3, spec: 0.35, rough: 0.42, sss: 0.55, ...o }, p); }
  protected many(geo: THREE.BufferGeometry, o: BioOpts, list: Place[], p: Parameters<Stage['parts']['add']>[1] = {}, parent: THREE.Object3D = this.scene) { const m = instances(geo, bio({ alpha: 1, rim: 0.2, rimPow: 3, spec: 0.35, rough: 0.42, sss: 0.55, ...o }), list); parent.add(m); this.parts.add(m, p); return m; }
}

/** Closed slab around a parametric mid-surface: gives membranes real thickness and rounded rims. */
export function slab(nu: number, nv: number, f: (u: number, v: number, o: THREE.Vector3) => void, th: number | ((u: number, v: number) => number)): THREE.BufferGeometry {
  const T = typeof th === 'number' ? () => th : th; const pos: number[] = [], uv: number[] = [], idx: number[] = []; const p = V3(), a = V3(), b = V3(), n = V3(); const e = 1e-3; const w = nv + 1;
  for (const s of [1, -1]) for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const u = i / nu, v = j / nv; f(u, v, p); f(Math.min(1, u + e), v, a); f(Math.max(0, u - e), v, b); a.sub(b); const b2 = V3(), c2 = V3(); f(u, Math.min(1, v + e), b2); f(u, Math.max(0, v - e), c2); b2.sub(c2); n.crossVectors(a, b2).normalize(); const ed = Math.min(u, 1 - u) * nu, ev = Math.min(v, 1 - v) * nv; const m = Math.min(1, Math.min(ed, ev)); const h = T(u, v) * 0.5 * Math.sqrt(m); pos.push(p.x + n.x * h * s, p.y + n.y * h * s, p.z + n.z * h * s); uv.push(u, v); }
  const N = (nu + 1) * w; for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const k = i * w + j; idx.push(k, k + w, k + 1, k + 1, k + w, k + w + 1); idx.push(N + k, N + k + 1, N + k + w, N + k + 1, N + k + w + 1, N + k + w); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

/** Molecular surface: smooth union of residue-scale spheres. */
export function molecule(atoms: number[][], k = 1.2, res = 44): THREE.BufferGeometry {
  let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (const a of atoms) for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i]!, a[i]! - a[3]! * 1.3); mx[i] = Math.max(mx[i]!, a[i]! + a[3]! * 1.3); }
  // each residue is splatted into the sample grid, so cost follows surface detail rather than volume
  return surfaceNets(null, mn, mx, res, (f, [nx, ny, nz], h) => { for (const a of atoms) { const r = a[3]!, R = r + k + 1.8 * h; const lo = [0, 1, 2].map((i) => Math.max(0, Math.floor((a[i]! - R - mn[i]!) / h))), hi = [0, 1, 2].map((i) => Math.min([nx, ny, nz][i]! - 1, Math.ceil((a[i]! + R - mn[i]!) / h)));
    for (let z = lo[2]!; z <= hi[2]!; z++) { const dz = mn[2]! + z * h - a[2]!; for (let y = lo[1]!; y <= hi[1]!; y++) { const dy = mn[1]! + y * h - a[1]!; const s = dy * dy + dz * dz; if (s > R * R) continue; let i = (z * ny + y) * nx + lo[0]!; for (let x = lo[0]!; x <= hi[0]!; x++, i++) { const dx = mn[0]! + x * h - a[0]!; const q = Math.sqrt(dx * dx + s) - r, d = f[i]!; if (q < d + k) { const g = Math.max(k - Math.abs(d - q), 0) / k; f[i] = Math.min(d, q) - g * g * k * 0.25; } } } } } });
}
/** Knobbly globule from random residues around a set of lobes. */
export function globule(rng: Rng, lobes: number[][], per = 16, r = 0.42): number[][] { const out: number[][] = []; for (const l of lobes) { out.push([l[0]!, l[1]!, l[2]!, l[3]! * 0.82]); for (let i = 0; i < per; i++) { const d = rng.dir(); out.push([l[0]! + d.x * l[3]! * 0.72, l[1]! + d.y * l[3]! * 0.72, l[2]! + d.z * l[3]! * 0.72, l[3]! * r * rng.range(0.75, 1.15)]); } } return out; }
/** Rod-shaped cell with true hemispherical ends, long axis +Y. */
export const rod = (r: number, half: number, seg = 18) => grid(28, seg, (u, v, p) => { const q = Math.PI * r * 0.5, s = u * (2 * q + 2 * half); let y: number, w: number; if (s < q) { const a = s / r; y = -half - Math.cos(a) * r; w = Math.sin(a) * r; } else if (s < q + 2 * half) { y = -half + s - q; w = r; } else { const a = (s - q - 2 * half) / r; y = half + Math.sin(a) * r; w = Math.cos(a) * r; } p.set(Math.cos(v * TAU) * Math.max(w, 1e-4), y, Math.sin(v * TAU) * Math.max(w, 1e-4)); }, false, true);
export const helix = (r: number, pitch: number, turns: number, n = 60, ph = 0): THREE.Vector3[] => Array.from({ length: n + 1 }, (_, i) => { const t = i / n; const a = t * turns * TAU + ph; return V3(Math.cos(a) * r, t * turns * pitch, Math.sin(a) * r); });
export const samples = (g: THREE.BufferGeometry, rng: Rng, n: number, ok: (p: THREE.Vector3, nrm: THREE.Vector3) => boolean): { p: THREE.Vector3; n: THREE.Vector3 }[] => { const P = g.getAttribute('position') as THREE.BufferAttribute, N = g.getAttribute('normal') as THREE.BufferAttribute; const out: { p: THREE.Vector3; n: THREE.Vector3 }[] = []; for (let i = 0; i < n * 14 && out.length < n; i++) { const k = Math.floor(rng.next() * P.count); const p = V3().fromBufferAttribute(P, k), q = V3().fromBufferAttribute(N, k); if (ok(p, q)) out.push({ p, n: q }); } return out; };
export const colr = (h: number) => new THREE.Color(h);
