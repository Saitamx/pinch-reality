import type { Face, Hand, Pt, Quad } from '../types.ts'
import { dist, mid, validQuad } from '../geometry/quad.ts'
/** Detectores puros: reciben una observación con tiempo en segundos y no leen el reloj. */
export const T = { frame: .3, winkMin: .18, winkMax: .5, rearm: .9, pinchIn: .28, pinchOut: .42, hold: .12, fade: .18, fist: .45, magnet: .04, nodDeg: 12, nodMax: .85, mouth: .4 }
export type Calib = { openL: number; openR: number; pitch: number; jaw: number }
export const NEUTRAL: Calib = { openL: .08, openR: .08, pitch: 0, jaw: .02 }

export const quadFrom = (l: Hand, r: Hand): Quad => [l[8], r[8], r[4], l[4]]
export class FrameDetector {
  since = NaN; ready = false
  constructor(private frameArea: number) {}
  /** Un rectángulo dibujado a mano es intencional: admite objetos pequeños y no espera estabilidad. */
  update(t: number, q: Quad | null, manual = false) {
    if (!q || !validQuad(q, this.frameArea, manual ? .003 : .02)) { this.since = NaN; return this.ready = false }
    if (Number.isNaN(this.since) || t < this.since) this.since = t
    return this.ready = manual || t - this.since >= T.frame - 1e-6
  }
}
/** Ancho de palma 5–17, con el largo 0–9 como respaldo cuando la mano está de canto. */
export const palm = (h: Hand) => Math.max(dist(h[5], h[17]), .55 * dist(h[0], h[9]), 1)
export const pinchPoint = (h: Hand): Pt => mid(h[4], h[8])
export class PinchDetector {
  on = false; private seen = -1
  /** `null` = mano perdida: conserva el estado, no interpreta la pérdida como soltar. */
  update(t: number, h: Hand | null): { on: boolean; lost: boolean } {
    if (!h) return { on: this.on, lost: t - this.seen > T.hold }
    this.seen = t
    const r = dist(h[4], h[8]) / palm(h)
    this.on = this.on ? r < T.pinchOut : r < T.pinchIn
    return { on: this.on, lost: false }
  }
  reset() { this.on = false }
}
export class FistDetector {
  private since = NaN; private fired = false
  update(t: number, h: Hand | null, blocked: boolean) {
    const curled = !!h && [8, 12, 16, 20].every(i => dist(h[i], h[0]) < dist(h[i - 2], h[0]) * .98) && dist(h[4], h[9]) < palm(h) * .9
    if (!curled || blocked) { this.since = NaN; this.fired = false; return false }
    if (Number.isNaN(this.since)) this.since = t
    if (!this.fired && t - this.since >= T.fist) return this.fired = true
    return false
  }
}
export type ConfirmMode = 'wink' | 'nod' | 'mouth'
/** Una sola vía de confirmación activa. Exige volver a neutral y 900 ms antes de rearmar. */
export class ConfirmDetector {
  mode: ConfirmMode = 'wink'; calib: Calib = NEUTRAL
  /** 0…1, cuánto del gesto está aceptado. Alimenta el anillo de la retícula. */
  progress = 0
  private st: 'neutral' | 'closed' | 'spent' = 'spent'
  private t0 = 0; private side: 'L' | 'R' = 'L'; private last = -9
  reset() { this.st = 'spent'; this.progress = 0 }
  update(t: number, f: Face | null): boolean {
    if (!f) { this.reset(); return false }
    return this.mode === 'wink' ? this.wink(t, f) : this.pulse(t, f)
  }
  private fire(t: number) { this.st = 'spent'; this.last = t; this.progress = 0; return true }
  private wink(t: number, f: Face) {
    const n = (v: number, o: number) => (v - o) / Math.max(.2, 1 - o)
    const l = n(f.blinkL, Math.min(this.calib.openL, .5)), r = n(f.blinkR, Math.min(this.calib.openR, .5))
    const open = l < .3 && r < .3
    if (this.st === 'spent') { if (open && t - this.last > T.rearm) this.st = 'neutral'; return false }
    if (this.st === 'neutral') {
      if (l > .65 && r < .3 || r > .65 && l < .3) { this.st = 'closed'; this.t0 = t; this.side = l > r ? 'L' : 'R' }
      else if (l > .5 && r > .5) this.st = 'spent'
      return false
    }
    const c = this.side === 'L' ? l : r, o = this.side === 'L' ? r : l, dt = t - this.t0
    this.progress = Math.min(1, dt / T.winkMin)
    if (o > .45 || dt > T.winkMax + 1e-6) { this.reset(); return false }
    if (c < .4) return dt >= T.winkMin - 1e-6 ? this.fire(t) : (this.reset(), false)
    return false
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
