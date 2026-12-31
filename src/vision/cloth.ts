const LIN = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2.2)
type V = [number, number, number]
/** `a`: silueta de la ropa (0 a 255). `d`: imagen RGBA del mismo tamaño. `range`: filas, de 0 a 1, donde puede estar la cintura. La cintura es la fila con el cambio de color más claro entre lo de arriba y lo de abajo. */
export function split(a: Uint8Array, d: Uint8ClampedArray | Uint8Array, w: number, h: number, range: [number, number]): { waist: number | null; ref: [number, number]; tone: [V, V] } {
  const row = new Float32Array(h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (a[i] < 150) continue; row[y * 4] += d[i * 4]; row[y * 4 + 1] += d[i * 4 + 1]; row[y * 4 + 2] += d[i * 4 + 2]; row[y * 4 + 3]++ }
  const B = Math.max(3, Math.round(h * .03)), y0 = Math.max(B, Math.round(range[0] * h)), y1 = Math.min(h - B - 1, Math.round(range[1] * h)), need = w * .06 * B; let best = 0, at = -1
  const mean = (p: number, q: number) => { const s = [0, 0, 0, 0]; for (let y = p; y < q; y++) for (let k = 0; k < 4; k++) s[k] += row[y * 4 + k]; return s }
  for (let y = y0; y <= y1; y++) { const p = mean(y - B, y), q = mean(y + 1, y + 1 + B); if (p[3] < need || q[3] < need) continue; const P = [0, 1, 2].map(k => p[k] / p[3]), Q = [0, 1, 2].map(k => q[k] / q[3]), raw = Math.hypot(...P.map((v, k) => v - Q[k])), light = (P[0] + P[1] + P[2] + Q[0] + Q[1] + Q[2]) / 6
    // Con telas oscuras la diferencia de color es chica, así que se mide contra su propio brillo. El borde del polerón además angosta la silueta.
    const e = Math.max(raw, raw / (light + 18) * 100) + Math.max(0, 1 - q[3] / p[3]) * 70; if (e > best) { best = e; at = y } }
  const waist = best > 26 ? (at + .5) / h : null, cut = waist === null ? h : at, bins = [new Uint32Array(64), new Uint32Array(64)], n = [0, 0]
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (a[i] < 200) continue; const k = y < cut ? 0 : 1, l = LIN[d[i * 4]] * .2126 + LIN[d[i * 4 + 1]] * .7152 + LIN[d[i * 4 + 2]] * .0722; bins[k][Math.min(63, Math.sqrt(l) * 64 | 0)]++; n[k]++ }
  const med = (k: number) => { let s = 0; for (let i = 0; i < 64; i++) { s += bins[k][i]; if (s >= n[k] * .55) return ((i + .5) / 64) ** 2 } return .2 }, r0 = n[0] ? med(0) : .2
  const ref: [number, number] = [r0, n[1] > 40 ? med(1) : r0], sum = [[0, 0, 0, 0], [0, 0, 0, 0]]
  // Color base de la tela: el promedio de lo que tiene su luz típica. Los estampados quedan fuera.
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (a[i] < 200) continue; const k = y < cut ? 0 : 1, l = LIN[d[i * 4]] * .2126 + LIN[d[i * 4 + 1]] * .7152 + LIN[d[i * 4 + 2]] * .0722, r = (l + .004) / (ref[k] + .004); if (r > .6 && r < 1.7) { const s = sum[k]; s[0] += d[i * 4]; s[1] += d[i * 4 + 1]; s[2] += d[i * 4 + 2]; s[3]++ } }
  const tone = (k: number): V => { const s = sum[k][3] > 20 ? sum[k] : sum[0]; return s[3] ? [s[0] / s[3] / 255, s[1] / s[3] / 255, s[2] / s[3] / 255] : [.5, .5, .5] }
  return { waist, ref, tone: [tone(0), tone(1)] }
}
/** Lo que se pide mirar, en fracciones de la imagen: `roi` es la persona, y lo demás va dentro de ese recorte. */
export type Look = { roi: [number, number, number, number]; range: [number, number]; anchor: [number, number]; neck: [number, number, number]; /** Columnas por fila, para la misma distancia. */ aspect?: number }
/** `behind`: ropa, también donde una mano la tapa. `lut`: para cada color, cuánto se parece a la ropa, a la piel y al fondo. */
export type Seen = { behind: Uint8Array; lut: Uint8Array; waist: number | null; ref: [number, number]; tone: [V, V]; neck: { x0: number; x1: number; y: number } | null; head: { x: number; y: number; h: number; face: number; off: number } | null }
const B = 16, B3 = B * B * B, bin = (d: ArrayLike<number>, i: number) => ((d[i * 4] >> 4) + (d[i * 4 + 1] >> 4) * B + (d[i * 4 + 2] >> 4) * B * B) * 4
/** Recuerda la ropa entre una mirada y otra. Donde hay piel no hay información nueva, así que se conserva lo que se vio antes ahí. */
export class Dresser {
  private num = new Float32Array(0); private den = new Float32Array(0); private at: [number, number] = [0, 0]; private size = 0; private hist = [new Float32Array(B3), new Float32Array(B3), new Float32Array(B3)]
  /** `c`: confianza de fondo, pelo, piel del cuerpo, piel del rostro, ropa y otros. */
  see(c: ArrayLike<number>[], d: Uint8ClampedArray | Uint8Array, w: number, h: number, look: Look): Seen {
    const n = w * h, chin = look.neck[1] * h, shoes = look.range[1] > 0 ? look.range[1] * h : h, cur = new Uint8Array(n), skin = new Float32Array(n), size = look.roi[2] - look.roi[0], dx = Math.round((look.anchor[0] - this.at[0]) * w), dy = Math.round((look.anchor[1] - this.at[1]) * h)
    const keep = this.num.length === n && Math.abs(size / this.size - 1) < .2 && Math.hypot(dx, dy) < w * .3; this.at = [...look.anchor]; this.size = size
    const N = new Float32Array(n), D = new Float32Array(n), out = new Uint8Array(n)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; cur[i] = 255 * Math.min(1, c[4][i] + (y > chin && y < shoes ? c[5][i] * .8 : 0)); skin[i] = c[2][i] + c[3][i] }
    core(cur, skin, w, h, look); const lut = this.colors(c, cur, skin, d, n); fill(cur, skin, lut, d, w, h, chin)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, k = cur[i] / 255, s = skin[i], X = x - dx, Y = y - dy, j = keep && X >= 0 && Y >= 0 && X < w && Y < h ? Y * w + X : -1, see = 1 - Math.min(1, s * 1.15)
      N[i] = (j < 0 ? 0 : this.num[j] * .7) + k * see; D[i] = (j < 0 ? 0 : this.den[j] * .7) + see
      const mem = D[i] > .28 ? N[i] / D[i] : k, like = Math.max(0, Math.min(1, (lut[bin(d, i)] - 110) / 70)), a = s > .35 ? mem : Math.max(k * .8 + mem * .2, mem * like); out[i] = 255 * solid(a)
    }
    // Donde la piel tapa, los valores conservan su peso para no olvidar lo que hay detrás de una mano quieta.
    if (keep) for (let i = 0; i < n; i++) if (skin[i] > .6 && D[i] < .5 && D[i] > .28) { const g = .5 / D[i]; N[i] *= g; D[i] *= g }
    this.num = N; this.den = D
    return { behind: out, lut, ...split(cur, d, w, h, look.range), neck: collar(cur, skin, w, h, look.neck), head: skull(c, w, h) }
  }
  private colors(c: ArrayLike<number>[], cur: Uint8Array, skin: Float32Array, d: ArrayLike<number>, n: number) {
    const H = this.hist; for (const q of H) for (let i = 0; i < B3; i++) q[i] *= .6
    for (let i = 0; i < n; i++) { const k = cur[i] > 190 ? 0 : skin[i] > .75 ? 1 : c[0][i] > .75 ? 2 : -1; if (k >= 0) H[k][(d[i * 4] >> 4) + (d[i * 4 + 1] >> 4) * B + (d[i * 4 + 2] >> 4) * B * B]++ }
    const P = H.map(q => { const o = new Float32Array(B3); let s = 0; for (let i = 0; i < B3; i++) { s += q[i]; if (!q[i]) continue; const x = i % B, y = (i / B | 0) % B, z = i / B / B | 0; for (let e = -1; e <= 1; e++) for (let f = -1; f <= 1; f++) for (let g = -1; g <= 1; g++) { const X = x + e, Y = y + f, Z = z + g; if (X >= 0 && Y >= 0 && Z >= 0 && X < B && Y < B && Z < B) o[X + Y * B + Z * B * B] += q[i] / (1 + 2 * (Math.abs(e) + Math.abs(f) + Math.abs(g))) } } if (s) for (let i = 0; i < B3; i++) o[i] /= s; return o })
    const lut = new Uint8Array(B3 * 4); for (let i = 0; i < B3; i++) { const [a, s, b] = [P[0][i], P[1][i], P[2][i]]; lut[i * 4] = 255 * a / (a + s + b * .7 + 2e-5); lut[i * 4 + 1] = 255 * s / (s + a + 2e-5); lut[i * 4 + 2] = 255 * b / (b + a + s + 2e-5); lut[i * 4 + 3] = 255 } return lut
  }
}
/** La duda del modelo no es transparencia: un punto es ropa o no lo es, y solo el borde se suaviza. */
export const solid = (a: number) => { const k = Math.max(0, Math.min(1, (a - .3) / .25)); return k * k * (3 - 2 * k) }
/** El modelo deja huecos en telas lisas u oscuras. Se rellenan los que están rodeados de ropa y tienen su mismo color. */
export function fill(a: Uint8Array, skin: Float32Array, lut: Uint8Array, d: ArrayLike<number>, w: number, h: number, chin: number) {
  const up = new Uint8Array(w), y0 = Math.max(0, Math.round(chin))
  for (let y = y0; y < h; y++) {
    let l = w, r = -1; for (let x = 0; x < w; x++) if (a[y * w + x] > 150) { if (x < l) l = x; r = x }
    for (let x = 0; x < w; x++) { const i = y * w + x; if (a[i] > 150) { up[x] = 1; continue } const L = l < x, R = r > x; if (skin[i] > .3 || !(L && R || up[x] && (L || R))) continue; const q = bin(d, i), k = lut[q]; if (k > 130 && lut[q + 1] < 110) { a[i] = Math.max(a[i], Math.min(255, (k - 130) * 4)); if (a[i] > 150) up[x] = 1 } }
  }
}
/** El centro del torso, entre el cuello y la cadera, es ropa aunque el modelo dude: pasa con telas oscuras contra una pared oscura. Solo si más arriba ya se vio ropa en esa columna. */
export function core(a: Uint8Array, skin: Float32Array, w: number, h: number, look: Look) {
  const y0 = look.neck[1] * h, cm = (look.neck[2] - look.neck[1]) * h / 14.5, y1 = Math.min(h, y0 + 42 * cm), r = 12 * cm * (look.aspect ?? 1), cx = look.anchor[0] * w; if (cm <= 0) return
  for (let x = Math.max(0, Math.round(cx - r)); x < Math.min(w, cx + r); x++) { let seen = 0; for (let y = Math.max(0, Math.round(y0)); y < y1; y++) { const i = y * w + x; if (a[i] > 150) seen++; else if (seen > 5 * cm && skin[i] < .3) a[i] = 200 } }
}
/** Cuello: su ancho y la altura a la que entra en la ropa. `at`: columna central, y filas entre las que buscar. */
export function collar(cloth: Uint8Array, skin: Float32Array, w: number, h: number, [u, v0, v1]: [number, number, number]) {
  const cx = Math.round(u * w), W: [number, number][] = []; if (cx < 2 || cx >= w - 2) return null
  for (let y = Math.max(0, Math.round(v0 * h)); y < Math.min(h, v1 * h); y++) {
    let a = -1; for (const o of [0, -2, 2, -4, 4]) if (skin[y * w + cx + o] > .5) { a = cx + o; break } if (a < 0) return null
    let l = a, r = a; while (l > 0 && skin[y * w + l - 1] > .5) l--; while (r < w - 1 && skin[y * w + r + 1] > .5) r++
    const side = (x: number, s: number) => { let k = 0; for (let j = 1; j <= 4; j++) { const q = x + s * j; if (q >= 0 && q < w) k = Math.max(k, cloth[y * w + q]) } return k > 128 }
    if (side(l, -1) && side(r, 1) && W.length > 1) { const q = W.slice(-4), x0 = q.reduce((s, p) => s + p[0], 0) / q.length, x1 = q.reduce((s, p) => s + p[1], 0) / q.length; return { x0: x0 / w, x1: (x1 + 1) / w, y: y / h } } W.push([l, r])
  }
  return null
}
/** Cabeza según pelo y rostro: sirve cuando la cara no se ve. `face`: qué parte es cara. `off`: hacia qué lado mira. */
export function skull(c: ArrayLike<number>[], w: number, h: number) {
  let s = 0, f = 0, X = 0, Y = 0, F = 0, Y2 = 0, X2 = 0
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const i = y * w + x, a = c[3][i], k = a + c[1][i]; if (k < .5) continue; s += k; f += a; X += x * k; Y += y * k; F += x * a; X2 += x * x * k; Y2 += y * y * k }
  if (s < 25) return null; X /= s; Y /= s; const sx = Math.sqrt(Math.max(1, X2 / s - X * X)), sy = Math.sqrt(Math.max(1, Y2 / s - Y * Y)); return { x: (X + .5) / w, y: (Y + .5) / h, h: 4 * sy / h, face: f / s, off: f > s * .04 ? (F / f - X) / (2 * sx) : 0 }
}
