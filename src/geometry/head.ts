import { palm } from '../scene/gestures.ts'
import type { Hand, Pt } from '../types.ts'
import { dist } from './quad.ts'
/** Puntos del rostro que fijan la pose y su posición en centímetros en el modelo canónico de MediaPipe (Apache-2.0). */
export const KEYS = [1, 10, 33, 133, 152, 168, 234, 263, 362, 454]
const CANON = [[0, -1.127, 7.476], [0, 8.262, 4.482], [-4.446, 2.664, 3.173], [-1.856, 2.585, 3.758], [0, -9.403, 4.264], [0, 3.271, 5.236], [-7.664, .673, -2.436], [4.446, 2.664, 3.173], [1.856, 2.585, 3.758], [7.664, .673, -2.436]]
export type V3 = [number, number, number]
/** Cabeza en la composición: origen en píxeles, píxeles por centímetro y ejes de la cabeza (derecha, arriba y frente; `y` hacia arriba, `z` hacia la cámara). */
/** `b`: giro del cuerpo en radianes; solo existe cuando la cara no se ve y la pose sale de la silueta. */
export type Head = { b?: number; t: number; x: number; y: number; s: number; r: V3; u: V3; f: V3 }
const norm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }, dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
/** `rot`: columnas de la matriz del rostro. `pts`: los puntos KEYS ya en la composición. Ajusta tamaño y lugar por mínimos cuadrados, así calza aunque la cámara sea gran angular. */
export function fitHead(t: number, rot: number[], pts: Pt[], mirror: boolean): Head | null {
  if (rot.length < 9 || pts.length !== KEYS.length) return null
  let r = norm([rot[0], rot[1], rot[2]]), u = norm([rot[3], rot[4], rot[5]]); const f = norm(cross(r, u)); u = cross(f, r)
  if (mirror) { r = [-r[0], r[1], r[2]]; u = [-u[0], u[1], u[2]]; f[0] = -f[0] }
  const q = CANON.map(c => ({ x: r[0] * c[0] + u[0] * c[1] + f[0] * c[2], y: -(r[1] * c[0] + u[1] * c[1] + f[1] * c[2]) })), n = q.length
  const m = (a: Pt[]) => ({ x: a.reduce((v, p) => v + p.x, 0) / n, y: a.reduce((v, p) => v + p.y, 0) / n }), a = m(q), b = m(pts); let k = 0, d = 0
  q.forEach((p, i) => { k += (p.x - a.x) * (pts[i].x - b.x) + (p.y - a.y) * (pts[i].y - b.y); d += (p.x - a.x) ** 2 + (p.y - a.y) ** 2 }); const s = k / d
  return s > .5 ? { t, x: b.x - a.x * s, y: b.y - a.y * s, s, r, u, f } : null
}
export const place = (h: Head, c: V3): Pt => ({ x: h.x + h.s * (h.r[0] * c[0] + h.u[0] * c[1] + h.f[0] * c[2]), y: h.y - h.s * (h.r[1] * c[0] + h.u[1] * c[1] + h.f[1] * c[2]) })
/** Suaviza en reposo y sigue de cerca al mover. */
export class HeadFilter {
  private p: Head | null = null
  reset() { this.p = null }
  next(h: Head): Head {
    const p = this.p; if (!p || h.t - p.t > .5 || h.t <= p.t) return this.p = h
    const move = Math.hypot(h.x - p.x, h.y - p.y) / h.s, k = Math.min(1, .35 + move * .8), turn = 1 - Math.min(dot(h.r, p.r), dot(h.f, p.f)), j = Math.min(1, .3 + turn * 90), ks = Math.min(1, .2 + Math.abs(h.s / p.s - 1) * 8)
    const v = (a: V3, b: V3): V3 => [a[0] + (b[0] - a[0]) * j, a[1] + (b[1] - a[1]) * j, a[2] + (b[2] - a[2]) * j], r = norm(v(p.r, h.r)), f0 = v(p.f, h.f), d = dot(f0, r), f = norm([f0[0] - r[0] * d, f0[1] - r[1] * d, f0[2] - r[2] * d]), u0 = cross(f, r), sg = dot(u0, h.u) < 0 ? -1 : 1
    return this.p = { ...(h.b === undefined ? {} : { b: h.b }), t: h.t, x: p.x + (h.x - p.x) * k, y: p.y + (h.y - p.y) * k, s: p.s + (h.s - p.s) * ks, r, u: [u0[0] * sg, u0[1] * sg, u0[2] * sg], f }
  }
}
/** Cabeza vista en la silueta, en la composición: centro y alto en píxeles, qué parte es cara y hacia qué lado mira. */
export type Skull = { x: number; y: number; h: number; face: number; off: number }
/** Sostiene la pose cuando la cara no se ve: de perfil y de espaldas. Mientras la cara se ve, aprende la proporción entre ella y la silueta. */
export class SkullPose {
  k = 25; ox = 0; oy = 2.5; front = .55; private yaw = 0; private m = 1
  reset() { this.k = 25; this.ox = 0; this.oy = 2.5; this.front = .55; this.yaw = 0; this.m = 1 }
  /** La cara y la silueta del mismo instante. */
  learn(h: Head, s: Skull) {
    this.yaw = Math.atan2(h.f[0], h.f[2]); this.m = Math.sign(cross(h.r, h.u)[2] * h.f[2]) || 1; if (Math.abs(this.yaw) > .5) return
    const j = .25, k = s.h / h.s; if (k < 14 || k > 40) return; this.k += (k - this.k) * j; this.oy += ((h.y - s.y) / h.s - this.oy) * j; this.front += (Math.max(.2, s.face) - this.front) * j
  }
  guess(t: number, s: Skull): Head {
    const c = Math.min(1, s.face / this.front), a = Math.PI * (1 - Math.max(0, Math.min(1, (c - .2) / .78))), sg = Math.abs(s.off) > .06 && a < 2.7 ? Math.sign(s.off) : Math.sign(this.yaw) || 1; let to = sg * a; const d = Math.atan2(Math.sin(to - this.yaw), Math.cos(to - this.yaw)); to = this.yaw += d * .7
    const S = Math.sin(to), C = Math.cos(to), z = s.h / this.k, m = this.m; return { t, x: s.x + S * 3.5 * z, y: s.y + this.oy * z, s: z, r: [m * C, 0, -m * S], u: [0, 1, 0], f: [S, 0, C], b: to }
  }
}
export type Zone = 'gafas' | 'jockey' | 'collar' | 'torso' | 'pantalon'
/** Punto de pantalla en centímetros de la cabeza, sin su inclinación. */
export function local(h: Head, p: Pt): Pt { const a = Math.atan2(h.u[0], h.u[1]), x = (p.x - h.x) / h.s, y = -(p.y - h.y) / h.s, c = Math.cos(a), s = Math.sin(a); return { x: x * c - y * s, y: x * s + y * c } }
/** Zona que tocan las dos yemas. Las alturas se miden con la cabeza derecha: el cuello no sube al mirar arriba. */
export function zoneOf(h: Head, a: Pt, b: Pt): Zone | null {
  const o = local(h, place(h, [0, 2.66, 4])), z = [a, b].map(p => { const q = local(h, p), x = q.x - o.x, y = q.y - o.y; return Math.abs(x) < 10 && Math.abs(y) < 3 ? 'gafas' : Math.abs(x) < 11.5 && y >= 3 && y < 15 ? 'jockey' : Math.abs(x) < 13 && y < -11 && y > -27 ? 'collar' : Math.abs(x) < 24 && y <= -27 && y > -56 ? 'torso' : Math.abs(x) < 26 && y <= -62 && y > -108 ? 'pantalon' : null })
  return z[0] === z[1] ? z[0] : null
}
/** Las dos manos en «L», con los pulgares al mismo lado: es un cuadro y no un toque. */
export function framing(l: Hand, r: Hand) { const open = (h: Hand) => dist(h[4], h[6]) > .8 * palm(h) && dist(h[4], h[8]) > 1.1 * palm(h); const a = l[4].y - l[8].y, b = r[4].y - r[8].y; return open(l) && open(r) && a * b > 0 && Math.min(Math.abs(a) / palm(l), Math.abs(b) / palm(r)) > .8 }
/** Índice estirado: sin esto, una mano que descansa en la cara cuenta como toque. */
const points = (h: Hand) => dist(h[8], h[0]) > dist(h[6], h[0]) * 1.08
/** Un toque: las dos yemas quietas en la misma zona. Para repetir hay que retirar las manos. */
export class TouchDetector {
  static HOLD = .38; zone: Zone | null = null; private t0 = 0; private a: Pt | null = null; private b: Pt | null = null; private fired = false; private seen = -9; progress = 0
  /** Hay un toque en curso o recién hecho: las manos no deben formar cuadros. */
  get busy() { return !!this.zone }
  reset() { this.zone = null; this.a = this.b = null; this.fired = false; this.progress = 0; this.seen = -9 }
  update(t: number, h: Head | null, l: Hand | null, r: Hand | null): Zone | null {
    if (t < this.seen) this.reset()
    const z = h && l && r && t - h.t < 1 && points(l) && points(r) && !framing(l, r) ? zoneOf(h, l[8], r[8]) : null
    if (!z) { if (t - this.seen > .22) this.reset(); return null }
    const p = l![8], q = r![8]; this.seen = t
    if (this.fired) { if (z === this.zone || Math.min(dist(p, this.a!), dist(q, this.b!)) < 3.5 * h!.s) return null; this.reset(); this.seen = t }
    if (z !== this.zone || !this.a || !this.b || Math.max(dist(p, this.a), dist(q, this.b)) > 3 * h!.s) { this.zone = z; this.a = p; this.b = q; this.t0 = t }
    this.progress = Math.min(1, (t - this.t0) / TouchDetector.HOLD); if (this.progress < 1) return null
    this.fired = true; return z
  }
}
