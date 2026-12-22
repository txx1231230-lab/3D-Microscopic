import * as THREE from 'three';
import { COMMON, Mode, PartSet, shared } from './material';
import { V3 } from './core';

export interface Text { en: string; zh: string }
export const tx = (en: string, zh: string): Text => ({ en, zh });

/** Lighting and lens character of one stage. Colours are linear scene-referred. */
export interface Look {
  bgA: number; bgB: number; key: number; keyI: number; rim: number; rimI: number; ambHi: number; ambLo: number; ambI: number; ring: number; ringI: number;
  fog: number; fogStart: number; fogDensity: number; // in multiples of the field of view
  aperture: number; ao: number; exposure: number; bloom: number; caustic: number; slab: number; backdrop: number;
}
export const LOOK: Look = { bgA: 0x03161d, bgB: 0x010406, key: 0xfff0d2, keyI: 1.15, rim: 0x7fd8ff, rimI: 1, ambHi: 0x3d6a78, ambLo: 0x0a1416, ambI: 0.7, ring: 0xbfe9ff, ringI: 0.9, fog: 0x04202a, fogStart: 1.2, fogDensity: 0.35, aperture: 0.05, ao: 0, exposure: 1, bloom: 0.5, caustic: 0, slab: 0.05, backdrop: 0 };

/** One deep stage can stand for the same kind of structure in different species: new names, and no labels for parts that species lacks. */
export interface Guise { title: Text; note?: Text; rename?: Record<string, Text | null> }

export interface Poi {
  id: string; name: Text; note?: Text; pos: (o: THREE.Vector3) => THREE.Vector3; r: number; // r in µm: sets framing and pick radius
  main?: boolean; // preferred focus when nothing was chosen
  as?: Guise; // how the child stage names itself when reached from here
  child?: string; at?: number; // stage key reached by zooming here, and the field of view (µm) where it takes over
  show?: [number, number]; // label visible between these fields of view (µm)
}

export abstract class Stage {
  scene = new THREE.Scene(); parts = new PartSet(); pois: Poi[] = []; look: Look = { ...LOOK };
  abstract key: string; abstract title: Text; abstract note: Text; unit = 1; // µm per scene unit
  autoMode: Mode = Mode.Cine; colorize = 0; entry = V3(); view: [number, number] = [0.5, 0.25]; entryFov = 100; minFov = 0.05; deepMode: [number, Mode] | null = null; // [fov, mode]: Auto switches imaging once zoomed past this field
  section: [number, number] | null = null; // yaw/pitch that faces the cut plane, used while in TEM
  modeAt(fov: number) { return this.deepMode && fov < this.deepMode[0] ? this.deepMode[1] : this.autoMode; }
  /** 1 lets outer layers part as the view closes in on something inside; 0 while the outer layer itself is the subject. */
  peel = 1;
  backdrop: THREE.Mesh; built = false;
  constructor() { this.backdrop = makeBackdrop(this); }
  abstract build(): void;
  update(_dt: number, _t: number, _fov: number, _cam: THREE.PerspectiveCamera): void {}
  ensure() { if (!this.built) { this.built = true; this.build(); } }
  private base: { title: Text; note: Text; pois: Poi[] } | null = null;
  wear(g?: Guise) { this.base ??= { title: this.title, note: this.note, pois: this.pois }; const b = this.base; this.title = g?.title ?? b.title; this.note = g?.note ?? b.note; const rn = g?.rename; this.pois = rn ? b.pois.filter((p) => rn[p.id] !== null).map((p) => (rn[p.id] ? { ...p, name: rn[p.id]!, note: undefined } : p)) : b.pois; }
  poi(id: string) { return this.pois.find((p) => p.id === id); }
  addPoi(id: string, en: string, zh: string, pos: THREE.Vector3 | ((o: THREE.Vector3) => THREE.Vector3), r: number, extra: Partial<Poi> = {}) { const f = pos instanceof THREE.Vector3 ? (o: THREE.Vector3) => o.copy(pos) : pos; const p: Poi = { id, name: tx(en, zh), pos: f, r, ...extra }; this.pois.push(p); return p; }
}

/** Fullscreen background, first thing drawn in the scene pass so translucent bodies composite over it. */
function makeBackdrop(stage: Stage) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const m = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, transparent: false, blending: THREE.NoBlending,
    uniforms: { ...shared, uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uKind: { value: 0 }, uAsp: { value: 1.7 }, uYaw: { value: new THREE.Vector2() }, uRay: { value: new THREE.Matrix4() } },
    vertexShader: 'out vec2 vP; void main(){ vP=position.xy; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: '#define SHARP_NOISE\n' + COMMON + /* glsl */ `
in vec2 vP; uniform vec3 uA,uB; uniform int uKind; uniform float uAsp; uniform mat4 uRay; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
void main(){
  if(uMode!=0&&uMode!=6){ o0=vec4(0.); o1=vec4(0.); return; }
  vec2 q=vec2(vP.x*uAsp,vP.y); vec3 d=normalize((uRay*vec4(q*.268,-1.,0.)).xyz); vec3 c;
  if(uMode==6){ float r=length(q); float g=fbm(d*1.7+3.)*.5+n1(d*9.)*.18; c=vec3(.055+.03*g)*(1.2-.35*r); if(uKind==2) c*=.6; o0=vec4(c,1.); o1=vec4(30.,0.,0.,1.); return; }
  float up=d.y; float glow=exp(-dot(q-vec2(.25,.55),q-vec2(.25,.55))*.85);
  c=mix(uB,uA,sat(up*.5+.5)); c+=uA*glow*1.5;
  if(uKind==0){ // pond: light shafts through the drop surface, drifting turbidity
    float s=0.; vec2 e=vec2(d.x/(up+1.7),d.z/(up+1.7)); s=n1(vec3(e*1.4,uTime*.012))*.6+n1(vec3(e*3.1+.3,uTime*.02))*.4; s=sat(s*1.4+.25); 
    c+=uA*s*s*sat(up+.55)*1.5; float m=fbm(d*1.1+vec3(uTime*.004,0.,.2)); c*=1.+m*.75; c+=vec3(.012,.018,.006)*sat(m)*2.; }
  else { float m=fbm(d*.9+vec3(0.,uTime*.004,0.)); float m2=fbm(d*2.3+4.+uTime*.003); c*=1.+m*1.1+m2*.4; }
  o0=vec4(max(c,0.),1.); o1=vec4(36.,0.,0.,1.);
}`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; const grp = new THREE.Group(); grp.renderOrder = -1000; grp.add(mesh); stage.scene.add(grp);
  return mesh;
}

const c = new THREE.Color();
export function applyLook(stage: Stage, cam: THREE.PerspectiveCamera, mode: Mode, fov: number, H: number, time: number, colorize: number, dist: number, apertureScale: number) {
  const L = stage.look, s = shared; const F = fov / stage.unit; // field of view in scene units
  s.uTime.value = time; s.uMode.value = mode; s.uColorize.value = colorize; s.uFocus.value = dist; s.uAper.value = mode === Mode.TEM ? 0 : L.aperture * H * apertureScale * (mode === Mode.SEM ? 0.45 : 1); s.uSlab.value = Math.max(L.slab * F, 1e-5);
  const set = (u: { value: THREE.Color }, hex: number, k: number) => u.value.set(hex).multiplyScalar(k);
  set(s.uKeyCol, L.key, L.keyI * 2.2); set(s.uRimCol, L.rim, L.rimI * 1.5); set(s.uAmbHi, L.ambHi, L.ambI); set(s.uAmbLo, L.ambLo, L.ambI); set(s.uRing, L.ring, L.ringI); set(s.uFogCol, L.fog, 1);
  s.uFog.value.set(dist + L.fogStart * F, L.fogDensity / F); s.uPx.value = (2 * dist * Math.tan((cam.fov * Math.PI) / 360)) / H; s.uCaustic.value = L.caustic; s.uPeel.value = stage.key === 'pond' ? Math.min(1, Math.max(0, (210 - fov) / 100)) * stage.peel : 0; s.uNear.value = stage.key === 'pond' ? Math.min(1, Math.max(0, (1000 - fov) / 550)) : 0.4;
  // key light fixed in the world (sun above the drop), rim light rides with the camera like a substage ring
  const inv = cam.matrixWorldInverse; s.uUpV.value.set(0, 1, 0).transformDirection(inv); s.uKeyV.value.set(0.32, 0.86, 0.12).transformDirection(inv); s.uKeyV.value.z -= 0.25; s.uKeyV.value.normalize(); s.uRimV.value.set(-0.72, 0.12, -0.68).normalize();
  const b = stage.backdrop.material as THREE.ShaderMaterial; b.uniforms.uA!.value.set(L.bgA); b.uniforms.uB!.value.set(L.bgB); b.uniforms.uKind!.value = L.backdrop; b.uniforms.uAsp!.value = cam.aspect; (b.uniforms.uRay!.value as THREE.Matrix4).copy(cam.matrixWorld).setPosition(0, 0, 0);
  void c;
}
