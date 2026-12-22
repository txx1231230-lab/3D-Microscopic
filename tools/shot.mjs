// node tools/shot.mjs '<json steps>'  steps: {eval}|{wait}|{shot}|{step}|{dbl:[x,y]}|{wheel:[x,y,dy]}|{key}
import { launch } from './harness.mjs';
const steps = JSON.parse(process.argv[2]); const opt = process.argv[3] ? JSON.parse(process.argv[3]) : {};
const h = await launch(opt);
try {
  await h.ready();
  for (const s of steps) {
    if (s.eval) { const r = await h.page.evaluate(s.eval); if (r !== undefined && r !== null) console.log('=>', typeof r === 'string' ? r : JSON.stringify(r)); }
    if (s.step) await h.page.evaluate((n) => window.__micro.step(n), s.step);
    if (s.wait) await h.wait(s.wait);
    if (s.dbl) await h.page.mouse.click(s.dbl[0], s.dbl[1], { count: 2 });
    if (s.wheel) { await h.page.mouse.move(s.wheel[0], s.wheel[1]); await h.page.mouse.wheel({ deltaY: s.wheel[2] }); }
    if (s.key) await h.page.keyboard.press(s.key);
    if (s.shot) await h.shot(s.shot);
  }
} catch (e) { console.log('ERR', e.message); }
const seen = new Set(); for (const l of h.logs) { const k = l.slice(0, 160); if (!seen.has(k)) { seen.add(k); console.log(l); } }
await Promise.race([h.close(), h.wait(3000)]); process.exit(0);
