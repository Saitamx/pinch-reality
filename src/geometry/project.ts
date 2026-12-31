import type { Pt } from '../types.ts'
/** Única proyección fuente ↔ composición. La usan recorte, guías, manos y puntero. */
export type Rot = 0 | 90 | 180 | 270
export type View = {
  rawW: number; rawH: number; rot: Rot; mirror: boolean
  outW: number; outH: number
  /** Centro del recorte `cover`, 0…1. 0,5 centra. */
  fx: number; fy: number
}
export const orientedSize = (v: View): [number, number] => v.rot % 180 ? [v.rawH, v.rawW] : [v.rawW, v.rawH]
export function cover(v: View) {
  const [w, h] = orientedSize(v), s = Math.max(v.outW / w, v.outH / h)
  return { s, ox: (v.outW - s * w) * v.fx, oy: (v.outH - s * h) * v.fy }
}
/** Píxel de la fuente orientada → composición. */
export function project(v: View, p: Pt): Pt {
  const { s, ox, oy } = cover(v), u = s * p.x + ox
  return { x: v.mirror ? v.outW - u : u, y: s * p.y + oy }
}
export function unproject(v: View, q: Pt): Pt {
  const { s, ox, oy } = cover(v), u = v.mirror ? v.outW - q.x : q.x
  return { x: (u - ox) / s, y: (q.y - oy) / s }
}
/** Parte de la fuente orientada que se ve en la composición, con margen a los lados: [x, y, ancho, alto]. Mirar solo ahí duplica el tamaño del rostro y las manos en una cámara horizontal. */
export function visible(v: View, pad = .12): [number, number, number, number] {
  const [w, h] = orientedSize(v), { s, ox, oy } = cover(v), vw = v.outW / s, vh = v.outH / s, m = Math.max(vw, vh) * pad
  const x0 = Math.max(0, Math.floor(-ox / s - m)), y0 = Math.max(0, Math.floor(-oy / s - m)), x1 = Math.min(w, Math.ceil(-ox / s + vw + m)), y1 = Math.min(h, Math.ceil(-oy / s + vh + m))
  return [x0, y0, x1 - x0, y1 - y0]
}
/** Archivo crudo → fuente orientada (giro horario). */
export function orient(v: View, p: Pt): Pt {
  if (v.rot === 90) return { x: v.rawH - p.y, y: p.x }
  if (v.rot === 180) return { x: v.rawW - p.x, y: v.rawH - p.y }
  if (v.rot === 270) return { x: p.y, y: v.rawW - p.x }
  return { ...p }
}
export function unorient(v: View, p: Pt): Pt {
  if (v.rot === 90) return { x: p.y, y: v.rawH - p.x }
  if (v.rot === 180) return { x: v.rawW - p.x, y: v.rawH - p.y }
  if (v.rot === 270) return { x: v.rawW - p.y, y: p.x }
  return { ...p }
}
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
/** Dibuja el fotograma crudo ya orientado en (0,0) de la fuente orientada. */
export function drawOriented(c: Ctx, img: CanvasImageSource, v: View) {
  c.save()
  if (v.rot === 90) c.transform(0, 1, -1, 0, v.rawH, 0)
  else if (v.rot === 180) c.transform(-1, 0, 0, -1, v.rawW, v.rawH)
  else if (v.rot === 270) c.transform(0, -1, 1, 0, 0, v.rawW)
  c.drawImage(img, 0, 0, v.rawW, v.rawH)
  c.restore()
}
export function drawCover(c: Ctx, img: CanvasImageSource, v: View) {
  const { s, ox, oy } = cover(v)
  c.save()
  if (v.mirror) c.transform(-1, 0, 0, 1, v.outW, 0)
  c.transform(s, 0, 0, s, ox, oy)
  drawOriented(c, img, v)
  c.restore()
}
/** Puntero CSS → composición, descontando las bandas de `object-fit: contain`. */
export function pointerToComp(r: { left: number; top: number; width: number; height: number }, cx: number, cy: number, w: number, h: number): Pt {
  const k = Math.min(r.width / w, r.height / h)
  return { x: (cx - r.left - (r.width - w * k) / 2) / k, y: (cy - r.top - (r.height - h * k) / 2) / k }
}
