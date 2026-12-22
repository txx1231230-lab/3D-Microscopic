import * as THREE from 'three';
import { Organism, type Ctx } from './organism';
import { bio, type PartSet } from '../engine/material';
import { tx } from '../engine/stage';
import { grid, ico, instances, merge, sphere, spline, tube, xf, type Place } from './kit';
import { Rng, smooth, V3, TAU, damp, lerp } from '../engine/core';

const L = 235, R = 34;
/** Slipper-shaped cell surface with the oral groove winding toward the cytostome. u: posterior 0 → anterior 1. */
export function skin(u: number, a: number, o: THREE.Vector3, k = 1) {
  const x = (u - 0.5) * L, t = u * 2 - 1; const prof = (t > 0 ? Math.sqrt(1 - Math.pow(t, 2.7)) * (1 - 0.2 * t) : Math.pow(1 - Math.pow(-t, 2.05), 0.62)) * (1 + 0.1 * Math.exp(-((t + 0.25) ** 2) / 0.1));
  const ga = 0.35 + (1 - u) * 1.9; let da = (a - ga) % TAU; if (da > Math.PI) da -= TAU; if (da < -Math.PI) da += TAU; const dent = Math.exp(-(da * da) / 0.2) * smooth(0.36, 0.5, u) * smooth(1.0, 0.82, u) * 0.44;
  const r = R * prof * (1 - dent) * k; const bend = 7 * Math.sin(u * 3.3 + 0.4); return o.set(x, Math.cos(a) * r + bend * 0.5, Math.sin(a) * r * 0.9 + bend * 0.35);
}
const normalAt = (u: number, a: number) => { const e = 0.004; const p = skin(u, a, V3()), q = skin(Math.min(0.999, u + e), a, V3()).sub(p), w = skin(u, a + e * 4, V3()).sub(p); return q.cross(w).negate().normalize(); };

/** Cilia are tapered hairs bent in the vertex shader by a travelling metachronal phase. aX = phase, length, seed, stiffness */
export const CILIA_HEAD = 'uniform float uBeat;';
export const ciliaVert = (r: number) => `
  float s=uv.x; float ph=uBeat-X.x; float cy=fract(ph/6.2832); float pw=cy<.3?smoothstep(0.,.3,cy):1.-smoothstep(.3,1.,cy); float a0=mix(-.55,.95,pw); float cv=(cy<.3?-.35:1.35*sin((cy-.3)/.7*3.1416))*X.w; cv+=sign(cv+.001)*.02;
  float a1=a0-cv*s; float px=(cos(a1)-cos(a0))/cv; float py=(sin(a0)-sin(a1))/cv; float vz=-(MV*vec4(0.,0.,0.,1.)).z; float w0=${r.toFixed(4)}*(1.-.55*s); float wd=max(w0,.55*uPx*vz/uFocus*(1.-.5*s)); X.z=w0/wd; vec3 cd=vec3(position.x,0.,position.z);
  p=vec3(px*X.y,py*X.y,0.)+vec3(cd.x*wd*cos(a1),-cd.x*wd*sin(a1),cd.z*wd); n=vec3(cd.x*cos(a1),-cd.x*sin(a1),cd.z);`;
export const ciliumGeo = (segs = 6, rad = 4) => grid(segs, rad, (u, v, p) => p.set(Math.cos(-v * TAU), u, Math.sin(-v * TAU)), false, true);

let G: { shell: THREE.BufferGeometry; cil: THREE.BufferGeometry; pl: Place[] } | null = null;
function geo() {
  if (G) return G; const shell = grid(90, 56, (u, v, p) => skin(0.002 + u * 0.996, -v * TAU, p), false, true); const pl: Place[] = []; const rows = 58; const X = V3(1, 0, 0);
  for (let i = 0; i < 74; i++) { const u = 0.012 + 0.976 * (i / 73); for (let j = 0; j < rows; j++) { if (u < 0.05 && j % 3) continue; if (u > 0.965 && j % 2) continue; const a = ((j + (i % 2) * 0.5) / rows) * TAU + u * 0.5; const p = skin(u, a, V3()), n = normalAt(u, a); if (n.dot(V3(0, p.y, p.z)) < 0 && u > 0.1 && u < 0.9) n.negate(); const t = X.clone().multiplyScalar(-1).addScaledVector(n, X.dot(n)).normalize(); const tilt = t.clone().addScaledVector(V3().crossVectors(n, t), 0.35).normalize(); const z = V3().crossVectors(tilt, n).normalize(); const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(tilt, n, z)); const tail = u < 0.04 ? 1.7 : 1; const P: Place = { p, q, x: [p.x * 0.105 + a * 1.0, (10.5 + 1.6 * Math.sin(i * 7.1 + j * 3.3)) * tail, 0, tail > 1 ? 0.2 : 1] }; pl.push(P); } }
  new Rng(9).shuffle(pl); return (G = { shell, cil: ciliumGeo(), pl });
}

export class Paramecium extends Organism {
  kind = 'paramecium'; name = tx('Paramecium', '草履虫'); latin = 'Paramecium caudatum'; size = L; note = tx('A single cell rowed by thousands of cilia beating in waves. Two contractile vacuoles bail out the water that leaks in.', '单细胞生物，数千根纤毛成波浪状摆动推进；两个伸缩泡不断排出渗入的水分。');
  view: [number, number] = [0.15, 0.3]; private uBeat = { value: 0 }; private uFlow = { value: 0 }; private uCV = { value: new THREE.Vector4() }; private near: THREE.InstancedMesh; private roll: number; private state: 'swim' | 'back' | 'turn' = 'swim'; private tm = 0; private speed = 420; private wander = V3(); private turnAxis = V3(0, 1, 0); private inner = new THREE.Group(); private uBend = { value: 0 }; private cvPh: number;
  constructor(rng: Rng, private parts: PartSet, public scale = 1) {
    super(rng); const g = geo(); this.size = L * scale; this.group.scale.setScalar(scale); this.baseScale = scale; this.roll = rng.range(0, TAU); this.cvPh = rng.next(); this.proxy = [V3(-85, 0, 0), V3(85, 0, 0), 46]; this.group.add(this.inner); const I = this.inner; rng.dir(this.heading); this.heading.y *= 0.4; this.heading.normalize(); rng.dir(this.wander); this.uBeat.value = rng.range(0, 6);
    parts.shell(I, g.shell, { col: 0xd3e4e0, alpha: 0.012, rim: 0.9, rimPow: 4.6, rimCol: 0xe4f6ff, spec: 0.6, rough: 0.25, sss: 0.8, size: 62, absorb: [0.1, 0.11, 0.15], phase: 1.15, edge: 0.5, fluo: 0x12406e, fluoVol: 0.28, mem: 0.7,
      frag: 'vec2 hx=vec2(vUv.x*150.,vUv.y*116.); float ro=floor(hx.x); vec2 f=vec2(fract(hx.x),fract(hx.y+.5*mod(ro,2.)))-.5; float d=max(abs(f.x),abs(f.y)*.86+abs(f.x)*.35); float w=smoothstep(.12,.5,d); w*=w; float px=fwidth(hx.x)+fwidth(hx.y); w*=smoothstep(.62,.12,px); S.h=w*.07; S.a*=1.+w*.5; float pit=smoothstep(.16,.05,length(f))*smoothstep(.62,.12,px); S.h-=pit*.08; S.h*=1.-.75*uPeel; S.rim*=1.-.4*uPeel; S.a*=1.-.5*uPeel;' }, [0, 50]);
    const cm = () => bio({ col: 0xe6f2f2, alpha: 0.34, rim: 0.16, rimPow: 1, spec: 0.3, sss: 1, size: 1.2, absorb: [0.09, 0.09, 0.1], phase: 0.12, edge: 0.14, fluo: 0x1c7cff, fluoVol: 0.2, scatter: 0.12, mem: 0.8, vert: ciliaVert(0.24), vertHead: CILIA_HEAD, uniforms: { uBeat: this.uBeat }, frag: 'float cr=pow(vX.z,.62)*(1.-uPeel*mix(.86,.98,smoothstep(3.,14.,uFocus-vC)))*smoothstep(1.,.72,vUv.x); S.a*=mix(.8,.3,vUv.x)*cr; if(cr<.03) discard; S.rim*=cr; S.spec*=cr; S.phase*=cr; S.edge*=cr; S.absorb*=cr; S.fluo*=cr;' });
    this.near = instances(g.cil, cm(), g.pl); this.near.userData.thin = true; I.add(this.near); parts.add(this.near, { order: 52 });
    const add = (ge: THREE.BufferGeometry, o: Parameters<typeof bio>[0], order: number) => parts.mesh(I, ge, o, { order, internal: true }); const c = (hex: number) => new THREE.Color(hex);
    // endoplasm: warm granular core
    add(grid(50, 30, (u, v, p) => skin(0.03 + u * 0.94, -v * TAU, p, 0.86), false, true), { col: 0xd9cfae, alpha: 0.03, shell: true, rim: 0.05, sss: 1, spec: 0.1, size: 52, absorb: [0.07, 0.09, 0.18], phase: 0.5, edge: 0.1, fluo: 0x20342a, fluoVol: 0.5, bump: [0.05, 2.4], frag: 'S.a*=.5+1.1*sat(fbm(vPat*.045)+.45); S.phase*=1.+.5*fbm(vPat*.09);' }, 6);
    // macronucleus + micronucleus
    add(xf(sphere(1, 34, 24), V3(6, -4, -4), new THREE.Euler(0.2, 0.3, 0.35), V3(29, 14.5, 13)), { col: 0x9fb0dd, alpha: 0.9, rim: 0.6, rimCol: 0xcfdcff, sss: 1, spec: 0.4, rough: 0.4, size: 27, absorb: [0.32, 0.28, 0.16], phase: 1, edge: 0.5, fluo: 0x2a62ff, fluoVol: 1.6, bump: [0.09, 1.2], vol: 0.6, frag: 'float ch=cell(vPat*.035).r; float c2=cell(vPat*.11).r; S.col*=.42+.55*ch+.55*c2; S.h+=.5*c2; S.fluo*=.55+.8*ch;' }, 14);
    add(sphere(4.6, 18, 12).translate(22, -14, 5), { col: 0xb4bdf0, alpha: 0.92, rim: 0.6, sss: 1, size: 9, absorb: [0.3, 0.25, 0.1], phase: 1, fluo: 0x5a8cff, fluoVol: 2, vol: 0.8 }, 15);
    // cytostome and gullet
    add(tube(spline([[10, -16, 24], [-2, -14, 17], [-14, -8, 8], [-20, -2, 0]], 22), (t) => 6.2 * (1 - t) + 2.2, 12, false), { col: 0xe8d3b4, alpha: 0.34, shell: true, rim: 0.8, side: THREE.DoubleSide, sss: 1, size: 9, absorb: [0.12, 0.16, 0.24], phase: 0.7, edge: 0.6, open: true, fluo: 0x208a5a, frag: 'S.h=.35*sin(vUv.y*110.);' }, 16);
    // food vacuoles in cyclosis
    const pal = [0xd8a032, 0x7f9a26, 0xb5742a, 0x9dbb3a, 0xc9b27a, 0x8c6a2c, 0xe0c25a]; const fv: Place[] = []; for (let i = 0; i < 17; i++) fv.push({ p: V3(), x: [i / 17 + rng.range(-0.02, 0.02), rng.range(0, TAU), rng.range(0.45, 1), rng.range(4.6, 8.8)], c: c(rng.pick(pal)) });
    const flowV = 'float th=6.2832*(X.x+uFlow); float a=X.y+uFlow*3.; float rr=18.*X.z*(.35+.65*abs(sin(th))); vec3 cc=vec3(-6.+asin(cos(th)*.985)*50.,cos(a)*rr*sin(th)+3.,sin(a)*rr*sin(th));';
    const fvm = bio({ col: 0xffffff, tintOpt: true, alpha: 0.55, rim: 0.9, rimPow: 2, rimCol: 0xfff3d6, sss: 1, spec: 1, rough: 0.12, size: 14, absorb: [0.35, 0.42, 0.8], phase: 1.2, edge: 0.7, fluo: 0xff5a20, fluoVol: 1, uniforms: { uFlow: this.uFlow }, vertHead: 'uniform float uFlow;', vert: flowV + 'pat=p*3.+X.y; p=p*X.w+cc;', frag: 'vec3 cc=cell(vPat*.16); float k=smoothstep(.55,.15,cc.r); S.col*=.45+1.*k; S.a=mix(.28,.95,k); S.h=k*.9; S.absorb*=.4+1.2*k;' }); const im = instances(sphere(1, 40, 28), fvm, fv); I.add(im); parts.add(im, { internal: true, order: 20 });
    // refractile granules and crystals streaming with the endoplasm
    const gr: Place[] = []; for (let i = 0; i < 520; i++) gr.push({ p: V3(), x: [rng.next(), rng.range(0, TAU), Math.sqrt(rng.next()) * 1.35, rng.range(0.45, 1.5) * (rng.next() < 0.1 ? 1.6 : 1)], c: c(rng.pick([0xf5efd2, 0xe9d59a, 0xcfe0c0, 0xffffff, 0xd6b566])) });
    const gm = bio({ col: 0xffffff, tintOpt: true, alpha: 0.7, rim: 1, spec: 1.6, rough: 0.08, sss: 1, size: 2, absorb: [0.4, 0.42, 0.5], phase: 0.7, edge: 0.7, fluo: 0xcaa040, fluoVol: 0.4, uniforms: { uFlow: this.uFlow }, vertHead: 'uniform float uFlow;', vert: flowV + 'cc+=1.5*sin(vec3(1.7,2.3,1.9)*uTime+X.y*vec3(7.,3.,5.)); p=p*X.w+cc;' }); const gi = instances(ico(1, 3), gm, gr); gi.userData.thin = true; I.add(gi); parts.add(gi, { internal: true, order: 19 });
    // trichocysts under the cortex
    const tr: Place[] = []; for (let i = 0; i < 900; i++) { const u = rng.range(0.03, 0.97), a = rng.range(0, TAU); const p = skin(u, a, V3(), 0.955), n = normalAt(u, a); if (n.dot(V3(0, p.y, p.z)) < 0) n.negate(); tr.push({ p: p.addScaledVector(n, -2.2), q: new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), n), s: V3(0.5, 2.6, 0.5) }); } const tm = bio({ col: 0xdfe8e2, alpha: 0.13, rim: 0.35, size: 1.4, absorb: [0.14, 0.14, 0.16], phase: 0.25, edge: 0.3, fluo: 0x44b0ff, sss: 1, frag: 'S.a*=1.-.8*uPeel; S.rim*=1.-.8*uPeel; S.spec*=1.-.8*uPeel;' }); const ti = instances(ico(1, 1), tm, tr); ti.userData.thin = true; I.add(ti); parts.add(ti, { internal: true, order: 40 });
    // two contractile vacuoles with radiating canals
    for (const k of [0, 1]) { const C = V3(k ? 58 : -52, 13, 13), gs: THREE.BufferGeometry[] = []; for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU + k; const d = V3(Math.cos(a) * 1.15, Math.sin(a) * 0.75, -Math.sin(a) * 0.65 - 0.1); const s = V3(-d.y, d.x, 0).multiplyScalar(i % 2 ? 1.6 : -1.3); gs.push(tube(spline([d.clone().multiplyScalar(6.6), d.clone().multiplyScalar(10.5).add(V3(0, 0.4, 0.4)), d.clone().multiplyScalar(14.5).add(s), d.clone().multiplyScalar(19.5)], 34), (t) => 0.5 + 1.35 * Math.exp(-(((t - 0.2) / 0.15) ** 2)) + 0.45 * (1 - t) - 0.34 * t, 14, 'round')); } // each canal swells into an ampulla beside the vacuole, then thins outward
      const o = { col: 0xbfe8ff, alpha: 0.075, shell: true, rim: 1.35, rimPow: 2.7, rimCol: 0xe2f7ff, spec: 1.6, rough: 0.06, sss: 0.4, size: 14, absorb: [0.02, 0.01, 0] as [number, number, number], phase: -1.1, edge: 0.7, fluo: 0x051018, uniforms: { uCV: this.uCV }, vertHead: 'uniform vec4 uCV;', mem: 1, vol: 0 };
      const m = parts.mesh(I, sphere(1, 56, 40), { ...o, vert: 'p*=' + (k ? 'uCV.x;' : 'uCV.z;') }, { internal: true, order: 24 }); m.position.copy(C); m.userData.er = 8; const cn = parts.mesh(I, merge(gs), { ...o, alpha: 0.11, vert: 'p+=n*(' + (k ? 'uCV.y' : 'uCV.w') + '-.5)*1.3*smoothstep(0.,.14,uv.x)*mix(1.,.1,smoothstep(.25,.55,uv.x));' }, { internal: true, order: 23 }); cn.position.copy(C); }
  }
  override ensurePois() {
    if (this.pois.length) return; const s = (x: number, y: number, z: number) => V3(x, y, z);
    let top = V3(); for (let i = 0; i < 90; i++) { const q = skin(0.6, (i / 90) * TAU, V3()); if (i === 0 || q.y > top.y) top = q; } // on the outline, where the cilia stand in profile
    this.poi('cilia', 'Ciliated cortex', '纤毛皮层', top, 17, ['Each cilium springs from its own cortical unit. Neighbours beat slightly out of step, making waves.', '每根纤毛都从各自的皮层单位伸出，相邻纤毛相位略有差异，形成波浪。'], 'cortex', 26);
    this.poi('cv', 'Contractile vacuole', '伸缩泡', s(58, 13, 13), 17, ['Star-shaped canals fill it; every few seconds it empties to the outside.', '由放射状收集管充水，每隔数秒向体外排空。']); this.poi('cv2', 'Second vacuole', '后伸缩泡', s(-52, 13, 13), 15);
    this.poi('mac', 'Macronucleus', '大核', s(6, -4, -4), 27, ['Holds hundreds of gene copies and runs the cell day to day.', '含数百份基因拷贝，掌管细胞日常活动。'], 'nucleus', 11); this.poi('mic', 'Micronucleus', '小核', s(22, -14, 5), 9, ['The germline copy, used only in reproduction.', '生殖性细胞核，仅在繁殖时使用。']);
    this.poi('gullet', 'Oral groove and gullet', '口沟与胞咽', s(4, -15, 20), 20, ['Cilia sweep bacteria down to the cell mouth, where food vacuoles bud off.', '纤毛把细菌扫入胞口，在此形成食物泡。']); this.poi('fv', 'Food vacuoles', '食物泡', s(-30, 0, 0), 24, ['They circulate for about an hour while acid and enzymes digest the catch.', '在细胞内循环约一小时，由酸和酶消化食物。']);
  }
  pace = 1; startle() { if (this.state === 'swim' && this.tm > 0.6) { this.state = 'back'; this.tm = 0; } }
  update(c: Ctx) {
    const dt = c.dt, f = this.captured ? 0.04 : this.free; this.tm += dt; const e = this.contain(c, 1.4); let v = this.speed * this.pace;
    if (this.state === 'swim') { this.heading.addScaledVector(this.wander, dt * 0.35 * f).normalize(); if (this.rng.next() < dt * 0.5) this.rng.dir(this.wander).setY(this.wander.y * 0.4); if (e > 0.97 && this.tm > 2) this.startle(); if (this.tm > 9 && this.rng.next() < dt * 0.05) this.startle(); }
    else if (this.state === 'back') { v = -this.speed * 0.8; if (this.tm > 0.65) { this.state = 'turn'; this.tm = 0; this.rng.dir(this.turnAxis); } } else { v = 40; this.heading.applyAxisAngle(this.turnAxis, dt * 2.6 * f).normalize(); if (this.tm > 0.8) { this.state = 'swim'; this.tm = 0; } }
    this.vNow = damp(this.vNow, v, 6, dt); this.group.position.addScaledVector(this.heading, this.vNow * dt * f); this.roll += dt * 1.5 * f * Math.sign(this.vNow); this.orient(dt, 3.2, this.roll * (1 - this.hold) + 0); if (this.hold > 0.01) { const want = Math.round(this.roll / TAU) * TAU; this.roll = damp(this.roll, want, 3 * this.hold, dt); }
    // helical swimming: body axis precesses around the path
    this.inner.position.set(0, Math.cos(this.roll) * 7 * f, Math.sin(this.roll) * 7 * f); this.inner.rotation.set(0, Math.sin(this.roll) * 0.09 * f, Math.cos(this.roll) * 0.09 * f);
    const slow = lerp(1, 0.5, this.hold); this.uBeat.value += dt * 15 * slow * (this.state === 'back' ? -1 : 1); this.uFlow.value += dt * 0.028; this.cvPh += dt / 7.5; const cv = (p: number) => { p %= 1; return p < 0.9 ? 1.2 + 6.8 * smooth(0, 0.85, p) : 8 * (1 - smooth(0.9, 0.955, p)) + 0.8; }, ca = (p: number) => { p %= 1; return p > 0.88 || p < 0.35 ? 1 : 1 - smooth(0.35, 0.85, p); }; this.uCV.value.set(cv(this.cvPh), ca(this.cvPh), cv(this.cvPh + 0.5), ca(this.cvPh + 0.5));
  }
  private vNow = 300;
}
