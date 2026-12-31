import type { Face, Hand, Observation, Pt } from '../types.ts'
import { project, orientedSize, visible, type View } from '../geometry/project.ts'
import { HandFilter, HandIdentity } from '../geometry/filter.ts'
import type { Look } from './cloth.ts'
import type { Stroke2 } from './worker.ts'
export type { Stroke2 }
/** Un worker por tarea, con promesas por mensaje. */
export class Task {
  private w: Worker | null = null; private n = 0; private wait = new Map<number, { ok: (v: any) => void; no: (e: Error) => void }>()
  private booting: Promise<string> | null = null; delegate = ''; error = ''
  constructor(readonly kind: 'hand' | 'face' | 'segment' | 'cloth', private prefer: 'GPU' | 'CPU' = 'GPU') {}
  get ready() { return !!this.delegate }
  boot(): Promise<string> {
    return this.booting ??= (async () => {
      this.error = ''
      this.w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
      this.w.onmessage = e => { const p = this.wait.get(e.data.id); this.wait.delete(e.data.id); if (e.data.ok) p?.ok(e.data); else p?.no(new Error(e.data.error)) }
      this.w.onerror = e => { this.error = e.message || 'El módulo de visión no pudo iniciar.'; for (const p of this.wait.values()) p.no(new Error(this.error)); this.wait.clear() }
      try { return this.delegate = (await this.call('init', { kind: this.kind, base: new URL(import.meta.env.BASE_URL, location.href).href, delegate: this.prefer })).delegate }
      catch (e) { this.error = (e as Error).message; this.close(); throw e }
    })()
  }
  call(op: string, data: object = {}, transfer: Transferable[] = []): Promise<any> {
    if (!this.w) return Promise.reject(new Error('Módulo de visión cerrado.'))
    const id = ++this.n; return new Promise((ok, no) => { this.wait.set(id, { ok, no }); this.w!.postMessage({ id, op, ...data }, transfer) })
  }
  close() { this.w?.terminate(); this.w = null; this.booting = null; this.delegate = ''; for (const p of this.wait.values()) p.no(new Error('cerrado')); this.wait.clear() }
}
export type RawFace = { blinkL: number; blinkR: number; jaw: number; pitch: number; roll?: number; rot?: number[]; pts?: { x: number; y: number }[]; x0: number; y0: number; x1: number; y1: number }
/** Puntos normalizados de la fuente orientada → composición, con identidad y suavizado. */
export class Normalizer {
  private id = new HandIdentity(); private fl = new HandFilter(); private fr = new HandFilter(); private lt = -9; private rt = -9
  /** `crop`: la imagen analizada es solo la parte visible (cámara en vivo). */
  constructor(public view: View, private crop = false) {}
  private area() { return this.crop ? visible(this.view) : [0, 0, ...orientedSize(this.view)] }
  /** Esquinas de la imagen analizada en la composición. */
  corners(): [Pt, Pt, Pt] { const [x, y, w, h] = this.area(), p = (u: number, v: number) => project(this.view, { x: x + u * w, y: y + v * h }); return [p(0, 0), p(1, 0), p(0, 1)] }
  reset() { this.id.reset(); this.fl.reset(); this.fr.reset() }
  hands(raw: Hand[], t: number) {
    const [x, y, w, h] = this.area(), m = raw.map(k => k.map(p => project(this.view, { x: x + p.x * w, y: y + p.y * h }))), a = this.id.assign(m, t)
    if (a.left) { if (t - this.lt > .25) this.fl.reset(); this.lt = t; a.left = this.fl.next(a.left, t) }
    if (a.right) { if (t - this.rt > .25) this.fr.reset(); this.rt = t; a.right = this.fr.next(a.right, t) }
    return a
  }
  face(f: RawFace | null): Face | null {
    if (!f) return null
    const [x, y, w, h] = this.area(), a = project(this.view, { x: x + f.x0 * w, y: y + f.y0 * h }), b = project(this.view, { x: x + f.x1 * w, y: y + f.y1 * h }), pad = Math.abs(b.y - a.y) * .18
    return { blinkL: f.blinkL, blinkR: f.blinkR, jaw: f.jaw, pitch: f.pitch, roll: f.roll, rot: f.rot, pts: f.pts?.map(p => project(this.view, { x: x + p.x * w, y: y + p.y * h })), box: [Math.min(a.x, b.x) - pad * .4, a.y - pad * 1.6, Math.abs(b.x - a.x) + pad * .8, b.y - a.y + pad * 2] }
  }
}
export type Stats = { hand: number; face: number; dropped: number; sent: number }
const q = new URLSearchParams(typeof location === 'undefined' ? '' : location.search)
/** En gráficas integradas la CPU rinde igual y no compite con el lienzo ni compila sombreadores al empezar. `?vision=gpu` la cambia. */
export const PREF = q.get('vision') === 'gpu' ? 'GPU' as const : 'CPU' as const
/** Lado mayor para el rostro. Los ojos necesitan más detalle que las manos: con gran angular se ven muy chicos. */
const FACE = Number(q.get('rostro')) || 960
const LONG = Number(q.get('manos')) || 448
/** Mantiene como máximo una detección en curso por tarea y solo el fotograma más reciente. */
export class Pump {
  readonly hand = new Task('hand', PREF); readonly face = new Task('face', PREF); stats: Stats = { hand: 0, face: 0, dropped: 0, sent: 0 }
  /** Trozo de la imagen donde buscar el rostro, si de lejos se ve muy chico. */
  faceLook: ((map: [Pt, Pt, Pt]) => Look['roi'] | null) | null = null
  onFace: ((t: number, f: Face | null) => void) | null = null
  norm: Normalizer; faceEvery = .05; private gen = 0; private hb = false; private fb = false; private lastFace: Face | null = null; private lastFaceT = -9
  constructor(view: View, private out: (o: Observation) => void, private fail: (e: string) => void) { this.norm = new Normalizer(view, true) }
  reset() { this.gen++; this.norm.reset(); this.lastFace = null; this.lastFaceT = -9 }
  /** `grab` crea una copia reducida del fotograma. Cada worker recibe la suya. */
  offer(t: number, grab: (long: number) => Promise<ImageBitmap>) {
    const gen = this.gen
    if (this.hand.ready) {
      if (this.hb) this.stats.dropped++
      else {
        this.hb = true; this.stats.sent++
        grab(LONG).then(b => this.hand.call('detect', { bitmap: b, ms: t * 1000 }, [b])).then(r => {
          if (gen !== this.gen) return
          this.stats.hand = this.stats.hand * .9 + r.ms * .1
          this.out({ t, ...this.norm.hands(r.hands, t), face: t - this.lastFaceT < Math.max(.3, this.faceEvery * 1.6) ? this.lastFace : null })
        }).catch(e => this.fail(e.message)).finally(() => { this.hb = false })
      }
    }
    if (this.face.ready && !this.fb && t - this.lastFaceT >= this.faceEvery) {
      this.fb = true
      const roi = this.faceLook?.(this.norm.corners()) ?? null; grab(roi ? Math.min(1280, Math.max(FACE, 512 / (roi[3] - roi[1]))) : FACE).then(b => this.face.call('detect', { bitmap: b, ms: t * 1000, roi }, [b])).then(r => { if (gen !== this.gen) return; this.stats.face = this.stats.face * .9 + r.ms * .1; this.lastFace = this.norm.face(r.face); this.lastFaceT = t; this.onFace?.(t, this.lastFace) }).catch(e => this.fail(e.message)).finally(() => { this.fb = false })
    }
  }
  /** La ropa se mira solo si hace falta: su modelo se carga la primera vez que se usa. */
  readonly cloth = new Task('cloth', q.get('ropa') === 'gpu' ? 'GPU' : 'CPU'); onCloth: ((t: number, r: any, map: [Pt, Pt, Pt]) => void) | null = null; clothLook: ((map: [Pt, Pt, Pt]) => Look) | null = null; clothMs = 0; clothEvery = .1; private cb = false; private clothT = -9; private clothBad = false
  /** Carga el modelo de la ropa antes del primer toque, para que ese toque no espere. */
  private early = false; ready() { if (this.early || !this.hand.ready || !this.face.ready) return; this.early = true; this.cloth.boot().catch(() => {}) }
  dress(t: number, grab: (long: number) => Promise<ImageBitmap>) {
    if (this.clothBad || this.cb || t >= this.clothT && t - this.clothT < this.clothEvery) return; this.cb = true; this.clothT = t; const gen = this.gen, map = this.norm.corners(); let L: Look['roi'] = [0, 0, 1, 1]
    this.cloth.boot().then(() => grab(720)).then(b => { const look = this.clothLook!(map); L = look.roi; return this.cloth.call('cloth', { bitmap: b, ms: t * 1000, look }, [b]) }).then(r => { if (gen !== this.gen) return; this.clothMs = this.clothMs * .9 + r.ms * .1; const [o, x, y] = map, p = (u: number, v: number) => ({ x: o.x + (x.x - o.x) * u + (y.x - o.x) * v, y: o.y + (x.y - o.y) * u + (y.y - o.y) * v }); this.onCloth?.(t, r, [p(L[0], L[1]), p(L[2], L[1]), p(L[0], L[3])]) }).catch(e => { if (gen === this.gen && !this.cloth.ready) { this.clothBad = true; this.fail('ropa: ' + e.message) } }).finally(() => { this.cb = false })
  }
  close() { this.gen++; this.hand.close(); this.face.close(); this.cloth.close() }
}
