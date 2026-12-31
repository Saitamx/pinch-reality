import type { Pt } from '../types.ts'
import { clamp, dist, ease, lerp, lerpPt, outBack, outCubic, ramp } from '../geometry/quad.ts'
import { CH } from '../scene/director.ts'
import { skinAt, type Bmp, type GraphSpot, type LayerTake } from '../scene/take.ts'
import { C, TAU, glow, path, rgba, type Ctx } from './canvas.ts'
type R = { x: number; y: number; w: number; h: number }
type Text = (c: Ctx, s: string, x: number, y: number, size: number, color: string, align?: CanvasTextAlign, weight?: number, track?: number) => void
/** Desfase de cada rama. Alfa termina antes que Perfil y Color espera la palabra. */
export const LAG = [0, .1, .2]
export function nodeRects(g: GraphSpot): { take: R; mids: R[]; out: R } {
  if (g.compact) { const w = (g.w - 40) / 3; return { take: { x: g.x, y: g.y, w: 0, h: g.h }, mids: [0, 1, 2].map(i => ({ x: g.x + i * (w + 20), y: g.y, w, h: g.h })), out: { x: g.x + g.w, y: g.y, w: 0, h: g.h } } }
  const mh = (g.h - 32) / 3
  return { take: { x: g.x, y: g.y + 70, w: 214, h: g.h - 140 }, mids: [0, 1, 2].map(i => ({ x: g.x + 296, y: g.y + i * (mh + 16), w: 282, h: mh })), out: { x: g.x + g.w - 230, y: g.y + 44, w: 230, h: g.h - 88 } }
}
function plate(c: Ctx, r: R, col: string, on: number) {
  c.save(); c.shadowColor = 'rgba(0,6,8,.55)'; c.shadowBlur = 26; c.shadowOffsetY = 10; c.fillStyle = 'rgba(11,18,18,.88)'; c.fillRect(r.x, r.y, r.w, r.h); c.restore()
  c.strokeStyle = rgba(C.ivory, .16); c.lineWidth = 1.5; c.strokeRect(r.x + .75, r.y + .75, r.w - 1.5, r.h - 1.5)
  c.fillStyle = col; c.fillRect(r.x, r.y, r.w * on, 4)
}
function fit(c: Ctx, l: LayerTake, im: Bmp, r: R, pad = .1) {
  const [x0, y0, x1, y1] = l.assets!.bounds, asp = l.size[0] / l.size[1], bw = (x1 - x0) * asp, bh = y1 - y0, h = Math.min(r.h * (1 - 2 * pad) / bh, r.w * (1 - 2 * pad) / bw), w = h * asp, m = l.capture.mirroredPreview
  c.save(); c.translate(r.x + r.w / 2, r.y + r.h / 2); c.scale(m ? -1 : 1, 1); c.drawImage(im, -w * (x0 + x1) / 2, -h * (y0 + y1) / 2, w, h); c.restore()
}
const clip = (c: Ctx, r: R, f: () => void) => { c.save(); c.beginPath(); c.rect(r.x, r.y, r.w, r.h); c.clip(); f(); c.restore() }
function wire(c: Ctx, p: Pt[], q: number, col: string, idle: number) {
  const L = p.slice(1).map((v, i) => dist(v, p[i])), S = L.reduce((a, b) => a + b, 0), at = (d: number) => { d = clamp(d, 0, S); for (let i = 0; i < L.length; i++) { if (d <= L[i]) return lerpPt(p[i], p[i + 1], d / L[i]); d -= L[i] } return p[p.length - 1] }
  c.lineJoin = 'round'; path(c, p); c.strokeStyle = 'rgba(4,12,12,.7)'; c.lineWidth = 7; c.stroke(); c.strokeStyle = rgba(q > 0 ? col : C.ivory, q > 0 ? .5 : .28); c.lineWidth = 2.4; c.stroke()
  if (q <= 0 || idle <= 0) return
  for (const o of [0, .5]) {
    const z = q * 1.15 - o; if (z < 0) continue
    const d = (z % 1) * S * 1.2; c.save(); c.globalCompositeOperation = 'lighter'
    for (let i = 7; i >= 0; i--) { const e = d - i * 7; if (e < 0 || e > S) continue; const v = at(e); c.fillStyle = rgba(i ? col : '#ffffff', (i ? .5 * (1 - i / 8) : 1) * idle); const r = i ? 4 : 5.5; c.fillRect(v.x - r, v.y - r * .7, r * 2, r * 1.4) }
    if (d < S) { const v = at(d); glow(c, v.x, v.y, 24, 24, col, .55 * idle) } c.restore()
  }
}
/** Tres procesos en paralelo sobre el mismo objeto. Las cinco vistas salen de la captura. */
export function drawGraph(c: Ctx, l: LayerTake, t: number, vis: number, tag: string | undefined, text: Text) {
  const a = l.assets!, g = l.graph, N = nodeRects(g), G = l.tOpen, sk = skinAt(l, t).to, next = l.skins.find(s => s.at > t) ?? sk
  // Tras el barrido quedan encendidos solo Salida y su contorno.
  const dim = sk ? lerp(1, .34, ease(ramp(t, sk.at - .12, sk.at + .2))) : next ? lerp(1, .34, ease(ramp(t, next.at - .14, next.at))) : 1
  const pop = (i: number) => outBack(ramp(t, G - .12 + LAG[i], G + .24 + LAG[i]))
  c.save(); c.globalAlpha *= vis
  if (!g.compact) {
    c.save(); c.globalAlpha *= dim
    const s = { x: N.take.x + N.take.w, y: N.take.y + N.take.h / 2 }
    N.mids.forEach((m, i) => {
      const col = [C.cyan, C.orange, C.lime][i], y = m.y + m.h / 2, p = t - G - LAG[i], e = { x: m.x + m.w, y }, o = { x: N.out.x, y: N.out.y + N.out.h / 2 }, oy = o.y + (i - 1) * 34
      const k = outCubic(ramp(t, G - .1 + LAG[i], G + .2 + LAG[i])); if (k <= 0) return
      const quiet = 1 - ramp(t, G + CH.sweep - .28, G + CH.sweep - .12) * (next ? 1 : 0)
      wire(c, [s, { x: s.x + 24, y: s.y }, { x: lerp(s.x + 24, m.x - 20, k), y: lerp(s.y, y, k) }, { x: lerp(s.x + 24, m.x, k), y: lerp(s.y, y, k) }], p > .05 ? p * 1.15 : 0, col, quiet)
      wire(c, [e, { x: e.x + 20, y }, { x: o.x - 24, y: oy }, { x: o.x, y: oy }], p - [.55, .9, 1.2][i], col, quiet)
    })
    c.restore()
  }
  if (N.take.w) {
    const r = N.take, z = outCubic(ramp(t, G - .3, G - .02)), v = { x: r.x, y: r.y, w: r.w, h: r.h - 52 }
    c.save(); c.globalAlpha *= z * lerp(dim, 1, .3); plate(c, r, C.ivory, 1)
    if (t > G) fit(c, l, a.orig, v)
    text(c, 'TOMA', r.x + 18, r.y + r.h - 18, 28, C.ivory); c.restore()
  }
  N.mids.forEach((r, i) => {
    const k = pop(i); if (k <= .01) return
    const col = [C.cyan, C.orange, C.lime][i], p = t - G - LAG[i], v = g.compact ? { x: r.x, y: r.y, w: r.w, h: r.h - 44 } : { x: r.x + 6, y: r.y + 4, w: 132, h: r.h - 4 }
    c.save(); c.globalAlpha *= clamp(k * 1.4) * dim; const s0 = lerp(.86, 1, clamp(k, 0, 1.06)); c.translate(r.x, r.y + r.h / 2); c.scale(s0, s0); c.translate(-r.x, -r.y - r.h / 2)
    plate(c, r, col, clamp(k))
    if (i === 0) {
      // Persiana vertical que revela la máscara efectiva.
      const q = ease(ramp(p, .1, 1.05)), n = 9
      clip(c, v, () => { c.save(); c.globalAlpha *= .14; fit(c, l, a.orig, v); c.restore(); c.beginPath(); for (let j = 0; j < n; j++) c.rect(v.x + j * v.w / n, v.y, v.w / n * clamp(q * 1.6 - j * .066) + (q >= 1 ? 1 : 0), v.h); c.clip(); fit(c, l, a.mask, v) })
    } else if (i === 1) {
      // Un trazo recorre las hojas de abajo hacia arriba.
      const q = ease(ramp(p, .15, 1.55)), y = v.y + v.h * (1 - q)
      clip(c, v, () => { c.save(); c.beginPath(); c.rect(v.x, y, v.w, v.h * q + 1); c.clip(); fit(c, l, a.line, v); fit(c, l, a.line, v); c.restore(); if (q > 0 && q < 1) { c.save(); c.globalCompositeOperation = 'lighter'; glow(c, v.x + v.w / 2, y, v.w * .55, 14, C.orange, .7); c.fillStyle = '#fff0e6'; c.fillRect(v.x + 8, y - 1, v.w - 16, 2); c.restore() } })
    } else {
      // Muestras reales del recorte que ceden su lugar a las del estilo.
      const said = l.tStyle !== null ? t - l.tStyle : -1, dst = (l.skins.at(-1)?.styled.palette ?? ['#C9794F', C.cyan, '#10272C', C.lime]), bw = (v.w - 22) / 4
      for (let j = 0; j < 4; j++) {
        const sw = ease(ramp(said, .1 + j * .12, .62 + j * .12)), hop = Math.sin(sw * Math.PI), slot = lerp(j, [2, 0, 3, 1][j], sw), up = ease(ramp(p, .05 + j * .07, .4 + j * .07)), H = (v.h - 26) * up, x = v.x + 11 + slot * bw
        c.fillStyle = sw < .5 ? a.palette[j] : dst[j]; c.fillRect(x + 2, v.y + 11 + (v.h - 26 - H) / 2 - hop * 6, bw - 4, H)
      }
    }
    const lab = ['ALFA', 'PERFIL', 'COLOR'][i]
    if (g.compact) text(c, lab, r.x + 14, r.y + r.h - 14, 26, C.ivory)
    else { text(c, lab, r.x + 150, r.y + r.h / 2 + 10, 29, C.ivory); c.fillStyle = col; for (const x of [r.x, r.x + r.w]) { c.beginPath(); c.arc(x, r.y + r.h / 2, 5.5, 0, TAU); c.fill() } }
    c.restore()
  })
  if (N.out.w) {
    const r = N.out, z = outCubic(ramp(t, G + .12, G + .45)), v = { x: r.x, y: r.y, w: r.w, h: r.h - 54 }, got = [1.25, 1.75, 2.15].map(d => ramp(t, G + d, G + d + .16))
    c.save(); c.globalAlpha *= z; plate(c, r, C.lime, (got[0] + got[1] + got[2]) / 3)
    const wait = l.gen?.status === 'pending' && t > G + CH.sweep, base = ease(ramp(t, G + .85, G + 1.35)) * (wait ? .55 + .45 * Math.sin(t * 5) ** 2 : 1)
    clip(c, v, () => {
      c.save(); c.globalAlpha *= base; fit(c, l, a.line, v); c.restore()
      if (next) { const at = Math.min(next.at, G + CH.sweep), q = ease(ramp(t, at - 1.05, at - .16)); if (q > 0) { const h = v.h * q; c.save(); c.beginPath(); c.rect(v.x, v.y, v.w, h); c.clip(); c.fillStyle = 'rgb(11,18,18)'; c.fillRect(v.x, v.y, v.w, h); fit(c, l, next.styled.canvas, v); c.restore(); if (q < 1) { c.save(); c.globalCompositeOperation = 'lighter'; glow(c, v.x + v.w / 2, v.y + h, v.w * .5, 18, C.cyan, .8); c.fillStyle = '#f0fffc'; c.fillRect(v.x + 14, v.y + h - 1, v.w - 28, 2); c.restore() } } }
    })
    text(c, wait ? 'ESPERANDO' : 'SALIDA', r.x + 18, r.y + r.h - 18, wait ? 26 : 28, wait ? C.orange : C.ivory)
    got.forEach((q, i) => { c.fillStyle = q > 0 ? [C.cyan, C.orange, C.lime][i] : rgba(C.ivory, .2); c.beginPath(); c.arc(r.x, r.y + r.h / 2 + (i - 1) * 34, 5.5 + 5 * Math.sin(q * Math.PI), 0, TAU); c.fill() })
    if (next) { const f = ramp(t, next.at - .3, next.at - .1) * (1 - ramp(t, next.at + .1, next.at + .7)); if (f > 0) { c.strokeStyle = rgba(C.lime, f); c.lineWidth = 3; c.strokeRect(r.x, r.y, r.w, r.h) } }
    c.restore()
  }
  void tag
  c.restore()
}
