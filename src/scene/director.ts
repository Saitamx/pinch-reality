import { H, W, type Capture, type Cue, type Face, type Hand, type Observation, type Pt, type Quad, type Source, type StyleId, type XF } from '../types.ts'
import { bounds, centroid, cropBox, inside, overlap, type Box } from '../geometry/quad.ts'
import { grip, leaving, manipulate, place, type Grip } from '../geometry/transform.ts'
import { cover, orientedSize, project, unproject, type View } from '../geometry/project.ts'
import { ConfirmDetector, FistDetector, FrameDetector, PinchDetector, T, pinchPoint, quadFrom } from './gestures.ts'
import { next, type Ev, type State } from './machine.ts'
import { newTake, xfAt, type GraphSpot, type LayerTake, type ObjectAssets, type Styled, type Take } from './take.ts'

/** Tiempos de la coreografía, en segundos desde la fijación. */
export const CH = { open: .55, sweep: 2.5, sweepDur: 1.9 }
export type Request = { sessionId: string; captureId: string; layerId: string; styleId: StyleId; requestId: string }
export type Hooks = {
  /** Se pide el recorte del fotograma asociado a `t`. */
  onCapture(l: LayerTake, t: number): void
  /** Se pide una textura de estilo para la capa. */
  onStyle(l: LayerTake, r: Request): void
  onEvent?(c: Cue): void
}
let n = 0
export const uid = (p: string) => `${p}-${(++n).toString(36)}${Math.random().toString(36).slice(2, 6)}`

/** Zona de la red: evita rostro, manos y objeto. Se decide al fijar y no cambia después. */
export function placeGraph(avoid: { box: Box; weight: number }[]): GraphSpot {
  const spots: GraphSpot[] = W > H ? [{ x: 46, y: 590, w: 760, h: 436, compact: false }, { x: W - 806, y: 590, w: 760, h: 436, compact: false }, { x: 46, y: 850, w: 760, h: 176, compact: true }, { x: W - 806, y: 850, w: 760, h: 176, compact: true }] : [
    { x: 46, y: 1166, w: 890, h: 436, compact: false }, { x: 46, y: 236, w: 890, h: 436, compact: false },
    { x: 46, y: 1420, w: 890, h: 176, compact: true }, { x: 46, y: 236, w: 890, h: 176, compact: true },
  ]
  let best = spots[0], cost = Infinity
  spots.forEach((s, i) => {
    const c = avoid.reduce((a, o) => a + o.weight * overlap([s.x, s.y, s.w, s.h], o.box) / Math.max(1, o.box[2] * o.box[3]), 0) + i * .06
    if (c < cost) { cost = c; best = s }
  })
  return best
}

/** Reduce observaciones y órdenes a una toma. El tiempo siempre llega desde fuera. */
export class Director {
  take: Take; state: State = 'Buscar'; sessionId = uid('ses')
  confirm = new ConfirmDetector(); frame = new FrameDetector(W * H)
  /** Marco vigente en composición, de manos o de ratón. */
  quad: Quad | null = null; manual: Quad | null = null; seed: Pt | null = null
  mode: 'copy' | 'extract' = 'copy'; gestures = true
  cues: Cue[] = []
  /** En Cinematic los marcadores mandan sobre los gestos detectados. */
  gate = { confirm: true, from: -Infinity, to: Infinity }
  private pl = new PinchDetector(); private pr = new PinchDetector(); private fl = new FistDetector(); private fr = new FistDetector()
  private grip: Grip | null = null; private gripKey = ''; private from: XF | null = null
  private handsGone = NaN; private heldQ: Quad | null = null; private heldT = -9
  /** Último gesto de confirmación visto, sirviera o no para capturar. */
  confirmed: { t: number; used: boolean } | null = null
  private undoStack: { id: string; before: LayerTake | null; at: number }[] = []
  constructor(public view: View, public source: Source, private hooks: Hooks, seed = 7) { this.take = newTake(seed) }

  get active() { return this.take.layers.find(l => l.id === this.take.activeId && l.tRemoved === null) ?? null }
  private go(e: Ev) { const s = next(this.state, e); if (s) this.state = s; return !!s }
  private log(t: number, event: string, l: LayerTake | null, values?: Record<string, number>, assetId?: string) {
    const c: Cue = { atMs: Math.round(t * 1000), captureId: l?.capture.id ?? '', event, source: this.source, assetId, values }
    this.cues.push(c); this.hooks.onEvent?.(c)
  }
  private save(l: LayerTake, before: LayerTake | null = { ...l, keys: l.keys.slice(), skins: l.skins.slice() }) {
    this.undoStack.push({ id: l.id, before, at: performance.now() }); if (this.undoStack.length > 60) this.undoStack.shift()
  }

  /** En vivo el rostro llega por su cuenta: es más rápido que las manos y un guiño dura muy poco. */
  faceFeed = false
  see(t: number, f: Face | null) {
    if (!this.gestures || !this.confirm.update(t, f) || !this.gate.confirm) return
    this.confirmed = { t, used: this.state === 'Armado' }; if (this.confirmed.used) this.capture(t)
  }
  /** Con cámara en vivo: cualquier recorte se puede tomar con la mano en cualquier momento. */
  handy = false
  /** Recorte que tiene una mano encima, y si está tomado. */
  over: { id: string; held: boolean } | null = null
  /** Recorte al alcance de un punto, con margen amplio. Entre varios gana el de centro más cercano. */
  private reach(t: number, p: Pt) {
    let r: LayerTake | null = null, best = Infinity
    for (const l of this.take.layers) if (l.tRemoved === null && l.assets) { const xf = xfAt(l, t); if (!inside(p, this.box(l, xf, T.reach))) continue; const d = Math.hypot(p.x - xf.x, p.y - xf.y); if (d < best) { best = d; r = l } }
    return r
  }
  /** Las manos que formaron el cuadro no toman el recorte hasta que se apartan de donde estaban o dejan de verse. */
  private stuck: { l: Pt | null; r: Pt | null; lt: number; rt: number } = { l: null, r: null, lt: 0, rt: 0 }
  private unstick(t: number, h: Hand | null, k: 'l' | 'r'): Hand | null {
    const s = this.stuck, at = s[k], tk = k === 'l' ? 'lt' as const : 'rt' as const; if (!at) return h
    if (h) s[tk] = t; if (h ? Math.hypot(h[8].x - at.x, h[8].y - at.y) > 130 : t - s[tk] > .3) { s[k] = null; return h } return null
  }
  private pinches(t: number, left: Hand | null, right: Hand | null) {
    const busy = this.state === 'Recorte' || this.state === 'Corregir', framing = this.state === 'Buscar' || this.state === 'Armado'
    if (!this.handy || busy) { this.over = null; return busy ? null : { a: this.pl.update(t, left), b: this.pr.update(t, right) } }
    const held = this.state === 'Movimiento', la = left && this.reach(t, pinchPoint(left)), lb = right && this.reach(t, pinchPoint(right))
    const a = this.pl.update(t, left, held ? !this.gripKey || this.gripKey.includes('L') : !!la && !framing), b = this.pr.update(t, right, held ? !this.gripKey || this.gripKey.includes('R') : !!lb && !framing) // la otra mano solo se suma con una pinza clara
    if (held) return { a, b }
    const l = a.on && la || b.on && lb || null; this.over = la || lb ? { id: (l ?? la ?? lb)!.id, held: false } : null
    if (l && (this.state !== 'Copia' || l !== this.active)) {
      if (l.fix) this.take.rearm.push(t)
      this.take.activeId = l.id; this.state = 'Copia'; this.quad = this.manual = null; this.frame.since = NaN; this.grip = null; this.gripKey = ''
    }
    return { a, b }
  }
  observe(o: Observation) {
    this.take.track.push(o)
    if (!this.gestures) return
    const { t } = o, free = this.handy && this.state !== 'Buscar' && this.state !== 'Armado', left = free ? this.unstick(t, o.left, 'l') : o.left, right = free ? this.unstick(t, o.right, 'r') : o.right, P = this.handy ? this.pinches(t, left, right) : null, L = this.active
    if (this.state === 'Buscar' || this.state === 'Armado') {
      let q = left && right ? quadFrom(left, right) : null
      // Una detección fallida no desarma el marco: se conserva la última pose un instante.
      if (q) { this.heldQ = q; this.heldT = t } else if (this.state === 'Armado' && this.heldQ && !this.manual && t >= this.heldT && t - this.heldT <= .25) q = this.heldQ
      const ready = this.frame.update(t, q ?? this.manual, !q)
      this.quad = q ?? this.manual
      if (ready && this.state === 'Buscar') this.go('marco')
      if (!ready && this.state === 'Armado') this.go('marco-perdido')
      if (left && right && this.state === 'Armado' && this.quad) this.stable = { q: this.quad, t }
    }
    if (!this.faceFeed) this.see(t, o.face)
    if (this.confirm.still(t, this.state === 'Armado' && !this.manual ? this.quad : null) && this.gate.confirm) { this.confirmed = { t, used: true }; this.capture(t); return }
    if (this.state === 'Fijo') {
      // Para enmarcar otro objeto hay que retirar las manos. Así el cierre queda limpio.
      if (left || right) this.handsGone = NaN
      else if (Number.isNaN(this.handsGone)) this.handsGone = t
      else if (t - this.handsGone > .6) this.gone = true
      if (this.gone && left && right) this.another(t)
      return
    }
    if (!L || !L.assets) return
    if (t < this.gate.from || t > this.gate.to) return
    if (this.handy && !P) return
    const a = P?.a ?? this.pl.update(t, left), b = P?.b ?? this.pr.update(t, right)
    if (this.state === 'Movimiento' || this.state === 'Copia') this.move(t, L, a, b, left && pinchPoint(left), right && pinchPoint(right))
    const busy = this.state === 'Movimiento' || !!this.over
    if (this.handy) {
      if (this.state === 'Movimiento') this.over = { id: L.id, held: true }
      // Un recorte ya movido queda donde se soltó. Al volver con las dos manos abiertas empieza otro marco.
      else if (this.state === 'Copia' && (L.tGrab !== null || !this.over)) {
        if (left || right) this.handsGone = NaN; else if (Number.isNaN(this.handsGone)) this.handsGone = t; else if (t - this.handsGone > .6) this.gone = true
        if (this.gone && left && right && !a.on && !b.on) { this.settle(t - .001, L, false); this.over = null; this.another(t); return }
      }
    }
    if (this.fl.update(t, left, busy) || this.fr.update(t, right, busy)) this.remove(t)
  }
  private gone = false; private away = NaN

  private move(t: number, l: LayerTake, a: { on: boolean; lost: boolean }, b: { on: boolean; lost: boolean }, pa: Pt | null, pb: Pt | null) {
    // Mano perdida en plena manipulación: la capa espera quieta en su sitio.
    if (this.gripKey && (this.gripKey.includes('L') && !pa || this.gripKey.includes('R') && !pb)) {
      if (a.lost || b.lost) this.grip = null
      // Si la mano no vuelve, el recorte queda suelto donde estaba.
      if (this.handy) { if (Number.isNaN(this.away)) this.away = t; else if (t - this.away > .6) { this.pl.reset(); this.pr.reset(); this.release(t) } }
      return
    }
    this.away = NaN
    const near = (p: Pt | null) => !!p && inside(p, this.box(l, xfAt(l, t), this.handy ? T.reach : 90))
    let key = (a.on && pa ? 'L' : '') + (b.on && pb ? 'R' : '')
    if (!this.gripKey && key.length === 1 && !near(key === 'L' ? pa : pb)) key = ''
    const pts = [key.includes('L') ? pa! : null, key.includes('R') ? pb! : null].filter((p): p is Pt => !!p)
    // Si suelta una mano, se suelta todo, y queda donde estaba al empezar a abrir los dedos.
    if (this.handy && this.gripKey && [...this.gripKey].some(k => !key.includes(k))) {
      const o = this.gripKey.includes('L') && !a.on ? this.pl.opening : this.pr.opening, last = t - o < .6 && l.keys.filter(k => k.t < o).at(-1); if (last) l.keys.push({ t, xf: { ...last.xf } }); this.pl.drop(t, pa); this.pr.drop(t, pb); return this.release(t)
    }
    if (key !== this.gripKey || key && !this.grip) {
      if (!key) return this.release(t)
      if (!this.gripKey) this.grab(t, l)
      this.gripKey = key; this.grip = grip(pts, xfAt(l, t)); return
    }
    this.pin = pts.length === 1 ? pts[0] : null
    if (this.grip && pts.length) l.keys.push({ t, xf: manipulate(this.grip, pts) })
  }
  /** Contorno del objeto en composición. */
  box(l: LayerTake, xf: XF, pad = 26): Quad {
    const [x0, y0, x1, y1] = l.assets?.bounds ?? [0, 0, 1, 1], [w, h] = l.size, m = l.capture.mirroredPreview
    const u0 = m ? 1 - x1 : x0, u1 = m ? 1 - x0 : x1, p = pad / xf.s
    return ([[u0, y0, -1, -1], [u1, y0, 1, -1], [u1, y1, 1, 1], [u0, y1, -1, 1]] as const)
      .map(([u, v, i, j]) => place(xf, { x: (u - .5) * w + i * p, y: (v - .5) * h + j * p })) as Quad
  }
  base(l: LayerTake, xf: XF): Pt {
    const b = l.assets?.base ?? { x: .5, y: 1 }, u = l.capture.mirroredPreview ? 1 - b.x : b.x
    return place(xf, { x: (u - .5) * l.size[0], y: (b.y - .5) * l.size[1] })
  }
  private grab(t: number, l: LayerTake) {
    this.save(l); this.from = xfAt(l, t); l.keys.push({ t, xf: this.from }); l.fix = null; l.tGrab = t; this.gone = false; this.handsGone = NaN
    this.go('pinza'); this.log(t, 'tomar', l)
  }
  nearHome(l: LayerTake, t: number) {
    const a = this.base(l, xfAt(l, t)), b = this.base(l, l.home)
    return Math.hypot(a.x - b.x, a.y - b.y) <= T.magnet * W
  }
  private pin: Pt | null = null
  /** El recorte tomado se borraría si se suelta ahora. */
  leaving(t: number) { const l = this.active; return this.handy && this.state === 'Movimiento' && !!l?.assets && leaving(this.box(l, xfAt(l, t), 0), this.gripKey ? this.pin : null, W, H) }
  private release(t: number) {
    const l = this.active, bye = this.leaving(t); this.grip = null; this.gripKey = ''
    if (!l || this.state !== 'Movimiento') return
    if (bye) return this.remove(t, true) // tomarlo ya guardó su lugar anterior: deshacer lo devuelve ahí
    // En vivo no hay imán: el recorte se queda justo donde lo dejas.
    if (!this.handy && this.nearHome(l, t)) this.settle(t, l, true)
    else { this.go('soltar-lejos'); this.log(t, 'soltar', l) }
  }
  private settle(t: number, l: LayerTake, home: boolean) {
    const from = xfAt(l, t)
    l.fix = { t, from, to: home ? { ...l.home } : from }
    this.state = 'Fijo'; this.gone = false; this.handsGone = NaN; this.grip = null; this.gripKey = ''
    this.log(t, 'fijar', l)
  }

  // ── Órdenes ────────────────────────────────────────────────
  private stable: { q: Quad; t: number } | null = null
  /** Para capturar con el teclado hay que bajar una mano: el último cuadro firme sigue valiendo unos segundos. */
  captureLast(t: number): LayerTake | null {
    const s = this.stable; if (this.state !== 'Buscar' || this.manual || !s || t - s.t > 3 || t < s.t - .3) return null
    this.quad = s.q; this.state = 'Armado'; const l = this.capture(t); if (!l) { this.state = 'Buscar'; this.quad = null } return l
  }
  capture(t: number): LayerTake | null {
    const q = this.quad ?? this.manual
    if (!q || (this.state !== 'Armado' && !(this.state === 'Buscar' && this.manual))) return null
    const [sw, sh] = orientedSize(this.view), src = q.map(p => unproject(this.view, p)) as Quad
    const crop = cropBox(src, sw, sh), k = cover(this.view).s, m = this.view.mirror
    if (crop[2] < 24 || crop[3] < 24) return null
    const c = project(this.view, { x: crop[0] + crop[2] / 2, y: crop[1] + crop[3] / 2 })
    const seed = this.seed && inside(this.seed, q) ? this.seed : centroid(q)
    const cap: Capture = { id: uid('cap'), mediaTimeMs: Math.round(t * 1000), sourceSize: [sw, sh], polygonPx: src, seedPx: unproject(this.view, seed), cropPx: crop, anchorUV: { x: .5, y: 1 }, mirroredPreview: m }
    const home = { x: c.x, y: c.y, s: 1, a: 0 }, f = this.take.track.face(t)
    const avoid: { box: Box; weight: number }[] = [{ box: bounds(q), weight: 1.2 }]
    if (f) avoid.push({ box: f.box, weight: 1.5 })
    for (const s of ['left', 'right'] as const) { const h = this.take.track.hand(s, t); if (h) avoid.push({ box: bounds(h.h.slice(1)), weight: .8 }) }
    const l: LayerTake = {
      id: uid('capa'), name: `objeto-${String(this.take.layers.length + 1).padStart(2, '0')}`, capture: cap, assets: null, size: [crop[2] * k, crop[3] * k],
      home, keys: [{ t, xf: home }], mode: this.mode, lockQuad: q.map(p => ({ ...p })) as Quad, tLock: t, tOpen: t + CH.open, style: null, tStyle: null,
      skins: [], gen: null, tGrab: null, fix: null, tRemoved: null, graph: placeGraph(avoid),
    }
    this.save(l, null)
    this.take.layers.push(l); this.take.activeId = l.id; this.manual = null; this.seed = null
    { const L = this.take.track.obs.at(-1); this.stuck = { l: L?.left?.[8] ?? null, r: L?.right?.[8] ?? null, lt: t, rt: t } }
    this.state = 'Recorte'; this.stable = null; this.pl.reset(); this.pr.reset(); this.log(t, 'captura', l)
    this.hooks.onCapture(l, t)
    return l
  }
  /** Llega el recorte. Se ignora si la capa ya no existe. */
  resolveCapture(id: string, a: ObjectAssets, t?: number) {
    const l = this.take.layers.find(x => x.capture.id === id)
    if (!l || l.tRemoved !== null) return false
    // Si el recorte tarda, la red espera y conserva su coreografía completa.
    if (!l.assets && t !== undefined) l.tOpen = Math.max(l.tOpen, t + .4)
    l.assets = a; l.capture.anchorUV = a.base
    if (l.id === this.take.activeId && (this.state === 'Recorte' || this.state === 'Corregir')) this.state = a.doubt && !this.handy ? 'Corregir' : 'Copia' // con las manos en escena nadie puede pulsar «Aceptar»
    return true
  }
  /** Reemplaza el recorte por otro ya preparado, antes de tener alfa. */
  reframe(l: LayerTake, crop: [number, number, number, number]) {
    const k = cover(this.view).s, c = project(this.view, { x: crop[0] + crop[2] / 2, y: crop[1] + crop[3] / 2 })
    l.capture.cropPx = crop; l.size = [crop[2] * k, crop[3] * k]; l.home = { x: c.x, y: c.y, s: 1, a: 0 }; l.keys = [{ t: l.tLock, xf: l.home }]
  }
  accept() { if (this.state === 'Corregir') this.go('alfa') }
  style(t: number, s: StyleId): Request | null {
    const l = this.active
    // La misma palabra repetida no abre otra petición.
    if (!l || l.gen?.status === 'pending' && l.gen.styleId === s || l.style === s && l.skins.length) return null
    this.save(l)
    const r: Request = { sessionId: this.sessionId, captureId: l.capture.id, layerId: l.id, styleId: s, requestId: uid('req') }
    if (l.skins.length) l.tOpen = t + .2
    l.style = s; l.tStyle = t; l.gen = { requestId: r.requestId, styleId: s, status: 'pending', since: t }
    this.log(t, 'estilo:' + s, l); this.hooks.onStyle(l, r)
    return r
  }
  accepts(r: Request) {
    const l = this.take.layers.find(x => x.id === r.layerId)
    return r.sessionId === this.sessionId && !!l && l.tRemoved === null && l.capture.id === r.captureId && l.gen?.requestId === r.requestId && l.gen.styleId === r.styleId && l.gen.status === 'pending' ? l : null
  }
  /** Un resultado atrasado, de otra capa o de una sesión anterior se descarta. */
  resolveStyle(t: number, r: Request, s: Styled) {
    const l = this.accepts(r)
    if (!l) return false
    l.gen!.status = 'ready'
    const at = Math.max(t + .15, l.tOpen + CH.sweep)
    l.skins = l.skins.filter(k => k.at <= t).concat({ at, styled: s })
    this.log(at, 'barrido', l, undefined, s.id)
    return true
  }
  failStyle(r: Request, error: string) { const l = this.accepts(r); if (l) { l.gen!.status = 'failed'; l.gen!.error = error; l.style = l.skins.at(-1)?.styled.style ?? null } return !!l }
  cancelStyle(t: number) {
    const g = this.active?.gen
    if (g?.status !== 'pending') return null
    g.status = 'cancelled'; this.active!.style = this.active!.skins.at(-1)?.styled.style ?? null; this.log(t, 'cancelar-estilo', this.active); return g.requestId
  }
  fixHere(t: number) { const l = this.active; if (l?.assets && this.state !== 'Fijo') { this.save(l); this.settle(t, l, this.nearHome(l, t)) } }
  /** Fija en un instante marcado, siempre sobre el origen. */
  settleHome(t: number) { const l = this.active; if (l?.assets && !(l.fix && l.fix.t === t)) { l.keys = l.keys.filter(k => k.t <= t); this.settle(t, l, true) } }
  another(t: number) { this.state = 'Buscar'; this.gone = false; this.quad = this.manual = null; this.frame.since = NaN; this.confirm.reset(); this.take.rearm.push(t); this.log(t, 'otro', null) }
  select(t: number, id: string) {
    const l = this.take.layers.find(x => x.id === id && x.tRemoved === null)
    if (!l) return
    this.take.activeId = id; this.grip = null; this.gripKey = ''; this.manual = null
    this.state = l.fix ? 'Fijo' : 'Copia'; this.take.rearm.push(t)
  }
  /** Capa bajo el puntero, de arriba hacia abajo. */
  hit(t: number, p: Pt) { return [...this.take.layers].reverse().find(l => l.tRemoved === null && l.assets && inside(p, this.box(l, xfAt(l, t), 8))) ?? null }
  /** Manipulación con ratón: mismos registros que las pinzas. */
  begin(t: number) { const l = this.active; if (l?.assets && this.state !== 'Movimiento') this.grab(t, l); return l }
  put(t: number, xf: XF) { this.active?.keys.push({ t, xf }) }
  end(t: number) { this.release(t) }
  get undoAt() { return this.undoStack.at(-1)?.at ?? -1 }
  /** Borra todos los recortes. Un solo deshacer los recupera juntos. */
  removeAll(t: number, at: number) { for (const l of this.take.layers) if (l.tRemoved === null && l.assets) { this.save(l); this.undoStack.at(-1)!.at = at; l.tRemoved = t } this.cancelStyle(t); this.take.activeId = null; this.grip = null; this.gripKey = ''; this.log(t, 'borrar', null); this.another(t) }
  remove(t: number, saved = false) {
    const l = this.active; if (!l) return
    if (!saved) this.save(l); this.cancelStyle(t); l.tRemoved = t; this.take.activeId = null; this.grip = null; this.gripKey = ''; this.log(t, 'borrar', l); this.another(t)
  }
  /** Esc: primero el gesto, después la solicitud, por último la captura. */
  cancel(t: number): string | null {
    const l = this.active
    if (this.state === 'Movimiento' && l && this.from) { l.keys.push({ t, xf: this.from }); this.grip = null; this.gripKey = ''; this.go('cancelar'); return 'gesto' }
    if (this.cancelStyle(t)) return 'solicitud'
    if (l && l.fix === null) { this.remove(t); return 'captura' }
    if (this.manual) { this.manual = null; return 'marco' }
    return null
  }
  undo(t: number, layerId?: string): boolean {
    const i = layerId ? this.undoStack.findLastIndex(u => u.id === layerId) : this.undoStack.length - 1
    if (i < 0) return false
    const [u] = this.undoStack.splice(i, 1), k = this.take.layers.findIndex(l => l.id === u.id)
    if (!u.before) { if (k >= 0) this.take.layers.splice(k, 1); if (this.take.activeId === u.id) this.take.activeId = null; this.another(t); return true }
    const was = this.take.layers[k], b = u.before
    // Una petición en curso anterior ya no puede completarse sola: queda cancelada.
    if (b.gen?.status === 'pending') b.gen = { ...b.gen, status: 'cancelled' }
    b.assets = was?.assets ?? b.assets; b.keys.push({ t, xf: b.fix ? b.fix.to : xfAt(b, t) })
    if (k >= 0) this.take.layers[k] = b; else this.take.layers.push(b)
    this.take.activeId = b.id; this.state = b.fix ? 'Fijo' : b.assets ? 'Copia' : 'Recorte'; this.grip = null; this.gripKey = ''; this.log(t, 'deshacer', b)
    return true
  }
}
