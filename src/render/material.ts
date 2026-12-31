import type { Bmp, ObjectAssets, Styled } from '../scene/take.ts'
import type { StyleId } from '../types.ts'
import { ctx, make } from './canvas.ts'
const VS = `#version 300 es
in vec2 p; out vec2 uv; void main(){ uv = vec2(p.x*.5+.5, .5-p.y*.5); gl_Position = vec4(p,0.,1.); }`
const LIB = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform sampler2D uA, uB, uX; uniform vec2 px; uniform float uT, uSeed;
float h1(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)) + uSeed*7.3)*43758.5453); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1,0)),f.x), mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x), f.y); }
float lum(vec3 c){ return dot(c, vec3(.299,.587,.114)); }
vec4 un(vec4 c){ return c.a > .002 ? vec4(c.rgb/c.a, c.a) : vec4(0.); }
vec3 nrm(vec2 q){ // relieve: silueta suave + detalle de luminancia
  vec2 e = px*2.5; float k = 2.2;
  float dx = texture(uX,q+vec2(e.x,0)).g - texture(uX,q-vec2(e.x,0)).g, dy = texture(uX,q+vec2(0,e.y)).g - texture(uX,q-vec2(0,e.y)).g;
  float lx = lum(texture(uA,q+vec2(e.x,0)).rgb)-lum(texture(uA,q-vec2(e.x,0)).rgb), ly = lum(texture(uA,q+vec2(0,e.y)).rgb)-lum(texture(uA,q-vec2(0,e.y)).rgb);
  return normalize(vec3(-(dx*3.+lx)*k, -(dy*3.+ly)*k, 1.)); }
`
/** Reinterpreta el recorte como otro material. Es un efecto gráfico local, no una imagen generada. */
const BAKE = LIB + `uniform int uStyle; uniform vec2 uLum;
vec3 grad4(float t, vec3 a, vec3 b, vec3 c, vec3 d){ return t<.33 ? mix(a,b,t/.33) : t<.7 ? mix(b,c,(t-.33)/.37) : mix(c,d,(t-.7)/.3); }
void main(){
  vec4 s = un(texture(uA,uv)); float E = texture(uX,uv).r; vec3 n = nrm(uv);
  float L = lum(s.rgb), blur = 0.; for(int i=0;i<8;i++){ float a=float(i)*.7854; blur += lum(un(texture(uA,uv+vec2(cos(a),sin(a))*px*7.)).rgb); } blur/=8.;
  float ridge = smoothstep(.012,.075,L-blur), green = clamp((s.g-max(s.r,s.b))*5.+.35,0.,1.);
  float warm = clamp((s.r-s.g)*4.,0.,1.), brush = vn(vec2(uv.x*18., uv.y*340.))*.5+vn(vec2(uv.x*60.,uv.y*900.))*.5;
  float key = pow(max(0.,dot(n,normalize(vec3(-.55,-.6,.62)))),2.), cool = pow(max(0.,dot(n,normalize(vec3(.8,.1,.45)))),3.);
  float env = .5+.5*sin(n.x*5.+n.y*7.+L*6.); vec3 c;
  float N = (L-uLum.x)/max(uLum.y,.07);                       // luminancia relativa al propio objeto
  float T = clamp(.36+N*.2+key*.34+cool*.1,0.,1.); float neutral = 1.-smoothstep(.04,.2,max(s.r,max(s.g,s.b))-min(s.r,min(s.g,s.b)));
  if(uStyle==0){
    vec3 leaf = grad4(T, vec3(.012,.045,.058), vec3(.045,.19,.215), vec3(.17,.47,.48), vec3(.78,1.,.96));
    vec3 pot = grad4(T, vec3(.016,.022,.026), vec3(.07,.09,.1), vec3(.24,.28,.29), vec3(.9,.93,.9)) * (.8+.4*brush);
    c = mix(leaf*(.86+.22*brush), pot, warm*(1.-green*.6));
    c += vec3(.95,.56,.36)*key*env*.28*(.35+warm);
    c += vec3(.25,.85,.86)*cool*.55;
    c = mix(c, pot*1.05+vec3(.0,.02,.022), neutral*.55);
    float line = smoothstep(.94,.985,sin((uv.y+n.x*.05+vn(uv*3.)*.02)*62.)) * neutral * smoothstep(.3,.8,texture(uX,uv).g);
    float fib = clamp(max(max(ridge*(1.-warm), E*.7), line),0.,1.); c = mix(c, vec3(.42,.98,.93), fib*.85);
    c += vec3(.81,1.,.38)*step(.985,h1(floor(uv/px/5.)))*ridge*.8;
  } else if(uStyle==1){
    float ca = pow(vn(uv*vec2(9.,7.)+n.xy*2.6)*vn(uv*vec2(17.,13.)-n.xy*3.4),1.4)*2.4;
    c = grad4(clamp(T*.74+env*.24-.08,0.,1.), vec3(.03,.035,.05), vec3(.13,.145,.18), vec3(.46,.49,.52), vec3(.95,.94,.9));
    c += vec3(1.,.56,.14)*ca*.55; c += vec3(1.,.88,.66)*pow(key,4.)*.45 + vec3(.4,.72,.95)*cool*.45;
    c = mix(c, vec3(1.,.94,.82), max(E*.62, ridge*.4)); c = 1.-exp(-c*1.75);   // comprime altas luces: el vidrio conserva detalle
  } else {
    float ten = smoothstep(.35,.9,sin((uv.x*1.6+uv.y+vn(uv*7.)*.35)*70.)*.5+.5);
    c = grad4(T, vec3(.035,.018,.02), vec3(.2,.12,.115), vec3(.52,.44,.4), vec3(.97,.94,.86));
    c = mix(c, c*vec3(.5,.36,.36), ten*.55); c += vec3(.95,.9,.8)*pow(key,2.)*env*.6 + vec3(.35,.5,.55)*cool*.5;
    c = mix(c, vec3(.9,.86,.78), E*.6); c = mix(c, vec3(.92,.42,.28), ridge*.35);
  }
  o = vec4(clamp(c,0.,1.)*s.a, s.a);
}`
/** Mezcla original → material con una costura luminosa que baja por la silueta. */
const LIT = LIB + `uniform float uP, uAng, uPulse, uHasA, uFlip; uniform vec3 uWarm, uCool, uAcc;
void main(){
  vec4 a = texture(uA,uv), b = texture(uB,uv); vec3 n = nrm(uv); n.x *= uFlip;
  float E = texture(uX,uv).r, w = (vn(vec2(uv.x*7.,uSeed+uT*.8))-.5)*.05+(vn(vec2(uv.x*38.,uT*3.))-.5)*.022;
  float d = uP + w - uv.y, m = smoothstep(-.004,.004,d);           // >0 ya transformado
  vec3 B = b.a>.002 ? b.rgb/b.a : vec3(0.); float bl = lum(B), sat = max(B.r,max(B.g,B.b))-min(B.r,min(B.g,B.b));
  float fib = smoothstep(.22,.6,sat)*smoothstep(.45,.85,max(B.r,max(B.g,B.b)));
  float run = pow(.5+.5*sin(uv.y*16.+vn(uv*5.)*5.+uT*3.4),6.);
  vec3 L = B*(1.-fib*.12) + B*fib*run*.6*uPulse;
  float rim = 1.-n.z; L += uWarm*max(0.,-n.x)*rim*.75 + uCool*max(0.,n.x)*rim*.85;   // color de la habitación
  float g = fract((uv.x*cos(.6)+uv.y*sin(.6))*.8 + uAng*1.6 - uT*.085), band = exp(-pow((g-.5)*13.,2.));
  L += (.12+bl)*band*.42*vec3(.95,1.,.97);
  float hot = exp(-max(d,0.)*15.)*m; L += uAcc*hot*(.06+.6*E+.3*bl)*.6;                // metal recién formado
  vec4 S = vec4(clamp(L,0.,1.)*b.a, b.a), A = a*uHasA;
  float pre = exp(-max(-d,0.)*16.)*(1.-m); A.rgb = mix(A.rgb, uAcc*E*A.a, pre*.85);        // digitalización previa
  vec4 c = mix(A,S,m);
  float seam = exp(-abs(d)*150.)+.35*exp(-abs(d)*34.); c.rgb += (uAcc*.5+.5)*seam*c.a*step(.0005,uP)*step(uP,1.12);
  o = vec4(min(c.rgb,vec3(c.a)), c.a);
}`
type Prog = { p: WebGLProgram; u: Record<string, WebGLUniformLocation> }
/** Un solo contexto WebGL2 y un caché de texturas con dueño único. */
export class Material {
  readonly canvas = make(8, 8); private gl: WebGL2RenderingContext | null; private bake!: Prog; private lit!: Prog
  private tex = new Map<Bmp, WebGLTexture>(); private used = new Set<Bmp>()
  constructor() {
    this.gl = this.canvas.getContext('webgl2', { premultipliedAlpha: true, alpha: true, preserveDrawingBuffer: true, antialias: false }) as WebGL2RenderingContext | null
    if (this.gl) this.init()
    this.canvas.addEventListener?.('webglcontextlost', (e: Event) => { e.preventDefault(); this.tex.clear(); this.dead = true })
    this.canvas.addEventListener?.('webglcontextrestored', () => { this.init(); this.dead = false })
  }
  private dead = false
  get ok() { return !!this.gl && !this.dead }
  get textures() { return this.tex.size }
  private init() {
    const gl = this.gl!
    const mk = (fs: string): Prog => {
      const p = gl.createProgram()!
      for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]] as const) {
        const h = gl.createShader(t)!; gl.shaderSource(h, s); gl.compileShader(h)
        if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(h) ?? 'shader')
        gl.attachShader(p, h)
      }
      gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p)
      const u: Prog['u'] = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i)!.name; u[n] = gl.getUniformLocation(p, n)! }
      return { p, u }
    }
    this.bake = mk(BAKE); this.lit = mk(LIT)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.disable(gl.BLEND)
  }
  private bind(unit: number, b: Bmp) {
    const gl = this.gl!; gl.activeTexture(gl.TEXTURE0 + unit); this.used.add(b)
    let t = this.tex.get(b)
    if (t) return gl.bindTexture(gl.TEXTURE_2D, t)
    t = gl.createTexture()!; this.tex.set(b, t); gl.bindTexture(gl.TEXTURE_2D, t)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, b)
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v)
  }
  private run(P: Prog, w: number, h: number, a: Bmp, b: Bmp, x: Bmp, set: (u: Prog['u']) => void) {
    const gl = this.gl!
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h }
    gl.viewport(0, 0, w, h); gl.useProgram(P.p); this.bind(0, a); this.bind(1, b); this.bind(2, x)
    gl.uniform1i(P.u.uA, 0); if (P.u.uB) gl.uniform1i(P.u.uB, 1); gl.uniform1i(P.u.uX, 2); gl.uniform2f(P.u.px, 1 / a.width, 1 / a.height); set(P.u)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  /** Efecto gráfico local de falso color y relieve. */
  bakeLocal(a: ObjectAssets, style: StyleId, seed = 7): Bmp {
    const o = make(a.w, a.h), g = ctx(o)
    if (!this.ok) { g.drawImage(a.orig, 0, 0); g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(20,90,95,.65)'; g.fillRect(0, 0, a.w, a.h); g.drawImage(a.line, 0, 0); return o }
    const q = make(24, 24), qg = ctx(q, true); qg.drawImage(a.orig, 0, 0, 24, 24)
    const d = qg.getImageData(0, 0, 24, 24).data, v: number[] = []; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 160) v.push((d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114) / 255)
    const m = v.reduce((x, y) => x + y, 0) / (v.length || 1), sd = Math.sqrt(v.reduce((x, y) => x + (y - m) ** 2, 0) / (v.length || 1))
    this.run(this.bake, a.w, a.h, a.orig, a.orig, a.aux, u => { this.gl!.uniform1i(u.uStyle, { cyberpunk: 0, cristal: 1, biomecanico: 2 }[style]); this.gl!.uniform1f(u.uSeed, seed); this.gl!.uniform2f(u.uLum, m, sd); if (u.uT) this.gl!.uniform1f(u.uT, 0) })
    g.drawImage(this.canvas, 0, 0); return o
  }
  /** `p` recorre la altura del recorte: ≤ 0 anterior, ≥ 1,1 nuevo. */
  render(a: ObjectAssets, from: Styled | null, to: Styled, p: number, t: number, o: { ang: number; warm: number[]; cool: number[]; seed: number; flip: boolean; pulse: number }): Bmp {
    if (!this.ok) return p > .5 ? to.canvas : from?.canvas ?? a.orig
    const acc = { cyberpunk: [.44, .96, .91], cristal: [1, .78, .42], biomecanico: [1, .52, .36] }[to.style]
    this.run(this.lit, a.w, a.h, from?.canvas ?? a.orig, to.canvas, a.aux, u => {
      const gl = this.gl!
      gl.uniform1f(u.uP, p); gl.uniform1f(u.uT, t); gl.uniform1f(u.uAng, o.ang); gl.uniform1f(u.uSeed, o.seed); gl.uniform1f(u.uPulse, o.pulse); gl.uniform1f(u.uHasA, 1); gl.uniform1f(u.uFlip, o.flip ? -1 : 1)
      gl.uniform3fv(u.uWarm, o.warm); gl.uniform3fv(u.uCool, o.cool); gl.uniform3fv(u.uAcc, acc)
    })
    return this.canvas
  }
  /** Libera las texturas que no se usaron desde la última llamada. */
  sweep() { for (const [b, t] of this.tex) if (!this.used.has(b)) { this.gl?.deleteTexture(t); this.tex.delete(b) } this.used.clear() }
  dispose() { for (const t of this.tex.values()) this.gl?.deleteTexture(t); this.tex.clear(); this.gl?.getExtension('WEBGL_lose_context')?.loseContext() }
}
