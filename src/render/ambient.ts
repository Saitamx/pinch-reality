import { H, W, type Hand, type Observation } from '../types.ts'
import { clamp, lerp } from '../geometry/quad.ts'
import { TAU, ctx, glow, make, rnd, type Ctx } from './canvas.ts'
/** Ambientes de luz detrás de la persona. La silueta se estima con la caja del rostro y los puntos de las manos, sin otro modelo: es barato y el borde es una transición suave. */
export type AmbId = 'no' | 'neon' | 'lluvia' | 'dorado' | 'aurora'
export const AMB: { id: AmbId; name: string }[] = [{ id: 'no', name: 'Sin ambiente' }, { id: 'neon', name: 'Neón' }, { id: 'lluvia', name: 'Lluvia cyber' }, { id: 'dorado', name: 'Luces doradas' }, { id: 'aurora', name: 'Aurora' }]
type Look = { tint: string; dark: number; a: string; b: string; c: string }
const LOOK: Record<Exclude<AmbId, 'no'>, Look> = {
  neon: { tint: '#2a1a5e', dark: .62, a: '#ff2fb2', b: '#22d9ff', c: '#7a4bff' },
  lluvia: { tint: '#0c2a4a', dark: .7, a: '#19e3ff', b: '#ff2f8e', c: '#2f6bff' },
  dorado: { tint: '#3a2410', dark: .58, a: '#ffb347', b: '#ff7a3c', c: '#ffe2a0' },
  aurora: { tint: '#0b2f3a', dark: .6, a: '#3dffb0', b: '#4aa8ff', c: '#b06bff' },
}
type Box = [number, number, number, number]
export class Ambient {
  id: AmbId = 'no'; amount = .8
  private tiny = make(W / 30, H / 30); private lay = make(W / 4, H / 4); private box: Box | null = null; private hands: { h: Hand; a: number }[] = []; private last = 0
  /** Sigue a la persona con suavidad. Si el rostro se pierde un momento, conserva el último lugar. */
  follow(o: Observation | undefined, dt: number) {
    const f = o?.face?.box, k = 1 - Math.exp(-dt * 9); if (f) this.box = this.box ? this.box.map((v, i) => lerp(v, f[i], k)) as Box : [...f]
    const live = [o?.left, o?.right].filter((h): h is Hand => !!h); this.hands = [...live.map(h => ({ h, a: 1 })), ...this.hands.filter(x => x.a < 1 || !live.length).map(x => ({ h: x.h, a: x.a - dt * 4 })).filter(x => x.a > 0)].slice(0, 4)
  }
  draw(c: Ctx, t: number, o: Observation | undefined) {
    if (this.id === 'no') return; const now = performance.now(), dt = clamp((now - this.last) / 1000, 0, .1); this.last = now; this.follow(o, dt)
    const L = LOOK[this.id], s = ctx(this.tiny), g = ctx(this.lay), w = this.lay.width, h = this.lay.height, z = w / W
    s.imageSmoothingEnabled = true; s.drawImage(c.canvas, 0, 0, this.tiny.width, this.tiny.height)
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, w, h); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(this.tiny, 0, 0, w, h)
    g.globalAlpha = L.dark; g.fillStyle = L.tint; g.globalCompositeOperation = 'multiply'; g.fillRect(0, 0, w, h); g.globalAlpha = L.dark * .45; g.globalCompositeOperation = 'source-over'; g.fillRect(0, 0, w, h)
    g.globalAlpha = 1; g.globalCompositeOperation = 'lighter'; g.setTransform(z, 0, 0, z, 0, 0); this.lights(g, t, L)
    // Hueco de la persona: cabeza, hombros y manos, con borde muy difuso.
    g.globalCompositeOperation = 'destination-out'; const [x, y, bw, bh] = this.box ?? [W / 2 - 130, H * .26, 260, 340], cx = x + bw / 2, soft = (px: number, py: number, rx: number, ry: number, a = 1) => { g.save(); g.translate(px, py); g.scale(rx, ry); const r = g.createRadialGradient(0, 0, .55, 0, 0, 1); r.addColorStop(0, `rgba(0,0,0,${a})`); r.addColorStop(.5, `rgba(0,0,0,${a * .6})`); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(-1, -1, 2, 2); g.restore() }
    soft(cx, y + bh * .42, bw * 1.02, bh * .98); soft(cx, y + bh * 1.35, bw * .95, bh * .75); soft(cx, y + bh * 2.75, bw * 2.05, bh * 1.55); for (let k = 0; k < 3; k++) soft(cx, y + bh * (3.6 + k * 1.2), bw * 2.1, bh * 1.5)
    for (const { h: p, a } of this.hands) { const m = p[9], r = Math.hypot(p[9].x - p[0].x, p[9].y - p[0].y); soft(m.x, m.y, r * 1.35, r * 1.35, a); for (const i of [4, 8, 12, 16, 20]) soft(p[i].x, p[i].y, r * .45, r * .45, a); soft(p[0].x + (p[0].x - m.x) * .7, p[0].y + (p[0].y - m.y) * .7, r * 1.05, r * 1.05, a) }
    c.save(); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.globalAlpha *= this.amount; c.drawImage(this.lay, 0, 0, W, H)
    // La misma luz roza a la persona desde los lados: une las dos capas sin cambiarle el color.
    c.globalCompositeOperation = 'soft-light'; c.globalAlpha = this.amount * .3; const q = c.createLinearGradient(0, 0, W, 0); q.addColorStop(0, L.b); q.addColorStop(.42, 'rgba(128,128,128,0)'); q.addColorStop(.58, 'rgba(128,128,128,0)'); q.addColorStop(1, L.a); c.fillStyle = q; c.fillRect(0, 0, W, H); c.restore()
  }
  private lights(g: Ctx, t: number, L: Look) {
    const S = Math.max(W, H), dot = (i: number, r: number, col: string, a: number, x: number, y: number) => { g.globalAlpha = a; g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill() }
    glow(g, W * (.08 + .05 * Math.sin(t * .5)), H * .3, S * .34, S * .3, L.b, .75); glow(g, W * (.93 + .05 * Math.sin(t * .43 + 2)), H * .38, S * .34, S * .32, L.a, .75); glow(g, W * (.5 + .2 * Math.sin(t * .31)), H * .02, S * .36, S * .2, L.c, .6)
    if (this.id === 'neon') { g.lineCap = 'round'; for (const [x, y, len, col, k] of [[.07, .1, .34, L.b, 0], [.94, .16, .3, L.a, 1.7], [.17, .06, .15, L.c, 3.1], [.84, .07, .16, L.b, 4.4]] as const) { const p = .82 + .18 * Math.sin(t * 2.1 + k); for (const [lw, a] of [[54, .1], [28, .2], [10, .9]]) { g.globalAlpha = a * p; g.lineWidth = lw; g.strokeStyle = lw === 10 ? '#ffffff' : col; g.beginPath(); g.moveTo(W * x, H * y); g.lineTo(W * x, H * (y + len)); g.stroke() } } }
    if (this.id === 'neon' || this.id === 'dorado') for (let i = 0; i < 26; i++) { const v = .012 + rnd(i, 3) * .02, y = ((rnd(i, 2) - t * v) % 1 + 1) % 1, x = rnd(i, 1) + .02 * Math.sin(t * .6 + i), r = (this.id === 'dorado' ? 18 : 9) + rnd(i, 4) * (this.id === 'dorado' ? 52 : 20), tw = .5 + .5 * Math.sin(t * (1 + rnd(i, 5) * 1.6) + i * 2); dot(i, r, [L.a, L.b, L.c][i % 3], .12 + .26 * tw, x * W, y * H) }
    if (this.id === 'lluvia') { g.lineCap = 'round'; for (let i = 0; i < 90; i++) { const v = .55 + rnd(i, 3) * .6, y = ((rnd(i, 2) + t * v) % 1.2) - .1, len = 50 + rnd(i, 4) * 90, x = rnd(i, 1) * W * 1.05; g.globalAlpha = .22 + rnd(i, 5) * .4; g.lineWidth = 4 + rnd(i, 6) * 3; g.strokeStyle = i % 5 ? L.a : L.b; g.beginPath(); g.moveTo(x, y * H); g.lineTo(x - len * .12, y * H + len); g.stroke() } }
    if (this.id === 'aurora') for (let k = 0; k < 3; k++) { g.fillStyle = [L.a, L.b, L.c][k]; for (let i = 0; i < 36; i++) { const u = i / 35, y = H * (.12 + k * .07 + .05 * Math.sin(u * 5 + t * .5 + k * 2) + .025 * Math.sin(u * 13 - t * .8)); const hh = H * (.2 + .06 * Math.sin(u * 9 + t + k)), q = g.createLinearGradient(0, y, 0, y + hh); q.addColorStop(0, 'rgba(0,0,0,0)'); q.addColorStop(.25, [L.a, L.b, L.c][k]); q.addColorStop(1, 'rgba(0,0,0,0)'); g.globalAlpha = .26 + .1 * Math.sin(u * 21 + t * 1.3); g.fillStyle = q; g.fillRect(u * W - W / 60, y, W / 30 + 2, hh) } }
    g.globalAlpha = 1
  }
}
