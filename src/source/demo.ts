import { H, W, type Face, type Hand, type Observation, type Pt, type Quad } from '../types.ts'
import { ease, lerp, mid, ramp, inOut, outCubic } from '../geometry/quad.ts'
import { TAU, ctx, glow, make, rnd, type Ctx } from '../render/canvas.ts'
import { derive, roomTint } from '../vision/derive.ts'
import type { Bmp, ObjectAssets } from '../scene/take.ts'
import { drawObject, room, type ObjName } from './art.ts'
/** Habitación, persona y manos dibujadas. Todo depende solo de `t`: buscar un instante lo reproduce exacto. */
export type DemoObj = { name: ObjName; x: number; y: number; s: number }
export type DemoKind = 'planta' | 'derecha' | 'tres'
export const SHELF = 1014
export const DUR = 12
const BASE: DemoObj = { name: 'planta', x: 392, y: SHELF, s: 1 }
export const SCENES: Record<DemoKind, { name: string; flip: boolean; objects: DemoObj[] }> = {
  planta: { name: 'Repisa · planta', flip: false, objects: [BASE] },
  derecha: { name: 'Repisa · lado contrario', flip: true, objects: [{ ...BASE, x: W - BASE.x }] },
  tres: { name: 'Repisa · tres objetos', flip: false, objects: [{ name: 'planta', x: 330, y: SHELF, s: .92 }, { name: 'taza', x: 572, y: SHELF, s: .86 }, { name: 'lampara', x: 112, y: SHELF, s: .98 }] },
}
const seg = (t: number, a: number, b: number) => ease(ramp(t, a, b))
/** Mano de 21 puntos a partir de las yemas. `s` = −1 mano a la izquierda de la pantalla. */
export function poseHand(ix: Pt, th: Pt, s: 1 | -1, k = 1): Hand {
  const m = mid(ix, th), q = (x: number, y: number): Pt => ({ x: m.x + s * x * k, y: m.y + y * k })
  const w = q(178, 196), i5 = q(112, -8), i9 = q(148, -22), i13 = q(182, -14), i17 = q(212, 12), t1 = q(128, 130), t2 = q(88, 112)
  const bow = (a: Pt, b: Pt, f: number, o: number): Pt => ({ x: lerp(a.x, b.x, f) + s * o * k, y: lerp(a.y, b.y, f) - Math.abs(o) * k * .2 })
  const curl = (p: Pt, n: number) => [{ x: p.x - s * 6 * k, y: p.y - (74 - n * 7) * k }, { x: p.x - s * (34 - n) * k, y: p.y - (62 - n * 5) * k }, { x: p.x - s * (36 - n) * k, y: p.y - (24 - n * 3) * k }]
  return [w, t1, t2, bow(t2, th, .55, 13), th, i5, bow(i5, ix, .42, 30), bow(i5, ix, .74, 20), ix, i9, ...curl(i9, 0), i13, ...curl(i13, 1), i17, ...curl(i17, 3)]
}
export type Pose = { q: Quad; out: number }
/** Coreografía de las yemas alrededor del primer objeto. */
export function demoQuad(t: number): Pose {
  const open = outCubic(ramp(t, 0, 1.35)), pinch = seg(t, 6.35, 6.68), ex = inOut(ramp(t, 6.75, 8.5)), back = inOut(ramp(t, 9.8, 10.82)), un = seg(t, 10.9, 11.12), out = ramp(t, 11.02, 11.62) ** 1.6
  const e = ex * (1 - back), breathe = Math.sin(t * 1.9) * 2.2 + Math.sin(t * 3.1 + 1) * 1.3
  const w = lerp(92, 214, open) * (1 + .5 * e), h = lerp(60, 236, open) * (1 - .985 * pinch * (1 - un * .5))
  const cx = BASE.x + 24 * e, cy = 796 - 66 * e + breathe, a = -.13 * e + .012 * Math.sin(t * 1.3) * e
  const at = (x: number, y: number): Pt => ({ x: cx + Math.cos(a) * x - Math.sin(a) * y, y: cy + Math.sin(a) * x + Math.cos(a) * y })
  const d = out * 640
  const q: Quad = [at(-w, -h), at(w, -h * 1.02), at(w, h), at(-w, h)]
  q[0].x -= d; q[3].x -= d; q[1].x += d; q[2].x += d; for (const p of q) p.y += d * .5
  return { q, out }
}
const FLIPW = (p: Pt): Pt => ({ x: W - p.x, y: p.y })
export function demoObs(t: number, kind: DemoKind): Observation {
  const { q, out } = demoQuad(t), f = SCENES[kind].flip
  let l: Hand | null = poseHand(q[0], q[3], -1), r: Hand | null = poseHand(q[1], q[2], 1)
  if (out > .96) l = r = null
  if (f) [l, r] = [r && r.map(FLIPW), l && l.map(FLIPW)]
  return { t, left: l, right: r, face: demoFace(t, f) }
}
const HEAD = { x: 846, y: 500 }
export const blink = (t: number) => { const w = Math.max(0, 1 - Math.abs(t - 1.6) / .2); return { wink: ease(w * 2.6), blink: ease(Math.max(0, 1 - Math.abs(t - 5.35) / .09) * 1.6) } }
function demoFace(t: number, flip: boolean): Face {
  const b = blink(t), x = HEAD.x - 128
  return { blinkL: Math.max(b.wink * .92, b.blink, .05), blinkR: Math.max(b.blink, .06 + b.wink * .1), jaw: .3 * talk(t), pitch: 3 * seg(t, 2.4, 2.9) * (1 - seg(t, 4.4, 4.9)), box: [flip ? W - x - 256 : x, HEAD.y - 190, 256, 370] }
}
const talk = (t: number) => t > 2.35 && t < 3.05 ? Math.abs(Math.sin((t - 2.35) * 13)) : 0
const SKIN = ['#e6ac86', '#c98663', '#9a5b43', '#6b3a2e']
export function person(c: Ctx, t: number) {
  const b = Math.sin(t * 1.6) * 2.5, look = seg(t, 2.4, 2.9) * (1 - seg(t, 4.4, 4.9)), { wink, blink: bl } = blink(t), { x, y } = { x: HEAD.x + Math.sin(t * .7) * 3, y: HEAD.y + b * .6 + look * 7 }
  const lg = (x0: number, y0: number, x1: number, y1: number, s: string[]) => { const g = c.createLinearGradient(x0, y0, x1, y1); s.forEach((k, i) => g.addColorStop(i / (s.length - 1), k)); return g }
  // Torso con luz cálida desde la izquierda.
  c.save(); c.translate(0, b)
  c.fillStyle = lg(560, 760, 1120, 1300, ['#3d5257', '#26373b', '#15201f', '#0d1415']); c.beginPath(); c.moveTo(500, 1920); c.bezierCurveTo(520, 1420, 520, 1000, 604, 880); c.bezierCurveTo(660, 800, 740, 776, 786, 742); c.lineTo(916, 742); c.bezierCurveTo(980, 782, 1060, 800, 1110, 850); c.lineTo(1140, 1920); c.closePath(); c.fill()
  c.save(); c.clip(); c.strokeStyle = 'rgba(255,190,140,.3)'; c.lineWidth = 9; c.filter = 'blur(7px)'; c.stroke(); c.filter = 'none'
  c.strokeStyle = 'rgba(0,0,0,.25)'; c.lineWidth = 12; for (const [a, q, z] of [[640, 1010, 700], [700, 1240, 780], [980, 900, 940]]) { c.beginPath(); c.moveTo(a, q); c.quadraticCurveTo(a + 60, q + 90, z, q + 240); c.stroke() } c.restore()
  c.restore()
  c.fillStyle = lg(780, 0, 920, 0, [SKIN[1], SKIN[2], SKIN[3]]); c.beginPath(); c.moveTo(x - 58, y + 90); c.lineTo(x - 66, 776 + b); c.quadraticCurveTo(x + 4, 838 + b, x + 72, 776 + b); c.lineTo(x + 60, y + 90); c.fill()
  c.fillStyle = 'rgba(40,16,12,.35)'; c.beginPath(); c.ellipse(x + 6, y + 172, 74, 30, 0, 0, TAU); c.fill()
  c.strokeStyle = '#1b2a2d'; c.lineWidth = 24; c.beginPath(); c.moveTo(x - 84, 772 + b); c.quadraticCurveTo(x + 4, 846 + b, x + 90, 772 + b); c.stroke()
  // Cabeza.
  c.save(); c.translate(x, y + look * 4); c.rotate(-.045 + look * .03)
  c.fillStyle = '#17110f'; c.beginPath(); c.ellipse(4, -50, 126, 132, 0, 0, TAU); c.fill()
  c.fillStyle = SKIN[2]; for (const s of [-1, 1]) { c.beginPath(); c.ellipse(s * 108, 14, 18, 32, s * .15, 0, TAU); c.fill() }
  const face = new Path2D('M-104 -46 C-110 40 -92 98 -52 138 Q0 176 50 138 C92 98 110 40 104 -46 C96 -130 -96 -130 -104 -46Z')
  c.fillStyle = lg(-104, -20, 108, 30, [SKIN[0], '#dc9c77', SKIN[1], SKIN[2], '#7c4637']); c.fill(face)
  c.save(); c.clip(face); glow(c, -62, 34, 78, 62, '#ff9b72', .22); glow(c, 104, 20, 70, 160, '#5fd0cc', .16)
  c.fillStyle = 'rgba(52,26,20,.26)'; c.beginPath(); c.moveTo(-104, 70); c.quadraticCurveTo(-66, 118, -34, 104); c.quadraticCurveTo(0, 84, 34, 104); c.quadraticCurveTo(66, 118, 104, 70); c.lineTo(90, 180); c.lineTo(-90, 180); c.fill(); c.restore()
  // Ojos. El izquierdo anatómico queda a la derecha en una imagen sin espejo.
  for (const [s, cl] of [[-1, Math.max(bl, wink * .1)], [1, Math.max(bl, wink)]] as const) {
    c.save(); c.translate(s * 43, 0)
    c.fillStyle = 'rgba(70,32,24,.28)'; c.beginPath(); c.ellipse(0, -2, 31, 19, 0, 0, TAU); c.fill()
    const op = Math.max(.06, 1 - cl) * (1 - look * .3)
    c.save(); c.beginPath(); c.ellipse(0, 1, 23, 12.5 * op, 0, 0, TAU); c.fillStyle = '#efe7dc'; c.fill(); c.clip(); c.fillStyle = '#3a2216'; c.beginPath(); c.arc(-4 - look * 2, 1 + look * 5, 10.5, 0, TAU); c.fill(); c.fillStyle = '#0a0605'; c.beginPath(); c.arc(-4 - look * 2, 1 + look * 5, 5, 0, TAU); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(-8, -3 + look * 4, 2.6, 0, TAU); c.fill(); c.restore()
    c.strokeStyle = '#1c100c'; c.lineWidth = 4.4; c.lineCap = 'round'; c.beginPath(); c.moveTo(-24, 2); c.quadraticCurveTo(0, 2 - 26 * op + cl * 11, 24, 2); c.stroke()
    c.strokeStyle = '#1d1310'; c.lineWidth = 9; c.beginPath(); c.moveTo(-29, -27 + cl * 6 * (s > 0 ? 1 : 0)); c.quadraticCurveTo(0, -42 + cl * 8, 30, -29 + cl * 8); c.stroke(); c.restore()
  }
  c.strokeStyle = 'rgba(96,44,32,.6)'; c.lineWidth = 4; c.beginPath(); c.moveTo(7, 4); c.quadraticCurveTo(18, 42, 11, 54); c.quadraticCurveTo(-2, 63, -15, 53); c.stroke(); c.fillStyle = 'rgba(255,220,190,.3)'; c.beginPath(); c.ellipse(-6, 28, 5, 24, .05, 0, TAU); c.fill()
  const o = talk(t) * 11, sm = wink * 7
  c.fillStyle = '#4b1f1c'; c.beginPath(); c.moveTo(-32, 92); c.quadraticCurveTo(0, 88 - o * .2, 34 + sm, 91 - sm); c.quadraticCurveTo(2, 101 + o * 1.7 + sm * .5, -32, 92); c.fill(); c.strokeStyle = '#a4584a'; c.lineWidth = 5; c.stroke()
  // Pelo.
  c.fillStyle = lg(-120, -150, 120, -40, ['#4a3024', '#2a1b16', '#120d0c']); c.beginPath(); c.moveTo(-112, -22); c.bezierCurveTo(-146, -160, -40, -206, 24, -186); c.bezierCurveTo(118, -178, 142, -90, 112, -14); c.bezierCurveTo(104, -62, 86, -84, 58, -92); c.bezierCurveTo(10, -72, -58, -78, -82, -96); c.bezierCurveTo(-100, -76, -106, -50, -112, -22); c.fill()
  c.strokeStyle = 'rgba(255,190,140,.18)'; c.lineWidth = 3; for (let i = 0; i < 7; i++) { c.beginPath(); c.moveTo(-98 + i * 20, -92); c.quadraticCurveTo(-92 + i * 24, -160, -20 + i * 22, -180); c.stroke() }
  c.restore()
}
export function hand(c: Ctx, h: Hand, s: 1 | -1) {
  c.save(); c.lineCap = c.lineJoin = 'round'
  const lx = s < 0 ? -1 : 1, W0 = h[0], elbow = { x: W0.x + lx * 300, y: W0.y + 1100 }
  const cap = (a: Pt, b: Pt, w0: number, w1: number, col: string | CanvasGradient) => {
    const an = Math.atan2(b.y - a.y, b.x - a.x), n = an + Math.PI / 2; c.fillStyle = col; c.beginPath()
    c.arc(a.x, a.y, w0, n, n + Math.PI); c.arc(b.x, b.y, w1, n + Math.PI, n + TAU); c.closePath(); c.fill()
  }
  const lit = (x: number, w: number) => { const g = c.createLinearGradient(x - w, 0, x + w, 0); [SKIN[0], '#dd9f79', SKIN[1], SKIN[2]].forEach((k, i) => g.addColorStop(i / 3, k)); return g }
  // Manga y antebrazo.
  const sl = c.createLinearGradient(W0.x - 110, 0, W0.x + 130, 0);['#50666a', '#2f4246', '#1a2729', '#101819'].forEach((k, i) => sl.addColorStop(i / 3, k))
  const cuff = { x: lerp(W0.x, elbow.x, .1), y: lerp(W0.y, elbow.y, .1) }
  cap(W0, { x: lerp(W0.x, elbow.x, .15), y: lerp(W0.y, elbow.y, .15) }, 50, 56, lit(W0.x, 60)); cap(cuff, elbow, 74, 170, sl)
  c.strokeStyle = 'rgba(255,200,160,.16)'; c.lineWidth = 5; c.beginPath(); c.ellipse(cuff.x, cuff.y, 72, 26, Math.atan2(elbow.y - W0.y, elbow.x - W0.x) + Math.PI / 2, 0, TAU); c.stroke()
  const finger = (j: number[], w: number[], dim = 0) => {
    for (const pass of [0, 1]) for (let i = 0; i < 3; i++) {
      const a = h[j[i]], b = h[j[i + 1]], e = pass ? 0 : 3.2
      cap(a, b, w[i] + e, w[i + 1] + e, pass ? lit((a.x + b.x) / 2 - 4, w[i] * 1.7 + Math.abs(a.x - b.x) / 2) : 'rgba(66,28,20,.72)')
    }
    if (dim) for (let i = 0; i < 3; i++) cap(h[j[i]], h[j[i + 1]], w[i], w[i + 1], `rgba(50,20,16,${dim})`)
    const tip = h[j[3]], p = h[j[2]], a = Math.atan2(tip.y - p.y, tip.x - p.x)
    if (!dim) { c.save(); c.translate(tip.x, tip.y); c.rotate(a); c.fillStyle = 'rgba(255,214,192,.62)'; c.beginPath(); c.ellipse(-3, -2, 13, 9.5, 0, 0, TAU); c.fill(); c.restore() }
  }
  finger([17, 18, 19, 20], [23, 21, 19, 16], .3); finger([13, 14, 15, 16], [26, 24, 21, 18], .22); finger([9, 10, 11, 12], [28, 25, 22, 19], .12)
  c.fillStyle = lit((h[0].x + h[5].x) / 2, 120); c.strokeStyle = 'rgba(66,28,20,.6)'; c.lineWidth = 5; c.beginPath()
  const p = [h[0], h[1], h[2], h[5], h[9], h[13], h[17]].map((q, i) => ({ x: q.x + (i === 0 ? lx * 14 : 0), y: q.y }))
  c.moveTo((p[6].x + p[0].x) / 2 + lx * 26, (p[6].y + p[0].y) / 2); p.forEach((q, i) => { const n = p[(i + 1) % 7]; c.quadraticCurveTo(q.x, q.y, (q.x + n.x) / 2 + (i === 6 ? lx * 26 : 0), (q.y + n.y) / 2) }); c.closePath(); c.lineWidth = 34; c.strokeStyle = c.fillStyle; c.stroke(); c.fill()
  glow(c, (h[1].x + h[2].x) / 2, h[1].y - 20, 66, 56, '#ffb18a', .22)
  c.strokeStyle = 'rgba(110,54,38,.34)'; c.lineWidth = 4; c.beginPath(); c.moveTo(h[5].x + lx * 12, h[5].y + 30); c.quadraticCurveTo(h[9].x, h[9].y + 82, h[0].x - lx * 30, h[0].y - 40); c.stroke()
  finger([5, 6, 7, 8], [28, 25, 22, 18]); finger([2, 3, 3, 4], [33, 27, 27, 21])
  c.restore()
}
/** Fuente Demo. `frame(t)` entrega el cuadro completo sin interfaz, como lo haría una cámara. */
export class DemoSource {
  readonly out = make(W, H); private c = ctx(this.out); readonly clean: Bmp; private still: Bmp; private grain: Bmp
  constructor(readonly kind: DemoKind) {
    const s = SCENES[kind]; this.clean = room(SHELF, s.flip); this.still = make(W, H)
    const g = ctx(this.still); g.drawImage(this.clean, 0, 0)
    for (const o of s.objects) { g.save(); g.translate(o.x, o.y); g.scale(o.s, o.s); g.fillStyle = 'rgba(8,4,2,.5)'; g.filter = 'blur(9px)'; g.beginPath(); g.ellipse(16, -3, 84, 11, 0, 0, TAU); g.fill(); g.filter = 'none'; if (o.name === 'lampara') glow(g, 0, -170, 330, 300, '#ffc27d', .3); drawObject(g, o.name, 'real'); g.restore() }
    this.grain = make(270, 270); const q = ctx(this.grain), im = q.createImageData(270, 270)
    for (let i = 0; i < 270 * 270; i++) { const v = rnd(i, 3) * 255; im.data.set([v, v, v, 13], i * 4) } q.putImageData(im, 0, 0)
  }
  frame(t: number, actor = true): Bmp {
    const c = this.c, f = SCENES[this.kind].flip
    c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(this.still, 0, 0)
    if (actor) {
      c.save(); if (f) { c.translate(W, 0); c.scale(-1, 1) } person(c, t)
      const { q, out } = demoQuad(t); if (out < .98) { hand(c, poseHand(q[0], q[3], -1), -1); hand(c, poseHand(q[1], q[2], 1), 1) }
      c.restore()
    }
    const n = Math.floor(t * 30); c.save(); c.globalCompositeOperation = 'overlay'
    c.translate(-rnd(n, 1) * 200, -rnd(n, 2) * 200); for (let y = 0; y < H + 270; y += 270) for (let x = 0; x < W + 270; x += 270) c.drawImage(this.grain, x, y)
    c.restore(); return this.out
  }
  objectAt(p: Pt) { return SCENES[this.kind].objects.find(o => Math.abs(p.x - o.x) < 120 * o.s && p.y < o.y + 30 && p.y > o.y - 400 * o.s) ?? null }
  /** Recorte exacto a partir del dibujo: mismo contrato que el segmentador. */
  cut(id: string, crop: [number, number, number, number], seed: Pt): { assets: ObjectAssets; styled: Bmp; name: string } | null {
    const o = this.objectAt(seed); if (!o) return null
    const [x, y, w, h] = crop, lay = (look: 'real' | 'cyberpunk') => { const b = make(w, h), g = ctx(b, look === 'real'); g.translate(o.x - x, o.y - y); g.scale(o.s, o.s); drawObject(g, o.name, look); return b }
    const real = lay('real'), d = ctx(real, true).getImageData(0, 0, w, h).data, alpha = new Float32Array(w * h); for (let i = 0; i < alpha.length; i++) alpha[i] = d[4 * i + 3] / 255
    const cl = make(w, h); ctx(cl).drawImage(this.clean, -x, -y)
    return { assets: derive(id, { w, h, rgba: d, alpha }, 'demo', { clean: cl, keepColor: true, trust: true, tint: roomTint(this.clean, false) }), styled: lay('cyberpunk'), name: o.name }
  }
}
export const demoSeed = (kind: DemoKind, i = 0): Pt => { const o = SCENES[kind].objects[i]; return { x: o.x, y: o.y - 130 * o.s } }
