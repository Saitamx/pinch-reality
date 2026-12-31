import type { Capture, Origin, Pt } from '../types.ts'
import { ctx, make } from '../render/canvas.ts'
import type { Bmp, ObjectAssets, Tint } from '../scene/take.ts'
import { box, derive, judge } from './derive.ts'
import { clamp } from '../geometry/quad.ts'
import type { Stroke2, Task } from './vision.ts'
export const MAX = 720
export type Raw = { id: string; w: number; h: number; image: Bmp; rgba: Uint8ClampedArray; clean: Bmp | null; tint?: Tint; /** Instante del fotograma recortado. */ at?: number }
/** Recorta del fotograma inmutable. Nunca lee el video en curso. */
export function crop(id: string, frame: Bmp, c: [number, number, number, number], clean: Bmp | null, tint?: Tint): Raw {
  const k = Math.min(1, MAX / Math.max(c[2], c[3])), w = Math.round(c[2] * k), h = Math.round(c[3] * k)
  const cut = (s: Bmp) => { const o = make(w, h), g = ctx(o, true); g.imageSmoothingQuality = 'high'; g.drawImage(s, c[0], c[1], c[2], c[3], 0, 0, w, h); return o }
  const image = cut(frame)
  return { id, w, h, image, rgba: ctx(image, true).getImageData(0, 0, w, h).data, clean: clean && cut(clean), tint }
}
/** Semillas iniciales: la retícula y un punto hacia la base, para unir hojas y maceta. */
export function seeds(c: Pick<Capture, 'cropPx' | 'polygonPx' | 'seedPx'>): Stroke2[] {
  const n = (p: Pt) => ({ x: clamp((p.x - c.cropPx[0]) / c.cropPx[2], .02, .98), y: clamp((p.y - c.cropPx[1]) / c.cropPx[3], .02, .98) })
  const q = c.polygonPx, s = n(c.seedPx), low = n({ x: (q[2].x + q[3].x) / 2, y: (q[2].y + q[3].y) / 2 }), top = n({ x: (q[0].x + q[1].x) / 2, y: (q[0].y + q[1].y) / 2 }).y
  return [{ add: true, pts: [s] }, { add: true, pts: [{ x: s.x, y: clamp(top + (low.y - top) * .74, s.y, .95) }] }]
}
/** Respaldo sin modelo: diferencia contra el fondo limpio. */
export function difference(r: Raw): Float32Array | null {
  if (!r.clean) return null
  const b = ctx(r.clean, true).getImageData(0, 0, r.w, r.h).data, d = new Float32Array(r.w * r.h)
  for (let i = 0; i < d.length; i++) d[i] = Math.hypot(r.rgba[4 * i] - b[4 * i], r.rgba[4 * i + 1] - b[4 * i + 1], r.rgba[4 * i + 2] - b[4 * i + 2])
  box(d, r.w, r.h, 1); return d.map(v => clamp((v - 20) / 26))
}
/** Sin modelo ni fondo: elipse marcada como dudosa para corregirla con el pincel. */
const ellipse = (r: Raw) => Float32Array.from({ length: r.w * r.h }, (_, i) => clamp((1 - Math.hypot((i % r.w / r.w - .5) / .4, (Math.floor(i / r.w) / r.h - .5) / .42)) * 12))
/** Forma exacta del cuadro de los dedos: queda lista al instante y no ocupa la gráfica. */
export function quadCut(r: Raw, c: Pick<Capture, 'cropPx' | 'polygonPx'>): Cut {
  const o = make(r.w, r.h), g = ctx(o, true), [x, y, w, h] = c.cropPx, q = c.polygonPx, m = { x: q.reduce((a, p) => a + p.x / 4, 0), y: q.reduce((a, p) => a + p.y / 4, 0) }
  // Un borde de 3 % deja fuera las yemas.
  g.beginPath(); q.forEach((p, i) => { const X = (m.x + (p.x - m.x) * .97 - x) / w * r.w, Y = (m.y + (p.y - m.y) * .97 - y) / h * r.h; if (i) g.lineTo(X, Y); else g.moveTo(X, Y) }); g.closePath(); g.fillStyle = '#fff'; g.fill()
  const d = g.getImageData(0, 0, r.w, r.h).data; return { alpha: Float32Array.from({ length: r.w * r.h }, (_, i) => d[4 * i + 3] / 255), origin: 'local', doubt: null, ms: 0 }
}
export type Cut = { alpha: Float32Array; origin: Origin; doubt: string | null; ms: number }
export async function segment(task: Task | null, r: Raw, strokes: Stroke2[]): Promise<Cut> {
  if (task?.ready) {
    const m = await task.call('segment', { imageId: r.id, bitmap: await createImageBitmap(r.image), strokes })
    if (m.w === r.w && m.h === r.h) {
      // Si la segunda semilla tomó el fondo, se repite solo con la retícula.
      if (strokes.length === 2 && judge(m.alpha, r.w, r.h)) { const o = await task.call('segment', { imageId: r.id, bitmap: null, strokes: strokes.slice(0, 1) }); if (!judge(o.alpha, r.w, r.h)) return { alpha: o.alpha, origin: 'local', doubt: null, ms: m.ms + o.ms } }
      return { alpha: m.alpha, origin: 'local', doubt: judge(m.alpha, r.w, r.h), ms: m.ms }
    }
  }
  const d = difference(r); if (d) return { alpha: d, origin: 'local', doubt: judge(d, r.w, r.h), ms: 0 }
  return { alpha: ellipse(r), origin: 'local', doubt: 'No hay modelo de recorte ni fondo limpio. Ajusta la forma con el pincel.', ms: 0 }
}
export const build = (id: string, r: Raw, c: Cut, trust = false): ObjectAssets => { const a = derive(id, { w: r.w, h: r.h, rgba: r.rgba, alpha: c.alpha }, c.origin, { clean: r.clean, tint: r.tint, trust }); a.doubt = trust ? null : c.doubt; return a }
/** Edición manual del alfa con historial propio. */
export class MaskEdit {
  strokes: Stroke2[]; private hist: { alpha: Float32Array; strokes: Stroke2[] }[] = []
  constructor(readonly raw: Raw, public alpha: Float32Array, strokes: Stroke2[]) { this.strokes = strokes }
  private save() { this.hist.push({ alpha: this.alpha.slice(), strokes: this.strokes.slice() }); if (this.hist.length > 24) this.hist.shift() }
  start() { this.save() }
  paint(p: Pt, radius: number, add: boolean) {
    const { w, h } = this.raw, cx = p.x * w, cy = p.y * h, r = radius * w
    for (let y = Math.max(0, cy - r | 0); y < Math.min(h, cy + r + 1); y++) for (let x = Math.max(0, cx - r | 0); x < Math.min(w, cx + r + 1); x++) {
      const k = clamp((1 - Math.hypot(x - cx, y - cy) / r) * 3.2), i = y * w + x; this.alpha[i] = add ? Math.max(this.alpha[i], k) : Math.min(this.alpha[i], 1 - k)
    }
  }
  async point(task: Task | null, p: Pt, add: boolean) {
    if (!task?.ready) { this.save(); this.paint(p, .06, add); return null }
    const strokes = [...this.strokes, { add, pts: [p] }], c = await segment(task, this.raw, strokes)
    this.save(); this.strokes = strokes; this.alpha = c.alpha; return c.doubt
  }
  undo() { const h = this.hist.pop(); if (!h) return false; this.alpha = h.alpha; this.strokes = h.strokes; return true }
  get canUndo() { return this.hist.length > 0 }
}
