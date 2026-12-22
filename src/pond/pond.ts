import * as THREE from 'three';
import { Stage, tx, LOOK } from '../engine/stage';
import type { Ctx, Organism } from './organism';
import type { PondLike } from '../engine/director';
import { Rng, V3, clamp } from '../engine/core';
import { Daphnia } from './daphnia';
import { Paramecium } from './paramecium';
import { Diatom, type DiatomKind } from './diatom';
import { Euglena } from './euglena';
import { Amoeba } from './amoeba';
import { Rotifer } from './rotifer';
import { Tardigrade } from './tardigrade';
import { Volvox } from './volvox';
import { Spirogyra } from './spirogyra';
import { Bacteria } from './bacteria';
import { Floc } from './floc';
import { motes } from './motes';
import { shared, isProjection } from '../engine/material';

export class Pond extends Stage implements PondLike {
  key = 'pond'; title = tx('Pond drop', '池水一滴'); note = tx('', ''); organisms: Organism[] = []; bounds = V3(2300, 1150, 1100); private rng = new Rng(20260); private ctx!: Ctx; private motes: ReturnType<typeof motes>[] = []; private locked: Organism | null = null; viewH = 1000;
  private solid: Organism[] = []; private swim: Organism[] = []; private food: Organism[] = []; private graze = new Map<Organism, number>();
  constructor() { super(); this.minFov = 40; this.look = { ...LOOK, bgA: 0x052730, bgB: 0x010508, key: 0xffedcc, keyI: 1.2, rim: 0x86dcff, rimI: 1, ambHi: 0x4d8590, ambLo: 0x0b1a1c, ambI: 0.75, ring: 0xc4ecff, ringI: 1, fog: 0x052028, fogStart: 0.55, fogDensity: 0.85, aperture: 0.042, exposure: 1, bloom: 1, caustic: 0.9, slab: 0.12, backdrop: 0 }; }
  build() {
    const r = this.rng, P = this.parts; const add = <T extends Organism>(o: T, x: number, y: number, z: number): T => { o.group.position.set(x, y, z); this.scene.add(o.group); this.organisms.push(o); return o; }; const at = (s: number) => new Rng(s);
    add(new Daphnia(at(5), P, 1200, 13), 640, 120, -380);
    for (let i = 0; i < 8; i++) add(new Paramecium(at(100 + i), P, r.range(0.85, 1.1)), r.range(-1700, 1700), r.range(-700, 700), r.range(-500, 600));
    // the bottom left holds a settled floc: grazing ground for the tardigrade and an anchor for rotifers
    const floc = add(new Floc(at(31), P, 540, 170, 380, true), -1010, -760, 40); const tar = add(new Tardigrade(at(8), P, 1), -1010, -560, 80); tar.home.copy(floc.group.position); tar.range = 230; tar.height = (x, z) => floc.top(x, z);
    const rot = (s: number, k: number, p: THREE.Vector3, d: THREE.Vector3) => add(new Rotifer(at(s), P, k), 0, 0, 0).attach(p, d); rot(61, 1, V3(-560, -700, 180), V3(0.5, 1, 0.1)); rot(62, 0.86, V3(-1440, -690, 120), V3(-0.42, 1, 0.22)); 
    add(new Amoeba(at(12), P, 1), 760, -700, 330).tilt = [0.42, -0.12];
    add(new Volvox(at(21), P, 1, 1500, 8), -960, 470, -160); add(new Volvox(at(22), P, 0.74, 1200, 6), 30, 640, -620); add(new Volvox(at(23), P, 0.52, 900, 5), 1480, 700, -420);
    const f = (s: number, k: number, ...p: number[][]) => add(new Spirogyra(at(s), P, p.map(([x, y, z]) => V3(x, y, z)), k), 0, 0, 0); f(41, 1.05, [-2300, -260, -560], [-1300, -40, -640], [-300, -190, -700], [700, -430, -620], [1700, -380, -540], [2400, -540, -480]); f(42, 0.9, [-2300, 60, -760], [-1100, -230, -800], [100, 120, -860], [1200, 80, -760], [2400, 330, -700]); const f3 = f(43, 1.15, [1240, -1150, 160], [1370, -640, 60], [1560, -160, -40], [1520, 360, -130], [1700, 900, -240]); rot(63, 0.92, f3.cells[Math.floor(f3.cells.length * 0.42)]!.clone().add(V3(-26, 0, 8)), V3(-1, 0.18, 0.35));
    for (let i = 0; i < 9; i++) add(new Euglena(at(500 + i), P, r.range(0.85, 1.2)), r.range(-1500, 1500), r.range(-600, 700), r.range(-350, 520));
    const kinds: DiatomKind[] = ['pinnularia', 'cyclotella', 'navicula', 'asterionella', 'cymbella', 'synedra', 'fragilaria', 'gomphonema']; for (let i = 0; i < 24; i++) add(new Diatom(at(300 + i), P, kinds[i % kinds.length]!), r.range(-1800, 1800), r.range(-900, 900), r.range(-800, 800));
    add(new Bacteria(at(71), P), -420, -330, 260); add(new Bacteria(at(72), P), 420, 380, 180); add(new Bacteria(at(73), P), -1250, -40, 240); add(new Bacteria(at(74), P), 1120, -180, 300);
    add(new Floc(at(33), P, 92, 62, 74, false, 0.32), 240, -470, 160); add(new Floc(at(34), P, 70, 48, 60, false, 0.26), -500, 260, 300); add(new Floc(at(35), P, 110, 70, 90, false, 0.34), 1250, 330, -160);
    const k = (...n: string[]) => this.organisms.filter((o) => n.includes(o.kind)); this.solid = k('daphnia', 'volvox', 'amoeba', 'tardigrade'); this.swim = k('paramecium', 'euglena', 'volvox'); this.food = [...k('bacteria'), ...this.organisms.filter((o) => o instanceof Floc && !o.fixed)];
    const det = [0xbfae82, 0x9fb07a, 0xd9cfae, 0x86a08c, 0xc49a5a]; this.motes.push(motes(this.scene, P, r, { n: 2600, box: 5600, r: [2, 11], brown: 14, drift: 5, colors: det, fov: [9000, 500] }), motes(this.scene, P, r, { n: 2600, box: 1500, r: [0.7, 3.2], brown: 9, drift: 2.4, colors: [...det, 0xe8f2ea], fov: [3200, 90] }), motes(this.scene, P, r, { n: 2200, box: 320, r: [0.18, 0.8], brown: 5, drift: 0.8, colors: [...det, 0xe8f2ea], fov: [650, 8] }));
    this.ctx = { dt: 0, t: 0, pondR: this.bounds, parts: P, organisms: this.organisms, camPos: V3(), rng: r, fov: 3000 };
  }
  setLocked(o: Organism | null, hold: number) { if (this.locked && this.locked !== o) this.locked.hold = 0; this.locked = o; if (o) o.hold = hold; }
  /** Steering shared by the swimmers: back off from large bodies, linger where bacteria are thick. */
  private social(dt: number) {
    const d = V3(); for (const s of this.swim) { if (s.captured || s.hold > 0.5) continue; const p = s.group.position; for (const b of this.solid) { if (b === s) continue; d.copy(p).sub(b.group.position); const lim = b.size * 0.46 + s.size * 0.5; const l = d.length(); if (l > lim) continue; d.divideScalar(l + 1e-3); const k = 1 - l / lim; s.heading.addScaledVector(d, dt * 7 * (0.35 + k)).normalize(); if (s.kind === 'paramecium' && s.heading.dot(d) < -0.2 && k > 0.02 && k < 0.3) (s as Paramecium).startle(); if (b.kind !== 'amoeba') p.addScaledVector(d, dt * 160 * k); }
      if (s.kind === 'paramecium') { let g = this.graze.get(s) ?? -this.rng.range(2, 14); let near: Organism | null = null, nd = 700; for (const o of this.food) { const q = o.group.position.distanceTo(p); if (q < nd) { nd = q; near = o; } } if (near) { d.copy(near.group.position).sub(p).normalize(); if (g > 0) { s.heading.addScaledVector(d, dt * 1.6).normalize(); (s as Paramecium).pace = nd < near.size * 0.5 + 120 ? 0.16 : 1; if (nd > near.size * 0.5 + 120) g += dt * 0.7; } else (s as Paramecium).pace = 1; } else (s as Paramecium).pace = 1; g -= dt; if (g < -16) g = this.rng.range(5, 10); this.graze.set(s, g); } }
  }
  override update(dt: number, t: number, fov: number, cam: THREE.PerspectiveCamera) {
    const c = this.ctx; c.dt = dt; c.t = t; c.fov = fov; c.camPos.copy(cam.position); this.social(dt); for (const o of this.organisms) o.update(c);
    // painter's order between bodies: whole organisms sort as units so organs never leak across neighbours
    const f = V3(0, 0, -1).applyQuaternion(cam.quaternion); const tmp = V3(); const s = this.organisms.map((o) => { const far = o.reach > 1e4; tmp.copy(o.group.position); if (far) { tmp.copy(o === this.locked ? o.center : (o as Spirogyra).cells[(o as Spirogyra).cells.length >> 1]!); } return [tmp.sub(cam.position).dot(f), o] as const; }).sort((a, b) => b[0] - a[0]); const ty = Math.tan((cam.fov * Math.PI) / 360), tx_ = ty * cam.aspect, rt = V3(1, 0, 0).applyQuaternion(cam.quaternion), uu = V3(0, 1, 0).applyQuaternion(cam.quaternion); const H = shared.uPx.value > 0 ? this.viewH : 1000;
    s.forEach(([d, o], i) => { o.setOrder(i + 1); const vis = o.kind === 'bacteria' ? o.group.visible : true; let on = true; if (o.reach < 1e4) { const R = Math.max(o.size * 0.62, o.reach); tmp.copy(o.group.position).sub(cam.position); const z = Math.max(d, 1); on = d > -R && Math.abs(tmp.dot(rt)) < tx_ * z + R * 1.15 && Math.abs(tmp.dot(uu)) < ty * z + R * 1.15; if (on) o.lod(o === this.locked ? Math.max(o.size, 1) * H / (fov / 1.6) : (o.size * H) / (2 * ty * Math.max(z - R * 0.4, R * 0.25))); } else if (on) o.lod((o.size * H) / (2 * ty * Math.max(Math.abs(o === this.locked ? d : fov / 3.2 / ty), 1))); o.group.visible = vis && on; });
    const L = this.locked; const lp = L ? (L.reach > 1e4 ? L.center.clone() : L.group.position.clone()) : null; const ld = lp ? lp.clone().sub(cam.position).dot(f) : 0;
    const through = this.parts.mode !== -1 && isProjection(this.parts.mode); // transmitted light has no occlusion, so neighbours would veil the specimen
    // Neighbours give way to the specimen being studied: whatever hangs in front of it clears completely, whatever shows through it from behind clears as the view closes in.
    if (!L || !lp || L.hold <= 0.05) for (const o of this.organisms) { o.fade(1, dt); if (o.faded) o.group.visible = false; }
    else {
      const frame = Math.min(1, fov / L.frameFov), near = ld - L.size * 0.2 * frame, behind = 0.6 + 0.4 * clamp((0.9 - frame) / 0.4), body = Math.min(L.size * 0.5, fov * 0.6);
      const dive = clamp((0.9 - frame) / 0.4), resident = L.kind === 'tardigrade' || L.kind === 'rotifer'; // these two live on the debris, so it stays under them
      const cover = (q: THREE.Vector3, size: number, reach: number, cell: boolean, back: number) => {
        tmp.copy(q).sub(cam.position); const z = tmp.dot(f); if (z < -reach) return 0; const lat = Math.sqrt(Math.max(0, tmp.lengthSq() - z * z)), k = Math.max(0, z / ld);
        if (through) return ((cell || Math.abs(z - ld) > L.size * 0.25) && lat < fov * 0.6 * Math.max(0.2, k) + reach) || (back > 0 && lat < body * k + size * 0.5) ? 1 : 0;
        if ((cell ? z > 0 && z < ld + L.size * 0.15 : z + size * 0.1 < near) && lat < fov * 0.55 * k + reach) return 1;
        return z > near && z < ld + L.size * 3 && lat < body * k + size * 0.5 ? back : 0;
      };
      for (const o of this.organisms) {
        let c = 0;
        if (o !== L && !o.captured) { if (o.reach > 1e4) { for (const q of (o as Spirogyra).cells) { c = Math.max(c, cover(q, 130, 130, true, behind)); if (c === 1) break; } } else c = cover(o.group.position, o.size, Math.max(o.size, o.reach), false, o.kind === 'bacteria' ? 0 : o.kind === 'detritus' ? (resident ? 0 : dive) : behind); }
        o.fade(1 - c * Math.min(1, L.hold * 1.03), dt); if (o.faded) o.group.visible = false;
      }
    }
    const focus = cam.position.clone().addScaledVector(f, (fov / 1.6 / 2) / 0.2679); for (const m of this.motes) m.update(focus, fov);
  }
}
