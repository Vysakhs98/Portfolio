/* The visitor's light: a small fluid simulation. Moving the pointer stirs it and leaves light in it, the ring reads it back
   to show what is hidden in the glass. Stable fluids in seven short passes: carry, curl, swirl, divergence, pressure, correct, carry the light. */
window.Ink = function (gl, quad) {
  'use strict';
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return null;
  const HEAD = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 v; out vec4 o; uniform vec2 uT,uA; uniform sampler2D uV,uX; uniform float uDt,uKeep;
uniform vec4 uS[3],uF[3]; uniform vec2 uR[3];
float seg(vec2 p,vec4 s){vec2 a=p-s.xy,b=s.zw-s.xy;vec2 d=a-b*clamp(dot(a,b)/max(dot(b,b),1e-9),0.,1.);return dot(d,d);}
`;
  const VERT = `#version 300 es
precision highp float; layout(location=0) in vec2 aP; out vec2 v; void main(){v=aP*.5+.5;gl_Position=vec4(aP,0.,1.);}`;
  /* velocities are in window heights per second, so the flow looks the same in every window */
  const SRC = {
    move: `void main(){ vec2 u=texture(uV,v-uDt*texture(uV,v).xy/uA).xy*uKeep,p=v*uA;
      for(int i=0;i<3;i++) u=mix(u,uF[i].xy,exp(-seg(p,uS[i])/uR[i].x)*uF[i].z); o=vec4(u,0.,1.); }`,
    curl: `void main(){ o=vec4(texture(uV,v+vec2(uT.x,0.)).y-texture(uV,v-vec2(uT.x,0.)).y-texture(uV,v+vec2(0.,uT.y)).x+texture(uV,v-vec2(0.,uT.y)).x,0.,0.,1.); }`,
    swirl: `void main(){ float c=texture(uX,v).x; vec2 f=vec2(abs(texture(uX,v+vec2(0.,uT.y)).x)-abs(texture(uX,v-vec2(0.,uT.y)).x),abs(texture(uX,v-vec2(uT.x,0.)).x)-abs(texture(uX,v+vec2(uT.x,0.)).x));
      f=f/(length(f)+1e-4)*c*uKeep; o=vec4(clamp(texture(uV,v).xy+f*uDt,-9.,9.),0.,1.); }`,
    div: `void main(){ vec2 c=texture(uV,v).xy; float l=texture(uV,v-vec2(uT.x,0.)).x,r=texture(uV,v+vec2(uT.x,0.)).x,b=texture(uV,v-vec2(0.,uT.y)).y,t=texture(uV,v+vec2(0.,uT.y)).y;
      if(v.x<uT.x)l=-c.x; if(v.x>1.-uT.x)r=-c.x; if(v.y<uT.y)b=-c.y; if(v.y>1.-uT.y)t=-c.y; o=vec4(.5*(r-l+t-b),0.,0.,1.); }`,
    press: `void main(){ o=vec4((texture(uX,v-vec2(uT.x,0.)).x+texture(uX,v+vec2(uT.x,0.)).x+texture(uX,v-vec2(0.,uT.y)).x+texture(uX,v+vec2(0.,uT.y)).x-texture(uV,v).x)*.25,0.,0.,1.); }`,
    fix: `void main(){ o=vec4(texture(uV,v).xy-.5*vec2(texture(uX,v+vec2(uT.x,0.)).x-texture(uX,v-vec2(uT.x,0.)).x,texture(uX,v+vec2(0.,uT.y)).x-texture(uX,v-vec2(0.,uT.y)).x),0.,1.); }`,
    glow: `void main(){ vec2 c=texture(uX,v-uDt*texture(uV,v).xy/uA).rg*uKeep,p=v*uA;
      for(int i=0;i<3;i++) c=mix(c,vec2(1.,uF[i].w),exp(-seg(p,uS[i])/uR[i].y)*abs(uF[i].z)*step(.001,uR[i].y)); o=vec4(c,0.,1.); }`
  };
  const vs = gl.createShader(gl.VERTEX_SHADER); gl.shaderSource(vs, VERT); gl.compileShader(vs);
  const P = {};
  for (const k in SRC) {
    const f = gl.createShader(gl.FRAGMENT_SHADER), p = gl.createProgram(); gl.shaderSource(f, HEAD + SRC[k]); gl.compileShader(f);
    if (!gl.getShaderParameter(f, gl.COMPILE_STATUS)) throw new Error('ink ' + k + ': ' + gl.getShaderInfoLog(f));
    gl.attachShader(p, vs); gl.attachShader(p, f); gl.linkProgram(p);
    const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[n] = gl.getUniformLocation(p, n); }
    P[k] = { p, u };
  }
  const target = (w, h) => {
    const t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { t, f, w, h };
  };
  const free = o => { gl.deleteTexture(o.t); gl.deleteFramebuffer(o.f); };
  let G = null, W = 1, H = 1, asp = 1, alive = 0;
  const S = new Float32Array(12), F = new Float32Array(12), D = new Float32Array(6);

  return {
    /* the grid follows the shape of the window */
    size(w, h, small) {
      if (G && w === W && h === H) return; W = w; H = h; asp = w / h;
      const a = small ? 72 : 112, b = small ? 176 : 288, k = Math.min(1, asp), fit = n => [Math.max(8, Math.round(n * asp / k)), Math.max(8, Math.round(n / k))];
      const [sw, sh] = fit(a), [dw, dh] = fit(b); if (G) Object.values(G).forEach(free);
      G = { v: target(sw, sh), v2: target(sw, sh), p: target(sw, sh), p2: target(sw, sh), c: target(sw, sh), g: target(dw, dh), g2: target(dw, dh) };
      gl.bindTexture(gl.TEXTURE_2D, null);
    },
    /* lamps: up to three lights as {x, y, ox, oy, push, light, radius, hue}, in page pixels */
    step(dt, lamps, rounds) {
      if (!G) return; dt = Math.min(dt, .034);
      let busy = false; S.fill(-9); F.fill(0); D.fill(1e-6);
      lamps.slice(0, 3).forEach((l, i) => {
        if (!l || !(l.light > .002)) return; busy = true;
        let vx = (l.x - l.ox) / H / dt, vy = -(l.y - l.oy) / H / dt; const n = Math.hypot(vx, vy), m = Math.min(1, 5 / (n || 1)) * .8; vx *= m; vy *= m;
        S.set([l.ox / H, 1 - l.oy / H, l.x / H, 1 - l.y / H], i * 4); F.set([vx, vy, Math.min(1, l.push * Math.min(1, n * 2)), l.hue], i * 4);
        const r = l.radius; D[i * 2] = r * r * .8; D[i * 2 + 1] = r * r;
      });
      if (busy) alive = 3.2; else if ((alive -= dt) <= 0) return;
      gl.bindVertexArray(quad); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
      const run = (name, out, a, b, keep) => {
        const { p, u } = P[name]; gl.useProgram(p); gl.bindFramebuffer(gl.FRAMEBUFFER, out.f); gl.viewport(0, 0, out.w, out.h);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, a.t); if (u.uV) gl.uniform1i(u.uV, 0);
        if (u.uX) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, b.t); gl.uniform1i(u.uX, 1); }
        if (u.uT) gl.uniform2f(u.uT, 1 / G.v.w, 1 / G.v.h); if (u.uA) gl.uniform2f(u.uA, asp, 1); if (u.uDt) gl.uniform1f(u.uDt, dt); if (u.uKeep) gl.uniform1f(u.uKeep, keep);
        if (u.uS) { gl.uniform4fv(u.uS, S); gl.uniform4fv(u.uF, F); gl.uniform2fv(u.uR, D); }
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      };
      const swap = (a, b) => { const t = G[a]; G[a] = G[b]; G[b] = t; };
      run('move', G.v2, G.v, null, Math.exp(-dt * .9)); swap('v', 'v2');
      run('curl', G.c, G.v); run('swirl', G.v2, G.v, G.c, 26); swap('v', 'v2');
      run('div', G.c, G.v); for (let i = 0; i < (rounds || 14); i++) { run('press', G.p2, G.c, G.p); swap('p', 'p2'); }
      run('fix', G.v2, G.v, G.p); swap('v', 'v2');
      /* the light itself: how strong it is depends on each lamp, not on its speed */
      lamps.slice(0, 3).forEach((l, i) => { F[i * 4 + 2] = l && l.light > .002 ? Math.min(1, l.light) : 0; });
      run('glow', G.g2, G.v, G.g, Math.exp(-dt * 1.15)); swap('g', 'g2');
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindVertexArray(null);
    },
    get glow() { return G && G.g.t; }, get flow() { return G && G.v.t; }, get alive() { return alive > 0; }
  };
};
