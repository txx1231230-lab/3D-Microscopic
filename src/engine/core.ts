import * as THREE from 'three';

export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a: number, b: number, k: number, dt: number) => lerp(a, b, 1 - Math.exp(-k * dt));
export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const TAU = Math.PI * 2;

/** Seeded generator so every build of the drop is identical and screenshots are comparable. */
export class Rng {
  private s: number;
  constructor(seed = 1) { this.s = seed >>> 0; }
  next() { this.s = (this.s + 0x6d2b79f5) | 0; let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  range(a: number, b: number) { return a + (b - a) * this.next(); }
  int(a: number, b: number) { return Math.floor(this.range(a, b + 1)); }
  gauss() { return Math.sqrt(-2 * Math.log(1 - this.next())) * Math.cos(TAU * this.next()); }
  pick<T>(a: readonly T[]): T { return a[Math.floor(this.next() * a.length)]!; }
  shuffle<T>(a: T[]): T[] { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.next() * (i + 1)); const t = a[i]!; a[i] = a[j]!; a[j] = t; } return a; }
  dir(o = V3()) { const z = this.range(-1, 1), a = this.range(0, TAU), r = Math.sqrt(1 - z * z); return o.set(r * Math.cos(a), r * Math.sin(a), z); }
  inSphere(r = 1, o = V3()) { return this.dir(o).multiplyScalar(r * Math.cbrt(this.next())); }
}

/** Evenly distributed directions; used for cilia, pores, colony cells. */
export function fibonacciSphere(n: number): THREE.Vector3[] {
  const out: THREE.Vector3[] = []; const g = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) { const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = g * i; out.push(V3(Math.cos(a) * r, y, Math.sin(a) * r)); }
  return out;
}

/** Catmull-Rom through points, sampled uniformly by arc length. */
export function spline(pts: number[][] | THREE.Vector3[], n: number, closed = false): THREE.Vector3[] {
  const v = pts.map((p) => (p instanceof THREE.Vector3 ? p : V3(p[0], p[1], p[2] ?? 0)));
  const c = new THREE.CatmullRomCurve3(v, closed, 'centripetal');
  c.arcLengthDivisions = Math.max(200, n * 4);
  return c.getSpacedPoints(n);
}

/** Relaxed random packing of spheres inside an implicit region. */
export function pack(rng: Rng, n: number, r: (i: number) => number, inside: (p: THREE.Vector3, r: number) => boolean, box: THREE.Box3, tries = 60): { p: THREE.Vector3; r: number }[] {
  const out: { p: THREE.Vector3; r: number }[] = [];
  for (let i = 0; i < n; i++) {
    const ri = r(i);
    for (let k = 0; k < tries; k++) {
      const p = V3(rng.range(box.min.x, box.max.x), rng.range(box.min.y, box.max.y), rng.range(box.min.z, box.max.z));
      if (!inside(p, ri)) continue;
      let ok = true;
      for (const o of out) { const d = o.r + ri; if (o.p.distanceToSquared(p) < d * d * 0.92) { ok = false; break; } }
      if (ok) { out.push({ p, r: ri }); break; }
    }
  }
  return out;
}
