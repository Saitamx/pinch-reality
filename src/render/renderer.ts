import { H, W, type Hand, type Pt, type Quad, type XF } from '../types.ts'
import { clamp, dist, ease, inOut, lerp, lerpPt, mid, outCubic, ramp } from '../geometry/quad.ts'
import { place } from '../geometry/transform.ts'
import { CH } from '../scene/director.ts'
import { skinAt, visible, xfAt, type Bmp, type LayerTake, type Take } from '../scene/take.ts'
import { T, pinchPoint, quadFrom } from '../scene/gestures.ts'
import { validQuad } from '../geometry/quad.ts'
import { C, TAU, ctx, glow, path, rgba, rnd, type Ctx } from './canvas.ts'
import { Material } from './material.ts'
import { drawGraph, nodeRects } from './graph.ts'

export type Paint = { portal?: (c: Ctx) => void
  /** Recorte al alcance de la mano o tomado por ella. */
  over?: { id: string; held: boolean; text: boolean }
  /** Dibuja el fotograma ya orientado, en el espacio lógico. */
  background: (c: Ctx) => void
  take: Take; t: number
  hud: boolean; guides: boolean
  manual?: Quad | null; confirm?: number; /** Cuenta visible antes de capturar con el cuadro quieto. */ count?: number; tag?: string; reduced?: boolean
}
const MONO = '"IBM Plex Mono", ui-monospace, Consolas, monospace'
export function text(c: Ctx, s: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'left', weight = 600, track = .04) {
  c.font = `${weight} ${size}px ${MONO}`; c.textAlign = align; c.letterSpacing = `${(size * track).toFixed(2)}px`; c.fillStyle = color; c.fillText(s, x, y); c.letterSpacing = '0px'
}
export const phaseWord = (l: LayerTake | null, t: number, moving: boolean) => {
  if (!l || t < l.tLock) return 'ENCUADRE'
  const sk = skinAt(l, t).to
  if (l.fix && t >= l.fix.t) return 'ANCLAJE'
  if (sk && t < sk.at + CH.sweepDur) return 'SÍNTESIS'
  if (moving) return 'ESCALA'
  if (t < l.tOpen) return 'FIJADO'
  if (l.gen?.status === 'pending' && t > l.tOpen + CH.sweep) return 'ESPERANDO'
  return sk ? 'LISTO' : 'EXTRACCIÓN'
}
/** Compositor único: fondo, objetos y HUD terminan en el mismo lienzo que se graba. */
export class Renderer {
  readonly mat = new Material()
  constructor(readonly canvas: HTMLCanvasElement | OffscreenCanvas) {}
  private c() { return ctx(this.canvas) }

  /** Capa vigente para el HUD: la última fijada que sigue en escena. */
  static focus(take: Take, t: number) { let r: LayerTake | null = null; for (const l of take.layers) if (t >= l.tLock && (l.tRemoved === null || t < l.tRemoved)) r = l; const a = take.layers.find(l => l.id === take.activeId); return a && t >= a.tLock && a.tRemoved === null ? a : r }

  paint(p: Paint) {
    const c = this.c(), k = this.canvas.width / W, { t, take } = p
    c.setTransform(k, 0, 0, k, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'
    c.fillStyle = C.coal; c.fillRect(0, 0, W, H)
    p.background(c)
    p.portal?.(c)
    const live = take.layers.filter(l => l.assets && visible(l, t))
    for (const l of live) this.under(c, l, t)
    for (const l of live) this.object(c, l, t, take.seed, !!p.reduced)
    if (p.hud) { this.hud(c, p); if (p.over) this.reachable(c, p, p.over) }
    this.mat.sweep()
  }
  progress(l: LayerTake, t: number) { const s = skinAt(l, t).to; return s ? ramp(t, s.at, s.at + CH.sweepDur) : 0 }
  private under(c: Ctx, l: LayerTake, t: number) {
    const a = l.assets!, xf = xfAt(l, t), [w, h] = l.size, m = l.capture.mirroredPreview, gone = l.tRemoved === null ? 1 : 1 - ramp(t, l.tRemoved, l.tRemoved + .4)
    const bx = (m ? 1 - a.base.x : a.base.x) - .5, by = a.base.y - .5, home = place(l.home, { x: bx * w, y: by * h }), now = place(xf, { x: bx * w, y: by * h })
    const wide = (a.bounds[2] - a.bounds[0]) * w, lift = clamp(dist(home, now) / 260), p = ease(this.progress(l, t))
    if (l.mode === 'extract' && a.patch) {
      c.save(); c.globalAlpha = outCubic(ramp(t, l.tLock, l.tLock + .25)); c.translate(l.home.x, l.home.y); if (m) c.scale(-1, 1); c.drawImage(a.patch, -w / 2, -h / 2, w, h); c.restore()
      // Sombra de contacto: se abre y se atenúa al elevar el objeto.
      c.save(); c.globalAlpha = gone * lerp(.62, .2, lift); c.globalCompositeOperation = 'multiply'; glow(c, home.x + 10, home.y - 3, wide * lerp(.34, .5, lift), lerp(17, 26, lift), '#000000', 1); c.restore()
    }
    const styled = skinAt(l, t).to; if (!styled) return
    const acc = styled.styled.style === 'cyberpunk' ? C.cyan : styled.styled.style === 'cristal' ? '#FFC26B' : '#FF8A5C', beat = .85 + .15 * Math.sin(t * 3.4)
    c.save(); c.globalCompositeOperation = 'lighter'
    glow(c, xf.x, xf.y, w * .95 * xf.s, h * .8 * xf.s, acc, .15 * p * gone * beat)
    glow(c, home.x, home.y + 4, wide * .8, 26, acc, .5 * p * gone * lerp(1, .32, lift) * beat)
    c.restore()
  }
  private object(c: Ctx, l: LayerTake, t: number, seed: number, reduced: boolean) {
    const a = l.assets!, xf = xfAt(l, t), [w, h] = l.size, m = l.capture.mirroredPreview, { to, from } = skinAt(l, t)
    const [, y0, , y1] = a.bounds, pr = to ? (reduced ? +(t > to.at + .3) : ramp(t, to.at, to.at + CH.sweepDur)) : 0
    const p = lerp(y0 - .06, y1 + .12, pr < 1 ? lerp(pr, ease(pr), .55) : 1.2)
    c.save(); c.translate(xf.x, xf.y); c.rotate(xf.a); c.scale(xf.s * (m ? -1 : 1), xf.s)
    if (l.tRemoved !== null && t >= l.tRemoved) { this.dissolve(c, l, t, to ? to.styled.canvas : a.orig); c.restore(); return }
    if (!to) c.drawImage(a.orig, -w / 2, -h / 2, w, h)
    else {
      const im = this.mat.render(a, from, to.styled, p, t, { ang: xf.a * (m ? -1 : 1) + xf.s * .35, warm: a.tint.warm, cool: a.tint.cool, seed, flip: m, pulse: reduced ? .3 : 1 })
      c.drawImage(im, -w / 2, -h / 2, w, h)
      // Resplandor de la materia ya formada.
      const f = clamp((p - y0) / (y1 - y0)); c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = .3 + .07 * Math.sin(t * 3.4)
      c.beginPath(); c.rect(-w, -h, 2 * w, h * (.5 + y0 + (y1 - y0) * f)); c.clip(); c.drawImage(to.styled.bloom, -w * .5, -h * .5, w, h); c.restore()
      if (pr > 0 && pr < 1) this.seam(c, l, to.at, t, p, seed, reduced)
    }
    // Lectura del contorno antes del nuevo material.
    if (t >= l.tLock && t < l.tOpen + CH.sweep + .4 && !(to && t >= to.at)) {
      const wait = l.gen?.status === 'pending' && t > l.tOpen + CH.sweep
      const cyc = wait ? ((t - l.tOpen) % 1.6) / 1.6 : ramp(t, l.tOpen - .15, l.tOpen + CH.sweep - .15), yy = lerp(y0 - .02, y1 + .02, cyc), bh = .2
      if (cyc > 0 && cyc < 1) {
        const hold = Math.sin(cyc * Math.PI) ** .4
        c.save(); c.beginPath(); c.rect(-w, (yy - bh - .5) * h, 2 * w, bh * h); c.clip(); c.globalAlpha = .95 * hold; c.globalCompositeOperation = 'lighter'; c.drawImage(a.line, -w / 2, -h / 2, w, h); c.restore()
        this.rowLine(c, l, yy, '#fff3ea', C.orange, hold * .9)
      }
    }
    c.restore()
  }
  /** Filo de luz ajustado al ancho real de la silueta en esa altura. */
  private rowLine(c: Ctx, l: LayerTake, v: number, core: string, tint: string, a: number) {
    const R = l.assets!.rows, i = clamp(Math.floor(v * R.length), 0, R.length - 1), r = R[i], [w, h] = l.size
    let [x0, x1] = r[1] > r[0] ? r : [.42, .58]; for (const j of [i - 2, i - 1, i + 1, i + 2]) { const q = R[j]; if (q && q[1] > q[0]) { x0 = lerp(x0, Math.min(x0, q[0]), .6); x1 = lerp(x1, Math.max(x1, q[1]), .6) } }
    const y = (v - .5) * h, X0 = (x0 - .5) * w - 22, X1 = (x1 - .5) * w + 22, cx = (X0 + X1) / 2, half = (X1 - X0) / 2
    c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = a
    glow(c, cx, y, half * 1.25, 44, tint, .5)
    const g = c.createLinearGradient(X0, 0, X1, 0); g.addColorStop(0, rgba('#ffffff', 0)); g.addColorStop(.16, core); g.addColorStop(.84, core); g.addColorStop(1, rgba('#ffffff', 0)); c.fillStyle = g; c.fillRect(X0, y - 1.6, X1 - X0, 3.2); c.restore()
  }
  private seam(c: Ctx, l: LayerTake, at: number, t: number, p: number, seed: number, reduced: boolean) {
    const s = skinAt(l, t).to!.styled.style, tint = s === 'cyberpunk' ? C.cyan : s === 'cristal' ? '#FFC26B' : '#FF8A5C'
    this.rowLine(c, l, p, '#f4fffc', tint, 1)
    if (reduced) return
    const [, y0, , y1] = l.assets!.bounds, R = l.assets!.rows, [w, h] = l.size
    c.save(); c.globalCompositeOperation = 'lighter'
    for (let i = 0; i < 64; i++) {
      const born = at + rnd(i, seed) * CH.sweepDur * .96, age = (t - born) / (.45 + rnd(i, seed + 1) * .5); if (age < 0 || age > 1) continue
      const q = ramp(born, at, at + CH.sweepDur), v = lerp(y0 - .06, y1 + .12, lerp(q, ease(q), .55)), r = R[clamp(Math.floor(v * R.length), 0, R.length - 1)]; if (r[1] <= r[0]) continue
      const x = (lerp(r[0], r[1], rnd(i, seed + 2)) - .5) * w + (rnd(i, seed + 3) - .5) * 80 * age, y = (v - .5) * h - 74 * age * (.3 + rnd(i, seed + 4)) + 26 * age * age, z = (1 - age) * (1.4 + rnd(i, seed + 5) * 2.4)
      c.fillStyle = rgba(i % 5 === 0 ? C.lime : i % 3 === 0 ? '#ffffff' : tint, (1 - age) * .95); c.fillRect(x - z / 2, y - z * 1.3, z, z * 2.6)
    }
    c.restore()
  }
  private dissolve(c: Ctx, l: LayerTake, t: number, im: Bmp) {
    const q = clamp((t - l.tRemoved!) / .5), [w, h] = l.size, n = 26, cw = im.width / n, ch = im.height / n
    for (let i = 0; i < n * n; i++) {
      const x = i % n, y = Math.floor(i / n), d = clamp((q - rnd(i, 4) * .35 - (1 - y / n) * .15) / .5); if (d >= 1) continue
      c.globalAlpha = 1 - d; const k = 1 - d * .6
      c.drawImage(im, x * cw, y * ch, cw, ch, (x / n - .5) * w + (rnd(i, 5) - .5) * 150 * d, (y / n - .5) * h - 130 * d * rnd(i, 6), w / n * k + .6, h / n * k + .6)
    }
  }

  // ── HUD artístico ──────────────────────────────────────────
  private hud(c: Ctx, p: Paint) {
    const { t, take } = p, L = Renderer.focus(take, t), re = take.rearm.filter(r => r <= t).at(-1) ?? 0
    // Tras fijar, la interfaz retrocede hasta dejar solo la habitación.
    let on = clamp(ramp(t, re, re + .25))
    if (L?.fix && t >= L.fix.t && re <= L.fix.t) on *= 1 - ease(ramp(t, L.fix.t + .12, L.fix.t + .68))
    if (on <= .003) return
    const l = take.track.hand('left', t), r = take.track.hand('right', t), moving = !!(L && L.tGrab !== null && t >= L.tGrab && !(L.fix && t >= L.fix.t))
    const framing = !L || (L.fix && re > L.fix.t) ? true : false
    c.save(); c.globalAlpha = on
    const g = c.createLinearGradient(0, 0, 0, 380); g.addColorStop(0, 'rgba(6,12,12,.5)'); g.addColorStop(1, 'rgba(6,12,12,0)'); c.fillStyle = g; c.fillRect(0, 0, W, 380)
    c.fillStyle = C.lime; for (const x of [70, 86]) { path(c, [{ x: x + 5, y: 156 }, { x: x + 13, y: 156 }, { x: x + 8, y: 186 }, { x, y: 186 }], true); c.fill() }
    text(c, 'ECQ / LABS', 120, 183, 30, C.ivory, 'left', 600, .06)
    const idx = Math.max(1, take.layers.filter(q => q.tLock <= t && q.tRemoved === null).length)
    text(c, `OBJ ${String(framing && L ? idx + 1 : idx).padStart(2, '0')}`, W - 166, 183, 28, rgba(C.ivory, .86), 'right', 500)
    const word = framing ? 'ENCUADRE' : phaseWord(L, t, moving); this.word(c, word, 70, 246)
    if (p.tag) text(c, p.tag, W - 166, 240, 24, C.orange, 'right', 500)
    if (framing) this.framing(c, p, l, r)
    else if (L) this.locked(c, p, L, l, r, moving)
    c.restore()
  }
  private word(c: Ctx, s: string, x: number, y: number) {
    c.save(); c.shadowColor = 'rgba(0,8,8,.8)'; c.shadowBlur = 12; text(c, s, x, y, 34, C.lime, 'left', 600, .08); c.restore()
  }
  private threads(c: Ctx, from: Pt, h: Hand, thumb: boolean, a: number) {
    // Hilo bermellón que sigue la articulación, no una línea arbitraria.
    const j = thumb ? [h[4], h[3], h[2]] : [h[8], h[7], h[6]]
    c.save(); c.globalAlpha *= a; c.lineJoin = 'round'
    path(c, [from, ...(dist(from, j[0]) > 14 ? j : j.slice(1))]); c.strokeStyle = rgba(C.coal, .45); c.lineWidth = 7; c.stroke(); c.strokeStyle = C.orange; c.lineWidth = 2.8; c.stroke()
    for (const q of [j[1], j[2]]) { c.beginPath(); c.arc(q.x, q.y, 6.5, 0, TAU); c.fillStyle = C.coal; c.fill(); c.lineWidth = 2.6; c.stroke() }
    c.restore()
  }
  private anchor(c: Ctx, p: Pt, k = 1) {
    c.save(); c.globalCompositeOperation = 'lighter'; glow(c, p.x, p.y, 34 * k, 34 * k, C.lime, .5); c.restore()
    c.beginPath(); c.arc(p.x, p.y, 11.5 * k, 0, TAU); c.fillStyle = C.lime; c.fill(); c.beginPath(); c.arc(p.x, p.y, 4.4 * k, 0, TAU); c.fillStyle = C.coal; c.fill()
  }
  /** Marco marfil con pliegue inferior y esquinas lima. `k` 0 plegado, 1 recto. */
  private box(c: Ctx, q: Quad, k: number, a = 1, corners = 42) {
    const m = mid(q[2], q[3]), top = mid(q[0], q[1]), hh = dist(m, top), up = { x: (top.x - m.x) / (hh || 1), y: (top.y - m.y) / (hh || 1) }, f = hh * .16 * (1 - k)
    const fold = { x: m.x + up.x * f, y: m.y + up.y * f }
    c.save(); c.globalAlpha *= a; c.lineJoin = 'miter'
    c.beginPath(); c.moveTo(q[0].x, q[0].y); c.lineTo(q[1].x, q[1].y); c.lineTo(q[2].x, q[2].y)
    c.quadraticCurveTo(lerp(q[2].x, fold.x, .55), lerp(q[2].y, fold.y, lerp(1.02, .55, k)), fold.x, fold.y); c.quadraticCurveTo(lerp(q[3].x, fold.x, .55), lerp(q[3].y, fold.y, lerp(1.02, .55, k)), q[3].x, q[3].y); c.closePath()
    c.strokeStyle = 'rgba(4,12,12,.4)'; c.lineWidth = 6; c.stroke(); c.strokeStyle = rgba(C.ivory, .82); c.lineWidth = 2.2; c.stroke()
    c.strokeStyle = C.lime; c.lineWidth = 4.4
    for (let i = 0; i < 4; i++) { const o = q[i], n = q[(i + 1) % 4], b = q[(i + 3) % 4], e = (z: Pt) => lerpPt(o, z, Math.min(.42, corners / (dist(o, z) || 1))); if (k < .5 && i > 1) { path(c, [e(i === 2 ? b : n), o]); c.stroke() } else { path(c, [e(b), o, e(n)]); c.stroke() } }
    c.restore()
  }
  private framing(c: Ctx, p: Paint, l: { h: Hand; a: number } | null, r: { h: Hand; a: number } | null) {
    const q = l && r ? quadFrom(l.h, r.h) : p.manual ?? null, a = l && r ? Math.min(l.a, r.a) : 1
    for (const s of [l, r]) if (s) for (const th of [false, true]) this.threads(c, s.h[th ? 4 : 8], s.h, th, s.a)
    if (q && (p.manual === q || validQuad(q, W * H, .004))) {
      if (!p.portal) this.box(c, q, p.manual === q ? 1 : 0, a); const ce = mid(mid(q[0], q[2]), mid(q[1], q[3])), pr = p.confirm ?? 0; this.reticle(c, ce, 30 - 8 * pr, pr, a); if (p.count) { c.save(); c.globalAlpha = a; c.font = '700 190px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 14; c.lineJoin = 'round'; c.strokeStyle = 'rgba(11,18,18,.75)'; c.fillStyle = '#D6FF4B'; c.strokeText(String(p.count), ce.x, ce.y); c.fillText(String(p.count), ce.x, ce.y); c.restore() }
    }
    for (const s of [l, r]) if (s) { c.save(); c.globalAlpha *= s.a; for (const i of [8, 4]) this.anchor(c, s.h[i]); c.restore() }
    if (!l && !r && p.manual) for (const o of p.manual) this.anchor(c, o, .8)
    if (p.guides) { c.save(); c.setLineDash([6, 10]); c.strokeStyle = rgba(C.ivory, .35); c.lineWidth = 2; c.strokeRect(W * .06, H * .08, W * .79, H * .76); c.restore() }
  }
  private reticle(c: Ctx, p: Pt, r: number, k: number, a: number) {
    c.save(); c.globalAlpha *= a; c.strokeStyle = C.ivory; c.lineWidth = 2.8
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { path(c, [{ x: p.x + x * r * .35, y: p.y + y * r * .35 }, { x: p.x + x * r, y: p.y + y * r }]); c.stroke() }
    if (k > 0) { c.strokeStyle = C.lime; c.lineWidth = 4; c.beginPath(); c.arc(p.x, p.y, r + 16, -Math.PI / 2, -Math.PI / 2 + TAU * k); c.stroke() }
    c.restore()
  }
  /** Caja del objeto en pantalla. */
  outline(l: LayerTake, xf: XF, pad = 28): Quad {
    const [x0, y0, x1, y1] = l.assets?.bounds ?? [.1, .1, .9, .9], [w, h] = l.size, m = l.capture.mirroredPreview, u0 = m ? 1 - x1 : x0, u1 = m ? 1 - x0 : x1, p = pad / xf.s
    return ([[u0, y0, -1, -1], [u1, y0, 1, -1], [u1, y1, 1, 1], [u0, y1, -1, 1]] as const).map(([u, v, i, j]) => place(xf, { x: (u - .5) * w + i * p, y: (v - .5) * h + j * p })) as Quad
  }
  private locked(c: Ctx, p: Paint, L: LayerTake, l: { h: Hand; a: number } | null, r: { h: Hand; a: number } | null, moving: boolean) {
    const { t } = p, xf = xfAt(L, t), o = this.outline(L, xf), k = outCubic(ramp(t, L.tLock, L.tLock + .32)), sk = skinAt(L, t).to
    const q = o.map((v, i) => lerpPt(L.lockQuad[i], v, inOut(k))) as Quad, seed = mid(mid(L.lockQuad[0], L.lockQuad[2]), mid(L.lockQuad[1], L.lockQuad[3]))
    const pin = (s: { h: Hand; a: number } | null) => !!s && dist(s.h[4], s.h[8]) < dist(s.h[2], s.h[5]) * .5
    // Al trasladar, un contorno tenue marca el punto de origen.
    if (moving) { const away = dist(xf, L.home); if (away > 24) { const hq = this.outline(L, L.home, 14), near = away < T.magnet * W * 1.6; c.save(); c.setLineDash([10, 12]); path(c, hq, true); c.strokeStyle = rgba(near ? C.lime : C.ivory, near ? .9 : .34); c.lineWidth = 2.4; c.stroke(); c.restore() } }
    for (const [s, i, j] of [[l, 0, 3], [r, 1, 2]] as const) if (s) {
      const pp = pin(s) ? pinchPoint(s.h) : null
      c.save(); c.globalAlpha *= s.a
      for (const [ci, th] of [[i, false], [j, true]] as const) {
        const tip = pp ?? s.h[th ? 4 : 8]
        path(c, [q[ci], tip]); c.strokeStyle = rgba(C.coal, .4); c.lineWidth = 6; c.stroke(); c.strokeStyle = rgba(C.orange, .92); c.lineWidth = 2.6; c.stroke()
        if (!pp) this.threads(c, tip, s.h, th, 1)
      }
      if (pp) { c.beginPath(); c.arc(pp.x, pp.y, 21, 0, TAU); c.strokeStyle = C.lime; c.lineWidth = 3; c.stroke(); this.anchor(c, pp) } else for (const i of [8, 4]) this.anchor(c, s.h[i], .8)
      c.restore()
    }
    this.box(c, q, k)
    for (const v of q) { c.beginPath(); c.arc(v.x, v.y, 6.5, 0, TAU); c.fillStyle = C.lime; c.fill() }
    // Pulso único al aceptar.
    const pu = ramp(t, L.tLock - .02, L.tLock + .55); if (pu > 0 && pu < 1) { c.save(); c.globalAlpha *= 1 - pu; c.strokeStyle = C.lime; c.lineWidth = lerp(6, 1.5, pu); c.beginPath(); c.arc(seed.x, seed.y, lerp(26, 170, outCubic(pu)), 0, TAU); c.stroke(); this.reticle(c, seed, 20, 0, 1 - pu); c.restore() }
    if (moving) {
      const b = mid(o[2], o[3]), s = `× ${xf.s.toFixed(2)}`; c.save(); c.shadowColor = 'rgba(0,8,8,.9)'; c.shadowBlur = 14; text(c, s, clamp(b.x, 160, W - 280), Math.min(b.y + 58, H - (H > W ? 360 : 60)), 34, C.lime, 'center'); c.restore()
    }
    if (L.assets) {
      const waiting = L.gen?.status === 'pending', close = sk ? 1 - ease(ramp(t, sk.at + .75, sk.at + 1.3)) : waiting ? 1 : 1 - ease(ramp(t, L.tOpen + CH.sweep + .5, L.tOpen + CH.sweep + 1))
      const vis = ease(ramp(t, L.tOpen - .28, L.tOpen + .08)) * (moving && !sk ? .5 : 1) * (moving && p.tag !== 'SIM' ? 1 - ease(ramp(dist(xf, L.home), 30, 180)) : 1) * close
      if (vis > .003) drawGraph(c, L, t, vis, p.tag, text)
      this.travel(c, L, t, xf)
      // Haz de salida: asciende al objeto y enciende la hoja superior.
      if (sk && t > sk.at - .3 && t < sk.at + .5) {
        const n = nodeRects(L.graph).out, up = L.graph.y > xf.y, a0 = { x: n.x + n.w / 2, y: up ? n.y : n.y + n.h }, top = mid(o[0], o[1]), a1 = up ? { x: a0.x, y: Math.max(top.y, o[2].y + 40) } : a0
        const pts = [a0, a1, { x: lerp(o[1].x, top.x, .2) + 40, y: a1.y }, { x: o[1].x + 40, y: top.y + 8 }, { x: top.x, y: top.y + 8 }], e = ease(ramp(t, sk.at - .28, sk.at + .04)), tail = ease(ramp(t, sk.at + .05, sk.at + .45)); this.beam(c, pts, tail, e)
      }
    }
  }
  /** La mano está sobre el recorte: contorno que respira. Al tomarlo se enciende y queda firme. */
  private reachable(c: Ctx, p: Paint, v: NonNullable<Paint['over']>) {
    const L = p.take.layers.find(l => l.id === v.id); if (!L?.assets || !visible(L, p.t)) return
    const xf = xfAt(L, p.t), b = .6 + .4 * Math.sin(p.t * 7), q = this.outline(L, xf, v.held ? 34 : 40 + 8 * b), col = v.held ? C.lime : C.cyan
    c.save(); c.lineJoin = 'round'; c.globalCompositeOperation = 'lighter'; path(c, q, true)
    for (const [w, a] of [[30, .1], [16, .18], [7, .34]]) { c.strokeStyle = rgba(col, a * (v.held ? 1.3 : b)); c.lineWidth = w; c.stroke() }
    c.globalCompositeOperation = 'source-over'; if (!v.held) c.setLineDash([22, 14]); c.lineDashOffset = -p.t * 60; c.strokeStyle = rgba(col, .95); c.lineWidth = v.held ? 5 : 3; c.stroke(); c.setLineDash([])
    if (v.text) {
      const s = v.held ? 'LO TIENES' : 'JUNTA LOS DEDOS', top = Math.min(...q.map(o => o.y)), w = v.held ? 210 : 330, x = clamp((q[0].x + q[1].x + q[2].x + q[3].x) / 4, 40 + w / 2, W - 180 - w / 2), y = clamp(top - 26, H > W ? 330 : 120, H - (H > W ? 360 : 60))
      c.fillStyle = col; path(c, [{ x: x - w / 2, y: y - 38 }, { x: x + w / 2, y: y - 38 }, { x: x + w / 2 - 12, y: y + 12 }, { x: x - w / 2, y: y + 12 }], true); c.fill(); text(c, s, x - 4, y, 30, C.coal, 'center', 600, .04)
    }
    c.restore()
  }
  private beam(c: Ctx, p: Pt[], a: number, b: number) {
    const L = p.slice(1).map((q, i) => dist(q, p[i])), S = L.reduce((x, y) => x + y, 0), at = (d: number) => { for (let i = 0; i < L.length; i++) { if (d <= L[i]) return lerpPt(p[i], p[i + 1], d / (L[i] || 1)); d -= L[i] } return p[p.length - 1] }
    if (b <= a) return
    const s: Pt[] = [at(a * S)]; let acc = 0; for (let i = 0; i < L.length; i++) { acc += L[i]; if (acc > a * S && acc < b * S) s.push(p[i + 1]) } s.push(at(b * S))
    c.save(); c.globalCompositeOperation = 'lighter'; c.lineJoin = 'round'; path(c, s); c.strokeStyle = rgba(C.cyan, .25); c.lineWidth = 16; c.stroke(); c.strokeStyle = rgba(C.cyan, .8); c.lineWidth = 5; c.stroke(); c.strokeStyle = '#f2fffd'; c.lineWidth = 2; c.stroke(); glow(c, s.at(-1)!.x, s.at(-1)!.y, 54, 54, C.cyan, .8); c.restore()
  }
  /** La copia diminuta cae desde la retícula hasta el nodo Toma. */
  private travel(c: Ctx, L: LayerTake, t: number, xf: XF) {
    const a = L.assets!, u = ramp(t, L.tLock + .1, L.tOpen + .02); if (u <= 0 || u >= 1) return
    const n = nodeRects(L.graph).take, e = inOut(u), to = { x: n.x + n.w / 2, y: n.y + n.h * .45 }, k0 = L.size[1], k1 = Math.min(n.h * .74 / (a.bounds[3] - a.bounds[1]), n.w * .82 / ((a.bounds[2] - a.bounds[0]) * L.size[0] / L.size[1])), m = L.capture.mirroredPreview
    for (let g = 4; g >= 0; g--) {
      const v = clamp(e - g * .05 * Math.sin(Math.PI * u)), h = lerp(k0, k1, outCubic(v)), w = h * L.size[0] / L.size[1], x = lerp(xf.x, to.x, v) + Math.sin(v * Math.PI) * 46, y = lerp(xf.y, to.y, v * v * .55 + v * .45)
      c.save(); c.globalAlpha *= g ? .1 : clamp(u * 5) * .96; c.translate(x, y); c.rotate(Math.sin(v * Math.PI) * -.16); c.scale(m ? -1 : 1, 1); if (!g) { c.shadowColor = 'rgba(0,10,10,.6)'; c.shadowBlur = 26; c.shadowOffsetY = 12 } c.drawImage(a.orig, -w / 2, -h / 2, w, h); c.restore()
    }
  }
}
