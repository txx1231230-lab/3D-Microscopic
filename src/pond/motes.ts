import * as THREE from 'three';
import { COMMON, Mode, isProjection, shared, type PartSet } from '../engine/material';
import { Rng } from '../engine/core';

/**
 * Suspended particles in endless wrap-around boxes, one box per size class, so there is always Brownian
 * matter in view at any magnification. Defocused grains are drawn as real bokeh discs with a bright rim.
 */
export function motes(parent: THREE.Object3D, parts: PartSet, rng: Rng, o: { n: number; box: number; r: [number, number]; brown: number; drift: number; colors: number[]; gain?: number; fov: [number, number]; hollow?: number }) {
  const g = new THREE.BufferGeometry(); const p = new Float32Array(o.n * 3), a = new Float32Array(o.n * 4), c = new Float32Array(o.n * 3); const C = new THREE.Color();
  for (let i = 0; i < o.n; i++) { p[i * 3] = rng.next(); p[i * 3 + 1] = rng.next(); p[i * 3 + 2] = rng.next(); a[i * 4] = o.r[0] * Math.pow(o.r[1] / o.r[0], Math.pow(rng.next(), 2.2)); a[i * 4 + 1] = rng.next(); a[i * 4 + 2] = rng.range(0.4, 1); a[i * 4 + 3] = rng.next(); C.set(rng.pick(o.colors)); c[i * 3] = C.r; c[i * 3 + 1] = C.g; c[i * 3 + 2] = C.b; }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aA', new THREE.BufferAttribute(a, 4)); g.setAttribute('aC', new THREE.BufferAttribute(c, 3));
  const m = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, uniforms: { ...shared, uC: { value: new THREE.Vector3() }, uBox: { value: o.box }, uBr: { value: new THREE.Vector2(o.brown, o.drift) }, uFade: { value: 1 }, uGain: { value: o.gain ?? 1 } },
    vertexShader: '#define SHARP_NOISE\n' + COMMON + `in vec4 aA; in vec3 aC; uniform vec3 uC; uniform float uBox,uFade,uGain; uniform vec2 uBr; out vec3 vC; out vec4 vD; out float vR;
void main(){ float t=uTime; vec3 b=position*uBox; b+=uBr.y*vec3(t*.7+sin(t*.13+aA.y*9.)*6.,sin(t*.09+aA.w*7.)*5.-t*.3*aA.z,cos(t*.11+aA.y*5.)*6.); 
 vec3 j=vec3(n1(vec3(position.xy*7.+t*.55,aA.y)),n1(vec3(position.yz*7.+t*.55,aA.w)),n1(vec3(position.zx*7.-t*.5,aA.y+.3))); j+=.5*vec3(n1(vec3(position.xy*3.+t*1.9,aA.w)),n1(vec3(position.yz*3.-t*1.8,aA.y)),n1(vec3(position.zx*3.+t*2.,aA.w))); b+=j*uBr.x;
 vec3 q=mod(b-uC+uBox*.5,uBox)-uBox*.5; vec3 e=abs(q)/(uBox*.5); float ed=smoothstep(1.,.86,max(e.x,max(e.y,e.z))); vec4 vp=viewMatrix*vec4(q+uC,1.); float z=-vp.z; float px=uPx*z/uFocus; float r=aA.x/max(px,1e-6); float coc=min(abs(cocOf(z)),26.); float R=max(r,.75)+coc; float en=(max(r*r,.12))/(R*R); 
 vR=R; vC=aC; vD=vec4(min(en*aA.z*3.2,.9)*ed*uFade*uGain,coc/R,aA.y,r/R); float f=exp(-max(z-uFog.x,0.)*uFog.y*.6); vD.x*=f; vD.x*=smoothstep(uFocus*.06,uFocus*.3,z); gl_Position=projectionMatrix*vp; gl_PointSize=min(R*2.+2.,140.); }`,
    fragmentShader: COMMON + `in vec3 vC; in vec4 vD; in float vR; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
void main(){ vec2 q=(gl_PointCoord-.5)*2.*(vR+1.)/vR; float d=length(q); float aa=1.5/max(vR,1.); float disc=smoothstep(1.+aa*.5,1.-aa,d); if(disc<=0.) discard; float ring=smoothstep(1.-max(.2,aa*2.),1.-aa,d); float sh=mix(1.-.25*d*d,.62+.95*ring,vD.y); float a=vD.x*disc*sh; float hi=smoothstep(.55,.0,length(q-vec2(-.25,.3)))*(1.-vD.y);
 if(uMode==0){ vec3 c=vC*(uAmbHi*.8+uKeyCol*.32+uRing*.42)*(1.+hi*1.6); o0=vec4(c*a,a*.55); o1=vec4(0.,0.,0.,a*.55); return; }
 if(uMode==6){ if(vD.y>.6||d>1.) discard; float z=sqrt(max(0.,1.-d*d)); vec3 n=vec3(q.x,-q.y,z); float y=.2+.3*(dot(n,uDetV)*.5+.5)+.8*pow(1.-z,2.4); o0=vec4(vec3(y)*min(1.,vD.x*3.),min(1.,vD.x*3.)); o1=vec4(0.,0.,0.,o0.a); return; }
 if(uMode==1) o0=vec4((1.-vC*.6)*a*1.1*(mix(1.,ring*2.-.3,.5)),a*.4*(1.-ring)); else if(uMode==2) o0=vec4(vC*a*1.7,0.); else if(uMode==3||uMode==4) o0=vec4(vec3(a*.12),a*1.9*(1.-d*.7)); else if(uMode==5) o0=vec4(vC*vec3(.25,.6,.5)*a*step(.8,vD.z)*1.2,0.); else o0=vec4(vec3(a*.7),0.); o1=vec4(0.); }`,
  });
  m.blending = THREE.CustomBlending; m.blendSrc = m.blendSrcAlpha = THREE.OneFactor; m.blendDst = m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  m.userData.custom = (mode: Mode, mm: THREE.ShaderMaterial) => { const p2 = isProjection(mode); mm.blendDst = mm.blendDstAlpha = p2 ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor; mm.depthTest = !p2; };
  const pts = new THREE.Points(g, m); pts.renderOrder = 900; const grp = new THREE.Group(); grp.renderOrder = 5000; grp.add(pts); parent.add(grp); parts.add(pts);
  return { mesh: pts, update(center: THREE.Vector3, fov: number) { (m.uniforms.uC!.value as THREE.Vector3).copy(center); const [hi, lo] = o.fov; const f = Math.min(1, Math.max(0, (Math.log(hi) - Math.log(fov)) / 0.7)) * Math.min(1, Math.max(0, (Math.log(fov) - Math.log(lo)) / 0.7)); m.uniforms.uFade!.value = f; grp.visible = f > 0.01; } };
}
