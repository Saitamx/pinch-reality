import type { Capture, Hand, Observation, Origin, Pt, Quad, StyleId, XF } from '../types.ts'
import { sampleKeys, settle, type Key } from '../geometry/transform.ts'
import { clamp, lerpPt } from '../geometry/quad.ts'
import { T } from './gestures.ts'
/** Imagen utilizable tanto en ventana como en worker. */
export type Bmp = HTMLCanvasElement | OffscreenCanvas
/** Representaciones reales de un mismo objeto, todas del tamaño del recorte. */
export type ObjectAssets = {
  id: string; w: number; h: number; orig: Bmp; mask: Bmp; line: Bmp
  /** R = borde, G = altura suave. */
  aux: Bmp
  palette: string[]
  /** Límites del alfa, normalizados: x0, y0, x1, y1. */
  bounds: [number, number, number, number]
  /** Extensión horizontal de la silueta por franja, normalizada. */
  rows: [number, number][]
  base: Pt; doubt: string | null; maskOrigin: Origin
  /** Color de la habitación a cada lado, medido en el fotograma fijado. */
  tint: Tint
  /** Fondo limpio con la forma dilatada del objeto. */
  patch?: Bmp
}
export type Tint = { warm: number[]; cool: number[] }
export type Styled = { id: string; style: StyleId; origin: Origin; canvas: Bmp; bloom: Bmp; palette: string[] }
export type Skin = { at: number; styled: Styled }
export type Gen = { requestId: string; styleId: StyleId; status: 'pending' | 'ready' | 'failed' | 'cancelled'; error?: string; since: number }
export type LayerTake = {
  id: string; name: string; capture: Capture; assets: ObjectAssets | null
  /** Caja del recorte en composición con escala 1. */
  size: [number, number]; home: XF; keys: Key[]; mode: 'copy' | 'extract'
  lockQuad: Quad; tLock: number; tOpen: number; style: StyleId | null; tStyle: number | null
  skins: Skin[]; gen: Gen | null
  tGrab: number | null; fix: { t: number; from: XF; to: XF } | null; tRemoved: number | null
  graph: GraphSpot
}
export type GraphSpot = { x: number; y: number; w: number; h: number; compact: boolean }
export type Take = { layers: LayerTake[]; activeId: string | null; rearm: number[]; track: Track; seed: number }
export const FIX_S = .42
export const newTake = (seed = 7): Take => ({ layers: [], activeId: null, rearm: [0], track: new Track(), seed })
export function xfAt(l: LayerTake, t: number): XF {
  return l.fix && t >= l.fix.t ? settle(l.fix.from, l.fix.to, (t - l.fix.t) / FIX_S) : sampleKeys(l.keys, t)
}
export const visible = (l: LayerTake, t: number) => t >= l.tLock && (l.tRemoved === null || t < l.tRemoved + .5)
/** Aspecto vigente y el anterior, para barrer de uno a otro. */
export function skinAt(l: LayerTake, t: number) {
  let i = l.skins.length - 1
  while (i >= 0 && l.skins[i].at > t) i--
  return { to: i >= 0 ? l.skins[i] : null, from: i > 0 ? l.skins[i - 1].styled : null }
}
const mix = (a: Hand, b: Hand, k: number): Hand => a.map((p, i) => lerpPt(p, b[i], k))
/** Historial de observaciones. Interpola solo entre muestras válidas y cercanas. */
export class Track {
  obs: Observation[] = []
  constructor(private limit = Infinity) {}
  push(o: Observation) {
    this.obs.push(o)
    if (this.obs.length > this.limit) this.obs.splice(0, this.obs.length - this.limit)
  }
  private index(t: number) {
    let lo = 0, hi = this.obs.length
    while (lo < hi) { const m = lo + hi >> 1; if (this.obs[m].t <= t + 1e-9) lo = m + 1; else hi = m }
    return lo - 1
  }
  /** Tras perder una mano conserva la pose 120 ms y la desvanece en 180 ms. */
  hand(side: 'left' | 'right', t: number): { h: Hand; a: number } | null {
    const i = this.index(t)
    if (i < 0) return null
    const o = this.obs[i], n = this.obs[i + 1]
    if (o[side]) {
      if (n?.[side] && n.t - o.t < .2) return { h: mix(o[side]!, n[side]!, clamp((t - o.t) / (n.t - o.t))), a: 1 }
      return { h: o[side]!, a: 1 - clamp((t - o.t - T.hold) / T.fade) }
    }
    for (let j = i; j >= 0 && t - this.obs[j].t <= T.hold + T.fade; j--)
      if (this.obs[j][side]) return { h: this.obs[j][side]!, a: 1 - clamp((t - this.obs[j].t - T.hold) / T.fade) }
    return null
  }
  face(t: number) { const i = this.index(t); return i < 0 ? null : this.obs[i].face }
}
