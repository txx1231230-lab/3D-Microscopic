import { Mode } from '../engine/material';
import type { Text } from '../engine/stage';
export type Lang = 'en' | 'zh';
let lang: Lang = 'en'; export const getLang = () => lang; export const setLang = (l: Lang) => { lang = l; try { localStorage.setItem('drop.lang', l); } catch { /* private mode */ } };
export const initLang = () => { let s: string | null = null; try { s = localStorage.getItem('drop.lang'); } catch { /* private mode */ } lang = s === 'zh' || s === 'en' ? s : navigator.language.toLowerCase().startsWith('zh') ? 'zh' : 'en'; };
export const L = (t: Text) => t[lang];
const T = (en: string, zh: string): Text => ({ en, zh });
const TOUCH = matchMedia('(pointer: coarse)').matches;

export const UI = {
  title: T('A drop of pond water', '池塘一滴水'), intro: T('Zoom from the whole drop down to single molecules.', '从整滴水一路放大到单个分子。'),
  pondNote: T('About three millimetres of open water, some algae and everything that hunts there.', '约三毫米见方的水体、几缕水藻，以及在其中觅食的一切生命。'),
  dropNote: T('A few cubic millimetres on a glass slide. Zoom in to enter the water.', '载玻片上的一滴水，只有几十立方毫米。放大即可进入水中。'),
  inDrop: T('Living in this drop', '这滴水里的生命'), closer: T('Look closer', '继续深入'), labels: T('Labels', '标注'), tour: T('Guided dive', '自动导览'), tourStop: T('Stop the dive', '停止导览'), help: T('Controls', '操作说明'), lang: T('中文', 'English'), langLabel: T('Switch to Chinese', '切换到英文'),
  colour: T('False colour', '伪彩色'), hintStart: TOUCH ? T('Double-tap a creature to follow it. Pinch to zoom.', '双击任意生物即可跟随，双指捏合可缩放。') : T('Double-click a creature to follow it. Scroll to zoom.', '双击任意生物即可跟随，滚动鼠标可缩放。'), hintDeep: TOUCH ? T('Double-tap a part to dive into it. Drag to turn.', '双击某个部位即可深入，拖动可旋转视角。') : T('Double-click a part to dive into it. Drag to turn.', '双击某个部位即可深入，拖动可旋转视角。'),
  hintEmpty: TOUCH ? T('Open water here. Pinch over a creature, or double-tap one.', '这里只有水。请在生物上捏合放大，或直接双击它。') : T('Open water here. Point at a creature and zoom, or double-click one.', '这里只有水。请将指针移到生物上再放大，或直接双击它。'), across: T('across', '视野宽度'), size: T('long', '体长'), release: T('Back to the pond', '返回水滴'), light: T('Light', '光学'), electrons: T('Electrons', '电子'), loading: T('Preparing the slide', '正在制作玻片'), dbl: T('Double-click to follow', '双击跟随'), dblDive: T('Double-click to dive in', '双击深入'),
  onward: T('Nothing finer here. Moving on to', '此处已无更细的结构，继续进入'), 
  saver: T('Run cooler: 30 frames a second, softer image', '低功耗：每秒 30 帧，画面略柔和'), paused: T('Time stopped', '时间已暂停'), hideHint: T('Press H to bring the controls back', '按 H 键恢复界面'), ruler: T('Magnification', '放大倍率'), modes: T('Imaging mode', '成像方式'), close: T('Close', '关闭'), fail: T('This browser could not start WebGL 2, which the microscope needs. Try a current version of Chrome, Edge, Firefox or Safari with hardware acceleration on.', '当前浏览器无法启动显微镜所需的 WebGL 2。请使用新版 Chrome、Edge、Firefox 或 Safari，并开启硬件加速。'),
};
export const KEYS: [string, Text][] = [
  ['Double-click', T('Follow a creature, or dive into a part', '跟随生物，或深入某个部位')], ['Scroll or pinch', T('Zoom from 10× to 15,000,000×', '在 10× 到 15,000,000× 之间缩放')], ['Drag', T('Turn the specimen', '旋转标本')], ['Right-drag', T('Slide the view sideways', '平移视野')],
  ['Esc', T('Step back out', '退回上一级')], ['Enter', T('Dive to the next structure', '深入下一层结构')], ['0 to 8', T('Automatic, or one of eight imaging modes', '自动，或八种成像方式之一')], ['L  C  H', T('Labels, false colour, hide the controls', '标注、伪彩色、隐藏界面')], ['Space', T('Stop or restart time', '暂停或恢复时间')], ['T', T('Guided dive', '自动导览')],
];
export const KEYS_ZH: Record<string, string> = { 'Double-click': '双击', 'Scroll or pinch': '滚轮或双指', Drag: '拖动', 'Right-drag': '右键拖动', 'Esc': 'Esc', Enter: 'Enter', '0 to 8': '0 至 8', 'L  C  H': 'L  C  H', Space: '空格', T: 'T' };
export const MODES: { m: Mode | 'auto'; name: Text; how: Text }[] = [
  { m: 'auto', name: T('Automatic', '自动'), how: T('Switches from light to electrons as you zoom past what light can resolve.', '放大到光学极限之外时，自动由光学切换为电子成像。') },
  { m: Mode.Cine, name: T('Studio light', '影棚光'), how: T('Shaped light from several sides, for the clearest view of form and colour.', '多方向布光，最清晰地呈现形态与色彩。') },
  { m: Mode.Brightfield, name: T('Brightfield', '明场'), how: T('Light passes straight through. Only what absorbs it stands out.', '光线直接穿透，只有吸光的结构才显现。') },
  { m: Mode.Darkfield, name: T('Darkfield', '暗场'), how: T('Only scattered light reaches the lens, so edges glow on black.', '只有散射光进入物镜，边缘在黑色背景上发亮。') },
  { m: Mode.Phase, name: T('Phase contrast', '相差'), how: T('Transparent parts darken by how much they slow the light.', '透明结构按其延迟光波的程度呈现明暗。') },
  { m: Mode.DIC, name: T('Interference contrast', '微分干涉'), how: T('Differences between two offset beams draw the specimen in relief.', '两束错位偏振光的差异使标本呈现浮雕感。') },
  { m: Mode.Fluorescence, name: T('Fluorescence', '荧光'), how: T('Dyes and chlorophyll glow: DNA blue, chlorophyll red, skeleton green.', '染料与叶绿素发光：DNA 蓝、叶绿素红、细胞骨架绿。') },
  { m: Mode.SEM, name: T('Scanning electron', '扫描电镜'), how: T('A beam sweeps the surface; electrons knocked loose draw its texture.', '电子束扫描表面，激发出的电子描绘其纹理。') },
  { m: Mode.TEM, name: T('Transmission electron', '透射电镜'), how: T('Electrons cross an ultrathin slice. Stained membranes cast shadows.', '电子穿过超薄切片，染色的膜结构投下阴影。') },
];
/** 1,240× style: three significant figures, grouped. */
export const fmtMag = (m: number) => { const e = Math.pow(10, Math.floor(Math.log10(m)) - 2); const v = m < 100 ? Math.round(m) : Math.round(m / e) * e; return Math.round(v).toLocaleString('en-US'); };
/** Micrometres to a readable length. */
export const fmtLen = (um: number, sig = 3) => { const [v, u] = um >= 1000 ? [um / 1000, 'mm'] : um >= 1 ? [um, 'µm'] : [um * 1000, 'nm']; return Number(v.toPrecision(sig)).toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' ' + u; };
