import * as THREE from 'three';
import { PartSet } from '../engine/material';
import { type Poi, type Text, tx } from '../engine/stage';
import { clamp, damp, Rng, V3 } from '../engine/core';
import { setLod } from '../engine/geometry';

export interface Ctx { dt: number; t: number; pondR: THREE.Vector3; parts: PartSet; organisms: Organism[]; camPos: THREE.Vector3; rng: Rng; fov: number }

/** Base for everything alive in the drop: kinematics, specimen hold, picking proxy, anatomy anchors. */
export abstract class Organism {
  group = new THREE.Group(); frame = new THREE.Quaternion(); center = V3(); pois: Poi[] = []; view: [number, number] = [0.3, 0.15]; hold = 0; vel = V3(); heading = V3(1, 0, 0); up = V3(0, 1, 0);
  abstract kind: string; abstract name: Text; abstract latin: string; abstract note: Text; abstract size: number; // µm, longest dimension
  proxy: [THREE.Vector3, THREE.Vector3, number] = [V3(), V3(), 50]; // local capsule used for picking
  get frameFov() { return this.size * 1.75; } get realSize() { return this.size; } get free() { return 1 - 0.94 * this.hold; }
  /** How far the body extends from its origin, for visibility tests. */
  reach = 0;
  onLock() {}
  private fadeV = 1; private mats: THREE.ShaderMaterial[] | null = null;
  /** Clears bodies that drift between the lens and the held specimen. */
  fade(to: number, dt: number) { const v = damp(this.fadeV, to, 5, dt); if (Math.abs(v - this.fadeV) < 1e-4 && Math.abs(v - to) < 1e-3) { if (this.fadeV === to) return; this.fadeV = to; } else this.fadeV = v; if (!this.mats) { const s = new Set<THREE.ShaderMaterial>(); this.group.traverse((m) => { const q = (m as THREE.Mesh).material as THREE.ShaderMaterial; if (q?.uniforms?.mFade) s.add(q); }); this.mats = [...s]; } for (const m of this.mats) m.uniforms.mFade!.value = this.fadeV; }
  private parts_: { m: THREE.Mesh; r: number; thin: boolean; n: number; s: number }[] | null = null; private lodPx = 0;
  /** Detail follows the body's size on screen: hairs thin out, sub-pixel organs switch off, beads lose facets. */
  private groups_: THREE.Object3D[] | null = null; private order_ = -1;
  /** Painter's order among bodies. three.js restarts the order at every nested group, so each one has to carry it. */
  setOrder(n: number) { if (n === this.order_) return; this.order_ = n; if (!this.groups_) { this.groups_ = []; this.group.traverse((g) => { if ((g as THREE.Group).isGroup) this.groups_!.push(g); }); } for (const g of this.groups_) g.renderOrder = n; }
  lod(px: number) {
    if (Math.abs(Math.log(px / (this.lodPx || 1e-9))) < 0.1) return; this.lodPx = px; const k = px / this.size;
    if (!this.parts_) { this.parts_ = []; this.group.updateMatrixWorld(); const gi = this.group.matrixWorld.clone().invert(), e = new THREE.Matrix4(); this.group.traverse((o) => { const m = o as THREE.InstancedMesh; if (!m.isMesh) return; const inst = m.isInstancedMesh; let r = Infinity; if (!inst || m.userData.er) { m.geometry.computeBoundingSphere(); r = m.userData.er ?? m.geometry.boundingSphere!.radius; } const s = e.multiplyMatrices(gi, m.matrixWorld).getMaxScaleOnAxis() * this.baseScale; r *= s; this.parts_!.push({ m, r, s, thin: !!m.userData.thin, n: inst ? m.count : 0 }); }); }
    for (const p of this.parts_) { if (p.r * k < 0.55 && !p.m.geometry.getAttribute('aX')) { p.m.layers.disable(0); continue; } p.m.layers.enable(0); setLod(p.m, k * p.s); if (p.thin) (p.m as THREE.InstancedMesh).count = Math.max(1, Math.round(p.n * clamp(px / 620, 0.14, 1))); }
  }
  get faded() { return this.fadeV < 0.02; }
  captured = false; baseScale = 1;
  constructor(protected rng: Rng) {}
  /** Returns to the drop somewhere out of the way after being eaten. */
  respawn(c: Ctx) { this.captured = false; this.group.scale.setScalar(this.baseScale); const R = c.pondR; this.group.position.set(this.rng.pick([-1, 1]) * R.x * 0.85, this.rng.range(-0.7, 0.7) * R.y, this.rng.range(-0.9, -0.2) * R.z); }
  poi(id: string, en: string, zh: string, pos: THREE.Vector3 | ((o: THREE.Vector3) => THREE.Vector3), r: number, note?: [string, string], child?: string, at?: number, extra: Partial<Poi> = {}) { this.pois.push({ id, name: tx(en, zh), note: note && tx(...note), pos: pos instanceof THREE.Vector3 ? (o) => o.copy(pos) : pos, r, child, at, ...extra }); }
  ensurePois() {}
  abstract update(c: Ctx): void;
  /** Distance to the proxy silhouette in units of its on-screen radius (<1 is a hit). */
  pick(cam: THREE.Camera, x: number, y: number, w: number, h: number) {
    const a = this.group.localToWorld(this.proxy[0].clone()), b = this.group.localToWorld(this.proxy[1].clone()); const e = cam.matrixWorld.elements; const right = V3(e[0], e[1], e[2]);
    const r = this.proxy[2]; const m = a.clone().add(b).multiplyScalar(0.5); const rp = m.clone().addScaledVector(right, r).project(cam), mp = m.clone().project(cam); if (mp.z > 1) return 9; const rad = Math.max(12, Math.abs(rp.x - mp.x) * 0.5 * w);
    a.project(cam); b.project(cam); const ax = (a.x * 0.5 + 0.5) * w, ay = (-a.y * 0.5 + 0.5) * h, bx = (b.x * 0.5 + 0.5) * w, by = (-b.y * 0.5 + 0.5) * h; const dx = bx - ax, dy = by - ay; const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy + 1e-6)); return Math.hypot(ax + dx * t - x, ay + dy * t - y) / rad;
  }
  /** Soft walls: steer back when leaving the drop interior. */
  contain(c: Ctx, k = 1.5) { const p = this.group.position, R = c.pondR; const e = Math.hypot(p.x / R.x, p.y / R.y, p.z / R.z); if (e > 0.86) { const n = V3(-p.x / (R.x * R.x), -p.y / (R.y * R.y), -p.z / (R.z * R.z)).normalize(); this.heading.addScaledVector(n, (e - 0.86) * k * c.dt * 6).normalize(); } return e; }
  /** Orients +X along the heading, with a roll-free reference frame kept for the camera. */
  orient(dt: number, rate = 4, roll = 0) {
    const f = this.heading, u = Math.abs(f.y) > 0.97 ? V3(0, 0, 1) : V3(0, 1, 0); const z = V3().crossVectors(f, u).normalize(), y = V3().crossVectors(z, f).normalize(); const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(f, y, z));
    this.frame.slerp(q, 1 - Math.exp(-rate * dt)); this.group.quaternion.copy(this.frame); if (roll) this.group.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(V3(1, 0, 0), roll));
  }
  damp = damp;
}
