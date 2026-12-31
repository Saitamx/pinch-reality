import { H, W, type Hand, type Pt, type Quad, type XF } from '../types.ts'
import { centroid, clamp, dist, outCubic, validQuad } from '../geometry/quad.ts'
import { grip, manipulate, unplace, type Grip } from '../geometry/transform.ts'
import { ConfirmDetector, PinchDetector, pinchPoint, quadFrom } from '../scene/gestures.ts'
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
export type WinClip = { id: string; name: string; url: string; thumb?: string; own?: boolean; credit?: string }
export type Win = { id: number; clip: WinClip; w: number; h: number; xf: XF; born: number }
export const MAX_WIN = 8
/** Cuadro de las manos → rectángulo recto o levemente girado, para que el video no se deforme. */
export function rectFrom(q: Quad): { w: number; h: number; xf: XF } {
  const c = centroid(q); let a = Math.atan2(q[1].y - q[0].y + q[2].y - q[3].y, q[1].x - q[0].x + q[2].x - q[3].x); if (Math.abs(a) < .14) a = 0
  return { w: Math.max(200, (dist(q[0], q[1]) + dist(q[3], q[2])) / 2), h: Math.max(200, (dist(q[0], q[3]) + dist(q[1], q[2])) / 2), xf: { x: c.x, y: c.y, s: 1, a } }
}
/** Ventanas de video ancladas a la composición. Todo se pinta en el lienzo, así que sale en la grabación. */
export class Windows {
  clips: WinClip[] = []; items: Win[] = []; names = true; next = 0; onChange: () => void = () => {}
  /** Ventana bajo la mano, y si está tomada. */
  over: { id: number; held: boolean } | null = null
  readonly still = new ConfirmDetector()
  private vids = new Map<string, HTMLVideoElement>(); private n = 0; private pl = new PinchDetector(); private pr = new PinchDetector()
  private held: Win | null = null; private key = ''; private g: Grip | null = null; private last: { q: Quad; t: number } | null = null; private placed: Quad | null = null; private lost = NaN; private past: { t: number; xf: XF }[] = []
  constructor() { this.still.mode = 'still' }
  /** Video en bucle y sin sonido. Se comparte entre ventanas del mismo clip. */
  private video(c: WinClip) {
    let v = this.vids.get(c.id); if (v || typeof document === 'undefined') return v
    v = document.createElement('video'); v.src = c.url; v.muted = v.loop = v.playsInline = true; v.preload = 'auto'; this.vids.set(c.id, v); return v
  }
  /** Deja listo el próximo para que aparezca sin espera. */
  warm() { const c = this.clips[this.next % this.clips.length]; if (c) this.video(c) }
  hit(p: Pt, pad = 0): Win | null { for (let i = this.items.length - 1; i >= 0; i--) { const w = this.items[i], q = unplace(w.xf, p), m = pad / w.xf.s; if (Math.abs(q.x) < w.w / 2 + m && Math.abs(q.y) < w.h / 2 + m) return w } return null }
  add(q: Quad, t: number): Win | null {
    if (!this.clips.length) return null
    // Se salta los países que ya están en pantalla mientras quede alguno sin usar.
    for (let k = 0; k < this.clips.length && this.items.some(w => w.clip.id === this.clips[this.next % this.clips.length].id); k++) this.next++
    const clip = this.clips[this.next++ % this.clips.length], w: Win = { id: ++this.n, clip, ...rectFrom(q), born: t }; this.items.push(w); if (this.items.length > MAX_WIN) this.drop(this.items[0])
    void this.video(clip)?.play().catch(() => {}); this.placed = q; this.warm(); this.onChange(); return w
  }
  drop(w: Win) { this.items = this.items.filter(x => x !== w); if (this.held === w) this.held = null; if (!this.items.some(x => x.clip.id === w.clip.id)) this.vids.get(w.clip.id)?.pause(); this.onChange() }
  clear() { for (const w of this.items.slice()) this.drop(w); this.over = null; this.placed = null }
  /** Orden manual: usa el cuadro actual o el último, que vale tres segundos. */
  now(t: number): Win | null { const l = this.last; return l && t >= l.t - .3 && t - l.t < 3 ? this.add(l.q, t) : null }
  /** `make`: el efecto está elegido y el cuadro quieto abre otra ventana. */
  observe(t: number, left: Hand | null, right: Hand | null, make: boolean) {
    this.drag(t, left, right)
    let q = left && right && !this.held ? quadFrom(left, right) : null; if (q && !validQuad(q, W * H, .012)) q = null
    if (q) this.last = { q, t }
    // Después de abrir una, hay que mover o soltar el cuadro para abrir la siguiente.
    if (this.placed) { if (!q || Math.max(...q.map((p, i) => dist(p, this.placed![i]))) > 150) this.placed = null; else q = null }
    if (this.still.still(t, make && this.clips.length ? q : null) && q) this.add(q, t)
  }
  private drag(t: number, left: Hand | null, right: Hand | null) {
    if (!this.items.length) { this.over = null; this.held = null; this.key = ''; this.pl.reset(); this.pr.reset(); return }
    const a = left && pinchPoint(left), b = right && pinchPoint(right), la = a && this.hit(a, 50), lb = b && this.hit(b, 50), A = this.pl.update(t, left, !!this.held || !!la), B = this.pr.update(t, right, !!this.held || !!lb)
    if (this.held) {
      // Una mano perdida un instante no suelta la ventana.
      if (this.key.includes('L') && !a || this.key.includes('R') && !b) { if (Number.isNaN(this.lost)) this.lost = t; if (t - this.lost < .8) return; this.pl.reset(); this.pr.reset(); return this.release() } this.lost = NaN
    }
    const w = this.held ?? (A.on && la || B.on && lb || null)
    if (!w) { const o = la || lb; this.over = o ? { id: o.id, held: false } : null; return }
    const k = (A.on && a && (this.held || la === w) ? 'L' : '') + (B.on && b && (this.held ? this.key.includes('R') || lb === w || this.hit(b, 50) === w : lb === w) ? 'R' : '')
    // Al abrir los dedos el punto de agarre se corre: vuelve a donde estaba justo antes de soltar.
    if (!k) { const p = this.held && this.past.filter(p => p.t <= t - .19).at(-1); if (p) this.held!.xf = p.xf; return this.release() }
    const pts = [k.includes('L') ? a! : null, k.includes('R') ? b! : null].filter((p): p is Pt => !!p)
    if (this.held !== w || k !== this.key) { this.held = w; this.key = k; this.g = grip(pts, w.xf); this.items = [...this.items.filter(x => x !== w), w] } else w.xf = manipulate(this.g!, pts)
    this.past = [...this.past.filter(p => t - p.t < .3), { t, xf: w.xf }]
    this.over = { id: w.id, held: true }
  }
  private release() { const w = this.held; this.held = null; this.key = ''; this.g = null; this.lost = NaN; this.over = null; this.past = []; if (w && (w.xf.x < 0 || w.xf.x > W || w.xf.y < 0 || w.xf.y > H)) this.drop(w) }
  /** Arrastrar casi por completo fuera de la pantalla la quita. */
  mouse: { w: Win; g: Grip } | null = null
  down(p: Pt) { const w = this.hit(p); if (!w) return false; this.mouse = { w, g: grip([p], w.xf) }; this.items = [...this.items.filter(x => x !== w), w]; return true }
  move(p: Pt) { if (!this.mouse) return false; this.mouse.w.xf = manipulate(this.mouse.g, [p]); return true }
  up() { if (!this.mouse) return false; const w = this.mouse.w; this.mouse = null; this.held = w; this.release(); return true }
  draw(c: Ctx, t: number, hints: boolean) {
    for (const w of this.items) {
      const v = this.video(w.clip), k = outCubic((t - w.born) / .45), x = -w.w / 2, y = -w.h / 2, o = this.over?.id === w.id ? this.over : null, r = Math.min(26, w.w * .06); if (v?.paused) void v.play().catch(() => {})
      c.save(); c.translate(w.xf.x, w.xf.y); c.rotate(w.xf.a); c.scale(w.xf.s * (.86 + .14 * k), w.xf.s * Math.max(.02, k)); c.globalAlpha *= clamp(k * 1.6)
      c.save(); c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = 34; c.shadowOffsetY = 10; c.fillStyle = '#0B1212'; c.beginPath(); c.roundRect(x, y, w.w, w.h, r); c.fill(); c.restore()
      c.save(); c.beginPath(); c.roundRect(x, y, w.w, w.h, r); c.clip()
      if (v && v.readyState >= 2 && v.videoWidth) { const s = Math.max(w.w / v.videoWidth, w.h / v.videoHeight), a = w.w / s, b = w.h / s; c.drawImage(v, (v.videoWidth - a) / 2, (v.videoHeight - b) / 2, a, b, x, y, w.w, w.h) }
      if (this.names) { const f = clamp(w.w * .085, 26, 54); c.font = `700 ${f}px system-ui, sans-serif`; c.textBaseline = 'alphabetic'; const g = c.createLinearGradient(0, y + w.h - f * 2.6, 0, y + w.h); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.72)'); c.fillStyle = g; c.fillRect(x, y + w.h - f * 2.6, w.w, f * 2.6); c.fillStyle = '#fff'; c.fillText(w.clip.name, x + f * .6, y + w.h - f * .65, w.w - f * 1.2) }
      const fl = 1 - clamp((t - w.born) / .5); if (fl > 0) { c.fillStyle = `rgba(255,255,255,${fl * .8})`; c.fillRect(x, y, w.w, w.h) } c.restore()
      c.lineWidth = (o ? 7 : 4) / w.xf.s; c.strokeStyle = o ? o.held ? '#D6FF4B' : '#59F3E4' : 'rgba(255,255,255,.92)'; if (o && !o.held && hints) c.setLineDash([22, 14]); c.beginPath(); c.roundRect(x, y, w.w, w.h, r); c.stroke(); c.restore()
    }
  }
}
