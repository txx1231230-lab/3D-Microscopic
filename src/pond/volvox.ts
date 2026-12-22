import * as THREE from 'three';
import { Organism, type Ctx } from './organism';
import { bio, type PartSet } from '../engine/material';
import { tx } from '../engine/stage';
import { fibonacciSphere, ico, instances, merge, sphere, type Place } from './kit';
import { CILIA_HEAD, ciliaVert, ciliumGeo } from './paramecium';
import { Rng, V3, TAU } from '../engine/core';

const R = 230;
interface G { cell: Place[]; eye: Place[]; link: Place[]; fl: Place[]; dirs: THREE.Vector3[] }
const cache = new Map<number, G>();
/** Somatic cells on a jittered Fibonacci lattice, each with an eyespot, two flagella and cytoplasmic bridges to its neighbours. */
function lattice(n: number): G {
  const hit = cache.get(n); if (hit) return hit; const rng = new Rng(77 + n); const sp = Math.sqrt((4 * Math.PI) / n); const dirs = fibonacciSphere(n).map((d) => d.addScaledVector(rng.dir(), sp * 0.13).normalize()); const cell: Place[] = [], eye: Place[] = [], link: Place[] = [], fl: Place[] = [];
  dirs.forEach((d, i) => {
    const s = 3.5 + 0.9 * rng.next(); const q = new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), d); const p = d.clone().multiplyScalar(R - 5); cell.push({ p, q, s, x: [rng.next(), rng.next(), 0, 0], c: new THREE.Color().setHSL(rng.range(0.25, 0.31), 0.78, rng.range(0.3, 0.42)) });
    const pole = V3(1, 0, 0); const t = pole.clone().addScaledVector(d, -d.x).normalize(); if (d.x > -0.75) eye.push({ p: d.clone().multiplyScalar(R - 3.6).addScaledVector(t, s * 0.78), s: 0.75 + 0.5 * Math.max(0, d.x) });
    const side = V3().crossVectors(d, t); for (const k of [1, -1]) { const bx = t.clone().multiplyScalar(-1); const y = d.clone().addScaledVector(side, 0.35 * k).normalize(); const x = bx.addScaledVector(y, -bx.dot(y)).normalize(); const z = V3().crossVectors(x, y); fl.push({ p: d.clone().multiplyScalar(R - 1.5).addScaledVector(side, k * 1), q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)), x: [d.x * 5 + i * 0.13, 17, 0, 0.9] }); }
    // three nearest neighbours of higher index keep each bridge unique
    const near: [number, number][] = []; const rows = Math.ceil(n * sp * 0.9) ; for (let j = i + 1; j < Math.min(n, i + rows); j++) { const e = dirs[j]!.distanceToSquared(d); if (e < sp * sp * 2.6) near.push([e, j]); } near.sort((a, b) => a[0] - b[0]); for (const [, j] of near.slice(0, 3)) { const a = p, b = dirs[j]!.clone().multiplyScalar(R - 5); const v = b.clone().sub(a); link.push({ p: a.clone(), q: new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), v.clone().normalize()), s: V3(1, v.length(), 1) }); }
  });
  rng.shuffle(fl); const g = { cell, eye, link, fl, dirs }; cache.set(n, g); return g;
}
let DG: THREE.BufferGeometry | null = null, LK: THREE.BufferGeometry | null = null;
const daughterGeo = () => (DG ??= merge(fibonacciSphere(300).map((d) => ico(0.088, 1).translate(d.x * 0.93, d.y * 0.93, d.z * 0.93))));

export class Volvox extends Organism {
  kind = 'volvox'; name = tx('Volvox colony', '团藻'); latin = 'Volvox aureus'; size: number; view: [number, number] = [0.3, 0.2];
  note = tx('Thousands of green cells share one jelly globe, joined by threads of cytoplasm. Daughter colonies grow inside until the parent bursts.', '数千个绿色细胞由胞质丝相连，共居于一个胶质球中；子群体在内部生长，直到母体破裂释放。');
  private inner = new THREE.Group(); private uBeat = { value: 0 }; private nearM: THREE.Object3D[] = []; private dau: THREE.Mesh[] = []; private spin: number; private axis: THREE.Vector3; hero: THREE.Vector3;
  constructor(rng: Rng, parts: PartSet, scale = 1, n = 2400, nd = 8) {
    super(rng); this.size = R * 2 * scale; this.baseScale = scale; this.group.scale.setScalar(scale); this.group.add(this.inner); const I = this.inner; const g = lattice(n); this.proxy = [V3(), V3(), R]; this.spin = rng.range(0, TAU); this.axis = V3(rng.range(-0.35, 0.35), 1, rng.range(-0.2, 0.35)).normalize(); this.hero = g.dirs.reduce((a, b) => (b.distanceToSquared(V3(0.35, 0.3, 0.89)) < a.distanceToSquared(V3(0.35, 0.3, 0.89)) ? b : a));
    parts.shell(I, sphere(R, 90, 60), { col: 0xc9ecd0, alpha: 0.006, rim: 0.62, rimPow: 4.2, rimCol: 0xd8ffe4, spec: 0.9, rough: 0.12, sss: 0.7, size: R * 2, absorb: [0.05, 0.02, 0.08], phase: 1.1, edge: 0.35, fluo: 0x08200f, fluoVol: 0.25, mem: 1 }, [0, 50]);
    const cm = bio({ col: 0xffffff, tintOpt: true, alpha: 1, rim: 0.5, rimPow: 2, rimCol: 0xe6ff9a, sss: 1, spec: 0.9, rough: 0.2, size: 7, absorb: [0.95, 0.28, 1.15], phase: 1, edge: 0.5, fluo: 0xff1c08, fluoVol: 1.6, vol: 0.9, frag: 'float c=n1(vOP*.7+vX.x*9.); float nuc=smoothstep(.55,.95,vOP.y); S.col=mix(S.col*(.85+.4*c),vec3(.62,.78,.42),nuc*.55); S.emit=S.col*.12;' }); const cells = instances(ico(1, 1), cm, g.cell); I.add(cells); parts.add(cells, { order: 12 });
    const em = instances(ico(1, 1), bio({ col: 0xff3a10, alpha: 1, emit: 0x501000, spec: 1.4, rough: 0.12, size: 1.6, absorb: [0.1, 1.8, 2], fluo: 0x20ff40, fluoVol: 0.2, vol: 1.5 }), g.eye); I.add(em); parts.add(em, { order: 13 });
    LK ??= new THREE.CylinderGeometry(1, 1, 1, 4, 1, true).translate(0, 0.5, 0); const lk = instances(LK, bio({ col: 0xbfe2a8, alpha: 0.42, rim: 0.2, sss: 1, spec: 0.3, size: 1, absorb: [0.2, 0.1, 0.24], phase: 0.2, edge: 0.15, fluo: 0x146030, vert: 'float vz=-(MV*vec4(0.,.5,0.,1.)).z; float wd=max(.33,.6*uPx*vz/uFocus); X.z=.33/wd; p.xz*=wd;', frag: 'float cr=pow(vX.z,.75); S.a*=cr; S.rim*=cr; S.phase*=cr; S.edge*=cr; S.absorb*=cr;' }), g.link.map((l) => ({ ...l, x: [0, 0, 0, 0] }))); I.add(lk); parts.add(lk, { order: 11 }); this.nearM.push(lk, em);
    const fm = instances(ciliumGeo(7, 3), bio({ col: 0xe6f6ea, alpha: 0.34, rim: 0.2, rimPow: 1, sss: 1, spec: 0.3, size: 1, absorb: [0.12, 0.1, 0.12], phase: 0.15, edge: 0.18, fluo: 0x2080ff, fluoVol: 0.2, vertHead: CILIA_HEAD, vert: ciliaVert(0.2), uniforms: { uBeat: this.uBeat }, frag: 'float cr=pow(vX.z,.62); S.a*=mix(.9,.3,vUv.x)*cr; S.rim*=cr; S.phase*=cr; S.edge*=cr;' }), g.fl); fm.userData.thin = true; I.add(fm); parts.add(fm, { order: 52 }); this.nearM.push(fm);
    // daughter colonies float in the posterior half and turn on their own
    const place: THREE.Vector3[] = []; let guard = 0; while (place.length < nd && guard++ < 4000) { const p = rng.inSphere(R * 0.66); p.x -= 42; if (p.length() > R * 0.72 || place.some((q) => q.distanceTo(p) < 92)) continue; place.push(p); }
    for (const p of place) { const r = rng.range(30, 46); const o = new THREE.Group(); o.position.copy(p); I.add(o); const hue = rng.range(0.24, 0.29); parts.mesh(o, sphere(r * 1.08, 30, 20), { col: 0xc8ecc0, alpha: 0.03, shell: true, rim: 0.8, rimPow: 3, spec: 1, rough: 0.12, size: r * 2, absorb: [0.06, 0.02, 0.1], phase: 1, edge: 0.4, fluo: 0x06180a }, { internal: true, order: 15 }); const m = parts.mesh(o, daughterGeo(), { col: new THREE.Color().setHSL(hue, 0.85, 0.3).getHex(), alpha: 1, rim: 0.45, rimPow: 2, rimCol: 0xe8ff90, sss: 1, spec: 0.8, rough: 0.25, size: r * 0.5, absorb: [0.55, 0.16, 0.8], phase: 0.8, edge: 0.3, fluo: 0xff1c08, fluoVol: 1.1, vol: 0.8, frag: 'float dp=length(vPat); S.col*=mix(.55,1.15,smoothstep(.9,1.,dp)); S.emit=S.col*.1;' }, { internal: true, order: 14 }); m.scale.setScalar(r); m.userData.w = rng.dir().multiplyScalar(rng.range(0.15, 0.4)); this.dau.push(m); }
  }
  override ensurePois() { if (this.pois.length) return; this.inner.updateMatrix(); const loc = (p: THREE.Vector3) => (o: THREE.Vector3) => o.copy(p).applyQuaternion(this.inner.quaternion); this.poi('soma', 'Somatic cell', '体细胞', loc(this.hero.clone().multiplyScalar(R - 5)), 9, ['One of thousands. It has a cup-shaped chloroplast, a red eyespot and two flagella that row the globe.', '数千个细胞之一，具杯状叶绿体、红色眼点和两根推动球体的鞭毛。'], 'somatic', 14); const d = this.dau[0]; if (d) this.poi('daughter', 'Daughter colony', '子群体', loc(d.parent!.position.clone()), 46, ['It forms inside out, then turns itself right side out before release.', '先以内外翻转的形态生成，释放前再翻转过来。']); this.poi('bridge', 'Cytoplasmic bridges', '胞质连丝', loc(this.hero.clone().add(V3(0.09, 0.02, 0)).normalize().multiplyScalar(R - 5)), 18, ['Threads of living cytoplasm keep neighbours connected.', '活的细胞质细丝连接相邻细胞。']); }
  update(c: Ctx) {
    const dt = c.dt, f = this.free; this.spin += dt * 0.28 * f; this.inner.quaternion.setFromAxisAngle(this.axis, this.spin); this.uBeat.value += dt * 13; for (const m of this.dau) { const w = m.userData.w as THREE.Vector3; m.rotation.x += w.x * dt; m.rotation.y += w.y * dt; m.rotation.z += w.z * dt; }
    this.contain(c, 0.8); this.heading.addScaledVector(this.rng.dir(), dt * 0.25).addScaledVector(V3(0, 0.12 * Math.sin(c.t * 0.05 + this.size), 0), dt).normalize(); this.group.position.addScaledVector(this.heading, 26 * dt * f); const d = c.camPos.distanceTo(this.group.position); const near = d < 3400 * this.baseScale + 800; for (const m of this.nearM) (m.parent ?? m) && (m.visible = near && m.userData.on !== false);
  }
}
