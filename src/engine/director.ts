import * as THREE from 'three';
import { Compositor, type Layer } from './post';
import { Mode, isProjection } from './material';
import { Stage, type Poi } from './stage';
import { clamp, damp, lerp, smooth, V3 } from './core';
import type { Organism } from '../pond/organism';

/** 127 mm micrograph width (the classic Polaroid 545 reference used by electron microscopes). */
export const REF_WIDTH_UM = 127000;
export const magOf = (fov: number) => REF_WIDTH_UM / fov;
export const fovOf = (mag: number) => REF_WIDTH_UM / mag;
const FOVY = 30, TAN = Math.tan((FOVY * Math.PI) / 360), FRAME = 1.6; // nominal 16:10 frame
const W10 = 0.13; // half width of a level hand-over, in decades of magnification

export interface PondLike extends Stage { organisms: Organism[]; bounds: THREE.Vector3; setLocked(o: Organism | null, hold: number): void }
export interface Node { stage: Stage; poi: Poi | null; at: number; yaw: number; pitch: number; focus: THREE.Vector3; pan: THREE.Vector3; seeded: boolean; sect: number }
export interface Hit { kind: 'organism' | 'poi'; organism?: Organism; poi?: Poi; level: number; d: number }

export class Director {
  nodes: Node[] = []; locked: Organism | null = null; lz: number; lzT: number; mode: Mode = Mode.Cine; auto = true; colorize = 0; colorizeAuto = true; colorizeTo = 0;
  time = 0; timeScale = 1; w = 1; h = 1; cams = [new THREE.PerspectiveCamera(FOVY, 1, 1, 10), new THREE.PerspectiveCamera(FOVY, 1, 1, 10)] as const; level = 0; mix = 0; flying = false;
  yawT = 0.35; pitchT = 0.12; private lockT = 1; private from = V3(); private fromQ = new THREE.Quaternion(); private frameQ = new THREE.Quaternion(); freeFocus = V3(); private worldFocus = V3();
  private modeA: Mode = Mode.Cine; private modeB: Mode = Mode.Cine; private modeT = 1; private vYaw = 0; private vPitch = 0; dragging = false; onPath: () => void = () => {}; onLock: () => void = () => {}; onMode: () => void = () => {};
  layers: Layer[] = []; outer: Stage | null = null; outerK = 0; private outerCam = new THREE.PerspectiveCamera(FOVY, 1, 0.1, 200); maxFov = 16000;

  constructor(public pond: PondLike, public stages: Map<string, Stage>, public comp: Compositor) {
    this.lz = Math.log10(3600); this.lzT = Math.log10(3175); pond.ensure(); this.nodes = [this.node(pond, null)]; this.nodes[0]!.yaw = 0.35; this.nodes[0]!.pitch = 0.12;
  }
  get fov() { return 10 ** this.lz; }
  get top() { return this.nodes[Math.min(this.nodes.length - 1, this.level + (this.mix > 0.5 ? 1 : 0))]!; }
  get topLevel() { return this.nodes.indexOf(this.top); }
  private node(stage: Stage, poi: Poi | null): Node { return { stage, poi, at: this.handover(poi), yaw: stage.view[0], pitch: stage.view[1], focus: stage.entry.clone(), pan: V3(), seeded: false, sect: 0 }; }

  /** The next stage must have fully arrived by the time its own framing distance is reached. */
  private handover(p: Poi | null) { const s = p?.child ? this.stages.get(p.child) : null; return p && s ? Math.max(p.at ?? 0, s.entryFov * 1.5) : 0; }
  poisAt(level: number): Poi[] { const n = this.nodes[level]!; return level === 0 ? this.locked?.pois ?? [] : n.stage.pois; }
  /** Re-route the dive below a level through one structure, extending with each stage's default descent. */
  route(level: number, poi: Poi | null) {
    const n = this.nodes[level]!; if (n.poi === poi && this.nodes.length > level + (poi?.child ? 1 : 0)) return;
    n.poi = poi; n.at = this.handover(poi); this.nodes.length = level + 1; let p = poi; let guard = 0;
    while (p?.child && guard++ < 8) { const s = this.stages.get(p.child); if (!s) { console.warn('no stage', p.child); this.nodes[this.nodes.length - 1]!.at = 0; break; } s.ensure(); s.wear(p.as); if (this.nodes.some((k) => k.stage === s)) { this.nodes[this.nodes.length - 1]!.at = 0; break; } p = s.pois.find((q) => q.main) ?? s.pois.find((q) => q.child && this.stages.has(q.child)) ?? s.pois[0] ?? null; this.nodes.push(this.node(s, p)); }
    this.onPath();
  }
  lock(o: Organism | null, frame = true) {
    if (o === this.locked) { if (o && frame) this.flyTo(o.frameFov); return; }
    this.from.copy(this.worldFocus); this.fromQ.copy(this.frameQ); this.lockT = 0; this.locked = o; this.nodes.length = 1; this.nodes[0]!.poi = null; this.nodes[0]!.at = 0; this.nodes[0]!.pan.set(0, 0, 0);
    if (o) { o.onLock(); o.ensurePois(); this.nodes[0]!.focus.copy(o.center); this.route(0, o.pois.find((p) => p.child) ?? null); [this.yawT, this.pitchT] = o.view; if (frame) this.flyTo(o.frameFov); } else { this.freeFocus.copy(this.worldFocus); }
    this.onLock(); this.onPath();
  }
  flySpeed = 1; flyTo(fov: number, speed = 1) { this.flySpeed = speed; this.lzT = Math.log10(clamp(fov, this.minFov(), this.maxFov)); this.flying = true; }
  zoomBy(dec: number) { this.lzT = clamp(this.lzT + dec, Math.log10(this.minFov()), Math.log10(this.maxFov)); this.flying = false; }
  /** Zooming on past a part with nothing finer inside carries over to the nearest part that has. */
  carryOn(): Poi | null { const k = this.nodes.length - 1, from = this.nodes[k]!.poi; if (!from || from.child) return null; const a = from.pos(V3()), b = V3(); let best: Poi | null = null, bd = Infinity; for (const p of this.poisAt(k)) if (p.child && this.stages.has(p.child) && !this.nodes.some((n) => n.stage.key === p.child)) { const d = p.pos(b).distanceTo(a); if (d < bd) { bd = d; best = p; } } if (best) this.route(k, best); return best; }
  minFov() { const last = this.nodes[this.nodes.length - 1]!; return this.nodes.length > 1 ? last.stage.minFov : this.locked ? Math.max(6, (last.poi?.r ?? this.locked.size) * 0.6) : 260; }
  dive(level: number, poi: Poi) {
    // the first dive shows the part itself; asking again, once there, goes inside
    const there = this.nodes[level]?.poi === poi; this.route(level, poi); const f = this.fov; const near = there && f < poi.r * 6.5 && this.level === level;
    const s = poi.child ? this.stages.get(poi.child) : null; if (s && (near || poi.r * 3.4 < this.handover(poi) * 1.5)) return this.flyTo(s.entryFov); this.flyTo(poi.r * 3.4);
  }
  next() { const n = this.top, k = this.topLevel; if (n.poi) this.dive(k, n.poi); else this.flyTo(this.fov / 4); }
  /** Where zooming out one step should land. */
  back() { const k = this.topLevel; const f = this.fov; if (k > 0) { const n = this.nodes[k]!; if (f < n.stage.entryFov * 0.7) return this.flyTo(n.stage.entryFov); const p = this.nodes[k - 1]!.poi!; return this.flyTo(Math.max(p.r * 3.4, this.nodes[k - 1]!.at * 1.5)); } if (this.locked) { if (f < this.locked.frameFov * 0.7) return this.flyTo(this.locked.frameFov); this.lock(null); } this.flyTo(this.fov < 3000 || this.fov > 4000 ? 3175 : 12500); }

  setMode(m: Mode | 'auto') { if (m === 'auto') { this.auto = true; this.wantMode(this.autoFor()); } else { this.auto = false; this.wantMode(m); } this.onMode(); }
  private autoFor() { return this.top.stage.modeAt(this.fov); }
  private wantMode(m: Mode) { if (m === this.modeB) return; if (this.mix > 0) { this.modeA = this.modeB = m; this.modeT = 1; } else { this.modeA = this.modeT >= 0.5 ? this.modeB : this.modeA; this.modeB = m; this.modeT = 0; } this.mode = m; this.onMode(); }

  orbit(dx: number, dy: number) { this.vYaw = -dx * 0.0052; this.vPitch = -dy * 0.0052; this.applyOrbit(this.vYaw, this.vPitch); }
  private applyOrbit(a: number, b: number) { this.yawT += a; this.pitchT = clamp(this.pitchT - b, -1.45, 1.45); const n0 = this.nodes[0]!; n0.yaw += a; n0.pitch = clamp(n0.pitch - b, -1.45, 1.45); for (let i = 1; i < this.nodes.length; i++) { const n = this.nodes[i]!; n.yaw += a; n.pitch = clamp(n.pitch - b, -1.5, 1.5); } }
  pan(dx: number, dy: number) { const c = this.topLevel === this.level ? this.cams[0] : this.cams[1]; const n = this.top; const k = ((this.fov / FRAME) / n.stage.unit) / this.h; const o = V3(-dx * k, dy * k, 0).applyQuaternion(c.quaternion); if (this.topLevel === 0) { if (this.locked) { o.applyQuaternion(this.locked.group.quaternion.clone().invert()); n.pan.add(o); n.pan.clampLength(0, this.locked.size * 0.8); } else this.freeFocus.add(o).clamp(this.pond.bounds.clone().negate(), this.pond.bounds); } else { n.pan.add(o); n.pan.clampLength(0, (n.stage.entryFov / n.stage.unit) * 0.7); } }
  /** Free (unlocked) wheel zoom drifts toward whatever is under the pointer. */
  zoomAt(dec: number, nx: number, ny: number) { if (!this.locked && dec < 0) { const c = this.cams[0]; const k = this.fov / FRAME / 2; const o = V3(nx * k * c.aspect, ny * k, 0).applyQuaternion(c.quaternion).multiplyScalar(1 - 10 ** dec); this.freeFocus.add(o).clamp(this.pond.bounds.clone().negate(), this.pond.bounds); } this.zoomBy(dec); }

  private camFor(k: number, cam: THREE.PerspectiveCamera, dt: number): number {
    const n = this.nodes[k]!, F = this.fov, u = n.stage.unit; const Hw = ((F / FRAME) * Math.max(1, 1.15 / cam.aspect)) / u; const dist = Hw / 2 / TAN; const sc = n.stage.section; if (sc) n.sect = damp(n.sect, (this.auto ? n.stage.modeAt(F) : this.modeB) === Mode.TEM ? 1 : 0, 3, dt); const ks = sc ? n.sect * 0.94 : 0; const Q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-lerp(n.pitch, sc?.[1] ?? 0, ks), lerp(n.yaw, sc?.[0] ?? 0, ks), 0, 'YXZ')); const f = V3();
    const goal = V3(); const fr = k === 0 ? (this.locked?.frameFov ?? 1) * 0.8 : Math.min(this.nodes[k - 1]!.at * 0.55, n.stage.entryFov * 0.85); const to = n.poi ? Math.max(n.at * 2.2, Math.min(n.poi.r * 3.4, fr * 0.6)) : 1;
    const base = k === 0 ? this.locked?.center ?? goal : n.stage.entry; goal.copy(base); if (n.poi) { const t = smooth(0, 1, (Math.log(fr) - Math.log(F)) / Math.max(0.15, Math.log(fr) - Math.log(to))); goal.lerp(n.poi.pos(V3()), t); }
    const rate = n.seeded ? 7 : 1e9; n.seeded = true; n.focus.set(damp(n.focus.x, goal.x, rate, dt), damp(n.focus.y, goal.y, rate, dt), damp(n.focus.z, goal.z, rate, dt)); f.copy(n.focus).add(n.pan);
    if (k === 0) {
      const e = this.lockT < 1 ? smooth(0, 1, this.lockT) : 1;
      if (this.locked) { const w = smooth(1.9, 0.9, F / this.locked.frameFov) * 0.999; const fq = new THREE.Quaternion().slerp(this.locked.frame, w); this.frameQ.slerp(fq, 1 - Math.exp(-(2.2 + 9 * w) * dt)); this.locked.group.updateMatrixWorld(); this.locked.group.localToWorld(f); } else { this.frameQ.slerp(new THREE.Quaternion(), 1 - Math.exp(-2.5 * dt)); f.copy(this.freeFocus); }
      if (e < 1) f.lerpVectors(this.from, f, e); this.worldFocus.copy(f); Q.premultiply(this.frameQ);
    }
    cam.quaternion.copy(Q); cam.position.copy(f).addScaledVector(V3(0, 0, 1).applyQuaternion(Q), dist); cam.near = dist * 0.04; cam.far = dist + (k === 0 ? 9000 : 14 * Hw); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); cam.matrixWorldInverse.copy(cam.matrixWorld).invert(); return dist;
  }

  resize(w: number, h: number) { this.w = w; this.h = h; for (const c of this.cams) { c.aspect = w / h; c.updateProjectionMatrix(); } }

  update(dt: number) {
    const sdt = dt * this.timeScale; this.time += sdt; this.lockT = Math.min(1, this.lockT + dt / 1.35);
    const dz = this.lzT - this.lz; if (this.flying) { const v = clamp(dz * 2.6, -1.15, 1.15) * this.flySpeed; const s = clamp(v * dt, -Math.abs(dz), Math.abs(dz)); this.lz += s; if (Math.abs(dz) < 0.002) this.flying = false; } else this.lz = damp(this.lz, this.lzT, 7, dt);
    const F = this.fov; const n0 = this.nodes[0]!; n0.stage.peel = damp(n0.stage.peel, n0.poi?.id === 'cilia' ? 0 : 1, 3, dt);
    if (!this.dragging) { this.vYaw *= Math.exp(-4 * dt); this.vPitch *= Math.exp(-4 * dt); if (Math.abs(this.vYaw) + Math.abs(this.vPitch) > 1e-5) this.applyOrbit(this.vYaw, this.vPitch); }
    let dy = (this.yawT - n0.yaw) % (Math.PI * 2); if (dy > Math.PI) dy -= Math.PI * 2; if (dy < -Math.PI) dy += Math.PI * 2; n0.yaw += dy * (1 - Math.exp(-2.8 * dt)); n0.pitch = damp(n0.pitch, this.pitchT, 2.8, dt);
    // which level(s) are on the instrument
    let lv = 0, mx = 0; for (let k = 0; k < this.nodes.length - 1; k++) { const x = (Math.log10(this.nodes[k]!.at) + W10 - this.lz) / (2 * W10); if (x >= 1) lv = k + 1; else { if (x > 0) { lv = k; mx = x; } break; } }
    const was = this.topLevel; this.level = lv; this.mix = mx; if (this.auto) this.wantMode(this.autoFor()); if (this.topLevel !== was) this.onPath();
    if (this.locked) { const hold = smooth(2.2, 0.9, F / this.locked.frameFov); this.pond.setLocked(this.locked, lv > 0 ? 1 : hold); } else this.pond.setLocked(null, 0);
    this.colorize = damp(this.colorize, this.colorizeAuto ? this.top.stage.colorize : this.colorizeTo, 4, dt);
    this.modeT = Math.min(1, this.modeT + dt / 0.75);
    const mk = (k: number, i: 0 | 1, mode: Mode, defocus: number): Layer => { const n = this.nodes[k]!; const d = this.camFor(k, this.cams[i], dt); return { stage: n.stage, mode, cam: this.cams[i], fov: F, dist: d, time: this.time, colorize: this.colorize, defocus }; };
    const act = new Set<Stage>(); this.layers = []; this.outerK = this.outer ? clamp((this.lz - 3.66) / 0.24) : 0;
    if (this.outerK > 0) { const o = this.outer!; o.ensure(); const mode = isProjection(this.modeB) ? Mode.Cine : this.modeB; const c = this.outerCam; const mm = F / 1000, dist = mm / FRAME / 2 / TAN; const y = n0.yaw + 0.25, p = lerp(1.35, 0.42, smooth(0, 1, (this.lz - 3.72) / 0.36)); const f = V3(0, lerp(1.6, 0.75, smooth(3.8, 4.1, this.lz)), 0); c.aspect = this.w / this.h; c.position.set(Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)).multiplyScalar(dist).add(f); c.up.set(0, 1, 0); c.lookAt(f); c.updateProjectionMatrix(); c.updateMatrixWorld(); o.update(sdt, this.time, F, c); const L: Layer = { stage: o, mode, cam: c, fov: F, dist, time: this.time, colorize: 0, defocus: 14 * smooth(1, 0, this.outerK) }; if (this.outerK < 1) this.layers.push(mk(0, 0, this.modeB, 10 * smooth(0, 1, this.outerK)), L); else this.layers.push(L); if (this.outerK < 1) this.pond.update(sdt, this.time, F, this.cams[0]); return; }
    if (mx > 0) { const rack = Math.sin(mx * Math.PI); const mA = this.auto ? this.nodes[lv]!.stage.modeAt(F) : this.modeB, mB = this.auto ? this.nodes[lv + 1]!.stage.modeAt(F) : this.modeB; this.layers.push(mk(lv, 0, mA, 14 * smooth(0, 0.9, mx) + 0 * rack), mk(lv + 1, 1, mB, 10 * smooth(1, 0.35, mx) * 0.6)); this.modeT = 1; act.add(this.nodes[lv + 1]!.stage); }
    else if (this.modeT < 1 && this.modeA !== this.modeB) { const a = mk(lv, 0, this.modeA, 0); this.layers.push(a, { ...a, mode: this.modeB }); } else { this.modeA = this.modeB; this.layers.push(mk(lv, 0, this.modeB, 0)); }
    act.add(this.nodes[lv]!.stage); if (lv === 0 || (mx > 0 && lv === 0)) act.add(this.pond); for (const s of act) s.update(sdt, this.time, F, this.cams[s === this.nodes[lv]!.stage ? 0 : 1]);
  }
  render() {
    const c = this.comp, L = this.layers; if (!L[0]) return; const mx = this.outerK > 0 ? this.outerK : this.mix; if (L[1] && mx > 0) { c.layer(L[0], 0); c.layer(L[1], 1); c.final(L[0], L[1], smooth(0, 1, mx), 0, this.time); }
    else if (L[1]) { c.layer(L[0], 0); c.layer(L[1], 1); const em = L[1].mode >= Mode.SEM; c.final(L[0], L[1], em ? this.modeT : smooth(0, 1, this.modeT), em ? 1 : 0, this.time); } else { c.layer(L[0], 0); c.final(L[0], null, 0, 0, this.time); }
  }

  /** CSS-pixel projection of a stage-local (or organism-local at level 0) point. */
  project(level: number, p: THREE.Vector3, o = V3()) { const cam = level === this.level ? this.cams[0] : this.cams[1]; o.copy(p); if (level === 0 && this.locked) this.locked.group.localToWorld(o); o.project(cam); o.x = (o.x * 0.5 + 0.5) * this.w; o.y = (-o.y * 0.5 + 0.5) * this.h; return o; }
  get pxPerUm() { return this.h / ((this.fov / FRAME) * Math.max(1, 1.15 / (this.w / this.h))); }

  /** Screen-space picking against organism proxies and anatomical anchors; tolerant of deformation and motion. */
  pick(x: number, y: number): Hit | null {
    const k = this.topLevel; const ppu = this.pxPerUm; const hits: Hit[] = []; const v = V3();
    if (k > 0 || (this.locked && this.fov < this.locked.frameFov * 1.6)) for (const p of this.poisAt(k)) { if (p.show && (this.fov > p.show[0] || this.fov < p.show[1])) continue; this.project(k, p.pos(V3()), v); if (v.z > 1) continue; const r = clamp(p.r * ppu, 16, 260); const d = Math.hypot(v.x - x, v.y - y); if (d < r) hits.push({ kind: 'poi', poi: p, level: k, d: d / r + (p.r * ppu) / 900 }); }
    if (k === 0) { const cam = this.cams[0]; for (const o of this.pond.organisms) { const d = o.pick(cam, x, y, this.w, this.h); if (d < 1) hits.push({ kind: 'organism', organism: o, level: 0, d: d + (o === this.locked ? 5 : o.group.position.distanceTo(cam.position) * 1e-5 + o.size * 2e-4) }); } }
    hits.sort((a, b) => a.d - b.d); return hits[0] ?? null;
  }
  doubleClick(x: number, y: number): Hit | null {
    const h = this.pick(x, y); if (!h) { if (this.topLevel > 0) this.next(); return null; }
    if (h.kind === 'organism') { if (h.organism === this.locked && this.fov < this.locked!.frameFov * 1.6) this.next(); else this.lock(h.organism!); } else this.dive(h.level, h.poi!); return h;
  }
  /** Test hook: put one stage on the instrument directly. */
  jump(key: string, fov?: number, yaw?: number, pitch?: number) { const s = this.stages.get(key)!; const t0 = performance.now(); s.ensure(); this.locked = null; this.nodes = [this.node(this.pond, null), this.node(s, s.pois.find((p) => p.main) ?? s.pois.find((p) => p.child && this.stages.has(p.child)) ?? s.pois[0] ?? null)]; this.nodes[0]!.at = 1e9; const n = this.nodes[1]!; n.at = 0; if (yaw !== undefined) n.yaw = yaw; if (pitch !== undefined) n.pitch = pitch; this.lz = this.lzT = Math.log10(fov ?? s.entryFov); this.flying = false; return performance.now() - t0; }
}
