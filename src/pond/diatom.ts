import * as THREE from 'three';
import { Organism, type Ctx } from './organism';
import { bio, type BioOpts, type PartSet } from '../engine/material';
import { tx, type Text } from '../engine/stage';
import { instances, lens, sphere, xf, merge, type Place } from './kit';
import { Rng, V3, TAU, damp } from '../engine/core';

export type DiatomKind = 'pinnularia' | 'navicula' | 'cymbella' | 'cyclotella' | 'synedra' | 'asterionella' | 'fragilaria' | 'gomphonema';
interface Spec { name: Text; latin: string; note: Text; L: number; W: number; H: number; f: number; n: number; out: (t: number) => number; bend?: number; het?: number }
const S = (en: string, zh: string, latin: string, nen: string, nzh: string, r: Omit<Spec, 'name' | 'latin' | 'note'>): Spec => ({ name: tx(en, zh), latin, note: tx(nen, nzh), ...r });
export const SPECS: Record<Exclude<DiatomKind, 'cyclotella'>, Spec> = {
  pinnularia: S('Pinnularia', '羽纹硅藻', 'Pinnularia viridis', 'A glass box with a slit, the raphe, along each face. Mucilage streaming through the slit makes it glide.', '玻璃质小盒，两面各有一条壳缝，黏液沿壳缝流动使它滑行。', { L: 132, W: 23, H: 20, f: 0.62, n: 1, out: (t) => Math.pow(1 - Math.pow(Math.abs(t), 5.5), 0.5) * (1 + 0.06 * Math.cos(t * 6)) }),
  navicula: S('Navicula', '舟形藻', 'Navicula radiosa', 'Boat-shaped and fast for a diatom: about 10 micrometres a second.', '船形硅藻，滑行较快，约每秒 10 微米。', { L: 78, W: 14, H: 11, f: 1.0, n: 1, out: (t) => Math.pow(1 - t * t, 0.95) }),
  cymbella: S('Cymbella', '桥弯藻', 'Cymbella lanceolata', 'Asymmetric like an orange segment; often lives on a jelly stalk.', '形如橘瓣，左右不对称，常附着于胶质柄上。', { L: 92, W: 22, H: 14, f: 0.95, n: 1, bend: 9, out: (t) => Math.pow(1 - t * t, 0.8) }),
  gomphonema: S('Gomphonema', '异极藻', 'Gomphonema truncatum', 'Wedge-shaped, attached by its narrow foot.', '楔形硅藻，以窄端附着。', { L: 48, W: 13, H: 9, f: 1.1, n: 1, het: 0.45, out: (t) => Math.pow(1 - Math.pow(Math.abs(t), 2.6), 0.75) }),
  synedra: S('Synedra', '针杆藻', 'Ulnaria ulna', 'A long glass needle, common in every pond.', '细长的玻璃针，几乎每个池塘都有。', { L: 230, W: 7, H: 7, f: 1.0, n: 1, out: (t) => Math.pow(1 - Math.pow(Math.abs(t), 9), 0.5) * (1 - 0.25 * t * t) }),
  asterionella: S('Asterionella', '星杆藻', 'Asterionella formosa', 'Eight cells joined at their feet into a star that resists sinking.', '八个细胞以基部相连成星形，可减缓下沉。', { L: 74, W: 4.2, H: 4, f: 1.4, n: 8, het: 0.25, out: (t) => Math.pow(1 - Math.pow(Math.abs(t), 12), 0.5) * (0.62 + 0.5 * Math.pow(Math.abs(t), 5)) }),
  fragilaria: S('Fragilaria', '脆杆藻', 'Fragilaria crotonensis', 'Cells lie side by side in a ribbon.', '细胞并排相连成带状群体。', { L: 86, W: 5, H: 5.5, f: 1.3, n: 15, out: (t) => Math.pow(1 - Math.pow(Math.abs(t), 4), 0.6) * (1 + 0.35 * Math.exp(-t * t * 40)) }),
};
const cache = new Map<string, THREE.BufferGeometry>();
function shellGeo(k: DiatomKind, lo = false) {
  const id = k + (lo ? '-lo' : ''); const c = cache.get(id); if (c) return c; let g: THREE.BufferGeometry;
  if (k === 'cyclotella') { const o: THREE.Vector3[] = []; for (let i = 0; i < (lo ? 40 : 96); i++) { const a = (i / (lo ? 40 : 96)) * TAU; o.push(V3(Math.cos(a) * 21, Math.sin(a) * 21, 0)); } g = lens(o, V3(), (x, y) => 6.5 + 0.9 * Math.sin(x * 0.16 + y * 0.05), lo ? 7 : 26, 12); }
  else { const s = SPECS[k]; const o: THREE.Vector3[] = []; const N = lo ? 44 : 128; for (let i = 0; i < N; i++) { const a = (i / N) * TAU; const t = Math.cos(a) > 0 ? 1 - Math.pow(1 - Math.cos(a), 1.0) : -(1 - Math.pow(1 + Math.cos(a), 1.0)); const w = s.out(t) * (1 + (s.het ?? 0) * t) * (s.W / 2) * Math.sign(Math.sin(a) || 1); o.push(V3((t * s.L) / 2, Math.abs(Math.abs(t) - 1) < 1e-4 ? 0 : w + (s.bend ?? 0) * (1 - t * t) - (s.bend ?? 0) * 0.5, 0)); } g = lens(o, V3(0, 0, 0), () => s.H / 2, lo ? 6 : 18, 9); }
  cache.set(id, g); return g;
}
/** Shared striae / puncta relief so light microscopy, SEM and the nanoscale stage agree on geometry. */
const glassFrag = (k: DiatomKind) => {
  const tail = 'float px=length(fwidth(vPat.xy)); S.irid=.85; float vf=smoothstep(.965,.90,vUv.y); ';
  if (k === 'cyclotella') return tail + 'float r=length(vPat.xy), an=atan(vPat.y,vPat.x); float rs=.5+.5*cos(an*52.); float zone=smoothstep(8.6,10.4,r)*vf; float fd=smoothstep(1.2,.25,px); float st=rs*zone*fd; float pu=.5+.5*cos(r*4.4); float col=cell(vec3(vPat.xy*.055,.2)).g; float cz=(1.-zone)*smoothstep(.0,.35,col)*fd; S.h=(st*(.55+.45*pu)*-1.1+cz*.8)*step(0.,vPat.z*0.+1.)+(1.-vf)*.4*cos(vPat.z*5.); S.a*=1.+st*1.9+(1.-vf)*1.2+cz*.5; S.phase*=1.-.25*st+.15*cz; S.edge*=1.+st; S.occ=1.-.75*st*step(5.5,float(uMode)); S.col=mix(S.col,vec3(.8,1.,1.05),.2);';
  const s = SPECS[k]; const bend = s.bend ?? 0; return tail + `float tt=vPat.x/${(s.L / 2).toFixed(1)}; float yy=vPat.y-(${bend.toFixed(1)}*(1.-tt*tt)-${(bend * 0.5).toFixed(2)}); float ay=abs(yy); float ax=abs(vPat.x); float hw=${(s.W / 2).toFixed(2)};
    float sx=ax-ay*.55*(1.-abs(tt)*1.7); float st=.5+.5*cos(sx*${(TAU * s.f).toFixed(3)}); float pu=.5+.5*cos(ay*${(TAU * s.f * 1.6).toFixed(3)}); float area=smoothstep(hw*.10,hw*.2,ay)*smoothstep(0.,1.,(length(vec2(vPat.x*.55,yy))-hw*.32)/(hw*.12)); float fd=smoothstep(.85/${s.f.toFixed(2)},.22/${s.f.toFixed(2)},px); st=st*area*vf*fd;
    float raphe=smoothstep(.34,.12,abs(yy-.35*sin(tt*3.)))*step(1.4,ax)*smoothstep(.95,.9,abs(tt))*vf; float gird=(1.-vf); S.h=-st*${(0.5 / s.f).toFixed(2)}*(.7+.3*pu)-raphe*.5+gird*.22*cos(vPat.z*4.2); S.a*=1.+st*1.7+raphe*3.+gird*1.4; S.phase*=1.-.3*st-.4*raphe; S.edge*=1.+st*1.2+raphe; S.occ=1.-(.78*st*(.55+.45*pu)+.85*raphe)*step(5.5,float(uMode));`;
};
const glass = (k: DiatomKind, H: number): BioOpts => ({ col: 0xdcecee, alpha: 0.012, rim: 0.8, rimPow: 4.0, rimCol: 0xe8f8ff, spec: 1.0, rough: 0.09, glass: true, sss: 0.3, irid: 0.9, size: H, absorb: [0.05, 0.05, 0.06], phase: 1.25, edge: 0.75, fluo: 0x0c2036, fluoVol: 0.12, mem: 1.6, vol: 0.5, sem: 1.05, frag: glassFrag(k) });

const lodShell = (m: THREE.Mesh, k: DiatomKind, L: number) => { const hi = m.geometry; m.userData.lods = [shellGeo(k, true), hi, hi]; m.userData.lodPx = [95, 96]; m.userData.er = L / 2; };

export class Diatom extends Organism {
  kind = 'diatom'; name: Text; latin: string; note: Text; size: number; private spin = V3(); private glide: number; private gs = 0; private tm = 0; view: [number, number] = [0.42, 0.5]; private q = new THREE.Quaternion(); private L: number; private planar: boolean;
  constructor(rng: Rng, parts: PartSet, public species: DiatomKind) {
    super(rng); const k = species, I = this.group; const add = (g: THREE.BufferGeometry, o: BioOpts, order: number, p: THREE.Object3D = I) => parts.mesh(p, g, o, { order, internal: true });
    const plast = (sz: number): BioOpts => ({ col: 0xc98a22, alpha: 0.72, rim: 0.4, rimCol: 0xffd98a, sss: 1, spec: 0.4, rough: 0.4, size: sz, absorb: [0.28, 0.62, 1.7], phase: 0.6, edge: 0.4, fluo: 0xff1c08, fluoVol: 1.6, bump: [0.16, 0.7], vol: 0.6, frag: 'S.col*=.7+.7*sat(n1(vPat*.12)+.5);' });
    const oil: BioOpts = { col: 0xffc648, alpha: 0.7, rim: 1.1, rimCol: 0xfff0b8, spec: 2.2, rough: 0.05, sss: 1, size: 5, absorb: [0.1, 0.35, 1.1], phase: 1.6, edge: 0.8, fluo: 0xffb020, fluoVol: 1, vol: 0.7 };
    if (k === 'cyclotella') {
      this.name = tx('Cyclotella', '小环藻'); this.latin = 'Cyclotella meneghiniana'; this.note = tx('A drum-shaped centric diatom. Its rim is ribbed like a coin and pierced by nanoscale pores.', '鼓形中心硅藻，边缘有硬币齿纹般的肋，并布满纳米级小孔。'); this.size = 44; this.L = 42; this.planar = false; { const h = parts.shell(I, shellGeo(k), glass(k, 13)); lodShell(h.back, k, 42); lodShell(h.front, k, 42); } for (let i = 0; i < 9; i++) { const a = i * 0.698 + 0.2; const m = add(xf(sphere(1, 16, 12), V3(Math.cos(a) * 14.2, Math.sin(a) * 14.2, i % 2 ? 1.5 : -1.5), new THREE.Euler(0, 0, a), V3(3.6, 4.6, 3.1)), plast(6), 12 + (i % 3)); void m; } add(sphere(3.6, 16, 12), { col: 0xdfe6ea, alpha: 0.35, rim: 0.5, sss: 1, size: 7, absorb: [0.15, 0.13, 0.1], fluo: 0x3a6cff, fluoVol: 1.8 }, 20); add(sphere(1.7, 14, 10).translate(-5, 4, 1), oil, 22); this.proxy = [V3(), V3(0.1, 0, 0), 22]; this.spin.set(rng.range(-0.1, 0.1), rng.range(-0.12, 0.12), rng.range(-0.08, 0.08));
    } else {
      const s = SPECS[k]; this.name = s.name; this.latin = s.latin; this.note = s.note; this.L = s.L; this.size = s.L; this.planar = s.n === 1;
      const chain = (gs: THREE.Group[]) => { // colonies draw all their cells in four calls
        const pl: Place[] = gs.map((g) => ({ p: g.position.clone(), q: g.quaternion.clone() })); const o = glass(k, s.H); for (const [side, order, role] of [[THREE.BackSide, 0, 'back'], [THREE.FrontSide, 50, 'front']] as const) { const b = side === THREE.BackSide; const m = instances(shellGeo(k), bio({ ...o, shell: true, side, depthWrite: false, rim: o.rim! * (b ? 0.55 : 1), spec: o.spec! * (b ? 0.5 : 1) }), pl); lodShell(m, k, s.L); I.add(m); parts.add(m, { role, order }); }
        const pg = merge(plates()); const m = instances(pg, bio(plast(s.H * 0.5)), pl); I.add(m); parts.add(m, { internal: true, order: 10 }); };
      const plates = () => { const out: THREE.BufferGeometry[] = []; for (const sd of [-1, 1]) for (const e of [-1, 1]) { const g = sphere(1, 18, 10); const pa = g.getAttribute('position') as THREE.BufferAttribute; for (let i = 0; i < pa.count; i++) pa.setY(i, pa.getY(i) * (1 + 0.18 * Math.sin(pa.getX(i) * 9))); g.computeVertexNormals(); out.push(xf(g, V3(e * s.L * 0.22, sd * s.W * 0.27, sd * s.H * 0.08), new THREE.Euler(sd * 0.5, 0, 0), V3(s.L * 0.17, s.W * 0.12, s.H * 0.33))); } return out; };
      const cellAt = (P: THREE.Object3D, plates = true) => { const h = parts.shell(P, shellGeo(k), glass(k, s.H)); lodShell(h.back, k, s.L); lodShell(h.front, k, s.L); if (plates) { for (const sd of [-1, 1]) for (const e of s.n === 1 && k !== 'synedra' ? [0] : [-1, 1]) { const g = sphere(1, 26, 16); const pa = g.getAttribute('position') as THREE.BufferAttribute; for (let i = 0; i < pa.count; i++) { const x = pa.getX(i), y = pa.getY(i); pa.setY(i, y * (1 + 0.18 * Math.sin(x * 9))); } g.computeVertexNormals(); add(xf(g, V3(e * s.L * 0.22, sd * s.W * 0.27 + (s.bend ?? 0) * 0.35, sd * s.H * 0.08), new THREE.Euler(sd * 0.5, 0, 0), V3(s.L * (e ? 0.17 : 0.385), s.W * 0.12, s.H * 0.33)), plast(s.H * 0.5), 10 + sd, P); } if (s.n === 1) { add(sphere(s.W * 0.17, 16, 12).translate(0, (s.bend ?? 0) * 0.4, 0), { col: 0xdfe8ee, alpha: 0.3, rim: 0.6, sss: 1, size: s.W * 0.34, absorb: [0.12, 0.1, 0.07], fluo: 0x3a6cff, fluoVol: 1.8, phase: 0.8 }, 20, P); for (const e of [-1, 1]) add(sphere(s.W * 0.105, 16, 12).translate(e * s.L * 0.2, (s.bend ?? 0) * 0.3, 0.5), oil, 22, P); } } };
      if (s.n === 1) { cellAt(I); this.proxy = [V3(-s.L * 0.42, 0, 0), V3(s.L * 0.42, 0, 0), Math.max(9, s.W * 0.6)]; this.view = [0.35, 0.35]; }
      else if (k === 'asterionella') { const gs: THREE.Group[] = []; for (let i = 0; i < s.n; i++) { const g = new THREE.Group(); const a = (i / s.n) * TAU * 0.96; g.rotation.set(0, 0.12 * Math.sin(i * 2), a); g.position.set(Math.cos(a) * s.L * 0.52, Math.sin(a) * s.L * 0.52, i * 0.8); I.add(g); gs.push(g); } chain(gs); this.size = s.L * 2.1; this.proxy = [V3(), V3(0.1, 0, 0), s.L]; this.view = [0.25, 0.2]; }
      else { const gs: THREE.Group[] = []; for (let i = 0; i < s.n; i++) { const g = new THREE.Group(); const z = (i - s.n / 2) * s.H * 0.98; const a = i * 0.05; g.position.set(0, Math.sin(a) * z, Math.cos(a) * z); g.rotation.x = -a * 1.7; I.add(g); gs.push(g); } chain(gs); this.size = 105; this.proxy = [V3(0, 0, -s.n * s.H * 0.3), V3(0, 0, s.n * s.H * 0.3), s.L * 0.42]; this.view = [1.1, 0.3]; }
    }
    this.glide = this.planar && k !== 'synedra' ? rng.range(6, 13) : 0; this.q.setFromEuler(new THREE.Euler(rng.range(-0.6, 0.6), rng.range(0, TAU), rng.range(-0.5, 0.5))); if (!this.planar) this.q.setFromEuler(new THREE.Euler(rng.range(0, TAU), rng.range(0, TAU), rng.range(0, TAU))); if (!this.spin.lengthSq()) this.spin.set(rng.gauss() * 0.02, rng.gauss() * 0.03, rng.gauss() * 0.02);
  }
  override ensurePois() {
    if (this.pois.length) return; if (this.species === 'cyclotella') { this.poi('valve', 'Valve face', '壳面', V3(12, 6, 6.4), 9, ['Silica ribs and rows of pores. Zoom in to resolve the lattice.', '硅质肋纹与孔列，继续放大可看清晶格。'], 'valve', 13, { as: { title: tx('Diatom valve', '硅藻壳面'), note: tx('The lattice shown on a boat-shaped relative. Wheel-shaped diatoms such as this one have no central slit.', '以舟形硅藻的壳面展示晶格；本种为辐射对称，没有中央的壳缝。') } }); this.poi('plastid', 'Chloroplasts', '叶绿体', V3(14, 3, -1.5), 6, ['Golden brown from fucoxanthin.', '因含岩藻黄素而呈金褐色。']); this.poi('nuc', 'Nucleus', '细胞核', V3(), 5); return; }
    const s = SPECS[this.species]; const one = s.n === 1; const o = V3(); const loc = (p: THREE.Vector3) => (one ? p : (() => { const g = this.group.children[Math.floor(s.n / 2)]!; g.updateMatrix(); return p.applyMatrix4(g.matrix); })()); void o;
    this.poi('valve', 'Silica valve and raphe', '硅质壳面与壳缝', loc(V3(s.L * 0.16, s.W * 0.24 + (s.bend ?? 0) * 0.35, s.H * 0.49)), s.W * 0.42, ['Rows of pores (striae) flank the raphe slit. Their spacing is finer than half a wavelength of light.', '壳缝两侧排列着孔纹，间距小于半个光波长。'], 'valve', 13);
    this.poi('plastid', 'Chloroplast plates', '叶绿体', loc(V3(-s.L * 0.2, -s.W * 0.27, 0)), s.L * 0.16, ['Golden brown from fucoxanthin, which captures the green light other algae waste.', '含岩藻黄素而呈金褐色，可利用其他藻类浪费的绿光。']);
    if (one) { this.poi('oil', 'Oil droplets', '油滴', loc(V3(s.L * 0.2, (s.bend ?? 0) * 0.3, 0.5)), s.W * 0.2, ['Energy store that also trims buoyancy.', '储能物质，也可调节浮力。']); this.poi('nuc', 'Nucleus', '细胞核', loc(V3(0, (s.bend ?? 0) * 0.4, 0)), s.W * 0.25); }
  }
  update(c: Ctx) {
    const dt = c.dt, f = this.free; this.tm -= dt; if (this.tm < 0) { this.tm = this.rng.range(3, 9); this.gs = this.glide * this.rng.pick([1, 1, -1, 0.3]); } this.vx = damp(this.vx, this.gs, 1.5, dt);
    const w = this.spin; this.q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(w.x * dt * f, w.y * dt * f, w.z * dt * f))); this.group.quaternion.copy(this.q); this.frame.copy(this.q); const p = this.group.position; p.addScaledVector(V3(1, 0, 0).applyQuaternion(this.q), this.vx * dt * f); if (!this.glide) { p.y -= dt * 2.4 * f; p.x += Math.sin(c.t * 0.11 + this.size) * dt * 5 * f; if (p.y < -c.pondR.y * 0.9) p.y = c.pondR.y * 0.85; }
  }
  private vx = 0;
}
