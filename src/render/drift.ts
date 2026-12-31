import { W } from '../types.ts'
import { ctx, make, type Ctx } from './canvas.ts'
const GW = 90, GH = 160, Q = W / GW
type Snap = { t: number; g: Uint8Array; x: number; y: number }
/** Cuánto se movió el cuerpo entre un fotograma y otro, comparando la imagen. Sostiene la ropa cuando la cara no se ve y la silueta llega solo unas veces por segundo. */
export class Drift {
  private c = ctx(make(GW, GH), true); private s: Snap[] = []; private key: (Snap & { cx: number; cy: number }) | null = null
  reset() { this.s = []; this.key = null }
  /** Agrega el fotograma `t`. (`x`, `y`): centro del cuerpo; `r`: medio ancho, en la composición. */
  push(t: number, src: Ctx['canvas'], x: number, y: number, r: number) {
    const p = this.s.at(-1); if (p && t === p.t) return; if (p && (t < p.t || t - p.t > .4)) this.reset()
    this.c.drawImage(src, 0, 0, GW, GH); const d = this.c.getImageData(0, 0, GW, GH).data, g = new Uint8Array(GW * GH); for (let i = 0; i < g.length; i++) g[i] = (d[i * 4] * 77 + d[i * 4 + 1] * 150 + d[i * 4 + 2] * 29) >> 8
    // Se compara con un fotograma de referencia, no con el anterior: así los movimientos lentos no se pierden.
    const k = this.key, m = k ? shift(k.g, g, GW, GH, k.cx / Q, k.cy / Q, Math.max(5, r / Q)) : [0, 0], n = { t, g, x: (k?.x ?? 0) + m[0] * Q, y: (k?.y ?? 0) + m[1] * Q }; this.s.push(n); if (this.s.length > 45) this.s.shift()
    if (!k || Math.hypot(m[0], m[1]) > 3.5 || t - k.t > .7) this.key = { ...n, cx: x, cy: y }
  }
  /** Desplazamiento desde `a` hasta el último fotograma. */
  since(a: number): [number, number] | null { const S = this.s, z = S.at(-1); if (!z || a < S[0].t - .05) return null; let i = 0; while (i < S.length - 1 && S[i].t < a - .002) i++; return [z.x - S[i].x, z.y - S[i].y] }
}
/** Desplazamiento del trozo centrado en (x, y) entre dos imágenes grises, con fracción de celda. */
export function shift(a: Uint8Array, b: Uint8Array, w: number, h: number, x: number, y: number, r: number, R = 7): [number, number] {
  const x0 = Math.max(R, Math.round(x - r)), x1 = Math.min(w - R - 1, Math.round(x + r)), y0 = Math.max(R, Math.round(y - r * 1.3)), y1 = Math.min(h - R - 1, Math.round(y + r * 1.3)); if (x1 - x0 < 4 || y1 - y0 < 4) return [0, 0]
  const sx = Math.max(1, (x1 - x0) / 24 | 0), sy = Math.max(1, (y1 - y0) / 30 | 0), N = R * 2 + 1, e = new Float32Array(N * N); let bi = 0, n = 0
  for (let j = y0; j <= y1; j += sy) for (let i = x0; i <= x1; i += sx) n++
  for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) { let s = 0; for (let j = y0; j <= y1; j += sy) for (let i = x0; i <= x1; i += sx) s += Math.abs(a[j * w + i] - b[(j + v) * w + i + u]); const k = (v + R) * N + u + R; e[k] = s / n + .04 * Math.hypot(u, v); if (e[k] < e[bi]) bi = k }
  const still = R * N + R; if (e[still] - e[bi] < .12) return [0, 0]
  const u = bi % N, v = bi / N | 0, sub = (l: number, c: number, q: number) => { const k = l - 2 * c + q; return k > 1e-4 ? Math.max(-.5, Math.min(.5, .5 * (l - q) / k)) : 0 }
  return [u - R + (u > 0 && u < N - 1 ? sub(e[bi - 1], e[bi], e[bi + 1]) : 0), v - R + (v > 0 && v < N - 1 ? sub(e[bi - N], e[bi], e[bi + N]) : 0)]
}
