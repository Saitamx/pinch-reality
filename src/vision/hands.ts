import type { Hand, Pt } from '../types.ts'
import { clamp, dist } from '../geometry/quad.ts'
import { palm } from '../scene/gestures.ts'
const FINGERS = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [0, 9, 10, 11, 12], [0, 13, 14, 15, 16], [0, 17, 18, 19, 20], [5, 9, 13, 17]]
const seg = (p: Pt, a: Pt, b: Pt) => { const dx = b.x - a.x, dy = b.y - a.y, k = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)); return Math.hypot(p.x - a.x - dx * k, p.y - a.y - dy * k) }
/** Quita del recorte las manos que forman el cuadro y los restos sueltos que queden. `hands` viene en píxeles del recorte. Devuelve la parte borrada, 0…1. */
export function withoutHands(alpha: Float32Array, w: number, h: number, hands: Hand[], seed: Pt): number {
  let sum = 0, gone = 0; for (const a of alpha) sum += a
  for (const hand of hands) {
    const r = Math.max(4, palm(hand) * .27), soft = r * .25
    for (const f of FINGERS) for (let i = 1; i < f.length; i++) {
      const a = hand[f[i - 1]], tip = i === f.length - 1 && f[0] === 0, b0 = hand[f[i]], L = dist(a, b0) || 1, b = tip ? { x: b0.x + (b0.x - a.x) / L * r * .5, y: b0.y + (b0.y - a.y) / L * r * .5 } : b0, m = r + soft // la yema sigue un poco más allá del último punto
      for (let y = Math.max(0, Math.floor(Math.min(a.y, b.y) - m)); y <= Math.min(h - 1, Math.max(a.y, b.y) + m); y++) for (let x = Math.max(0, Math.floor(Math.min(a.x, b.x) - m)); x <= Math.min(w - 1, Math.max(a.x, b.x) + m); x++) {
        const j = y * w + x; if (!alpha[j]) continue; const k = clamp((seg({ x, y }, a, b) - r) / soft); if (k < 1) { const v = Math.min(alpha[j], k); gone += alpha[j] - v; alpha[j] = v }
      }
    }
  }
  if (!gone) return 0
  // Al borrar los dedos pueden quedar astillas: se conserva la pieza de la semilla y las de tamaño comparable.
  const id = new Int32Array(w * h), size = [0], q = new Int32Array(w * h)
  for (let s = 0; s < id.length; s++) if (alpha[s] > .15 && !id[s]) {
    const n = size.length; let a = 0, b = 0; q[b++] = s; id[s] = n
    while (a < b) { const i = q[a++], x = i % w; for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < id.length && !id[j] && alpha[j] > .15) { id[j] = n; q[b++] = j } } size.push(b)
  }
  const own = id[clamp(Math.round(seed.y), 0, h - 1) * w + clamp(Math.round(seed.x), 0, w - 1)], big = Math.max(...size)
  for (let i = 0; i < id.length; i++) if (id[i] && id[i] !== own && size[id[i]] < big * .12 || !id[i]) { gone += alpha[i]; alpha[i] = 0 }
  return sum ? gone / sum : 0
}
