import { H, W, type Hand, type Pt, type Quad, type XF } from '../types.ts'
import { clamp, dist, outCubic, validQuad } from '../geometry/quad.ts'
import { grip, leaving, manipulate, place, unplace, type Grip } from '../geometry/transform.ts'
import { ConfirmDetector, PinchDetector, pinchPoint, quadFrom } from '../scene/gestures.ts'
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
export type WinClip = { id: string; name: string; url: string; thumb?: string; own?: boolean; credit?: string }
/** `poly` son las cuatro esquinas del cuadro de los dedos, respecto del centro y sin la inclinación `xf.a`. */
export type Win = { id: number; clip: WinClip; poly: Pt[]; w: number; h: number; xf: XF; born: number }
export const MAX_WIN = 8
/** Conserva la forma exacta del cuadro. El video se inclina con él y lo llena sin deformarse. */
export function shapeFrom(q: Quad): { poly: Pt[]; w: number; h: number; xf: XF } {
  const a = Math.atan2(q[1].y - q[0].y + q[2].y - q[3].y, q[1].x - q[0].x + q[2].x - q[3].x), k = Math.cos(a), s = Math.sin(a), o = q.map(p => ({ x: p.x * k + p.y * s, y: p.y * k - p.x * s }))
  const x0 = Math.min(...o.map(p => p.x)), x1 = Math.max(...o.map(p => p.x)), y0 = Math.min(...o.map(p => p.y)), y1 = Math.max(...o.map(p => p.y)), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2
  return { poly: o.map(p => ({ x: p.x - cx, y: p.y - cy })), w: x1 - x0, h: y1 - y0, xf: { x: cx * k - cy * s, y: cx * s + cy * k, s: 1, a } }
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
    const clip = this.clips[this.next++ % this.clips.length], w: Win = { id: ++this.n, clip, ...shapeFrom(q), born: t }; this.items.push(w); if (this.items.length > MAX_WIN) this.drop(this.items[0])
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
    const a = left && pinchPoint(left), b = right && pinchPoint(right), la = a && this.hit(a, 50), lb = b && this.hit(b, 50), A = this.pl.update(t, left, this.held ? this.key.includes('L') : !!la), B = this.pr.update(t, right, this.held ? this.key.includes('R') : !!lb) // la otra mano solo se suma con una pinza clara
    if (this.held) {
      // Una mano perdida un instante no suelta la ventana.
      if (this.key.includes('L') && !a || this.key.includes('R') && !b) { if (Number.isNaN(this.lost)) this.lost = t; if (t - this.lost < .8) return; this.pl.reset(); this.pr.reset(); return this.release() } this.lost = NaN
    }
    const w = this.held ?? (A.on && la || B.on && lb || null)
    if (!w) { const o = la || lb; this.over = o ? { id: o.id, held: false } : null; return }
    const k = (A.on && a && (this.held || la === w) ? 'L' : '') + (B.on && b && (this.held ? this.key.includes('R') || lb === w || this.hit(b, 50) === w : lb === w) ? 'R' : '')
    // Si se abre una mano se suelta todo. Queda donde estaba al empezar a abrir los dedos, sin arrastrarse con ese gesto.
    if (!k || this.held && [...this.key].some(x => !k.includes(x))) { const o = this.key.includes('L') && !A.on ? this.pl.opening : this.pr.opening, p = this.held && this.past.filter(p => p.t < o).at(-1); if (p) this.held!.xf = p.xf; this.pl.drop(t, a); this.pr.drop(t, b); return this.release() }
    const pts = [k.includes('L') ? a! : null, k.includes('R') ? b! : null].filter((p): p is Pt => !!p)
    if (this.held !== w || k !== this.key) { if (this.held !== w) this.from = { ...w.xf }; this.sel = w.id; this.held = w; this.key = k; this.g = grip(pts, w.xf); this.items = [...this.items.filter(x => x !== w), w] } else w.xf = manipulate(this.g!, pts)
    this.hand = pts.length === 1 ? pts[0] : null
    this.past = [...this.past.filter(p => t - p.t < .7), { t, xf: w.xf }]
    this.over = { id: w.id, held: true }
  }
  shape = (w: Win) => w.poly.map(p => place(w.xf, p))
  /** Ventana tomada que se borraría si se suelta ahora. */
  get doomed(): Win | null { const w = this.held ?? this.mouse?.w ?? null; return w && leaving(this.shape(w), this.hand, W, H) ? w : null }
  /** La última que se tocó: es la que borra Supr. */
  sel: number | null = null; private hand: Pt | null = null; private from: XF | null = null
  private gone: { w: Win; at: number }[] = []; private dying: { w: Win; at: number }[] = []
  get undoAt() { return this.gone.at(-1)?.at ?? -1 }
  /** Borra con animación y deja la ventana recuperable donde estaba antes de tomarla. */
  remove(w: Win, at = performance.now(), back: XF = w.xf) { this.dying.push({ w: { ...w }, at: performance.now() }); this.gone.push({ w: { ...w, xf: back }, at }); if (this.gone.length > 40) this.gone.shift(); if (this.sel === w.id) this.sel = null; this.drop(w) }
  removeAll(at: number) { for (const w of this.items.slice()) this.remove(w, at); this.over = null; this.placed = null }
  undo() { const at = this.undoAt; if (at < 0) return false; while (this.undoAt === at) { const { w } = this.gone.pop()!; this.items.push({ ...w, born: -9 }); void this.video(w.clip)?.play().catch(() => {}) } this.onChange(); return true }
  private release() { const w = this.held, bye = this.doomed, back = this.from; this.hand = null; this.from = null; this.held = null; this.key = ''; this.g = null; this.lost = NaN; this.over = null; this.past = []; if (w && bye) this.remove(w, performance.now(), back ?? w.xf) }
  /** Con el ratón también se borra al sacarla de la pantalla. */
  mouse: { w: Win; g: Grip } | null = null
  down(p: Pt) { const w = this.hit(p); if (!w) return false; this.sel = w.id; this.from = { ...w.xf }; this.hand = null; this.mouse = { w, g: grip([p], w.xf) }; this.items = [...this.items.filter(x => x !== w), w]; return true }
  move(p: Pt) { if (!this.mouse) return false; this.mouse.w.xf = manipulate(this.mouse.g, [p]); return true }
  up() { if (!this.mouse) return false; const w = this.mouse.w; this.mouse = null; this.held = w; this.release(); return true }
  draw(c: Ctx, t: number, hints: boolean) {
    this.dying = this.dying.filter(d => performance.now() - d.at < 320)
    for (const w of [...this.items, ...this.dying.map(d => d.w)]) {
      const end = this.dying.find(d => d.w === w), v = this.video(w.clip), k = end ? 1 - clamp((performance.now() - end.at) / 320) : outCubic((t - w.born) / .45), x = -w.w / 2, y = -w.h / 2, o = this.over?.id === w.id ? this.over : null, P = new Path2D(); w.poly.forEach((p, i) => i ? P.lineTo(p.x, p.y) : P.moveTo(p.x, p.y)); P.closePath(); if (v?.paused && !end) void v.play().catch(() => {})
      c.save(); c.translate(w.xf.x, w.xf.y); c.rotate(w.xf.a); c.scale(w.xf.s * (.86 + .14 * k), w.xf.s * Math.max(.02, k)); c.globalAlpha *= clamp(k * 1.6)
      c.save(); c.lineJoin = 'round'; for (const [l, o] of [[34, .07], [22, .1], [12, .14]]) { c.lineWidth = l; c.strokeStyle = `rgba(0,0,0,${o})`; c.stroke(P) } c.fillStyle = '#0B1212'; c.fill(P); c.restore() // sombra sin desenfoque: con varias ventanas frenaba la grabación
      c.save(); c.clip(P)
      if (v && v.readyState >= 2 && v.videoWidth) { const s = Math.max(w.w / v.videoWidth, w.h / v.videoHeight), a = w.w / s, b = w.h / s; c.drawImage(v, (v.videoWidth - a) / 2, (v.videoHeight - b) / 2, a, b, x, y, w.w, w.h) }
      if (this.names) { // el nombre sigue el borde de abajo del cuadro
        const [, , B, A] = w.poly, L = dist(A, B), f = clamp(L * .085, 24, 54); c.save(); c.translate(A.x, A.y); c.rotate(Math.atan2(B.y - A.y, B.x - A.x)); c.font = `700 ${f}px system-ui, sans-serif`; c.textBaseline = 'alphabetic'; c.textAlign = 'center'
        const g = c.createLinearGradient(0, -f * 2.6, 0, 0); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.72)'); c.fillStyle = g; c.fillRect(-w.w, -f * 2.6, L + 2 * w.w, f * 2.6 + w.h); c.fillStyle = '#fff'; c.fillText(w.clip.name, L / 2, -f * .7, L - f * 1.6); c.restore()
      }
      const fl = 1 - clamp((t - w.born) / .5); if (fl > 0) { c.fillStyle = `rgba(255,255,255,${fl * .8})`; c.fillRect(x, y, w.w, w.h) } c.restore()
      c.lineWidth = (o || hints && this.sel === w.id ? 7 : 4) / w.xf.s; c.strokeStyle = o ? o.held ? '#D6FF4B' : '#59F3E4' : 'rgba(255,255,255,.92)'; if (o && !o.held && hints) c.setLineDash([22, 14]); c.lineJoin = 'round'; c.stroke(P); c.restore()
    }
  }
}
