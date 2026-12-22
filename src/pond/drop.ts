import * as THREE from 'three';
import { Stage, LOOK, tx } from '../engine/stage';
import { COMMON, Mode, shared } from '../engine/material';
import { V3 } from '../engine/core';

/** The whole drop on its glass slide, ray traced analytically: a spherical cap that refracts the light table and focuses a caustic. */
export class Drop extends Stage {
  key = 'drop'; title = tx('A drop of pond water', '一滴池水'); note = tx('', ''); private u = { uInv: { value: new THREE.Matrix4() }, uAsp: { value: 1.7 }, uTan: { value: Math.tan(Math.PI / 12) }, uOpen: { value: 0 } };
  constructor() { super(); this.unit = 1000; this.minFov = 1000; this.look = { ...LOOK, bgA: 0x052730, bgB: 0x010508, bloom: 1, aperture: 0, fogStart: 99 }; }
  build() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: { ...shared, ...this.u },
      vertexShader: 'out vec2 vP; void main(){ vP=position.xy; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: '#define SHARP_NOISE\n' + COMMON + /* glsl */ `
in vec2 vP; uniform mat4 uInv; uniform float uAsp,uTan,uOpen; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
const float R=4.6, H=2.55, RB=4.15; // cap: base radius RB, height H (mm)
const vec3 L=vec3(-.36,.78,-.52);
float sr(){ return (RB*RB+H*H)/(2.*H); }
vec2 sph(vec3 o,vec3 d,vec3 c,float r){ vec3 q=o-c; float b=dot(q,d),h=b*b-dot(q,q)+r*r; if(h<0.) return vec2(1e9,-1e9); h=sqrt(h); return vec2(-b-h,-b+h); }
// Dark-field slide: velvet blue table, soft window, frosted slide edge
vec3 sky(vec3 d){ vec3 c=mix(vec3(.003,.010,.016),vec3(.012,.05,.066),sat(d.y*.8+.3)); vec3 l=normalize(L); float s=dot(d,l); vec3 u=normalize(cross(l,vec3(0.,1.,0.))),w=cross(u,l); vec2 q=vec2(dot(d,u),dot(d,w))/max(s,.05); float win=s>0.?smoothstep(.36,.30,abs(q.x))*smoothstep(.27,.21,abs(q.y)):0.; win*=.35+.65*smoothstep(.012,.03,abs(q.x))*smoothstep(.012,.03,abs(q.y)); c+=vec3(1.,.93,.8)*win*7.; float b=pow(sat(dot(d,normalize(vec3(.75,.35,.5)))),14.); c+=vec3(.25,.7,.95)*b*.7; return c; }
vec3 table(vec3 d){ vec3 c=mix(vec3(.003,.010,.016),vec3(.012,.05,.066),sat(d.y*.8+.3)); float s=max(dot(d,normalize(L)),0.); return c+vec3(1.,.9,.72)*(pow(s,60.)*.8+pow(s,9.)*.16); } // satin reflection of the lamp in frosted glass
float caus(vec2 p){ // light bent by the cap gathers opposite the lamp into a cusp
  vec2 dir=normalize(-L.xz); vec2 c=p-dir*2.3; float a=dot(c,dir),b=dot(c,vec2(-dir.y,dir.x)); float t=uTime*.1; vec2 wob=.10*vec2(n1(vec3(p*.05,t)),n1(vec3(p.yx*.05+.4,t))); a+=wob.x; b+=wob.y; float g=max(2.5-a,0.); float e=.13*pow(g,1.5)+.03; float x=abs(b)/e; float I=x<1.?.22+.30/sqrt(max(1.-x*x,.10)):.95*exp(-(x-1.)*e*5.); I*=1./(e+.32); I*=smoothstep(-3.4,1.2,a)*smoothstep(3.3,2.4,a); I+=.9*exp(-((a-2.45)*(a-2.45)+b*b)*9.); float v=1.-abs(n1(vec3(p*.13,t*1.4))+n1(vec3(p.yx*.19+.4,t*1.7)))*1.7; return I*(.88+.3*sat(v)*sat(v)); }
vec3 slide(vec3 p){ float r=length(p.xz); vec3 c=vec3(.0035,.013,.018); float g=n1(vec3(p.xz*.05,.3)); c*=1.+.6*g; c+=vec3(.006,.02,.024)*exp(-r*.10); float sh=smoothstep(RB*1.02,RB*1.5,length(p.xz-normalize(-L.xz)*1.6)); c*=.35+.65*sh; float ed=smoothstep(.10,.0,abs(abs(p.z)-12.5)); c+=vec3(.08,.22,.24)*ed*.4; return c; }
vec3 inner(vec3 o,vec3 d,float len){ // turbid green water with sparse living specks
  vec3 acc=vec3(0.); float st=len/9.; float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); for(int i=0;i<9;i++){ vec3 p=o+d*(float(i)+j)*st; float n=fbm(p*.085+vec3(0.,uTime*.004,0.)); float up=sat(p.y/H); acc+=vec3(.010,.060,.050)*(.55+.9*n)*(.35+up)*st*.42; }
  for(int k=0;k<3;k++){ float s=k==0?1.15:k==1?2.1:3.7; for(int i=0;i<4;i++){ float t=(float(i)+.5)/4.*len; vec3 p=(o+d*t)*s; vec3 id=floor(p); vec3 h=vec3(h11(dot(id,vec3(1.,57.,113.))+float(k)*7.),h11(dot(id,vec3(57.,113.,1.))+3.),h11(dot(id,vec3(113.,1.,57.))+5.)); if(h.x>.34) continue; vec3 c=id+.5+.33*sin(vec3(6.28)*h+uTime*(.25+h.yzx*.5)); vec3 q=c-p; float tc=dot(q,d); vec3 e=q-d*tc; float rr=mix(.016,.085,h.y*h.y); float v=exp(-dot(e,e)/(rr*rr)*1.8); vec3 col=h.z<.4?vec3(.42,.80,.34):h.z<.6?vec3(.95,.78,.46):vec3(.62,.86,.84); acc+=col*v*(.05+3.2*h.x*h.x)*exp(-dot(p/s-o,p/s-o)*.02); } }
  return acc; }
void main(){ if(uMode!=0&&uMode!=6){ o0=vec4(uMode==5||uMode==2?vec3(0.):vec3(.2),0.); o1=vec4(0.); return; }
  vec3 ro=(uInv*vec4(0.,0.,0.,1.)).xyz; vec3 rd=normalize((uInv*vec4(vP.x*uAsp*uTan,vP.y*uTan,-1.,0.)).xyz); float s=sr(); vec3 C=vec3(0.,H-s,0.); vec2 h=sph(ro,rd,C,s); float tg=rd.y<-1e-4?-ro.y/rd.y:1e9; vec3 c; float co=0.; float te=h.x>0.?h.x:0.; vec3 pe=ro+rd*te; bool hit=h.y>0.&&pe.y>=0.;
  if(hit){ vec3 N=normalize(pe-C); N=normalize(N+.006*vec3(n1(pe*.12+uTime*.02),0.,n1(pe.zxy*.12-uTime*.02))); vec3 T=refract(rd,N,1./1.333); float F=.02+.98*pow(1.-max(dot(-rd,N),0.),5.); float tb=T.y<-1e-4?-pe.y/T.y:1e9; float tx=sph(pe+T*1e-3,T,C,s).y; float len=min(tb,tx); vec3 q=pe+T*len; vec3 w; if(tb<=tx){ w=slide(q)*.9; w+=vec3(1.,.86,.6)*caus(q.xz)*.34; } else { vec3 N2=-normalize(q-C); vec3 T2=refract(T,N2,1.333); w=dot(T2,T2)<.01?slide(vec3(q.xz*1.4,0.).xzy)*2.+vec3(.004,.03,.03):sky(T2)*.75; }
    vec3 ab=exp(-len*vec3(.17,.05,.075)); c=w*ab+inner(pe,T,len); c=mix(c,sky(reflect(rd,N)),F); float rim=pow(1.-max(dot(-rd,N),0.),3.); c+=vec3(.10,.36,.42)*rim*.35; }
  else if(tg<1e8){ vec3 p=ro+rd*tg; float r=length(p.xz); c=slide(p); c+=vec3(1.,.82,.55)*caus(p.xz)*smoothstep(RB*.98,RB*1.05,r)*.55; c+=vec3(.25,.75,.8)*exp(-pow((r-RB)*9.,2.))*.12; float F=.04+.5*pow(1.-max(-rd.y,0.),5.); c=mix(c,table(reflect(rd,vec3(0.,1.,0.))),F); co=clamp((tg-length(ro-vec3(0.,1.,0.)))*1.6,-14.,18.); c=mix(c,vec3(.002,.008,.012),smoothstep(10.,40.,r)); }
  else { c=sky(rd)*.3; co=18.; }
  if(uMode==6) c=vec3(lum(c)); o0=vec4(max(c,0.),1.); o1=vec4(co,0.,0.,1.); }
` });
    m.userData.custom = () => {}; const q = new THREE.Mesh(g, m); q.renderOrder = 5; q.frustumCulled = false; this.scene.add(q); this.parts.add(q); void Mode; void V3;
  }
  override update(_dt: number, _t: number, _fov: number, cam: THREE.PerspectiveCamera) { this.u.uInv.value.copy(cam.matrixWorld); this.u.uAsp.value = cam.aspect; }
}
