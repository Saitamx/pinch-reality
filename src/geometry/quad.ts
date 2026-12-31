import type { Pt, Quad } from '../types.ts'
export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y)
export const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k
export const lerpPt = (a: Pt, b: Pt, k: number): Pt => ({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) })
export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v))
export const ease = (v: number) => (v = clamp(v), v * v * (3 - 2 * v))
export const outCubic = (v: number) => 1 - (1 - clamp(v)) ** 3
export const inOut = (v: number) => (v = clamp(v), v < .5 ? 4 * v ** 3 : 1 - (-2 * v + 2) ** 3 / 2)
export const outBack = (v: number, k = 1.2) => (v = clamp(v), 1 + (k + 1) * (v - 1) ** 3 + k * (v - 1) ** 2)
export const ramp = (t: number, a: number, b: number) => clamp((t - a) / (b - a))
export const area = (q: Pt[]) => Math.abs(q.reduce((s, p, i) => { const n = q[(i + 1) % q.length]; return s + p.x * n.y - n.x * p.y }, 0)) / 2
export const centroid = (q: Pt[]): Pt => ({ x: q.reduce((s, p) => s + p.x, 0) / q.length, y: q.reduce((s, p) => s + p.y, 0) / q.length })
function crosses(a: Pt, b: Pt, c: Pt, d: Pt) {
  const o = (p: Pt, q: Pt, r: Pt) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x))
  return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b)
}
const meet = (a: Pt, b: Pt, c: Pt, d: Pt): Pt => {
  const rx = b.x - a.x, ry = b.y - a.y, sx = d.x - c.x, sy = d.y - c.y, k = rx * sy - ry * sx, u = k ? ((c.x - a.x) * sy - (c.y - a.y) * sx) / k : .5
  return { x: a.x + rx * u, y: a.y + ry * u }
}
/** Triángulos que cubren un cuadro en cualquier pose. Si dos lados se cruzan, `x` es el cruce y quedan dos triángulos en moño. */
export function pieces([a, b, c, d]: Quad): { tris: [Pt, Pt, Pt][]; x: Pt | null } {
  if (crosses(a, b, c, d)) { const x = meet(a, b, c, d); return { tris: [[a, x, d], [b, c, x]], x } }
  if (crosses(b, c, d, a)) { const x = meet(b, c, d, a); return { tris: [[a, b, x], [c, d, x]], x } }
  // Con un vértice hundido, la diagonal tiene que salir de él.
  const side = (p: Pt, q: Pt, r: Pt) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)
  return { tris: side(a, c, b) * side(a, c, d) <= 0 ? [[a, b, c], [a, c, d]] : [[b, c, d], [b, d, a]], x: null }
}
/** Sin lados cruzados, índices arriba y área mayor al 2 % del cuadro. */
export function validQuad([a, b, c, d]: Quad, frameArea: number, min = .02) {
  if (crosses(a, b, c, d) || crosses(b, c, d, a)) return false
  if (a.x >= b.x || d.x >= c.x || a.y >= d.y || b.y >= c.y) return false
  return area([a, b, c, d]) > min * frameArea
}
export function inside(p: Pt, q: Pt[]) {
  let r = false
  for (let i = 0, j = q.length - 1; i < q.length; j = i++)
    if (q[i].y > p.y !== q[j].y > p.y && p.x < (q[j].x - q[i].x) * (p.y - q[i].y) / (q[j].y - q[i].y) + q[i].x) r = !r
  return r
}
export function bounds(q: Pt[]): [number, number, number, number] {
  const x = Math.min(...q.map(p => p.x)), y = Math.min(...q.map(p => p.y))
  return [x, y, Math.max(...q.map(p => p.x)) - x, Math.max(...q.map(p => p.y)) - y]
}
/** Caja envolvente con margen, limitada a la fuente y en píxeles enteros. */
export function cropBox(q: Pt[], w: number, h: number, margin = .12): [number, number, number, number] {
  const [x, y, bw, bh] = bounds(q)
  const x0 = Math.floor(clamp(x - bw * margin, 0, w)), y0 = Math.floor(clamp(y - bh * margin, 0, h))
  return [x0, y0, Math.ceil(clamp(x + bw * (1 + margin), 0, w)) - x0, Math.ceil(clamp(y + bh * (1 + margin), 0, h)) - y0]
}
export type Box = [number, number, number, number]
export const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]))
