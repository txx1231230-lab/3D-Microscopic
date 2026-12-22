import * as THREE from 'three';
import { noiseVolume, cellVolume } from './noise';
import { setLod } from './geometry';

export enum Mode { Cine = 0, Brightfield = 1, Darkfield = 2, Phase = 3, DIC = 4, Fluorescence = 5, SEM = 6, TEM = 7 }
/** Projection modes integrate optical path / density along the ray; the others light a surface. */
export const isProjection = (m: Mode) => m !== Mode.Cine && m !== Mode.SEM;

const C = (h: number) => new THREE.Color(h);
/** One set of uniform objects shared by every material; the compositor rewrites them per layer. */
export const shared = {
  uTime: { value: 0 }, uMode: { value: 0 }, uFocus: { value: 10 }, uAper: { value: 0 }, uSlab: { value: 1 }, uColorize: { value: 0 },
  uKeyV: { value: new THREE.Vector3(0.3, 0.8, -0.5) }, uRimV: { value: new THREE.Vector3(-0.7, 0.1, -0.7) }, uDetV: { value: new THREE.Vector3(0.5, 0.75, 0.42).normalize() },
  uKeyCol: { value: C(0xffffff) }, uRimCol: { value: C(0xffffff) }, uAmbHi: { value: C(0x334455) }, uAmbLo: { value: C(0x111111) }, uRing: { value: C(0x88aacc) },
  uFogCol: { value: C(0) }, uFog: { value: new THREE.Vector2(0, 1) }, uPx: { value: 0.001 }, uCaustic: { value: 0 }, uNear: { value: 0 }, uPeel: { value: 0 }, uUpV: { value: new THREE.Vector3(0, 1, 0) },
  uNoise: { value: null as THREE.Data3DTexture | null }, uCell: { value: null as THREE.Data3DTexture | null },
};
export function initSharedTextures() { shared.uNoise.value = noiseVolume(); shared.uCell.value = cellVolume(); }

export const COMMON = /* glsl */ `
precision highp float; precision highp sampler3D;
uniform float uTime, uFocus, uAper, uSlab, uColorize, uPx, uCaustic, uNear, uPeel; uniform int uMode;
uniform vec3 uKeyV, uRimV, uDetV, uKeyCol, uRimCol, uAmbHi, uAmbLo, uRing, uFogCol, uUpV; uniform vec2 uFog;
uniform sampler3D uNoise, uCell;
#define sat(x) clamp(x,0.,1.)
#ifdef SHARP_NOISE
#define TX(s,p) textureLod(s,p,0.)
#else
#define TX(s,p) texture(s,p) // mip filtering melts detail finer than a pixel instead of letting it sparkle
#endif
vec4 nz(vec3 p){ return TX(uNoise,p)*2.-1.; }
float n1(vec3 p){ return TX(uNoise,p).a*2.-1.; }
float fbm(vec3 p){ return n1(p)*.55+n1(p*2.13+.31)*.28+n1(p*4.41+.77)*.17; }
vec3 cell(vec3 p){ return TX(uCell,p).rgb; }
float h11(float n){ return fract(sin(n*127.1)*43758.5453); }
float lum(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
float cocOf(float z){ return clamp((z-uFocus)/max(z,1e-4)*uAper,-42.,42.); }
`;

/** In a vertex hook: move an instance into body space so whole-body deformation can act on it. */
export const TO_BODY = '\n#ifdef USE_INSTANCING\n { vec3 is=vec3(dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz),dot(instanceMatrix[1].xyz,instanceMatrix[1].xyz),dot(instanceMatrix[2].xyz,instanceMatrix[2].xyz)); n=mat3(instanceMatrix)*(n/max(is,vec3(1e-9))); p=(instanceMatrix*vec4(p,1.)).xyz; MV=modelViewMatrix; }\n#endif\n';
const VERT = (head: string, body: string) => /* glsl */ `#define SHARP_NOISE
${COMMON}
#ifdef HAS_AX
in vec4 aX;
#endif
out vec3 vN,vOP,vVP,vTint,vPat,vWP; out vec4 vX; out vec2 vUv; out float vC;
uniform float uBR;
${head}
void main(){
  vec3 p=position, n=normal, tint=vec3(1.), pat=position; vec4 X=vec4(0.); vec2 uv2=uv;
  #ifdef HAS_AX
  X=aX;
  #endif
  #ifdef USE_INSTANCING_COLOR
  tint=instanceColor;
  #endif
  mat4 MV=modelViewMatrix;
  #ifdef USE_INSTANCING
  MV=modelViewMatrix*instanceMatrix;
  #endif
  { ${body}
 }
  vec4 vp=MV*vec4(p,1.);
  vec3 s2=vec3(dot(MV[0].xyz,MV[0].xyz),dot(MV[1].xyz,MV[1].xyz),dot(MV[2].xyz,MV[2].xyz));
  #ifdef USE_INSTANCING
  if(uMode==7){ float cz=-(MV*vec4(0.,0.,0.,1.)).z; if(abs(cz-uFocus)>uSlab*1.1+uBR*sqrt(max(s2.x,max(s2.y,s2.z)))){ gl_Position=vec4(2.,2.,2.,1.); return; } } // whole instance lies outside the ultrathin section
  #endif
  vN=mat3(MV)*(n/max(s2,vec3(1e-12))); vOP=p; vPat=pat; vVP=vp.xyz; vTint=tint; vX=X; vUv=uv2; vC=-(MV*vec4(0.,0.,0.,1.)).z;
  #ifdef USE_INSTANCING
  vWP=(modelMatrix*instanceMatrix*vec4(p,1.)).xyz;
  #else
  vWP=(modelMatrix*vec4(p,1.)).xyz;
  #endif
  gl_Position=projectionMatrix*vp;
}
`;

const FRAG = (head: string, surf: string) => /* glsl */ `${COMMON}
uniform float uSize;
uniform vec3 mCol,mRimCol,mAbsorb,mFluo,mEmit; uniform vec4 mA; // alpha, rim, rimPow, sss
uniform vec4 mB; // spec, rough, irid, sem gain
uniform vec4 mC; // phase, edge, membrane density (TEM), volume density (TEM)
uniform vec4 mD; // bump scale, bump amp, fluor volume, scatter
uniform float mFade;
in vec3 vN,vOP,vVP,vTint,vPat,vWP; in vec4 vX; in vec2 vUv; in float vC;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
struct Surf{ vec3 N; vec3 V; vec3 col; float a; float rim; vec3 rimCol; float sss; float spec; float rough; float irid; vec3 emit; vec3 absorb; vec3 fluo; float phase; float edge; float mem; float vol; float h; float sem; float occ; };
vec3 bumpN(vec3 N,float h){ vec3 dx=dFdx(vVP),dy=dFdy(vVP); float hx=dFdx(h),hy=dFdy(h); vec3 r1=cross(dy,N),r2=cross(N,dx); float d=dot(dx,r1); vec3 g=sign(d)*(hx*r1+hy*r2); float lim=(uMode==6?2.6:1.25)*abs(d)+1e-30, gl=length(g); if(gl<1e30) g*=lim/(lim+max(gl-lim*.4,0.)); vec3 q=abs(d)*N-g; // relief finer than a pixel would otherwise tip single quads edge-on and read as dots
  float m=max(max(abs(q.x),abs(q.y)),abs(q.z)); if(!(m>1e-30)||m>1e30) return N; q/=m; float l=dot(q,q); return l>1e-8?q*inversesqrt(l):N; }
bool bad(vec3 c){ uvec3 u=floatBitsToUint(c)&uvec3(0x7f800000u); return u.x==0x7f800000u||u.y==0x7f800000u||u.z==0x7f800000u; }
// Procedural condenser/ring environment: gives glass and wet membranes something real to reflect.
vec3 env(vec3 d,float r){
  float up=dot(d,uUpV)*.5+.5; vec3 c=mix(uAmbLo,uAmbHi,up*up);
  float k=max(dot(d,uKeyV),0.); c+=uKeyCol*(pow(k,mix(90.,3.,r))*mix(5.,.6,r)+pow(k,6.)*.18);
  float b=max(dot(d,uRimV),0.); c+=uRimCol*pow(b,mix(50.,2.5,r))*mix(2.6,.5,r);
  float a=acos(clamp(-d.z,-1.,1.)); c+=uRing*exp(-pow((a-1.05)/mix(.09,.6,r),2.))*mix(1.5,.35,r); return c; }
vec3 film(float t,float c){ return .5+.5*cos(6.28318*(t*mix(.55,1.,c)*vec3(1.,1.24,1.52)+vec3(.02,.12,.28))); }
float caustic(vec3 p){ vec2 q=p.xz*.00085+p.y*.0002; float t=uTime*.05; float a=n1(vec3(q,t)),b=n1(vec3(q.yx*1.31+.37,t*1.17+.5)); float v=1.-abs(a+b)*1.9; v=sat(v); return v*v*v*v; }
${head}
void main(){
  Surf S; vec3 N0=normalize(vN+vec3(0.,0.,1e-9)); bool front=gl_FrontFacing; S.V=normalize(-vVP); if(dot(N0,S.V)<0.) N0=-N0; // BackSide flips winding, so orient by view instead
  S.N=N0; S.col=mCol*vTint; S.a=mA.x; S.rim=mA.y; S.rimCol=mRimCol; S.sss=mA.w; S.spec=mB.x; S.rough=mB.y; S.irid=mB.z; S.sem=mB.w; S.emit=mEmit; S.absorb=mAbsorb; S.fluo=mFluo;
  S.phase=mC.x; S.edge=mC.y; S.mem=mC.z; S.vol=mC.w; S.h=0.; S.occ=1.;
  float rimPow=mA.z;
  #ifdef TINT_OPT
  S.absorb=mAbsorb*(1.6-1.2*vTint/max(max(vTint.r,vTint.g),max(vTint.b,.001))); S.fluo=mFluo*mix(vec3(1.),vTint,.7);
  #endif
  if(mD.y>0.){ vec3 q=vPat*mD.x; float hb=n1(q)+.45*n1(q*2.7+.4); S.h=hb*mD.y; }
  { ${surf}
 }
  if(S.h!=0.){ float g=uMode==6?1.7:1.; S.N=bumpN(N0,S.h*g); }
  vec3 V=S.V,N=S.N; float ndv0=min(abs(dot(N0,V)),1.), ndv=clamp(dot(N,V),0.,1.); float z=-vVP.z;
  if(uMode==0){
    float path=1./max(ndv0,.1); float a=S.a;
    #ifdef SHELL
    a=1.-exp(-S.a*pow(path,1.45)*.7); S.col*=.62;
    #endif
    float fr=pow(1.-ndv,rimPow);
    float kd=dot(N,uKeyV), rd=dot(N,uRimV); float wrap=sat((kd+S.sss)/(1.+S.sss)); float wr=sat((rd+S.sss)/(1.+S.sss));
    float tr=pow(sat(dot(V,-normalize(uKeyV+N*.4))),2.5)*S.sss*1.6+pow(sat(dot(V,-normalize(uRimV+N*.4))),2.5)*S.sss*.8;
    float ca=1.; if(uCaustic>0.) ca=1.+uCaustic*(caustic(vWP)*2.4-.35)*sat(dot(N,uUpV)*.6+.5);
    vec3 amb=mix(uAmbLo,uAmbHi,dot(N,uUpV)*.5+.5);
    vec3 d=S.col*(amb+uKeyCol*(wrap*wrap*.9+tr)*ca+uRimCol*wr*.55)*S.occ;
    vec3 R=reflect(-V,N); float F=.04+.96*pow(1.-ndv,5.); vec3 sp=env(R,S.rough)*S.spec*F;
    #ifdef SHELL
    sp*=.55;
    #endif
    #ifdef GLASS
    vec3 T=refract(-V,N,.72); sp+=env(T,.2)*.10*S.spec;
    #endif
    if(S.irid>0.){ vec3 f=film(S.irid*2.4+S.h*0.,ndv); sp*=mix(vec3(1.),f*2.,sat(S.irid)); sp+=f*fr*uRing*.35*sat(S.irid); }
    vec3 e=S.rimCol*fr*S.rim*(uRing*1.1+uRimCol*sat(rd*.6+.4)*.8);
    vec3 c=d*a+sp+e+S.emit*a; float al=sat(a+lum(e)*.25);
    float f=1.-exp(-max(z-uFog.x,0.)*uFog.y); c=mix(c,uFogCol*al,f); 
    float cut=1.; if(uNear>0.) cut=mix(1.,.10,smoothstep(5.,22.,-cocOf(z))*uNear);
    #ifdef DENSE
    cut=sat(cut*1.35-.35)*mFade; if(cut<.995&&fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>cut) discard; cut=1.; // a solid part dissolves; were it only dimmed, it would still hide what lies behind
    #else
    cut*=mFade;
    #endif
     c*=cut; al*=cut; if(bad(c)) discard; float cw=sat(al*7.+fr*.5*cut); o0=vec4(c,al); o1=vec4(cocOf(z)*cw,0.,0.,cw); return; }
  if(uMode==6){
    float e=1.-ndv; float y=(.16+.34*pow(sat(dot(N,uDetV)*.5+.5),1.4)+.9*pow(e,2.4)+.16*pow(e,8.))*S.sem*S.occ;
    float fg=1.-exp(-max(z-uFog.x,0.)*uFog.y*.8); y*=1.-fg*.82;
    vec3 tc=S.col/max(max(S.col.r,S.col.g),max(S.col.b,.05)); vec3 c=vec3(y)*mix(vec3(1.),mix(vec3(.82),tc,.85),uColorize);
    if(mFade<.5) discard; o0=vec4(c,1.); o1=vec4(cocOf(z),0.,0.,1.); return; }
  float sg=front?-1.:1.; float sf=min(1./max(max(ndv,ndv0*.8),.05),16.)/16.; float d=(z-vC); float vol=sg*d/uSize; float w=.03+sf*.6; vec4 o;
  #ifdef OPEN_SURFACE
  vol=.12/max(ndv,.15);
  #endif
  if(uMode==1||uMode==3||uMode==4) o=vec4(S.absorb*vol+vec3(S.edge*sf*sf*1.2),S.phase*(vol+S.h*sg*6./max(uSize,1e-5)*.12));
  else if(uMode==2) o=vec4(mix(vec3(lum(S.col)),S.col,.75)*(pow(sf,1.5)*S.rim*1.15*mix(vec3(1.),S.rimCol,.5)+max(mD.w*vol,0.)*.34+mD.w*.05*sf)+S.col*mD.w*vol*.3,S.phase*vol);
  else if(uMode==5) o=vec4(S.fluo*(mD.z*vol+sf*sf*.9),S.phase*vol*.2);
  else { float t=clamp(z-uFocus,-uSlab,uSlab); 
    #ifdef OPEN_SURFACE
    vol=0.;
    #else
    vol=sg*t/uSlab;
    #endif
    float in_=smoothstep(uSlab*1.04,uSlab*.9,abs(z-uFocus)); float D=S.vol*vol*.5+S.mem*pow(sf,.85)*in_*1.9; vec3 tc=S.col/max(max(S.col.r,S.col.g),max(S.col.b,.05));
    o=vec4(D*mix(vec3(1.),1.15-tc*.85,uColorize),0.); w=in_*(.05+sf); if(bad(o.rgb)) discard; o1=vec4(0.,0.,0.,w)*mFade; o0=o*mFade; return; }
  if(bad(o.rgb)||bad(o.aaa)) discard; o0=o*mFade; o1=vec4(cocOf(z)*w,0.,0.,w)*mFade;
}
`;

export interface BioOpts {
  col?: number; alpha?: number; shell?: boolean; rim?: number; rimPow?: number; rimCol?: number; sss?: number; spec?: number; rough?: number; irid?: number; glass?: boolean;
  bump?: [number, number]; emit?: number; emitGain?: number; absorb?: number | [number, number, number]; fluo?: number; fluoVol?: number; phase?: number; edge?: number; mem?: number; vol?: number; sem?: number; scatter?: number;
  size?: number; open?: boolean; side?: THREE.Side; depthWrite?: boolean; tintOpt?: boolean;
  vertHead?: string; vert?: string; fragHead?: string; frag?: string; uniforms?: Record<string, THREE.IUniform>; defines?: Record<string, unknown>;
}
export type BioMat = THREE.ShaderMaterial & { bio: BioOpts };

export function bio(o: BioOpts): BioMat {
  const col = new THREE.Color(o.col ?? 0xcfe6ea); const absorb = Array.isArray(o.absorb) ? new THREE.Vector3(...o.absorb) : (() => { const c = new THREE.Color(o.absorb ?? o.col ?? 0xcfe6ea); return new THREE.Vector3(1 - c.r, 1 - c.g, 1 - c.b).multiplyScalar(0.9); })();
  const defines: Record<string, unknown> = { ...o.defines }; if (o.shell) defines.SHELL = 1; if (o.glass) defines.GLASS = 1; if (o.open) defines.OPEN_SURFACE = 1; if (o.tintOpt) defines.TINT_OPT = 1;
  const alpha = o.alpha ?? 1; if (o.depthWrite ?? alpha > 0.85) defines.DENSE = 1; const v4 = (a: number, b: number, c: number, d: number) => ({ value: new THREE.Vector4(a, b, c, d) });
  const m = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: VERT(o.vertHead ?? '', o.vert ?? ''), fragmentShader: FRAG(o.fragHead ?? '', o.frag ?? ''), defines,
    uniforms: { ...shared, uSize: { value: o.size ?? 1 }, mCol: { value: col }, mRimCol: { value: new THREE.Color(o.rimCol ?? 0xffffff) }, mAbsorb: { value: absorb }, mFluo: { value: new THREE.Color(o.fluo ?? 0x0a1410) }, mEmit: { value: new THREE.Color(o.emit ?? 0).multiplyScalar(o.emitGain ?? 1) },
      mA: v4(alpha, o.rim ?? 0.5, o.rimPow ?? 2.5, o.sss ?? 0.5), mB: v4(o.spec ?? 0.5, o.rough ?? 0.35, o.irid ?? 0, o.sem ?? 1), mC: v4(o.phase ?? 0.5, o.edge ?? 0.35, o.mem ?? 0.8, o.vol ?? 0.25), mD: v4(o.bump?.[0] ?? 0, o.bump?.[1] ?? 0, o.fluoVol ?? 0.5, o.scatter ?? (o.shell ? 0.1 : 0.35)), mFade: { value: 1 }, uBR: { value: 1e9 }, ...o.uniforms },
    transparent: true, premultipliedAlpha: true, side: o.side ?? THREE.FrontSide,
  }) as BioMat;
  m.blending = THREE.CustomBlending; m.blendEquation = THREE.AddEquation; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  m.forceSinglePass = true; m.depthWrite = o.depthWrite ?? alpha > 0.85; m.bio = o; return m;
}

export interface Part { mesh: THREE.Mesh | THREE.Points; mat: THREE.ShaderMaterial; role: 'solid' | 'back' | 'front'; internal: boolean; side: THREE.Side; dw: boolean; on: boolean; only?: Mode[]; hide?: Mode[] }

/** Tracks every drawable of a stage so imaging modes can switch state without recompiling shaders. */
export class PartSet {
  parts: Part[] = []; mode: Mode | -1 = -1;
  add(mesh: THREE.Mesh | THREE.Points, o: { internal?: boolean; role?: Part['role']; order?: number; only?: Mode[]; hide?: Mode[] } = {}) {
    const mat = mesh.material as THREE.ShaderMaterial; if (o.order !== undefined) mesh.renderOrder = o.order; mesh.frustumCulled = false;
    this.parts.push({ mesh, mat, role: o.role ?? 'solid', internal: o.internal ?? false, side: mat.side, dw: mat.depthWrite, on: true, only: o.only, hide: o.hide }); this.mode = -1; return mesh;
  }
  /** Translucent closed body: far wall first, organs between, near wall last. */
  shell(parent: THREE.Object3D, geo: THREE.BufferGeometry, o: BioOpts, orders: [number, number] = [0, 50]) {
    const back = bio({ ...o, shell: true, side: THREE.BackSide, depthWrite: false, rim: (o.rim ?? 0.5) * 0.55, spec: (o.spec ?? 0.5) * 0.5 }), front = bio({ ...o, shell: true, side: THREE.FrontSide, depthWrite: false });
    const mb = new THREE.Mesh(geo, back), mf = new THREE.Mesh(geo, front); parent.add(mb, mf); this.add(mb, { role: 'back', order: orders[0] }); this.add(mf, { role: 'front', order: orders[1] }); return { back: mb, front: mf, mats: [back, front] };
  }
  mesh(parent: THREE.Object3D, geo: THREE.BufferGeometry, o: BioOpts | THREE.ShaderMaterial, p: Parameters<PartSet['add']>[1] = {}) { const m = new THREE.Mesh(geo, o instanceof THREE.ShaderMaterial ? o : bio(o)); parent.add(m); this.add(m, p); return m; }
  autoLod = false; private lodAt = 0; /** Element detail follows magnification; pxPerUnit is pixels per scene unit at the focal plane. */
  lod(pxPerUnit: number) { if (!this.autoLod || Math.abs(Math.log(pxPerUnit / (this.lodAt || 1e-9))) < 0.08) return; this.lodAt = pxPerUnit; for (const p of this.parts) setLod(p.mesh, pxPerUnit); }
  apply(mode: Mode) {
    if (mode === this.mode) return; this.mode = mode; const proj = isProjection(mode), sem = mode === Mode.SEM;
    for (const p of this.parts) {
      const m = p.mat; p.mesh.visible = p.on && !(proj && p.role === 'front') && !(sem && (p.internal || p.role === 'back')) && !(p.only && !p.only.includes(mode)) && !p.hide?.includes(mode);
      if (m.userData.custom) { m.userData.custom(mode, m); continue; }
      m.blendDst = m.blendDstAlpha = proj ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor; m.depthTest = !proj; m.depthWrite = proj ? false : sem ? true : p.dw; m.side = proj ? THREE.DoubleSide : sem ? (p.side === THREE.BackSide ? THREE.FrontSide : p.side) : p.side;
    }
  }
}
