import '@fontsource-variable/instrument-sans/standard.css';
import '@fontsource-variable/instrument-sans/standard-italic.css';
import './hud.css';
import { magOf, type Director } from '../engine/director';
import { Mode } from '../engine/material';
import type { Poi, Stage } from '../engine/stage';
import type { Organism } from '../pond/organism';
import { clamp, damp, smooth, V3 } from '../engine/core';
import { fmtLen, fmtMag, getLang, KEYS, KEYS_ZH, L, MODES, setLang, UI } from './text';
import { modeIcon } from './icons';

type El = HTMLElement; const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '', parent?: Element) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; parent?.append(e); return e; };
const btn = (cls: string, text: string, parent: Element, on: () => void) => { const b = el('button', cls, text, parent); b.type = 'button'; b.addEventListener('click', on); return b; };
const SVG = 'http://www.w3.org/2000/svg'; const svg = (tag: string, parent: Element, cls = '') => { const e = document.createElementNS(SVG, tag); if (cls) e.setAttribute('class', cls); parent.append(e); return e; };
interface Label { poi: Poi; box: HTMLButtonElement; line: SVGElement; dot: SVGElement; side: number; x: number; y: number; a: number; live: boolean }
interface Station { fov: number; name: string }

export class Hud {
  root: El; labelsOn = innerWidth > 760 && innerHeight > 560; // on a phone the names would cover the specimen, so they start hidden
  hidden = false; ready = false; onTour: () => void = () => {}; onSaver: (v: boolean) => void = () => {}; touring = false;
  private top_!: El; private title!: El; private latin!: El; private note!: El; private crumbs!: El; private list!: El; private listHead!: El; private listWrap!: El; private actions!: El; private bLabels!: El; private bLang!: El; private bTour!: El; private bHelp!: El; private modes!: El; private modeBtns: HTMLButtonElement[] = []; private modeName!: El; private modeHow!: El; private colour!: HTMLButtonElement; private bar!: El; private barLine!: El; private barText!: El; private rule!: HTMLCanvasElement; private mag!: El; private wide!: El; private stationsEl!: El; private stations: { s: Station; b: HTMLButtonElement }[] = []; private svg!: SVGElement; private labelBox!: El; private labels: Label[] = []; private ring!: SVGElement; private tip!: El; private hint!: El; private help!: El; private ground = ''; private drumZ = 99; private panelKey = ''; private howT = 0; private hintT = 0; private hover: Organism | null = null; private live!: El; private v = V3(); private ruleH = 0;
  constructor(private dir: Director) { this.root = el('div', 'hud'); document.body.append(this.root); this.build(); dir.onMode = () => this.syncMode(true); dir.onLock = () => this.hush(); addEventListener('resize', () => { this.drumZ = 99; }); }

  private build() {
    const r = this.root; r.replaceChildren(); this.modeBtns = []; this.labels = []; this.stations = []; this.drumZ = 99; this.panelKey = '';
    this.svg = svg('svg', r, 'leaders') as SVGElement; this.svg.setAttribute('aria-hidden', 'true'); this.ring = svg('circle', this.svg, 'ring'); this.labelBox = el('div', 'labels', '', r);
    const p = (this.top_ = el('section', 'panel', '', r)); this.crumbs = el('nav', 'crumbs', '', p); this.title = el('h1', '', '', p); this.latin = el('p', 'latin', '', p); this.note = el('p', 'note', '', p); this.listWrap = el('div', 'list', '', p); this.listHead = el('h2', '', '', this.listWrap); this.list = el('ul', '', '', this.listWrap);
    const a = (this.actions = el('div', 'actions', '', r)); this.bTour = btn('act', L(UI.tour), a, () => this.onTour()); this.bLabels = btn('act', L(UI.labels), a, () => this.toggleLabels()); this.bLang = btn('act', L(UI.lang), a, () => { setLang(getLang() === 'en' ? 'zh' : 'en'); document.documentElement.lang = getLang(); this.build(); this.syncMode(false); }); this.bLang.setAttribute('aria-label', L(UI.langLabel)); this.bHelp = btn('act', L(UI.help), a, () => this.toggleHelp());
    const d = el('div', 'drum', '', r); this.rule = el('canvas', '', '', d); el('div', 'grip', '', d); this.stationsEl = el('div', 'stations', '', d); const ro = el('div', 'readout', '', d); this.mag = el('output', 'mag', '', ro); this.mag.setAttribute('aria-label', L(UI.ruler)); this.wide = el('span', 'wide', '', ro); this.dragDrum(d);
    const b = (this.bar = el('div', 'scalebar', '', r)); this.barText = el('span', '', '', b); this.barLine = el('i', '', '', b);
    const m = (this.modes = el('div', 'modes', '', r)); const cap = el('div', 'caption', '', m); this.modeName = el('strong', '', '', cap); this.modeHow = el('span', '', '', cap); const row = el('div', 'row', '', m); row.setAttribute('role', 'group'); row.setAttribute('aria-label', L(UI.modes));
    MODES.forEach((q, i) => { const e = btn('mode', '', row, () => this.dir.setMode(q.m)); e.innerHTML = modeIcon(q.m); e.setAttribute('aria-label', L(q.name)); e.title = L(q.name) + '  ' + i; if (i === 1 || i === 7) e.classList.add('gap'); this.modeBtns.push(e); e.addEventListener('pointerenter', () => this.caption(i)); e.addEventListener('pointerleave', () => this.syncMode(false)); e.addEventListener('focus', () => this.caption(i)); });
    this.colour = btn('colour', L(UI.colour), row, () => this.toggleColour());
    this.tip = el('div', 'tip', '', r); this.hint = el('p', 'hint', '', r); this.live = el('p', 'sr', '', r); this.live.setAttribute('aria-live', 'polite');
    const h = (this.help = el('div', 'help', '', r)); h.hidden = true; h.setAttribute('role', 'dialog'); h.setAttribute('aria-label', L(UI.help)); el('h2', '', L(UI.help), h); const dl = el('dl', '', '', h); for (const [k, t] of KEYS) { el('dt', '', getLang() === 'zh' ? KEYS_ZH[k] ?? k : k, dl); el('dd', '', L(t), dl); } const lb = el('label', 'saver', '', h); const cb = el('input', '', '', lb); cb.type = 'checkbox'; cb.checked = this.saver; cb.addEventListener('change', () => { this.saver = cb.checked; this.onSaver(cb.checked); }); lb.append(' ' + L(UI.saver)); btn('act', L(UI.close), h, () => this.toggleHelp(false));
    this.syncButtons();
  }
  private saver = false;
  private syncButtons() { this.bLabels.setAttribute('aria-pressed', String(this.labelsOn)); this.bTour.setAttribute('aria-pressed', String(this.touring)); this.bTour.textContent = L(this.touring ? UI.tourStop : UI.tour); this.root.classList.toggle('nolabels', !this.labelsOn); }
  setTouring(v: boolean) { this.touring = v; this.syncButtons(); }
  toggleLabels() { this.labelsOn = !this.labelsOn; this.syncButtons(); }
  toggleHelp(v = this.help.hidden) { this.help.hidden = !v; this.bHelp.setAttribute('aria-expanded', String(v)); if (v) (this.help.querySelector('input') as El).focus({ preventScroll: true }); else this.bHelp.focus({ preventScroll: true }); }
  get helpOpen() { return !this.help.hidden; }
  toggleHidden() { this.hidden = !this.hidden; this.root.classList.toggle('off', this.hidden); if (this.hidden) this.say(L(UI.hideHint), 2600); }
  toggleColour() { const d = this.dir; const on = d.colorizeAuto ? d.top.stage.colorize : d.colorize; d.colorizeAuto = false; d.colorizeTo = on > 0.5 ? 0 : 1; this.syncMode(false); }
  hush() { this.hintT = 1; }
  say(t: string, ms = 5200) { this.hint.textContent = t; this.hint.classList.add('on'); this.hintT = performance.now() + ms; }
  private caption(i: number) { const q = MODES[i]!; this.modeName.textContent = L(q.name); this.modeHow.textContent = L(q.how); this.modes.classList.add('tell'); this.howT = performance.now() + 5200; }
  syncMode(tell: boolean) { const d = this.dir; const shown = d.auto ? 'auto' : d.mode; const i = MODES.findIndex((q) => q.m === shown); this.modeBtns.forEach((b, k) => { b.setAttribute('aria-pressed', String(k === i)); b.classList.toggle('via', d.auto && MODES[k]!.m === d.mode); }); const cur = MODES.findIndex((q) => q.m === d.mode); if (tell) this.caption(cur); else { const q = MODES[cur]!; this.modeName.textContent = L(q.name); this.modeHow.textContent = L(q.how); if (performance.now() > this.howT) this.modes.classList.remove('tell'); }
    const em = d.mode >= Mode.SEM; this.colour.hidden = !em; this.colour.setAttribute('aria-pressed', String((d.colorizeAuto ? d.top.stage.colorize : d.colorizeTo) > 0.5)); this.bar.classList.toggle('dots', em); this.setGround(); }
  private setGround() { const m = this.dir.mode; const g = m === Mode.Brightfield || m === Mode.Phase || m === Mode.DIC || m === Mode.TEM ? 'light' : 'dark'; if (g !== this.ground) { this.ground = g; document.documentElement.dataset.ground = g; this.drumZ = 99; } }

  // ---- specimen panel
  private panel() {
    const d = this.dir, k = d.topLevel, o = d.locked, out = d.outerK > 0.5; const key = [k, d.top.stage.title.en, o?.name.en, out, d.top.poi?.id, getLang(), d.nodes.length].join('|') + (o ? d.pond.organisms.indexOf(o) : ''); if (key === this.panelKey) return; this.panelKey = key;
    const st = d.top.stage; const deep = k > 0; this.crumbs.replaceChildren(); const crumb = (t: string, f: () => void) => btn('', t, this.crumbs, f);
    if (o) { crumb(L(UI.title), () => { d.lock(null); d.flyTo(3175); }); if (deep) crumb(L(o.name), () => d.flyTo(o.frameFov)); for (let i = 1; i < k; i++) { const s = d.nodes[i]!.stage; crumb(L(s.title), () => d.flyTo(s.entryFov * 0.8)); } }
    this.title.textContent = L(deep ? st.title : o ? o.name : UI.title); this.latin.textContent = o && !deep ? o.latin + (getLang() === 'zh' ? '，' : ', ') + fmtLen(o.realSize, 2) + ' ' + L(UI.size) : ''; this.latin.hidden = !this.latin.textContent; this.note.textContent = L(deep ? st.note : o ? o.note : out ? UI.dropNote : UI.pondNote); this.live.textContent = this.title.textContent + '. ' + this.note.textContent;
    this.list.replaceChildren(); this.listHead.textContent = L(o ? UI.closer : UI.inDrop);
    if (o) { for (const p of d.poisAt(k)) { const li = el('li', '', '', this.list); const b = btn('item', '', li, () => d.dive(k, p)); el('span', '', L(p.name), b); el('small', '', fmtMag(magOf(p.r * 3.4)) + '×', b); if (p === d.top.poi) b.setAttribute('aria-current', 'true'); if (p.note) b.title = L(p.note); } }
    else { const seen = new Map<string, Organism>(); for (const q of d.pond.organisms) if (q.kind !== 'detritus' && !seen.has(q.kind)) seen.set(q.kind, q); const items = [...seen.values()].sort((a, b) => b.realSize - a.realSize); for (const q of items) { const li = el('li', '', '', this.list); const b = btn('item', '', li, () => this.goto(q.kind)); el('span', '', L(q.kind === 'diatom' ? { en: 'Diatoms', zh: '硅藻' } : q.name), b); const g = el('i', 'len', '', b); g.style.width = (6 + 58 * clamp((Math.log10(q.realSize) - 0.3) / 2.8)).toFixed(0) + 'px'; el('small', '', fmtLen(q.realSize, 2), b); } }
    this.root.classList.toggle('has-list', this.list.childElementCount > 0); this.route();
  }
  /** Flies to the nearest member of a species. */
  goto(kind: string) { const d = this.dir; let best: Organism | null = null, bd = 1e9; const f = d.cams[0].position; for (const o of d.pond.organisms) if (o.kind === kind && o !== d.locked && !o.captured) { const q = o.group.position.distanceTo(f) + Math.abs(o.group.position.x) * 0.2; if (q < bd) { bd = q; best = o; } } if (best) d.lock(best); }

  // ---- magnification drum
  private route() {
    const d = this.dir; const s: Station[] = [{ fov: 12500, name: L(UI.title) }]; if (d.locked) { s.push({ fov: d.locked.frameFov, name: L(d.locked.name) }); for (let i = 1; i < d.nodes.length; i++) s.push({ fov: d.nodes[i]!.stage.entryFov * 0.92, name: L(d.nodes[i]!.stage.title) }); const n = d.nodes[d.nodes.length - 1]!; const e = n.poi; if (e && !e.child) { const f = Math.max(e.r * 3.4, d.minFov()); if (f < s[s.length - 1]!.fov * 0.72) s.push({ fov: f, name: L(e.name) }); } } else s[0]!.name = L(UI.title);
    this.stationsEl.replaceChildren(); this.stations = s.map((q) => { const b = btn('station', q.name, this.stationsEl, () => { d.flyTo(q.fov); }); return { s: q, b }; }); this.drumZ = 99;
  }
  private dragDrum(d: El) { let y = 0, id = -1; d.addEventListener('pointerdown', (e) => { if ((e.target as El).closest('button')) return; id = e.pointerId; y = e.clientY; d.setPointerCapture(id); d.classList.add('held'); }); d.addEventListener('pointermove', (e) => { if (e.pointerId !== id) return; this.dir.zoomBy((e.clientY - y) / this.ppd); y = e.clientY; }); const up = () => { id = -1; d.classList.remove('held'); }; d.addEventListener('pointerup', up); d.addEventListener('pointercancel', up); }
  private get ppd() { return clamp(innerHeight * 0.165, 92, 170); } // pixels per decade
  private drum() {
    const lz = this.dir.lz; if (Math.abs(lz - this.drumZ) < 2e-4) return; this.drumZ = lz; const cv = this.rule, dpr = Math.min(2, devicePixelRatio), W = cv.clientWidth, H = cv.clientHeight; if (!W) return; if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    this.ruleH = H; const g = cv.getContext('2d')!; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); const css = getComputedStyle(document.documentElement); const ink = css.getPropertyValue('--ink').trim(), lamp = css.getPropertyValue('--lamp').trim(); const M = Math.log10(magOf(10 ** lz)), P = this.ppd, mid = H / 2; const Y = (m: number) => mid + (m - M) * P;
    g.font = '500 12px "Instrument Sans Variable", system-ui'; g.textBaseline = 'middle'; g.textAlign = 'right';
    for (let dec = 0; dec <= 7; dec++) for (let i = 1; i < 10; i++) { const m = dec + Math.log10(i); if (m < 0.9 || m > 7.05) continue; const y = Y(m); if (y < -10 || y > H + 10) continue; const f = 1 - smooth(0.62, 1, Math.abs(y - mid) / mid); const e = m > 3.3; g.globalAlpha = f * (i === 1 ? 0.95 : 0.5); g.fillStyle = ink; const len = i === 1 ? 20 : i === 5 ? 13 : 8; g.fillRect(W - len, y - 0.5, len, i === 1 ? 1.5 : 1); if (e) g.fillRect(W - len - 5, y - 0.5, 2.5, 1); if (i === 1 && Math.abs(y - mid) > 44) { g.globalAlpha = f * 0.7; g.fillText((10 ** dec).toLocaleString('en-US') + '×', W - 32, y); } }
    const yb = Y(3.3); if (yb > 0 && yb < H) { g.globalAlpha = 0.8 * (1 - smooth(0.6, 1, Math.abs(yb - mid) / mid)); g.font = '500 11px "Instrument Sans Variable", system-ui'; g.fillStyle = ink; if (Math.abs(yb - mid) > 66) { g.fillText(L(UI.light), W - 32, yb - 9); g.fillText(L(UI.electrons), W - 32, yb + 9); } }
    g.globalAlpha = 1; g.fillStyle = lamp; g.fillRect(W - 34, mid - 1, 34, 2); g.beginPath(); g.moveTo(W - 34, mid); g.lineTo(W - 42, mid - 4.5); g.lineTo(W - 42, mid + 4.5); g.fill();
    let ly = -1e9; for (const { s, b } of this.stations) { const y = Y(Math.log10(magOf(s.fov))); const a = Math.abs(y - mid); let f = (1 - smooth(0.72, 0.98, a / mid)) * smooth(38, 58, a); if (y - ly < 20) f = 0; else if (f > 0) ly = y; b.style.transform = `translateY(${y.toFixed(1)}px)`; b.style.opacity = f.toFixed(2); b.style.pointerEvents = f > 0.3 ? 'auto' : 'none'; b.tabIndex = f > 0.3 ? 0 : -1; }
    this.mag.textContent = fmtMag(magOf(10 ** lz)) + '×'; this.wide.textContent = getLang() === 'zh' ? L(UI.across) + ' ' + fmtLen(10 ** lz) : fmtLen(10 ** lz) + ' ' + L(UI.across);
  }
  // ---- scale bar
  private scaleBar() { const ppu = this.dir.pxPerUm; const max = Math.min(220, innerWidth * 0.3); const raw = max / ppu; const e = Math.pow(10, Math.floor(Math.log10(raw))); const n = raw / e >= 5 ? 5 : raw / e >= 2 ? 2 : 1; const um = n * e; const w = um * ppu; this.barLine.style.width = w.toFixed(1) + 'px'; const t = fmtLen(um, 1); if (this.barText.textContent !== t) this.barText.textContent = t; this.bar.dataset.um = String(um); this.bar.dataset.px = w.toFixed(3); }

  // ---- anatomy labels
  private syncLabels(pois: Poi[]) { for (const l of this.labels) l.live = pois.includes(l.poi); for (const p of pois) if (!this.labels.some((l) => l.poi === p)) { const box = btn('label', L(p.name), this.labelBox, () => { const k = this.dir.topLevel; if (this.dir.poisAt(k).includes(p)) this.dir.dive(k, p); }); box.tabIndex = -1; this.labels.push({ poi: p, box, line: svg('path', this.svg), dot: svg('circle', this.svg, 'dot'), side: 0, x: 0, y: 0, a: 0, live: true }); } }
  private placeLabels(dt: number) {
    const d = this.dir, k = d.topLevel; const f = d.fov; const W = innerWidth, H = innerHeight, ppu = d.pxPerUm; const show = this.labelsOn && !this.hidden && d.outerK === 0 && (k > 0 || (!!d.locked && f < d.locked.frameFov * 1.5)); const pois = show && (d.mix < 0.3 || d.mix > 0.7) ? d.poisAt(k) : []; this.syncLabels(pois);
    const small = W < 760; const x0 = small ? 12 : 330, x1 = W - (small ? 70 : 230), y0 = small ? 120 : 64, y1 = H - 128; const act: (Label & { ax: number; ay: number; want: number })[] = [];
    for (const l of this.labels) { const p = l.poi; let a = 0; if (l.live) { d.project(k, p.pos(this.v), this.v); const rp = p.r * ppu; const ok = this.v.z < 1 && this.v.x > 10 && this.v.x < W - 10 && this.v.y > 10 && this.v.y < H - 80 && rp > 4.5 && rp < H * 0.62 && !(p.show && (f > p.show[0] || f < p.show[1])); if (ok) a = 1; const L2 = l as Label & { ax: number; ay: number; want: number }; L2.ax = this.v.x; L2.ay = this.v.y; const cx = (x0 + x1) / 2; if (!l.side || (l.side > 0 ? this.v.x < cx - 90 : this.v.x > cx + 90)) { l.side = this.v.x >= cx ? 1 : -1; } L2.want = this.v.y - Math.min(46, 16 + rp * 0.3); if (a) act.push(L2); } l.a = damp(l.a, a, a ? 5 : 11, dt); if (!l.live && l.a < 0.02) { l.box.remove(); l.line.remove(); l.dot.remove(); } }
    this.labels = this.labels.filter((l) => l.live || l.a >= 0.02);
    const cx = (x0 + x1) / 2; for (const s of [-1, 1]) { const c = act.filter((l) => l.side === s); const rank = new Map(c.map((l) => [l, l.a > 0.05 && l.y ? l.y * 0.75 + l.want * 0.25 : l.want])); c.sort((a, b) => rank.get(a)! - rank.get(b)!); // a waving limb must not make two names trade places at every beat
      let y = y0; const gap = s > 0 && W <= 760 ? [H / 2 - 40, H / 2 + 52] as const : null; for (const l of c) { l.want = Math.max(l.want, y); if (gap && l.want > gap[0] && l.want < gap[1]) l.want = gap[1]; y = l.want + 25; } // narrow screens: the magnification sits in this column
      let lim = y1; for (let i = c.length - 1; i >= 0; i--) { c[i]!.want = Math.min(c[i]!.want, lim); lim = c[i]!.want - 25; } const col = c.reduce((m, l) => Math.max(m, (l.ax - cx) * s + Math.min(110, 26 + l.poi.r * ppu * 0.5)), 90) + 26; for (const l of c) { const w = l.box.offsetWidth; let x = cx + s * col; x = s > 0 ? Math.min(x, x1 - w) : Math.max(x, x0 + w); const snap = l.x === 0 || l.a < 0.05; l.x = snap ? x : damp(l.x, x, 9, dt); l.y = snap ? l.want : damp(l.y, l.want, 9, dt); } }
    for (const l of this.labels) { const q = l as Label & { ax: number; ay: number }; const o = l.a.toFixed(2); l.box.style.opacity = o; l.box.style.pointerEvents = l.a > 0.4 ? 'auto' : 'none'; l.box.style.transform = l.side > 0 ? `translate(${l.x.toFixed(1)}px,${l.y.toFixed(1)}px) translateY(-50%)` : `translate(${l.x.toFixed(1)}px,${l.y.toFixed(1)}px) translate(-100%,-50%)`; const ex = l.x - l.side * 5, kx = l.x - l.side * 22; const dx = kx - q.ax; const mid = Math.sign(dx) === l.side ? kx : ex; l.line.setAttribute('d', `M${q.ax.toFixed(1)} ${q.ay.toFixed(1)}L${mid.toFixed(1)} ${l.y.toFixed(1)}H${ex.toFixed(1)}`); l.line.style.opacity = o; l.dot.setAttribute('cx', q.ax.toFixed(1)); l.dot.setAttribute('cy', q.ay.toFixed(1)); l.dot.setAttribute('r', '2.6'); l.dot.style.opacity = o; const cur = l.poi === this.dir.top.poi && !!l.poi.child; l.box.classList.toggle('next', cur); }
  }
  // ---- pointer reticle
  setHover(o: Organism | null, x = 0, y = 0, first = false) { this.hover = o; if (o) { this.tip.replaceChildren(); el('b', '', L(o.name), this.tip); if (first) el('span', '', L(UI.dbl), this.tip); this.tip.style.transform = `translate(${Math.min(x + 18, innerWidth - 220)}px,${Math.min(y + 20, innerHeight - 70)}px)`; } this.tip.classList.toggle('on', !!o); this.ring.classList.toggle('on', !!o); }
  private reticle() { const o = this.hover; if (!o || this.dir.topLevel > 0) { if (o) this.setHover(null); return; } const c = o.reach > 1e4 ? null : o.group.position; if (!c) { this.ring.classList.remove('on'); return; } const cam = this.dir.cams[0]; this.v.copy(c).project(cam); const z = cam.position.distanceTo(c); const r = clamp(((o.size * 0.56) / (2 * 0.268 * z)) * innerHeight, 16, innerHeight * 0.48); this.ring.setAttribute('cx', ((this.v.x * 0.5 + 0.5) * innerWidth).toFixed(1)); this.ring.setAttribute('cy', ((-this.v.y * 0.5 + 0.5) * innerHeight).toFixed(1)); this.ring.setAttribute('r', r.toFixed(1)); }

  update(dt: number) {
    const now = performance.now(); this.panel(); this.drum(); this.scaleBar(); this.placeLabels(dt); this.reticle(); if (this.hintT && now > this.hintT) { this.hint.classList.remove('on'); this.hintT = 0; } if (this.howT && now > this.howT) { this.howT = 0; this.modes.classList.remove('tell'); }
  }
  /** Values the acceptance script checks against geometry. */
  get probe() { return { mag: this.mag.textContent, bar: this.barText.textContent, barUm: Number(this.bar.dataset.um), barPx: Number(this.bar.dataset.px), title: this.title.textContent, labels: this.labels.filter((l) => l.a > 0.5).map((l) => l.box.textContent), pois: this.list.childElementCount, rule: this.ruleH }; }
}
