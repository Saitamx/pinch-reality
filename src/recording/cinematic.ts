import { ALL_FORMATS, BlobSource, Input, VideoSampleSink, type InputAudioTrack, type VideoSample } from 'mediabunny'
import { H, W, type Observation, type Quad, type StyleId } from '../types.ts'
import { cover, type View } from '../geometry/project.ts'
import { clamp, ease } from '../geometry/quad.ts'
import { CH, Director } from '../scene/director.ts'
import type { Bmp, ObjectAssets, Styled } from '../scene/take.ts'
import { ctx, make, type Ctx } from '../render/canvas.ts'
import type { Paint } from '../render/renderer.ts'
import { Normalizer, Task } from '../vision/vision.ts'
import { quadFrom } from '../scene/gestures.ts'
export type Marks = { lock: number | null; open: number; sweep: number; grab: number | null; fix: number | null }
export const MARKS: [keyof Marks, string][] = [['lock', 'Guiño'], ['open', 'Red'], ['sweep', 'Barrido'], ['grab', 'Escala'], ['fix', 'Fijación']]
export type Project = { formato: 'reality-editor-cine/1'; file: { name: string; size: number }; view: Pick<View, 'mirror' | 'fx' | 'fy'>; marks: Marks; style: StyleId; quad: Quad | null; autoMove: boolean; seed: number; mode: 'copy' | 'extract'; obs: Observation[] }
export type Providers = { cut: (d: Director, frame: Bmp, clean: Bmp | null) => Promise<ObjectAssets>; style: (a: ObjectAssets, s: StyleId) => Promise<Styled> }
const round = (v: unknown) => typeof v === 'number' ? Math.round(v * 100) / 100 : v
/** La toma se reconstruye desde marcadores, detecciones y activos. El mismo instante da siempre el mismo estado. */
export class Cinematic {
  file: File | null = null; private input: Input | null = null; private sink: VideoSampleSink | null = null; audio: InputAudioTrack | null = null
  view: View = { rawW: 1, rawH: 1, rot: 0, mirror: false, outW: W, outH: H, fx: .5, fy: .5 }
  duration = 0; fps = 30; codec = ''; t = 0; playing = false; busy = false; progress = 0; status = ''
  obs: Observation[] = []; marks: Marks = { lock: null, open: 0, sweep: 0, grab: null, fix: null }; style: StyleId = 'cyberpunk'; quad: Quad | null = null; autoMove = false; seed = 7; mode: 'copy' | 'extract' = 'copy'; cleanT: number | null = null
  director: Director | null = null; providers: Providers | null = null; onChange: () => void = () => {}
  private sample: VideoSample | null = null; private iter: AsyncGenerator<VideoSample, void, unknown> | null = null; private pulling = false; private want: number | null = null; private seeking = false; private build = 0
  private cutCache = new Map<string, ObjectAssets>(); private styleCache = new Map<string, Styled>(); detections = 0
  get ready() { return !!this.sample }
  async load(f: File) {
    this.close(); const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(f) })
    try {
      const v = await input.getPrimaryVideoTrack(); if (!v) throw new Error('El archivo no contiene video.')
      if (!await v.canDecode()) throw new Error(`El navegador no puede leer este video (${await v.getCodec() ?? 'códec desconocido'}). Crea una copia intermedia en MP4 H.264 y ábrela aquí.`)
      this.input = input; this.file = f; this.sink = new VideoSampleSink(v); this.audio = await input.getPrimaryAudioTrack(); this.codec = await v.getCodec() ?? ''
      // El tamaño de despliegue ya incluye el giro guardado en los metadatos.
      this.view.rawW = await v.getDisplayWidth(); this.view.rawH = await v.getDisplayHeight(); this.duration = await input.computeDuration([v]); this.fps = Math.min(60, Math.round((await v.computeFrameRateMetrics({ skipLiveWait: true } as any).catch(() => null) as any)?.averageFrameRate ?? 30) || 30)
      this.obs = []; this.marks = { lock: null, open: 0, sweep: 0, grab: null, fix: null }; this.quad = null; this.cutCache.clear(); this.styleCache.clear(); this.director = this.empty(); await this.go(0)
    } catch (e) { input.dispose(); this.input = null; this.file = null; throw e instanceof Error && !/format/i.test(e.message) ? e : new Error('No reconozco el formato de este archivo. Usa MP4, MOV o WebM.') }
  }
  private empty() { return new Director(this.view, 'cinematic', { onCapture: () => {}, onStyle: () => {} }, this.seed) }
  close() { this.build++; this.playing = false; this.sample?.close(); this.sample = null; void this.iter?.return(); this.iter = null; this.input?.dispose(); this.input = null; this.sink = null; this.file = null; this.director = null }
  // ── Reproducción ───────────────────────────────────────────
  private set(s: VideoSample | null) { if (!s) return; if (this.sample !== s) this.sample?.close(); this.sample = s }
  private async go(t: number) { const s = await this.sink?.getSample(t + 1e-4); this.set(s ?? null) }
  seek(t: number) { this.t = clamp(t, 0, Math.max(0, this.duration - .001)); void this.iter?.return(); this.iter = null; this.want = this.t; if (!this.seeking) { this.seeking = true; void (async () => { while (this.want !== null) { const w = this.want; this.want = null; await this.go(w).catch(() => {}) } this.seeking = false })() } }
  advance(dt: number) {
    if (!this.playing || !this.sink || this.seeking) return
    this.iter ??= this.sink.samples(this.t); this.t += dt
    if (this.t >= this.duration) { this.playing = false; this.seek(this.duration - .02); return this.onChange() }
    if (this.pulling || this.sample && this.sample.timestamp + this.sample.duration > this.t) return
    this.pulling = true; const it = this.iter
    void (async () => { for (;;) { const r = await it.next(); if (r.done) break; if (it !== this.iter) { r.value.close(); break } this.set(r.value); if (r.value.timestamp + r.value.duration > this.t) break } })().catch(() => {}).finally(() => { this.pulling = false })
  }
  private drawSample(c: Ctx, s: VideoSample) { const v = this.view, { s: k, ox, oy } = cover(v); c.save(); if (v.mirror) c.transform(-1, 0, 0, 1, W, 0); s.draw(c, ox, oy, v.rawW * k, v.rawH * k); c.restore() }
  draw(c: Ctx) { if (this.sample) this.drawSample(c, this.sample) }
  async frameAt(t: number): Promise<Bmp> { const s = await this.sink!.getSample(t + 1e-4); if (!s) throw new Error('No hay fotograma en ese instante.'); const c = make(this.view.rawW, this.view.rawH); s.draw(ctx(c), 0, 0, this.view.rawW, this.view.rawH); s.close(); return c }
  // ── Detección ──────────────────────────────────────────────
  /** Una pasada sobre una copia reducida. El resultado se guarda y se reutiliza. */
  async analyze(hand = new Task('hand'), face = new Task('face')) {
    if (!this.sink || this.busy) return
    this.busy = true; this.playing = false; this.progress = 0; this.status = 'Cargando modelos'; this.onChange()
    try {
      const r = await Promise.allSettled([hand.boot(), face.boot()]); if (r[0].status === 'rejected') throw new Error('Sin modelo de manos: ' + r[0].reason.message)
      this.status = 'Detectando gestos'; const n = new Normalizer(this.view), out: Observation[] = [], [w, h] = [this.view.rawW, this.view.rawH], k = Math.min(1, 640 / Math.max(w, h)), small = new OffscreenCanvas(Math.round(w * k), Math.round(h * k)), g = small.getContext('2d')!, step = 1 / 31; let last = -1
      for await (const s of this.sink.samples()) {
        const t = s.timestamp; if (t - last < step) { s.close(); continue } last = t
        s.draw(g, 0, 0, small.width, small.height); s.close(); const [a, b] = await Promise.all([createImageBitmap(small), createImageBitmap(small)])
        const [hr, fr] = await Promise.all([hand.call('detect', { bitmap: a, ms: t * 1000 }, [a]), face.ready ? face.call('detect', { bitmap: b, ms: t * 1000 }, [b]) : (b.close(), { face: null })])
        out.push({ t, ...n.hands(hr.hands, t), face: n.face(fr.face) }); this.detections++; this.progress = t / this.duration; if (out.length % 10 === 0) this.onChange()
      }
      this.obs = out; this.suggest()
    } finally { hand.close(); face.close(); this.busy = false; this.status = ''; this.onChange() }
    await this.rebuild()
  }
  /** Marcadores iniciales a partir de los mismos detectores en vivo. */
  suggest() {
    const d = new Director(this.view, 'cinematic', { onCapture: () => {}, onStyle: () => {} }, this.seed); let armed: number | null = null, lock: number | null = null
    for (const o of this.obs) { d.observe(o); if (d.state === 'Armado' && armed === null) armed = o.t; if (d.cues.some(c => c.event === 'captura')) { lock = o.t; break } }
    lock ??= armed !== null ? armed + .5 : null; if (lock !== null) this.setLock(lock); const L = this.marks.lock
    if (L === null) return
    const pinch = this.obs.filter(o => o.t > L + .3 && [o.left, o.right].some(h => h && Math.hypot(h[4].x - h[8].x, h[4].y - h[8].y) < .28 * Math.max(Math.hypot(h[5].x - h[17].x, h[5].y - h[17].y), .55 * Math.hypot(h[0].x - h[9].x, h[0].y - h[9].y))))
    this.marks.grab = pinch.length > 4 ? pinch[0].t : null; this.marks.fix = pinch.length > 4 ? Math.min(this.duration, pinch.at(-1)!.t + .05) : null
  }
  setLock(t: number) { const m = this.marks, d = m.lock === null ? null : t - m.lock; m.lock = t; m.open = d === null ? t + CH.open : m.open + d; m.sweep = d === null ? t + CH.open + CH.sweep : m.sweep + d }
  async mark(k: keyof Marks, t: number | null) {
    if (t !== null) t = clamp(t, 0, this.duration)
    if (k === 'lock') { if (t !== null) this.setLock(t) } else if (k === 'grab' || k === 'fix') this.marks[k] = t; else if (t !== null) this.marks[k] = t
    const m = this.marks; if (m.lock !== null) { m.open = Math.max(m.open, m.lock + .1); m.sweep = Math.max(m.sweep, m.open + .3); if (m.grab !== null) m.grab = Math.max(m.grab, m.lock + .2); if (m.fix !== null) m.fix = Math.max(m.fix, (m.grab ?? m.lock) + .2) }
    await this.rebuild()
  }
  manual(q: Quad) { this.quad = q; if (this.director && this.marks.lock === null) this.director.manual = q; clearTimeout(this.mt); this.mt = window.setTimeout(() => { if (this.marks.lock === null) this.setLock(this.t); void this.rebuild() }, 350) }
  private mt = 0
  /** Reemplaza la textura con las mismas detecciones y el mismo recorte. */
  retexture() { this.styleCache.clear(); return this.rebuild() }
  /** Cambiar un marcador o una textura no vuelve a detectar. */
  async rebuild() {
    const id = ++this.build, m = this.marks, P = this.providers, d = this.empty(); d.mode = this.mode; d.gate = { confirm: false, from: m.grab ?? Infinity, to: m.fix ?? Infinity }
    const list = this.obs.length ? this.obs : Array.from({ length: Math.ceil(this.duration * 30) }, (_, i): Observation => ({ t: i / 30, left: null, right: null, face: null }))
    let done = m.lock === null, fixed = false
    try {
      for (const o of list) {
        d.observe(o)
        if (!done && o.t >= m.lock! - 1e-6) {
          done = true; const q = this.quad ?? (o.left && o.right ? quadFrom(o.left, o.right) : null); if (!q) { this.status = 'Dibuja un marco sobre el video para elegir el objeto.'; break }
          d.manual = q; d.state = 'Buscar'; const l = d.capture(m.lock!); if (!l) { this.status = 'El marco no es válido en ese instante.'; break }
          l.id = 'capa-cine'; l.capture.id = 'captura-cine'; d.take.activeId = l.id
          const key = m.lock!.toFixed(3) + l.capture.cropPx + this.mode + this.cleanT; let a = this.cutCache.get(key)
          if (!a) { this.status = 'Separando el objeto'; this.onChange(); const f = await this.frameAt(m.lock!), clean = this.mode === 'extract' && this.cleanT !== null ? await this.frameAt(this.cleanT) : null; if (id !== this.build) return; a = await P!.cut(d, f, clean); this.cutCache.set(key, a) }
          const sk = key + this.style; let s = this.styleCache.get(sk); if (!s) { s = await P!.style(a, this.style); this.styleCache.set(sk, s) } if (id !== this.build) return
          a = { ...a, doubt: null }; d.resolveCapture(l.capture.id, a); l.tOpen = m.open; l.style = this.style; l.tStyle = m.open + .15; l.skins = [{ at: m.sweep, styled: s }]; this.status = ''
        }
        if (!fixed && m.fix !== null && o.t >= m.fix && d.active?.assets) { fixed = true; this.auto(d); d.settleHome(m.fix) }
      }
      if (!fixed) this.auto(d)
    } catch (e) { this.status = (e as Error).message }
    if (id !== this.build) return
    this.director = d; this.onChange()
  }
  /** Movimiento escrito para clips sin pinzas detectables. */
  private auto(d: Director) {
    const l = d.active, m = this.marks; if (!this.autoMove || !l || m.grab === null || l.keys.length > 3) return
    const a = m.grab, b = m.fix ?? this.duration, up = Math.min(a + 1.8, a + (b - a) * .55), h = l.home; l.tGrab = a; l.keys = [{ t: l.tLock, xf: h }]
    for (let t = a; t <= b; t += 1 / 60) { const k = ease((t - a) / (up - a)) * (1 - ease((t - (b - (b - up) * .6)) / ((b - up) * .6 || 1))); l.keys.push({ t, xf: { x: h.x + 14 * k, y: h.y - 70 * k, s: 1 + .5 * k, a: -.12 * k } }) }
  }
  paintAt(t: number, bg: (c: Ctx) => void): Paint { return { background: bg, take: this.director!.take, t, hud: true, guides: false } }
  /** Fotogramas del archivo original en los instantes pedidos, decodificados en flujo. */
  source(fps: number, n: number) {
    const it = this.sink!.samplesAtTimestamps((function* () { for (let i = 0; i < n; i++) yield i / fps + 1e-4 })()); let cur: VideoSample | null = null
    return { next: async () => { const r = await it.next(); if (!r.done && r.value) { cur?.close(); cur = r.value } return (c: Ctx) => { if (cur) this.drawSample(c, cur) } }, end: () => { cur?.close(); void it.return() } }
  }
  project(): Project { return JSON.parse(JSON.stringify({ formato: 'reality-editor-cine/1', file: { name: this.file?.name ?? '', size: this.file?.size ?? 0 }, view: { mirror: this.view.mirror, fx: this.view.fx, fy: this.view.fy }, marks: this.marks, style: this.style, quad: this.quad, autoMove: this.autoMove, seed: this.seed, mode: this.mode, obs: this.obs }, (k, v) => k === 'x' || k === 'y' ? round(v) : v)) }
  async restore(p: Project) {
    if (p.formato !== 'reality-editor-cine/1' || !Array.isArray(p.obs)) throw new Error('El archivo no es un proyecto Cinematic.')
    if (this.file && p.file.size !== this.file.size) throw new Error(`Este proyecto corresponde a «${p.file.name}». Abre ese video primero.`)
    Object.assign(this.view, p.view); this.obs = p.obs; this.marks = p.marks; this.style = p.style; this.quad = p.quad; this.autoMove = p.autoMove; this.seed = p.seed; this.mode = p.mode; await this.rebuild()
  }
}
