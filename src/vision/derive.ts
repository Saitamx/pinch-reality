import type { Origin, Pt } from '../types.ts'
import type { Bmp, ObjectAssets, Tint } from '../scene/take.ts'
import { ctx, make } from '../render/canvas.ts'
import { clamp } from '../geometry/quad.ts'
/** Desenfoque de caja separable, en sitio. */
export function box(a: Float32Array, w: number, h: number, r: number, pass = 1) {
  const t = new Float32Array(a.length), k = 1 / (2 * r + 1)
  for (let n = 0; n < pass; n++) {
    for (let y = 0; y < h; y++) {
      let s = 0; const o = y * w
      for (let i = -r; i <= r; i++) s += a[o + clamp(i, 0, w - 1)]
      for (let x = 0; x < w; x++) { t[o + x] = s * k; s += a[o + Math.min(w - 1, x + r + 1)] - a[o + Math.max(0, x - r)] }
    }
    for (let x = 0; x < w; x++) {
      let s = 0
      for (let i = -r; i <= r; i++) s += t[clamp(i, 0, h - 1) * w + x]
      for (let y = 0; y < h; y++) { a[y * w + x] = s * k; s += t[Math.min(h - 1, y + r + 1) * w + x] - t[Math.max(0, y - r) * w + x] }
    }
  }
  return a
}
/** La confianza del modelo no es opacidad: dentro del objeto puede dudar y aun así ser macizo. Separa dentro y fuera con un umbral propio de cada máscara. */
export function solidify(a: Float32Array): Float32Array {
  const H = new Uint32Array(100); let n = 0; for (const v of a) if (v > .15) { H[Math.min(99, v * 100 | 0)]++; n++ }
  let k = 99, s = 0; while (k > 15 && (s += H[k]) < n * .2) k--
  const c = clamp(k / 100 * .5, .22, .5), e = .1; return a.map(v => { const u = clamp((v - c + e) / (2 * e)); return u * u * (3 - 2 * u) })
}
/** Filtro guiado: ajusta el alfa a los bordes reales de la imagen. */
export function guided(I: Float32Array, p: Float32Array, w: number, h: number, r: number, eps: number) {
  const mul = (a: Float32Array, b: Float32Array) => a.map((v, i) => v * b[i])
  const mI = box(I.slice(), w, h, r), mp = box(p.slice(), w, h, r), cII = box(mul(I, I), w, h, r), cIp = box(mul(I, p), w, h, r)
  const a = new Float32Array(I.length), b = new Float32Array(I.length)
  for (let i = 0; i < a.length; i++) { a[i] = (cIp[i] - mI[i] * mp[i]) / (cII[i] - mI[i] * mI[i] + eps); b[i] = mp[i] - a[i] * mI[i] }
  box(a, w, h, r); box(b, w, h, r)
  return a.map((v, i) => clamp(v * I[i] + b[i]))
}
export function luma(d: Uint8ClampedArray) {
  const o = new Float32Array(d.length / 4)
  for (let i = 0; i < o.length; i++) o[i] = (d[4 * i] * .299 + d[4 * i + 1] * .587 + d[4 * i + 2] * .114) / 255
  return o
}
/** Motivo de revisión, o `null` si la máscara parece razonable. */
export function judge(a: Float32Array, w: number, h: number): string | null {
  let n = 0; const e = [0, 0, 0, 0]
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (a[y * w + x] > .5) {
    n++; if (y < 2) e[0]++; if (x > w - 3) e[1]++; if (y > h - 3) e[2]++; if (x < 2) e[3]++
  }
  const f = n / (w * h), sides = [e[0] / w, e[1] / h, e[2] / w, e[3] / h].filter(v => v > .12).length
  if (f < .02) return 'La selección quedó casi vacía. Marca un punto sobre el objeto.'
  if (f > .86) return 'La selección ocupa casi todo el recorte. Quizá tomó el fondo.'
  if (sides >= 2) return 'La selección toca varios bordes del recorte. Revisa que no haya tomado el fondo.'
  return null
}
/** Reemplaza el color contaminado del borde por el del interior más cercano. */
function decontaminate(d: Uint8ClampedArray, a: Float32Array, w: number, h: number) {
  const s = a.map(v => v > .96 ? 1 : 0), ch = [0, 1, 2].map(k => { const o = new Float32Array(a.length); for (let i = 0; i < o.length; i++) o[i] = s[i] * d[4 * i + k]; return box(o, w, h, 3, 2) })
  const m = box(Float32Array.from(s), w, h, 3, 2)
  for (let i = 0; i < a.length; i++) if (a[i] > 0 && a[i] <= .96 && m[i] > .02) for (let k = 0; k < 3; k++) d[4 * i + k] = ch[k][i] / m[i]
}
/** Cuatro colores representativos mediante histograma reducido. */
export function palette(d: Uint8ClampedArray, a: ArrayLike<number>, bins = 4): string[] {
  const H = new Map<number, number[]>()
  for (let i = 0; i < a.length; i += 3) if (a[i] > .6) {
    const [r, g, b] = [d[4 * i], d[4 * i + 1], d[4 * i + 2]], k = (r >> 5) << 6 | (g >> 5) << 3 | b >> 5
    const e = H.get(k) ?? [0, 0, 0, 0]; e[0] += r; e[1] += g; e[2] += b; e[3]++; H.set(k, e)
  }
  const all = [...H.values()].sort((p, q) => q[3] - p[3]).map(e => [e[0] / e[3], e[1] / e[3], e[2] / e[3], e[3]])
  const out: number[][] = []
  for (const min of [70, 38, 14, 0]) for (const c of all) if (out.length < bins && out.every(o => o !== c && Math.hypot(o[0] - c[0], o[1] - c[1], o[2] - c[2]) > min)) out.push(c)
  while (out.length < bins) out.push([120, 130, 125, 1])
  return out.sort((p, q) => p[0] + p[1] + p[2] - q[0] - q[1] - q[2]).map(c => '#' + c.slice(0, 3).map(v => Math.round(v).toString(16).padStart(2, '0')).join(''))
}
export type RawObject = { w: number; h: number; rgba: Uint8ClampedArray; alpha: Float32Array }
/** De píxeles y alfa a las cinco representaciones del objeto. */
export function derive(id: string, o: RawObject, maskOrigin: Origin, extra: { clean?: Bmp | null; keepColor?: boolean; trust?: boolean; tint?: Tint } = {}): ObjectAssets {
  const { w, h, alpha } = o, d = new Uint8ClampedArray(o.rgba), L = luma(d), N = w * h
  if (!extra.keepColor) decontaminate(d, alpha, w, h)
  const mk = (f: (i: number, p: Uint8ClampedArray) => void) => { const c = make(w, h), g = ctx(c), im = g.createImageData(w, h); for (let i = 0; i < N; i++) f(i, im.data); g.putImageData(im, 0, 0); return c }
  const orig = mk((i, p) => { p[4 * i] = d[4 * i]; p[4 * i + 1] = d[4 * i + 1]; p[4 * i + 2] = d[4 * i + 2]; p[4 * i + 3] = alpha[i] * 255 })
  const mask = mk((i, p) => { p[4 * i] = 237; p[4 * i + 1] = 245; p[4 * i + 2] = 233; p[4 * i + 3] = alpha[i] * 255 })
  // Sobel sobre luminancia y sobre el alfa, limitado a la máscara.
  const s = box(L.slice(), w, h, 1), sob = (a: Float32Array, i: number) => {
    const x = i % w; if (x < 1 || x > w - 2 || i < w || i >= N - w) return 0
    const gx = a[i - w + 1] + 2 * a[i + 1] + a[i + w + 1] - a[i - w - 1] - 2 * a[i - 1] - a[i + w - 1]
    const gy = a[i + w - 1] + 2 * a[i + w] + a[i + w + 1] - a[i - w - 1] - 2 * a[i - w] - a[i - w + 1]
    return Math.hypot(gx, gy)
  }
  const E = new Float32Array(N); let sum = 0, cnt = 0
  for (let i = 0; i < N; i++) if (alpha[i] > .3) { const e = sob(s, i) * alpha[i]; E[i] = e; sum += e; cnt++ }
  const gain = .42 / Math.max(.02, sum / Math.max(1, cnt)) 
  for (let i = 0; i < N; i++) E[i] = clamp(Math.max(clamp(E[i] * gain - .22), sob(alpha, i) * .55))
  const line = mk((i, p) => { p[4 * i] = 255; p[4 * i + 1] = 145; p[4 * i + 2] = 97; p[4 * i + 3] = E[i] * 255 })
  const hgt = box(alpha.slice(), w, h, Math.max(3, Math.round(w / 40)), 2)
  const aux = mk((i, p) => { p[4 * i] = E[i] * 255; p[4 * i + 1] = hgt[i] * 255; p[4 * i + 3] = 255 })
  let x0 = w, y0 = h, x1 = 0, y1 = 0
  const R = 64, rows: [number, number][] = Array.from({ length: R }, () => [1, 0])
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (alpha[y * w + x] > .4) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y
    const r = rows[Math.floor(y / h * R)]; r[0] = Math.min(r[0], x / w); r[1] = Math.max(r[1], (x + 1) / w)
  }
  if (x1 < x0) { x0 = y0 = 0; x1 = w - 1; y1 = h - 1 }
  // Punto de apoyo: centro de la franja inferior del alfa.
  let bx = 0, bn = 0
  for (let y = Math.max(0, y1 - Math.round(h * .03)); y <= y1; y++) for (let x = 0; x < w; x++) if (alpha[y * w + x] > .5) { bx += x; bn++ }
  const base: Pt = { x: (bn ? bx / bn : (x0 + x1) / 2) / w, y: (y1 + 1) / h }
  let patch: Bmp | undefined
  if (extra.clean) {
    const a = box(alpha.map(v => v > .04 ? 1 : 0), w, h, Math.max(4, Math.round(w / 48)), 2)
    patch = make(w, h); const g = ctx(patch); g.drawImage(extra.clean, 0, 0, w, h)
    const im = g.getImageData(0, 0, w, h); for (let i = 0; i < N; i++) im.data[4 * i + 3] = clamp(a[i] * 3) * 255; g.putImageData(im, 0, 0)
  }
  return { id, w, h, orig, mask, line, aux, palette: palette(d, alpha), bounds: [x0 / w, y0 / h, (x1 + 1) / w, (y1 + 1) / h], rows, base, doubt: extra.trust ? null : judge(alpha, w, h), maskOrigin, patch, tint: extra.tint ?? { warm: [1, .62, .38], cool: [.36, .86, .9] } }
}
/** Zona luminosa reducida y suavizada. Se dibuja ampliada como resplandor. */
export function bloomOf(src: Bmp): Bmp {
  const w = Math.max(16, src.width >> 3), h = Math.max(16, src.height >> 3), c = make(w, h), g = ctx(c, true)
  g.drawImage(src, 0, 0, w, h)
  const im = g.getImageData(0, 0, w, h), d = im.data, ch = [0, 1, 2].map(() => new Float32Array(w * h))
  for (let i = 0; i < w * h; i++) {
    const a = d[4 * i + 3] / 255, m = Math.max(d[4 * i], d[4 * i + 1], d[4 * i + 2]) / 255, sat = m - Math.min(d[4 * i], d[4 * i + 1], d[4 * i + 2]) / 255
    const k = a * clamp((m - .5) * 2) * (.3 + sat); for (let q = 0; q < 3; q++) ch[q][i] = d[4 * i + q] * k
  }
  ch.forEach(a => box(a, w, h, 2, 2))
  for (let i = 0; i < w * h; i++) { const m = Math.max(ch[0][i], ch[1][i], ch[2][i], 1); for (let q = 0; q < 3; q++) d[4 * i + q] = ch[q][i] / m * 255; d[4 * i + 3] = Math.min(255, m * 1.6) }
  g.putImageData(im, 0, 0); return c
}
/** Ajusta una imagen de estilo a la caja alfa y al punto de apoyo del recorte. */
export function fitStyled(img: CanvasImageSource & { width: number; height: number }, a: ObjectAssets, adj = { s: 1, dx: 0, dy: 0, r: 0 }): Bmp {
  const k = Math.min(1, 768 / Math.max(img.width, img.height)), t = make(img.width * k, img.height * k), tg = ctx(t, true)
  tg.drawImage(img, 0, 0, t.width, t.height)
  const d = tg.getImageData(0, 0, t.width, t.height).data
  let x0 = t.width, y0 = t.height, x1 = -1, y1 = -1, bx = 0, bn = 0
  for (let y = 0; y < t.height; y++) for (let x = 0; x < t.width; x++) if (d[4 * (y * t.width + x) + 3] > 100) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  if (x1 < 0) throw new Error('La imagen no tiene contenido visible.')
  for (let y = Math.max(y0, y1 - Math.round(t.height * .03)); y <= y1; y++) for (let x = x0; x <= x1; x++) if (d[4 * (y * t.width + x) + 3] > 127) { bx += x; bn++ }
  const baseX = (bn ? bx / bn : (x0 + x1) / 2) / k, baseY = (y1 + 1) / k
  const s = (a.bounds[3] - a.bounds[1]) * a.h / ((y1 + 1 - y0) / k) * adj.s
  const o = make(a.w, a.h), g = ctx(o)
  g.translate(a.base.x * a.w + adj.dx * a.w, a.base.y * a.h + adj.dy * a.h); g.rotate(adj.r); g.scale(s, s)
  g.imageSmoothingQuality = 'high'; g.drawImage(img, -baseX, -baseY, img.width, img.height)
  return o
}
/** Fracción de esquinas realmente transparentes. Detecta PNG sin alfa. */
export function hasRealAlpha(img: CanvasImageSource) {
  const c = make(64, 64), g = ctx(c, true); g.drawImage(img, 0, 0, 64, 64)
  const d = g.getImageData(0, 0, 64, 64).data; let clear = 0, solid = 0
  for (let i = 3; i < d.length; i += 4) { if (d[i] < 10) clear++; if (d[i] > 240) solid++ }
  return clear > 64 * 64 * .08 && solid > 40
}
/** Color dominante de la habitación a izquierda y derecha, para teñir el metal. */
export function roomTint(frame: CanvasImageSource, mirror: boolean): Tint {
  const c = make(8, 8), g = ctx(c, true); g.drawImage(frame, 0, 0, 8, 8)
  const d = g.getImageData(0, 0, 8, 8).data, avg = (x0: number, to: number[]) => {
    const s = [0, 0, 0]; for (let y = 1; y < 5; y++) for (let x = x0; x < x0 + 2; x++) for (let q = 0; q < 3; q++) s[q] += d[4 * (y * 8 + x) + q]
    const m = Math.max(...s, 1); return s.map((v, i) => (v / m + to[i]) / 2)
  }
  const [l, r] = mirror ? [6, 0] : [0, 6]
  return { warm: avg(l, [1, .62, .38]), cool: avg(r, [.36, .86, .9]) }
}
