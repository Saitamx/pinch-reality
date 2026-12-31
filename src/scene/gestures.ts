import type { Face, Hand, Pt, Quad } from '../types.ts'
import { dist, mid, validQuad } from '../geometry/quad.ts'
/** Detectores puros: reciben una observación con tiempo en segundos y no leen el reloj. */
export const T = { frame: .3, winkMin: .14, winkMax: .5, lost: .15, rearm: .9, pinchIn: .28, pinchOut: .42, easyIn: .42, easyOut: .62, drop: .1, reach: 120, hold: .12, fade: .18, fist: .45, magnet: .04, nodDeg: 12, nodMax: .85, mouth: .4, still: 1.8, move: 46 }
export type Calib = { openL: number; openR: number; pitch: number; jaw: number }
export const NEUTRAL: Calib = { openL: .08, openR: .08, pitch: 0, jaw: .02 }

export const quadFrom = (l: Hand, r: Hand): Quad => [l[8], r[8], r[4], l[4]]
export class FrameDetector {
  since = NaN; ready = false
  constructor(private frameArea: number) {}
  /** Un rectángulo dibujado a mano es intencional: admite objetos pequeños y no espera estabilidad. */
  update(t: number, q: Quad | null, manual = false) {
    if (!q || !validQuad(q, this.frameArea, manual ? .003 : .012)) { this.since = NaN; return this.ready = false }
    if (Number.isNaN(this.since) || t < this.since) this.since = t
    return this.ready = manual || t - this.since >= T.frame - 1e-6
  }
}
/** Ancho de palma 5–17, con el largo 0–9 como respaldo cuando la mano está de canto. */
export const palm = (h: Hand) => Math.max(dist(h[5], h[17]), .55 * dist(h[0], h[9]), 1)
export const pinchPoint = (h: Hand): Pt => mid(h[4], h[8])
export const curled = (h: Hand) => [8, 12, 16, 20].every(i => dist(h[i], h[0]) < dist(h[i - 2], h[0]) * .98) && dist(h[4], h[9]) < palm(h) * .9
/** Mano completa abierta: los cuatro dedos estirados y el pulgar aparte. Suelta siempre. */
export const openHand = (h: Hand) => dist(h[4], h[8]) > palm(h) * .45 && [8, 12, 16, 20].every(i => dist(h[i], h[0]) > dist(h[i - 2], h[0]) * 1.12)
export class PinchDetector {
  on = false; private seen = -1; private off = NaN; private low = 1; private fist = false; private high = 0
  private rest: { t: number; p: Pt } | null = null
  /** Instante en que los dedos empezaron a abrirse. Lo movido desde ahí es el gesto de soltar, no un arrastre. */
  opening = NaN
  /** `null` = mano perdida: conserva el estado, no interpreta la pérdida como soltar. */
  update(t: number, h: Hand | null, easy = false): { on: boolean; lost: boolean } {
    if (!h) return { on: this.on, lost: t - this.seen > T.hold }
    this.seen = t
    const r = dist(h[4], h[8]) / palm(h)
    if (!easy) { this.off = NaN; this.on = this.on ? r < T.pinchOut : r < T.pinchIn; return { on: this.on, lost: false } }
    // Sobre un recorte basta acercar los dedos o cerrar la mano. Una lectura suelta con los dedos abiertos no lo deja caer.
    // Para soltar basta abrir un poco respecto de lo más cerrado que estuvo, sin tener que separar del todo los dedos.
    // Medido contra la palma, así vale igual con la mano chica del gran angular.
    const c = curled(h), wide = openHand(h), was = this.on, near = was ? !wide && (this.fist ? c : r < Math.min(.55, Math.max(.32, this.low + .16))) : r < T.easyIn || c
    // Recién soltado no se vuelve a tomar solo: hay que abrir de verdad o alejar la mano, y dejar pasar un momento.
    if (!was && this.rest) { this.high = Math.max(this.high, r); if (t - this.rest.t < .35 || !(this.high > .6 || wide || this.high - r > .2 || dist(pinchPoint(h), this.rest.p) > palm(h) * 1.4)) return { on: false, lost: false }; if (near || this.high > .6 || wide) this.rest = null }
    if (was) { if (this.fist ? c : r < this.low + .07) this.opening = NaN; else if (Number.isNaN(this.opening)) this.opening = t }
    if (near) { if (!this.on) { this.fist = c && r >= T.easyIn; this.low = r } this.low = Math.min(this.low, r); if (!was) this.opening = NaN; this.on = true; this.off = NaN } else if (this.on) { if (Number.isNaN(this.off)) this.off = t; if (t - this.off >= T.drop - 1e-6 || wide && t > this.off) { this.on = false; this.off = NaN; this.high = r; this.rest = { t, p: pinchPoint(h) } } }
    return { on: this.on, lost: false }
  }
  /** Suelta por orden de la otra mano, con la misma espera antes de volver a tomar. */
  drop(t: number, p: Pt | null) { if (this.on && p) { this.high = 0; this.rest = { t, p } } this.on = false; this.off = NaN }
  reset() { this.on = false; this.off = NaN; this.opening = NaN; this.rest = null }
}
export class FistDetector {
  private since = NaN; private fired = false
  update(t: number, h: Hand | null, blocked: boolean) {
    if (!h || !curled(h) || blocked) { this.since = NaN; this.fired = false; return false }
    if (Number.isNaN(this.since)) this.since = t
    if (!this.fired && t - this.since >= T.fist) return this.fired = true
    return false
  }
}
export type ConfirmMode = 'wink' | 'nod' | 'mouth' | 'still' | 'none'
/** Una sola vía de confirmación activa. Exige volver a neutral y 900 ms antes de rearmar. */
export class ConfirmDetector {
  mode: ConfirmMode = 'wink'; calib: Calib = NEUTRAL
  /** 0…1, cuánto del gesto está aceptado. Alimenta el anillo de la retícula. */
  progress = 0
  private st: 'neutral' | 'closed' | 'spent' = 'spent'
  private t0 = 0; private side: 'L' | 'R' = 'L'; private last = -9; private seen = -9
  reset() { this.st = 'spent'; this.progress = 0 }
  update(t: number, f: Face | null): boolean {
    if (this.mode === 'none') return false
    if (this.mode === 'still') { // el guiño también vale, sin tocar la cuenta del cuadro
      if (!f) { if (t - this.seen > T.lost) this.st = 'spent'; return false }
      const p = this.progress; this.seen = t; const ok = this.wink(t, f); if (!ok) this.progress = p; return ok
    }
    if (!f) { if (t - this.seen > T.lost) this.reset(); return false }
    this.seen = t
    return this.mode === 'wink' ? this.wink(t, f) : this.pulse(t, f)
  }
  private wait = -9
  /** Quien está eligiendo filtro no quiere capturar todavía. */
  hold(t: number, s = 2) { this.wait = t + s; if (this.mode === 'still') { this.pose = null; this.progress = 0 } }
  private pose: { q: Quad; t: number; seen: number } | null = null
  /** Sin rostro ni teclado: mantener el cuadro quieto. Un movimiento amplio reinicia la espera. */
  still(t: number, q: Quad | null): boolean {
    if (this.mode !== 'still') return false
    if (t < this.wait) q = null
    if (!q) { this.pose = null; this.progress = 0; return false }
    const p = this.pose; if (!p || t < p.t || t - p.seen > .4 || Math.max(...q.map((c, i) => dist(c, p.q[i]))) > T.move) { this.pose = { q, t, seen: t }; this.progress = 0; return false }
    p.seen = t; this.progress = Math.min(1, (t - p.t) / T.still); if (this.progress < 1) return false
    this.pose = null; this.progress = 0; return true
  }
  private fire(t: number) { this.st = 'spent'; this.last = t; this.progress = 0; return true }
  /** Cierre de cada ojo respecto de su apertura habitual, 0…1. Lo usa también el medidor del inspector. */
  eyes = { l: 0, r: 0 }; private base: [number, number] | null = null; private baseT = 0; private from: Calib | null = null
  private wink(t: number, f: Face) {
    if (this.from !== this.calib) { this.from = this.calib; this.base = [this.calib.openL, this.calib.openR] }
    const b = this.base!, n = (v: number, o: number) => (v - Math.min(o, .5)) / Math.max(.2, 1 - Math.min(o, .5))
    const l = n(f.blinkL, b[0]), r = n(f.blinkR, b[1]); this.eyes = { l, r }
    // Mirar hacia abajo o entrecerrar los ojos sube ambos valores: la apertura habitual los sigue despacio.
    const dt0 = Math.min(.2, Math.max(0, t - this.baseT)); this.baseT = t
    if (this.st !== 'closed' && Math.abs(l - r) < .2 && Math.max(f.blinkL, f.blinkR) < .62) { const k = 1 - Math.exp(-dt0 / 1.2); b[0] += (f.blinkL - b[0]) * k; b[1] += (f.blinkR - b[1]) * k }
    if (this.st === 'spent') { if (l < .4 && r < .4 && Math.abs(l - r) < .25 && t - this.last > T.rearm) this.st = 'neutral'; return false }
    if (this.st === 'neutral') {
      // Al guiñar, el otro ojo casi siempre se entrecierra: manda la diferencia, no que siga del todo abierto.
      if (Math.max(l, r) > .38 && Math.abs(l - r) > .23) { this.st = 'closed'; this.t0 = t; this.side = l > r ? 'L' : 'R' }
      else if (l > .5 && r > .5) this.st = 'spent'
      return false
    }
    const c = this.side === 'L' ? l : r, o = this.side === 'L' ? r : l, dt = t - this.t0
    this.progress = Math.min(1, dt / T.winkMin)
    if (c < .3) return dt >= T.winkMin - 1e-6 ? this.fire(t) : (this.reset(), false)
    if (c - o < .12) { this.reset(); return false }
    return dt >= T.winkMax - 1e-6 ? this.fire(t) : false // un guiño sostenido también confirma
  }
  private pulse(t: number, f: Face) {
    const nod = this.mode === 'nod'
    const v = nod ? Math.abs(f.pitch - this.calib.pitch) : f.jaw - this.calib.jaw
    const on = nod ? v > T.nodDeg : v > .45, off = nod ? v < T.nodDeg * .35 : v < .2
    if (this.st === 'spent') { if (off && t - this.last > T.rearm) this.st = 'neutral'; return false }
    if (this.st === 'neutral') { if (on) { this.st = 'closed'; this.t0 = t } return false }
    const dt = t - this.t0
    if (nod) { if (dt > T.nodMax) { this.reset(); return false } if (off) return this.fire(t); this.progress = .5; return false }
    this.progress = Math.min(1, dt / T.mouth)
    if (off) { this.reset(); return false }
    return dt >= T.mouth ? this.fire(t) : false
  }
}
/** Inclinar levemente la cabeza hacia un hombro. Se mide contra la postura habitual y se rearma al volver, así que admite varios seguidos. */
export class TiltDetector {
  private base = NaN; private t = 0; private n = 0; private side = 0; private armed = true; private since = 0
  reset() { this.base = NaN; this.n = 0; this.armed = true }
  /** 1 = hacia su derecha, -1 = hacia su izquierda, 0 = nada. */
  update(t: number, f: Face | null): number {
    if (!f || f.roll === undefined) { if (t - this.t > .6) this.n = 0; return 0 }
    if (Number.isNaN(this.base) || t - this.t > 2 || t < this.t) { this.base = f.roll; this.armed = true; this.n = 0 }
    const dt = Math.min(.2, t - this.t), d = f.roll - this.base, s = d < 0 ? 1 : -1, m = Math.abs(d); this.t = t
    // La postura habitual sigue a la persona. Si se queda inclinada, esa pasa a ser la nueva.
    if (m < 5) this.base += d * (1 - Math.exp(-dt / 2)); else if (!this.armed && t - this.since > 1.6) { this.base = f.roll; this.armed = true; this.n = 0; return 0 }
    if (!this.armed) { if (m < 4.5) { this.armed = true; this.n = 0 } return 0 }
    if (m < 8.5) { this.n = 0; return 0 }
    this.n = s === this.side ? this.n + 1 : 1; this.side = s; if (this.n < 2) return 0
    this.armed = false; this.since = t; return s
  }
}
/** Dos segundos de rostro neutro. */
export function calibrate(samples: Face[]): Calib {
  if (samples.length < 10) return NEUTRAL
  const med = (k: (f: Face) => number) => samples.map(k).sort((a, b) => a - b)[samples.length >> 1]
  return { openL: med(f => f.blinkL), openR: med(f => f.blinkR), pitch: med(f => f.pitch), jaw: med(f => f.jaw) }
}
/** Motivo por el que una calibración no sirve, o `null`. */
export function validateCalib(c: Calib, n: number): string | null {
  if (n < 10) return 'No vi tu rostro durante la calibración. Mira a la cámara y repite.'
  if (c.openL > .55 || c.openR > .55) return 'Un ojo aparece casi cerrado. Mejora la luz frontal y repite la calibración.'
  return null
}
