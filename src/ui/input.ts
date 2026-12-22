import type { Director } from '../engine/director';
import type { Hud } from './hud';
import { clamp } from '../engine/core';
import { L, MODES, UI } from './text';

export interface InputHooks { touch(): void; tour(): void; stopTour(): void; pauseTime(): void }
/** Pointer, wheel, touch and keyboard. One finger or left drag turns, two fingers or right drag slide, wheel and pinch zoom. */
export function bindInput(cv: HTMLCanvasElement, d: Director, hud: Hud, hk: InputHooks) {
  const pts = new Map<number, { x: number; y: number }>(); let moved = 0, pan = false, pinch = 0, tapT = 0, tapX = 0, tapY = 0, wheelT = 0, hovT = 0, followed = 0, emptyT = 0; const nx = (x: number) => (x / innerWidth) * 2 - 1, ny = (y: number) => 1 - (y / innerHeight) * 2;
  const act = () => { hk.touch(); hk.stopTour(); };
  const dive = (x: number, y: number) => { const h = d.doubleClick(x, y); if (h) { hud.setHover(null); hud.hush(); if (h.kind === 'organism' && followed++ === 0) hud.say(L(UI.hintDeep), 7000); } else if (d.outerK > 0.2) d.flyTo(3175); else if (d.topLevel === 0) hud.say(L(UI.hintEmpty)); };
  /** Zooming past the open water picks up whatever creature is under the pointer. */
  const zoom = (dec: number, x: number, y: number, start: boolean) => {
    if (dec < 0 && d.outerK === 0 && !d.locked) { const h = d.pick(x, y); if (h?.organism && 10 ** d.lzT < h.organism.frameFov * 1.5) { d.lock(h.organism, false); hud.setHover(null); } else if (!h && d.lzT + dec < Math.log10(d.minFov()) && performance.now() - emptyT > 6000) { emptyT = performance.now(); hud.say(L(UI.hintEmpty)); } }
    else if (dec < 0 && start && d.locked && d.mix === 0) { const h = d.pick(x, y); if (h?.poi && h.poi !== d.top.poi && d.fov > h.poi.r * 2.4 && d.fov > d.top.at * 1.9) d.route(h.level, h.poi); }
    if (dec > 0 && d.locked && d.topLevel === 0 && 10 ** d.lzT > clamp(d.locked.frameFov * 2.6, 900, 3300)) d.lock(null, false);
    if (dec < 0 && d.locked && d.lzT + dec < Math.log10(d.minFov())) { const p = d.carryOn(); if (p) hud.say(L(UI.onward) + ' ' + L(p.name), 3200); }
    d.zoomAt(dec, nx(x), ny(y));
  };
  // the canvas shows a focus ring only for people who arrive by keyboard
  addEventListener('keydown', (e) => { if (e.key === 'Tab') document.documentElement.classList.add('tabbing'); }, true); addEventListener('pointerdown', () => document.documentElement.classList.remove('tabbing'), true);
  cv.addEventListener('pointerdown', (e) => { act(); cv.focus({ preventScroll: true }); if (hud.helpOpen) hud.toggleHelp(false); cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = 0; pan = e.button === 2 || e.shiftKey; pinch = 0; d.dragging = true; });
  cv.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId); if (!p) { const now = performance.now(); if (now - hovT > 70 && e.pointerType === 'mouse') { hovT = now; hk.touch(); const h = d.outerK > 0 || d.flying ? null : d.pick(e.clientX, e.clientY); const o = h?.organism && h.organism !== d.locked ? h.organism : null; hud.setHover(o, e.clientX, e.clientY, followed < 2); cv.classList.toggle('aim', !!h && (h.kind === 'poi' || !!o)); } return; }
    hk.touch(); const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (pts.size >= 2) { const a = [...pts.values()]; const before = Math.hypot(a[0]!.x - a[1]!.x, a[0]!.y - a[1]!.y); const cx = (a[0]!.x + a[1]!.x) / 2, cy = (a[0]!.y + a[1]!.y) / 2; p.x = e.clientX; p.y = e.clientY; const after = Math.hypot(a[0]!.x - a[1]!.x, a[0]!.y - a[1]!.y); if (before > 10) zoom(-Math.log10(after / before) * 1.25, cx, cy, pinch++ === 0); d.pan(dx / 2, dy / 2); moved = 99; return; }
    moved += Math.abs(dx) + Math.abs(dy); p.x = e.clientX; p.y = e.clientY; if (moved > 4) { cv.classList.add('held'); hud.setHover(null); if (pan) d.pan(dx, dy); else d.orbit(dx, dy); }
  });
  const up = (e: PointerEvent) => { if (!pts.delete(e.pointerId)) return; if (!pts.size) { d.dragging = false; cv.classList.remove('held'); } if (e.type === 'pointerup' && e.pointerType !== 'mouse' && moved < 9) { const n = performance.now(); if (n - tapT < 340 && Math.hypot(e.clientX - tapX, e.clientY - tapY) < 34) { tapT = 0; dive(e.clientX, e.clientY); } else { tapT = n; tapX = e.clientX; tapY = e.clientY; } } };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('pointerleave', () => { if (!pts.size) hud.setHover(null); });
  cv.addEventListener('dblclick', (e) => { act(); dive(e.clientX, e.clientY); }); cv.addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('wheel', (e) => { if ((e.target as HTMLElement).closest?.('.help')) return; e.preventDefault(); act(); const now = performance.now(); const start = now - wheelT > 260; wheelT = now; const u = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1; const k = e.ctrlKey ? 0.0085 : 0.0014; zoom(clamp(e.deltaY * u * k, -0.42, 0.42), e.clientX, e.clientY, start); }, { passive: false });
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return; const inUi = (e.target as HTMLElement).closest?.('button,input'); const k = e.key; if (inUi && (k === 'Enter' || k === ' ')) return; let used = true;
    if (k >= '0' && k <= '8' && k.length === 1) { hk.touch(); d.setMode(MODES[Number(k)]!.m); return; }
    switch (k) {
      case 'Escape': if (hud.helpOpen) hud.toggleHelp(false); else { act(); d.back(); } break; case 'Backspace': act(); d.back(); break; case 'Enter': act(); if (d.outerK > 0.2) d.flyTo(3175); else if (d.locked) d.next(); else hud.goto('daphnia'); break;
      case '+': case '=': act(); zoom(-0.14, innerWidth / 2, innerHeight / 2, false); break; case '-': case '_': act(); zoom(0.14, innerWidth / 2, innerHeight / 2, false); break; case 'ArrowLeft': act(); d.orbit(-34, 0); break; case 'ArrowRight': act(); d.orbit(34, 0); break; case 'ArrowUp': act(); d.orbit(0, -26); break; case 'ArrowDown': act(); d.orbit(0, 26); break;
      case 'l': case 'L': hud.toggleLabels(); break; case 'c': case 'C': hud.toggleColour(); break; case 'h': case 'H': hud.toggleHidden(); break; case 't': case 'T': hk.touch(); hk.tour(); break; case '?': hud.toggleHelp(); break; case ' ': hk.touch(); hk.pauseTime(); break; default: used = false;
    }
    if (used) e.preventDefault();
  });
}
