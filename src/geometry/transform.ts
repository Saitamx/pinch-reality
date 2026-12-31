import type { Pt, XF } from '../types.ts'
import { clamp, dist, mid, outBack, lerp } from './quad.ts'
export const S_MIN = .25, S_MAX = 4
export const shortAngle = (d: number) => Math.atan2(Math.sin(d), Math.cos(d))
export type Grip = { p: Pt[]; from: XF }
export const grip = (p: Pt[], from: XF): Grip => ({ p: p.map(q => ({ ...q })), from: { ...from } })
/** Una pinza traslada. Dos pinzas escalan y giran alrededor de su centro. */
export function manipulate(g: Grip, p: Pt[]): XF {
  const f = g.from
  if (g.p.length < 2 || p.length < 2) return { ...f, x: f.x + p[0].x - g.p[0].x, y: f.y + p[0].y - g.p[0].y }
  const [a, b] = g.p, [c, d] = p, d0 = Math.max(dist(a, b), 1)
  let k = clamp(dist(c, d) / d0, .35, 3)
  k = clamp(f.s * k, S_MIN, S_MAX) / f.s
  const r = shortAngle(Math.atan2(d.y - c.y, d.x - c.x) - Math.atan2(b.y - a.y, b.x - a.x))
  const p0 = mid(a, b), p1 = mid(c, d), vx = f.x - p0.x, vy = f.y - p0.y, C = Math.cos(r), S = Math.sin(r)
  return { x: p1.x + k * (C * vx - S * vy), y: p1.y + k * (S * vx + C * vy), s: f.s * k, a: f.a + r }
}
/** Punto local (medido desde el centro del recorte, escala 1) → composición. */
export function place(xf: XF, p: Pt): Pt {
  const C = Math.cos(xf.a) * xf.s, S = Math.sin(xf.a) * xf.s
  return { x: xf.x + C * p.x - S * p.y, y: xf.y + S * p.x + C * p.y }
}
export function unplace(xf: XF, p: Pt): Pt {
  const dx = p.x - xf.x, dy = p.y - xf.y, C = Math.cos(xf.a), S = Math.sin(xf.a)
  return { x: (C * dx + S * dy) / xf.s, y: (-S * dx + C * dy) / xf.s }
}
export const lerpXF = (a: XF, b: XF, k: number): XF => ({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), s: lerp(a.s, b.s, k), a: a.a + shortAngle(b.a - a.a) * k })
export type Key = { t: number; xf: XF }
export function sampleKeys(keys: Key[], t: number): XF {
  let lo = 0, hi = keys.length - 1
  if (t <= keys[0].t) return keys[0].xf
  if (t >= keys[hi].t) return keys[hi].xf
  while (hi - lo > 1) { const m = lo + hi >> 1; if (keys[m].t <= t) lo = m; else hi = m }
  return lerpXF(keys[lo].xf, keys[hi].xf, (t - keys[lo].t) / (keys[hi].t - keys[lo].t || 1))
}
export const settle = (from: XF, to: XF, k: number) => lerpXF(from, to, outBack(k))

/** Se está sacando de la pantalla: más de la mitad quedó afuera, o la mano llegó al borde con una parte ya afuera. La cámara no ve una mano que pasa el borde. */
export function leaving(q: Pt[], hand: Pt | null, w: number, h: number): boolean {
  let out = 0; const N = 8
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const u = (i + .5) / N, v = (j + .5) / N, x = (q[0].x * (1 - u) + q[1].x * u) * (1 - v) + (q[3].x * (1 - u) + q[2].x * u) * v, y = (q[0].y * (1 - u) + q[1].y * u) * (1 - v) + (q[3].y * (1 - u) + q[2].y * u) * v; if (x < 0 || x > w || y < 0 || y > h) out++ }
  const f = out / (N * N), m = Math.min(w, h) * .07; return f > .5 || !!hand && f > .2 && (hand.x < m || hand.x > w - m || hand.y < m || hand.y > h - m)
}
