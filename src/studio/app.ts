import { Windows } from '../render/windows.ts'
import { withoutHands } from '../vision/hands.ts'
import { Playhead } from '../scene/playhead.ts'
import { H, STYLES, W, type Face, type Hand, type Quad, type Source, type StyleId, type XF } from '../types.ts'
import { drawCover, pointerToComp, orientedSize, project, unproject, type Rot, type View } from '../geometry/project.ts'
import { bounds, centroid, clamp, dist, type Box } from '../geometry/quad.ts'
import { grip, manipulate, type Grip } from '../geometry/transform.ts'
import { Director, uid, type Request } from '../scene/director.ts'
import { NEUTRAL, TiltDetector, calibrate, palm, validateCalib, type ConfirmMode } from '../scene/gestures.ts'
import { Track, xfAt, type Bmp, type LayerTake, type Styled } from '../scene/take.ts'
import { Renderer, type Paint } from '../render/renderer.ts'
import { ctx, make, type Ctx } from '../render/canvas.ts'
import { DUR, DemoSource, SCENES, type DemoKind } from '../source/demo.ts'
import { LiveSource } from '../source/live.ts'
import { matchLight, plateFrom } from '../source/plate.ts'
import { FX, Portal, type FxId } from '../render/portal.ts'
import { WEAR, Wardrobe, ZONES } from '../render/wardrobe.ts'
import { waistRange } from '../render/garment.ts'
import type { Zone } from '../geometry/head.ts'
import { AMB, Ambient, type AmbId } from '../render/ambient.ts'
import { Pump, Task } from '../vision/vision.ts'
import { quadCut, MaskEdit, build, crop, seeds, segment, type Cut, type Raw } from '../vision/cutout.ts'
import type { Stroke2 } from '../vision/worker.ts'
import { fitStyled, hasRealAlpha, roomTint } from '../vision/derive.ts'
import { Recorder, type Clip } from '../recording/recorder.ts'
import { Foley } from '../audio/foley.ts'
import { buildDemo, demoView, styledFrom } from './demoTake.ts'
import { emptyScene, fromBlob, loadScene, match, saveScene, toBlob, type Adj, type Prop, type Scene, type Variant } from './library.ts'
import { EditClient } from './editClient.ts'
import { Cinematic } from '../recording/cinematic.ts'

export type StyleFrom = 'library' | 'api'
export type Note = { text: string; kind: 'info' | 'error'; at: number }
type Drag = { kind: 'rect'; a: { x: number; y: number } } | { kind: 'layer'; g: Grip } | null
const overlap = (a: Box, b: Box) => { const i = Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1])); return i / (a[2] * a[3] + b[2] * b[3] - i) }
const close = (a: Stroke2[], b: Stroke2[]) => a.length === b.length && a.every((s, i) => dist(s.pts[0], b[i].pts[0]) < .05)
/** Miniatura del centro del recorte: dice si el objeto sigue siendo el mismo aunque los dedos se muevan en el borde. */
const thumb = (f: Bmp, b: Box) => { const c = make(12, 12), g = ctx(c, true); g.drawImage(f, b[0] + b[2] * .24, b[1] + b[3] * .2, b[2] * .52, b[3] * .6, 0, 0, 12, 12); return g.getImageData(0, 0, 12, 12).data }
const alike = (a: Uint8ClampedArray, b: Uint8ClampedArray) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 48) n++; return n < a.length / 4 * .1 }
/** Al abrir o recargar se parte limpio: sin prendas ni ambiente. Solo se conservan cuando la página se reabre sola para cambiar de formato. */
const KEEP = (() => { try { return !!sessionStorage.getItem('re.abrir') } catch { return false } })()
/** Coordina fuente, visión, toma, render y grabación. La interfaz solo llama métodos de aquí. */
export class App {
  mode: Source = 'demo'; kind: DemoKind = 'planta'
  readonly canvas = document.createElement('canvas'); readonly renderer: Renderer
  demo = new DemoSource('planta'); director: Director; demoT = 0; playing = false; loop = true
  live = new LiveSource(); pump: Pump | null = null; seg: Task | null = null; visionError = ''; visionState = 'apagada'
  scene: Scene = emptyScene(); cleanFrame: Bmp | null = null; private bmpCache = new WeakMap<Blob, Promise<Bmp>>()
  rec = new Recorder(); countdown = 0; foley = new Foley(); recordAudio = false; mic: MediaStream | null = null
  cine = new Cinematic(); edits = new EditClient()
  hud = true; guides = false; styleFrom: StyleFrom = 'library'; reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  mask: MaskEdit | null = null; private raws = new Map<string, Raw>(); private pre: { raw: Raw; crop: Box; seen: number; thumb: Uint8ClampedArray; strokes: Stroke2[]; cut: Promise<Cut> } | null = null; private preBusy = false
  notes: Note[] = []; onChange: () => void = () => {}; calibrating: { until: number; faces: Face[] } | null = null; calibrated = false
  fps = 0; p95 = 0; latency = 0; private times: number[] = []; private lastRaf = 0; private lat: { t: number } | null = null
  private drag: Drag = null; private lastWarn = ''; private runT0 = performance.now(); mirrorWithTool = false
  constructor() {
    this.canvas.width = W; this.canvas.height = H; this.canvas.tabIndex = 0; this.canvas.setAttribute('aria-label', W > H ? 'Visor horizontal de la toma' : 'Visor vertical de la toma')
    this.renderer = new Renderer(this.canvas); this.director = buildDemo(this.demo)
    this.live.onFrame = t => this.frame(t); this.live.onEnd = w => { this.warn(w); this.closeVision(); this.onChange() }
    this.canvas.addEventListener('pointerdown', e => this.down(e)); this.canvas.addEventListener('pointermove', e => this.moveTo(e)); addEventListener('pointerup', e => this.up(e as PointerEvent))
    this.canvas.addEventListener('wheel', (e: WheelEvent) => this.wheel(e), { passive: false })
    loadScene().then(s => { if (s) this.useScene(s) }).catch(() => {})
    addEventListener('beforeunload', e => { if (this.rec.active || this.rec.clips.some(c => !c.saved)) e.preventDefault() })
    requestAnimationFrame(n => this.tick(n))
  }
  warn(text: string, kind: Note['kind'] = 'error') { if (text === this.lastWarn && this.notes.at(-1)?.text === text && performance.now() - this.notes.at(-1)!.at < 4000) return; this.lastWarn = text; this.notes.push({ text, kind, at: performance.now() }); if (this.notes.length > 20) this.notes.shift(); this.onChange() }

  // ── Tiempo ────────────────────────────────────────────────
  get scripted() { return this.mode === 'demo' && this.kind !== 'tres' }
  get hands() { return !!this.pump?.hand.ready && this.live.active }
  /** Instante de las órdenes manuales. */
  now() { return this.mode === 'cinematic' ? this.cine.t : this.scripted ? this.demoT : this.mode === 'demo' ? (performance.now() - this.runT0) / 1000 : this.live.now() }
  /** El visor va siempre con el mismo retardo: muestra cada cuadro de la cámara con las manos que le corresponden. */
  private shown() { if (this.mode === 'demo' || this.mode === 'cinematic') return this.now(); const n = this.live.now(); return this.hands ? this.head.at(n) : n }
  private head = new Playhead(); private lastFrame: unknown = null; private lastPaint = 0; private seenAt: number[] = []
  /** Cuadros de cámara distintos que llegan a la pantalla por segundo. */
  get videoFps() { const a = this.seenAt; return a.length > 3 && performance.now() - a.at(-1)! < 500 ? 1000 * (a.length - 1) / (a.at(-1)! - a[0]) : 0 }
  /** Sin objetos en escena, repintar el mismo cuadro de cámara solo gasta gráfica. */
  private idle() {
    if (this.mode !== 'creator' && this.mode !== 'live' || this.rec.active || !this.live.active || !['Buscar', 'Armado'].includes(this.director.state) || this.director.take.layers.length) return false
    return this.live.at(this.shown()) === this.lastFrame && performance.now() - this.lastPaint < 45
  }
  private tick(n: number) {
    requestAnimationFrame(x => this.tick(x))
    const dt = Math.min(.1, (n - this.lastRaf) / 1000); this.lastRaf = n
    if (this.scripted && this.playing) { this.demoT += dt; if (this.demoT >= DUR) { if (this.rec.active || !this.loop) { this.demoT = DUR; this.playing = false; if (this.rec.active) this.rec.stop(); this.onChange() } else this.demoT %= DUR } }
    if (!this.scripted && this.mode !== 'cinematic' && !this.hands) { const t = this.now(); this.director.observe({ t, left: null, right: null, face: null }) }
    if (this.pendingStyle) this.flushStyle()
    if (this.mode === 'cinematic') { this.cine.advance(dt); if (this.cine.busy) return }
    if (this.rec.due && !this.idle()) this.draw()
  }
  draw() {
    const t0 = performance.now(), t = this.shown(), d = this.current(); if (!d) return this.blank()
    const p: Paint = { background: () => {}, take: d.take, t, hud: this.hud, guides: this.guides && !this.rec.active, manual: d.manual ?? undefined, confirm: d.confirm.progress, count: this.frameCount(d), tag: this.mode === 'demo' ? 'SIM' : undefined, over: d.over ? { ...d.over, text: !this.rec.active } : undefined, reduced: this.reduced }
    if (this.mode === 'demo') { const f = this.demo.frame(t, this.scripted); p.background = c => c.drawImage(f, 0, 0, W, H); if (this.scripted) p.confirm = t > 1.4 && t < 1.77 ? clamp((t - 1.5) / .18) : 0 }
    else if (this.mode === 'cinematic') { if (!this.cine.ready) return this.blank(); p.background = c => this.cine.draw(c) }
    else { const f = this.live.active ? this.live.at(t) : null; if (!f) return this.blank(); const pn = performance.now(); if (f !== this.lastFrame) { this.lastFrame = f; this.seenAt.push(pn); while (pn - this.seenAt[0] > 3000) this.seenAt.shift() } this.lastPaint = pn; p.background = c => { this.live.draw(c, f); this.ambient.draw(c, t, d.take.track.obs.at(-1)); if (this.wear.active) this.drawWear(c, d, t); this.windows.draw(c, t, !this.rec.active); this.drawShot(c) }; const fx = this.handFx; if (fx !== 'no' && fx !== 'video') p.portal = c => { if (fx === 'invisible') this.fitPlate(c); this.portal.draw(c, this.portalQuads(d, t), fx, t) } }
    this.renderer.paint(p); this.drawBin(t); this.drawToast(); this.rec.frame(); this.foley.advance(d.take, t)
    if (this.lat && t >= this.lat.t - .001) { this.latency = performance.now() - this.latAt; this.lat = null }
    this.measure(t0)
  }
  private latAt = 0
  private frameCount(d: Director) { const v = this.handFx === 'video' && d.source !== 'demo' && this.mode !== 'cinematic', k = v ? this.windows.still.progress : d.confirm.mode === 'still' && !this.rec.active ? d.confirm.progress : 0; return k > .02 ? Math.ceil(3 * (1 - k)) : 0 }
  readonly ambient = (() => { const a = new Ambient(); if (KEEP) try { const s = localStorage.getItem('re.ambiente'); if (AMB.some(x => x.id === s)) a.id = s as AmbId } catch { /* sin almacenamiento */ } return a })()
  setAmbient(id: AmbId) { this.ambient.id = id; try { localStorage.setItem('re.ambiente', id) } catch { /* sin almacenamiento */ } this.onChange() }
  // ── Vestuario ─────────────────────────────────────────────
  readonly wear = (() => { const w = new Wardrobe(); try { const s = JSON.parse(localStorage.getItem('re.vestuario2') ?? '{}'); w.touchOn = s.touch === true; if (KEEP) for (const z of ZONES) if (Number.isInteger(s[z]) && s[z] > 0 && s[z] < WEAR[z].length) w.on[z] = s[z] } catch { /* sin almacenamiento */ } return w })()
  private keepWear() { try { localStorage.setItem('re.vestuario2', JSON.stringify({ touch: this.wear.touchOn, ...this.wear.on })) } catch { /* sin almacenamiento */ } if (this.wear.active) this.wear.warm(); this.onChange() }
  setWear(z: Zone | null, i = 0) { if (z) this.wear.set(z, i); else this.wear.clear(); this.keepWear() }
  setWearTouch(on: boolean) { this.wear.touchOn = on; this.wear.touch.reset(); this.keepWear() }
  private drawWear(c: Ctx, d: Director, t: number) { const l = d.take.track.hand('left', t)?.h ?? null, r = d.take.track.hand('right', t)?.h ?? null; this.wear.draw(c, t, l, r); if (!this.rec.active) this.wear.ring(c, l, r) }
  readonly portal = new Portal(); handFx: FxId | 'no' | 'video' = 'cyber'
  /** El portal acompaña el encuadre. Después de capturar deja la escena limpia para el objeto. */
  private portalQuads(d: Director, t: number): Quad[] {
    if (d.state !== 'Buscar' && d.state !== 'Armado' || this.wear.touchOn && this.wear.touch.busy) return []
    const both = !!d.take.track.hand('left', t) && !!d.take.track.hand('right', t)
    if (both) { if (this.fxMoved && !this.fxShuffle && this.handFx !== 'video' && (!this.fxUp || performance.now() - this.fxSeen > 1200)) { this.fxMoved = false; this.handFx = FX[0].id; this.onChange() } this.fxUp = true; this.fxSeen = performance.now(); if (this.fxShuffle && this.fxGone > 0 && t - this.fxGone > .4) this.nextFx(true); this.fxGone = -1 } else if (this.fxGone < 0 || t < this.fxGone) this.fxGone = t
    // El cuadro acompaña cualquier giro: solo se cierra al retirar las manos o al pellizcar con ambas.
    const s = this.seenHands, l = d.take.track.hand('left', t)?.h, r = d.take.track.hand('right', t)?.h; if (t < s.lt || t < s.rt) { s.l = s.r = null; s.lt = s.rt = -9 }
    if (l) { s.l = l; s.lt = t } if (r) { s.r = r; s.rt = t }
    // De canto, una mano se pierde un momento: su última pose espera mientras la otra siga a la vista.
    if ((l || r) && s.l && s.r && t - s.lt < .6 && t - s.rt < .6) { const pinched = (h: Hand) => dist(h[4], h[8]) < .3 * palm(h); return pinched(s.l) && pinched(s.r) ? [] : this.portal.bands.update(s.l, s.r) }
    this.portal.bands.reset(); return d.manual ? [d.manual] : []
  }
  private seenHands: { l: Hand | null; r: Hand | null; lt: number; rt: number } = { l: null, r: null, lt: -9, rt: -9 }
  // ── Capa de invisibilidad ─────────────────────────────────
  /** Fondo sin persona, orientado y sin espejo. Vive en memoria y se pierde al cerrar la página. */
  private empty: Bmp | null = null; cloak: '' | 'sal' | 'cuenta' | 'captura' = ''; cloakN = 0; private cloakRun = 0; private plateKey = ''; private fitT = 0; private offN = 0
  get hasPlate() { return !!(this.empty ?? this.cleanFrame) }
  /** Espera a que la escena quede vacía, cuenta 3, 2, 1 y promedia varios fotogramas. Si alguien vuelve a entrar, la cuenta parte de nuevo. */
  async capturePlate(): Promise<boolean> {
    if (this.cloak) { this.cloakRun++; this.cloak = ''; this.cloakN = 0; this.onChange(); return false }
    if (!this.live.active) { this.warn('Inicia la cámara antes de capturar el fondo.'); return false }
    const run = ++this.cloakRun, on = () => run === this.cloakRun && this.live.active, wait = (ms: number) => new Promise(r => setTimeout(r, ms)), snd = new AudioContext(), t0 = performance.now()
    const beep = (f: number, s = .12) => { const o = snd.createOscillator(), g = snd.createGain(); o.frequency.value = f; g.gain.setValueAtTime(.12, snd.currentTime); g.gain.exponentialRampToValueAtTime(.001, snd.currentTime + s); o.connect(g).connect(snd.destination); o.start(); o.stop(snd.currentTime + s) }
    const seen = () => { const o = this.director.take.track.obs.at(-1); return this.hands && !!o && !!(o.face || o.left || o.right) }, say = (c: App['cloak'], n = 0) => { this.cloak = c; this.cloakN = n; this.onChange() }
    try {
      for (;;) {
        say('sal'); let clear = performance.now(); while (performance.now() - clear < 900) { await wait(80); if (!on()) return false; if (seen()) clear = performance.now(); if (performance.now() - t0 > 30_000) { this.warn('Todavía veo a alguien en la escena. Sal por completo e inténtalo otra vez.'); return false } }
        let back = false; for (let n = 3; n > 0 && !back; n--) { say('cuenta', n); beep(620); for (let i = 0; i < 12 && !back; i++) { await wait(83); if (!on()) return false; back = seen() } }
        if (back) continue
        say('captura'); const fs: Bmp[] = []; for (let i = 0; i < 9 && !back; i++) { const f = this.live.ring.at(-1), b = f && this.live.freeze(f.t); if (b) fs.push(b); await wait(110); if (!on()) return false; back = seen() }
        if (back || fs.length < 5 || fs.some(f => f.width !== fs[0].width || f.height !== fs[0].height)) continue
        const p = await plateFrom(fs); if (!on()) return false; this.empty = p; this.plateKey = ''; this.offN = 0; this.portal.gain = [1, 1, 1]; this.handFx = 'invisible'; beep(1240, .4); this.warn('Fondo capturado. Vuelve y haz el cuadro con las manos. No muevas la cámara.', 'info'); return true
      }
    } finally { if (run === this.cloakRun) say(''); setTimeout(() => void snd.close(), 600) }
  }
  private small = [0, 1].map(() => ctx(make(36, 64), true))
  /** Compone el fondo con el encuadre actual y, cuatro veces por segundo, lo iguala con la luz que ve la cámara. */
  private fitPlate(c: Ctx) {
    const P = this.portal, b = this.empty ?? this.cleanFrame, v = this.live.view, [w, h] = orientedSize(v); if (!b || Math.abs(b.width / b.height - w / h) > .01) { P.plate = null; this.plateKey = ''; return }
    const key = [v.mirror, v.fx, v.fy, w, h, !!this.empty, b.width].join()
    if (key !== this.plateKey || !P.plate) { this.plateKey = key; const o = make(W, H); drawCover(ctx(o), b, { ...v, rot: 0, rawW: b.width, rawH: b.height }); P.plate = o; this.small[1].drawImage(o, 0, 0, 36, 64); this.fitT = 0 }
    const n = performance.now(); if (n - this.fitT < 250) return; const first = !this.fitT; this.fitT = n
    this.small[0].drawImage(c.canvas, 0, 0, 36, 64); const m = matchLight(this.small[0].getImageData(0, 0, 36, 64).data, this.small[1].getImageData(0, 0, 36, 64).data), k = first ? 1 : .25; const G = m.gain; if (G) P.gain = P.gain.map((g, i) => g + (G[i] - g) * k) as typeof P.gain
    this.offN = m.off > 26 ? this.offN + 1 : 0; if (this.offN === 12) this.warn('El fondo guardado ya no calza: parece que la cámara se movió. Captúralo otra vez.')
  }
  /** Como en Finger Quad: cada vez que las manos vuelven, aparece otro filtro. */
  fxShuffle = false; private fxGone = -1
  /** Lo elegido con la cabeza vale para el cuadro que está en pantalla: cada cuadro nuevo parte con el primer filtro, aunque la cabeza se haya inclinado antes de levantar las manos. Lo elegido en el panel se respeta. */
  private fxMoved = false; private fxUp = false; private fxSeen = 0
  pickFx(id: FxId | 'no' | 'video') { this.handFx = id; this.fxMoved = false }
  nextFx(skipNone = false) { this.stepFx(1, skipNone) }
  private toast = { text: '', at: -9e9 }; private tilt = new TiltDetector(); tiltOn = true
  /** Con ventanas de video, el mismo gesto elige el próximo país. */
  stepFx(dir: number, skipNone = false) {
    const V = this.windows
    if (this.handFx === 'video') { if (!V.clips.length) return; V.next = (V.next + dir + V.clips.length) % V.clips.length; V.warm(); this.toast = { text: V.clips[V.next].name, at: performance.now() }; return this.onChange() }
    const F: (FxId | 'no')[] = FX.filter(f => f.id !== 'invisible' || this.hasPlate).map(f => f.id); if (!skipNone) F.push('no')
    const i = F.indexOf(this.handFx); this.handFx = F[(i < 0 ? 0 : i + dir + F.length) % F.length]; this.toast = { text: FX.find(f => f.id === this.handFx)?.name ?? 'Sin efecto', at: performance.now() }; this.fxMoved = true; this.onChange()
  }
  /** Nombre del filtro o país por un instante. No entra en la grabación. */
  private drawToast() {
    const k = (performance.now() - this.toast.at) / 1100; if (k >= 1 || this.rec.active) return; const c = ctx(this.canvas); c.save(); c.setTransform(this.canvas.width / W, 0, 0, this.canvas.height / H, 0, 0); c.globalAlpha = Math.min(1, (1 - k) * 3)
    c.font = '700 62px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; const w = c.measureText(this.toast.text).width + 80; c.fillStyle = 'rgba(11,18,18,.78)'; c.beginPath(); c.roundRect(W / 2 - w / 2, H - 360 * H / 1920, w, 110, 55); c.fill(); c.fillStyle = '#D6FF4B'; c.fillText(this.toast.text, W / 2, H - 360 * H / 1920 + 57); c.restore()
  }
  /** Aviso rojo: si sueltas aquí, se borra. El texto no entra en la grabación. */
  private drawBin(t: number) {
    const V = this.windows, w = V.doomed, d = this.director, l = d.active, q = w ? V.shape(w) : l && d.leaving(t) ? d.box(l, xfAt(l, t), 14) : null; if (!q) return
    const c = ctx(this.canvas); c.save(); c.setTransform(this.canvas.width / W, 0, 0, this.canvas.height / H, 0, 0); c.beginPath(); q.forEach((p, i) => i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)); c.closePath(); c.fillStyle = 'rgba(255,59,48,.42)'; c.fill(); c.lineJoin = 'round'; c.lineWidth = 10; c.strokeStyle = '#FF3B30'; c.stroke()
    if (!this.rec.active) { const x = clamp(q.reduce((a, p) => a + p.x / 4, 0), 290, W - 290), y = clamp(q.reduce((a, p) => a + p.y / 4, 0), 160, H - 160); c.font = '700 46px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#FF3B30'; c.beginPath(); c.roundRect(x - 270, y - 48, 540, 96, 48); c.fill(); c.fillStyle = '#fff'; c.fillText('SUELTA PARA BORRAR', x, y + 3) } c.restore()
  }
  // ── Ventanas de video ─────────────────────────────────────
  readonly windows = new Windows()
  /** Lo que se vio al capturar queda congelado dentro del cuadro mientras se separa el recorte. */
  private shot: { d: Director; q: Quad; img: Bmp; at: number } | null = null
  private drawShot(c: Ctx) {
    const s = this.shot; if (!s) return; if (s.d !== this.director || this.director.state !== 'Recorte') { this.shot = null; return }
    const p = new Path2D(); s.q.forEach((v, i) => i ? p.lineTo(v.x, v.y) : p.moveTo(v.x, v.y)); p.closePath(); c.save(); c.save(); c.clip(p); c.drawImage(s.img, 0, 0, W, H); const e = (performance.now() - s.at) / 1000, f = Math.max(0, 1 - e / .35); if (f) { c.fillStyle = `rgba(255,255,255,${f * .9})`; c.fillRect(0, 0, W, H) }
    const b = bounds(s.q), y = b[1] + b[3] * (e * .8 % 1), g = c.createLinearGradient(0, y - 90, 0, y); g.addColorStop(0, 'rgba(214,255,75,0)'); g.addColorStop(1, 'rgba(214,255,75,.4)'); c.fillStyle = g; c.fillRect(b[0], y - 90, b[2], 90); c.restore(); c.lineWidth = 6; c.strokeStyle = '#D6FF4B'; c.stroke(p); c.restore()
  }
  private measure(t0: number) {
    void t0; this.times.push(performance.now()); while (this.times.length > 2 && this.times.at(-1)! - this.times[0] > 3000) this.times.shift()
    if (this.times.length > 20 && this.times.length % 10 === 0) { const g = this.times.slice(1).map((v, i) => v - this.times[i]).sort((a, b) => a - b); this.p95 = g[Math.floor(g.length * .95)]; this.fps = 1000 * g.length / (this.times.at(-1)! - this.times[0]) }
  }
  private blank() { const c = ctx(this.canvas); c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#0B1212'; c.fillRect(0, 0, this.canvas.width, this.canvas.height) }
  current(): Director | null { return this.mode === 'cinematic' ? this.cine.director : this.director }

  // ── Modos y fuentes ───────────────────────────────────────
  private hooks = { onCapture: (l: LayerTake, t: number) => { void this.onCapture(l, t) }, onStyle: (l: LayerTake, r: Request) => { void this.onStyle(l, r) }, onEvent: () => this.onChange() }
  private fresh(view: View, source: Source) {
    const old = this.director, d = new Director(view, source, this.hooks); if (source !== 'demo') { d.confirm.mode = old.confirm.mode; d.confirm.calib = old.confirm.calib }
    d.mode = source === 'demo' || this.cleanFrame ? 'extract' : 'copy'; d.take.track = new Track(900); this.raws.clear(); this.mask = null; this.pre = null; return d
  }
  setMode(m: Source) {
    if (this.rec.active || m === this.mode) return
    if (this.mode === 'cinematic') this.cine.playing = false
    if (m === 'demo' || m === 'cinematic') this.stopLive()
    const was = this.mode; this.mode = m; this.playing = false
    if (m === 'demo') this.setDemo(this.kind)
    else if (m !== 'cinematic' && was !== 'live' && was !== 'creator') this.director = this.fresh(this.live.view, m)
    else if (m !== 'cinematic') { this.director.source = m }
    if (m === 'creator') this.styleFrom = 'library'
    this.onChange()
  }
  setDemo(k: DemoKind) {
    this.kind = k; if (this.demo.kind !== k) this.demo = new DemoSource(k)
    this.demoT = 0; this.runT0 = performance.now(); this.director = k === 'tres' ? this.fresh(demoView, 'demo') : buildDemo(this.demo); this.onChange()
  }
  private camId: string | undefined
  async startCamera(id?: string, opened: () => void = () => {}) {
    try { this.director.confirm.mode = (localStorage.getItem('re.confirmar') as ConfirmMode | null) ?? 'still' } catch { this.director.confirm.mode = 'still' } // con las dos manos ocupadas, el cuadro quieto es lo más simple
    if (id !== this.camId) { this.camId = id; this.director.confirm.calib = NEUTRAL; this.calibrated = false } // cada cámara ve los ojos distinto
    await this.startLive(async () => { await this.live.camera(id); opened() }) }
  async openClip(f: Blob) { await this.startLive(() => this.live.file(f)) }
  private async startLive(open: () => Promise<void>) {
    if (this.mode === 'demo' || this.mode === 'cinematic') this.setMode('creator')
    try { await open(); this.director = this.fresh(this.live.view, this.mode); this.onChange(); this.portal.warm(); await this.startVision() } catch (e) { this.warn((e as Error).message) }
    this.onChange()
  }
  private async startVision() {
    this.closeVision(); this.fxUp = false; this.head.reset(); this.wear.reset(); if (this.wear.active) this.wear.warm(); this.visionState = 'cargando'; this.visionError = ''; this.onChange()
    const p = this.pump = new Pump(this.live.view, o => {
      const before = this.director.cues.length; this.head.seen(o.t, this.live.now()); const vid = this.handFx === 'video', V = this.windows, was = V.over?.held, dz = this.wear.touchOn && ['Buscar', 'Armado'].includes(this.director.state) && !was ? this.wear.hands(o.t, o.left, o.right) : null, own = this.wear.touchOn && this.wear.touch.busy; if (dz) { this.toast = { text: WEAR[dz][this.wear.on[dz]], at: performance.now() }; this.director.confirm.hold(o.t); this.keepWear() } this.director.gate.confirm = !vid; V.observe(o.t, own ? null : o.left, own ? null : o.right, vid && ['Buscar', 'Armado'].includes(this.director.state)); this.director.observe(V.over?.held || was || own ? { ...o, left: null, right: null } : o); if (this.director.state === 'Movimiento') V.sel = null; if (V.over?.held || was || own) this.director.take.track.obs[this.director.take.track.obs.length - 1] = o; this.prepare(o.t); p.clothEvery = this.wear.solid ? .55 : .1; p.faceEvery = this.wear.active ? this.wear.dressing && this.wear.solid ? .09 : .05 : this.calibrating || ['Buscar', 'Armado'].includes(this.director.state) ? .05 : .5 // sin confirmación pendiente, el rostro cede procesador al recorte
      if (this.director.cues.length > before) this.mark(o.t)
    }, e => { this.visionError = e })
    p.onFace = (t, f) => { if (this.calibrating && f) this.calibrating.faces.push(f); const d = this.director, n = d.cues.length; d.faceFeed = d.handy = true; if (this.wear.active) this.wear.see(t, f?.rot, f?.pts, this.live.view.mirror); d.see(t, f); const tl = this.tiltOn && !['Recorte', 'Movimiento'].includes(d.state) ? this.tilt.update(t, f) : 0; if (tl) { d.confirm.hold(t); this.windows.still.hold(t); this.stepFx(tl) } if (d.cues.length > n) this.mark(t) }
    p.clothRange = () => this.wear.head ? waistRange(this.wear.head, p.norm.corners()) : [0, 0]; p.onCloth = (t, r, map) => this.wear.cloth.see({ t, w: r.w, h: r.h, a: r.alpha, ref: r.ref, waist: r.waist, map }, this.wear.head)
    this.seg = new Task('segment')
    const r = await Promise.allSettled([p.hand.boot(), p.face.boot(), this.seg.boot()]); if (this.pump !== p) return
    const bad = r.map((x, i) => x.status === 'rejected' ? ['manos', 'rostro', 'recorte'][i] + ': ' + x.reason.message : '').filter(Boolean)
    this.visionState = bad.length ? 'parcial' : 'lista'; this.visionError = bad.join(' ')
    if (bad.length) this.warn('Algunos modelos no cargaron. Puedes seguir con ratón y teclado. ' + this.visionError)
  }
  private closeVision() { this.pump?.close(); this.pump = null; this.seg?.close(); this.seg = null; this.visionState = 'apagada' }
  stopLive() { this.closeVision(); this.live.stop(); this.calibrating = null }
  private slowT = 0
  /** Mientras se separa el objeto, las manos se miran menos: ese procesador acorta la espera. */
  private frame(t: number) { if (this.wear.dressing && this.wear.head && ['Buscar', 'Armado', 'Movimiento'].includes(this.director.state)) this.pump?.dress(t, long => this.live.reduced(t, long)); if (this.director.state === 'Recorte') { if (t - this.slowT < .35 && t >= this.slowT) return; this.slowT = t } this.pump?.offer(t, long => this.live.reduced(t, long)) }
  /** Cambiar encuadre invalida historial, detecciones pendientes y selección. */
  setView(v: Partial<Pick<View, 'mirror' | 'fx' | 'fy'>> & { rot?: Rot }) {
    Object.assign(this.live.view, v); Object.assign(this.scene.view, { rot: this.live.view.rot, mirror: this.live.view.mirror, fx: this.live.view.fx, fy: this.live.view.fy })
    this.live.clearRing(); this.head.reset(); this.wear.reset(); this.pump?.reset(); this.director = this.fresh(this.live.view, this.mode === 'demo' ? 'creator' : this.mode); this.onChange()
  }
  calibrate() {
    if (!this.pump?.face.ready) return this.warn('Enciende la cámara para calibrar el rostro.')
    this.calibrating = { until: performance.now() + 2000, faces: [] }; this.onChange()
    setTimeout(() => { const f = this.calibrating?.faces ?? []; this.calibrating = null; const c = calibrate(f), bad = validateCalib(c, f.length); if (bad) this.warn(bad); else { this.director.confirm.calib = c; this.calibrated = true; this.warn('Rostro calibrado. Ya puedes ensayar el gesto.', 'info') } this.onChange() }, 2050)
  }
  /** Con las manos, la captura conserva la forma del cuadro. La silueta tarda varios segundos y frena el video. */
  shape: 'cuadro' | 'silueta' = (() => { try { return localStorage.getItem('re.corte') === 'silueta' ? 'silueta' : 'cuadro' } catch { return 'cuadro' } })()
  setShape(s: 'cuadro' | 'silueta') { this.shape = s; this.pre = null; try { localStorage.setItem('re.corte', s) } catch { /* sin almacenamiento */ } this.onChange() }
  setConfirm(m: ConfirmMode) { try { localStorage.setItem('re.confirmar', m) } catch { /* sin almacenamiento */ } this.director.confirm.mode = m; this.director.confirm.reset(); this.onChange() }

  // ── Captura ───────────────────────────────────────────────
  private mark(t: number) { this.lat = { t }; this.latAt = performance.now() }
  private zone(q: Box): Box { const [w, h] = orientedSize(this.director.view); return [q[0] / w, q[1] / h, q[2] / w, q[3] / h] }
  /** Codifica el recorte mientras el marco está quieto: al confirmar solo falta la máscara. */
  private prepare(t: number) {
    const d = this.director; if (d.state !== 'Armado' || !d.quad || !this.seg?.ready || this.preBusy) return
    // Codificar el recorte ocupa la gráfica y ciega la detección hasta 2 s: con un rostro a la vista, primero está el guiño.
    if (this.handFx === 'video' || d.confirm.mode === 'still' || d.handy && this.shape === 'cuadro') return // aquí adelantarlo frenaría la cuenta
    if (this.pump?.face.ready && d.take.track.obs.at(-1)?.face) return
    const o = d.take.track.obs, a = o.at(-1), b = o.at(-6); if (!a?.left || !a.right || !b?.left || !b.right || dist(a.left[8], b.left[8]) + dist(a.right[8], b.right[8]) + dist(a.left[4], b.left[4]) + dist(a.right[4], b.right[4]) > 60) return
    const src = d.quad.map(p => unproject(d.view, p)) as Quad, seedPx = unproject(d.view, centroid(d.quad)), [w, h] = orientedSize(d.view), bb = bounds(src), m = .12, x = clamp(bb[0] - bb[2] * m, 0, w) | 0, y = clamp(bb[1] - bb[3] * m, 0, h) | 0, box: Box = [x, y, (clamp(bb[0] + bb[2] * (1 + m), 0, w) | 0) - x, (clamp(bb[1] + bb[3] * (1 + m), 0, h) | 0) - y]
    // Codificar ocupa el procesador más de un segundo: solo se repite si cambió el encuadre o lo que hay dentro.
    const same = this.pre && overlap(this.pre.crop, box) > .88; if (same && t - this.pre!.seen < 2) return
    const frame = this.live.freeze(t); if (!frame) return
    if (same && alike(this.pre!.thumb, thumb(frame, this.pre!.crop))) { this.pre!.seen = t; return }
    const raw = crop(uid('pre'), frame, box, this.cleanFrame, roomTint(frame, d.view.mirror)); raw.at = t; this.preBusy = true
    createImageBitmap(raw.image).then(b => this.seg!.call('encode', { imageId: raw.id, bitmap: b }, [b])).then(() => { if (d !== this.director || !this.seg) return; const strokes = seeds({ cropPx: box, polygonPx: src, seedPx }), cut = segment(this.seg, raw, strokes); cut.catch(() => {}); this.pre = { raw, crop: box, seen: t, thumb: thumb(frame, box), strokes, cut } }).catch(() => {}).finally(() => { this.preBusy = false })
  }
  private async onCapture(l: LayerTake, t: number) {
    const d = this.director, id = l.capture.id; this.mark(t)
    if (this.mode === 'demo') {
      const r = this.demo.cut('demo-' + id, l.capture.cropPx, l.capture.seedPx)
      if (r) { l.name = r.name; this.demoStyled.set(l.id, r.styled); d.resolveCapture(id, r.assets, t); if (!this.scripted) { const f = make(W, H); ctx(f).drawImage(this.demo.frame(t, false), 0, 0); this.raws.set(l.id, crop('demo-' + id, f, l.capture.cropPx, this.demo.clean, roomTint(this.demo.clean, false))); this.syncMask() } } else { this.warn('No hay un objeto dentro del marco. Encuadra la planta, la taza o la lámpara.'); d.cancel(t) }
      return this.onChange()
    }
    const z = this.zone(l.capture.cropPx), hits = this.mode === 'creator' ? match(this.scene.props, z) : []
    if (hits.length > 1) { this.candidates = { layer: l, props: hits }; this.warn('Hay dos objetos registrados en esa zona. Elige uno en el inspector.', 'info') }
    if (hits.length === 1) return this.useProp(l, hits[0])
    const frame = this.live.freeze(t) ?? (this.live.ring[0] ? this.live.freeze(this.live.ring[0].t) : null) // si la detección tardó, sirve el cuadro más antiguo que queda
    if (frame && d.handy) { const o = make(W, H); drawCover(ctx(o), frame, { ...d.view, rot: 0, rawW: frame.width, rawH: frame.height }); this.shot = { d, q: l.lockQuad, img: o, at: performance.now() } }
    if (!frame) { d.cancel(t); return this.warn('El fotograma de ese gesto ya no estaba disponible. Vuelve a enmarcar.') }
    let raw: Raw; const p = d.handy && this.shape === 'cuadro' ? null : this.pre
    if (p && overlap(p.crop, l.capture.cropPx) > .8 && alike(p.thumb, thumb(frame, p.crop))) { raw = p.raw; d.reframe(l, p.crop) }
    // El recorte ya se calculó mientras el marco estaba quieto: solo falta el gesto.
    const early = raw! && p && close(p.strokes, seeds(l.capture)) ? p.cut : null
    raw ??= crop(uid('raw'), frame, l.capture.cropPx, this.cleanFrame, roomTint(frame, d.view.mirror)); this.pre = null
    try { await this.cutLayer(l, raw, d, early) } catch (e) { this.warn('No se pudo separar el objeto: ' + (e as Error).message); d.cancel(this.now()) }
    this.onChange()
  }
  private async cutLayer(l: LayerTake, raw: Raw, d: Director, early: Promise<Cut> | null = null) {
    const s = seeds(l.capture), quad = d.handy && this.shape === 'cuadro'; let c = quad ? quadCut(raw, l.capture) : await (early ?? segment(this.seg, raw, s)); if (d !== this.director) return
    if (d.handy && !quad) { // los dedos que forman el cuadro no son parte del objeto
      const [cx, cy, cw, ch] = l.capture.cropPx, own = (p: { x: number; y: number }) => { const u = unproject(d.view, p); return { x: (u.x - cx) / cw * raw.w, y: (u.y - cy) / ch * raw.h } }, hs = (['left', 'right'] as const).map(k => d.take.track.hand(k, raw.at ?? l.tLock)?.h.map(own)).filter(h => !!h)
      const alpha = c.alpha.slice(), cut = withoutHands(alpha, raw.w, raw.h, hs, { x: (l.capture.seedPx.x - cx) / cw * raw.w, y: (l.capture.seedPx.y - cy) / ch * raw.h }); if (cut > 0 && cut < .7) c = { ...c, alpha } // si casi todo era mano, el objeto era la mano
    }
    this.raws.set(l.id, raw); const a = build(raw.id, raw, c, quad)
    if (d.resolveCapture(l.capture.id, a, this.now())) { this.mask = new MaskEdit(raw, c.alpha, s); if (a.doubt) this.warn(a.doubt, 'info') }
  }
  candidates: { layer: LayerTake; props: Prop[] } | null = null
  private props = new WeakMap<LayerTake, Prop>()
  /** Objeto registrado: recorte aprobado y variantes, sin red. */
  async useProp(l: LayerTake, p: Prop) {
    this.candidates = null; const d = this.director, [w, h] = orientedSize(d.view), z = p.zone, box: Box = [Math.round(z[0] * w), Math.round(z[1] * h), Math.round(z[2] * w), Math.round(z[3] * h)]
    const cut = await this.bmp(p.cut); if (d !== this.director) return
    const clean = this.cleanFrame && crop('c', this.cleanFrame, box, null).image, px = ctx(cut, true).getImageData(0, 0, cut.width, cut.height).data, alpha = new Float32Array(px.length / 4); for (let i = 0; i < alpha.length; i++) alpha[i] = px[4 * i + 3] / 255
    let cl: Bmp | null = null; if (clean) { cl = make(cut.width, cut.height); ctx(cl).drawImage(clean, 0, 0, cut.width, cut.height) }
    const f = this.live.at(this.now()), tint = f ? roomTint(f.bmp, d.view.mirror) : undefined
    const raw: Raw = { id: uid('prop'), w: cut.width, h: cut.height, image: cut, rgba: px, clean: cl, tint }
    if (!l.assets) d.reframe(l, box); l.name = p.name; this.props.set(l, p)
    d.resolveCapture(l.capture.id, build(raw.id, raw, { alpha, origin: 'prepared', doubt: null, ms: 0 }, true), this.now()); this.raws.set(l.id, raw); this.mask = new MaskEdit(raw, alpha, []); this.onChange()
  }
  propOf(l: LayerTake | null) { return l ? this.props.get(l) ?? this.scene.props.find(p => p.name === l.name) ?? null : null }
  bmp(b: Blob) { let p = this.bmpCache.get(b); if (!p) { p = fromBlob(b); this.bmpCache.set(b, p) } return p }
  /** Vuelve a derivar las vistas del objeto tras editar la máscara. */
  applyMask(doubt: string | null = null) {
    const l = this.director.active, m = this.mask; if (!l || !m) return
    const a = build(uid('mask'), m.raw, { alpha: m.alpha, origin: 'local', doubt, ms: 0 }, true); a.maskOrigin = l.assets?.maskOrigin ?? 'local'
    this.director.resolveCapture(l.capture.id, a, this.now()); const last = l.skins.at(-1)
    if (last && last.styled.origin === 'local') last.styled = this.localStyle(l, last.styled.style)
    this.onChange()
  }

  // ── Estilo ────────────────────────────────────────────────
  private demoStyled = new Map<string, Bmp>()
  private localStyle(l: LayerTake, s: StyleId): Styled { return styledFrom(uid('fx'), s, 'local', this.renderer.mat.bakeLocal(l.assets!, s)) }
  style(s: StyleId) {
    const d = this.director; if (this.scripted || this.mode === 'cinematic') return
    if (!d.active) return this.warn('Primero enmarca y captura un objeto.', 'info')
    if (!d.active.assets) { this.pendingStyle = { id: d.active.id, s }; return }
    d.style(this.now(), s); this.onChange()
  }
  private pendingStyle: { id: string; s: StyleId } | null = null
  private async onStyle(l: LayerTake, r: Request) {
    const d = this.director
    try {
      if (this.styleFrom === 'api' && this.mode !== 'creator') {
        const img = await this.edits.request({ requestId: r.requestId, captureId: r.captureId, styleId: r.styleId, subject: /planta/i.test(l.name) ? 'planta' : 'objeto', image: await toBlob(l.assets!.orig) }, () => this.onChange())
        if (!d.accepts(r)) return
        const b = await fromBlob(img.blob); if (!hasRealAlpha(b)) throw new Error('La imagen recibida no tiene fondo transparente real. Rechazada.')
        this.lastResult = { layer: l.id, style: r.styleId, blob: img.blob, simulated: img.simulated }
        d.resolveStyle(this.now(), r, styledFrom(r.requestId, r.styleId, img.simulated ? 'demo' : 'api', fitStyled(b, l.assets!)))
      } else {
        const v = this.propOf(l)?.variants.find(v => v.style === r.styleId)
        if (v) { const b = await this.bmp(v.blob); d.resolveStyle(this.now(), r, styledFrom(v.id, v.style, v.origin, fitStyled(b, l.assets!, v.adj))) }
        else if (this.mode === 'demo' && r.styleId === 'cyberpunk' && this.demoStyled.has(l.id)) d.resolveStyle(this.now(), r, styledFrom('demo-' + l.id, 'cyberpunk', 'demo', this.demoStyled.get(l.id)!))
        else d.resolveStyle(this.now(), r, this.localStyle(l, r.styleId))
      }
    } catch (e) { if (d.failStyle(r, (e as Error).message)) this.warn((e as Error).message) }
    this.onChange()
  }
  /** Textura preparada para Cinematic. Sin ella se usa el efecto local. */
  cineTexture: { id: string; name: string; origin: Variant['origin']; blob: Blob; adj: Adj } | null = null
  async setCineTexture(x: Blob | Variant | null) {
    if (x instanceof Blob) { const b = await fromBlob(x); if (!hasRealAlpha(b)) throw new Error('La imagen no tiene fondo transparente real. Expórtala como PNG con alfa.'); this.cineTexture = { id: uid('tex'), name: (x as File).name ?? 'PNG importado', origin: 'prepared', blob: x, adj: { s: 1, dx: 0, dy: 0, r: 0 } } }
    else { this.cineTexture = x && { id: x.id, name: styleName(x.style), origin: x.origin, blob: x.blob, adj: x.adj }; if (x) this.cine.style = x.style }
    await this.cine.retexture()
  }
  lastResult: { layer: string; style: StyleId; blob: Blob; simulated: boolean } | null = null
  /** Guarda el resultado aprobado como variante del objeto. */
  async keepResult() { const r = this.lastResult, l = this.director.take.layers.find(x => x.id === r?.layer); if (!r || !l) return; const p = await this.register(l); this.setVariant(p, { id: uid('var'), style: r.style, origin: r.simulated ? 'demo' : 'api', blob: r.blob, adj: { s: 1, dx: 0, dy: 0, r: 0 } }); this.lastResult = null; this.warn(`Variante guardada en ${p.name}.`, 'info') }
  rejectResult() { const r = this.lastResult; if (!r) return; this.director.undo(this.now(), r.layer); this.lastResult = null; this.onChange() }

  // ── Biblioteca Creator ────────────────────────────────────
  useScene(s: Scene) { this.scene = s; Object.assign(this.live.view, s.view); this.cleanFrame = null; if (s.clean) void fromBlob(s.clean).then(b => { this.cleanFrame = b; if (this.mode !== 'demo') this.director.mode = 'extract'; this.onChange() }); this.onChange() }
  async takeReference(which: 'clean' | 'present') {
    const f = this.live.ring.at(-1), b = f && this.live.freeze(f.t); if (!b) return this.warn('Enciende la cámara o abre un clip antes de guardar la referencia.')
    const blob = await toBlob(b); this.scene[which] = blob; if (which === 'clean') { this.cleanFrame = b; this.director.mode = 'extract' }
    if (this.scene.clean && this.scene.present) this.checkRefs().catch(() => {}); this.warn(which === 'clean' ? 'Fondo limpio guardado. No muevas la cámara.' : 'Objeto presente guardado.', 'info')
  }
  /** Si las esquinas difieren, la cámara se movió y el modo extraer dejaría un doble borde. */
  private async checkRefs() {
    const [a, b] = await Promise.all([this.bmp(this.scene.clean!), this.bmp(this.scene.present!)]), d = [a, b].map(x => { const c = make(32, 32), g = ctx(c, true); g.drawImage(x, 0, 0, 32, 32); return g.getImageData(0, 0, 32, 32).data }); let n = 0
    for (let i = 0; i < 1024; i++) if (Math.abs(d[0][4 * i] - d[1][4 * i]) + Math.abs(d[0][4 * i + 1] - d[1][4 * i + 1]) + Math.abs(d[0][4 * i + 2] - d[1][4 * i + 2]) > 60) n++
    if (n > 420) { this.director.mode = 'copy'; this.warn('El fondo limpio y el objeto presente no coinciden: parece que la cámara o la luz cambiaron. Volví al modo copiar.') }
  }
  async register(l = this.director.active): Promise<Prop> {
    if (!l?.assets) throw new Error('Captura un objeto primero.')
    const old = this.props.get(l); if (old) { old.cut = await toBlob(l.assets.orig); this.onChange(); return old }
    const n = l.name.startsWith('objeto') ? `planta-${String(this.scene.props.length + 1).padStart(2, '0')}` : l.name, p: Prop = { id: uid('prop'), name: n, zone: this.zone(l.capture.cropPx), cut: await toBlob(l.assets.orig), variants: [] }
    this.scene.props.push(p); l.name = n; this.props.set(l, p); this.onChange(); return p
  }
  setVariant(p: Prop, v: Variant) { p.variants = p.variants.filter(x => x.style !== v.style).concat(v); this.onChange() }
  async importVariant(f: Blob, s: StyleId) {
    const l = this.director.active; if (!l?.assets) return this.warn('Captura el objeto al que pertenece la variante.', 'info')
    try {
      const b = await fromBlob(f); if (!hasRealAlpha(b)) return this.warn('La imagen no tiene fondo transparente real. Expórtala como PNG con alfa.')
      const p = await this.register(l), v: Variant = { id: uid('var'), style: s, origin: 'prepared', blob: f, adj: { s: 1, dx: 0, dy: 0, r: 0 } }; this.setVariant(p, v); this.apply(l, v); this.warn(`Variante ${s} lista en ${p.name}.`, 'info')
    } catch (e) { this.warn('No se pudo leer la imagen: ' + (e as Error).message) }
  }
  private apply(l: LayerTake, v: Variant) { if (l.skins.at(-1)?.styled.style === v.style) void this.adjust(v.adj); else this.style(v.style) }
  async adjust(a: Partial<Adj>) {
    const l = this.director.active, sk = l?.skins.at(-1), v = this.propOf(l)?.variants.find(x => x.style === sk?.styled.style); if (!l?.assets || !sk || !v) return
    Object.assign(v.adj, a); const b = await this.bmp(v.blob); sk.styled = styledFrom(v.id + JSON.stringify(v.adj), v.style, v.origin, fitStyled(b, l.assets, v.adj)); this.onChange()
  }
  async save() { try { await saveScene(this.scene); this.warn(`Escena «${this.scene.name}» guardada en este navegador.`, 'info') } catch (e) { this.warn('No se pudo guardar: ' + (e as Error).message) } }

  // ── Órdenes ───────────────────────────────────────────────
  confirm() {
    const d = this.director; if (this.scripted) { this.toggle(); return } if (this.mode === 'cinematic') { this.cine.playing = !this.cine.playing; return this.onChange() }
    const t = this.shown()
    if (this.handFx === 'video' && this.live.active) { if (d.manual) { this.windows.add(d.manual, t); d.manual = null } else if (!this.windows.now(t)) this.warn(this.windows.clips.length ? 'Forma un cuadro con los dedos para abrir un video.' : 'Todavía no hay videos. Agrega los tuyos en «Ventanas de video».', 'info'); return this.onChange() }
    if (d.captureLast(t)) { /* el último cuadro firme */ } else if (d.state === 'Armado' || d.manual) { if (!d.capture(t)) this.warn('El marco todavía no es válido. Ábrelo un poco más.', 'info') } else if (d.state === 'Corregir') d.accept(); else if (d.state === 'Recorte') this.warn('Ya capturé. Estoy separando el recorte, tarda unos segundos.', 'info'); else if (['Copia', 'Movimiento', 'Fijo'].includes(d.state)) this.warn('No capturé: ya hay un recorte en escena. Pulsa N para enmarcar otro.', 'info'); else if (d.state === 'Buscar') this.warn(this.hands ? 'No capturé: todavía no hay un cuadro. Fórmalo con índices y pulgares hasta que diga que está listo.' : 'Arrastra un rectángulo alrededor del objeto.', 'info'); this.onChange()
  }
  fix() { if (this.scripted) return; this.director.fixHere(this.now()); this.onChange() }
  private bulk = -1
  /** Quita recortes y ventanas de una vez. Ctrl Z los devuelve juntos. */
  removeAll() { if (this.scripted) return; const at = performance.now(), n = this.director.take.layers.filter(l => l.tRemoved === null && l.assets).length + this.windows.items.length; if (!n) return this.warn('No hay nada en pantalla para quitar.', 'info'); const g = this.director.active?.gen; if (g?.status === 'pending') this.edits.cancel(g.requestId); this.bulk = at; this.director.removeAll(this.now(), at); this.windows.removeAll(at); this.mask = null; this.warn('Pantalla limpia. Ctrl Z lo recupera.', 'info'); this.onChange() }
  remove() { if (this.scripted) return; const V = this.windows, w = V.items.find(x => x.id === V.sel) ?? (this.director.active ? null : V.items.at(-1)); if (w) { V.remove(w); return this.onChange() } const g = this.director.active?.gen; if (g?.status === 'pending') this.edits.cancel(g.requestId); this.director.remove(this.now()); this.mask = null; this.onChange() }
  undo(id?: string) {
    if (this.scripted) return; const t = this.now(), V = this.windows, D = this.director, at = Math.max(V.undoAt, D.undoAt)
    if (!id && V.undoAt >= 0 && V.undoAt === at) { V.undo(); while (D.undoAt === at) D.undo(t); this.syncMask(); return this.onChange() }
    if (!id && at >= 0 && at === this.bulk) { while (D.undoAt === at) D.undo(t); this.syncMask(); return this.onChange() }
    const own = id ?? this.director.active?.id; if (!(own && this.director.undo(t, own)) && (id || !this.director.undo(t))) this.warn('No queda nada por deshacer.', 'info'); this.syncMask(); this.onChange() }
  cancel() { if (this.scripted) return; const g = this.director.active?.gen, r = this.director.cancel(this.now()); if (r === 'solicitud' && g) this.edits.cancel(g.requestId); this.drag = null; this.candidates = null; this.onChange() }
  select(id: string) { this.director.select(this.now(), id); this.syncMask(); this.onChange() }
  private syncMask() { const l = this.director.active, r = l && this.raws.get(l.id); if (!l?.assets || !r) { this.mask = null; return } const d = ctx(l.assets.orig, true).getImageData(0, 0, r.w, r.h).data, a = new Float32Array(r.w * r.h); for (let i = 0; i < a.length; i++) a[i] = d[4 * i + 3] / 255; this.mask = new MaskEdit(r, a, seeds(l.capture)) }
  /** Otro objeto, conservando los ya fijados. */
  another() { if (!this.scripted) { this.director.another(this.now()); this.mask = null; this.onChange() } }
  /** Repite la escena. La biblioteca y las variantes quedan intactas. */
  reset() {
    this.edits.cancelAll(); this.lastResult = null
    if (this.scripted) { this.demoT = 0; this.playing = true } else if (this.mode === 'demo') this.setDemo(this.kind); else if (this.mode === 'cinematic') this.cine.seek(0)
    else { const m = this.director.mode; this.live.rezero(); this.pump?.reset(); this.director = this.fresh(this.live.view, this.mode); this.director.mode = m }
    this.renderer.mat.sweep(); this.onChange()
  }
  toggle() { if (this.mode === 'cinematic') this.cine.playing = !this.cine.playing; else { if (this.demoT >= DUR) this.demoT = 0; this.playing = !this.playing } this.onChange() }
  seek(t: number) { if (this.mode === 'cinematic') this.cine.seek(t); else { this.playing = false; this.demoT = clamp(t, 0, DUR) } this.onChange() }

  // ── Puntero ───────────────────────────────────────────────
  private pt(e: PointerEvent | WheelEvent) { return pointerToComp(this.canvas.getBoundingClientRect(), e.clientX, e.clientY, W, H) }
  private down(e: PointerEvent) {
    if (this.scripted || e.button) return; if (this.mode === 'cinematic') { const p = this.pt(e); this.drag = { kind: 'rect', a: p }; return }
    const d = this.director, p = this.pt(e), t = this.now(), l = d.hit(t, p); this.canvas.setPointerCapture(e.pointerId)
    if (!l && this.windows.down(p)) return
    if (l) { this.windows.sel = null; if (l.id !== d.take.activeId) this.select(l.id); this.drag = { kind: 'layer', g: grip([p], xfAt(l, t)) }; return }
    if (d.manual && !e.shiftKey && Math.abs(p.x - (d.manual[0].x + d.manual[1].x) / 2) < (d.manual[1].x - d.manual[0].x) / 2 && Math.abs(p.y - (d.manual[0].y + d.manual[3].y) / 2) < (d.manual[3].y - d.manual[0].y) / 2) { d.seed = p; return this.onChange() }
    if (d.state === 'Fijo') this.another(); if (d.state === 'Buscar' || d.state === 'Armado') this.drag = { kind: 'rect', a: p }
  }
  private rect(a: { x: number; y: number }, b: { x: number; y: number }): Quad { const x0 = clamp(Math.min(a.x, b.x), 0, W), x1 = clamp(Math.max(a.x, b.x), 0, W), y0 = clamp(Math.min(a.y, b.y), 0, H), y1 = clamp(Math.max(a.y, b.y), 0, H); return [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }] }
  private moveTo(e: PointerEvent) {
    if (this.windows.move(this.pt(e))) return
    if (!this.drag) return; const p = this.pt(e), d = this.director
    if (this.drag.kind === 'rect') { const q = this.rect(this.drag.a, p); if (dist(this.drag.a, p) > 24) { if (this.mode === 'cinematic') this.cine.manual(q); else { d.manual = q; d.seed = null } } }
    else { if (d.state !== 'Movimiento') { if (dist(this.drag.g.p[0], p) < 6) return; d.begin(this.now()); this.onChange() } d.put(this.now(), manipulate(this.drag.g, [p])) }
  }
  private up(e: PointerEvent) {
    if (this.windows.up()) return
    const g = this.drag; this.drag = null; if (!g) return
    if (g.kind === 'rect' && this.handFx === 'video' && this.live.active && this.director.manual) { this.windows.add(this.director.manual, this.now()); this.director.manual = null; return this.onChange() }
    if (g.kind === 'layer') { if (this.director.state === 'Movimiento') this.director.end(this.now()) }
    else if (this.mode === 'demo' && dist(g.a, this.pt(e)) < 24) { const o = this.demo.objectAt(g.a); if (o) { const h = { planta: 420, taza: 190, lampara: 350 }[o.name] * o.s, w = { planta: 215, taza: 110, lampara: 122 }[o.name] * o.s; this.director.manual = this.rect({ x: o.x - w, y: o.y - h }, { x: o.x + w, y: o.y + 26 }) } }
    this.onChange()
  }
  private wheel(e: WheelEvent) {
    const l = this.director.active; if (this.scripted || this.mode === 'cinematic' || !l?.assets) return; e.preventDefault()
    const t = this.now(), xf: XF = { ...xfAt(l, t) }, v = (e.deltaY || e.deltaX) * (e.deltaMode ? 30 : 1); if (this.director.state !== 'Movimiento') this.director.begin(t)
    if (e.shiftKey) xf.a += v * .0012; else xf.s = clamp(xf.s * Math.exp(-v * .0011), .25, 4); this.director.put(t, xf); clearTimeout(this.wheelT); this.wheelT = window.setTimeout(() => { if (this.director.state === 'Movimiento' && !this.drag) this.director.end(this.now()); this.onChange() }, 260)
  }
  private wheelT = 0

  // ── Grabación ─────────────────────────────────────────────
  setQuality(w: number) { if (this.rec.active) return; const l = w * 16 / 9; this.canvas.width = W > H ? l : w; this.canvas.height = W > H ? w : l; this.onChange() }
  async record(): Promise<Clip | null> {
    if (this.cloak) { this.warn('Espera a que termine la captura del fondo.', 'info'); return null }
    if (this.rec.active) { this.rec.stop(); return null } if (this.countdown) { this.countdown = 0; this.onChange(); return null }
    if (this.mode === 'cinematic') { this.warn('En Cinematic usa «Exportar»: procesa cada fotograma del archivo.', 'info'); return null }
    if (this.mode !== 'demo' && !this.live.active) { this.warn('Enciende la cámara antes de grabar.'); return null }
    if (this.scripted) { this.playing = false; this.demoT = 0 } else if (this.mode === 'creator') this.reset()
    void this.rec.check(this.canvas)
    for (let n = 3; n > 0; n--) { this.countdown = n; this.onChange(); await new Promise(r => setTimeout(r, 1000)); if (!this.countdown) return null }
    this.countdown = 0; if (this.scripted) this.draw()
    try {
      const audio = [this.recordAudio ? this.foley.track() : null, this.mic?.getAudioTracks()[0]?.clone() ?? null], mix = audio.filter(Boolean).length > 1 ? this.mixTracks(audio as MediaStreamTrack[]) : audio.find(Boolean) ?? null
      const p = this.rec.start(this.canvas, [mix], 30, () => { if (this.scripted) { this.demoT = 0; this.playing = true } }); this.onChange(); const c = await p, kept = this.rec.frames / Math.max(1, c.seconds * this.rec.fps); audio.forEach(a => a?.stop()); if (this.rec.frames && kept < .9) this.warn(`La toma perdió ${Math.round((1 - kept) * 100)} % de los cuadros: la gráfica estaba ocupada. Cierra OBS u otras ventanas con video, o graba a 720.`); this.onChange(); return c
    } catch (e) { this.warn((e as Error).message); this.playing = false; return null }
  }
  private mixTracks(t: MediaStreamTrack[]) { const c = new AudioContext(), o = c.createMediaStreamDestination(); t.forEach(k => c.createMediaStreamSource(new MediaStream([k])).connect(o)); return o.stream.getAudioTracks()[0] }
  async setMic(on: boolean) { if (!on) { this.mic?.getTracks().forEach(t => t.stop()); this.mic = null } else { try { this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false } }) } catch { this.warn('No se pudo usar el micrófono. El teclado sigue funcionando.') } } this.onChange() }
  sceneName() { return this.mode === 'demo' ? SCENES[this.kind].name : this.scene.name }
  /** Recursos vivos, para comprobar que no crecen. */
  resources() { return { textures: this.renderer.mat.textures, ring: this.live.ring.length, tracks: this.live.stream?.getTracks().length ?? 0, layers: this.director.take.layers.length, raws: this.raws.size, clips: this.rec.clips.length } }
  /** Tras resolver un recorte, aplica el estilo que se pidió mientras tanto. */
  flushStyle() { const p = this.pendingStyle, l = this.director.active; if (p && l?.id === p.id && l.assets) { this.pendingStyle = null; this.style(p.s) } }
}
export const styleName = (s: StyleId | null) => STYLES.find(x => x.id === s)?.name ?? 'Sin estilo'
export { project }
