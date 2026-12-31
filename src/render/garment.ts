import { H, W } from '../types.ts'
import type { Pt } from '../types.ts'
import { clamp, lerp } from '../geometry/quad.ts'
import { place, type Head, type V3 } from '../geometry/head.ts'
import type { Ctx } from './canvas.ts'
/** Imagen reducida con la silueta de la ropa en su canal alfa, vista en el instante `t`. `map`: esquinas (0,0), (1,0) y (0,1) de la silueta en la composición. */
export type Cloth = { t: number; w: number; h: number; a: Uint8ClampedArray; ref: [number, number]; tone: [V3, V3]; waist: number | null; map: [Pt, Pt, Pt]; lut?: Uint8Array }
/** `m`: 0 tela de un color, 1 camuflaje, 2 escocés, 3 holográfica, 4 cyberpunk. */
type Fabric = { m: number; a: string; tex: string; k: number }
export const FABRICS: Record<'torso' | 'pantalon', Fabric[]> = {
  torso: [{ m: 4, a: '#666e84', tex: 'knitted_fleece', k: 6 }, { m: 0, a: '#4a6f9e', tex: 'denim_fabric_03', k: 9 }, { m: 2, a: '#b3262b', tex: 'knitted_fleece', k: 6 }, { m: 1, a: '#6f7450', tex: 'denim_fabric_03', k: 9 }, { m: 0, a: '#e9e4d8', tex: 'knitted_fleece', k: 6 }, { m: 3, a: '#c9d3ff', tex: 'knitted_fleece', k: 6 }],
  pantalon: [{ m: 4, a: '#4b5268', tex: 'denim_fabric_03', k: 9 }, { m: 0, a: '#35557f', tex: 'denim_fabric_03', k: 9 }, { m: 0, a: '#8a5a33', tex: 'ribbed_corduroy', k: 8 }, { m: 1, a: '#6f7450', tex: 'denim_fabric_03', k: 9 }, { m: 0, a: '#26272c', tex: 'denim_fabric_03', k: 9 }],
}
/** Altura de la cintura bajo el rostro, en centímetros, cuando la imagen no la muestra. */
export const WAIST = 70
const VS = `#version 300 es
in vec2 p; out vec2 uv; void main(){ uv=vec2(p.x*.5+.5,.5-p.y*.5); gl_Position=vec4(p,0.,1.); }`
const HEAD = `#version 300 es
precision highp float; precision highp sampler3D; in vec2 uv; out vec4 o; uniform sampler2D F,A,B,E,X,Z,I,D; uniform sampler3D Y; uniform vec2 S; uniform mat3 Ma,Mb; uniform float U,T,K,C; uniform vec4 N; uniform vec3 L,R0,R1,T0,T1; uniform vec4 P0,P1; uniform vec2 V;
vec3 lin(vec3 c){ return pow(max(c,0.),vec3(2.2)); } float lum(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y); }
`
const CUT = 'vec4 at(sampler2D t,vec2 q){ vec4 c=texture(t,q); vec2 b=smoothstep(vec2(-.03),vec2(-.005),q)*smoothstep(vec2(1.03),vec2(1.005),q); c.a*=b.x*b.y; return c; }\n'
/** La silueta llega unas pocas veces por segundo. Entre una y otra se lleva a la imagen actual: cada punto busca a su alrededor, en la imagen de esa silueta, colores parecidos al suyo y toma lo que eran. Así el borde calza y sigue a los brazos. */
const EDGE = HEAD + CUT + `void main(){ vec3 c=textureLod(F,uv,1.5).rgb; float s=0.,w=0.; vec2 P=uv*S; mat2 G=mat2(-.7374,-.6755,.6755,-.7374); vec2 v=vec2(1.,0.);
  for(int i=0;i<32;i++){ float r=float(i)/31.; r=r*r*.75+r*.25; vec2 q=P+v*r*C; v=G*v; float n=exp(-r*r*3.2)+.02;
    if(U<.999){ vec4 a=at(A,(Ma*vec3(q,1.)).xy); vec3 d=a.rgb-c; float k=(1.-U)*n*(exp(-dot(d,d)*130.)+2e-4); s+=k*a.a; w+=k; }
    if(U>.001){ vec4 b=at(B,(Mb*vec3(q,1.)).xy); vec3 d=b.rgb-c; float k=U*n*(exp(-dot(d,d)*130.)+2e-4); s+=k*b.a; w+=k; } }
  // z: ropa según la silueta sola, que recuerda lo que hay detrás de las manos. Si el color de este punto no es de piel, la tela se queda aunque una mano acabe de pasar por aquí.
  float m=smoothstep(.38,.66,s/w),z=mix(at(A,(Ma*vec3(P,1.)).xy).a,at(B,(Mb*vec3(P,1.)).xy).a,U); vec3 c0=textureLod(F,uv,.8).rgb; vec4 y=texture(Y,c0*(15./16.)+.5/16.); float hd=texture(I,uv).r,sk=smoothstep(.55,.85,y.g)*(1.-smoothstep(.3,.6,y.r)); float al=0.; for(int i=0;i<3;i++){ float a=.6+float(i)*2.0944; vec4 q=texture(Y,textureLod(F,uv+vec2(cos(a),sin(a))*13./S,2.).rgb*(15./16.)+.5/16.); al+=smoothstep(.4,.7,q.g)*(1.-smoothstep(.3,.6,q.r))/3.; }
  // Piel de verdad es una zona; el borde entre dos colores de un estampado es solo una línea.
  sk*=max(smoothstep(.25,.55,hd),smoothstep(.38,.62,al));
  float inside=smoothstep(.4,.65,z),deep=z; for(int i=0;i<4;i++){ vec2 q=P+(i<2?vec2(float(i)*2.-1.,0.):vec2(0.,float(i)*2.-5.))*C*.7; deep=min(deep,mix(at(A,(Ma*vec3(q,1.)).xy).a,at(B,(Mb*vec3(q,1.)).xy).a,U)); } deep=smoothstep(.5,.8,deep);
  m=max(m,inside*(1.-sk)); m*=1.-sk; m*=1.-(1.-deep)*smoothstep(.75,.95,y.b)*(1.-smoothstep(.04,.15,y.r)); m*=1.-smoothstep(.45,.75,hd)*(1.-smoothstep(.45,.8,y.r)); o=vec4(smoothstep(.25,.6,m)); }`
/** Separa la luz del dibujo de la tela: solo cuentan los puntos del color base. Lo demás (estampados, cordones, cierres) queda vacío y se rellena con la luz de alrededor. */
const SHADE = HEAD + `void main(){ vec2 P=uv*S; float leg=step(C,(P.y-N.y)/N.z),ref=leg>.5?V.y:V.x; vec3 b=leg>.5?T1:T0,c=textureLod(F,uv,1.6).rgb; float m=texture(E,vec2(uv.x,1.-uv.y)).r,l=lum(lin(c)),f=.012+ref*.12,r=(l+f)/(ref+f);
  float k=dot(c,b)/max(1e-3,dot(b,b)),far=length(c-b*k),w=smoothstep(.5,.9,m)*(1.-smoothstep(.045,.1,far))*smoothstep(.22,.36,r)*(1.-smoothstep(1.9,2.7,r));
  // Junto a un estampado la luz ya viene mezclada con su color: ese borde tampoco cuenta.
  for(int i=0;i<6;i++){ float a=float(i)*1.0472; vec3 q=textureLod(F,uv+vec2(cos(a),sin(a))*12./S,1.8).rgb; float h=dot(q,b)/max(1e-3,dot(b,b)),t=(lum(lin(q))+f)/(ref+f); w*=1.-.8*max(smoothstep(.07,.14,length(q-b*h)),smoothstep(2.,2.9,t)); } o=vec4(clamp(log(r)/3.+.5,0.,1.)*w,w,0.,1.); }`
const PAINT = HEAD + `
float tart(float x){ x=fract(x)*12.; return smoothstep(.0,.15,x)*smoothstep(4.,3.85,x)*.55+smoothstep(6.6,6.7,x)*smoothstep(7.1,7.,x)*.9+smoothstep(9.,9.1,x)*smoothstep(9.5,9.4,x)*.9; }
float fillS(vec2 q,float lo){ float s=0.; for(int i=7;i>=0;i--){ float j=float(i); if(j<lo) break; vec2 t=textureLod(D,q,j).rg; s=mix(s,(t.r/max(t.g,.004)-.5)*3.,smoothstep(.08,.55,t.g)); } return s; }
/** Distancia, en centímetros, a una línea paralela al borde de la ropa: el neón sigue el cuerpo en cualquier pose. */
float rim(vec2 q,float r,float c){ float j=clamp(log2(N.z*r),0.,6.); vec2 e=vec2(exp2(j)*.5)/vec2(textureSize(E,0)); float a=textureLod(E,q,j).r,gx=textureLod(E,q+vec2(e.x,0.),j).r-textureLod(E,q-vec2(e.x,0.),j).r,gy=textureLod(E,q+vec2(0.,e.y),j).r-textureLod(E,q-vec2(0.,e.y),j).r; vec2 g=vec2(gx/(2.*e.x*S.x),gy/(2.*e.y*S.y)); return min(9.,abs(a-c)/max(length(g),1e-4)/N.z); }
void main(){
  float m=texture(E,vec2(uv.x,1.-uv.y)).r; if(m<.01) discard; vec2 p=uv*S,d=(p-N.xy)/N.z; float cs=cos(N.w),sn=sin(N.w); d=vec2(cs*d.x+sn*d.y,cs*d.y-sn*d.x);
  float leg=smoothstep(-.6,.6,d.y-C); vec4 Q=leg>.5?P1:P0; vec3 al=lin(leg>.5?R1:R0); float ref=leg>.5?V.y:V.x; if(P0.x<0.||P1.x<0.) m*=abs(leg-.5)*2.; if(Q.x<0.) discard;
  // Las arrugas y sombras son las de la imagen; la tela nueva se dobla con ellas.
  float l0=lum(lin(textureLod(F,uv,.5).rgb)),l2=lum(lin(textureLod(F,uv,2.5).rgb)),fl=.012+ref*.12; vec2 e=vec2(16.)/S,su=vec2(uv.x,1.-uv.y);
  vec2 g=vec2(fillS(su+vec2(e.x,0.),2.)-fillS(su-vec2(e.x,0.),2.),fillS(su-vec2(0.,e.y),2.)-fillS(su+vec2(0.,e.y),2.))*.5; g*=.9/max(.9,length(g)*3.);
  float base=fillS(su,0.),own=smoothstep(.86,.985,min(textureLod(D,su,1.).g,textureLod(D,su,3.6).g)); float sh=exp(clamp(base*1.1,-1.05,.55))*mix(1.,clamp((l0+fl)/(l2+fl),.8,1.25),.6*own); sh=sh/(1.+.22*max(0.,sh-1.));
  vec2 f=vec2(24.*asin(clamp(d.x/27.,-.98,.98)),d.y)+g*2.4; vec2 u=f/Q.y; vec3 x=lin(leg>.5?texture(Z,u*vec2(1.,1.)).rgb:texture(X,u).rgb),mu=lin(leg>.5?textureLod(Z,u,9.).rgb:textureLod(X,u,9.).rgb); float w=mix(1.,lum(x)/max(.01,lum(mu)),1.25);
  if(Q.x>.5&&Q.x<1.5){ float a=ns(f*.16)+.5*ns(f*.37+7.),b=ns(f*.19+31.)+.5*ns(f*.41+3.),c=ns(f*.24+53.)+.4*ns(f*.6); al=lin(vec3(.50,.50,.36)); al=mix(al,lin(vec3(.30,.35,.22)),smoothstep(.76,.79,a)); al=mix(al,lin(vec3(.36,.27,.18)),smoothstep(.85,.88,b)); al=mix(al,lin(vec3(.11,.12,.10)),smoothstep(.92,.95,c)); }
  if(Q.x>1.5&&Q.x<2.5){ vec2 t=f/11.; float a=tart(t.x),b=tart(t.y),tw=step(.5,fract((f.x+f.y)*2.2)); float k=mix(a,b,tw); al=mix(al,lin(vec3(.05,.06,.10)),clamp((a+b)*.5+k*.35,0.,.95)); vec2 y=fract(t)*12.; float th=max(smoothstep(6.6,6.7,y.x)*smoothstep(7.,6.9,y.x)*tw,smoothstep(6.6,6.7,y.y)*smoothstep(7.,6.9,y.y)*(1.-tw)); al=mix(al,lin(vec3(.92,.86,.62)),th*.8); }
  vec3 c=al*w*sh*L*1.02;
  if(Q.x>2.5){ float q=sh*.55+dot(g,vec2(1.1,.8))+d.y*.018+d.x*.012; vec3 ir=.5+.5*cos(6.28318*(vec3(0.,.33,.67)+q)); float sp=pow(clamp(sh*.62,0.,1.6),3.); c=(mix(vec3(.55),ir,.72)*(.22+.62*sh)+sp*.5)*L*mix(1.,w,.25); }
  if(Q.x>3.5){ vec2 q=f; float hx=0.; { vec2 a=mod(q,vec2(3.,5.196))-vec2(1.5,2.598),b=mod(q-vec2(1.5,2.598),vec2(3.,5.196))-vec2(1.5,2.598); vec2 v=dot(a,a)<dot(b,b)?a:b; v=abs(v); hx=smoothstep(1.36,1.48,max(v.x,dot(v,vec2(.5,.866)))); }
    c=al*w*(sh*.9+.12)*L*(1.+hx*.7)+pow(clamp(sh*.55,0.,1.5),3.)*L*.10; float yy=leg>.5?d.y-C:d.y,ax=abs(f.x),e1,e2;
    if(leg>.5){ e1=yy>3.?rim(su,1.,.8):9.; e2=9.; } else { e1=abs(yy-17.-max(0.,11.-ax)*1.15*(1.-P0.z)); e1=ax<19.?e1:9.; e2=yy>24.&&d.y<C-3.?rim(su,2.6,.86):9.; }
    float pu=.72+.28*sin(T*2.4-yy*.16),l1=smoothstep(.62,.3,e1),l2=smoothstep(.5,.22,e2),dim=.55+.45*clamp(sh,0.,1.4); vec3 cy=vec3(.03,.8,1.),mg=vec3(1.,.04,.45);
    c=mix(c,(cy*1.5+.25)*dim,l1)+cy*exp(-e1*e1*.22)*.30*pu; c=mix(c,(mg*1.4+.2)*dim,l2)+mg*exp(-e2*e2*.3)*.24*pu; }
  float z=(leg>.5?(d.y-C)/95.:(d.y-10.)/75.)+.1*ns(d*.5),ed=K<1.?K*1.35-z:9.; if(ed<0.) discard; c=c*(1.+c*.12)/(1.+c*.55); c=pow(c,vec3(1./2.2)); if(K<1.) c+=vec3(.2,.95,1.)*smoothstep(.12,0.,ed)*1.2; c+=(h(gl_FragCoord.xy+fract(T)*91.)-.5)*.022; o=vec4(clamp(c,0.,1.)*m,m); }`
type GL = WebGL2RenderingContext
const hex = (s: string) => { const n = parseInt(s.slice(1), 16); return [(n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255] as const }
/** Composición → coordenadas de la silueta, corregida con lo que se movió la persona desde que se calculó. */
export function toMask([o, x, y]: Cloth['map'], dx = 0, dy = 0): number[] { const a = x.x - o.x, b = x.y - o.y, c = y.x - o.x, d = y.y - o.y, k = 1 / (a * d - b * c), ox = o.x + dx, oy = o.y + dy; return [d * k, -b * k, 0, -c * k, a * k, 0, (c * oy - d * ox) * k, (b * ox - a * oy) * k, 1] }
/** Cambia el color y la tela de la ropa que ya se lleva puesta. */
export class Garment {
  on = { torso: 0, pantalon: 0 }; at = -9e9; masks: Cloth[] = []; waist = WAIST; private cv = document.createElement('canvas'); private gl: GL | null = null; private tried = false; private pr: { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> }[] = []; private t: Record<string, WebGLTexture> = {}; private fb: WebGLFramebuffer | null = null; private fd: WebGLFramebuffer | null = null; private size = ''; private lutOf: Uint8Array | null = null; private up: (Cloth | null)[] = [null, null]; private maps = new Map<string, WebGLTexture | null>()
  constructor(private base: string) {}
  get active() { return !!(this.on.torso || this.on.pantalon) }
  reset() { this.masks = []; this.waist = WAIST }
  /** Silueta nueva. La cintura se sigue de a poco para que no salte. */
  see(m: Cloth, h: Head | null) {
    const o = this.masks.at(-1); if (o && m.t <= o.t) this.masks = []; else if (o) m.ref = [lerp(o.ref[0], m.ref[0], .25), lerp(o.ref[1], m.ref[1], .25)], m.tone = [0, 1].map(k => m.tone[k].map((v, i) => lerp(o.tone[k][i], v, .25))) as [V3, V3]; this.masks.push(m); if (this.masks.length > 6) this.masks.shift()
    if (h) { const y = m.waist === null ? WAIST : (m.map[0].y + (m.map[2].y - m.map[0].y) * m.waist - h.y) / h.s; this.waist = lerp(this.waist, clamp(y, 45, 100), m.waist === null ? .04 : .2) }
  }
  private init() {
    this.tried = true; const g = this.cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false }); if (!g) return
    const b = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, b); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW); g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0)
    this.pr = []; for (const fs of [EDGE, SHADE, PAINT]) { const p = g.createProgram()!; for (const [k, s] of [[g.VERTEX_SHADER, VS], [g.FRAGMENT_SHADER, fs]] as const) { const h = g.createShader(k)!; g.shaderSource(h, s); g.compileShader(h); if (!g.getShaderParameter(h, g.COMPILE_STATUS)) { console.error('ropa', g.getShaderInfoLog(h)); return } g.attachShader(p, h) }
      g.bindAttribLocation(p, 0, 'p'); g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS)) { console.error('ropa', g.getProgramInfoLog(p)); return } g.useProgram(p); const u: Record<string, WebGLUniformLocation | null> = {}; for (const n of ['F', 'A', 'B', 'E', 'X', 'Z', 'I', 'Y', 'D', 'T0', 'T1', 'S', 'Ma', 'Mb', 'U', 'T', 'K', 'C', 'N', 'L', 'R0', 'R1', 'P0', 'P1', 'V']) u[n] = g.getUniformLocation(p, n); 'FABEXZ'.split('').forEach((n, i) => g.uniform1i(u[n], i)); g.uniform1i(u.I, 7); g.uniform1i(u.Y, 8); g.uniform1i(u.D, 9); this.pr.push({ p, u }) }
    'FABE'.split('').forEach((n, i) => { const t = this.t[n] = g.createTexture()!; g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, t); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, n === 'F' ? g.LINEAR_MIPMAP_LINEAR : g.LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE) })
    const I = this.t.I = g.createTexture()!; g.activeTexture(g.TEXTURE7); g.bindTexture(g.TEXTURE_2D, I); for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v)
    this.t.Y = g.createTexture()!; g.activeTexture(g.TEXTURE8); g.bindTexture(g.TEXTURE_3D, this.t.Y); for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_R, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_3D, k, v); g.texImage3D(g.TEXTURE_3D, 0, g.RGBA, 16, 16, 16, 0, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(16384)); this.lutOf = null
    this.t.D = g.createTexture()!; g.activeTexture(g.TEXTURE9); g.bindTexture(g.TEXTURE_2D, this.t.D); for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v); this.fd = g.createFramebuffer()
    this.fb = g.createFramebuffer(); this.size = ''; this.up = [null, null]; this.maps.clear(); g.pixelStorei(g.UNPACK_ALIGNMENT, 1); this.gl = g; this.cv.addEventListener('webglcontextlost', () => { this.gl = null; this.tried = false }, { once: true })
  }
  private tex(n: string) {
    const had = this.maps.get(n); if (had !== undefined) return had; const g = this.gl!; this.maps.set(n, null)
    void fetch(`${this.base}vestuario/${n}_diff.jpg`).then(r => r.blob()).then(createImageBitmap).then(x => { if (this.gl !== g) return; const t = g.createTexture()!; g.activeTexture(g.TEXTURE6); g.bindTexture(g.TEXTURE_2D, t); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, x); g.generateMipmap(g.TEXTURE_2D); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR); const af = g.getExtension('EXT_texture_filter_anisotropic'); if (af) g.texParameterf(g.TEXTURE_2D, af.TEXTURE_MAX_ANISOTROPY_EXT, 8); x.close(); this.maps.set(n, t) }).catch(() => { this.maps.delete(n) }); return null
  }
  warm() { if (!this.gl && !this.tried) this.init(); if (this.gl) for (const f of [...FABRICS.torso, ...FABRICS.pantalon]) this.tex(f.tex) }
  /** Dibuja la ropa nueva sobre un lienzo propio. `moved`: cuánto se movió el cuerpo desde un instante dado. */
  paint(c: Ctx, t: number, head: Head, light: readonly number[], moved: (t: number) => readonly [number, number], hands: CanvasImageSource): HTMLCanvasElement | null {
    if (!this.active) return null; const M = this.masks; let i = M.length - 1; while (i > 0 && M[i].t > t) i--; const a = M[i], b = M[i + 1] ?? a; if (!a || t - b.t > 4) return null
    if (!this.gl && !this.tried) this.init(); const g = this.gl; if (!g) return null; const T = this.on.torso ? FABRICS.torso[this.on.torso - 1] : null, L = this.on.pantalon ? FABRICS.pantalon[this.on.pantalon - 1] : null, tx = T && this.tex(T.tex), lx = L && this.tex(L.tex); if (T && !tx || L && !lx) return null
    const src = c.canvas, w = src.width, h = src.height; if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h }
    g.disable(g.BLEND); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, this.t.F); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, src as HTMLCanvasElement); g.generateMipmap(g.TEXTURE_2D)
    ;[a, b].forEach((m, n) => { if (this.up[n] === m) return; this.up[n] = m; g.activeTexture(g.TEXTURE1 + n); g.bindTexture(g.TEXTURE_2D, n ? this.t.B : this.t.A); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, m.w, m.h, 0, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(m.a.buffer)) })
    g.activeTexture(g.TEXTURE7); g.bindTexture(g.TEXTURE_2D, this.t.I); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, hands as HTMLCanvasElement); if (b.lut && this.lutOf !== b.lut) { this.lutOf = b.lut; g.activeTexture(g.TEXTURE8); g.bindTexture(g.TEXTURE_3D, this.t.Y); g.texSubImage3D(g.TEXTURE_3D, 0, 0, 0, 0, 16, 16, 16, g.RGBA, g.UNSIGNED_BYTE, b.lut) }
    const ew = Math.round(w / 3), eh = Math.round(h / 3); g.activeTexture(g.TEXTURE3); g.bindTexture(g.TEXTURE_2D, this.t.E); if (this.size !== ew + 'x' + eh) { this.size = ew + 'x' + eh; g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, ew, eh, 0, g.RGBA, g.UNSIGNED_BYTE, null); g.bindFramebuffer(g.FRAMEBUFFER, this.fb); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, this.t.E, 0); g.activeTexture(g.TEXTURE9); g.bindTexture(g.TEXTURE_2D, this.t.D); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, ew, eh, 0, g.RGBA, g.UNSIGNED_BYTE, null); g.bindFramebuffer(g.FRAMEBUFFER, this.fd); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, this.t.D, 0) }
    const neck = (q: Head) => place(q, [0, -5.5, -4.5]), n = neck(head), mv = (m: Cloth) => { const [x, y] = moved(m.t); return toMask(m.map, clamp(x, -400, 400), clamp(y, -400, 400)) }
    // Primera pasada: borde. La imagen de salida queda al revés, por eso la segunda la lee invertida.
    let { p, u } = this.pr[0]; g.useProgram(p); g.bindFramebuffer(g.FRAMEBUFFER, this.fb); g.viewport(0, 0, ew, eh); g.activeTexture(g.TEXTURE3); g.bindTexture(g.TEXTURE_2D, null); g.uniform2f(u.S, W, H); g.uniformMatrix3fv(u.Ma, false, mv(a)); g.uniformMatrix3fv(u.Mb, false, mv(b)); g.uniform1f(u.U, b === a ? 0 : clamp((t - a.t) / (b.t - a.t))); g.uniform1f(u.C, clamp(head.s * 4.2, 24, 95)); g.drawArrays(g.TRIANGLES, 0, 3)
    // Segunda: la luz de la tela, sin su dibujo.
    g.activeTexture(g.TEXTURE3); g.bindTexture(g.TEXTURE_2D, this.t.E); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR); g.generateMipmap(g.TEXTURE_2D)
    const cut = this.waist - (n.y - head.y) / head.s
    ;({ p, u } = this.pr[1]); g.useProgram(p); g.bindFramebuffer(g.FRAMEBUFFER, this.fd); g.activeTexture(g.TEXTURE9); g.bindTexture(g.TEXTURE_2D, null); g.activeTexture(g.TEXTURE3); g.bindTexture(g.TEXTURE_2D, this.t.E); g.uniform2f(u.S, W, H); g.uniform4f(u.N, n.x, n.y, head.s, 0); g.uniform1f(u.C, cut); g.uniform2f(u.V, b.ref[0], b.ref[1]); g.uniform3f(u.T0, ...b.tone[0]); g.uniform3f(u.T1, ...b.tone[1]); g.drawArrays(g.TRIANGLES, 0, 3); g.activeTexture(g.TEXTURE9); g.bindTexture(g.TEXTURE_2D, this.t.D); g.generateMipmap(g.TEXTURE_2D)
    ;({ p, u } = this.pr[2]); g.useProgram(p); g.bindFramebuffer(g.FRAMEBUFFER, null); g.viewport(0, 0, w, h); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT); g.activeTexture(g.TEXTURE3); g.bindTexture(g.TEXTURE_2D, this.t.E); if (tx) { g.activeTexture(g.TEXTURE4); g.bindTexture(g.TEXTURE_2D, tx) } if (lx) { g.activeTexture(g.TEXTURE5); g.bindTexture(g.TEXTURE_2D, lx) }
    g.uniform2f(u.S, W, H); g.uniform4f(u.N, n.x, n.y, head.s, Math.atan2(head.u[0], head.u[1]) * .2); g.uniform3f(u.L, light[0], light[1], light[2]); g.uniform1f(u.T, t % 600); g.uniform1f(u.K, clamp((performance.now() - this.at) / 520)); g.uniform1f(u.C, cut); g.uniform2f(u.V, b.ref[0], b.ref[1]); g.uniform3f(u.R0, ...hex(T?.a ?? '#000000')); g.uniform3f(u.R1, ...hex(L?.a ?? '#000000')); g.uniform4f(u.P0, T ? T.m : -1, T?.k ?? 1, head.b !== undefined && head.f[2] < 0 ? clamp(-head.f[2] * 1.6) : 0, 0); g.uniform4f(u.P1, L ? L.m : -1, L?.k ?? 1, 0, 0); g.drawArrays(g.TRIANGLES, 0, 3)
    return this.cv
  }
}
