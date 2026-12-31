import { ctx, make } from '../render/canvas.ts'
import type { Bmp } from '../scene/take.ts'
/** Mediana de tres canales. Descarta el ruido de la cámara y lo que solo pasó por algunos fotogramas. */
export function median(src: Uint8ClampedArray[], out: Uint8ClampedArray, from: number, to: number) {
  const n = src.length, b = new Uint8Array(n), m = n >> 1
  for (let i = from; i < to; i++) {
    if ((i & 3) === 3) { out[i] = 255; continue }
    for (let k = 0; k < n; k++) { const v = src[k][i]; let j = k - 1; while (j >= 0 && b[j] > v) { b[j + 1] = b[j]; j-- } b[j + 1] = v }
    out[i] = b[m]
  }
}
/** Fondo vacío a partir de varios fotogramas, por tramos para no congelar la imagen. */
export async function plateFrom(frames: Bmp[]): Promise<Bmp> {
  const w = frames[0].width, h = frames[0].height, c = make(w, h), g = ctx(c, true), im = g.createImageData(w, h), src = frames.map(f => { const o = make(w, h), q = ctx(o, true); q.drawImage(f, 0, 0); return q.getImageData(0, 0, w, h).data })
  for (let y = 0; y < h; y += 48) { median(src, im.data, y * w * 4, Math.min(h, y + 48) * w * 4); await new Promise(r => setTimeout(r)) }
  g.putImageData(im, 0, 0); return c
}
/** Ganancia por canal para igualar el fondo guardado con la luz de ahora. Las zonas de fondo comparten una misma razón y forman un pico;
 *  la persona da razones dispersas y no lo mueve. Sin un pico claro no se corrige. `off` es la diferencia del cuarto de la imagen que
 *  mejor calza: si es alta, la cámara se movió. */
export function matchLight(live: Uint8ClampedArray, plate: Uint8ClampedArray): { gain: [number, number, number] | null; off: number } {
  const gs = [0, 1, 2].map(k => {
    const H = new Float32Array(120); let n = 0
    for (let i = k; i < live.length; i += 4) { const a = live[i], b = plate[i]; if (b < 28 || b > 248 || a < 14 || a > 248) continue; n++; const u = (a / b - .4) / .01; if (u >= 0 && u < 120) H[u | 0]++ }
    let best = 0, at = 0; for (let j = 3; j < 117; j++) { let s = 0; for (let d = -3; d <= 3; d++) s += H[j + d]; if (s > best) { best = s; at = j } }
    if (n < 60 || best < n * .22) return null
    let s = 0, w = 0; for (let d = -3; d <= 3; d++) { s += H[at + d] * (at + d + .5); w += H[at + d] } return Math.min(1.4, Math.max(.7, .4 + s / w * .01))
  })
  const gain = gs.every(g => g !== null) ? gs as [number, number, number] : null, g = gain ?? [1, 1, 1], q = (v: number) => Math.min(255, v)
  const d: number[] = []; for (let i = 0; i < live.length; i += 4) d.push(Math.abs(live[i] - q(plate[i] * g[0])) + Math.abs(live[i + 1] - q(plate[i + 1] * g[1])) + Math.abs(live[i + 2] - q(plate[i + 2] * g[2]))); d.sort((a, b) => a - b)
  return { gain, off: d[d.length >> 2] / 3 }
}
