import * as THREE from 'three';
import { Compositor, type Layer } from './engine/post';
import { Director, magOf, fovOf } from './engine/director';
import { initSharedTextures, Mode } from './engine/material';
import { Governor } from './engine/governor';
import { L as T } from './ui/text';
import type { Stage } from './engine/stage';
import { Pond } from './pond/pond';
import { Drop } from './pond/drop';
import { deepStages } from './deep';
import { Hud } from './ui/hud';
import { bindInput } from './ui/input';
import { initLang, getLang, UI } from './ui/text';
import { Tour } from './tour';

const canvas = document.querySelector<HTMLCanvasElement>('#view')!; const quick = new URLSearchParams(location.search).has('test'); const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
initLang(); document.documentElement.lang = getLang(); document.title = T(UI.title);

/** The eyepiece: fills while specimens are prepared, then its iris opens on the drop. */
class Boot {
  el = document.createElement('div'); private ring!: SVGCircleElement; private sub!: HTMLElement;
  constructor() { this.el.className = 'boot'; this.el.innerHTML = `<figure><svg viewBox="0 0 132 132" aria-hidden="true"><circle class="track" cx="66" cy="66" r="58"/><circle class="prog" cx="66" cy="66" r="58" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1"/></svg><p>${T(UI.loading)}</p><small></small></figure>`; document.body.append(this.el); this.ring = this.el.querySelector('.prog')!; this.sub = this.el.querySelector('small')!; }
  step(k: number, name: string) { this.ring.setAttribute('stroke-dashoffset', String(1 - k)); this.sub.textContent = name; }
  open() { if (calm || quick) { this.el.remove(); return; } this.el.classList.add('open'); const R = Math.hypot(innerWidth, innerHeight) / 2 + 20, t0 = performance.now(); const f = (t: number) => { const k = Math.min(1, (t - t0) / 1500); const e = 1 - (1 - k) ** 3; this.el.style.setProperty('--iris', (58 + (R - 58) * e * e).toFixed(1)); if (k < 1) requestAnimationFrame(f); else this.el.remove(); }; requestAnimationFrame(f); }
  fail(m: string) { this.el.classList.add('err'); this.el.innerHTML = '<p></p>'; this.el.firstElementChild!.textContent = m; }
}
const boot = new Boot(); const breathe = () => new Promise<void>((r) => { let done = false; const go = () => { if (!done) { done = true; r(); } }; requestAnimationFrame(() => setTimeout(go, 0)); setTimeout(go, 120); });

async function start() {
  let renderer: THREE.WebGLRenderer; try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false, stencil: false, depth: false }); } catch { boot.fail(T(UI.fail)); return; }
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.toneMapping = THREE.NoToneMapping; renderer.info.autoReset = false; renderer.debug.checkShaderErrors = import.meta.env.DEV;
  // solids first and front to back so hidden fragments are rejected early; glass afterwards, back to front
  renderer.setTransparentSort((a, b) => { if (a.groupOrder !== b.groupOrder) return a.groupOrder - b.groupOrder; if (a.renderOrder !== b.renderOrder) return a.renderOrder - b.renderOrder; const sa = a.material.depthWrite, sb = b.material.depthWrite; if (sa !== sb) return sa ? -1 : 1; if (a.z !== b.z) return sa ? a.z - b.z : b.z - a.z; return a.id - b.id; });
  await breathe(); initSharedTextures(); const comp = new Compositor(renderer); const stages = new Map<string, Stage>(); const pond = new Pond(); stages.set('pond', pond); for (const s of deepStages()) stages.set(s.key, s); const drop = new Drop();
  const gov = new Governor(renderer, () => { stale = true; }); let stale = false; // resizing clears the canvas, so it waits until the next frame is about to be drawn
   function resize() { const w = innerWidth, h = innerHeight, s = gov.scale; renderer.setPixelRatio(1); renderer.setSize(Math.round(w * s), Math.round(h * s), false); comp.resize(w * s, h * s); dir?.resize(w, h); pond.viewH = comp.h; }
  let dir!: Director; const all: Stage[] = [pond, drop, ...[...stages.values()].filter((s) => s !== pond)]; const cam = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 1, 10); const t0 = performance.now(); const times: Record<string, number> = {};
  // Build every specimen and draw it once now, so later dives never wait for geometry, shaders or pipelines.
  const warm = (s: Stage) => { const fov = s === pond ? 3175 : s === drop ? 12000 : s.entryFov; const dist = fov / 1.6 / 2 / 0.2679 / s.unit; cam.position.copy(s.entry).add(new THREE.Vector3(0, 0, dist)); cam.near = dist * 0.04; cam.far = dist * 4; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); s.update(0.016, 0, fov, cam); const lay = (mode: Mode): Layer => ({ stage: s, mode, cam, fov, dist, time: 0, colorize: 0, defocus: 0 }); comp.layer(lay(s.autoMode), 0); if (s.deepMode) comp.layer(lay(s.deepMode[1]), 0); };
  resize(); for (let i = 0; i < all.length; i++) { const s = all[i]!; boot.step((0.7 * i) / all.length, T(s.title)); await breathe(); const t = performance.now(); s.ensure(); if (i === 0) dir = new Director(pond, stages, comp); renderer.setRenderTarget(comp.scene); renderer.compile(s.scene, cam); times[s.key] = Math.round(performance.now() - t); }
  // shaders have been compiling in parallel meanwhile; drawing once also creates the GPU pipelines
  for (let i = 0; i < all.length; i++) { const s = all[i]!; boot.step(0.7 + (0.3 * i) / all.length, T(s.title)); await breathe(); const t = performance.now(); warm(s); times[s.key + '_draw'] = Math.round(performance.now() - t); }
  boot.step(1, ''); dir.outer = drop; resize();
  const hud = new Hud(dir); const tour = new Tour(dir, hud); hud.onTour = () => { gov.touch(); tour.toggle(); }; hud.onSaver = (v) => { gov.saver = v; gov.reset(); };
  bindInput(canvas, dir, hud, { touch: () => gov.touch(), tour: () => tour.toggle(), stopTour: () => { tour.stop(); if (intro) endIntro(); }, pauseTime: () => { dir.timeScale = dir.timeScale > 0 ? 0 : 1; if (!dir.timeScale) hud.say(T(UI.paused), 2200); } });
  addEventListener('resize', () => gov.reset()); hud.syncMode(false);
  const hero = document.createElement('h2'); hero.className = 'hero'; const hb = document.createElement('b'), hs = document.createElement('span'); hb.textContent = T(UI.title); hs.textContent = T(UI.intro); hero.append(hb, hs); document.body.append(hero);
  let intro = !quick && !calm; const endIntro = () => { if (!intro) return; intro = false; hero.classList.remove('on'); hud.root.classList.remove('quiet'); setTimeout(() => hero.remove(), 1000); hud.say(T(UI.hintStart), 9000); if (dir.lz > 3.7) dir.flyTo(3175, 0.42); };
  if (intro) { dir.lz = dir.lzT = Math.log10(14500); hud.root.classList.add('quiet'); dir.flyTo(12400, 0.35); setTimeout(() => hero.classList.add('on'), 700); setTimeout(endIntro, 5200); } else hud.say(T(UI.hintStart), 9000);
  let last = performance.now(), paused = false; let frames = 0;
  const tick = (dt: number) => { if (stale) { stale = false; resize(); } renderer.info.reset(); tour.update(dt); dir.update(dt); dir.render(); hud.update(dt); frames++; };
  const loop = (now: number) => { requestAnimationFrame(loop); if (paused || document.hidden) { last = now; return; } gov.busy = tour.on || dir.flying; if (!gov.due(now)) return; const dt = Math.min(0.05, (now - last) / 1000); last = now; gov.begin(); tick(dt); gov.end(now); };
  requestAnimationFrame(loop); boot.open();
  Object.assign(window, { __micro: { ready: true, dir, pond, stages, comp, renderer, hud, gov, tour, Mode, magOf, fovOf, THREE, boot: { ms: Math.round(performance.now() - t0), times }, setScale: (s: number) => { gov.scale = s; resize(); }, pause: (p: boolean) => { paused = p; }, frames: () => frames, step: (n: number, dt = 1 / 60) => { for (let i = 0; i < n; i++) dir.update(dt); dir.render(); hud.update(dt); } } });
}
void start();
