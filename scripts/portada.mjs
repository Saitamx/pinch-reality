// Portada del README con la escena dibujada: node scripts/portada.mjs <carpeta de fotogramas>. Requiere el servidor de desarrollo.
import { chromium } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
const out = process.argv[2], only = process.argv[3]?.split(',').map(Number), FPS = 15, DUR = 8; mkdirSync(out, { recursive: true })
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage(); p.on('pageerror', e => console.log('error:', e.message))
await p.goto(process.env.URL_BASE ?? 'http://localhost:5317'); await p.waitForFunction(() => window.studio, null, { timeout: 12000 })
await p.evaluate(async DUR => {
  const D = await import('/src/source/demo.ts'), { Portal } = await import('/src/render/portal.ts'), { Windows } = await import('/src/render/windows.ts'), T = await import('/src/scene/take.ts'), E = await import('/src/scene/director.ts')
  const S = window.studio, W = 1080, H = 1920, cv = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }), ease = k => (k = Math.max(0, Math.min(1, k)), k * k * (3 - 2 * k)), R = (t, a, b) => ease((t - a) / (b - a))
  const demo = new window.lab.DemoSource('planta'), P = [0, 1, 2].map(() => cv(540, 960)), G = P.map(c => { const g = c.getContext('2d', { willReadFrequently: false }); g.scale(.5, .5); return g })
  const scene = (g, t, q) => { g.globalAlpha = 1; g.drawImage(demo.still, 0, 0); D.person(g, t); if (q) { D.hand(g, D.poseHand(q[0], q[3], -1), -1); D.hand(g, D.poseHand(q[1], q[2], 1), 1) } }
  const quad = (x, y, w, h, a) => [[-w, -h], [w, -h], [w, h], [-w, h]].map(([u, v]) => ({ x: x + Math.cos(a) * u - Math.sin(a) * v, y: y + Math.sin(a) * u + Math.cos(a) * v }))
  const portal = new Portal(), FX = ['cyber', 'termico', 'comic', 'vapor', 'matrix', 'vangogh', 'glitch', 'aceite']
  const V = new Windows(), clips = S.windows.clips.filter(c => ['madeira', 'londres', 'tiflis'].includes(c.id)); V.clips = clips; const fake = new Map()
  for (const c of clips) { const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = c.url; await new Promise(ok => { v.onloadeddata = ok }); fake.set(c.id, { v, k: Object.assign(cv(v.videoWidth, v.videoHeight), { videoWidth: v.videoWidth, videoHeight: v.videoHeight, readyState: 4, paused: false, play: async () => {}, pause() {} }) }) }
  V.video = c => fake.get(c.id).k
  const spots = [[560, 520, 215, 235, -.05], [330, 1130, 205, 225, .06], [770, 1390, 200, 215, -.04]], step = 2.35
  S.setMode?.('demo'); S.setDemo('planta')
  window.frame = async (t, last) => {
    { const a = .1 * Math.sin(t / DUR * 6.2832 * 2), q = quad(570 + 70 * Math.sin(t / DUR * 6.2832), 640 + 50 * Math.cos(t / DUR * 6.2832), 285, 330 + 25 * Math.sin(t / DUR * 18.85), a), i = Math.min(7, Math.floor(t)); scene(G[0], t, q); for (let k = 0; k < (t < .05 ? 14 : 1); k++) { if (k) scene(G[0], t, q); portal.last = performance.now() - 100; portal.draw(G[0], [q], FX[i], t) } }
    { const g = G[1]; window.paintDemo(g, 1.6 + t * 1.12) }
    { const g = G[2], n = Math.min(3, Math.floor(t / step)), u = t - n * step, end = t > 3 * step, i = Math.min(2, n), from = spots[Math.max(0, i - 1)], to = spots[i], m = n && !end ? R(u, 0, .75) : 1, s = from.map((v, j) => v + (to[j] - v) * m), away = end ? R(t, 3 * step, 3 * step + .5) : 0, q = quad(...s); q[0].x -= away * 700; q[3].x -= away * 700; q[1].x += away * 700; q[2].x += away * 700
      while (V.items.length < 3 && t >= V.items.length * step + 1.95) { const j = V.items.length; V.next = j; V.add(quad(...spots[j]), t) }
      for (const w of V.items) { const f = fake.get(w.clip.id), at = Math.min(f.v.duration - .1, 1 + t - w.born); if (Math.abs(f.v.currentTime - at) > .01) await new Promise(ok => { f.v.onseeked = ok; f.v.currentTime = at }); f.k.getContext('2d').drawImage(f.v, 0, 0) }
      g.globalAlpha = 1; g.drawImage(demo.still, 0, 0); D.person(g, t); V.draw(g, t, false); if (away < 1) { D.hand(g, D.poseHand(q[0], q[3], -1), -1); D.hand(g, D.poseHand(q[1], q[2], 1), 1) }
      if (!end && u > .75 && u < 1.95) { g.save(); g.lineWidth = 6; g.strokeStyle = '#D6FF4B'; g.beginPath(); q.forEach((v, j) => j ? g.lineTo(v.x, v.y) : g.moveTo(v.x, v.y)); g.closePath(); g.stroke(); g.font = '700 190px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 14; g.lineJoin = 'round'; g.strokeStyle = 'rgba(11,18,18,.75)'; g.fillStyle = '#D6FF4B'; const c = String(3 - Math.floor((u - .75) / .4)); g.strokeText(c, s[0], s[1]); g.fillText(c, s[0], s[1]); g.restore() } }
    const o = window.sheet ??= cv(1280, 700), c = o.getContext('2d'); c.fillStyle = '#0b1212'; c.fillRect(0, 0, 1280, 700)
    P.forEach((x, i) => { const X = 8 + i * 424, y = 8; c.save(); c.beginPath(); c.roundRect(X, y, 416, 632, 18); c.clip(); c.drawImage(x, 0, 0, 540, 820, X, y, 416, 632); c.restore(); c.font = '700 25px "IBM Plex Mono", monospace'; c.textAlign = 'center'; c.fillStyle = '#D6FF4B'; c.fillText(['FRAME IT', 'PINCH IT', 'OPEN A WINDOW'][i], X + 208, 679) })
    return o.toDataURL('image/png').split(',')[1]
  }
}, DUR)
await p.evaluate(() => { const s = window.studio; window.paintDemo = (g, t) => { s.demoT = t; const d = s.current(), f = s.demo.frame(t, true), o = window.full ??= Object.assign(document.createElement('canvas'), { width: 1080, height: 1920 }); s.renderer.paint({ background: c => c.drawImage(f, 0, 0, 1080, 1920), take: d.take, t, hud: false, guides: false, confirm: t > 1.4 && t < 1.77 ? Math.min(1, (t - 1.5) / .18) : 0 }); o.getContext('2d').drawImage(s.canvas, 0, 0, 1080, 1920); g.drawImage(o, 0, 0) }; s.draw = () => {} })
const list = only ?? Array.from({ length: FPS * DUR }, (_, i) => i / FPS); let n = 0
for (const t of list) writeFileSync(`${out}/f${String(n++).padStart(3, '0')}.png`, Buffer.from(await p.evaluate(t => window.frame(t), t), 'base64'))
await b.close(); console.log(n, 'fotogramas')
