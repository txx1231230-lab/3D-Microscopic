import { launch } from './harness.mjs';
const h = await launch({ url: 'about:blank' });
console.log(await h.page.evaluate(async () => {
  const g = document.createElement('canvas').getContext('webgl2'); const e = g.getExtension('WEBGL_debug_renderer_info');
  let n = 0; const t0 = performance.now(); await new Promise((r) => { const f = () => { n++; performance.now() - t0 < 1000 ? requestAnimationFrame(f) : r(); }; f(); });
  return JSON.stringify({ renderer: g.getParameter(e.UNMASKED_RENDERER_WEBGL), raf: n, timer: !!g.getExtension('EXT_disjoint_timer_query_webgl2'), float: !!g.getExtension('EXT_color_buffer_float'), samples: g.getParameter(g.MAX_SAMPLES) });
}));
await h.close();
