export type Clip = { blob: Blob; url: string; mime: string; ext: 'mp4' | 'webm'; seconds: number; name: string; w: number; h: number; saved: boolean }
const PREF = ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.4D4028', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
/** Graba el lienzo final. La extensión sale del tipo real que entrega el navegador. */
export class Recorder {
  private rec: MediaRecorder | null = null; private stream: MediaStream | null = null; private t0 = 0; clips: Clip[] = []; private n = 0
  get active() { return this.rec?.state === 'recording' }
  get seconds() { return this.active ? (performance.now() - this.t0) / 1000 : 0 }
  static supported() { return typeof MediaRecorder !== 'undefined' && PREF.some(m => MediaRecorder.isTypeSupported(m)) }
  start(canvas: HTMLCanvasElement, audio: (MediaStreamTrack | null)[] = [], fps = 30): Promise<Clip> {
    if (this.active) throw new Error('Ya hay una grabación en curso.')
    const s = this.stream = canvas.captureStream(fps), sound = audio.filter((t): t is MediaStreamTrack => !!t); sound.forEach(t => s.addTrack(t))
    let rec: MediaRecorder | null = null
    for (const mimeType of PREF) { if (!MediaRecorder.isTypeSupported(mimeType)) continue; try { rec = new MediaRecorder(s, { mimeType: sound.length ? mimeType.replace(/(avc1\.\w+)/, '$1,mp4a.40.2').replace(/(vp\d)/, '$1,opus') : mimeType, videoBitsPerSecond: canvas.width >= 1080 ? 16e6 : 9e6 }); break } catch { /* siguiente formato */ } }
    if (!rec) { this.release(); throw new Error('Este navegador no ofrece un formato de grabación compatible. Usa un grabador de pantalla con los controles ocultos (H).') }
    const parts: Blob[] = [], [w, h] = [canvas.width, canvas.height]; this.rec = rec
    return new Promise((ok, no) => {
      rec.ondataavailable = e => { if (e.data.size) parts.push(e.data) }
      rec.onerror = e => { this.release(); no(new Error('La grabación se detuvo: ' + ((e as ErrorEvent).message || 'error del códec'))) }
      rec.onstop = () => {
        const seconds = (performance.now() - this.t0) / 1000, mime = (rec.mimeType || parts[0]?.type || '').split(';')[0], blob = new Blob(parts, { type: mime }); this.release()
        if (!blob.size) return no(new Error('La grabación quedó vacía.'))
        const ext = mime.includes('mp4') ? 'mp4' : 'webm', c: Clip = { blob, url: URL.createObjectURL(blob), mime, ext, seconds, w, h, saved: false, name: `reality-editor-toma-${String(++this.n).padStart(2, '0')}.${ext}` }
        this.clips.push(c); ok(c)
      }
      rec.start(1000); this.t0 = performance.now()
    })
  }
  stop() { if (this.active) this.rec!.stop() }
  /** Detiene solo la pista del lienzo. La cámara sigue encendida. */
  private release() { this.stream?.getVideoTracks().forEach(t => t.stop()); this.stream = null; this.rec = null }
  drop(c: Clip) { URL.revokeObjectURL(c.url); this.clips = this.clips.filter(x => x !== c) }
}
export function download(b: Blob, name: string) { const a = document.createElement('a'), u = URL.createObjectURL(b); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 4000) }
