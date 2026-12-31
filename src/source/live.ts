import { H, W } from '../types.ts'
import { drawCover, drawOriented, orientedSize, type Rot, type View, visible } from '../geometry/project.ts'
import { ctx, make, type Ctx } from '../render/canvas.ts'
import type { Bmp } from '../scene/take.ts'
export type Frame = { t: number; bmp: ImageBitmap }
/** Cámara o clip local. Entrega fotogramas con tiempo y conserva los últimos para fijar el correcto. */
export class LiveSource {
  readonly video = Object.assign(document.createElement('video'), { muted: true, playsInline: true })
  view: View = { rawW: 1280, rawH: 720, rot: 0, mirror: true, outW: W, outH: H, fx: .5, fy: .5 }
  stream: MediaStream | null = null; url: string | null = null; settings: MediaTrackSettings | null = null
  ring: Frame[] = []; onFrame: (t: number) => void = () => {}; onEnd: (why: string) => void = () => {}
  private t0 = performance.now(); private token = 0; private lastTime = -1; private busy = false
  get active() { return !!(this.stream || this.url) }
  now() { return (performance.now() - this.t0) / 1000 }
  rezero() { this.t0 = performance.now(); this.clearRing() }
  static async devices() { try { return (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput') } catch { return [] } }
  /** Sin permiso, el navegador entrega las cámaras sin nombre ni identificador. Se pide, se lee la lista y se suelta la cámara. */
  static async ask() {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Este navegador no permite usar la cámara aquí. Abre la aplicación en localhost.')
    try { (await navigator.mediaDevices.getUserMedia({ video: true })).getTracks().forEach(t => t.stop()) } catch (e) { const n = (e as DOMException).name; if (n === 'NotAllowedError') throw new Error('Chrome no tiene permiso para usar la cámara. Actívalo en el ícono a la izquierda de la dirección y vuelve a buscar.'); if (n === 'NotFoundError') throw new Error('Windows no muestra ninguna cámara. Revisa el cable y que la cámara esté encendida.') }
  }
  async camera(deviceId?: string) {
    this.stop(); const token = this.token
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Este navegador no permite usar la cámara aquí. Abre la aplicación en localhost.')
    const video: MediaTrackConstraints = { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 }, ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: 'user' }) }
    let s: MediaStream
    try { s = await navigator.mediaDevices.getUserMedia({ video, audio: false }) } catch (e) {
      const n = (e as DOMException).name
      throw new Error(n === 'NotAllowedError' ? 'El navegador no tiene permiso para usar la cámara. Actívalo en el candado de la barra de direcciones.' : n === 'NotFoundError' ? 'No se encontró una cámara conectada.' : n === 'NotReadableError' ? 'Otra aplicación está usando la cámara. Ciérrala y vuelve a intentar.' : 'No se pudo abrir la cámara: ' + (e as Error).message)
    }
    if (token !== this.token) { s.getTracks().forEach(t => t.stop()); return }
    this.stream = s; const tr = s.getVideoTracks()[0]; this.settings = tr.getSettings(); tr.onended = () => { if (token === this.token) { this.stop(); this.onEnd('La cámara se desconectó.') } }
    this.video.srcObject = s; await this.begin()
  }
  async file(f: Blob, loop = true) {
    this.stop(); this.url = URL.createObjectURL(f); this.video.src = this.url; this.video.loop = loop; this.settings = null; this.view.mirror = false
    try { await this.begin() } catch { this.stop(); throw new Error('El navegador no puede reproducir este archivo. Conviértelo a MP4 con video H.264.') }
  }
  private async begin() {
    const v = this.video; await v.play()
    if (!v.videoWidth) await new Promise<void>((ok, no) => { v.onloadedmetadata = () => ok(); setTimeout(() => no(new Error('sin video')), 5000) })
    this.size(); this.rezero(); this.loop(this.token)
  }
  private size() { this.view.rawW = this.video.videoWidth; this.view.rawH = this.video.videoHeight }
  private loop(token: number) {
    const v = this.video as HTMLVideoElement & { requestVideoFrameCallback?: (f: () => void) => number }
    const step = () => {
      if (token !== this.token) return
      if (v.videoWidth !== this.view.rawW || v.videoHeight !== this.view.rawH) { this.size(); this.clearRing() }
      if (v.currentTime !== this.lastTime && v.readyState >= 2 && !this.busy) {
        this.lastTime = v.currentTime; const t = this.now(); this.busy = true
        createImageBitmap(v).then(bmp => {
          if (token !== this.token) return bmp.close()
          this.ring.push({ t, bmp }); while (this.ring.length > 8) this.ring.shift()!.bmp.close()
          this.onFrame(t)
        }).catch(() => {}).finally(() => { this.busy = false })
      }
      if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(step); else requestAnimationFrame(step)
    }
    step()
  }
  /** Fotograma más reciente que no sea posterior a `t`. */
  at(t: number): Frame | null { for (let i = this.ring.length - 1; i >= 0; i--) if (this.ring[i].t <= t + .002) return this.ring[i]; return this.ring[0] ?? null }
  exact(t: number): Frame | null { return this.ring.find(f => Math.abs(f.t - t) < .001) ?? null }
  draw(c: Ctx, f: Frame) { drawCover(c, f.bmp, this.view) }
  /** Copia reducida y orientada para un worker. */
  async reduced(t: number, long: number): Promise<ImageBitmap> {
    const f = this.exact(t) ?? this.at(t); if (!f) throw new Error('sin fotograma')
    const [x, y, w, h] = visible(this.view), k = Math.min(1, long / Math.max(w, h))
    if (!this.view.rot) return createImageBitmap(f.bmp, x, y, w, h, { resizeWidth: Math.round(w * k), resizeHeight: Math.round(h * k), resizeQuality: 'low' })
    const c = new OffscreenCanvas(Math.round(w * k), Math.round(h * k)), g = c.getContext('2d')!; g.scale(k, k); g.translate(-x, -y); drawOriented(g, f.bmp, this.view); return c.transferToImageBitmap()
  }
  /** Copia inmutable, orientada y sin espejo, del fotograma asociado a `t`. Si la fuente está en pausa, el último sigue siendo el que se ve. */
  freeze(t: number): Bmp | null {
    const f = this.exact(t) ?? this.at(t); if (!f || Math.abs(f.t - t) > .12 && !(f === this.ring.at(-1) && t > f.t)) return null
    const [w, h] = orientedSize(this.view), c = make(w, h); drawOriented(ctx(c), f.bmp, this.view); return c
  }
  clearRing() { for (const f of this.ring) f.bmp.close(); this.ring = [] }
  stop() {
    this.token++; this.busy = false; this.stream?.getTracks().forEach(t => { t.onended = null; t.stop() }); this.stream = null; this.video.pause(); this.video.srcObject = null
    if (this.url) { URL.revokeObjectURL(this.url); this.url = null; this.video.removeAttribute('src'); this.video.load() } this.clearRing(); this.lastTime = -1
  }
  rotate(r: Rot) { this.view.rot = r }
}
