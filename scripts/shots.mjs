// Láminas de fotogramas clave: node scripts/shots.mjs <salida.png> <escena> t1 t2 …
import { chromium } from '@playwright/test'
const [out, kind, ...ts] = process.argv.slice(2)
const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage({ viewport: { width: 1200, height: 800 } })
p.on('console', m => m.type() === 'error' && console.log('consola:', m.text())); p.on('pageerror', e => console.log('error:', e.message))
await p.goto((process.env.URL_BASE ?? 'http://localhost:5317') + '/?k=' + kind); await p.waitForFunction(() => window.seek, null, { timeout: 20000 })
const url = await p.evaluate(ts => { const n = ts.length, w = +(1920 / Math.min(n, 5)), o = document.createElement('canvas'), k = Math.min(540, w), cols = Math.min(n, 5), rows = Math.ceil(n / cols); o.width = k * cols; o.height = k * 16 / 9 * rows; const g = o.getContext('2d'); g.imageSmoothingQuality = 'high'; ts.forEach((t, i) => { window.seek(+t); g.drawImage(document.querySelector('canvas'), (i % cols) * k, Math.floor(i / cols) * k * 16 / 9, k, k * 16 / 9) }); return o.toDataURL('image/png') }, ts)
;(await import('node:fs')).writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'))
console.log(JSON.stringify(await p.evaluate(() => window.cues)).slice(0, 900)); await b.close()
