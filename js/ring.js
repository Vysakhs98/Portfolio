/* The ring: nine glass screens on a black floor. Plain WebGL2, no library.
   Three lights play on it: the studio, the spark that draws the ring, and the visitor's own light (ink.js).
   site.js decides the pose for every scroll position, this file only draws it. */
(function () {
  'use strict';
  const TAU = Math.PI * 2, N = 9, R = 2.8, LIFT = .5, FLOAT = .1, SEG = (TAU / N).toFixed(8);

  /* ---------- small matrix kit (column major) */
  const mul = (a, b) => {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  };
  const T = (x, y, z) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
  const RY = a => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); };
  const RZ = a => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); };
  const RX = a => { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); };
  const pt = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14], m[3] * x + m[7] * y + m[11] * z + m[15]];
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rnd = (a, b, c) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

  /* ---------- shaders */
  const COMMON = `#version 300 es
precision highp float;
const vec3 B=vec3(.095,.024,1.),V=vec3(.235,.050,1.);   // the brand purple, a touch cooler and a touch warmer
uniform sampler2D uInk; uniform vec2 uPx; uniform vec4 uSpark; uniform float uHue;
float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
vec4 fin(vec3 c,float a){return vec4(pow(max(c,0.),vec3(1./2.2))+(hash(gl_FragCoord.xy)-.5)/255.,a);}
vec2 lamp(){vec4 k=texture(uInk,gl_FragCoord.xy*uPx);return vec2(k.r,k.g/max(k.r,.001));}   // the visitor's light at this pixel: how much, which colour
vec3 pen(float h){return mix(vec3(.215,.125,1.),vec3(.345,.200,1.),h);}                    // the colour of a drawing`;

  const PIECE_V = `#version 300 es
precision highp float;
layout(location=0) in vec4 aA; layout(location=1) in vec3 aB;
uniform mat4 uVP,uM; uniform vec3 uHalf; uniform vec2 uRB; uniform float uMirror;
out vec3 vL,vW,vN,vK;
void main(){
  float r=uRB.x,b=uRB.y;
  vec2 p=aA.xy*(uHalf.xy-r)+aA.zw*(r-b*(1.-aB.x)); if(aB.z>.5)p=vec2(0);
  vec3 l=vec3(p,sign(aB.y)*(uHalf.z-b*(1.-abs(aB.y)))),n=vec3(aA.zw*aB.x,aB.y);
  vec4 w=uM*vec4(l,1.); vec3 wn=mat3(uM)*n;
  if(uMirror>.5){w.y=-w.y;wn.y=-wn.y;}
  vL=l;vW=w.xyz;vN=wn;vK=n;gl_Position=uVP*w;
}`;

  /* every picture exists twice: as a line drawing, and as the finished design. Light turns the first into the second. */
  const PIECE_F = COMMON + `
in vec3 vL,vW,vN,vK;
uniform sampler2D uTex; uniform vec3 uEye,uHalf; uniform vec2 uRB; uniform vec4 uReg;
uniform float uKind,uBez,uLit,uDim,uBias,uGain,uMirror,uOpen,uWire,uUnder,uFog,uFade,uGhost,uTone,uSweep,uBirth; uniform vec3 uPart;
uniform int uNS; uniform vec4 uS[17]; uniform vec3 uK[17];
out vec4 o;
float rr(vec2 p,vec2 h,float r){vec2 q=abs(p)-h+r;return min(max(q.x,q.y),0.)+length(max(q,0.))-r;}
vec3 env(vec3 d,float k){                       // the studio: purple light from both sides, a soft white box above
  float a=smoothstep(.74-k,.97+k*.2,dot(d,normalize(vec3(-.95,.28,.34))));
  float b=smoothstep(.76-k,.97+k*.2,dot(d,normalize(vec3(.95,.25,.30))));
  float t=smoothstep(.45-k,.80+k,d.y)*smoothstep(-.75,.35,d.z);
  float s=smoothstep(.10,.0,abs(d.x*.8+d.y*.6-.42)-.05)*smoothstep(.2,.8,d.z);
  return (B*1.05+vec3(.13,.10,.22))*a*(1.3-.6*uHue)+(V*.85+vec3(.11,.08,.18))*b*(.7+.6*uHue)+vec3(.76,.72,1.)*(t*.8+s*.09)+vec3(.24,.20,.42)*smoothstep(-.4,.6,d.y)*.04;
}
float lum(vec2 uv,vec2 x,vec2 y){return sqrt(dot(textureGrad(uTex,uv,x,y).rgb,vec3(.25,.62,.13)));}
float drawing(vec2 uv,vec2 x,vec2 y){           // the outlines in a picture, always about one pixel wide
  vec2 p=(abs(x)+abs(y))*.62;
  vec2 d=vec2(lum(uv+vec2(p.x,0.),x,y)-lum(uv-vec2(p.x,0.),x,y),lum(uv+vec2(0.,p.y),x,y)-lum(uv-vec2(0.,p.y),x,y));
  return smoothstep(.045,.36,length(d));
}
/* where a part has lifted off: a dark slot, a fine blue outline and the shadow of the part above it */
void slots(float aa,inout vec3 s,inout float line){
  for(int i=0;i<uNS;i++){
    vec2 p=vL.xy-uS[i].xy; float k=uK[i].y,e=rr(p,uS[i].zw,uK[i].x);
    s=mix(s,s*.22+vec3(.0035,.0022,.014),(1.-smoothstep(-aa,aa,e))*uOpen*uK[i].z);
    line=max(line,(1.-smoothstep(aa*.35,aa*1.5,abs(e+aa*.6)))*uK[i].z);
    float bl=.012+k*.55; vec2 q=p-vec2(.12,-.22)*k;
    s*=1.-.75*smoothstep(bl,-bl,rr(q,uS[i].zw,uK[i].x))*min(1.,k*20.);
  }
}
void main(){
  if(vW.y*(uMirror>.5?-1.:1.)<0.)discard;                                        // nothing shows below the floor
  vec3 W=uMirror>.5?vec3(vW.x,-vW.y,vW.z):vW;
  float across=(uPart.y+vL.x)/uPart.z*.5+.5,made=1.-smoothstep(uPart.x-.16,uPart.x+.16,across),seam=exp(-pow((across-uPart.x)*13.,2.))*step(uPart.x,1.15);   // how far a project in progress is finished, from left to right
  vec3 N=normalize(vN),E=normalize(uEye-vW); if(uMirror>.5){N.y=-N.y;E=normalize(vec3(uEye.x,-uEye.y,uEye.z)-W);}
  float nv=max(dot(N,E),0.),fr=pow(1.-nv,5.); vec3 Q=reflect(-E,N);
  float front=smoothstep(.985,.9999,vK.z),back=smoothstep(-.985,-.9999,vK.z);
  float side=.5+.5*clamp(W.x/3.,-1.,1.); vec3 tint=mix(B,V,clamp(side+(uHue-.5)*.9,0.,1.));
  /* the spark: it wakes the glass it passes and runs along its edges */
  vec3 sv=uSpark.xyz-W; float sq=dot(sv,sv); vec3 sd=sv/sqrt(sq+1e-4); float near=uSpark.w*exp(-sq*1.25);
  vec3 gleam=(tint*.7+vec3(.22,.17,.38))*uSpark.w*(max(dot(N,sd),0.)*.030/(.05+sq)+pow(max(dot(Q,sd),0.),46.)*.30/(.35+sq));
  vec2 lp=lamp(); float light=max(lp.x,near),real=smoothstep(.36,.74,light),rim=smoothstep(.06,.36,light)*(1.-real),hue=clamp(mix(side*.8+(uHue-.5),lp.y,step(near,lp.x)),0.,1.);
  float sw=uSweep>.001&&uSweep<.999?exp(-pow((dot(W.xy-vec2(0.,.5),vec2(.8,.45))-mix(-1.5,1.5,uSweep))*4.2,2.)):0.;
  vec3 edge=vec3(.06,.05,.09)*env(N,.5)*2.+env(Q,.16)*(.55+.6*fr)+tint*max(0.,-N.y)*uUnder*.9+gleam*1.5+(tint+vec3(.14,.10,.25))*light*.10;
  vec3 c;
  if(uKind<.5){
    vec2 h=uHalf.xy-uBez; float d=rr(vL.xy,h,max(uRB.x-uBez,.004)),aa=max(fwidth(d),1e-5);
    float scr=1.-smoothstep(-aa,aa,d);
    vec2 uv=vec2(vL.x/h.x,-vL.y/h.y)*.5+.5,x=dFdx(uv),y=dFdy(uv);
    vec3 t=texture(uTex,uv,uBias).rgb;
    vec2 far=vL.xy/uHalf.xy; float wake=max(uLit*made*(1.-(1.-uLit)*.55*min(dot(far,far),1.6)),real*uTone);   // the glass wakes evenly, the corners a touch later
    vec3 s=t*wake*uGain*mix(1.,.20,uOpen*(1.-real*.75));
    float line=0.; slots(aa,s,line);
    float ghost=max(max(uGhost,uLit*(1.-made)*.75)*(1.-min(1.,wake*1.6)),rim*uTone)*(1.-uOpen*.72);
    if(ghost>.004&&uMirror<.5&&front>0.) s+=pen(hue)*drawing(uv,x,y)*ghost;
    s+=line*uWire*pen(hue)*.80+t*sw*.16+vec3(.022,.014,.052)*sw;
    vec3 glass=vec3(.0044,.0036,.0070)+tint*exp(-(vL.y+uHalf.y)*7.)*uUnder*.10+pen(hue)*light*.010;
    vec3 face=glass+(s+pen(hue)*seam*uLit*.10)*scr+env(Q,.05)*(.05+.95*fr)+gleam*.35;
    vec3 rear=vec3(.0038,.0031,.0062)+env(Q,.35)*.035+tint*exp(-(vL.y+uHalf.y)*5.)*uUnder*.07+gleam*.25;
    if(back>0.&&uMirror<.5) rear+=(pen(hue)*drawing(uv,x,y)*max(uGhost*(1.-min(1.,wake*1.6)),rim*uTone)*.62+t*wake*uGain*.26)*scr;
    c=mix(mix(edge,face,front),rear,back);
  }else{
    vec2 uv=mix(uReg.xy,uReg.zw,vec2(vL.x/uHalf.x,-vL.y/uHalf.y)*.5+.5),x=dFdx(uv),y=dFdy(uv);
    vec3 t=texture(uTex,uv,uBias).rgb; float done=max(uTone*made,real);
    vec3 s=t*uGain*mix(.055,1.,done); float line=0.; slots(max(fwidth(vL.x)+fwidth(vL.y),1e-5)*.7,s,line);
    if(done<.99&&front>0.) s+=pen(hue)*drawing(uv,x,y)*(1.-done)*.95;
    vec3 face=s+line*uWire*pen(hue)*.55+env(Q,.10)*(.03+.8*fr)+gleam*.5+t*sw*.18+vec3(.011,.007,.026)*(1.-done);
    vec3 rim=t*.35*uGain*done+mix(vec3(.17,.11,.5),pen(hue)*1.25+vec3(.07,.05,.1),1.-done)*.7*uOpen+env(Q,.2)*.6+gleam;
    c=mix(rim,mix(face,vec3(.0055,.004,.013)+env(Q,.3)*.05+pen(hue)*(1.-done)*.05,back),max(front,back));
  }
  float dist=length(uEye-vW);
  c+=pen(hue)*uBirth*(exp(-W.y*34.)*.9+exp(-W.y*7.)*.07);                          // a line of light where the glass leaves the floor
  c*=uDim*exp(-uFog*max(0.,dist-3.));
  if(uMirror>.5)c*=exp(vW.y*2.1)*uFade;
  o=fin(c,1.);
}`;

  const FLOOR_V = `#version 300 es
precision highp float; layout(location=0) in vec2 aP; uniform mat4 uVP; out vec3 vW;
void main(){vW=vec3(aP.x*16.,0.,aP.y*16.);gl_Position=uVP*vec4(vW,1.);}`;
  const FLOOR_F = COMMON + `
in vec3 vW; uniform vec3 uEye,uGap,uPluck[3]; uniform vec4 uWave; uniform vec2 uOrb; uniform float uSpin,uLitF[${N}],uBase,uLine,uHead,uPower; uniform sampler2D uWeave; uniform vec3 uWoven; out vec4 o;
float wrap(float a){return a-6.2831853*floor(a/6.2831853+.5);}
void main(){
  vec2 p=vW.xz; float r=length(p),a=atan(p.x,p.y),seg=${SEG},f=mod((a-uSpin)/seg+.5,${N}.),bend=0.;
  for(int k=0;k<3;k++){ float t=uPluck[k].z,x=abs(wrap(a-uPluck[k].x))-t*1.5; bend+=uPluck[k].y*exp(-t*1.5)*exp(-x*x*7.)*cos(x*17.); }   // the ring swings like a string
  float d=abs(r-${R.toFixed(2)}-bend),aa=max(fwidth(r),1e-4);
  float s=f<uHead?min(f,uHead-f):-min(f-uHead,${N}.-f); if(uHead>=${N}.)s=1.;                             // how far inside the part that is drawn so far
  float on=smoothstep(-.012,.012,s),onS=smoothstep(-.55,.55,s),hot=exp(-max(uHead-f,0.)*2.8)*.9*step(uHead,${N}.-.001),orb=uOrb.y*exp(-mod(uOrb.x-a,6.2831853)*1.5)*smoothstep(0.,.25,6.2831853-mod(uOrb.x-a,6.2831853));
  float lit=mix(uBase,uLine,on)+uLine*on*hot+orb,litS=mix(uBase,uLine,onS)+uLine*onS*hot*.6+orb;
  float g=abs(wrap(a-uGap.x))-uGap.y; if(uGap.y>.0002){lit*=smoothstep(-.007,.007,g);litS*=smoothstep(-uGap.y,.45,g)*.75+.25;} lit+=uGap.z*exp(-max(g,0.)*13.)*step(0.,g);
  vec3 tint=mix(B,V,clamp(.5+.5*sin(a)+(uHue-.5)*1.1,0.,1.));
  vec3 c=(tint*1.1+vec3(.24,.17,.5))*(1.-smoothstep(.005,.005+aa*1.6,d))*lit*1.5;
  c+=tint*(exp(-d*11.)*.13+exp(-d*2.6)*.014)*litS;
  for(int k=0;k<${N};k++){ if(uLitF[k]<.01)continue;
    float an=float(k)*seg+uSpin; vec2 n=vec2(sin(an),cos(an)),q=p-n*${R.toFixed(2)}; float fr=dot(n,q);
    c+=mix(B,V,.5+.35*n.x)*uLitF[k]*.018*smoothstep(-.1,.7,fr)*exp(-dot(q,q)*.55); }
  /* the visitor's ring: three fine threads around the line, bent by every move of their hand */
  if(uWoven.x>.002){
    float t=a/6.2831853+.5; vec4 w=texture(uWeave,vec2(t,.5)),w2=texture(uWeave,vec2(t+.004,.5)); float drawn=1.-smoothstep(uWoven.z-.02,uWoven.z,fract(t+.25));
    for(int k=0;k<3;k++){ float off=(w[k]-.5)*uWoven.y,slope=(w2[k]-w[k])*uWoven.y/(.004*6.2831853*r),q=abs(r-${(R * .80).toFixed(2)}-off)/sqrt(1.+slope*slope);
      c+=mix(pen(.2),pen(1.)+.12,float(k)*.5)*((1.-smoothstep(.0022,.0022+aa*1.3,q))*(.95-.22*float(k))+exp(-q*30.)*.050)*uWoven.x*drawn; }
  }
  /* a designer's canvas: the grid under everything shows where light falls */
  vec2 lp=lamp(),gq=p*5.,gw=fwidth(gq),h=fract(gq)-.5; float big=max(gw.x,gw.y),dr=max(.034,big*.62);
  float dots=(1.-smoothstep(dr*.65,dr*1.2,length(h)))*smoothstep(.52,.16,big);
  vec2 s2=p-uSpark.xz; float sl=uSpark.w*exp(-dot(s2,s2)*1.2)/(1.+uSpark.y*uSpark.y*2.),dw=length(p-uWave.xy)-uWave.z,rp=uWave.w*exp(-dw*dw*4.);
  vec3 lt=mix(tint,mix(B,V,lp.y),step(sl+rp,lp.x));
  c+=lt*(lp.x*.016+sl*.013+rp*.040)+(lt*.9+vec3(.11,.08,.24))*dots*(.0035+lp.x*.24+sl*.24+rp*1.0);
  float nv=normalize(uEye-vW).y,far=smoothstep(5.,13.,r);
  float keep=mix(mix(.62,.10,smoothstep(.02,.75,nv)),1.,far);
  o=vec4(pow(max(c*uPower*(1.-far),0.),vec3(1./2.2))+(hash(gl_FragCoord.xy)-.5)/255.,mix(1.,keep,uPower));
}`;

  const BACK_V = `#version 300 es
precision highp float; layout(location=0) in vec2 aP; out vec2 vU; void main(){vU=aP;gl_Position=vec4(aP,0.,1.);}`;
  const BACK_F = COMMON + `
in vec2 vU; uniform vec4 uGlow; uniform vec2 uAsp,uAmt; out vec4 o;
void main(){
  vec2 p=(vU-uGlow.xy)*uAsp,lp=lamp();
  float l=exp(-dot((p-vec2(-.42,0.))*vec2(1.,1.5),(p-vec2(-.42,0.))*vec2(1.,1.5))*uGlow.z);
  float r=exp(-dot((p-vec2(.46,.04))*vec2(1.,1.5),(p-vec2(.46,.04))*vec2(1.,1.5))*uGlow.z);
  o=fin(B*l*uAmt.x*(1.4-.8*uHue)+V*r*uAmt.y*(.6+.8*uHue)+mix(B,V,lp.y)*lp.x*lp.x*.040,1.);
}`;

  /* soft lights that always face the camera */
  const GLOW_V = `#version 300 es
precision highp float; layout(location=0) in vec2 aP; layout(location=1) in vec4 aI; layout(location=2) in vec4 aC;
uniform mat4 uVP; uniform vec2 uSc; out vec2 vU; out vec3 vC;
void main(){vec4 c=uVP*vec4(aI.xyz,1.); c.xy+=aP*aI.w*uSc*vec2(aC.w,1.); vU=aP; vC=aC.rgb; gl_Position=c;}`;
  const GLOW_F = `#version 300 es
precision highp float; in vec2 vU; in vec3 vC; out vec4 o;
void main(){float d=dot(vU,vU); float a=max(0.,exp(-d*4.6)-.01); o=vec4(vC*a,1.);}`;

  /* dust in the air, only seen in the light and carried by its stream */
  const DUST_V = `#version 300 es
precision highp float; precision highp sampler2D; layout(location=0) in vec4 aS;
uniform mat4 uVP; uniform sampler2D uInk,uFlow; uniform vec4 uSpark; uniform float uTime,uDot,uAll; out vec4 vC;
void main(){
  float a=aS.x*6.2831853+uTime*.03*(aS.w-.5),r=sqrt(aS.y)*4.3;
  vec3 p=vec3(sin(a)*r,.04+aS.z*2.+.05*sin(uTime*.6+aS.w*40.),cos(a)*r);
  vec4 c=uVP*vec4(p,1.); vec2 n=c.xy/max(c.w,.01)*.5+.5; vec4 k=textureLod(uInk,n,0.); vec2 u=textureLod(uFlow,n,0.).xy;
  c.xy+=u*.030*c.w; vec3 s=uSpark.xyz-p; float g=uSpark.w*exp(-dot(s,s)*1.5);
  float l=(uAll+k.r*.85+g)*(.25+.75*aS.w*aS.w)*smoothstep(.4,1.4,c.w);
  vC=vec4(mix(vec3(.55,.45,1.),vec3(.74,.60,1.),k.r>.02?k.g/k.r:.5+.5*sin(a))*l,1.);
  gl_PointSize=uDot*(.8+aS.w*1.5)*(1.+k.r*.9+g)*clamp(4.6/c.w,.5,2.2); gl_Position=c;
}`;
  const DUST_F = `#version 300 es
precision highp float; in vec4 vC; out vec4 o; void main(){vec2 p=gl_PointCoord*2.-1.; o=vec4(vC.rgb*max(0.,1.-dot(p,p)),1.);}`;

  /* the name of a place, standing on the floor: an outline until the light has passed */
  const WORD_V = `#version 300 es
precision highp float; layout(location=0) in vec2 aP; uniform mat4 uVP,uM; uniform vec2 uSize; uniform float uMirror; out vec2 vU; out vec3 vW;
void main(){vec4 w=uM*vec4(aP*uSize,0.,1.); vW=w.xyz; if(uMirror>.5)w.y=-w.y; vU=vec2(aP.x*.5+.5,.5-aP.y*.5); gl_Position=uVP*w;}`;
  const WORD_F = COMMON + `
in vec2 vU; in vec3 vW; uniform sampler2D uTex; uniform float uA,uMirror; uniform vec2 uFill; out vec4 o;
void main(){
  vec2 t=texture(uTex,vU,-.5).rg; float x=gl_FragCoord.x*uPx.x,w=.045; vec2 lp=lamp();
  float on=smoothstep(uFill.x-w,uFill.x+w,x)*(1.-smoothstep(uFill.y-w,uFill.y+w,x)); on=max(on,smoothstep(.3,.7,lp.x));
  vec3 sv=uSpark.xyz-vW; float near=uSpark.w*exp(-dot(sv,sv)*.35);
  vec3 c=mix(vec3(.84,.80,1.),vec3(.95,.94,1.),on)*t.r*on+pen(clamp(.5+vW.x*.3+(uHue-.5),0.,1.))*t.g*(1.-on)*.75+(V+vec3(.26,.2,.4))*t.r*near*(1.-on)*.35;
  float a=max(t.r*on,t.g*(1.-on)*.75); if(uMirror>.5)a*=.42*exp(-vW.y*2.6);
  o=vec4(pow(max(c,0.),vec3(1./2.2))*uA*(uMirror>.5?.42*exp(-vW.y*2.6):1.),a*uA);
}`;

  function program(gl, v, f) {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) {
      const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h);
      if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h));
      gl.attachShader(p, h);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const k = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[k] = gl.getUniformLocation(p, k); }
    return { p, u };
  }

  /* one mesh for every rounded plate: the shader places its corners */
  function plate(gl) {
    const SEG = 10, BEV = 4, ring = [], v = [], ix = [];
    for (let q = 0; q < 4; q++) for (let i = 0; i <= SEG; i++) {
      const a = (q + i / SEG) * Math.PI / 2, m = (q + .5) * Math.PI / 2;
      ring.push([Math.sign(Math.cos(m)), Math.sign(Math.sin(m)), Math.cos(a), Math.sin(a)]);
    }
    const n = ring.length, rows = [];
    for (let k = 0; k <= BEV; k++) { const f = k / BEV * Math.PI / 2; rows.push([Math.sin(f), Math.max(Math.cos(f), 1e-3)]); }
    for (let k = BEV; k >= 0; k--) { const f = k / BEV * Math.PI / 2; rows.push([Math.sin(f), -Math.max(Math.cos(f), 1e-3)]); }
    for (const [s, c] of rows) for (const g of ring) v.push(...g, s, c, 0);
    const c0 = rows.length * n; v.push(1, 1, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, -1, 1);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n; ix.push(c0, i, j);
      for (let r = 0; r < rows.length - 1; r++) { const a = r * n; ix.push(a + i, a + n + i, a + j, a + j, a + n + i, a + n + j); }
      const l = (rows.length - 1) * n; ix.push(c0 + 1, l + j, l + i);
    }
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 16);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, n: ix.length };
  }

  window.Ring = function (canvas, scene) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, depth: true, powerPreference: 'high-performance' });
    if (!gl) return null;
    const P = program(gl, PIECE_V, PIECE_F), F = program(gl, FLOOR_V, FLOOR_F), K = program(gl, BACK_V, BACK_F), G = program(gl, GLOW_V, GLOW_F), U = program(gl, DUST_V, DUST_F), X = program(gl, WORD_V, WORD_F), mesh = plate(gl);
    const store = (data, use) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, use || gl.STATIC_DRAW); return b; };
    const attr = (k, n, stride, off, each) => { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, n, gl.FLOAT, false, stride, off); if (each) gl.vertexAttribDivisor(k, 1); };
    const vao = f => { const a = gl.createVertexArray(); gl.bindVertexArray(a); f(); gl.bindVertexArray(null); return a; };
    const CORNERS = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), DUST = 460, SPARKS = 96;
    const quad = vao(() => { store(CORNERS); attr(0, 2, 0, 0); });
    let live; const lights = vao(() => { store(CORNERS); attr(0, 2, 0, 0); live = store(SPARKS * 32, gl.DYNAMIC_DRAW); attr(1, 4, 32, 0, true); attr(2, 4, 32, 16, true); });
    const dust = vao(() => { const d = new Float32Array(DUST * 4); for (let k = 0; k < d.length; k++) d[k] = rnd(k, 3, 7); store(d); attr(0, 4, 0, 0); });
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    const none = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, none);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    const ink = window.Ink ? window.Ink(gl, quad) : null;

    /* where a part floats while a project is still a problem: spread around the glass, small ones nearer to the eye */
    const scatter = (i, j, k, n, w, h, hx, hy) => {
      const a = k * 2.39996 + rnd(i, j, 1) * TAU, r = Math.sqrt((k + .55) / n), c = clamp(1.22 - Math.max(hx / w, hy / h) * 2.1, .16, 1), rx = (rnd(i, j, k + 5) - .5) * 1.2 * c, ry = (rnd(i, j, k + 7) - .5) * 1.4 * c;
      return { x: Math.cos(a) * r * (w / 2 + .13) * c + .055, y: Math.sin(a) * r * (h / 2 + .09) * c, z: .07 + Math.abs(Math.sin(rx)) * hy + Math.abs(Math.sin(ry)) * hx + .46 * rnd(i, j, k + 9) * c, a: (rnd(i, j, k + 3) - .5) * 1.0 * c, b: rx, c: ry, p: rnd(i, j, k + 11) * TAU };
    };
    /* devices: sizes in world units, parts in plate units */
    const items = scene.map((s, i) => ({
      id: s.id, labels: s.labels, phones: s.devices.length > 1, o: 0, q: 0,
      dev: s.devices.map((d, j) => {
        const w = d.w, h = d.w * d.th / d.tw, many = s.devices.length > 1, bez = many ? .014 : .016, r = many ? .078 : .046, k = w / d.tw;
        return { tex: d.tex, gl: null, w, h, r, bez, i: j,
          parts: d.layers.map((l, n) => {
            const hx = (l[2] - l[0]) / 2 * k, hy = (l[3] - l[1]) / 2 * k;
            return { cx: ((l[0] + l[2]) / 2) * k - w / 2, cy: h / 2 - ((l[1] + l[3]) / 2) * k, hx, hy, lift: l[4], in: d.layers.findIndex(o => o !== l && o[0] <= l[0] + 2 && o[1] <= l[1] + 2 && o[2] >= l[2] - 2 && o[3] >= l[3] - 2),
              r: Math.min(l[5] * k, hx, hy), reg: [l[0] / d.tw, l[1] / d.th, l[2] / d.tw, l[3] / d.th], s: scatter(i, j, n, d.layers.length, w, h, hx, hy), ox: 0, oy: 0, oz: 0, rx: 0, ry: 0, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0 };
          }) };
      })
    }));

    const list = v => new Float32Array(N).fill(v || 0);
    const pose = { el: .3, az: 0, roll: 0, dist: 10, tx: 0, ty: .5, tz: 0, fov: .46, sx: 0, sy: 0, spin: 0, act: 0, yaw: 0, pitch: 0, px: 0, py: 0, pz: 0, spread: 1, face: 0, size: .8, tilt: 0,
      lit: list(), open: list(), wire: list(), dim: list(1), strip: list(), pop: list(), mess: list(), tone: list(1), ghost: list(), sweep: list(),
      grp: list(), rise: list(1), part: list(9), weave: 0, weaveTo: 1, weaveAmp: .9,
      base: .25, line: 0, head: 0, orb: 0, orbA: 0, gap: 0, gapA: 0, gapG: 0, hue: .5, floor: 1, glow: [0, 0, 1.4, 0], amt: [.05, .04], fog: .05, fade: .5, dust: .03, rush: 0,
      word: -1, wordA: 0, wordW: 1.4, fillL: 0, fillR: 0, fillS: 0, spark: [0, 0, 0, 0], trail: [] };
    let W = 1, H = 1, VP = T(0, 0, 0), eye = [0, 0, 0], lost = false, clock = 0, focal = 1, small = false;
    const hand = { x: 0, y: 0, ox: 0, oy: 0, on: false, power: 0, rest: 9, light: 0, push: 1, radius: .11, hue: .35 }, trace = { x: 0, y: 0, ox: 0, oy: 0, light: 0, push: .8, radius: .045, hue: .55, seen: false };
    const pluck = [[0, 0, 9], [0, 0, 9], [0, 0, 9]], wave = { x: 0, z: 0, r: 0, a: 0, flash: 0 }, words = [];
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; });

    let R3 = null, weave = null;
    function camera() {
      const p = pose, ce = Math.cos(p.el), se = Math.sin(p.el), sa = Math.sin(p.az), ca = Math.cos(p.az), co = Math.cos(p.roll), si = Math.sin(p.roll);
      const f = [-sa * ce, -se, -ca * ce], r0 = [ca, 0, -sa], u0 = [-sa * se, ce, -ca * se], r = r0.map((v, k) => v * co + u0[k] * si), u = u0.map((v, k) => v * co - r0[k] * si);
      eye = [p.tx - f[0] * p.dist, p.ty - f[1] * p.dist, p.tz - f[2] * p.dist];
      const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const V = new Float32Array([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, eye), -dot(u, eye), dot(f, eye), 1]);
      const g = focal = 1 / Math.tan(p.fov / 2), n = .1, q = 60;
      const M = new Float32Array([g * H / W, 0, 0, 0, 0, g, 0, 0, -p.sx, -p.sy, (q + n) / (n - q), -1, 0, 0, 2 * q * n / (n - q), 0]);
      VP = mul(M, V); R3 = { f, r, u };
    }
    /* where a device stands right now: at its place on the ring, or, while a city is shown, spread around the city's name. site.js sets the second one: angle, size, height, and how far it turns away from the visitor */
    const spots = items.map(() => [0, 1, 0, 1]), near = a => a - TAU * Math.round(a / TAU);
    function place(i, d) {
      const it = items[i], p = pose, g = p.grp[i], own = p.spin + i * TAU / N, a = own + (g ? near(spots[i][0] - own) * g : 0), w = near(a), on = i === p.act ? 1 : 0, s = (1 + (p.size - 1) * p.face) * lerp(1, spots[i][1], g);
      let m = mul(T(Math.sin(a) * R, FLOAT + .46 + spots[i][2] * g - (1 - p.rise[i]) * 1.32 * Math.max(s, .8), Math.cos(a) * R), RY(p.face ? w * (1 - p.face * .94) * lerp(1, spots[i][3], g) : a));
      if (p.face && p.tilt) m = mul(m, RX(-p.tilt * p.face));
      if (on) { m = mul(m, T(p.px, p.py, p.pz)); m = mul(m, RY(p.yaw)); m = mul(m, RX(p.pitch)); }
      if (p.pop[i] > .001) m = mul(m, T(0, p.pop[i] * .07, p.pop[i] * .45));
      if (it.phones) {
        const j = d.i - 1, sp = it.pull || 0;
        m = mul(m, T(j * (.55 * p.spread + sp * .15), 0, (j ? -.06 * sp - (1 - p.spread) * .22 : .08 * sp)));
        if (j) m = mul(m, RY(-j * .16 * sp));
      }
      if (s !== 1) { m = m.slice(); for (let k = 0; k < 11; k++) if (k % 4 < 3) m[k] *= s; }
      return m;
    }
    /* a part on its way: in the glass, scattered in the air, or lifted over its place. They leave and arrive one after another. */
    const DEEP = .021, partLift = (it, n, k) => smooth(k / n * .35, .65 + k / n * .35, it.o), partMess = (it, n, k) => smooth((1 - k / n) * .4, .6 + (1 - k / n) * .4, it.q);
    function partAt(m, it, d, k) {
      const l = d.parts[k], n = d.parts.length, e = partLift(it, n, k), q = partMess(it, n, k), s = l.s, w = q * e, t = clock * .55 + s.p;
      const b = mul(m, T(lerp(l.cx, s.x, w) + Math.sin(t) * .016 * w + l.ox, lerp(l.cy, s.y, w) + Math.sin(t * .8 + 1.7) * .022 * w + l.oy, DEEP + .004 + lerp(e * l.lift * LIFT, s.z * e, q) + Math.sin(Math.PI * q) * .12 * e + l.oz * e));
      const rz = s.a * w, ry = s.c * w + l.ry, rx = s.b * w + l.rx + Math.sin(t * .7) * .05 * w;
      return Math.abs(rx) + Math.abs(ry) + Math.abs(rz) > 1e-4 ? mul(b, mul(RZ(rz), mul(RY(ry), RX(rx)))) : b;
    }
    /* the parts feel the visitor's hand: scattered ones drift away from it, placed ones rise towards it */
    let stir = false;
    function feel(dt) {
      stir = false;
      for (let i = 0; i < N; i++) {
        const it = items[i], on = i === pose.act && it.o > .02; if (!on && !it.stir) continue; it.stir = false;
        for (const d of it.dev) {
          const m = on ? place(i, d) : null, n = d.parts.length;
          d.parts.forEach((l, k) => {
            let x = 0, y = 0, z = 0, a = 0, b = 0;
            if (on) {
              const q = partMess(it, n, k); y = -pose.rush * l.lift * .16;
              if (hand.on) {
                const c = partAt(m, it, d, k), s = api.screen(c[12], c[13], c[14]), dx = s[0] - hand.x, dy = s[1] - hand.y, far = Math.hypot(dx, dy) + .01, u = focal * H / 2 / s[2];
                const f = Math.max(0, 1 - far / (Math.min(W, H) * .26)) ** 2 * q; x += dx / far * f * .36; y -= dy / far * f * .36; z += f * .10; a += dy / far * f * .7; b += dx / far * f * .7;
                const near = (1 - q) * smooth(1.3, .8, Math.max(Math.abs(dx) / (l.hx * u), Math.abs(dy) / (l.hy * u))); z += near * .10; a += dy / (l.hy * u) * near * -.10; b += dx / (l.hx * u) * near * .10;
              }
            }
            const pull = (p, v, t) => { l[v] += ((t - l[p]) * 75 - l[v] * 12.5) * dt; l[p] += l[v] * dt; if (Math.abs(l[v]) + Math.abs(t - l[p]) > .002) it.stir = true; };
            pull('ox', 'vx', x); pull('oy', 'vy', y); pull('oz', 'vz', z); pull('rx', 'wx', a); pull('ry', 'wy', b);
          });
        }
        if (it.stir) stir = true;
      }
    }

    /* what all programs share: the camera and the lights */
    function share(u) {
      if (u.uVP) gl.uniformMatrix4fv(u.uVP, false, VP); if (u.uEye) gl.uniform3fv(u.uEye, eye); if (u.uInk) gl.uniform1i(u.uInk, 1); if (u.uFlow) gl.uniform1i(u.uFlow, 2);
      if (u.uPx) gl.uniform2f(u.uPx, 1 / canvas.width, 1 / canvas.height); if (u.uSpark) gl.uniform4fv(u.uSpark, pose.spark); if (u.uHue) gl.uniform1f(u.uHue, pose.hue);
    }
    function pieces(mirror) {
      const u = P.u, p = pose;
      gl.useProgram(P.p); gl.bindVertexArray(mesh.vao); gl.activeTexture(gl.TEXTURE0); share(u);
      gl.uniform1f(u.uMirror, mirror ? 1 : 0); gl.uniform1i(u.uTex, 0); gl.uniform1f(u.uBias, mirror ? 2.2 : -.35); gl.uniform1f(u.uFog, p.fog); gl.uniform1f(u.uFade, p.fade);
      gl.frontFace(mirror ? gl.CW : gl.CCW);
      for (let i = 0; i < N; i++) {
        const it = items[i], dim = p.dim[i], up = p.rise[i]; if (dim < .004 || up < .004) continue;
        for (const d of it.dev) {
          const m = place(i, d), c = pt(VP, m[12], m[13], m[14]);
          if (c[3] < -1.2) continue;
          const n = d.parts.length, open = it.o > .001, calm = 1 - p.pop[i];
          gl.uniformMatrix4fv(u.uM, false, m); gl.bindTexture(gl.TEXTURE_2D, d.gl || none);
          gl.uniform3f(u.uHalf, d.w / 2 + d.bez, d.h / 2 + d.bez, DEEP); gl.uniform2f(u.uRB, d.r + d.bez, .011);
          gl.uniform1f(u.uKind, 0); gl.uniform1f(u.uBez, d.bez); gl.uniform1f(u.uLit, d.gl ? p.lit[i] * d.show : 0); gl.uniform1f(u.uGain, 1); gl.uniform1f(u.uGhost, d.gl ? p.ghost[i] * d.show : 0); gl.uniform1f(u.uTone, d.gl ? 1 : 0);
          gl.uniform1f(u.uDim, dim); gl.uniform1f(u.uUnder, p.base * .5 + p.strip[i] * p.line); gl.uniform1f(u.uOpen, smooth(0, .35, it.o) * calm); gl.uniform1f(u.uWire, p.wire[i] * (d.gl ? 1 : 0)); gl.uniform1f(u.uSweep, p.sweep[i]); gl.uniform1f(u.uBirth, 4 * up * (1 - up));
          const share3 = p.part[i] > 2 ? 9 : p.part[i] * (it.phones ? 3 : 1) - (it.phones ? d.i : 0) + (p.part[i] > 0 ? Math.sin(clock * .6) * .05 : 0); gl.uniform3f(u.uPart, share3, 0, d.w / 2 + d.bez);
          const cut = (own, ox, oy, z) => {      // slots left behind by the parts that belong to this plate
            let c = 0; const S = new Float32Array(17 * 4), Q = new Float32Array(17 * 3);
            d.parts.forEach((l, k) => { if (l.in !== own) return; const e = partLift(it, n, k), q = partMess(it, n, k);
              S.set([l.cx - ox, l.cy - oy, l.hx, l.hy], c * 4); Q.set([l.r, Math.max(0, e * l.lift * LIFT - z) * (1 - q), own < 0 ? 1 : smooth(0, .3, e)], c * 3); c++; });
            gl.uniform1i(u.uNS, c); if (c) { gl.uniform4fv(u.uS, S); gl.uniform3fv(u.uK, Q); }
          };
          if ((open && calm > .5) || p.wire[i] > .01) cut(-1, 0, 0, 0); else gl.uniform1i(u.uNS, 0);
          gl.drawElements(gl.TRIANGLES, mesh.n, gl.UNSIGNED_SHORT, 0);
          if (!open || !d.gl) continue;
          gl.uniform1f(u.uKind, 1); gl.uniform1f(u.uTone, p.tone[i]);
          d.parts.forEach((l, k) => {
            const e = partLift(it, n, k); if (e < .002) return;
            cut(k, l.cx, l.cy, e * l.lift * LIFT); gl.uniform3f(u.uPart, share3, l.cx, d.w / 2);
            gl.uniformMatrix4fv(u.uM, false, partAt(m, it, d, k));
            gl.uniform3f(u.uHalf, l.hx, l.hy, .005); gl.uniform2f(u.uRB, Math.max(l.r, .006), .0022); gl.uniform4fv(u.uReg, l.reg);
            gl.uniform1f(u.uGain, .35 + .7 * Math.max(p.lit[i], smooth(0, .5, e)));
            gl.drawElements(gl.TRIANGLES, mesh.n, gl.UNSIGNED_SHORT, 0);
          });
        }
      }
    }
    /* the name of the place stands in the middle of the ring and leans towards the eye */
    function word(mirror) {
      const p = pose, w = words[p.word]; if (!w || p.wordA < .008) return;
      const u = X.u, hh = p.wordW / 4, m = mul(T(0, .03, 0), mul(RX(-p.el * .62), T(0, w.low * hh, 0))), at = api.screen(p.spark[0], p.spark[1], p.spark[2])[0] / W * p.fillS;
      gl.useProgram(X.p); gl.bindVertexArray(quad); share(u); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, w.t); gl.uniform1i(u.uTex, 0);
      gl.uniformMatrix4fv(u.uM, false, m); gl.uniform2f(u.uSize, p.wordW, hh); gl.uniform1f(u.uMirror, mirror ? 1 : 0); gl.uniform1f(u.uA, p.wordA); gl.uniform2f(u.uFill, p.fillL, p.fillR + at);
      gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.depthMask(true); gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE);
    }
    /* everything that only adds light: the dust, the spark with its trail, the two open ends of the ring */
    function glows() {
      const p = pose, a = [], s = p.spark, put = (x, y, z, size, r, g, b, k, wide) => { if (a.length < SPARKS * 8 && k > .003) a.push(x, y, z, size, r * k, g * k, b * k, wide || 1); };
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.disable(gl.CULL_FACE);
      if (p.dust > .001) { const u = U.u; gl.useProgram(U.p); gl.bindVertexArray(dust); share(u); gl.uniform1f(u.uTime, clock); gl.uniform1f(u.uDot, canvas.height / 900 * 2.1); gl.uniform1f(u.uAll, p.dust); gl.drawArrays(gl.POINTS, 0, small ? DUST / 2 : DUST); }
      const lamp = (x, y, z, k, size) => { put(x, y, z, .62 * size, .100, .045, .34, k); put(x, y, z, .19 * size, .34, .22, .74, k * .75); put(x, y, z, .055 * size, .95, .97, 1, k); if (y > .04) { put(x, -y, z, .34 * size, .09, .04, .30, k * .5); put(x, -y, z, .05 * size, .58, .5, .8, k * .35); } };
      if (s[3] > .003) { p.trail.forEach((t, k) => { const f = 1 - k / p.trail.length; put(t[0], t[1], t[2], .06 + .10 * f, .40, .26, .95, f * f * .42 * s[3] * (t[3] === undefined ? 1 : t[3])); }); lamp(s[0], s[1], s[2], s[3], 1); }
      if (p.gapG > .003) for (const e of [-1, 1]) { const g = p.gapA + e * p.gap; lamp(Math.sin(g) * R, .03, Math.cos(g) * R, p.gapG * .8, .62); }
      if (wave.flash > .004) { put(wave.x, .06, wave.z, 2.2, .13, .05, .42, wave.flash); put(wave.x, .06, wave.z, .5, .62, .52, 1, wave.flash * .85); put(wave.x, .06, wave.z, .055, .48, .36, 1, wave.flash * .8, 46); }
      if (a.length) { const u = G.u; gl.useProgram(G.p); gl.bindVertexArray(lights); share(u); gl.uniform2f(u.uSc, focal * H / W, focal); gl.bindBuffer(gl.ARRAY_BUFFER, live); gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(a)); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, a.length / 8); }
      gl.depthMask(true); gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE);
    }
    /* moves the lamps on and lets the light flow */
    function shine(dt) {
      if (!ink) return;
      hand.rest = Math.hypot(hand.x - hand.ox, hand.y - hand.oy) > .6 ? 0 : hand.rest + dt; hand.power += ((hand.on ? 1 : 0) - hand.power) * (1 - Math.exp(-dt * 7));
      const still = smooth(.5, 2.4, hand.rest); hand.light = hand.power * lerp(.5, .022, still); hand.radius = lerp(small ? .10 : .115, .085, still);
      const s = pose.spark, q = s[3] > .02 ? api.screen(s[0], s[1], s[2]) : null; if (q && q[2] > .2) { trace.x = q[0]; trace.y = q[1]; if (!trace.seen || Math.hypot(trace.x - trace.ox, trace.y - trace.oy) > H * .4) { trace.ox = trace.x; trace.oy = trace.y; } trace.seen = true; trace.light = s[3] * .30; } else { trace.seen = false; trace.light = 0; }
      const step = d => 1 - Math.pow(1 - Math.min(.98, d), dt * 60);
      ink.step(dt, [{ ...hand, light: step(hand.light) }, { ...trace, light: step(trace.light) }], small ? 9 : 14);
      hand.ox = hand.x; hand.oy = hand.y; trace.ox = trace.x; trace.oy = trace.y;
    }

    const api = {
      pose, items, canvas, spots,
      /* the visitor's movements, 0 to 1, as three threads around the ring: an array of [x, y, speed] in the order of time */
      weave(v) {
        const n = 512, d = new Uint8Array(n * 4); for (let k = 0; k < n; k++) for (let c = 0; c < 3; c++) d[k * 4 + c] = Math.round(clamp(v[k * 3 + c]) * 255);
        weave = weave || gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, weave); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, n, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, d);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      },
      size(w, h, dpr) { W = w; H = h; small = w < 700; canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); if (ink) ink.size(w, h, small); },
      camera,
      /* true while something still moves by itself */
      get busy() { return stir || !!(ink && ink.alive) || wave.a > .004 || wave.flash > .004 || pluck.some(k => k[1] * Math.exp(-k[2] * 1.7) > .0012); },
      draw(dt) {
        if (lost || gl.isContextLost()) return;
        const p = pose; dt = dt || .016; clock += dt;
        items.forEach((it, i) => { it.o = p.open[i]; it.q = p.mess[i]; for (const d of it.dev) if (d.gl) d.show = Math.min(1, (d.show || 0) + dt * 3); });
        for (const k of pluck) k[2] += dt; wave.r += dt * (3.2 + wave.r * 1.1); wave.a *= Math.exp(-dt * .75); wave.flash *= Math.exp(-dt * 2.1);
        camera(); feel(dt); shine(dt);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, ink && ink.glow || none); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, ink && ink.flow || none); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, weave || none); gl.activeTexture(gl.TEXTURE0);
        gl.viewport(0, 0, canvas.width, canvas.height); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.useProgram(K.p); gl.bindVertexArray(quad); share(K.u); gl.uniform4fv(K.u.uGlow, p.glow); gl.uniform2f(K.u.uAsp, Math.max(1, W / H), Math.max(1, H / W)); gl.uniform2fv(K.u.uAmt, p.amt); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.enable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST);
        if (p.floor > .01) {
          if (p.fade > .01) { pieces(true); word(true); }
          gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.SRC_ALPHA, gl.ONE, gl.ZERO);
          const u = F.u; gl.useProgram(F.p); gl.bindVertexArray(quad); share(u); gl.uniform1f(u.uSpin, p.spin);
          gl.uniform1fv(u.uLitF, p.lit.map((v, i) => v * p.dim[i] * p.rise[i] * (1 - p.grp[i]))); gl.uniform1i(u.uWeave, 3); gl.uniform3f(u.uWoven, p.weave, p.weaveAmp, p.weaveTo); gl.uniform1f(u.uBase, p.base); gl.uniform1f(u.uLine, p.line); gl.uniform1f(u.uHead, p.head); gl.uniform1f(u.uPower, p.floor); gl.uniform2f(u.uOrb, p.orb, p.orbA);
          gl.uniform3f(u.uGap, p.gapA, p.gap, p.gapG); gl.uniform3fv(u.uPluck, pluck.flat()); gl.uniform4f(u.uWave, wave.x, wave.z, wave.r, wave.a);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT);
        }
        pieces(false); word(false); glows();
        gl.bindVertexArray(null);
      },
      /* the visitor's hand, in page pixels */
      hand(x, y, on) { if (on && !hand.on) { hand.ox = x; hand.oy = y; } hand.x = x; hand.y = y; hand.on = on; if (on) hand.rest = 0; },
      /* a spot on the floor under a page position */
      floor(x, y) {
        if (!R3) return null; const p = pose, a = ((x / W * 2 - 1) - p.sx) * W / H / focal, b = ((1 - y / H * 2) - p.sy) / focal, d = [0, 1, 2].map(k => R3.f[k] + R3.r[k] * a + R3.u[k] * b);
        if (d[1] > -.01) return null; const t = -eye[1] / d[1]; return [eye[0] + d[0] * t, eye[2] + d[2] * t];
      },
      /* the ring is a string: it can be plucked */
      pluck(angle, amount) { const k = pluck.reduce((a, b) => b[2] > a[2] ? b : a); k[0] = angle; k[1] = clamp(amount, 0, .055); k[2] = 0; },
      /* a ripple of light over the floor */
      ripple(x, z, amount) { wave.x = x; wave.z = z; wave.r = 0; wave.a = amount; wave.flash = amount; },
      /* place names, drawn once as pictures: red holds the letters, green their outlines */
      words(names) {
        const c = document.createElement('canvas'), x = c.getContext('2d'), w = c.width = 2048, h = c.height = 512, family = getComputedStyle(document.body).fontFamily;
        const set = px => { x.font = `600 ${px}px ${family}`; if ('letterSpacing' in x) x.letterSpacing = -px * .04 + 'px'; }; set(100); const px = Math.min(420, 100 * (w - 90) / Math.max(...names.map(n => x.measureText(n).width)));
        x.textAlign = 'center';
        names.forEach((n, i) => {
          x.globalCompositeOperation = 'source-over'; x.fillStyle = '#000'; x.fillRect(0, 0, w, h); set(px); x.globalCompositeOperation = 'lighter'; const base = h * .72, down = x.measureText(n).actualBoundingBoxDescent || 0;
          x.fillStyle = '#f00'; x.fillText(n, w / 2, base); x.strokeStyle = '#0f0'; x.lineJoin = 'round'; x.lineWidth = px * .011; x.strokeText(n, w / 2, base);
          const t = words[i] ? words[i].t : gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          words[i] = { t, low: ((base + Math.max(0, down)) / h - .5) * 2 };
        });
      },
      /* world point to page pixels */
      screen(x, y, z) { const c = pt(VP, x, y, z); return [(c[0] / c[3] + 1) / 2 * W, (1 - c[1] / c[3]) / 2 * H, c[3]]; },
      /* a spot on a lifted part, in page pixels */
      part(i, dev, k, ux, uy) {
        const it = items[i], d = it.dev[dev], l = d.parts[k], q = pt(partAt(place(i, d), it, d, k), ux * l.hx, uy * l.hy, .006);
        return api.screen(q[0], q[1], q[2]);
      },
      /* outline of an item on the page, for clicks and focus frames */
      outline(i) {
        const pts = [];
        for (const d of items[i].dev) { const m = place(i, d); for (const [x, y] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) { const q = pt(m, x * d.w / 2, y * d.h / 2, .02); pts.push(api.screen(q[0], q[1], q[2])); } }
        return pts;
      },
      hit(x, y) {
        let best = -1, bw = 1e9;
        for (let i = 0; i < N; i++) {
          if (pose.dim[i] < .02 || pose.rise[i] < .5) continue; const o = api.outline(i);
          for (let k = 0; k < o.length; k += 4) {
            const q = o.slice(k, k + 4); if (q.some(v => v[2] < .2)) continue;
            let inside = false;
            for (let a = 0, b = 3; a < 4; b = a++) if ((q[a][1] > y) !== (q[b][1] > y) && x < (q[b][0] - q[a][0]) * (y - q[a][1]) / (q[b][1] - q[a][1]) + q[a][0]) inside = !inside;
            const w = (q[0][2] + q[2][2]) / 2; if (inside && w < bw) { bw = w; best = i; }
          }
        }
        return best;
      },
      /* pictures arrive as small script files, so the page also works straight from a folder */
      load(name, base) {
        const want = []; for (const it of items) for (const d of it.dev) if (d.tex === name) want.push(d);
        return new Promise((ok, no) => {
          const go = () => {
            const im = new Image();
            im.onload = async () => {
              if (im.decode) try { await im.decode(); } catch (e) { /* it is loaded all the same */ }
              const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t);
              gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, im); gl.generateMipmap(gl.TEXTURE_2D);
              gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
              gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
              if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
              for (const d of want) { d.gl = t; d.show = 0; }
              delete window.SCREENS[name]; ok();
            };
            im.onerror = no; im.src = window.SCREENS[name];
          };
          if (window.SCREENS && window.SCREENS[name]) return go();
          const s = document.createElement('script'); s.src = (base || 'tex/') + name + '.js'; s.onload = go; s.onerror = no; document.head.appendChild(s);
        });
      }
    };
    return api;
  };
  window.Ring.R = R;
})();
