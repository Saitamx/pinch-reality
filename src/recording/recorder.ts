import { BufferTarget, CanvasSource, MediaStreamAudioTrackSource, Mp4OutputFormat, Output, canEncodeAudio, canEncodeVideo } from 'mediabunny'
export type Clip = { blob: Blob; url: string; mime: string; ext: 'mp4' | 'webm'; seconds: number; name: string; w: number; h: number; saved: boolean }
/** En la gráfica integrada el códec por hardware compite con la cámara y los efectos: medido, 56 cuadros/s contra 166 por software a 720, y 67 contra 101 a 1080. */
export async function encoderKind(w: number, h: number, bitrate: number): Promise<'prefer-software' | 'no-preference'> { try { return await canEncodeVideo('avc', { width: w, height: h, bitrate, hardwareAcceleration: 'prefer-software' }) ? 'prefer-software' : 'no-preference' } catch { return 'no-preference' } }
const PREF = ['video/webm;codecs=vp9', 'video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.4D4028', 'video/mp4', 'video/webm;codecs=vp8', 'video/webm']
type Live = { out: Output; src: CanvasSource; last: number; pending: number; end: () => void }
/** Graba el lienzo final. WebCodecs es la vía principal: MediaRecorder con H.264 escribe negros aplastados en algunas GPU. */
export class Recorder {
  private rec: MediaRecorder | null = null; private live: Live | null = null; private stream: MediaStream | null = null; private t0 = 0; private starting = false; private halt = false; clips: Clip[] = []; private n = 0; fps = 30; frames = 0
  get active() { return this.starting || !!this.live || this.rec?.state === 'recording' }
  get seconds() { return this.active && !this.starting ? (performance.now() - this.t0) / 1000 : 0 }
  private known = new Map<number, Promise<boolean>>()
  /** Consulta el codificador antes de la cuenta atrás, para que la toma empiece sin espera. */
  check(canvas: HTMLCanvasElement) { const w = canvas.width; let k = this.known.get(w); if (!k) { k = (async () => { try { return typeof VideoEncoder !== 'undefined' && await canEncodeVideo('avc', { width: w, height: canvas.height, bitrate: w >= 1080 ? 18e6 : 10e6 }) } catch { return false } })(); this.known.set(w, k) } return k }
  async start(canvas: HTMLCanvasElement, audio: (MediaStreamTrack | null)[] = [], fps = 30, ready = () => {}, native = false): Promise<Clip> {
    if (this.active) throw new Error('Ya hay una grabación en curso.')
    const sound = audio.filter((t): t is MediaStreamTrack => !!t), bitrate = Math.min(canvas.width, canvas.height) >= 1080 ? 18e6 : 10e6; this.fps = fps; this.frames = 0; this.starting = true; this.halt = false
    const video = !native && await this.check(canvas)
    if (!video) { this.starting = false; ready(); return this.native(canvas, sound, fps, bitrate) }
    const [w, h] = [canvas.width, canvas.height], target = new BufferTarget(), out = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target }), src = new CanvasSource(canvas, { codec: 'avc', hardwareAcceleration: await encoderKind(w, h, bitrate), bitrate, keyFrameInterval: 1, latencyMode: 'realtime' }); out.addVideoTrack(src, { frameRate: fps })
    try { if (sound[0]) { const codec = await canEncodeAudio('aac') ? 'aac' as const : 'opus' as const, a = new MediaStreamAudioTrackSource(sound[0] as MediaStreamAudioTrack, { codec, bitrate: 192e3 }); a.errorPromise.catch(() => {}); out.addAudioTrack(a) } await out.start() } catch (e) { this.starting = false; await out.cancel().catch(() => {}); throw new Error('No se pudo iniciar la grabación: ' + (e as Error).message) }
    let end = () => {}; const done = new Promise<void>(r => { end = r }); this.t0 = performance.now(); this.live = { out, src, last: -1, pending: 0, end }; this.starting = false; ready(); this.frame(); if (this.halt) this.stop()
    await done; const seconds = (performance.now() - this.t0) / 1000; this.live = null
    try { src.close(); await out.finalize() } catch (e) { await out.cancel().catch(() => {}); throw new Error('La grabación se detuvo: ' + (e as Error).message) }
    if (!target.buffer || !this.frames) throw new Error('La grabación quedó vacía.'); return this.keep(new Blob([target.buffer], { type: 'video/mp4' }), 'video/mp4', seconds, w, h)
  }
  /** ¿Toca un cuadro nuevo? Al grabar se pinta solo lo que se guarda: deja libre media gráfica para la cámara y el códec. */
  get due() { const l = this.live; return !l || Math.floor((performance.now() - this.t0) / 1000 * this.fps + .001) > l.last }
  /** Se llama después de pintar. Cada cuadro queda en su casilla de tiempo; si el codificador se atrasa, se omite uno. */
  frame() {
    const l = this.live; if (!l) return; const i = Math.floor((performance.now() - this.t0) / 1000 * this.fps + .001); if (i <= l.last || l.pending > 5) return
    l.last = i; l.pending++; this.frames++; l.src.add(i / this.fps, 1 / this.fps).catch(() => l.end()).finally(() => { l.pending-- })
  }
  private keep(blob: Blob, mime: string, seconds: number, w: number, h: number) { const ext = mime.includes('mp4') ? 'mp4' as const : 'webm' as const, c: Clip = { blob, url: URL.createObjectURL(blob), mime, ext, seconds, w, h, saved: false, name: `reality-editor-toma-${String(++this.n).padStart(2, '0')}.${ext}` }; this.clips.push(c); return c }
  private native(canvas: HTMLCanvasElement, sound: MediaStreamTrack[], fps: number, videoBitsPerSecond: number): Promise<Clip> {
    const s = this.stream = canvas.captureStream(fps), [w, h] = [canvas.width, canvas.height]; sound.forEach(t => s.addTrack(t)); let rec: MediaRecorder | null = null
    if (typeof MediaRecorder !== 'undefined') for (const m of PREF) { const mimeType = sound.length ? m.replace(/(avc1\.\w+)/, '$1,mp4a.40.2').replace(/(vp\d)/, '$1,opus') : m; if (!MediaRecorder.isTypeSupported(mimeType)) continue; try { rec = new MediaRecorder(s, { mimeType, videoBitsPerSecond }); break } catch { /* siguiente formato */ } }
    if (!rec) { this.release(); throw new Error('Este navegador no ofrece un formato de grabación compatible. Usa un grabador de pantalla con los controles ocultos (H).') }
    const r = this.rec = rec, parts: Blob[] = []
    return new Promise((ok, no) => {
      r.ondataavailable = e => { if (e.data.size) parts.push(e.data) }
      r.onerror = e => { this.release(); no(new Error('La grabación se detuvo: ' + ((e as ErrorEvent).message || 'error del códec'))) }
      r.onstop = () => { const seconds = (performance.now() - this.t0) / 1000, mime = (r.mimeType || parts[0]?.type || '').split(';')[0], blob = new Blob(parts, { type: mime }); this.release(); if (blob.size) ok(this.keep(blob, mime, seconds, w, h)); else no(new Error('La grabación quedó vacía.')) }
      r.start(1000); this.t0 = performance.now()
    })
  }
  stop() { if (this.starting) this.halt = true; else if (this.live) this.live.end(); else if (this.rec?.state === 'recording') this.rec.stop() }
  /** Detiene solo la pista del lienzo. La cámara sigue encendida. */
  private release() { this.stream?.getVideoTracks().forEach(t => t.stop()); this.stream = null; this.rec = null }
  drop(c: Clip) { URL.revokeObjectURL(c.url); this.clips = this.clips.filter(x => x !== c) }
}
export function download(b: Blob, name: string) { const a = document.createElement('a'), u = URL.createObjectURL(b); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 4000) }
