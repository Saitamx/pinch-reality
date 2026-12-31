import { chromium } from '@playwright/test'
import { writeFileSync } from 'node:fs'
const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage()
p.on('console', m => console.log('·', m.text().slice(0, 200)))
await p.goto('http://localhost:5317/?k=planta'); await p.waitForFunction(() => window.seek)
const r = await p.evaluate(async () => {
  const { Task } = await import('/src/vision/vision.ts'), { derive, roomTint } = await import('/src/vision/derive.ts'), { Material } = await import('/src/render/material.ts')
  const T = new Task('segment'), t0 = performance.now(); await T.boot(); const boot = performance.now() - t0, M = new Material(), out = document.createElement('canvas'); out.width = 2000; out.height = 1000; const g = out.getContext('2d'), info = []
  const load = async u => { const i = new Image(); i.src = u; await i.decode(); return i }
  window.seek(1.2); const demo = await createImageBitmap(document.querySelector('canvas'), 130, 500, 530, 580)
  const jobs = [[await load('/tests/fixtures/img/coffee_mug.jpg'), .45, .55], [demo, .5, .6]]
  for (const [k, [im, sx, sy]] of jobs.entries()) {
    const s = 640 / Math.max(im.width, im.height), w = Math.round(im.width * s), h = Math.round(im.height * s), c = document.createElement('canvas'); c.width = w; c.height = h; const q = c.getContext('2d'); q.drawImage(im, 0, 0, w, h)
    const t1 = performance.now(), r = await T.call('segment', { imageId: 'i' + k, bitmap: await createImageBitmap(c), strokes: [{ add: true, pts: [{ x: sx, y: sy }] }, { add: true, pts: [{ x: sx, y: .8 }] }].slice(0, k ? 2 : 1) }), r2 = await T.call('segment', { imageId: 'i' + k, bitmap: null, strokes: [{ add: true, pts: [{ x: sx, y: sy }] }] }), a = derive('x', { w, h, rgba: q.getImageData(0, 0, w, h).data, alpha: r.alpha }, 'local')
    info.push({ w, h, mask: r.mask, seg: r.ms | 0, decode: r2.ms | 0, total: performance.now() - t1 | 0, doubt: a.doubt, bounds: a.bounds })
    const put = (i, im) => { const z = Math.min(400 / w, 500 / h); g.fillStyle = i === 1 ? '#fff' : '#1a2425'; g.fillRect(i * 400, k * 500, 400, 500); g.drawImage(im, i * 400, k * 500, w * z, h * z) }
    put(0, c); put(1, a.orig); ['cyberpunk', 'cristal', 'biomecanico'].forEach((st, i) => put(2 + i, M.bakeLocal(a, st)))
  }
  return { boot: boot | 0, delegate: T.delegate, info, url: out.toDataURL('image/png') }
})
writeFileSync('evidence/tmp/seg.png', Buffer.from(r.url.split(',')[1], 'base64')); delete r.url; console.log(JSON.stringify(r)); await b.close()
