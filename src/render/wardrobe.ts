import { H, W, type Hand } from '../types.ts'
import { clamp, lerp } from '../geometry/quad.ts'
import { HeadFilter, KEYS, SkullPose, TouchDetector, fitHead, place, type Head, type V3, type Zone } from '../geometry/head.ts'
import { palm } from '../scene/gestures.ts'
import { TAU, ctx, make, type Ctx } from './canvas.ts'
import { Drift } from './drift.ts'
import { Garment, toMask } from './garment.ts'
import type { Look, Seen } from '../vision/cloth.ts'
import type { Bmp } from '../scene/take.ts'
/** Vestuario en vivo: modelos propios en 3D anclados a la pose del rostro. Van encima de lo que lleva la persona; no borran su ropa. Medidas en centímetros. */
export const WEAR: Record<Zone, string[]> = {
  gafas: ['Sin gafas', 'Visor cyberpunk', 'De sol', 'Redondas de metal', 'Aviador dorado'],
  jockey: ['Sin jockey', 'Cyberpunk', 'De mezclilla', 'Negro con rayo', 'De cotelé', 'Sombrero de pescador'],
  collar: ['Sin collar', 'Neón celeste', 'Cadena dorada', 'Perlas', 'Plata con medalla'],
  torso: ['Tu ropa', 'Cyberpunk', 'Mezclilla', 'Escocés rojo', 'Camuflaje', 'Blanco', 'Holográfico'],
  pantalon: ['Tu pantalón', 'Cyberpunk', 'Mezclilla', 'Cotelé', 'Camuflaje', 'Negro'],
}
export const ZONES = Object.keys(WEAR) as Zone[]
/** Prendas en 3D. Torso y pantalón cambian la tela de lo que ya se lleva. */
const SOLID: Zone[] = ['gafas', 'jockey', 'collar']
const FABRIC = 0, METAL = 1, LENS = 2, NEON = 3, PEARL = 4, GLOSS = 5, VISOR = 6, SCAN = 7, SUN = 8, GLASS = 9
type Mesh = { v: number[]; i: number[] }
/** `tex`: tela o textura del modelo. `r`: aspereza. `at`: desplazamiento y escala de un modelo ya armado. */
type Part = { mesh: Mesh; m: number; a: string; b?: string; logo?: number; alpha?: boolean; tex?: string; r?: number }
type Buf = { vao: WebGLVertexArrayObject; n: number }
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }, cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
function surface(nu: number, nv: number, f: (u: number, v: number) => V3, flip = 1): Mesh {
  const v: number[] = [], i: number[] = [], e = 1e-3
  for (let y = 0; y <= nv; y++) for (let x = 0; x <= nu; x++) { const a = x / nu, b = y / nv, p = f(a, b), n = unit(cross(sub(f(a + e, b), f(a - e, b)), sub(f(a, Math.min(1, b + e)), f(a, Math.max(0, b - e))))); v.push(...p, n[0] * flip, n[1] * flip, n[2] * flip, a, b) }
  for (let y = 0; y < nv; y++) for (let x = 0; x < nu; x++) { const k = y * (nu + 1) + x; i.push(k, k + 1, k + nu + 1, k + 1, k + nu + 2, k + nu + 1) }
  return { v, i }
}
function join(...m: Mesh[]): Mesh { const o: Mesh = { v: [], i: [] }; for (const x of m) { const k = o.v.length / 8; o.v.push(...x.v); for (const j of x.i) o.i.push(j + k) } return o }
/** Tubo a lo largo de una curva. */
function tube(f: (u: number) => V3, r: number | ((u: number) => number), n = 48, sides = 10): Mesh {
  const R = typeof r === 'number' ? () => r : r, v: number[] = [], i: number[] = []; let N: V3 = [0, 0, 1]
  for (let k = 0; k <= n; k++) {
    const u = k / n, p = f(u), T = unit(sub(f(u + 1e-3), f(u - 1e-3))); let s = cross(T, N); if (Math.hypot(...s) < .05) s = cross(T, [0, 1, 0]); s = unit(s); N = unit(cross(s, T))
    for (let j = 0; j <= sides; j++) { const a = j / sides * TAU, c = Math.cos(a), d = Math.sin(a), q: V3 = [N[0] * c + s[0] * d, N[1] * c + s[1] * d, N[2] * c + s[2] * d]; v.push(p[0] + q[0] * R(u), p[1] + q[1] * R(u), p[2] + q[2] * R(u), ...q, u, j / sides) }
  }
  for (let k = 0; k < n; k++) for (let j = 0; j < sides; j++) { const a = k * (sides + 1) + j; i.push(a, a + 1, a + sides + 1, a + 1, a + sides + 2, a + sides + 1) }
  return { v, i }
}
const ball = (c: V3, r: V3 | number, nu = 14, nv = 10): Mesh => { const [a, b, d] = typeof r === 'number' ? [r, r, r] : r, m = surface(nu, nv, (u, v) => { const t = u * TAU, p = (v - .5) * Math.PI; return [c[0] + a * Math.cos(p) * Math.sin(t), c[1] + b * Math.sin(p), c[2] + d * Math.cos(p) * Math.cos(t)] }); for (let k = 0; k < m.v.length; k += 8) { const n = unit([(m.v[k] - c[0]) / a / a, (m.v[k + 1] - c[1]) / b / b, (m.v[k + 2] - c[2]) / d / d]); m.v[k + 3] = n[0]; m.v[k + 4] = n[1]; m.v[k + 5] = n[2] } return m }
// ── Gafas ────────────────────────────────────────────────
const EY = 2.45, wrap = (x: number) => 6.55 - x * x * .045
type Shape = (a: number) => [number, number]
function glasses(shape: Shape, cx: number, rim: number, m: number, frame: string, lens: string, lens2: string, double = false): Part[] {
  const at = (s: number, a: number, k = 1): V3 => { const [x, y] = shape(a), X = s * (cx + x * k); return [X, EY + y * k, wrap(X)] }, f: Mesh[] = [], l: Mesh[] = []
  for (const s of [-1, 1]) {
    f.push(tube(u => at(s, u * TAU), rim, 64, 10)); l.push(surface(40, 6, (u, v) => { const p = at(s, u * TAU, v); p[2] -= .05; return p }, s))
    const [ox, oy] = shape(.55), hx = s * (cx + ox), y = EY + oy, z = wrap(hx), P: V3[] = [[hx, y, z], [s * 7.35, y + .1, z - .9], [s * 7.75, y, -1], [s * 7.75, y - .4, -6], [s * 7.5, y - 3, -8.4]]
    f.push(tube(u => { const q = clamp(u) * 4, k = Math.min(3, q | 0), t = q - k, a = P[Math.max(0, k - 1)], b = P[k], c = P[k + 1], d = P[Math.min(4, k + 2)]; return [0, 1, 2].map(i => .5 * (2 * b[i] + (c[i] - a[i]) * t + (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * t * t + (3 * b[i] - a[i] - 3 * c[i] + d[i]) * t ** 3)) as V3 }, rim * .95, 32, 8))
  }
  const [ix, iy] = shape(Math.PI * .86), bx = cx + ix; f.push(tube(u => { const x = lerp(-bx, bx, u); return [x, EY + iy + .55 * Math.sin(u * Math.PI), wrap(x) + .15] }, rim, 16, 8))
  if (double) { const [tx, ty] = shape(Math.PI * .66), b = cx + tx; f.push(tube(u => { const x = lerp(-b, b, u); return [x, EY + ty + .12, wrap(x) + .1] }, rim * .9, 20, 8)) }
  return [{ mesh: join(...f), m, a: frame }, { mesh: join(...l), m: LENS, a: lens, b: lens2, alpha: true }]
}
function visor(): Part[] {
  const p = (u: number, v: number): V3 => { const x = lerp(-7.5, 7.5, u), e = Math.abs(u - .5) * 2, y0 = 1 + .9 * e ** 4 - .5 * Math.exp(-((x / 1.6) ** 2)) * -1.4, y1 = 4.7 - .5 * e ** 3; return [x, lerp(y0, y1, v), 7.1 - x * x * .058 + .25 * Math.sin(v * Math.PI)] }
  const arm = [-1, 1].map(s => tube(u => [s * lerp(7.5, 7.8, u), 3 - u * .5, lerp(3.9, -7, u)], .34, 12, 8))
  return [{ mesh: join(...arm), m: GLOSS, a: '#14141c' }, { mesh: surface(48, 10, p), m: VISOR, a: '#19e3ff', b: '#ff2fb2', alpha: true }, { mesh: tube(u => p(clamp(u), 1), .13, 48, 8), m: NEON, a: '#29e6ff' }, { mesh: tube(u => p(clamp(u), 0), .13, 48, 8), m: NEON, a: '#ff39b8' }]
}
// ── Jockey ───────────────────────────────────────────────
function cap(a: string, b: string, logo: number, tex: string): Part[] {
  const C: V3 = [0, 6.1, -3.9], base = (z: number) => C[1] + (z - C[2]) * .055, dome = (u: number, v: number): V3 => { const t = u * TAU + Math.PI, p = v * Math.PI / 2, front = Math.max(0, Math.cos(t)) ** 2, c = Math.cos(p) ** (.8 - .16 * front), z = C[2] + 10.9 * c * Math.cos(t), seam = 1 - .012 * Math.exp(-(((((u * 6 + .5) % 1 + 1) % 1 - .5) / .035) ** 2)) * Math.sin(p * 2); return [9.35 * c * Math.sin(t) * seam, base(z) + 9.3 * Math.sin(p) ** .86 * (1 + .05 * front * Math.sin(p * 2)), C[2] + (z - C[2]) * seam] }
  const A = 1.12, brim = (u: number, v: number): V3 => { const t = lerp(-A, A, u), k = Math.max(0, Math.cos(t / A * 1.45)) ** .55, z = C[2] + 10.9 * Math.cos(t) + v * 7.4 * k, x = 9.35 * Math.sin(t) * (1 - .03 * v); return [x, base(C[2] + 10.9 * Math.cos(t)) - v * k * 1.9 - (x / 8.8) ** 2 * 1.5 * v * k + .1, z] }
  const under = surface(40, 12, (u, v) => { const q = brim(u, v); return [q[0], q[1] - .28, q[2]] }), edge = tube(u => { const q = brim(clamp(u), 1); return [q[0], q[1] - .14, q[2]] }, .2, 48, 8), band = tube(u => { const q = dome(u, .012); return [q[0], q[1], q[2]] }, .16, 72, 8)
  return [{ mesh: surface(96, 28, dome), m: FABRIC, a, b, logo, tex }, { mesh: surface(48, 14, brim, -1), m: FABRIC, a, b, logo: -1, tex }, { mesh: join(under, edge, band), m: FABRIC, a, b, logo: -3, tex }, { mesh: ball([0, base(C[2]) + 9.32, C[2]], [.72, .36, .72]), m: FABRIC, a, b, logo: -2, tex }]
}
/** Jockey oscuro con luz en el borde de la visera, la base y dos costuras. */
function neonCap(): Part[] {
  const p = cap('#15161d', '#29e6ff', 1, 'knitted_fleece'), C: V3 = [0, 6.1, -3.9], A = 1.12, edge = (u: number): V3 => { const t = lerp(-A, A, clamp(u)), k = Math.max(0, Math.cos(t / A * 1.45)) ** .55, z0 = C[2] + 10.9 * Math.cos(t), x = 9.35 * Math.sin(t) * .97; return [x, C[1] + (z0 - C[2]) * .055 - k * 1.9 - (x / 8.8) ** 2 * 1.5 * k, z0 + 7.45 * k] }
  const ring = (u: number): V3 => { const t = u * TAU, z = C[2] + 11.05 * Math.cos(t); return [9.5 * Math.sin(t), C[1] + (z - C[2]) * .055 + 1, z] }
  return [...p, { mesh: tube(edge, .17, 64, 8), m: NEON, a: '#29e6ff' }, { mesh: tube(ring, .13, 96, 8), m: NEON, a: '#ff39b8' }]
}
// ── Collar: cuelga del cuello, que gira menos que la cabeza ──
const drape = (drop: number, r = 7.1) => (u: number): V3 => { const t = u * TAU - Math.PI, k = (1 + Math.cos(t)) / 2; return [r * Math.sin(t) * (1 + .06 * k), -7.2 - drop * k ** 1.7, .6 + r * Math.cos(t) * .92 + drop * .16 * k] }
function along(f: (u: number) => V3, step: number) { const N = 600, at: V3[] = [f(0)]; let acc = 0, p = f(0); for (let k = 1; k <= N; k++) { const q = f(k / N); acc += Math.hypot(...sub(q, p)); p = q; if (acc >= step) { acc -= step; at.push(q) } } return at }
function links(f: (u: number) => V3, step: number, rx: number, ry: number, r: number, twist = .5): Mesh {
  const at = along(f, step), o: Mesh[] = []; for (let k = 1; k < at.length - 1; k++) { const p = at[k], T = unit(sub(at[k + 1], at[k - 1])), out = unit([p[0], 0, p[2]]), S = unit(cross(T, out)), N = cross(S, T), a = k % 2 ? twist : -twist, X: V3 = [0, 1, 2].map(i => S[i] * Math.cos(a) + N[i] * Math.sin(a)) as V3; o.push(tube(u => { const c = Math.cos(u * TAU) * rx, d = Math.sin(u * TAU) * ry; return [p[0] + T[0] * c + X[0] * d, p[1] + T[1] * c + X[1] * d, p[2] + T[2] * c + X[2] * d] }, r, 14, 6)) } return join(...o)
}
const low = (f: (u: number) => V3) => f(.5)
function build(z: Zone, i: number): Part[] {
  if (z === 'gafas') return i === 4 ? glasses(a => { const s = Math.sin(a), c = Math.cos(a); return [2.95 * c * (s < 0 ? 1 + .16 * s : 1) + (s < 0 ? -.22 * s : 0), s > 0 ? 1.75 * s : 2.75 * s] }, 3.45, .085, METAL, '#e8b64a', '#20160a', '#8a6230', true) : visor()
  if (z === 'jockey') return i === 1 ? neonCap() : i === 2 ? cap('#3f638f', '#d8c9a4', 0, 'denim_fabric_03') : i === 3 ? cap('#1b1c21', '#f1efe8', 1, 'knitted_fleece') : cap('#8a5a33', '#6d4526', 0, 'ribbed_corduroy')
  if (i === 2) return [{ mesh: links(drape(7), .92, .82, .56, .23), m: METAL, a: '#f0bb45' }]
  if (i === 3) return [{ mesh: join(...along(drape(4.6), 1.02).map(p => ball(p, .53, 12, 8))), m: PEARL, a: '#fbf3ea' }]
  if (i === 4) { const f = drape(9), p = low(f); return [{ mesh: links(f, .5, .42, .27, .1), m: METAL, a: '#d9dee6' }, { mesh: ball([p[0], p[1] - 1.6, p[2] + .2], [1.5, 1.5, .3], 32, 16), m: METAL, a: '#e6eaf0', logo: 4 }] }
  return [{ mesh: tube(drape(2.4, 6.9), .2, 96, 8), m: NEON, a: '#29e6ff' }, { mesh: tube(u => { const p = drape(2.4, 6.9)(u); return [p[0], p[1] - .8, p[2] + .1] }, .11, 96, 8), m: NEON, a: '#29b6ff' }]
}
/** Modelos ya hechos: archivo, y por pieza su material. `o`: lugar en la cabeza, en centímetros; `k`: escala; `tilt`: inclinación hacia atrás. */
type Model = { file: string; o: V3; k: number; tilt?: number; mat: Record<string, Omit<Part, 'mesh'>> }
const MODELS: Partial<Record<string, Model>> = {
  gafas2: { file: 'sol', o: [0, -.55, 6.1], k: 1.02, mat: { earhooks: { m: GLOSS, a: '#121214', r: .28 }, temples: { m: METAL, a: '#8f949c', r: .16 }, nose_pads: { m: GLASS, a: '#ffffff', alpha: true }, lens_interior: { m: GLOSS, a: '#050506', r: .1 }, lens_exterior: { m: SUN, a: '#0a0b10', alpha: true } } },
  gafas3: { file: 'redondas', o: [0, 2.35, 6.15], k: .99, mat: { round_spectacles: { m: SCAN, a: '#ffffff', tex: 'redondas' }, round_spectacles_glass: { m: GLASS, a: '#ffffff', alpha: true } } },
  jockey5: { file: 'pescador', o: [0, 8.1, -3.6], k: 1.06, tilt: .06, mat: { fishermans_hat: { m: SCAN, a: '#ffffff', tex: 'pescador' } } },
}
const BASE = import.meta.env?.BASE_URL ?? '/'
async function model(d: Model): Promise<Part[]> {
  const b = await (await fetch(`${BASE}vestuario/${d.file}.bin`)).arrayBuffer(), n = new DataView(b).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))) as { n: string; v: number; i: number }[], c = Math.cos(d.tilt ?? 0), s = Math.sin(d.tilt ?? 0); let o = 4 + n
  return head.flatMap(h => { const v = Array.from(new Float32Array(b, o, h.v)), i = Array.from(new Uint32Array(b, o + h.v * 4, h.i)); o += (h.v + h.i) * 4; for (let k = 0; k < v.length; k += 8) { const y = v[k + 1], z = v[k + 2], ny = v[k + 4], nz = v[k + 5]; v[k] = v[k] * d.k + d.o[0]; v[k + 1] = (y * c + z * s) * d.k + d.o[1]; v[k + 2] = (z * c - y * s) * d.k + d.o[2]; v[k + 4] = ny * c + nz * s; v[k + 5] = nz * c - ny * s } return d.mat[h.n] ? [{ ...d.mat[h.n], mesh: { v, i } }] : [] })
}
const VS = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec2 q; uniform mat3 R; uniform vec3 O; uniform vec2 S; out vec3 vN, vP, vV; out vec2 vU;
void main(){ vec3 v=R*p; float k=62./(62.-clamp(v.z-3.,-40.,30.)); vec2 c=vec2(O.x+O.z*v.x*k,O.y-O.z*v.y*k); gl_Position=vec4(c.x/S.x*2.-1.,1.-c.y/S.y*2.,-v.z/70.,1.); vN=R*n; vP=p; vV=v; vU=q; }`
const FS = `#version 300 es
precision highp float; in vec3 vN,vP,vV; in vec2 vU; out vec4 o; uniform int M,G; uniform vec3 A,B,L,D; uniform float T,K,Q; uniform vec2 Y; uniform sampler2D E,X,Z,J;
float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y); }
vec3 lin(vec3 c){ return pow(max(c,0.),vec3(2.2)); }
float lum(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
// Lo que se refleja es la propia imagen de la cámara, más una ventana suave donde está la luz.
vec3 env(vec3 r,float q){ vec2 u=vec2(.5)+vec2(r.x,-r.y)*(.5/(1.+max(r.z,-.4)))*1.25; u=abs(mod(u+1.,2.)-1.); vec3 c=lin(textureLod(E,u,1.+q*6.).rgb); c*=1.+2.2*smoothstep(.45,.95,lum(c)); vec3 k=normalize(D); vec3 s=normalize(cross(k,vec3(0,1,0))),t=cross(s,k); vec2 w=vec2(dot(r,s),dot(r,t))/max(.05,dot(r,k)); float f=.04+q*.5,box=smoothstep(.34+f,.34-f,abs(w.x))*smoothstep(.5+f,.5-f,abs(w.y))*step(0.,dot(r,k)); box*=1.-.55*smoothstep(.05+q,.0,abs(w.x))*(1.-q); return c*(.55+.45*smoothstep(-1.,.6,r.y))+L*2.6*box*(1.-q*.72); }
float bolt(vec2 p){ vec2 v[6]=vec2[6](vec2(.5,2.),vec2(-1.1,-.25),vec2(-.1,-.25),vec2(-.5,-2.),vec2(1.1,.3),vec2(.1,.3)); float d=dot(p-v[0],p-v[0]),s=1.; for(int i=0,j=5;i<6;j=i,i++){ vec2 e=v[j]-v[i],w=p-v[i],b=w-e*clamp(dot(w,e)/dot(e,e),0.,1.); d=min(d,dot(b,b)); bvec3 c=bvec3(p.y>=v[i].y,p.y<v[j].y,e.x*w.y>e.y*w.x); if(all(c)||all(not(c))) s=-s; } return s*sqrt(d); }
float star(vec2 p,float r){ float a=atan(p.x,p.y),k=6.28318/5.; a=abs(mod(a+k*.5,k)-k*.5); vec2 q=length(p)*vec2(sin(a),cos(a)); vec2 e=vec2(sin(k*.5),cos(k*.5))*r*.42-vec2(0,r); vec2 w=q-vec2(0,r); return (w.x*-e.y+w.y*e.x)/length(e); }
mat3 tbn(vec3 N,vec2 u){ vec3 a=dFdx(vV),b=dFdy(vV); vec2 c=dFdx(u),d=dFdy(u); vec3 e=cross(b,N),f=cross(N,a),t=e*c.x+f*d.x,s=e*c.y+f*d.y; float m=inversesqrt(max(max(dot(t,t),dot(s,s)),1e-12)); return mat3(t*m,s*m,N); }
vec3 pbr(vec3 al,vec3 N,float ro,float me,float ao,float fuzz){
  vec3 V=normalize(vec3(-vV.xy*.012,1.)),k=normalize(D),H=normalize(V+k); float nv=max(.02,dot(N,V)),nl=max(0.,dot(N,k)),nh=max(0.,dot(N,H)),a2=pow(max(ro,.045),4.); vec3 F0=mix(vec3(.04),al,me),F=F0+(max(vec3(1.-ro),F0)-F0)*pow(1.-nv,5.);
  float d=nh*nh*(a2-1.)+1.,g=a2/(3.1416*d*d)*.25/mix(max(nl,nv),1.,ro); vec3 amb=mix(L,lin(textureLod(E,vec2(.5)+N.xy*vec2(.3,-.3),6.).rgb)*1.6,.3)*(.42+.2*N.y);
  vec3 c=al*(1.-me)*(amb*ao+L*nl*.78)+F0*min(g,8.)*nl*L*.8+env(reflect(-V,N),ro)*F*mix(1.,ao,.7)*mix(.5,1.,me); return c+al*fuzz*pow(1.-nv,3.)*L*ao; }
void main(){
  vec3 N=normalize(vN); float side=N.z<0.&&M!=7?-1.:1.; N*=side; vec3 V=vec3(0,0,1),al=lin(A),c; float a=1.,fr=pow(1.-max(0.,N.z),4.);
  if(M==0){
    vec2 q; vec3 P=vP-vec3(0,0,-3.9); float gr=1.,ao=1.,th0=0.; vec3 no=vec3(0);
    if(G>=0){ float pn=floor(vU.x*6.+.5),th=pn/6.*6.28318+3.14159; vec2 t=vec2(cos(th),-sin(th)),f=vec2(sin(th),cos(th)); float x=dot(P.xz,t),y=vU.y*15.; q=vec2(x,y); vec2 lc=vec2(abs(fract(vU.x*6.+.5)-.5)/6.*6.28318*length(P.xz),0.); float w=lc.x,sg=sign(fract(vU.x*6.+.5)-.5);
      float e=smoothstep(.22,.0,w); ao*=1.-.5*e; no.x+=sg*e*.0; float st=smoothstep(.055,.02,abs(w-.42))*smoothstep(.12,.2,abs(fract(y*2.6)-.5)+.06); th0=st; ao*=1.-.3*smoothstep(.2,.05,abs(w-.42)); ao*=.72+.28*smoothstep(0.,.1,vU.y);
      float el=length(vec2(x,y-9.9)); ao*=1.-.75*smoothstep(.2,.1,el); gr*=1.+.25*smoothstep(.12,.0,abs(el-.3));
    } else { q=G==-2?vP.xz:vP.xz; if(G==-1){ float ro=abs(fract(vU.y*8.)-.5)/8.*7.4; float st=smoothstep(.05,.015,ro)*smoothstep(.12,.2,abs(fract(vU.x*46.)-.5)+.06); th0=st; ao*=1.-.32*smoothstep(.17,.04,ro); ao*=.6+.4*smoothstep(0.,.12,vU.y); } if(G==-3) ao*=side*vN.y<0.?.62:.85; }
    vec2 u=q/6.; mat3 W=tbn(N,u); vec3 n=texture(Z,u).xyz*2.-1.; n.xy*=2.1; vec2 wr=vec2(ns(vP.xy*.55+3.)+.5*ns(vP.zy*1.1),ns(vP.zx*.6+9.)+.5*ns(vP.xy*1.2+5.))-.75; N=normalize(W*n+vec3(wr*.34,0.)); vec3 m=texture(J,u).rgb,x=texture(X,u).rgb; float l=lum(lin(x))/max(.01,lum(lin(textureLod(X,u,9.).rgb))); al*=mix(1.,l,1.25)*gr; al=mix(al,G==1||G==-1&&lum(lin(A))<.03?lin(vec3(.36)):lin(B)*.9,th0*(G==-1?.55:.8));
    float ro=mix(.72,1.,m.g); if(G==1&&vP.z>-1.){ vec2 lo=vec2(vP.x,vP.y-10.7); float b=bolt(lo/1.02); float k=smoothstep(.05,-.03,b); float hi=.5+.5*sin((lo.x*.7+lo.y)*46.); al=mix(al,lin(B)*(.78+.22*hi),k); N=normalize(N+k*vec3(.10,.14,0.)*(hi-.5)+vec3(.35,.35,0.)*smoothstep(.12,.0,abs(b))*.5*sign(-b+.01)); ao*=1.-.45*smoothstep(.16,.02,b)*(1.-k); ro=mix(ro,.55,k); }
    c=pbr(al,N,ro,0.,ao*mix(1.,m.r,.8),.55); }
  else if(M==7){ mat3 W=tbn(N,vU); vec3 n=texture(Z,vU).xyz*2.-1.; N=normalize(W*n); vec3 m=texture(J,vU).rgb; c=pbr(lin(texture(X,vU).rgb),N,m.g,m.b,m.r,.12); }
  else if(M==1){ float e=0.,ro=Q>0.?Q:.2; if(G==4){ float s=star(vec2(vP.x,vP.y+17.8),.95); e=smoothstep(.05,-.05,s); N=normalize(N+vec3(.3,.35,0)*(smoothstep(.12,0.,abs(s))-.3*e)); ro=mix(.14,.42,e); } N=normalize(N+.05*(vec3(ns(vP.xy*5.),ns(vP.yz*5.),0)-.5)); c=pbr(al,N,ro,1.,mix(1.,.55,e),0.); }
  else if(M==2){ float y=vU.y*sin(vU.x*6.28318)*.5+.5; c=mix(lin(B),al,smoothstep(.1,.85,y))*L*.55; vec3 e=env(reflect(-V,N),.03); float f=.07+.7*fr; c+=e*f; a=clamp(mix(.62,.93,smoothstep(.1,.9,y))+lum(e)*f,0.,.98); }
  else if(M==8){ vec3 e=env(reflect(-V,N),.02); float f=.1+.75*fr; vec3 ir=.5+.5*cos(6.28318*(vec3(0.,.33,.67)+1.1*N.z+.25*N.y+.35)); c=al*L*.4+e*f*mix(vec3(1.),ir*1.5,.45); a=clamp(.9+lum(e)*f,0.,1.); }
  else if(M==9){ vec3 e=env(reflect(-V,N),.02); float f=.045+.8*fr; c=e*f; a=clamp(f*.8+.03,0.,.8); }
  else if(M==3){ float y=.86+.14*sin(T*5.+vP.x); c=lin(mix(A,vec3(1.),pow(max(0.,N.z),2.)*.75)*1.15*y); }
  else if(M==4){ vec3 e=env(reflect(-V,N),.22); c=pbr(al*mix(vec3(1.),vec3(1.,.9,.93),fr),N,.3,0.,.72+.28*N.y,.15)+e*.07*mix(vec3(1.,.85,.9),vec3(.8,.95,1.),N.y*.5+.5); }
  else if(M==5){ c=pbr(al,N,Q>0.?Q:.2,0.,1.,0.); }
  else { float x=vU.x,sc=.86+.14*sin(vP.y*42.); c=mix(A,B,smoothstep(.1,.9,x+.12*sin(T*.8)))*.75*sc; float b=smoothstep(.035,0.,abs(fract(x*.5-T*.22)-.5)-.01); c+=vec3(.8,1.,1.)*b*.4; c=lin(c)+env(reflect(-V,N),.05)*(.12+.5*fr); float q=step(.62,h(floor(vec2(x*36.,T*7.))))*smoothstep(.03,.0,abs(vU.y-.5)-.05*h(floor(vec2(x*36.,T*7.)+9.))); c+=q*vec3(.8,1.,1.)*.5; a=.84; }
  float f=(vP.y-Y.x)/(Y.y-Y.x)+.12*ns(vP.xy*2.2),e=K*1.3-f; if(e<0.) discard;
  c=c*(1.+c*.12)/(1.+c*.55); c=pow(c,vec3(1./2.2)); if(K<1.) c+=vec3(.2,.95,1.)*smoothstep(.16,0.,e)*1.4; if(M!=3&&M!=6) c+=(h(gl_FragCoord.xy+fract(T)*91.)-.5)*.022; o=vec4(clamp(c,0.,1.)*a,a);
}`
type GL = WebGL2RenderingContext
const NOLAG = { x: 0, y: 0, px: 0, py: 0, t: -9 }
export class Wardrobe {
  /** Prenda puesta en cada zona. 0: ninguna. */
  on: Record<Zone, number> = { gafas: 0, jockey: 0, collar: 0, torso: 0, pantalon: 0 }; readonly cloth = new Garment(BASE)
  /** Cambiar tocándose con los dos índices. Es una función extra: apagada no toca nada de lo demás. */
  touchOn = false; readonly touch = new TouchDetector(); head: Head | null = null
  private filter = new HeadFilter(); private hist: Head[] = []; private at: Record<Zone, number> = { gafas: -9e9, jockey: -9e9, collar: -9e9, torso: -9e9, pantalon: -9e9 }; private cv = document.createElement('canvas'); private gl: GL | null = null; private tried = false; private u: Record<string, WebGLUniformLocation | null> = {}
  private bufs = new Map<string, { p: Part; b: Buf; y: [number, number] }[]>(); private occ: Buf[] = []; private mix: Bmp | null = null; private lit = ctx(make(8, 8), true); private light: V3 = [1, 1, 1]; private key: V3 = [-.4, .7, .62]; private litT = 0
  private room = make(128, 128); private envTex: WebGLTexture | null = null; private envT = 0; private tex = new Map<string, WebGLTexture[] | null>(); private loading = new Set<string>()
  get wearing() { return ZONES.some(z => this.on[z]) } get active() { return this.touchOn || this.wearing }
  get solid() { return SOLID.some(z => this.on[z]) }
  /** ¿Hay que mirar la ropa? Solo si se cambió su tela. */
  get dressing() { return !!(this.on.torso || this.on.pantalon) }
  set(z: Zone, i: number) { this.on[z] = (i + WEAR[z].length) % WEAR[z].length; this.at[z] = performance.now(); if (z === 'torso' || z === 'pantalon') this.cloth.at = this.at[z] }
  clear() { for (const z of ZONES) this.on[z] = 0 }
  private skull = new SkullPose(); private faceT = -9; private backT = -9; private need = -9; private fit = { k: 1, x: 0, y: 0, a: 0 }; private hx = ctx(make(180, 320)); private turn = 0
  /** ¿Hay que mirar la silueta ahora? Siempre si se cambió la tela; si no, cuando la cara se pierde, y de a ratos para ajustar el collar. */
  wants(t: number) { if (this.dressing) return true; if (!this.on.jockey && !this.on.collar && !this.on.gafas) return false; if (t - this.faceT > .3 && t >= this.faceT) return true; if (t - this.need > 1.2 || t < this.need) { this.need = t; return true } return false }
  private drift = new Drift(); private lag = NOLAG
  /** De lejos el rostro se ve muy chico: se analiza solo el trozo donde está. El trozo no se mueve hasta que la cabeza se acerca a su borde, para no perder el seguimiento. */
  private faceBox: [number, number, number] | null = null
  faceLook(map: [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }]): Look['roi'] | null {
    const h = this.wearing || this.touchOn ? this.head : null; if (!h || h.s > (this.faceBox ? 18 : 16)) return this.faceBox = null
    const f = this.faceBox, r = 46 * h.s; if (!f || Math.hypot(h.x - f[0], h.y - f[1]) > f[2] * .45 || r > f[2] * 1.3 || r < f[2] * .7) this.faceBox = [h.x, h.y, r]
    const [x, y, k] = this.faceBox!, m = toMask(map), at = (a: number, b: number): [number, number] => [m[0] * a + m[3] * b + m[6], m[1] * a + m[4] * b + m[7]], a = at(x - k, y - k), b = at(x + k, y + k), o: Look['roi'] = [clamp(Math.min(a[0], b[0])), clamp(Math.min(a[1], b[1])), clamp(Math.max(a[0], b[0])), clamp(Math.max(a[1], b[1]))]; return o[2] - o[0] > .04 && o[3] - o[1] > .02 ? o : this.faceBox = null
  }
  /** Recorta a la persona dentro de la imagen, para que de lejos se siga viendo con detalle. */
  look(map: [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }]): Look {
    const h = this.head; if (!h) return { roi: [0, 0, 1, 1], range: [0, 0], anchor: [.5, .3], neck: [.5, 0, 0] }
    const m = toMask(map), at = (x: number, y: number): [number, number] => [m[0] * x + m[3] * y + m[6], m[1] * x + m[4] * y + m[7]], n = place(h, [0, -5.5, -4.5]), a = at(h.x - 58 * h.s, h.y - 24 * h.s), b = at(h.x + 58 * h.s, h.y + (this.on.pantalon ? 168 : 88) * h.s), roi: Look['roi'] = [clamp(Math.min(a[0], b[0])), clamp(Math.min(a[1], b[1])), clamp(Math.max(a[0], b[0])), clamp(Math.max(a[1], b[1]))]
    if (roi[2] - roi[0] < .05 || roi[3] - roi[1] < .05) return { roi: [0, 0, 1, 1], range: [0, 0], anchor: [.5, .3], neck: [.5, 0, 0] }
    const q = (x: number, y: number): [number, number] => { const [u, v] = at(x, y); return [(u - roi[0]) / (roi[2] - roi[0]), (v - roi[1]) / (roi[3] - roi[1])] }; const [u, v] = q(n.x, h.y + 10.5 * h.s)
    return { roi, range: [clamp(q(h.x, h.y + 48 * h.s)[1]), clamp(q(h.x, h.y + 100 * h.s)[1])], anchor: q(n.x, n.y), neck: [u, v, q(n.x, h.y + 25 * h.s)[1]], aspect: Math.abs((q(h.x + h.s, h.y)[0] - q(h.x, h.y)[0]) / (q(h.x, h.y + h.s)[1] - q(h.x, h.y)[1])) }
  }
  /** Silueta nueva: alimenta la tela, ajusta el collar y, si la cara no se ve, sostiene la pose. */
  body(t: number, r: Seen & { alpha: Uint8ClampedArray; w: number; h: number }, map: [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }]) {
    const [o, x, y] = map, W1 = Math.hypot(x.x - o.x, x.y - o.y), H1 = Math.hypot(y.x - o.x, y.y - o.y), p = (u: number, v: number) => ({ x: o.x + (x.x - o.x) * u + (y.x - o.x) * v, y: o.y + (x.y - o.y) * u + (y.y - o.y) * v })
    const flip = Math.sign(x.x - o.x) || 1, k = r.head && { ...p(r.head.x, r.head.y), h: r.head.h * H1, face: r.head.face, off: r.head.off * flip }, was = this.pose(t)?.h ?? null
    if (k && k.face < .1) this.backT = t
    if (k && k.face >= .1 && Math.abs(t - this.faceT) < .2 && was && was.b === undefined) this.skull.learn(was, k)
    else if (k && (k.face < .1 || t - this.faceT > .3) && (!this.head || t > this.head.t)) {
      const g = this.skull.guess(t, k), e = this.head, A = e && this.drift.since(e.t), Z = this.drift.since(t)
      // Al girar, la distancia casi no cambia y la imagen dice cuánto se movió: la silueta solo corrige de a poco.
      if (e && A && Z && t - e.t < 1.5) { const s = e.s * (1 + clamp(g.s / e.s - 1, -.1, .1) * .3), dx = g.f[0] * 3.5 * s, ex = e.x - e.f[0] * 3.5 * e.s + A[0] - Z[0], ey = e.y + A[1] - Z[1], gx = g.x - g.f[0] * 3.5 * g.s, r = Math.hypot(gx - ex, g.y - ey) / s, j = r > 14 ? .12 : .35; g.s = s; g.x = ex + (gx - ex) * j + dx; g.y = ey + (g.y - ey) * j }
      if (!this.head || t - this.head.t > 1.5 || Math.hypot(g.x - this.head.x, g.y - this.head.y) < 40 * this.head.s) { this.head = this.filter.next(g); this.hist.push(this.head); if (this.hist.length > 40) this.hist.shift() } }
    const h = this.pose(t)?.h ?? this.head
    if (r.neck && h) { const n = place(h, [0, -5.5, -4.5]), c = p((r.neck.x0 + r.neck.x1) / 2, r.neck.y), wide = (r.neck.x1 - r.neck.x0) * W1 / h.s, j = this.fit.a ? .25 : 1; if (wide > 7 && wide < 20) { this.fit = { a: 1, k: lerp(this.fit.k, clamp(wide / 12.6, .8, 1.3), j), x: lerp(this.fit.x, clamp((c.x - n.x) / h.s, -3, 3), j), y: lerp(this.fit.y, clamp((c.y - n.y) / h.s - 8.4, -4.5, 5), j) } } }
    this.cloth.see({ t, w: r.w, h: r.h, a: r.alpha, ref: r.ref, tone: r.tone, waist: r.waist, map, lut: r.lut }, h)
  }
  reset() { this.skull.reset(); this.faceT = this.backT = this.need = -9; this.fit = { k: 1, x: 0, y: 0, a: 0 }; this.turn = 0; this.drift.reset(); this.lag = NOLAG; this.faceBox = null; this.head = null; this.hist = []; this.filter.reset(); this.touch.reset(); this.cloth.reset() }
  /** Pose nueva del rostro. */
  see(t: number, rot: number[] | undefined, pts: { x: number; y: number }[] | undefined, mirror: boolean) {
    if (!rot || !pts || pts.length !== KEYS.length) return; if (t - this.backT < .8 && t >= this.backT) return   // de espaldas a veces «aparece» un rostro que no está
    const h = fitHead(t, rot, pts, mirror); if (!h) return
    if (this.head && t <= this.head.t) { if (this.head.t - t < 1 && this.head.b !== undefined) { this.hist = this.hist.filter(q => q.t < t); this.head = this.hist.at(-1) ?? null } else this.reset() } this.faceT = t; this.head = this.filter.next(h); this.hist.push(this.head); if (this.hist.length > 40) this.hist.shift()
  }
  /** Devuelve la zona recién tocada. */
  hands(t: number, l: Hand | null, r: Hand | null) { if (!this.touchOn) return null; const z = this.touch.update(t, this.head, l, r); if (z) this.set(z, this.on[z] + 1); return z }
  /** Pose en el instante que se muestra. Si el rostro va atrasado, adelanta un poco con su velocidad. */
  private pose(t: number): { h: Head; a: number } | null {
    const H = this.hist, n = H.length; if (!n) return null; let i = n - 1; while (i > 0 && H[i].t > t) i--; const p = H[i], q = H[i + 1], mixv = (a: V3, b: V3, k: number): V3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)], mixh = (a: Head, b: Head, k: number): Head => ({ ...(b.b === undefined ? {} : { b: b.b }), t, x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), s: lerp(a.s, b.s, k), r: mixv(a.r, b.r, k), u: mixv(a.u, b.u, k), f: mixv(a.f, b.f, k) })
    if (q && t >= p.t) return { h: mixh(p, q, clamp((t - p.t) / (q.t - p.t))), a: 1 }
    const age = t - p.t, o = H[i - 1], h = o && age > 0 && p.t - o.t < (p.b === undefined ? .2 : .8) ? mixh(o, p, 1 + Math.min(age, .09) / (p.t - o.t) * .7) : p; return { h, a: 1 - clamp((age - .7) / .25) }
  }
  private init() {
    this.tried = true; const g = this.cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true, depth: true, preserveDrawingBuffer: false }); if (!g) return
    const p = g.createProgram()!; for (const [k, s] of [[g.VERTEX_SHADER, VS], [g.FRAGMENT_SHADER, FS]] as const) { const h = g.createShader(k)!; g.shaderSource(h, s); g.compileShader(h); if (!g.getShaderParameter(h, g.COMPILE_STATUS)) { console.error('vestuario', g.getShaderInfoLog(h)); return } g.attachShader(p, h) }
    g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS)) { console.error('vestuario', g.getProgramInfoLog(p)); return } g.useProgram(p); for (const n of ['R', 'O', 'S', 'M', 'G', 'A', 'B', 'L', 'D', 'Q', 'T', 'K', 'Y', 'E', 'X', 'Z', 'J']) this.u[n] = g.getUniformLocation(p, n)
    'EXZJ'.split('').forEach((n, i) => g.uniform1i(this.u[n], i)); this.envTex = g.createTexture(); g.bindTexture(g.TEXTURE_2D, this.envTex); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR); this.tex.clear(); this.envT = this.litT = 0
    this.gl = g; this.occ = [ball([0, 1.6, -4], [7.25, 11, 9], 24, 16), join(tube(u => [0, lerp(4, -11, u), .3], 6.1, 6, 20))].map(m => this.buf(m)); this.cv.addEventListener('webglcontextlost', () => { this.gl = null; this.tried = false; this.bufs.clear(); this.loading.clear() }, { once: true })
  }
  private buf(m: Mesh): Buf { const g = this.gl!, vao = g.createVertexArray()!; g.bindVertexArray(vao); g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array(m.v), g.STATIC_DRAW); g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ELEMENT_ARRAY_BUFFER, new Uint32Array(m.i), g.STATIC_DRAW); [[0, 3, 0], [1, 3, 12], [2, 2, 24]].forEach(([l, n, o]) => { g.enableVertexAttribArray(l); g.vertexAttribPointer(l, n, g.FLOAT, false, 32, o) }); return { vao, n: m.i.length } }
  /** Tela o textura de un modelo: color, relieve y brillo. Se descarga una vez. */
  private maps(n: string) {
    const had = this.tex.get(n); if (had !== undefined) return had; const g = this.gl!; this.tex.set(n, null)
    void Promise.all(['diff', 'nor_gl', 'arm'].map(async m => createImageBitmap(await (await fetch(`${BASE}vestuario/${n}_${m}.jpg`)).blob()))).then(b => { if (this.gl !== g) return; g.activeTexture(g.TEXTURE1); this.tex.set(n, b.map(x => { const t = g.createTexture()!; g.bindTexture(g.TEXTURE_2D, t); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, x); g.generateMipmap(g.TEXTURE_2D); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR); const af = g.getExtension('EXT_texture_filter_anisotropic'); if (af) g.texParameterf(g.TEXTURE_2D, af.TEXTURE_MAX_ANISOTROPY_EXT, 8); x.close(); return t })) }).catch(() => { this.tex.delete(n) }); return null
  }
  private item(z: Zone, i: number) {
    const k = z + i, r = this.bufs.get(k); if (r) return r
    const put = (ps: Part[]) => { let a = 1e9, b = -1e9; for (const p of ps) for (let j = 1; j < p.mesh.v.length; j += 8) { a = Math.min(a, p.mesh.v[j]); b = Math.max(b, p.mesh.v[j]) } const o = ps.map(p => { if (p.tex) this.maps(p.tex); return { p: { ...p, mesh: { v: [], i: [] } }, b: this.buf(p.mesh), y: [a, b] as [number, number] } }); this.bufs.set(k, o); return o }
    const d = MODELS[k]; if (!d) return put(build(z, i)); if (!this.loading.has(k)) { this.loading.add(k); const g = this.gl; model(d).then(p => { if (this.gl === g) { put(p); this.at[z] = Math.max(this.at[z], this.on[z] === i ? performance.now() : -9e9) } }).catch(() => { this.loading.delete(k) }) } return []
  }
  /** Prepara las prendas de a poco para que el primer toque no frene el video. */
  warm() { if (!this.gl && !this.tried) this.init(); if (this.dressing || this.touchOn) this.cloth.warm(); if (!this.gl) return; SOLID.flatMap(z => WEAR[z].map((_, i) => [z, i] as const)).filter(x => x[1]).forEach(([z, i], n) => setTimeout(() => this.gl && this.item(z, i), 40 * n)) }
  draw(c: Ctx, t: number, l: Hand | null, r: Hand | null) {
    if (!this.wearing) return; const P = this.pose(t); if (!P || P.a <= 0) return; if (!this.gl && !this.tried) this.init(); const g = this.gl; if (!g) return
    const src = c.canvas, w = src.width, h = src.height, now = performance.now(), a = P.a; let q = P.h
    // Sin cara o de lejos: la última pose más lo que se movió la imagen desde entonces.
    const lost = q.b !== undefined || t - this.faceT > .12 || q.s < 16; if (lost) { this.drift.push(t, src, q.x + this.lag.x, q.y + 28 * q.s, 20 * q.s); const n = this.hist.findIndex(z => z.t > t), H = n < 0 ? this.hist.at(-1) : undefined, m = H && this.drift.since(H.t); if (H && m) { const L = this.lag, d = L.t > 0 && t >= L.t && t - L.t < .2 ? this.drift.since(L.t) : null, k = d ? .45 : 1, x0 = L.px + (d?.[0] ?? 0), y0 = L.py + (d?.[1] ?? 0), x = k < 1 ? x0 + (H.x + m[0] - x0) * k : H.x + m[0], y = k < 1 ? y0 + (H.y + m[1] - y0) * k : H.y + m[1]; this.lag = { x: x - q.x, y: y - q.y, px: x, py: y, t }; q = { ...q, x, y } } else this.lag = NOLAG } else { this.drift.reset(); this.lag = NOLAG }
    const N = (z: Head) => place(z, [0, -5.5, -4.5]), moved = (at: number): [number, number] => { const d = lost && this.drift.since(at); if (d) return d; const o = this.pose(at)?.h; if (!o) return [0, 0]; const A = N(q), B = N(o); return [A.x - B.x, A.y - B.y] }; if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h }
    if (now - this.litT > 500) { const z = w / W, r0 = 7 * q.s, p = place(q, [0, 0, 5]), i = this.lit; i.drawImage(src, (p.x - r0) * z, (p.y - r0) * z, 2 * r0 * z, 2 * r0 * z, 0, 0, 8, 8); const d = i.getImageData(0, 0, 8, 8).data, m = [0, 0, 0], side = [0, 0, 0, 0]; for (let k = 0; k < 256; k += 4) { const n = k / 4, y = (d[k] * .3 + d[k + 1] * .59 + d[k + 2] * .11) / 255; side[n % 8 < 4 ? 0 : 1] += y / 32; side[n < 32 ? 2 : 3] += y / 32; for (let j = 0; j < 3; j++) m[j] += (d[k + j] / 255) ** 2.2 / 64 }
      // La piel sirve de referencia: cuánta luz llega, de qué color y desde qué lado.
      const skin = [.42, .27, .2], raw = m.map((v, j) => v / skin[j]), y = raw[0] * .3 + raw[1] * .59 + raw[2] * .11, e = clamp(y, .1, 1.5), k = this.litT ? .3 : 1; this.light = this.light.map((v, j) => lerp(v, e * lerp(1, clamp(raw[j] / Math.max(.02, y), .75, 1.3), .5), k)) as V3
      const tilt = (a: number, b: number) => clamp((b - a) / Math.max(.05, a + b) * 3, -.9, .9); this.key = this.key.map((v, j) => lerp(v, [tilt(side[0], side[1]) || -.2, .55 + .3 * tilt(side[3], side[2]), .7][j], k)) as V3; this.litT = now }
    // Primero la ropa: los accesorios van encima.
    this.cloth.on.torso = this.on.torso; this.cloth.on.pantalon = this.on.pantalon; const suit = this.cloth.paint(c, t, q, this.light, moved, this.palms(l, r)); if (suit) { c.save(); c.globalAlpha = a; c.drawImage(suit, 0, 0, W, H); c.restore() }
    if (!this.solid) return
    const u = this.u; g.viewport(0, 0, w, h); g.clearColor(0, 0, 0, 0); g.depthMask(true); g.colorMask(true, true, true, true); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT); g.enable(g.DEPTH_TEST); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA); g.uniform2f(u.S, W, H); g.uniform1f(u.T, t % 600); g.uniform3f(u.L, ...this.light); g.uniform3f(u.D, ...this.key)
    g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, this.envTex); if (now - this.envT > 180) { const e = ctx(this.room); e.drawImage(src, 0, 0, w, h, 0, 0, 128, 128); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, this.room as HTMLCanvasElement); g.generateMipmap(g.TEXTURE_2D); this.envT = now }
    // El cuello acompaña a la cabeza solo en parte.
    const roll = Math.atan2(q.u[0], q.u[1]) * .3, face = Math.atan2(q.f[0], Math.hypot(q.f[1], q.f[2])), to = q.b ?? face * (Math.abs(face) > .8 ? .8 : .35), yaw = this.turn += Math.atan2(Math.sin(to - this.turn), Math.cos(to - this.turn)) * .2, cr = Math.cos(roll), sr = Math.sin(roll), cy = Math.cos(yaw), sy = Math.sin(yaw), n0 = place(q, [0, -5.5, -4.5]), sg = Math.sign(cross(q.r, q.u)[2] * q.f[2]) || 1
    const HR = [...q.r, ...q.u, ...q.f], NR = [sg * cr * cy, -sg * sr * cy, -sg * sy, sr, cr, 0, cr * sy, -sr * sy, cy], pose = (neck: boolean) => { g.uniformMatrix3fv(u.R, false, neck ? NR : HR); if (neck) g.uniform3f(u.O, n0.x + this.fit.x * q.s, n0.y + (this.fit.a ? this.fit.y + 8.4 - 8.4 * this.fit.k : 0) * q.s, q.s * this.fit.k); else g.uniform3f(u.O, q.x, q.y, q.s) }
    const solid = (b: Buf) => { g.bindVertexArray(b.vao); g.drawElements(g.TRIANGLES, b.n, g.UNSIGNED_INT, 0) }
    g.disable(g.BLEND); g.colorMask(false, false, false, false); g.uniform1i(u.M, 3); g.uniform1f(u.K, 9); g.uniform2f(u.Y, -30, 20); pose(false); solid(this.occ[0]); if (this.on.collar) { pose(true); solid(this.occ[1]) } g.colorMask(true, true, true, true)
    const parts = SOLID.filter(z => this.on[z] && !(z === 'gafas' && q.f[2] < -.25)).flatMap(z => this.item(z, this.on[z]).map(x => ({ ...x, z }))), hex = (s: string): V3 => { const n = parseInt(s.slice(1), 16); return [(n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255] }
    for (const alpha of [false, true]) { if (alpha) { g.enable(g.BLEND); g.depthMask(false) } for (const x of parts) if (!!x.p.alpha === alpha) { if (x.p.m === SCAN) g.enable(g.CULL_FACE); else g.disable(g.CULL_FACE); if (x.p.tex) { const m = this.maps(x.p.tex); if (!m) continue; m.forEach((q, n) => { g.activeTexture(g.TEXTURE1 + n); g.bindTexture(g.TEXTURE_2D, q) }) } g.uniform1f(u.Q, x.p.r ?? 0); pose(x.z === 'collar'); g.uniform1i(u.M, x.p.m); g.uniform1i(u.G, x.p.logo ?? 0); g.uniform3f(u.A, ...hex(x.p.a)); g.uniform3f(u.B, ...hex(x.p.b ?? x.p.a)); g.uniform1f(u.K, clamp((now - this.at[x.z]) / 420)); g.uniform2f(u.Y, ...x.y); solid(x.b) } }
    // Las manos pasan por delante: se recortan de la prenda.
    const out = this.carve(this.cv, q, l, r)
    c.save(); c.globalAlpha = a; c.shadowColor = 'rgba(0,0,0,.42)'; c.shadowBlur = q.s * .9 * w / W; c.shadowOffsetY = q.s * .7 * h / H; c.drawImage(out, 0, 0, W, H); c.restore()
  }
  /** Dónde están las manos ahora, borroso: ahí basta una duda para no pintar tela. */
  private palms(l: Hand | null, r: Hand | null) {
    const x = this.hx, k0 = x.canvas.width / W; x.setTransform(1, 0, 0, 1, 0, 0); x.filter = 'none'; x.fillStyle = '#000'; x.fillRect(0, 0, x.canvas.width, x.canvas.height); x.setTransform(k0, 0, 0, k0, 0, 0); x.filter = 'blur(1.5px)'; x.strokeStyle = x.fillStyle = '#fff'; x.lineCap = x.lineJoin = 'round'
    for (const k of [l, r]) if (k) { x.lineWidth = palm(k) * .38; x.beginPath(); for (const f of [[0, 1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]]) f.forEach((j, n) => n ? x.lineTo(k[j].x, k[j].y) : x.moveTo(k[j].x, k[j].y)); x.stroke(); x.beginPath(); [0, 1, 5, 9, 13, 17].forEach((j, n) => n ? x.lineTo(k[j].x, k[j].y) : x.moveTo(k[j].x, k[j].y)); x.closePath(); x.fill() }
    x.filter = 'none'; return x.canvas as HTMLCanvasElement
  }
  private carve(src: HTMLCanvasElement, q: Head, l: Hand | null, r: Hand | null): CanvasImageSource {
    const w = src.width, h = src.height, near = [l, r].filter((k): k is Hand => !!k && k.some(p => Math.hypot(p.x - q.x, p.y - q.y) < (src === this.cv ? 30 : 90) * q.s))
    if (near.length) {
      const m = this.mix && this.mix.width === w && this.mix.height === h ? this.mix : this.mix = make(w, h), x = ctx(m); x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'copy'; x.drawImage(src, 0, 0); x.setTransform(w / W, 0, 0, h / H, 0, 0); x.globalCompositeOperation = 'destination-out'; x.lineCap = x.lineJoin = 'round'
      for (const k of near) { const b = palm(k); for (const [e, o] of [[1.12, .35], [1, 1]]) { x.strokeStyle = x.fillStyle = `rgba(0,0,0,${o})`; for (const f of [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]]) { x.lineWidth = b * .3 * e; x.beginPath(); f.forEach((j, n) => n ? x.lineTo(k[j].x, k[j].y) : x.moveTo(k[j].x, k[j].y)); x.stroke() } x.lineWidth = b * .34 * e; x.beginPath(); [0, 1, 5, 9, 13, 17].forEach((j, n) => n ? x.lineTo(k[j].x, k[j].y) : x.moveTo(k[j].x, k[j].y)); x.closePath(); x.fill(); x.stroke() } }
      return m
    }
    return src
  }
  /** Anillo que se llena en cada yema mientras dura el toque. No entra en la grabación. */
  ring(c: Ctx, l: Hand | null, r: Hand | null) {
    const k = this.touch.progress; if (!this.touchOn || !l || !r || k <= .05 || k >= 1) return; c.save(); c.lineWidth = 7; c.lineCap = 'round'
    for (const p of [l[8], r[8]]) { c.strokeStyle = 'rgba(11,18,18,.55)'; c.beginPath(); c.arc(p.x, p.y, 34, 0, TAU); c.stroke(); c.strokeStyle = '#3DF5FF'; c.beginPath(); c.arc(p.x, p.y, 34, -Math.PI / 2, -Math.PI / 2 + TAU * k); c.stroke() } c.restore()
  }
}

