import { C, TAU, ctx, glow, make, rgba, rnd, type Ctx } from '../render/canvas.ts'
import type { Bmp } from '../scene/take.ts'
/** Objetos dibujados para el modo Demo. (0,0) es el punto de apoyo; las unidades son píxeles de composición. */
export type ObjName = 'planta' | 'taza' | 'lampara'
export type Look = 'real' | 'cyberpunk'
const grad = (c: Ctx, x0: number, y0: number, x1: number, y1: number, s: string[]) => { const g = c.createLinearGradient(x0, y0, x1, y1); s.forEach((k, i) => g.addColorStop(i / (s.length - 1), k)); return g }
// Ángulo, largo, ancho y profundidad. Mantiene la silueta de la maqueta del plan.
const LEAVES: [number, number, number, number][] = [
  [-1.43, 158, 46, 0], [1.42, 150, 44, 0], [-1.12, 190, 58, .15], [1.1, 204, 56, .15], [-.1, 262, 66, .3], [.34, 236, 68, .4], [-.7, 226, 60, .5],
  [.7, 222, 70, .6], [-.4, 196, 72, .75], [.97, 160, 56, .85], [-.9, 140, 50, .9], [.12, 158, 58, 1],
]
function leafPath(L: number, w: number) {
  const p = new Path2D(); p.moveTo(0, 0)
  p.bezierCurveTo(-w * .2, -L * .12, -w * .72, -L * .3, -w * .56, -L * .58); p.bezierCurveTo(-w * .42, -L * .82, -w * .1, -L * .95, 0, -L)
  p.bezierCurveTo(w * .16, -L * .93, w * .6, -L * .76, w * .6, -L * .5); p.bezierCurveTo(w * .62, -L * .26, w * .18, -L * .1, 0, 0); p.closePath(); return p
}
function plant(c: Ctx, look: Look) {
  const f = look === 'cyberpunk'
  c.save(); c.translate(0, -118)
  for (const [i, [a, L, w, z]] of LEAVES.entries()) {
    c.save(); c.rotate(a); const p = leafPath(L, w), lit = .55 + .45 * z
    // Sombra propia sobre las hojas de atrás.
    c.save(); c.shadowColor = f ? 'rgba(0,10,14,.75)' : 'rgba(6,14,6,.6)'; c.shadowBlur = 14; c.shadowOffsetY = 6
    c.fillStyle = f ? grad(c, -w * .6, 0, w * .6, -L * .3, ['#1b5c63', '#062028', '#0e3a42', '#041519']) : grad(c, -w * .6, 0, w * .6, -L * .2, ['#4d7a3e', '#24452a', '#355c33', '#18301e'])
    c.fill(p); c.restore()
    c.save(); c.clip(p)
    // Mitad iluminada y mitad en sombra respecto de la nervadura.
    c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(-w * .1, -L * .5, 0, -L); c.lineTo(-w, -L); c.lineTo(-w, 0); c.closePath()
    c.fillStyle = f ? grad(c, -w * .6, -L * .2, 0, -L * .8, [`rgba(66,176,178,${.55 * lit})`, `rgba(18,92,100,${.5 * lit})`, `rgba(190,255,246,${.5 * lit})`]) : grad(c, -w * .6, -L * .2, 0, -L * .9, [`rgba(140,178,92,${.5 * lit})`, `rgba(96,142,70,${.45 * lit})`, `rgba(186,204,120,${.5 * lit})`]); c.fill()
    for (let j = 0; j < 9; j++) {
      const y = -L * (.1 + j * .093), k = 1 - j * .07
      for (const s of [-1, 1]) {
        c.beginPath(); c.moveTo(0, y); c.quadraticCurveTo(s * w * .3 * k, y - L * .05, s * w * .62 * k, y - L * .15)
        if (f) {
          c.strokeStyle = `rgba(0,14,18,.5)`; c.lineWidth = 4; c.stroke(); c.strokeStyle = rgba(C.cyan, .35 + .5 * z); c.lineWidth = 1.5; c.stroke()
        } else { c.strokeStyle = s < 0 ? 'rgba(214,226,150,.26)' : 'rgba(150,180,100,.2)'; c.lineWidth = 1.6; c.stroke(); c.strokeStyle = 'rgba(10,26,12,.16)'; c.lineWidth = 3; c.translate(0, 4); c.stroke(); c.translate(0, -4) }
        if (f && (i + j) % 4 === 0) { c.fillStyle = '#f0a070'; c.beginPath(); c.arc(s * w * .36 * k, y - L * .062, 2.6, 0, TAU); c.fill() }
      }
    }
    if (f) { c.globalCompositeOperation = 'lighter'; c.fillStyle = grad(c, -w, -L, w * .6, 0, ['rgba(150,255,245,.34)', 'rgba(0,0,0,0)', 'rgba(60,190,200,.12)']); c.fillRect(-w, -L, 2 * w, L) }
    c.restore()
    c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(-w * .1, -L * .5, 0, -L)
    if (f) { c.save(); c.shadowColor = C.cyan; c.shadowBlur = 12; c.strokeStyle = C.cyan; c.lineWidth = 2.6; c.stroke(); c.restore(); c.strokeStyle = '#e8fffb'; c.lineWidth = 1; c.stroke(); c.strokeStyle = `rgba(126,240,232,${.45 + .4 * z})`; c.lineWidth = 1.8; c.stroke(p) }
    else { c.strokeStyle = 'rgba(204,218,146,.7)'; c.lineWidth = 2.4; c.stroke(); c.strokeStyle = 'rgba(176,200,120,.35)'; c.lineWidth = 1.2; c.stroke(p) }
    c.restore()
  }
  c.restore()
  // Maceta: borde, cuerpo y tierra.
  const pot = new Path2D('M-66 -118 L66 -118 L50 -6 Q0 8 -50 -6 Z'), rim = new Path2D('M-74 -132 Q0 -118 74 -132 L70 -100 Q0 -86 -70 -100 Z')
  c.save(); c.fillStyle = f ? grad(c, -66, 0, 62, 0, ['#12181b', '#59666a', '#20282c', '#14191c', '#3b5157']) : grad(c, -66, 0, 62, 0, ['#7d4a35', '#c98465', '#a9654a', '#6e402f', '#4a2b22']); c.fill(pot)
  c.clip(pot)
  for (let i = 0; i < 46; i++) { c.fillStyle = f ? `rgba(${rnd(i) > .5 ? '200,225,225' : '0,0,0'},${.05 + rnd(i, 2) * .07})` : `rgba(${rnd(i) > .5 ? '255,214,180' : '50,20,10'},${.03 + rnd(i, 2) * .05})`; c.fillRect(-70, -116 + i * 2.6, 140, 1 + rnd(i, 3) * 1.4) }
  c.fillStyle = grad(c, 0, -100, 0, -60, ['rgba(0,0,0,.42)', 'rgba(0,0,0,0)']); c.fillRect(-70, -104, 140, 46); c.restore()
  c.fillStyle = f ? grad(c, -74, 0, 74, 0, ['#1a2326', '#7b8b8e', '#2b363a', '#161d20', '#4a666c']) : grad(c, -74, 0, 74, 0, ['#8d543c', '#dc9a78', '#b97354', '#7c4936', '#553327']); c.fill(rim)
  c.strokeStyle = f ? 'rgba(200,240,238,.55)' : 'rgba(255,214,184,.5)'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(-74, -132); c.quadraticCurveTo(0, -118, 74, -132); c.stroke()
  if (f) {
    c.save(); c.shadowColor = C.cyan; c.shadowBlur = 14; c.strokeStyle = C.cyan; c.lineWidth = 3.4; c.beginPath(); c.moveTo(-59, -66); c.quadraticCurveTo(0, -54, 59, -66); c.stroke(); c.stroke(); c.restore()
    c.strokeStyle = '#eafffc'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(-59, -66); c.quadraticCurveTo(0, -54, 59, -66); c.stroke()
    c.fillStyle = '#e59a6d'; for (const x of [-58, 58]) { c.beginPath(); c.arc(x, -109, 3.4, 0, TAU); c.fill() }
  }
}
function mug(c: Ctx, look: Look) {
  const f = look === 'cyberpunk'
  c.lineCap = 'round'
  for (const [w, k] of [[24, f ? '#0f1c20' : '#8b9d97'], [15, f ? '#3f5a60' : '#d5dfd8'], [4, f ? C.cyan : '#f7fbf6']] as const) { c.strokeStyle = k; c.lineWidth = w; c.beginPath(); c.moveTo(58, -118); c.bezierCurveTo(122, -122, 118, -34, 52, -40); c.stroke() }
  const b = new Path2D('M-64 -150 L64 -150 L58 -14 Q54 0 0 2 Q-54 0 -58 -14 Z')
  c.fillStyle = f ? grad(c, -64, 0, 64, 0, ['#0c1417', '#6f8488', '#243236', '#10181b', '#3f6166']) : grad(c, -64, 0, 64, 0, ['#b9c8c1', '#f4f8f1', '#d9e3db', '#94a69f', '#77877f']); c.fill(b)
  c.save(); c.clip(b)
  if (f) { c.shadowColor = C.cyan; c.shadowBlur = 12; for (let i = 0; i < 5; i++) { c.strokeStyle = i === 2 ? '#e9a274' : C.cyan; c.lineWidth = i === 2 ? 5 : 2; c.beginPath(); c.moveTo(-70, -122 + i * 22); c.quadraticCurveTo(0, -108 + i * 22, 70, -122 + i * 22); c.stroke() } }
  else { c.fillStyle = '#c46a45'; c.beginPath(); c.moveTo(-70, -66); c.quadraticCurveTo(0, -52, 70, -66); c.lineTo(70, -40); c.quadraticCurveTo(0, -26, -70, -40); c.fill(); c.fillStyle = grad(c, -64, 0, 64, 0, ['rgba(0,0,0,.18)', 'rgba(255,255,255,.1)', 'rgba(0,0,0,.3)']); c.fillRect(-70, -70, 140, 48) }
  c.restore()
  c.fillStyle = f ? '#0a1114' : '#e9f0e9'; c.beginPath(); c.ellipse(0, -150, 64, 13, 0, 0, TAU); c.fill(); c.fillStyle = f ? '#0f4d50' : '#3a231a'; c.beginPath(); c.ellipse(0, -147, 55, 9, 0, 0, TAU); c.fill()
  c.strokeStyle = f ? '#c6fff8' : 'rgba(255,255,255,.8)'; c.lineWidth = 2; c.beginPath(); c.ellipse(0, -150, 64, 13, 0, 0, TAU); c.stroke()
}
function lamp(c: Ctx, look: Look) {
  const f = look === 'cyberpunk'
  c.fillStyle = f ? grad(c, -62, 0, 62, 0, ['#10191c', '#75898c', '#1a2529', '#35555b']) : grad(c, -62, 0, 62, 0, ['#3a2c22', '#b08a5c', '#6d5138', '#3a2a20']); c.beginPath(); c.ellipse(0, -8, 62, 11, 0, 0, TAU); c.fill(); c.fillRect(-9, -190, 18, 184)
  if (f) { c.save(); c.shadowColor = C.cyan; c.shadowBlur = 10; c.fillStyle = C.cyan; c.fillRect(-1.5, -188, 3, 176); c.restore(); c.fillStyle = '#e9a274'; for (const y of [-60, -110, -160]) c.fillRect(-12, y, 24, 6) }
  const s = new Path2D('M-54 -322 L54 -322 L104 -176 Q0 -154 -104 -176 Z')
  c.fillStyle = f ? grad(c, -104, 0, 104, 0, ['#0a2a30', '#2c8087', '#0e3b42', '#7ff3e8', '#12444b']) : grad(c, 0, -322, 0, -166, ['#c39a66', '#f3d49c', '#ffe9bd']); c.fill(s)
  c.save(); c.clip(s); for (let i = -9; i <= 9; i++) { c.strokeStyle = f ? rgba(C.cyan, .75) : 'rgba(140,92,48,.2)'; c.lineWidth = f ? 1.6 : 3; c.beginPath(); c.moveTo(i * 6, -324); c.lineTo(i * 11.6, -154); c.stroke() } c.restore()
  c.strokeStyle = f ? '#d6fffa' : 'rgba(255,240,206,.8)'; c.lineWidth = 2.4; c.stroke(s)
}
export function drawObject(c: Ctx, n: ObjName, look: Look) { c.save(); c.lineJoin = 'round'; ({ planta: plant, taza: mug, lampara: lamp })[n](c, look); c.restore() }

/** Habitación estática, sin objetos: hace de fondo limpio. */
export function room(shelfY: number, flip: boolean): Bmp {
  const o = make(1080, 1920), c = ctx(o)
  if (flip) { c.translate(1080, 0); c.scale(-1, 1) }
  c.fillStyle = grad(c, 0, 0, 1000, 1500, ['#33403f', '#2c3636', '#1b2526', '#101819']); c.fillRect(0, 0, 1080, 1920)
  glow(c, 40, 640, 900, 900, '#e59562', .42); glow(c, 220, 260, 560, 480, '#f0b27a', .2)
  // Ventana al anochecer con luces lejanas y persiana.
  c.save(); c.beginPath(); c.rect(640, 60, 440, 900); c.clip(); c.fillStyle = grad(c, 0, 60, 0, 960, ['#10252f', '#1d4048', '#4a5c58', '#a0755a']); c.fillRect(640, 60, 440, 900)
  for (let i = 0; i < 64; i++) { const x = 650 + rnd(i, 1) * 420, y = 560 + rnd(i, 2) ** 1.4 * 380, r = 5 + rnd(i, 3) * 17; c.fillStyle = rgba(['#ffb27a', '#ffe0a8', '#7fe6dc', '#ff8e66'][i % 4], .12 + rnd(i, 4) * .3); c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill() }
  c.restore()
  for (let i = 0; i < 15; i++) { const x = 640 + i * 31; c.fillStyle = grad(c, x, 0, x + 22, 0, ['#17211f', '#33403b', '#141d1c']); c.globalAlpha = .82; c.fillRect(x, 40, 17, 930) } c.globalAlpha = 1
  c.fillStyle = '#141c1b'; c.fillRect(622, 40, 20, 960); c.fillRect(622, 30, 460, 26); c.fillStyle = 'rgba(255,200,150,.16)'; c.fillRect(622, 40, 3, 960)
  // Textura de muro.
  for (let i = 0; i < 2600; i++) { c.fillStyle = `rgba(${rnd(i) > .5 ? '255,235,210' : '0,0,0'},${rnd(i, 5) * .035})`; const x = rnd(i, 6) * 620; c.fillRect(x, rnd(i, 7) * 1500, 2 + rnd(i, 8) * 22, 1 + rnd(i, 9) * 2) }
  // Repisa.
  c.fillStyle = grad(c, 0, shelfY + 58, 0, shelfY + 230, ['rgba(0,6,8,.75)', 'rgba(0,6,8,0)']); c.fillRect(0, shelfY + 54, 690, 180)
  c.fillStyle = grad(c, 0, 0, 690, 0, ['#b58961', '#94694a', '#5d4434', '#3a2c25']); c.fillRect(0, shelfY - 16, 690, 34)
  for (let i = 0; i < 46; i++) { c.fillStyle = `rgba(48,24,12,${.08 + rnd(i) * .13})`; c.fillRect(rnd(i, 2) * 500, shelfY - 15 + rnd(i, 3) * 32, 80 + rnd(i, 4) * 260, 1.4) }
  c.fillStyle = grad(c, 0, 0, 690, 0, ['#7e573d', '#5d3f2e', '#38281f', '#241a16']); c.fillRect(0, shelfY + 18, 690, 40); c.fillStyle = 'rgba(255,214,170,.34)'; c.fillRect(0, shelfY + 17, 690, 2)
  // Bajo la repisa: libros en penumbra.
  c.fillStyle = grad(c, 0, 1300, 0, 1920, ['rgba(5,11,12,.15)', 'rgba(5,10,11,.88)']); c.fillRect(0, 1180, 1080, 740)
  const g = c.createRadialGradient(480, 820, 420, 540, 900, 1250); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,4,6,.72)'); c.fillStyle = g; c.fillRect(0, 0, 1080, 1920)
  return o
}
