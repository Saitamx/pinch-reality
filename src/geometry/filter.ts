import { W } from '../types.ts'
import type { Hand } from '../types.ts'
/** One Euro. Suaviza en reposo y casi no retrasa al mover. Tiempo en segundos. */
class OneEuro {
  private x = NaN; private dx = 0; private t = 0
  constructor(private min: number, private beta: number) {}
  next(v: number, t: number) {
    const dt = t - this.t; this.t = t
    if (Number.isNaN(this.x) || dt <= 0 || dt > .5) { this.x = v; this.dx = 0; return v }
    const a = (fc: number) => { const r = 2 * Math.PI * fc * dt; return r / (r + 1) }
    this.dx += a(1) * ((v - this.x) / dt - this.dx)
    this.x += a(this.min + this.beta * Math.abs(this.dx)) * (v - this.x)
    return this.x
  }
}
export class HandFilter {
  private f: OneEuro[] = []
  constructor(private min = 2.2, private beta = .012) {}
  reset() { this.f = [] }
  next(h: Hand, t: number): Hand {
    if (!this.f.length) this.f = Array.from({ length: h.length * 2 }, () => new OneEuro(this.min, this.beta))
    return h.map((p, i) => ({ x: this.f[2 * i].next(p.x, t), y: this.f[2 * i + 1].next(p.y, t) }))
  }
}
type Seen = { x: number; y: number; vx: number; vy: number }
/** Conserva la identidad de cada mano por la muñeca y su velocidad. Un cruce no intercambia lados. */
export class HandIdentity {
  private L: Seen | null = null; private R: Seen | null = null; private t = -1
  reset() { this.L = this.R = null; this.t = -1 }
  assign(hands: Hand[], t: number, hold = .5): { left: Hand | null; right: Hand | null } {
    const dt = t - this.t
    if (dt > hold || dt < 0) this.L = this.R = null
    const near = (a: Seen | null, b: Hand) => a ? Math.hypot(a.x + a.vx * dt - b[0].x, a.y + a.vy * dt - b[0].y) : 1e4
    const cx = (h: Hand) => (h[0].x + h[9].x) / 2, { L, R } = this
    let left: Hand | null = null, right: Hand | null = null
    if (hands.length >= 2) {
      const [a, b] = hands
      const keep = L || R ? near(L, a) + near(R, b) <= near(L, b) + near(R, a) : cx(a) <= cx(b)
      ;[left, right] = keep ? [a, b] : [b, a]
    } else if (hands.length === 1) {
      const a = hands[0]
      if (L || R ? near(L, a) <= near(R, a) : cx(a) < W / 2) left = a; else right = a
    }
    const see = (h: Hand | null, p: Seen | null): Seen | null => !h ? p : {
      x: h[0].x, y: h[0].y, vx: p && dt > 0 ? (h[0].x - p.x) / dt : 0, vy: p && dt > 0 ? (h[0].y - p.y) / dt : 0,
    }
    if (left || right) { this.L = see(left, L); this.R = see(right, R); this.t = t }
    return { left, right }
  }
}
