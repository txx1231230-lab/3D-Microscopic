import type * as THREE from 'three';
/**
 * Keeps the machine cool: caps the frame rate, drops to 30 fps when nobody is touching the controls,
 * and trades resolution against measured GPU time instead of running flat out.
 */
export class Governor {
  scale = 1; gpuMs = 0; fps = 60; saver = false; lastInput = performance.now(); busy = false; private ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null; private gl: WebGL2RenderingContext; private q: WebGLQuery | null = null; private waiting: WebGLQuery | null = null; private n = 0; private late = 0; private seen = 0; private hold = 0; private next = 0; private lastT = 0;
  constructor(r: THREE.WebGLRenderer, private onScale: () => void) { this.gl = r.getContext() as WebGL2RenderingContext; this.ext = this.gl.getExtension('EXT_disjoint_timer_query_webgl2') as never; this.scale = this.cap(); }
  /** At most 1.15 samples per CSS pixel edge on plain screens, 1.5 on dense ones, within a 3.2 megapixel budget. */
  cap() { const c = devicePixelRatio > 1.3 ? 1.5 : 1.15; const k = Math.min(c, Math.sqrt(3.2e6 / Math.max(1, innerWidth * innerHeight))); return this.saver ? k * 0.8 : k; }
  touch() { this.lastInput = performance.now(); }
  /** True when a frame should be drawn at this animation tick. */
  due(now: number) { const idle = now - this.lastInput > 25000 && !this.busy; this.fps = this.saver || idle || !document.hasFocus() ? 30 : 60; const step = 1000 / this.fps; if (now < this.next - 3) return false; this.next = Math.max(this.next + step, now + step * 0.5); return true; }
  begin() { if (!this.ext || this.waiting || this.n++ % 6) return; this.q = this.gl.createQuery(); if (this.q) this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, this.q); }
  end(now: number) {
    if (this.q && this.ext) { this.gl.endQuery(this.ext.TIME_ELAPSED_EXT); this.waiting = this.q; this.q = null; }
    else if (this.waiting && this.ext) { if (this.gl.getQueryParameter(this.waiting, this.gl.QUERY_RESULT_AVAILABLE)) { if (!this.gl.getParameter(this.ext.GPU_DISJOINT_EXT)) { const ms = this.gl.getQueryParameter(this.waiting, this.gl.QUERY_RESULT) / 1e6; this.gpuMs = this.gpuMs ? this.gpuMs * 0.85 + ms * 0.15 : ms; } this.gl.deleteQuery(this.waiting); this.waiting = null; } }
    const dt = now - this.lastT; this.lastT = now; if (dt > 0 && dt < 400) { this.seen++; if (dt > (1000 / this.fps) * 1.55) this.late++; }
    if (this.seen >= 90) { const miss = this.late / this.seen; this.seen = this.late = 0; if (this.hold > 0) { this.hold--; return; } const cap = this.cap(); let s = this.scale; if ((miss > 0.18 && (!this.gpuMs || this.gpuMs > 11)) || this.gpuMs > 15) s *= 0.86; /* late frames with an idle GPU are loading hitches, not pixels */ else if (this.gpuMs > 11 && s > 1) s = Math.max(1, s * 0.93); /* to run cooler, give up only the pixels beyond native */ else if (miss < 0.03 && this.gpuMs < (s < 0.99 ? 12 : 8) && s < cap * 0.99) s = s < 0.99 ? Math.min(1, s * 1.08) : s * 1.08; s = Math.min(cap, Math.max(0.6, s)); if (Math.abs(s - this.scale) > 0.03) { this.hold = s > this.scale ? 0 : 3; this.scale = s; this.onScale(); } }
  }
  reset() { this.scale = this.cap(); this.hold = 2; this.onScale(); }
}
