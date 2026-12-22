import type { Director } from './engine/director';
import { Mode } from './engine/material';
import type { Hud } from './ui/hud';

type Step = [seconds: number, run: () => void];
/** A narrated descent for people who would rather watch. Any input hands control back. */
export class Tour {
  on = false; private i = 0; private t = 0; private steps: Step[];
  constructor(private d: Director, private hud: Hud) {
    const org = (k: string) => () => { d.setMode('auto'); hud.goto(k); }; const poi = (id: string) => () => { const k = d.topLevel; const p = d.poisAt(k).find((q) => q.id === id); if (p) d.dive(k, p); }; const into = () => d.next(); const fov = (f: number) => () => d.flyTo(f, 0.7); const mode = (m: Mode | 'auto') => () => d.setMode(m); const home = () => { if (d.locked) d.flyTo(d.locked.frameFov); };
    this.steps = [
      [3.5, () => { d.setMode('auto'); d.lock(null); d.flyTo(3175); }], [8, org('daphnia')], [6, poi('heart')], [6.5, into], [7, fov(0.26)], [4.5, home], [6, poi('gut')], [7, into], [5, home],
      [8, org('paramecium')], [3.5, mode(Mode.Darkfield)], [3.5, mode(Mode.Phase)], [3, mode('auto')], [5, poi('cilia')], [7, into], [8, () => d.flyTo(0.34, 0.7)],
      [7, org('rotifer')], [7, org('amoeba')], [7, org('volvox')], [5, poi('soma')], [7, into], [6, org('tardigrade')],
      [6, org('diatom')], [6, poi('valve')], [6, into], [7, () => d.flyTo(0.5, 0.7)], [6, org('bacteria')], [6, into], [5, into], [9, () => d.flyTo(0.13, 0.7)], [6, () => { d.lock(null); d.flyTo(12500, 0.8); }],
    ];
  }
  toggle() { this.on ? this.stop() : this.start(); }
  start() { this.on = true; this.i = -1; this.t = 0; this.hud.setTouring(true); }
  stop() { if (!this.on) return; this.on = false; this.hud.setTouring(false); }
  update(dt: number) { if (!this.on) return; this.t -= dt; if (this.d.nodes.length) this.d.orbit(0.35, 0); if (this.t > 0) return; this.i = (this.i + 1) % this.steps.length; const s = this.steps[this.i]!; this.t = s[0]; s[1](); }
}
