import { H, W, type Hand, type Pt, type Quad } from '../types.ts'
import { clamp, dist, ease, pieces } from '../geometry/quad.ts'
import { glow, make, path, rgba, type Ctx } from './canvas.ts'
import type { Bmp } from '../scene/take.ts'
/** Efectos en vivo dentro del marco de los dedos. La idea viene de Finger Quad y Noise Portal; el código es propio. */
export type FxId = 'cyber' | 'negativo' | 'tono' | 'aceite' | 'termico' | 'comic' | 'glitch' | 'pixel' | 'vapor' | 'rayosx' | 'noir' | 'matrix' | 'solar' | 'caricatura' | 'vangogh' | 'lapiz' | 'caleido' | 'borroso' | 'invisible'
export const FX: { id: FxId; name: string }[] = [{ id: 'cyber', name: 'Cyberpunk' }, { id: 'negativo', name: 'Negativo' }, { id: 'tono', name: 'Otro tono' }, { id: 'aceite', name: 'Aceite' }, { id: 'termico', name: 'Térmico' }, { id: 'comic', name: 'Cómic' }, { id: 'glitch', name: 'Glitch' }, { id: 'pixel', name: 'Píxel' },
  { id: 'vapor', name: 'Vaporwave' }, { id: 'rayosx', name: 'Rayos X' }, { id: 'noir', name: 'Cine negro' }, { id: 'matrix', name: 'Matrix' }, { id: 'solar', name: 'Solarizado' }, { id: 'caricatura', name: 'Caricatura' }, { id: 'vangogh', name: 'Van Gogh' }, { id: 'lapiz', name: 'Lápiz' }, { id: 'caleido', name: 'Caleidoscopio' }, { id: 'borroso', name: 'Desenfoque' }, { id: 'invisible', name: 'Invisible' }]

const LEVELS = [[4, 3], [8, 6], [12, 10], [16, 14], [20, 18]] as const
/** Dedo estirado, con histéresis para que la banda no parpadee en el límite. */
export const extended = (h: Hand, tip: number, joint: number, was: boolean) => dist(h[tip], h[0]) > dist(h[joint], h[0]) * (was ? 1.06 : 1.16)
/** Una banda por cada par de dedos contiguos estirados en ambas manos. La primera, índice y pulgar, siempre está. */
export class Bands {
  private on = [true, true, false, false, false]
  reset() { this.on = [true, true, false, false, false] }
  update(l: Hand, r: Hand): Quad[] {
    for (let i = 2; i < 5; i++) { const [a, b] = LEVELS[i]; this.on[i] = this.on[i - 1] && extended(l, a, b, this.on[i]) && extended(r, a, b, this.on[i]) }
    const out: Quad[] = []; for (let i = 1; i < 5 && this.on[i]; i++) out.push([l[LEVELS[i][0]], r[LEVELS[i][0]], r[LEVELS[i - 1][0]], l[LEVELS[i - 1][0]]])
    return out
  }
}
const VS = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p.x*2.-1., 1.-p.y*2., 0., 1.); }`
const GLSL: Record<FxId, string> = {
  cyber: `
    vec2 d = e*2.2; float a=L(V(q-d)), b=L(V(q+vec2(0,-d.y))), f=L(V(q+vec2(d.x,-d.y))), g=L(V(q-vec2(d.x,0))), i=L(V(q+vec2(d.x,0))), j=L(V(q+vec2(-d.x,d.y))), k=L(V(q+vec2(0,d.y))), m=L(V(q+d));
    vec2 s = vec2(f+2.*i+m-a-2.*g-j, j+2.*k+m-a-2.*b-f); float w = smoothstep(.1,.62,length(s)); vec3 t = mix(vec3(.15,.95,1.), vec3(1.,.12,.72), smoothstep(-.35,.35,s.x+.25*sin(uT*1.3+q.y*7.)));
    float x = pow(l,1.12), z = .008+.004*sin(uT*2.1); vec3 sp = vec3(V(q+vec2(z,0)).r, v.g, V(q-vec2(z,0)).b);   // sombras violeta, medios magenta, luces cian: el rostro sigue legible
    vec3 gr = x<.45 ? mix(vec3(.025,.01,.11), vec3(.62,.05,.55), x/.45) : mix(vec3(.62,.05,.55), vec3(.5,1.,1.), (x-.45)/.55);
    c = mix(gr, sp*vec3(1.02,.78,1.2), .3); c += t*w*1.05 + vec3(1.)*pow(w,6.)*.35;
    c *= .9+.1*sin(u.y*1.25); float bar = fract(uT*.33-q.y*1.15); c += vec3(.1,.75,.85)*smoothstep(.965,1.,bar)*.55;
    c = mix(c, vec3(c.b,c.r,c.g)*1.15, step(.975,h(vec2(floor(u.y/34.),floor(uT*9.)))));`,
  negativo: `
    c = 1.-v; float w = L(c); c = mix(vec3(w), c, 1.25); c = mix(c, c*vec3(.82,1.02,1.16), .6); c = (c-.5)*1.12+.5;`,
  tono: `
    float a = uT*.5+q.y*.9; vec3 A = .5+.5*cos(a+vec3(0.,2.1,4.2)), B = .5+.5*cos(a+2.4+vec3(0.,2.1,4.2)); float x = smoothstep(.04,.93,l);
    c = mix(A*.2, mix(A, B, x), x*.75+.25)*(.42+x*.95); c = mix(c, vec3(1.,.98,.95), smoothstep(.86,1.,l)*.6);`,
  aceite: `                                   // cada luminancia elige un color de una tira de ruido que nunca se detiene
    float k = l*5.2 + n(u*.004+uT*.22)*1.5; float a = n(vec2(k, uT*.42)), b = n(vec2(k*1.7+9., uT*.31));
    c = mix(hue(a*1.6+uT*.05), vec3(1.,.98,.9), smoothstep(.72,1.,b)); c = mix(c, vec3(.02,.05,.09), smoothstep(.62,.12,b)*.8);
    c = c*(.45+.8*l) + pow(l,4.)*.25;`,
  termico: `
    float t = clamp(pow(l,.85)*1.12,0.,1.); c = t<.25 ? mix(vec3(.02,.01,.14), vec3(.33,.03,.55), t*4.) : t<.5 ? mix(vec3(.33,.03,.55), vec3(.93,.16,.27), t*4.-1.) : t<.78 ? mix(vec3(.93,.16,.27), vec3(1.,.72,.12), (t-.5)/.28) : mix(vec3(1.,.72,.12), vec3(1.,1.,.88), (t-.78)/.22);`,
  comic: `
    vec3 z = floor(v*4.+.5)/4.; z = mix(vec3(L(z)), z, 1.7); vec2 r = mat2(.707,-.707,.707,.707)*u/13.; float dot_ = length(fract(r)-.5);
    c = mix(z, z*.34, (1.-smoothstep(-.06,.06,dot_-(1.-l)*.58))*step(l,.72)); vec2 d=e*2.5; float w = abs(L(V(q+vec2(d.x,0)))-L(V(q-vec2(d.x,0))))+abs(L(V(q+vec2(0,d.y)))-L(V(q-vec2(0,d.y)))); c *= 1.-smoothstep(.12,.34,w);`,
  glitch: `
    float s = floor(uT*11.), y = floor(u.y/26.), k = step(.8,h(vec2(y,s)))*(h(vec2(y+3.,s))-.5)*.13, a = .007+.006*sin(uT*5.); vec2 r = q+vec2(k,0);
    c = vec3(V(r+vec2(a,0)).r, V(r).g, V(r-vec2(a,0)).b); c = (c-.5)*1.18+.52; c *= .84+.16*sin(u.y*1.55); c += (h(u+uT)-.5)*.07; c = mix(c, c.grb*vec3(.5,1.1,1.25), step(.955,h(vec2(y,s+7.))));`,
  pixel: `
    vec2 g = vec2(26.), m = (floor(u/g)+.5)*g; c = V(m/vec2(1080.,1920.)); vec2 f = abs(fract(u/g)-.5); c = floor(c*6.+.5)/6.; c = mix(vec3(L(c)),c,1.35)*(1.-smoothstep(.42,.5,max(f.x,f.y))*.45);`,
  vapor: `
    float x = smoothstep(.03,.95,l); vec3 A = mix(vec3(.13,.04,.34), vec3(.93,.29,.67), smoothstep(0.,.5,x)); c = mix(A, vec3(1.,.77,.55), smoothstep(.45,.85,x)); c = mix(c, vec3(.62,.96,.98), smoothstep(.82,1.,x));
    c = mix(c, c*mix(vec3(1.12,.9,.86), vec3(.78,.98,1.2), q.y), .7); c *= .93+.07*sin(u.y*.9+uT*3.);`,
  rayosx: `
    vec2 d = e*2.; float w = length(vec2(L(V(q+vec2(d.x,0)))-L(V(q-vec2(d.x,0))), L(V(q+vec2(0,d.y)))-L(V(q-vec2(0,d.y))))), b = 0.; for(int i=0;i<8;i++){ float a=float(i)*.785; b += L(V(q+vec2(cos(a),sin(a))*e*22.)); } b /= 8.;
    float x = pow(1.-l,1.5)*.85 + max(0.,b-l)*1.6; c = mix(vec3(.0,.025,.06), vec3(.5,.86,1.), clamp(x,0.,1.)) + vec3(.72,.95,1.)*smoothstep(.06,.4,w)*.8; c += (h(u*.5+floor(uT*12.))-.5)*.05;`,
  noir: `
    float x = smoothstep(.1,.86,l); x = pow(x,1.3); x += (h(u+floor(uT*24.))-.5)*.13; x *= 1.-.22*step(.985,h(vec2(floor(u.x/3.),floor(uT*7.)))); c = vec3(x)*vec3(1.,.985,.95);`,
  matrix: `
    vec2 g = vec2(12.,17.), k = floor(u/g), f = fract(u/g); vec3 m = V((k+.5)*g/vec2(1080.,1920.)); float x = smoothstep(.1,.92,L(m)), sp = 2.+5.*h(vec2(k.x,3.)), r = fract(k.y/38.-uT*sp*.11+h(vec2(k.x,9.)));
    float ch = floor(uT*(2.+6.*h(k))); vec2 z = floor(f*vec2(5.,7.)); float on = step(.46,h(z+k*7.3+ch*1.7))*step(.5,z.x+.5)*step(z.x,3.5)*step(.5,z.y+.5)*step(z.y,5.5);   // glifos de 4 × 6 puntos que cambian solos
    float tail = pow(1.-r,3.); c = vec3(.0,.03,.015)+vec3(.02,.34,.13)*pow(x,1.4) + on*(vec3(.12,1.,.36)*(x*x*.8+tail*.35*x+.03) + vec3(.8,1.,.85)*step(.97,1.-r)*(.12+x*.6));`,
  solar: `
    vec3 z = abs(sin(v*3.14159*1.55+vec3(0.,.35,.8)+uT*.25)); float x = abs(l*2.-1.); c = mix(z*vec3(1.1,.74,.28), vec3(1.,.8,.32)*x, .42); c = pow(c,vec3(.86)); c += vec3(.16,.02,.22)*(1.-x);`,
  caricatura: `
    vec3 a = vec3(0.); float W = 0.; for(int i=-3;i<=3;i++) for(int j=-3;j<=3;j++){ vec3 z = V(q+vec2(i,j)*e*2.6); float k = exp(-dot(z-v,z-v)*26.); a += z*k; W += k; } a /= W;
    float y = L(a), t = floor(y*5.+.5)/5.; t = mix(t, y, .22); c = a*(t/max(y,.03)); c = mix(vec3(L(c)), c, 1.65)*1.06;
    vec2 d = e*2.4; vec2 s = vec2(L(V(q+vec2(d.x,0)))-L(V(q-vec2(d.x,0))), L(V(q+vec2(0,d.y)))-L(V(q-vec2(0,d.y)))); c *= 1.-smoothstep(.09,.24,length(s))*.94;`,
  vangogh: `
    vec2 d = e*7.; float gx = 0., gy = 0.; for(int i=-1;i<=1;i++){ float o_ = float(i); gx += L(V(q+vec2(d.x,o_*d.y)))-L(V(q+vec2(-d.x,o_*d.y))); gy += L(V(q+vec2(o_*d.x,d.y)))-L(V(q+vec2(o_*d.x,-d.y))); }
    float sw = 6.2832*n(u*.0045+uT*.05); vec2 dir = vec2(-gy,gx)*3. + vec2(cos(sw),sin(sw))*.55; dir = normalize(dir+1e-4);   // pinceladas que siguen los contornos y giran en las zonas lisas
    vec3 a = vec3(0.); float br = 0.; for(int i=-7;i<=7;i++){ vec2 k = dir*float(i)*3.1; a += V(q+k*e); br += h(floor((u+k)/3.4)+floor(uT*3.)*.0); } a /= 15.; br = br/15.-.5;
    c = mix(vec3(L(a)), a, 1.75); c = mix(c, c*mix(vec3(.55,.78,1.35), vec3(1.3,1.08,.5), smoothstep(.25,.75,L(a))), .55); c *= 1.+br*2.3; c += max(0.,br)*.35;`,
  lapiz: `
    vec2 d = e*2.2; vec2 s = vec2(L(V(q+vec2(d.x,0)))-L(V(q-vec2(d.x,0))), L(V(q+vec2(0,d.y)))-L(V(q-vec2(0,d.y)))); float w = smoothstep(.03,.26,length(s)), k = floor(uT*6.), j = n(u*.09+k)*2.6;
    float p1 = smoothstep(.25,.75,.5+.5*sin((u.x+u.y)*.62+j)), p2 = smoothstep(.25,.75,.5+.5*sin((u.x-u.y)*.62+j)); float x = 1.-w*.92; x *= 1.-(1.-p1)*smoothstep(.62,.38,l)*.55; x *= 1.-(1.-p2)*smoothstep(.36,.14,l)*.6;
    c = mix(vec3(.1,.11,.16), vec3(.97,.95,.89), x) - (h(floor(u/2.))-.5)*.05;`,
  caleido: `
    vec2 m = uC, r = (q-m)*vec2(1080.,1920.); float a = atan(r.y,r.x)+uT*.22, R = length(r), k = 6.2832/8.; a = abs(mod(a,k)-k*.5); a += .35; vec2 z = m+vec2(cos(a),sin(a))*R/vec2(1080.,1920.); c = V(1.-abs(1.-abs(mod(z,2.))));
    c = mix(vec3(L(c)), c, 1.5)*1.05; c += .12*hue(R*.0016-uT*.12);`,
  borroso: `
    vec3 a = vec3(0.); float W = 0.; for(int i=0;i<40;i++){ float k = float(i), r = sqrt(k/40.)*46., g = k*2.39996; vec3 z = V(q+vec2(cos(g),sin(g))*r*e); float b = .25+pow(L(z),4.)*2.; a += z*b; W += b; } c = a/W; c = mix(c, vec3(.92,.97,1.), .1) + (h(u)-.5)*.02;`,
  invisible: `
    float k = 1.-uA; vec2 w = (vec2(n(u*.008+uT*2.), n(u*.008-uT*2.+9.))-.5)*k*.09; c = texture(uP, clamp(q+w,0.,1.)).rgb*uG; c += hue(q.y*1.5+uT*.4)*k*.35;`,   // al abrirse ondula como agua; ya abierto es solo el fondo
}
const FS = (body: string) => `#version 300 es
precision highp float; out vec4 o; uniform sampler2D uV, uP; uniform vec3 uG; uniform vec2 uS; uniform vec2 uC; uniform float uT, uA;
float h(vec2 p){ return fract(sin(dot(p, vec2(41.3,289.1)))*45758.5453); }
float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
float L(vec3 c){ return dot(c, vec3(.299,.587,.114)); }
vec3 V(vec2 q){ return texture(uV, clamp(q, 0., 1.)).rgb; }
vec3 hue(float a){ return .5+.5*cos(6.2832*(a+vec3(0.,.33,.67))); }
void main(){
  vec2 q = vec2(gl_FragCoord.x, uS.y-gl_FragCoord.y)/uS, u = q*vec2(1080.,1920.), e = vec2(1./1080.,1./1920.); vec3 v = V(q), c; float l = L(v);
  ${body}
  o = vec4(clamp(c,0.,1.)*uA, uA);
}`
type Prog = { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null>; ok?: boolean }
export class Portal {
  readonly bands = new Bands(); private cv = make(2, 2); private gl: WebGL2RenderingContext | null = null; private progs = new Map<FxId, Prog>(); private tried = false
  private back: WebGLTexture | null = null; private a = 0; private last = 0; private held: Quad[] = []
  private init() {
    this.tried = true; const g = this.cv.getContext('webgl2', { premultipliedAlpha: true, antialias: true, preserveDrawingBuffer: true }) as WebGL2RenderingContext | null; if (!g) return
    g.getExtension('KHR_parallel_shader_compile'); g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0)
    const tex = (unit: number) => { const x = g.createTexture(); g.activeTexture(unit); g.bindTexture(g.TEXTURE_2D, x); for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v); return x }
    this.back = tex(g.TEXTURE1); tex(g.TEXTURE0); this.sent = null
    this.cv.addEventListener?.('webglcontextlost', () => { this.gl = null; this.tried = false; this.progs.clear(); this.cv = make(2, 2) }); this.gl = g
  }
  /** Compila todos los filtros en segundo plano para que cambiar no corte la imagen. */
  warm() { if (!this.gl && !this.tried) this.init(); FX.forEach((f, i) => setTimeout(() => this.gl && this.start(f.id), 60 * i)) }
  private start(id: FxId): Prog {
    const old = this.progs.get(id); if (old) return old
    const g = this.gl!, p = g.createProgram()!; for (const [t, s] of [[g.VERTEX_SHADER, VS], [g.FRAGMENT_SHADER, FS(GLSL[id])]] as const) { const x = g.createShader(t)!; g.shaderSource(x, s); g.compileShader(x); g.attachShader(p, x) }
    g.bindAttribLocation(p, 0, 'p'); g.linkProgram(p); const r: Prog = { p, u: {} }; this.progs.set(id, r); return r
  }
  private use(id: FxId): Prog | null {
    const g = this.gl!, r = this.start(id); if (r.ok === undefined) { r.ok = !!g.getProgramParameter(r.p, g.LINK_STATUS); if (!r.ok) console.error('Filtro', id, g.getAttachedShaders(r.p)?.map(x => g.getShaderInfoLog(x)).join('')); for (const n of ['uV', 'uP', 'uG', 'uS', 'uT', 'uA', 'uC']) r.u[n] = g.getUniformLocation(r.p, n) }
    if (!r.ok) return null; g.useProgram(r.p); return r
  }
  /** Fondo vacío ya compuesto como se ve en pantalla, y la ganancia que lo iguala con la luz actual. */
  plate: Bmp | null = null; gain: [number, number, number] = [1, 1, 1]; private sent: Bmp | null = null
  private list(fx: FxId) { return FX.filter(f => f.id !== 'invisible' || this.plate || fx === 'invisible') }
  /** `quads` vacío cierra el portal con un fundido. Se dibuja sobre el video y debajo de objetos y HUD. */
  draw(c: Ctx, quads: Quad[], fx: FxId, t: number) {
    const now = performance.now(), dt = Math.min(.1, (now - this.last) / 1000); this.last = now
    if (quads.length) this.held = quads; this.a = clamp(this.a + (quads.length ? dt / .16 : -dt / .2)); if (this.a <= 0 || !this.held.length) return
    if (!this.gl && !this.tried) this.init(); const g = this.gl, F = this.list(fx), i0 = F.findIndex(f => f.id === fx), at = (i: number) => F[(i0 + i) % F.length]; if (g) this.filter(c, g, at, t)
    this.held.forEach((q, i) => this.frame(c, q, i, t, ease(this.a), at(i).id === 'invisible' && !this.plate ? 'Falta el fondo' : at(i).name))
  }
  private filter(c: Ctx, g: WebGL2RenderingContext, at: (i: number) => { id: FxId }, t: number) {
    const src = c.canvas, w = src.width, h = src.height; if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h }
    g.viewport(0, 0, w, h); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, src as HTMLCanvasElement)
    if (this.plate && this.sent !== this.plate) { this.sent = this.plate; g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, this.back); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, this.plate as HTMLCanvasElement); g.activeTexture(g.TEXTURE0) }
    this.held.forEach((q, i) => {
      const id = at(i).id; if (id === 'invisible' && !this.plate) return; const r = this.use(id); if (!r) return; g.uniform1i(r.u.uP, 1); g.uniform3f(r.u.uG, ...this.gain)
      g.uniform2f(r.u.uS, w, h); g.uniform1f(r.u.uT, t % 600); g.uniform1f(r.u.uA, ease(this.a)); g.uniform2f(r.u.uC, (q[0].x + q[1].x + q[2].x + q[3].x) / 4 / W, (q[0].y + q[1].y + q[2].y + q[3].y) / 4 / H)
      g.bufferData(g.ARRAY_BUFFER, new Float32Array(pieces(q).tris.flat().flatMap(p => [p.x / W, p.y / H])), g.DYNAMIC_DRAW); g.drawArrays(g.TRIANGLES, 0, 6)
    })
    c.drawImage(this.cv, 0, 0, W, H)
  }
  /** Marco cyberpunk: trazo cian a magenta, esquinas gruesas, un pulso que lo recorre y la etiqueta del filtro. */
  private frame(c: Ctx, q: Quad, i: number, t: number, a: number, name: string) {
    const CY = '#3DF5FF', MG = '#FF2FB2', at = (p: Pt, o: Pt, d: number) => { const n = Math.max(1, dist(p, o)), k = Math.min(.42, d / n); return { x: p.x + (o.x - p.x) * k, y: p.y + (o.y - p.y) * k } }
    const g = c.createLinearGradient(q[0].x, q[0].y, q[2].x, q[2].y); g.addColorStop(0, CY); g.addColorStop(.5, '#A98BFF'); g.addColorStop(1, MG)
    c.save(); c.globalAlpha = a; c.lineJoin = 'miter'; c.lineCap = 'butt'
    c.globalCompositeOperation = 'lighter'; c.strokeStyle = g; path(c, q, true); for (const [w, o] of [[26, .1], [14, .16], [7, .3]]) { c.globalAlpha = a * o; c.lineWidth = w; c.stroke() }
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = a; c.lineWidth = 2.5; c.stroke()
    const len = i ? 26 : clamp(dist(q[0], q[1]) * .16, 26, 78)
    q.forEach((p, k) => { const b = at(p, q[(k + 3) % 4], len), n = at(p, q[(k + 1) % 4], len); path(c, [b, p, n]); c.strokeStyle = k === 0 || k === 3 ? CY : MG; c.lineWidth = i ? 6 : 10; c.stroke(); c.strokeStyle = '#ffffff'; c.lineWidth = 2; c.stroke() })
    const per = q.map((p, k) => dist(p, q[(k + 1) % 4])), all = per.reduce((x, y) => x + y, 0); c.globalCompositeOperation = 'lighter'
    for (const o of [0, .5]) for (let n = 0; n < 9; n++) { let d = (((t * .34 + o - n * .006) % 1) + 1) % 1 * all, k = 0; while (k < 3 && d > per[k]) d -= per[k++]; const u = d / Math.max(1, per[k]), p = q[k], z = q[(k + 1) % 4]; glow(c, p.x + (z.x - p.x) * u, p.y + (z.y - p.y) * u, 20 - n * 1.5, 20 - n * 1.5, o ? MG : CY, .8 * (1 - n / 9)) }
    const X = pieces(q).x; if (X) { const b = .8 + .2 * Math.sin(t * 9); glow(c, X.x, X.y, 70, 70, MG, .55 * b); glow(c, X.x, X.y, 34, 34, CY, .9 * b); glow(c, X.x, X.y, 11, 11, '#ffffff', 1) }   // el nudo donde el cuadro se divide
    c.globalCompositeOperation = 'source-over'
    // La etiqueta sigue el borde inferior. Con el cuadro girado baja a la esquina izquierda y queda horizontal.
    const low = X ? (q[0].y > q[3].y ? q[0] : q[3]) : q[3], an = X ? 0 : Math.atan2(q[2].y - q[3].y, q[2].x - q[3].x)
    if (!i && dist(q[2], q[3]) > 230 && Math.abs(an) < 1.2) {
      c.translate(low.x, low.y); c.rotate(an); const s = name.toUpperCase(); c.font = '600 22px "IBM Plex Mono", monospace'; c.textAlign = 'left'; const w = c.measureText(s).width + 28, x = Math.min(len + 14, 92)
      path(c, [{ x, y: 14 }, { x: x + w, y: 14 }, { x: x + w - 10, y: 46 }, { x, y: 46 }], true); c.fillStyle = CY; c.fill(); c.fillStyle = '#05080f'; c.fillText(s, x + 11, 38)
      for (let n = 0; n < 7; n++) { c.fillStyle = rgba(MG, .35 + .65 * Math.abs(Math.sin(t * 3 + n * .8))); c.fillRect(x + w + 10 + n * 11, 24, 5, 14) }
    }
    c.restore()
  }
}
