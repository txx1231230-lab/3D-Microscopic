import * as THREE from 'three';
import { Organism, type Ctx } from './organism';
import { bio, type BioOpts, type PartSet } from '../engine/material';
import { tx } from '../engine/stage';
import { grid, ico, instances, lens, merge, pack, quatTo, sphere, spline, tube, xf } from './kit';
import { Rng, smooth, V3, TAU, damp, lerp } from '../engine/core';

const OUT = [[0.1, 0.655], [0.2, 0.635], [0.29, 0.575], [0.33, 0.5], [0.335, 0.43], [0.315, 0.375], [0.335, 0.318], [0.305, 0.305], [0.262, 0.318], [0.272, 0.262], [0.325, 0.17], [0.375, 0.04], [0.385, -0.1], [0.355, -0.255], [0.275, -0.4], [0.155, -0.495], [0.01, -0.55], [-0.12, -0.585], [-0.2, -0.545], [-0.29, -0.42], [-0.36, -0.24], [-0.385, -0.03], [-0.355, 0.17], [-0.275, 0.34], [-0.16, 0.48], [-0.03, 0.6]];
const GUT = [[0.27, 0.33, 0], [0.225, 0.4, 0], [0.15, 0.475, 0], [0.06, 0.485, 0], [-0.015, 0.42, 0], [-0.05, 0.29, 0], [-0.065, 0.1, 0], [-0.07, -0.1, 0], [-0.05, -0.27, 0], [0.01, -0.39, 0], [0.1, -0.425, 0], [0.19, -0.39, 0], [0.235, -0.345, 0]];
const half = (x: number, y: number) => 0.205 * (1 - 0.42 * smooth(0.28, 0.62, y)) * (1 - 0.3 * smooth(-0.3, -0.58, y)) * (1 - 0.1 * smooth(0.1, 0.4, x));

interface Shared { shell: THREE.BufferGeometry; gut: THREE.BufferGeometry; bolus: THREE.BufferGeometry; trunk: THREE.BufferGeometry; limb: THREE.BufferGeometry; seta: THREE.BufferGeometry }
let G: Shared | null = null;
function geo(): Shared {
  if (G) return G; const o = spline(OUT, 150, true).slice(0, 150); const gp = spline(GUT, 90);
  return (G = {
    shell: lens(o, V3(0.0, 0.0, 0), half, 30, 2.3),
    gut: tube(gp, (t) => 0.034 + 0.012 * Math.sin(t * 9) * 0.4 + 0.01 * smooth(0.2, 0.5, t) - 0.018 * smooth(0.86, 1, t) - 0.021 * (1 - smooth(0.02, 0.2, t)), 20, 'round'),
    bolus: tube(spline(GUT.slice(2), 90), (t, a) => 0.028 + 0.006 * Math.sin(t * 61 + Math.sin(a * 2)) - 0.012 * smooth(0.85, 1, t) - 0.012 * (1 - smooth(0, 0.08, t)), 16, 'round'),
    trunk: tube(spline([[0.1, 0.4, 0], [0.02, 0.36, 0], [-0.02, 0.2, 0], [-0.035, 0, 0], [-0.03, -0.2, 0], [0.02, -0.34, 0], [0.11, -0.4, 0]], 60), (t, a) => (0.032 + 0.083 * Math.sin(Math.min(1, t * 1.15) * Math.PI)) * (1 + 0.1 * Math.sin(a * 3 + t * 20)), 22, 'round', 0.9),
    limb: grid(26, 14, (u, v, p) => { const w = (v - 0.5) * 2; const L = 0.235; p.set(L * Math.sin(u * 1.25) * 0.98, -0.1 * u * u + w * 0.052 * Math.sin(Math.PI * (0.18 + 0.8 * u)), 0.05 + 0.075 * Math.sin(u * 2.7) - 0.03 * w * w); }),
    seta: merge([grid(24, 6, (u, v, p) => { const w = (v - 0.5) * 2; const e = 0.024 * Math.sin(Math.PI * Math.min(1, 0.12 + u * 0.95)) + 0.0006; p.set(w * e, u, 0.06 * u * u); }), xf(grid(24, 6, (u, v, p) => { const w = (v - 0.5) * 2; const e = 0.024 * Math.sin(Math.PI * Math.min(1, 0.12 + u * 0.95)) + 0.0006; p.set(w * e, u, 0.06 * u * u); }), V3(), new THREE.Euler(0, Math.PI / 2, 0))]),
  });
}

export class Daphnia extends Organism {
  kind = 'daphnia'; name = tx('Water flea', '水蚤'); latin = 'Daphnia pulex'; size: number;
  note = tx('A crustacean the size of a pinhead, in a transparent shell. It hops with its second antennae and strains algae from the water with comb-like legs.', '透明外壳里的 2 毫米甲壳动物，靠第二触角一跳一跳地游动，用梳状胸肢滤食藻类。');
  body = new THREE.Group(); view: [number, number] = [0.32, 0.08]; ph: number; rate = 1; private S: number; private ant: { g: THREE.Group; rami: THREE.Group[]; s: number; mats: THREE.Mesh[] }[] = []; private uBeat = { value: 0 }; private uGut = { value: 0 }; private eye = new THREE.Group(); private abd = new THREE.Group(); private yaw: number; private yawV = 0; private limbU = { value: 0 }; private burst = 0; private target = V3();

  constructor(rng: Rng, parts: PartSet, S = 1200, eggs = 12) {
    super(rng); this.S = S; this.size = S * 1.24; this.ph = rng.next(); this.yaw = rng.range(0, TAU); this.group.add(this.body); this.body.scale.setScalar(S); this.proxy = [V3(0.02, 0.42, 0).multiplyScalar(S), V3(0, -0.3, 0).multiplyScalar(S), 0.36 * S]; this.center.set(0.01, 0.02, 0).multiplyScalar(S);
    const g = geo(), B = this.body, sz = (n: number) => n * S; const add = (ge: THREE.BufferGeometry, o: BioOpts, order: number, internal = true, parent: THREE.Object3D = B) => parts.mesh(parent, ge, o, { order, internal });
    const uBeat = { uBeat: this.uBeat }, uGut = { uGut: this.uGut };

    // carapace: polygonal reticulation is visible in light and SEM alike
    parts.shell(B, g.shell, { fragHead: 'float vw(vec2 p){ vec2 i=floor(p),f=fract(p); float a=9.,b=9.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y),k=i+g; vec2 o=.5+.33*sin(6.2831*vec2(h11(dot(k,vec2(1.,57.))),h11(dot(k,vec2(113.,7.))+3.))); float d=length(g+o-f); if(d<a){ b=a; a=d; } else if(d<b) b=d; } return b-a; }', col: 0xdfe9e2, alpha: 0.008, rim: 0.95, rimPow: 5.0, rimCol: 0xeaf6ff, spec: 0.75, rough: 0.2, sss: 0.5, size: sz(0.4), absorb: [0.05, 0.05, 0.08], phase: 1.1, edge: 0.5, fluo: 0x1b4c8c, fluoVol: 0.05, sem: 1,
      frag: `vec3 q=vPat; vec2 rp=q.xy*31.+vec2(0.,17.3*step(0.,q.z)); float rx=fwidth(rp.x)+fwidth(rp.y); float w=1.-smoothstep(.05,.13+rx*.7,vw(rp)); w*=mix(.55,1.,smoothstep(1.1,.3,rx)); float hd=smoothstep(.30,.40,q.y-q.x*.25);
        float g2=sin(q.x*150.+q.y*60.+n1(q*3.)*4.)*sin(q.x*-40.+q.y*170.+n1(q*3.+.5)*4.); w=mix(w,smoothstep(.55,.0,abs(g2))*.5,hd*.7); S.h=w*${(S * 0.0026).toFixed(2)}+n1(q*3.)*${(S * 0.0016).toFixed(2)}; S.a*=1.+w*7.; S.phase*=1.+w*.05; S.edge*=1.+w*.6; S.irid=.12;
        float fx=exp(-pow((q.y-(.34+.30*(.18-q.x)))*26.,2.))*smoothstep(-.12,.0,q.x)*smoothstep(.27,.2,q.x); S.a*=1.+fx*4.; S.h+=fx*${(S * 0.012).toFixed(2)}; ` }, [0, 50]);

    // tail spine with spinules
    const sp = [tube(spline([[-0.15, -0.555, 0], [-0.21, -0.66, 0], [-0.265, -0.78, 0], [-0.31, -0.92, 0]], 26), (t) => 0.024 * (1 - t) ** 0.8 + 0.0022, 10)]; for (let i = 0; i < 34; i++) { const t = i / 34, c = spline([[-0.15, -0.555, 0], [-0.21, -0.66, 0], [-0.265, -0.78, 0], [-0.31, -0.92, 0]], 34)[i]!; const a = i * 2.4; const d = V3(Math.cos(a) * 0.8, -0.7, Math.sin(a) * 0.8).normalize(); sp.push(xf(new THREE.ConeGeometry(0.0028, 0.022, 5).translate(0, 0.011, 0).applyQuaternion(quatTo(d)), c.clone().addScaledVector(d, 0.02 * (1 - t) ** 0.8))); }
    add(merge(sp), { col: 0xd8e6e8, alpha: 0.06, shell: true, rim: 0.9, rimPow: 2.4, spec: 0.7, size: sz(0.04), phase: 0.6, edge: 0.6, absorb: [0.1, 0.1, 0.12] }, 3, false);

    // gut, food boluses, hepatic caeca
    add(g.gut, { col: 0xb9a85a, alpha: 0.32, rim: 0.5, rimCol: 0xffe9a8, sss: 0.8, spec: 0.5, size: sz(0.075), absorb: [0.35, 0.3, 0.75], phase: 0.8, edge: 0.5, fluo: 0x7a2a12, fluoVol: 0.6, uniforms: uGut, vertHead: 'uniform float uGut;', vert: 'p+=n*.0055*sin(uv.x*42.-uGut*2.2);', bump: [9, sz(0.002)] }, 22);
    add(g.bolus, { col: 0x5a6e1c, alpha: 0.94, rim: 0.12, sss: 0.55, spec: 0.35, rough: 0.55, size: sz(0.055), absorb: [0.9, 0.55, 1.5], phase: 0.6, edge: 0.4, fluo: 0xff2a12, fluoVol: 1.2, uniforms: uGut, vertHead: 'uniform float uGut;', vert: 'p+=n*.006*sin(uv.x*42.-uGut*2.2);', bump: [14, sz(0.005)], frag: 'float k=vUv.x; S.col=mix(vec3(.16,.30,.035),vec3(.42,.26,.06),smoothstep(.45,.95,k)); S.col*=.65+.8*sat(n1(vPat*13.)*.9+.5); S.absorb=mix(vec3(1.2,.5,1.5),vec3(.5,.8,1.6),smoothstep(.45,.95,k)); S.fluo*=1.1-.75*k;' }, 21);
    for (const s of [-1, 1]) add(tube(spline([[0.15, 0.47, 0.03 * s], [0.2, 0.52, 0.055 * s], [0.225, 0.575, 0.06 * s], [0.17, 0.605, 0.055 * s], [0.12, 0.58, 0.05 * s]], 26), (t) => 0.0165 + 0.005 * Math.sin(t * 3.1) - 0.002 * t, 16, 'round'), { col: 0x9dac4a, alpha: 0.5, rim: 0.4, sss: 0.8, size: sz(0.04), absorb: [0.45, 0.25, 0.8], fluo: 0x9a3312, bump: [16, sz(0.002)] }, 20);

    // trunk tissue, fat cells and ovaries: the golden glow seen in darkfield
    add(g.trunk, { col: 0xe9c98a, alpha: 0.06, shell: true, rim: 0.2, rimPow: 2.2, rimCol: 0xffd28a, sss: 1, spec: 0.3, size: sz(0.19), absorb: [0.1, 0.16, 0.34], phase: 0.9, edge: 0.3, fluo: 0x2b5c30, fluoVol: 0.4, bump: [12, sz(0.01)] }, 14);
    { const list: Parameters<typeof instances>[2] = []; const gp = spline(GUT, 200); for (let i = 0; i < 210; i++) { const t = rng.range(0.25, 0.82); const c = gp[Math.floor(t * 200)]!; const d = rng.dir(); d.z *= 1.2; const r = rng.range(0.004, 0.0135) * (rng.next() < 0.15 ? 1.6 : 1); list.push({ p: c.clone().addScaledVector(d.normalize(), rng.range(0.05, 0.105)), s: r, c: new THREE.Color().setHSL(rng.range(0.09, 0.14), rng.range(0.55, 0.85), rng.range(0.5, 0.68)) }); }
      const m = bio({ col: 0xffffff, alpha: 0.72, tintOpt: true, rim: 0.6, rimCol: 0xfff0c8, sss: 1, spec: 1, rough: 0.12, size: sz(0.02), absorb: [0.3, 0.45, 0.9], phase: 0.9, edge: 0.5, fluo: 0xffa020, fluoVol: 0.5 }); const im = instances(ico(1, 2), m, list); B.add(im); parts.add(im, { internal: true, order: 24 }); }

    // heart: a clear muscular sac beating ~4 times a second
    add(xf(sphere(1, 34, 24), V3(-0.165, 0.335, 0), new THREE.Euler(0, 0, 0.7), V3(0.052, 0.074, 0.05)), { col: 0xf08a6e, alpha: 0.12, shell: true, rim: 0.85, rimPow: 1.7, rimCol: 0xffb49a, sss: 1, spec: 0.8, rough: 0.2, size: sz(0.1), absorb: [0.1, 0.42, 0.42], phase: 1, edge: 0.6, fluo: 0x3cff7a, fluoVol: 0.35, uniforms: uBeat, vertHead: 'uniform float uBeat;', vert: 'vec3 hc=vec3(-.165,.335,0.); p=hc+(p-hc)*(1.-.24*uBeat*vec3(1.,.8,1.05)); pat=position;', frag: `vec3 q=(vPat-vec3(-.165,.335,0.)); float st=sin(atan(q.z,q.x)*26.+q.y*150.); S.h=st*${(S * 0.0007).toFixed(2)}; S.a*=1.+.5*st; S.fluo*=.7+.6*st; float os=smoothstep(.014,.008,length(q-vec3(.01,.012,.045*sign(q.z)))); S.a*=1.+os*3.;` }, 26);

    // brood pouch
    { const boxB = new THREE.Box3(V3(-0.36, -0.3, -0.12), V3(-0.11, 0.24, 0.12)); const eg = pack(rng, eggs, () => rng.range(0.05, 0.058), (p, r) => { const dorsal = -0.385 + 0.35 * (p.y + 0.03) ** 2 + 0.018; const h = half(p.x, p.y) * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(p.x / 0.4), 2.2))); return p.x - r > dorsal && p.x + r < -0.105 - 0.06 * Math.abs(p.y) && Math.abs(p.z) + r < h + 0.02; }, boxB, 900); this.eggs = eg.length;
      const list = eg.map((e) => ({ p: e.p, s: V3(e.r, e.r * rng.range(1, 1.13), e.r), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(rng.range(0, 6), rng.range(0, 6), rng.range(0, 6))), c: new THREE.Color().setHSL(rng.range(0.1, 0.135), 0.8, rng.range(0.42, 0.52)), x: [rng.next(), rng.next(), 0, 0] }));
      const m = bio({ col: 0xffffff, tintOpt: true, alpha: 0.9, rim: 0.75, rimPow: 2.4, rimCol: 0xffe9b0, sss: 1, spec: 0.9, rough: 0.16, size: sz(0.11), absorb: [0.35, 0.5, 1.1], phase: 1.3, edge: 0.7, fluo: 0x7f9a20, fluoVol: 0.6, frag: `vec3 q=vPat; vec3 c1=cell(q*.30+vX.x*3.); float dr=smoothstep(.52,.12,c1.r); float big=smoothstep(.62,.5,length(q-vec3(.15,.1,.2))); S.col=mix(S.col*.62,S.col*vec3(1.35,1.18,.7),dr); S.col=mix(S.col,vec3(1.,.62,.16),big*.55*S.V.z*0.+big*.3); S.h=dr*${(S * 0.0035).toFixed(2)}; S.absorb*=.7+dr; S.phase*=1.+dr*.15; S.occ=.65+.35*dr;
        float ey=step(.45,vX.y)*smoothstep(.16,.10,length(q-vec3(.62,.62,.28))); S.col=mix(S.col,vec3(.05,.01,.01),ey); ` }); const im = instances(sphere(1, 30, 20), m, list); B.add(im); parts.add(im, { internal: true, order: 28 }); this.eggC = eg[0]?.p.clone() ?? V3(-0.23, 0, 0); for (const e of eg) if (e.p.distanceTo(V3(-0.24, -0.02, 0.06)) < this.eggC.distanceTo(V3(-0.24, -0.02, 0.06))) this.eggC.copy(e.p); }

    // filter-feeding thoracic limbs, beating as a metachronal pump
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { const k = 1 - Math.abs(i - 1.8) * 0.13; const ge = g.limb.clone(); if (s < 0) { ge.scale(1, 1, -1); const ix = ge.getIndex()!; for (let j = 0; j < ix.count; j += 3) { const t = ix.getX(j); ix.setX(j, ix.getX(j + 1)); ix.setX(j + 1, t); } ge.computeVertexNormals(); }
      const m = parts.mesh(B, ge, { col: 0xf0cf96, alpha: 0.13, open: true, side: THREE.DoubleSide, rim: 0.16, rimPow: 1.6, rimCol: 0xffe6b8, sss: 1, spec: 0.12, size: sz(0.05), absorb: [0.1, 0.14, 0.26], phase: 0.35, edge: 0.25, mem: 0.7, fluo: 0x2f5fa8, depthWrite: false,
        uniforms: { uBeatL: this.limbU, uI: { value: i } }, vertHead: 'uniform float uBeatL,uI;', vert: 'float a=(.10+.26*uv.x)*sin(uBeatL-uI*1.05); float c=cos(a),s=sin(a); p.xy=mat2(c,s,-s,c)*p.xy; n.xy=mat2(c,s,-s,c)*n.xy; p.z*=1.+.25*sin(uBeatL-uI*1.05+1.2)*uv.x;',
        frag: `float st=.5+.5*sin(vUv.x*300.+vUv.y*20.); float ed=smoothstep(.0,.25,vUv.y)*smoothstep(1.,.75,vUv.y); S.a*=mix(.35,1.7,st*st)*(.35+.65*(1.-ed)+.6*smoothstep(.12,.0,vUv.x)); S.h=st*${(S * 0.0009).toFixed(2)}; S.phase*=.5+st; S.edge*=.4+st;` }, { internal: true, order: 16 + i * 0.1 }); m.position.set(0.045 + 0.012 * i, 0.2 - 0.105 * i, 0.012 * s); m.scale.setScalar(k); }

    // eye: fused compound eye with crystalline cones, optic nerve and muscles
    this.eye.position.set(0.245, 0.497, 0); B.add(this.eye); add(sphere(0.036, 26, 18), { col: 0x14090a, alpha: 1, rim: 0.12, spec: 1.2, rough: 0.18, sss: 0.1, size: sz(0.07), absorb: [6, 6, 6], phase: 0.5, edge: 1, fluo: 0, vol: 2, bump: [10, 1.5] }, 32, true, this.eye);
    { const l: Parameters<typeof instances>[2] = []; for (let i = 0; i < 44; i++) { const y = 1 - (2 * (i + 0.5)) / 44, r = Math.sqrt(1 - y * y), a = i * 2.39996; l.push({ p: V3(Math.cos(a) * r, y, Math.sin(a) * r).multiplyScalar(0.0365), s: V3(0.0058, 0.0078, 0.0058), q: quatTo(V3(Math.cos(a) * r, y, Math.sin(a) * r)) }); } const m = bio({ col: 0xd8ecff, alpha: 0.04, rim: 0.5, rimPow: 2.2, spec: 1.4, rough: 0.08, glass: true, sss: 0.6, size: sz(0.016), absorb: [0.1, 0.08, 0.05], phase: 1.4, edge: 0.6, fluo: 0x3a7cff }); const im = instances(ico(1, 2), m, l); this.eye.add(im); parts.add(im, { internal: true, order: 33 }); }
    add(sphere(0.0085, 12, 8).translate(0.24, 0.395, 0), { col: 0x120a08, alpha: 1, size: sz(0.017), absorb: [5, 5, 5], fluo: 0, vol: 2 }, 31); add(xf(sphere(1, 16, 12), V3(0.165, 0.425, 0), new THREE.Euler(0, 0, 0.6), V3(0.036, 0.024, 0.026)), { col: 0xf2d8c8, alpha: 0.3, rim: 0.5, sss: 1, size: sz(0.05), absorb: [0.12, 0.2, 0.25], fluo: 0x44ff88, bump: [16, 3] }, 19); add(tube(spline([[0.19, 0.44, 0], [0.215, 0.475, 0], [0.24, 0.49, 0]], 8), 0.007, 8), { col: 0xf6e4d4, alpha: 0.4, size: sz(0.014), fluo: 0x44ff88 }, 19);
    for (const s of [-1, 0, 1]) add(tube(spline([[0.225, 0.505, 0.02 * s], [0.18, 0.525 + 0.012 * s, 0.05 * s], [0.115, 0.5 + 0.03 * s, 0.085 * s]], 10), 0.0035, 6), { col: 0xf0d6c0, alpha: 0.35, size: sz(0.008), rim: 0.5, fluo: 0x33dd66 }, 18);

    // antennal muscles fan from the joint to the dorsal wall; cross striation resolves on approach
    for (const s of [-1, 1]) { const l: THREE.BufferGeometry[] = []; const j = [0.125, 0.425, 0.125 * s] as const; for (let i = 0; i < 6; i++) { const e = [-0.04 - 0.028 * i, 0.555 - 0.043 * i, (0.045 + 0.008 * i) * s]; l.push(tube(spline([[j[0] - 0.012, j[1] - 0.008 * i + 0.02, j[2] * 0.94], [(j[0] + e[0]!) / 2, (j[1] + e[1]!) / 2 + 0.006, (j[2] + e[2]!) / 2 + 0.018 * s], e], 26), (t) => 0.0028 + 0.0102 * Math.sin(Math.PI * t), 14, 'round')); }
      add(merge(l), { col: 0xf1c9ae, alpha: 0.32, rim: 0.7, rimPow: 1.8, rimCol: 0xffe2cc, sss: 1, spec: 0.6, size: sz(0.022), absorb: [0.1, 0.22, 0.28], phase: 0.7, edge: 0.5, fluo: 0x28ff70, fluoVol: 0.9, frag: `float s=.5+.5*sin(vUv.x*260.); S.a*=.55+.9*s; S.h=s*${(S * 0.0008).toFixed(2)}; S.phase*=.7+.6*s; S.fluo*=.3+s;` }, s > 0 ? 40 : 8); }

    // post-abdomen with claws and anal teeth
    this.abd.position.set(0.02, -0.34, 0); B.add(this.abd); { const c = spline([[-0.045, 0.06, 0], [-0.01, -0.03, 0], [0.09, -0.075, 0], [0.19, -0.035, 0], [0.265, 0.035, 0]], 34); const p = [tube(c, (t) => 0.058 - 0.036 * t, 18, 'round', 0.55)]; for (const s of [-1, 1]) p.push(tube(spline([[0.262, 0.03, 0.007 * s], [0.295, 0.075, 0.009 * s], [0.298, 0.125, 0.008 * s], [0.28, 0.165, 0.006 * s]], 14), (t) => 0.0085 * (1 - t) + 0.0008, 7)); for (let i = 0; i < 13; i++) { const t = 0.55 + 0.033 * i; const q = c[Math.floor(t * 34)]!; for (const s of [-1, 1]) p.push(xf(new THREE.ConeGeometry(0.0034, 0.026, 5).translate(0, 0.013, 0), V3(q.x - 0.012, q.y + 0.026, 0.009 * s), new THREE.Euler(0, 0, 0.75))); }
      add(merge(p), { col: 0xe9d9b0, alpha: 0.07, shell: true, rim: 0.7, rimPow: 2.4, spec: 0.6, sss: 0.8, size: sz(0.06), absorb: [0.12, 0.13, 0.22], phase: 0.7, edge: 0.6, fluo: 0x2a62b8, bump: [14, 3] }, 17, true, this.abd); }

    // haemocytes circulating between gut and shell
    { const l: Parameters<typeof instances>[2] = []; for (let i = 0; i < 190; i++) l.push({ p: V3(), x: [rng.next(), rng.next(), rng.range(-1, 1), rng.range(0.0032, 0.0056)] }); const m = bio({ col: 0xf4e6d8, alpha: 0.55, rim: 0.9, spec: 0.8, sss: 1, size: sz(0.01), absorb: [0.2, 0.25, 0.3], fluo: 0x5588ff, uniforms: uBeat, vertHead: 'uniform float uBeat;', vert: `float th=6.2832*(X.x+uTime*(.05+.02*X.y))+.16*uBeat; float rr=.78+.2*X.y; float yy=sin(th)*.47*rr-.03; vec3 c=vec3(cos(th)*.335*rr,yy,X.z*.13*(1.-.5*abs(sin(th)))); c.x+=.03*sin(yy*12.+X.y*9.); p=p*X.w+c;` }); const im = instances(ico(1, 1), m, l); B.add(im); parts.add(im, { internal: true, order: 30 }); }

    this.antennae(parts, S, g);
  }
  private eggs = 0; private eggC = V3();

  private antennae(parts: PartSet, S: number, g: Shared) {
    for (const s of [-1, 1]) {
      const A = new THREE.Group(); A.position.set(0.125, 0.425, 0.125 * s); this.body.add(A); const mats: THREE.Mesh[] = []; const o: BioOpts = { col: 0xe9dfc4, alpha: 0.05, shell: true, side: THREE.DoubleSide, rim: 0.75, rimPow: 2.6, rimCol: 0xe9f6ff, spec: 0.8, rough: 0.2, sss: 0.9, size: S * 0.045, absorb: [0.1, 0.1, 0.16], phase: 0.7, edge: 0.55, fluo: 0x2a62b8, bump: [22, 2.2] };
      const base = tube(spline([[0, -0.03, 0], [0.03, 0.05, 0.03 * s], [0.055, 0.13, 0.06 * s], [0.07, 0.205, 0.085 * s]], 24), (t) => 0.041 - 0.014 * t + 0.004 * Math.sin(t * 40) * (1 - t) * 0.5, 18, 'round'); mats.push(parts.mesh(A, base, o)); const rami: THREE.Group[] = [];
      const core: BioOpts = { ...o, alpha: 0.35, frag: 'float st=sin(vUv.x*90.); S.a*=.8+.3*st;' }; void core;
      for (let r = 0; r < 2; r++) {
        const R = new THREE.Group(); R.position.set(0.07, 0.205, 0.085 * s); R.rotation.set(s * (r ? 0.12 : 0.62), 0, r ? -0.62 : -0.02); A.add(R); rami.push(R); const segs = r ? [0.085, 0.075, 0.065] : [0.03, 0.08, 0.072, 0.062]; const list: THREE.BufferGeometry[] = []; const set: Parameters<typeof instances>[2] = []; let y = 0; const L = segs.reduce((a, b) => a + b, 0);
        segs.forEach((len, i) => { const r0 = 0.0185 * (1 - 0.62 * (y / L)); list.push(tube([V3(0, y, 0), V3(0, y + len * 0.12, 0), V3(0, y + len * 0.5, 0), V3(0, y + len * 0.9, 0), V3(0, y + len, 0)], (t) => r0 * (0.86 + 0.22 * Math.sin(Math.PI * t)), 14, 'round')); y += len; if (i > (r ? 0 : 0)) { const n = i === segs.length - 1 ? 3 : 1; for (let k = 0; k < n; k++) { const e = new THREE.Euler((k - (n - 1) / 2) * 0.3 * s, r * 1.3 + k, n === 1 ? -0.75 : (k - 1) * 0.34 - 0.12); set.push({ p: V3(0, y, 0), q: new THREE.Quaternion().setFromEuler(e), s: V3(0.31, 0.31 * (0.9 + 0.1 * k), 0.31), x: [this.rng.next(), r, 0, 0] }); } } });
        mats.push(parts.mesh(R, merge(list), { ...o, size: S * 0.03 }));
        const m = bio({ col: 0xe8f2f4, alpha: 0.5, open: true, side: THREE.DoubleSide, rim: 0.35, rimPow: 1.2, spec: 0.4, sss: 1, size: S * 0.02, absorb: [0.18, 0.18, 0.2], phase: 0.25, edge: 0.4, fluo: 0x2f6fd0, depthWrite: false, uniforms: { uSwing: this.swing }, vertHead: 'uniform float uSwing;', vert: 'p.z+=uSwing*.22*p.y*p.y; p.x*=1.+.35*uSwing;',
          frag: 'float w=abs(vUv.y-.5)*2.; float core=smoothstep(.16,.03,w); float jt=smoothstep(.985,1.,cos((vUv.x-.42)*44.)*.5+.5); float barb=smoothstep(.35,.95,.5+.5*sin(vUv.x*430.-w*26.))*(1.-w*.75); S.a=(core*.95+barb*.34)*(1.-.35*vUv.x)*mA.x*2.; if(uMode==6&&S.a<.25) discard; if(uMode!=0) {S.phase*=core+barb*.4; S.absorb*=core+barb*.4; S.edge*=core+barb*.4; S.rim*=core+barb*.4; S.fluo*=core+barb*.4; S.mem*=core+barb*.4;} S.rim*=.5;' });
        const im = instances(g.seta, m, set); R.add(im); parts.add(im); mats.push(im);
      }
      this.ant.push({ g: A, rami, s, mats });
    }
  }
  private swing = { value: 0 };

  override ensurePois() {
    if (this.pois.length) return; const S = this.S; const at = (x: number, y: number, z = 0) => V3(x, y, z).multiplyScalar(S);
    this.poi('gut', 'Midgut epithelium', '中肠上皮', at(-0.06, 0.06, 0.038), 0.09 * S, ['One cell layer of tall epithelium absorbs digested algae; peristalsis pushes the green boluses along.', '单层柱状上皮吸收消化的藻类；蠕动推动绿色食团前行。'], 'cell', 21);
    this.poi('heart', 'Beating heart', '心脏', at(-0.165, 0.335), 0.085 * S, ['A clear sac pumping haemolymph about 4 times a second. Its wall is striated muscle.', '透明的囊状心脏，每秒约搏动 4 次，心壁为横纹肌。'], 'sarcomere', 5.2);
    this.poi('eye', 'Compound eye', '复眼', at(0.245, 0.497), 0.06 * S, ['Two eyes fused into one, 22 ommatidia, constantly trembling on tiny muscles.', '左右愈合为一，含 22 个小眼，由微小肌肉牵动不停颤动。']);
    this.poi('brood', 'Brood pouch', '育儿囊', () => this.eggC.clone().multiplyScalar(S), 0.17 * S, ['Embryos develop here and are released as miniature adults at the next moult.', '胚胎在此发育，待下次蜕皮时以幼体形态释放。']);
    this.poi('limbs', 'Filter-feeding limbs', '滤食胸肢', at(0.2, -0.02, 0.09), 0.16 * S, ['Five pairs of legs pump water; setules one micrometre apart strain out algae and bacteria.', '五对胸肢抽吸水流，间距约 1 微米的小刚毛滤出藻类与细菌。']);
    this.poi('muscle', 'Swimming muscles', '游泳肌', at(0.01, 0.5, 0.09), 0.11 * S, ['Striated bundles drive each downstroke of the second antennae.', '横纹肌束驱动第二触角的每一次下划。'], 'sarcomere', 5.2);
    this.poi('antenna', 'Second antenna', '第二触角', (o) => { this.group.updateMatrixWorld(); const a = this.ant[1]!; o.set(0, 0.12, 0); a.rami[0]!.localToWorld(o); return this.group.worldToLocal(o); }, 0.17 * S, ['The oar: two feathered branches that turn each stroke into a hop.', '“船桨”：两条羽状分支，每划一次就跳跃一次。']);
    this.poi('claw', 'Post-abdominal claw', '尾爪', at(0.29, -0.25), 0.07 * S, ['Sweeps debris out of the food groove.', '用于清除食物沟中的杂物。']); this.poi('shell', 'Carapace', '头胸甲', at(0.3, -0.12, 0.09), 0.12 * S, ['Chitin moulded over epidermal cells, hence the polygon pattern.', '几丁质外壳复刻了表皮细胞的多边形纹理。'], 'cuticle', 30);
  }

  update(c: Ctx) {
    const dt = c.dt, f = this.free; const p = this.group.position;
    // hop cycle: quick power stroke, slow recovery, glide and sink
    this.burst -= dt; if (this.burst < -this.rng.range(0.5, 2.6)) { this.burst = this.rng.range(1.6, 5); this.target.set(this.rng.range(-0.75, 0.75) * c.pondR.x, this.rng.range(-0.45, 0.6) * c.pondR.y, this.rng.range(-0.7, 0.55) * c.pondR.z); }
    this.rate = damp(this.rate, this.burst > 0 ? 1.9 : 0.85, 2, dt); const sp = this.rate * lerp(1, 0.42, this.hold); this.ph += dt * sp; const ph = this.ph % 1; const st = ph < 0.2 ? smooth(0, 0.2, ph) : 1 - smooth(0.2, 0.95, ph);
    const pw = ph < 0.2 ? 1 : 0; this.swing.value = damp(this.swing.value, ph < 0.2 ? 1.1 : -0.35, 9, dt);
    const to = this.target.clone().sub(p); const wantYaw = Math.atan2(-to.z, to.x); let dy = (wantYaw - this.yaw) % TAU; if (dy > Math.PI) dy -= TAU; if (dy < -Math.PI) dy += TAU; this.yawV = damp(this.yawV, dy * 0.55 * f, 1.6, dt); this.yaw += this.yawV * dt;
    const drive = to.length() > 260 ? 1 : 0.35; const imp = pw * dt * 5200 * drive * f; const dir = to.normalize(); this.vel.addScaledVector(dir, imp * 0.55); this.vel.y += imp * (0.34 + 0.4 * Math.max(0, dir.y)); this.vel.y -= dt * 190 * f; this.vel.multiplyScalar(Math.exp(-3.1 * dt)); p.addScaledVector(this.vel, dt * f);
    const R = c.pondR; p.x = THREE.MathUtils.clamp(p.x, -R.x * 0.9, R.x * 0.9); p.y = THREE.MathUtils.clamp(p.y, -R.y * 0.75, R.y * 0.62); p.z = THREE.MathUtils.clamp(p.z, -R.z * 0.9, R.z * 0.72);
    this.frame.setFromEuler(new THREE.Euler(0, this.yaw, 0)); this.group.quaternion.setFromEuler(new THREE.Euler(0.05 * Math.sin(c.t * 0.7) * f, this.yaw, (0.1 * st - 0.05 + 0.05 * Math.sin(c.t * 0.9)) * (0.25 + 0.75 * f), 'YXZ'));
    // organs keep their real rhythms; hold slows them enough to study
    const slow = lerp(1, 0.55, this.hold); this.heartPh += dt * 4.1 * slow; const h = this.heartPh % 1; this.uBeat.value = h < 0.32 ? smooth(0, 0.32, h) : 1 - smooth(0.32, 0.85, h); this.uGut.value += dt * slow; this.limbU.value += dt * 21 * slow;
    this.eye.rotation.set(0.16 * Math.sin(c.t * 9.1) + 0.1 * Math.sin(c.t * 23), 0.14 * Math.sin(c.t * 7.3 + 1), 0.2 * Math.sin(c.t * 5.7)); this.abd.rotation.z = 0.05 * Math.sin(c.t * 1.1) + 0.55 * Math.pow(Math.max(0, Math.sin(c.t * 0.43 + this.yaw)), 24);
    const side = V3().copy(c.camPos); this.group.worldToLocal(side);
    for (const a of this.ant) { a.g.rotation.set(-a.s * (0.18 - 0.75 * st), a.s * 0.12 * st, 0.12 - 1.28 * st, 'XYZ'); a.rami[0]!.rotation.z = -0.02 + 0.42 * this.swing.value * 0.5; a.rami[1]!.rotation.z = -0.62 + 0.42 * this.swing.value * 0.5; const near = side.z * a.s > 0; for (const m of a.mats) m.renderOrder = near ? 60 : -6; }
  }
  private heartPh = 0;
}
