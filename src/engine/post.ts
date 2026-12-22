import * as THREE from 'three';
import { Mode, isProjection } from './material';
import { applyLook, type Stage } from './stage';

const VS = 'out vec2 tuv; void main(){ tuv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }';
// Meters the field like a camera would: additive modes integrate depth, so thick specimens need a shorter exposure
const VS_METER = 'uniform sampler2D tM; uniform int uMode; flat out float kx; out vec2 tuv; void main(){ tuv=position.xy*.5+.5; kx=1.; if(uMode==2||uMode==5){ float s=0.; for(int y=0;y<5;y++)for(int x=0;x<8;x++){ vec3 c=clamp(textureLod(tM,(vec2(x,y)+.5)/vec2(8.,5.),0.).rgb,0.,40.); s+=dot(c,vec3(.33)); } s/=40.; kx=uMode==2?clamp(.21/(s+.02),.02,1.7):clamp(.13/(s+.015),.02,1.5); } gl_Position=vec4(position.xy,0.,1.); }';
const HEAD = 'precision highp float; in vec2 tuv; layout(location=0) out vec4 o; \n#define uv tuv\n#define sat(x) clamp(x,0.,1.)\nfloat ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }\nfloat hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }\nfloat lum(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }\n';
const pass = (fs: string, u: Record<string, THREE.IUniform>, vs = VS) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: vs, fragmentShader: HEAD + fs, uniforms: u, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
const U = (v: unknown = null) => ({ value: v as any });

export interface Layer { stage: Stage; mode: Mode; cam: THREE.PerspectiveCamera; fov: number; dist: number; time: number; colorize: number; defocus: number }

export class Compositor {
  scene!: THREE.WebGLRenderTarget; dev!: THREE.WebGLRenderTarget; out!: THREE.WebGLRenderTarget[]; half!: THREE.WebGLRenderTarget; tile!: THREE.WebGLRenderTarget[]; ao!: THREE.WebGLRenderTarget[]; blur!: THREE.WebGLRenderTarget[]; bloom!: THREE.WebGLRenderTarget[];
  w = 0; h = 0; samples = 4; dofQuality = 1; apertureScale = 1;
  private fs = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))); private fsc = new THREE.Scene(); private cam = new THREE.Camera();
  constructor(private r: THREE.WebGLRenderer) { this.fs.frustumCulled = false; this.fsc.add(this.fs); r.autoClear = false; }

  private mAO = pass(`uniform sampler2D tD; uniform vec4 uP; uniform vec2 uPx; uniform float uR,uNear,uFar; // uP: tan half fov x,y
float lin(float d){ return uNear*uFar/(uFar-d*(uFar-uNear)); }
vec3 vp(vec2 u){ float z=lin(textureLod(tD,u,0.).r); return vec3((u*2.-1.)*uP.xy*z,-z); }
void main(){ vec3 p=vp(uv); if(-p.z>uFar*.98){ o=vec4(1.,-p.z,0.,1.); return; }
  vec3 dx1=vp(uv+vec2(uPx.x,0.))-p,dx2=p-vp(uv-vec2(uPx.x,0.)),dy1=vp(uv+vec2(0.,uPx.y))-p,dy2=p-vp(uv-vec2(0.,uPx.y));
  vec3 n=normalize(cross(abs(dx1.z)<abs(dx2.z)?dx1:dx2,abs(dy1.z)<abs(dy2.z)?dy1:dy2));
  float a0=ign(gl_FragCoord.xy)*6.2831; float occ=0.; vec2 rs=uR/(-p.z*uP.xy)*.5; float cl=min(1.,.22/max(rs.x,rs.y)); rs*=cl;
  for(int i=0;i<14;i++){ float k=(float(i)+.5)/14.; float a=a0+float(i)*2.39996; vec2 s=uv+vec2(cos(a),sin(a))*rs*k*mix(1.,k,.4); vec3 v=vp(s)-p; float d=length(v)+1e-6; float f=sat(1.-d/(uR*cl*1.6)); occ+=max(0.,dot(v/d,n)-.06)*f*f*(3.-2.*f); }
  o=vec4(sat(1.-occ/14.*3.4),-p.z,0.,1.); }`, { tD: U(), uP: U(new THREE.Vector4()), uPx: U(new THREE.Vector2()), uR: U(1), uNear: U(1), uFar: U(1) });
  private mAOBlur = pass(`uniform sampler2D tA; uniform vec2 uD; void main(){ vec2 c=textureLod(tA,uv,0.).rg; float s=0.,w=0.; for(int i=-3;i<=3;i++){ vec2 q=textureLod(tA,uv+uD*float(i),0.).rg; float k=exp(-float(i*i)*.14)*exp(-abs(q.g-c.g)/c.g*90.); s+=q.r*k; w+=k; } o=vec4(s/w,c.g,0.,1.); }`, { tA: U(), uD: U(new THREE.Vector2()) });
  private mDown4 = pass(`uniform sampler2D tA; uniform vec2 uPx; void main(){ vec4 s=vec4(0.); for(int y=0;y<2;y++)for(int x=0;x<2;x++) s+=textureLod(tA,uv+(vec2(x,y)-.5)*uPx*2.,0.); o=s*.25; }`, { tA: U(), uPx: U(new THREE.Vector2()) });
  private mGauss = pass(`uniform sampler2D tA; uniform vec2 uD; void main(){ vec4 s=vec4(0.); float w=0.; for(int i=-6;i<=6;i++){ float k=exp(-float(i*i)/14.); s+=textureLod(tA,uv+uD*float(i),0.)*k; w+=k; } o=s/w; }`, { tA: U(), uD: U(new THREE.Vector2()) });

  /** Turns the accumulated optics into what each instrument would show. */
  private mDevelop = pass(`flat in float kx; uniform sampler2D tC,tA,tAO,tBl; uniform int uMode; uniform float uAO,uExp,uDef,uCol,uSeed; uniform vec2 uPx;
void main(){ vec4 c=textureLod(tC,uv,0.), a=textureLod(tA,uv,0.); float coc=a.a>1e-3?a.r/a.a:(uMode==0?30.:0.); vec2 v=uv-.5; float vg=dot(v,v); vec3 r;
  if(uMode==0){ r=c.rgb*uExp; if(uAO>0.){ float ao=textureLod(tAO,uv,0.).r; r*=mix(vec3(1.),mix(vec3(ao*ao),vec3(ao),clamp(r*1.4,0.,1.)),uAO); } }
  else if(uMode==6){ float ao=uAO>0.?textureLod(tAO,uv,0.).r:1.; r=c.rgb*mix(1.,ao*ao,.85); }
  else if(uMode==1){ float g=textureLod(tC,uv+uPx*vec2(1.3,1.3),0.).a-textureLod(tC,uv-uPx*vec2(1.3,1.3),0.).a; vec3 bg=vec3(.86,.865,.835)*(1.-vg*.75); r=bg*exp(-max(c.rgb,0.)*1.25)*(1.+clamp(g*.9,-.45,.4)/(1.+coc*coc*.12)); }
  else if(uMode==2){ vec2 g=vec2(textureLod(tC,uv+vec2(uPx.x,0.)*1.4,0.).a-textureLod(tC,uv-vec2(uPx.x,0.)*1.4,0.).a,textureLod(tC,uv+vec2(0.,uPx.y)*1.4,0.).a-textureLod(tC,uv-vec2(0.,uPx.y)*1.4,0.).a); r=max(c.rgb,0.)*.55*kx+vec3(.82,.93,1.)*min(length(g)*.34,.9)*min(kx+.25,1.); r=r/(1.+lum(r)*.55); r+=vec3(.0018,.0028,.0045); }
  else if(uMode==3){ vec4 b=textureLod(tBl,uv,0.); float ph=c.a-b.a; ph=ph/(1.+abs(ph)*.55); vec3 ab=max(c.rgb,0.); float i=.34-ph*.42; i+=pow(max(-ph,0.),1.3)*.9; r=max(i,.012)*vec3(.92,1.,1.02)*exp(-ab*.42)*(1.-vg*.5); }
  else if(uMode==4){ vec2 s=uPx*1.5; float g=textureLod(tC,uv+s*vec2(1.,-1.),0.).a-textureLod(tC,uv-s*vec2(1.,-1.),0.).a; g+=.5*(textureLod(tC,uv+s*2.5*vec2(1.,-1.),0.).a-textureLod(tC,uv-s*2.5*vec2(1.,-1.),0.).a); g=g*1.15/(1.+abs(g)*1.1); r=vec3(.235,.27,.335)*(1.+g*1.7)*exp(-max(c.rgb,0.)*.75)*(1.-vg*.55); r=max(r,vec3(.004)); }
  else if(uMode==5){ r=max(c.rgb,0.)*1.5*kx; r+=vec3(.0015,.002,.006); }
  else { vec3 d=max(c.rgb,0.)*.4; for(int i=0;i<4;i++){ float a=float(i)*1.5708+.6; d+=max(textureLod(tC,uv+vec2(cos(a),sin(a))*uPx*1.25,0.).rgb,0.)*.15; } vec2 gp=gl_FragCoord.xy; float gn=hash(floor(gp*.5))*.5+hash(floor(gp*.5+vec2(17.,3.)))*.3+hash(floor(gp*.23+5.))*.35-.57; d*=1.+gn*.55; d+=max(gn,0.)*.09+.035; vec3 bg=mix(vec3(.74),vec3(.80,.79,.75),uCol)*(1.-vg*.45); r=bg*exp(-d*1.12); }
  if(!(r.r<1e4&&r.g<1e4&&r.b<1e4&&coc<1e4)){ r=vec3(0.); coc=0.; } coc*=smoothstep(.7,2.8,abs(coc)); coc+=sign(coc+.001)*uDef; if(uMode==0||uMode==6) coc=clamp(coc,-44.,44.); o=vec4(r,coc); }`,
    { tC: U(), tA: U(), tAO: U(), tBl: U(), uMode: U(0), uAO: U(0), uExp: U(1), uDef: U(0), uCol: U(0), uSeed: U(0), uPx: U(new THREE.Vector2()), tM: U() }, VS_METER);

  /** Golden-angle gather; signed CoC keeps sharp foregrounds from bleeding into blurred water. */
  private mTile = pass(`uniform sampler2D tC; uniform vec2 uPx; void main(){ float m=0.; for(int y=0;y<8;y++)for(int x=0;x<8;x++) m=max(m,abs(textureLod(tC,uv+(vec2(x,y)-3.5)*uPx,0.).a)); o=vec4(m,0.,0.,1.); }`, { tC: U(), uPx: U(new THREE.Vector2()) });
  private mDilate = pass(`uniform sampler2D tC; uniform vec2 uPx; void main(){ float m=0.; for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){ float v=textureLod(tC,uv+vec2(x,y)*uPx,0.).r; float d=max(length(vec2(x,y))-1.42,0.)*16.; if(v+1.>=d) m=max(m,v); } o=vec4(m,0.,0.,1.); }`, { tC: U(), uPx: U(new THREE.Vector2()) });
  private mDof = pass(`uniform sampler2D tC,tT; uniform vec2 uPx; uniform float uMax,uStep,uHi; void main(){ vec4 c=textureLod(tC,uv,0.); float mx=min(textureLod(tT,uv,0.).r+1.5,uMax); if(mx<2.){ o=c; return; } vec3 col=c.rgb; float tot=1.,cs=abs(c.a); float ang=ign(gl_FragCoord.xy)*6.2831; float us=max(uStep,mx*.092); float rad=us; 
  for(int i=0;i<64;i++){ if(rad>mx) break; vec4 s=textureLod(tC,uv+vec2(cos(ang),sin(ang))*uPx*rad,0.); float ss=abs(s.a); if(s.a>c.a) ss=min(ss,cs*2.); float m=smoothstep(rad-.8,rad+.8,ss); vec3 sc=s.rgb*(1.+lum(s.rgb)*uHi*m); col+=mix(col/tot,sc,m); tot+=1.; ang+=2.39996; rad+=us/rad*us; }
  o=vec4(col/tot,c.a); }`, { tC: U(), tT: U(), uPx: U(new THREE.Vector2()), uMax: U(24), uStep: U(1.6), uHi: U(0.35) });
  private mMerge = pass(`uniform sampler2D tC,tH; uniform vec2 uPx; void main(){ vec4 c=textureLod(tC,uv,0.); vec4 h=vec4(0.); h+=textureLod(tH,uv+uPx*vec2(.6,.2),0.)+textureLod(tH,uv+uPx*vec2(-.2,.6),0.)+textureLod(tH,uv+uPx*vec2(-.6,-.2),0.)+textureLod(tH,uv+uPx*vec2(.2,-.6),0.); h*=.25; float d=max(abs(c.a),abs(h.a)*.8); o=vec4(mix(c.rgb,h.rgb,smoothstep(.9,2.6,d)),1.); }`, { tC: U(), tH: U(), uPx: U(new THREE.Vector2()) });
  private mBD = pass(`uniform sampler2D tA; uniform vec2 uPx; uniform float uFirst; void main(){ vec3 s=textureLod(tA,uv,0.).rgb*4.; s+=textureLod(tA,uv+uPx*vec2(-1.,-1.),0.).rgb+textureLod(tA,uv+uPx*vec2(1.,-1.),0.).rgb+textureLod(tA,uv+uPx*vec2(-1.,1.),0.).rgb+textureLod(tA,uv+uPx*vec2(1.,1.),0.).rgb; s/=8.; if(uFirst>0.){ float l=max(s.r,max(s.g,s.b)); s*=smoothstep(.35,1.6,l); s=min(s,vec3(8.)); } o=vec4(s,1.); }`, { tA: U(), uPx: U(new THREE.Vector2()), uFirst: U(0) });
  private mBU = pass(`uniform sampler2D tA,tB; uniform vec2 uPx; void main(){ vec3 s=vec3(0.); for(int i=0;i<8;i++){ float a=float(i)*.7854; s+=textureLod(tA,uv+vec2(cos(a),sin(a))*uPx*1.2,0.).rgb; } s=s/8.; o=vec4(textureLod(tB,uv,0.).rgb+s*.85,1.); }`, { tA: U(), tB: U(), uPx: U(new THREE.Vector2()) });

  private mFinal = pass(`uniform sampler2D tA,tB,tBloom; uniform float uMix,uTime,uAsp,uScan; uniform vec4 uPA,uPB; // tone amount, bloom, grain, ca
uniform vec2 uPx;
vec3 agx(vec3 v){ const mat3 M=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104); const mat3 I=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116);
  v=M*max(v,1e-6); v=clamp((log2(v)+12.47393)/(4.026069+12.47393),0.,1.); vec3 x2=v*v,x4=x2*x2; v=15.5*x4*x2-40.14*x4*v+31.96*x4-6.868*x2*v+.4298*x2+.1191*v-.00232; float l=lum(v); v=pow(max(v,0.),vec3(1.22))*1.03; v=mix(vec3(lum(v)),v,1.32); v=I*v; return pow(max(v,0.),vec3(2.2)); }
vec3 srgb(vec3 c){ c=clamp(c,0.,1.); return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c)); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y); }
vec3 tap(sampler2D t,vec2 u,float ca){ vec2 d=(u-.5); float k=dot(d,d)*ca; return vec3(textureLod(t,u-d*k,0.).r,textureLod(t,u,0.).g,textureLod(t,u+d*k,0.).b); }
void main(){ vec2 v=(uv-.5)*vec2(uAsp,1.); float m=0.; float line=0.;
  if(uMix>0.){ if(uScan>.5){ float y=1.-uv.y; float x=uMix*1.12; m=smoothstep(x,x-.012,y); line=exp(-abs(y-x)*90.)*step(.001,uMix)*(1.-uMix); if(uScan>1.5) line*=.0; }
    else { float n=vn(v*5.+3.)*.6+vn(v*13.)*.4; float r=length(v)*.92+n*.2; m=1.-smoothstep(uMix*1.55-.32,uMix*1.55,r); m=clamp(m,0.,1.); } }
  vec4 P=mix(uPA,uPB,m); vec3 c=vec3(0.); if(m<1.) c+=tap(tA,uv,P.w)*(1.-m); if(m>0.) c+=tap(tB,uv,P.w)*m;
  c+=textureLod(tBloom,uv,0.).rgb*P.y; c+=vec3(.7,.9,1.)*line*.35;
  float vg=dot(v,v); c*=mix(1.,1.-vg*.32,P.x); vec3 t=mix(c,agx(c),P.x); t=srgb(t);
  float g=hash(gl_FragCoord.xy+fract(uTime*7.13)*917.)+hash(gl_FragCoord.xy*1.37+fract(uTime*3.7)*331.)-1.; t+=g*P.z; o=vec4(t,1.); }`,
    { tA: U(), tB: U(), tBloom: U(), uMix: U(0), uTime: U(0), uAsp: U(1.7), uScan: U(0), uPA: U(new THREE.Vector4()), uPB: U(new THREE.Vector4()), uPx: U(new THREE.Vector2()) });

  private rt(w: number, h: number, type: THREE.TextureDataType = THREE.HalfFloatType) { const t = new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }); return t; }
  resize(w: number, h: number) {
    w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h)); if (w === this.w && h === this.h && this.scene?.samples === this.samples) return; this.dispose(); this.w = w; this.h = h;
    this.scene = new THREE.WebGLRenderTarget(w, h, { count: 2, type: THREE.HalfFloatType, samples: this.samples, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
    this.scene.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.dev = this.rt(w, h); this.out = [this.rt(w, h), this.rt(w, h)]; this.half = this.rt(w / 2, h / 2); this.tile = [this.rt(Math.ceil(w / 16), Math.ceil(h / 16), THREE.HalfFloatType), this.rt(Math.ceil(w / 16), Math.ceil(h / 16), THREE.HalfFloatType)]; this.ao = [this.rt(w / 2, h / 2), this.rt(w / 2, h / 2)]; this.blur = [this.rt(w / 4, h / 4), this.rt(w / 4, h / 4)];
    this.bloom = []; for (let i = 0, a = w / 4, b = h / 4; i < 5; i++, a /= 2, b /= 2) { this.bloom.push(this.rt(a, b), this.rt(a, b)); }
  }
  dispose() { for (const t of [this.scene, this.dev, this.half, ...(this.out ?? []), ...(this.tile ?? []), ...(this.ao ?? []), ...(this.blur ?? []), ...(this.bloom ?? [])]) t?.dispose(); }
  private run(m: THREE.ShaderMaterial, t: THREE.WebGLRenderTarget | null) { this.fs.material = m; this.r.setRenderTarget(t); this.r.render(this.fsc, this.cam); }

  layer(L: Layer, slot: 0 | 1) {
    const r = this.r, { stage, mode } = L; stage.parts.apply(mode); applyLook(stage, L.cam, mode, L.fov, this.h, L.time, L.colorize, L.dist, this.apertureScale);
    stage.parts.lod(this.h / (L.fov / 1.6 / stage.unit)); r.setRenderTarget(this.scene); r.setClearColor(0, 0); r.clear(true, true, false); r.render(stage.scene, L.cam);
    const proj = isProjection(mode); const ao = proj ? 0 : mode === Mode.SEM ? 1 : stage.look.ao; const px = [1 / this.w, 1 / this.h] as const;
    if (ao > 0) { const u = this.mAO.uniforms; const ty = Math.tan((L.cam.fov * Math.PI) / 360); u.tD!.value = this.scene.depthTexture; u.uP!.value.set(ty * L.cam.aspect, ty, 0, 0); u.uPx!.value.set(px[0], px[1]); u.uR!.value = (L.fov / stage.unit) * 0.045; u.uNear!.value = L.cam.near; u.uFar!.value = L.cam.far; this.run(this.mAO, this.ao[0]!);
      const b = this.mAOBlur.uniforms; b.tA!.value = this.ao[0]!.texture; b.uD!.value.set(2 * px[0], 0); this.run(this.mAOBlur, this.ao[1]!); b.tA!.value = this.ao[1]!.texture; b.uD!.value.set(0, 2 * px[1]); this.run(this.mAOBlur, this.ao[0]!); }
    if (mode === Mode.Phase) { this.mDown4.uniforms.tA!.value = this.scene.textures[0]; this.mDown4.uniforms.uPx!.value.set(px[0], px[1]); this.run(this.mDown4, this.blur[0]!); const g = this.mGauss.uniforms; for (const k of [1, 1.7]) { g.tA!.value = this.blur[0]!.texture; g.uD!.value.set(4 * px[0] * k, 0); this.run(this.mGauss, this.blur[1]!); g.tA!.value = this.blur[1]!.texture; g.uD!.value.set(0, 4 * px[1] * k); this.run(this.mGauss, this.blur[0]!); } }
    if (mode === Mode.Darkfield || mode === Mode.Fluorescence) { let s = this.scene.textures[0]!, sw = this.w, sh = this.h; for (const i of [0, 4, 8]) { const u = this.mDown4.uniforms; u.tA!.value = s; u.uPx!.value.set(1 / sw, 1 / sh); const t = this.bloom[i]!; this.run(this.mDown4, t); s = t.texture; sw = t.width; sh = t.height; } this.mDevelop.uniforms.tM!.value = s; }
    const d = this.mDevelop.uniforms; d.tC!.value = this.scene.textures[0]; d.tA!.value = this.scene.textures[1]; d.tAO!.value = this.ao[0]!.texture; d.tBl!.value = this.blur[0]!.texture; d.uMode!.value = mode; d.uAO!.value = ao; d.uExp!.value = stage.look.exposure; d.uDef!.value = L.defocus; d.uCol!.value = L.colorize; d.uPx!.value.set(px[0], px[1]); this.run(this.mDevelop, this.dev);
    { const t = this.mTile.uniforms; t.tC!.value = this.dev.texture; t.uPx!.value.set(2 / this.w, 2 / this.h); this.run(this.mTile, this.tile[0]!); const v = this.mDilate.uniforms; v.tC!.value = this.tile[0]!.texture; v.uPx!.value.set(1 / this.tile[0]!.width, 1 / this.tile[0]!.height); this.run(this.mDilate, this.tile[1]!); }
    const q = this.mDof.uniforms; q.tT!.value = this.tile[1]!.texture; q.tC!.value = this.dev.texture; q.uPx!.value.set(px[0], px[1]); q.uMax!.value = Math.min(40, 0.03 * this.h); q.uStep!.value = this.dofQuality > 0.8 ? 2.1 : 2.9; q.uHi!.value = mode === Mode.Cine || mode === Mode.Darkfield || mode === Mode.Fluorescence ? 0.35 : 0; // bokeh glints belong to a dark field; on a lit ground they would bleach whatever is out of focus
    this.run(this.mDof, this.half);
    const g = this.mMerge.uniforms; g.tC!.value = this.dev.texture; g.tH!.value = this.half.texture; g.uPx!.value.set(px[0], px[1]); this.run(this.mMerge, this.out[slot]!);
  }
  final(a: Layer, b: Layer | null, mix: number, scan: number, time: number, target: THREE.WebGLRenderTarget | null = null) {
    const par = (L: Layer, v: THREE.Vector4) => { const m = L.mode; v.set(m === Mode.Cine ? 1 : m === Mode.Fluorescence || m === Mode.Darkfield ? 0.55 : 0, m === Mode.Cine ? 0.035 * L.stage.look.bloom : m === Mode.Fluorescence ? 0.1 : m === Mode.Darkfield ? 0.07 : 0, m === Mode.TEM ? 0.05 : m === Mode.SEM ? 0.034 : m === Mode.Fluorescence ? 0.022 : 0.012, m === Mode.TEM || m === Mode.SEM ? 0 : 0.0035); };
    const src = b && mix > 0.5 ? this.out[1]! : this.out[0]!; const n = this.bloom.length / 2;
    for (let i = 0; i < n; i++) { const u = this.mBD.uniforms; const s = i ? this.bloom[(i - 1) * 2]! : src; u.tA!.value = s.texture; u.uPx!.value.set(1 / s.width, 1 / s.height); u.uFirst!.value = i ? 0 : 1; this.run(this.mBD, this.bloom[i * 2]!); }
    let up = this.bloom[(n - 1) * 2]!; for (let i = n - 2; i >= 0; i--) { const u = this.mBU.uniforms; u.tA!.value = up.texture; u.tB!.value = this.bloom[i * 2]!.texture; u.uPx!.value.set(1 / up.width, 1 / up.height); this.run(this.mBU, this.bloom[i * 2 + 1]!); up = this.bloom[i * 2 + 1]!; }
    const f = this.mFinal.uniforms; f.tA!.value = this.out[0]!.texture; f.tB!.value = this.out[1]!.texture; f.tBloom!.value = up.texture; f.uMix!.value = b ? mix : 0; f.uTime!.value = time % 100; f.uAsp!.value = this.w / this.h; f.uScan!.value = scan; par(a, f.uPA!.value); par(b ?? a, f.uPB!.value); this.run(this.mFinal, target);
  }
}
