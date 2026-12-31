import type { Bmp } from '../scene/take.ts'
export type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
export const C = { coal: '#0B1212', ivory: '#EDF5E9', lime: '#CEFF61', cyan: '#71F4E8', orange: '#FF9161' }
export const TAU = Math.PI * 2
export function make(w: number, h: number): Bmp {
  w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h))
  if (typeof document === 'undefined') return new OffscreenCanvas(w, h)
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c
}
export const ctx = (c: Bmp, read = false) => c.getContext('2d', { willReadFrequently: read }) as Ctx
export function rgba(hex: string, a: number) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${n >> 8 & 255},${n & 255},${a})` }
export function path(c: Ctx, p: { x: number; y: number }[], close = false) { c.beginPath(); p.forEach((q, i) => i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)); if (close) c.closePath() }
export function glow(c: Ctx, x: number, y: number, rx: number, ry: number, color: string, a: number) {
  if (a <= .002) return
  c.save(); c.translate(x, y); c.scale(1, ry / rx)
  const g = c.createRadialGradient(0, 0, 0, 0, 0, rx)
  g.addColorStop(0, rgba(color, a)); g.addColorStop(.35, rgba(color, a * .5)); g.addColorStop(.7, rgba(color, a * .12)); g.addColorStop(1, rgba(color, 0))
  c.fillStyle = g; c.fillRect(-rx, -rx, 2 * rx, 2 * rx); c.restore()
}
/** Azar reproducible: mismo índice y semilla, mismo valor. */
export const rnd = (i: number, seed = 0) => { const s = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453; return s - Math.floor(s) }
