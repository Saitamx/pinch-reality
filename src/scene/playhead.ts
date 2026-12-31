import { clamp } from '../geometry/quad.ts'
/** Retardo constante del visor en vivo. Se muestran todos los cuadros de la cámara, y las manos se interpolan entre las dos detecciones que los rodean.
 *  Antes el visor esperaba cada detección: con una mano lenta de detectar, el video avanzaba a ese mismo ritmo. */
export class Playhead {
  delay = .06; private want = .06; private prev = -9; private worst: { at: number; v: number }[] = []; private last = -9; private lastN = -9
  reset() { this.delay = this.want = .06; this.prev = this.last = this.lastN = -9; this.worst = [] }
  /** Llega en `n` la detección del cuadro `t`: hasta ese momento, el visor solo podía apoyarse en la anterior. */
  seen(t: number, n: number) {
    if (t - this.prev < .3 && t > this.prev) { this.worst.push({ at: n, v: n - this.prev }); while (this.worst.length && n - this.worst[0].at > 2) this.worst.shift(); const s = this.worst.map(w => w.v).sort((a, b) => a - b); this.want = clamp(s[Math.floor((s.length - 1) * .9)] + .008, .04, .17) }
    this.prev = t
  }
  /** Cambia el retardo de a poco, para que el video no salte ni retroceda. */
  at(n: number) { const dt = clamp(n - this.lastN, 0, .1); if (n < this.last) this.last = -9; this.lastN = n; this.delay += clamp(this.want - this.delay, -.06 * dt, .3 * dt); return this.last = Math.max(this.last, n - this.delay) }
}
