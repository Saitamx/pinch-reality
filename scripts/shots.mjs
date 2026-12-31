// Láminas de fotogramas clave: node scripts/shots.mjs <salida.png> <planta|derecha> t1 t2 …
import { chromium } from '@playwright/test'
import { writeFileSync } from 'node:fs'
const [out, kind, ...ts] = process.argv.slice(2)
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 1200, height: 800 } })
p.on('console', m => m.type() === 'error' && console.log('consola:', m.text())); p.on('pageerror', e => console.log('error:', e.message))
await p.goto(process.env.URL_BASE ?? 'http://localhost:5317'); await p.waitForFunction(() => window.studio, null, { timeout: 12000 })
const url = await p.evaluate(([kind, ts]) => { const s = window.studio; s.setDemo(kind); const n = ts.length, cols = Math.min(n, 5), k = Math.min(540, 1920 / cols), o = document.createElement('canvas'), h = k * 16 / 9; o.width = k * cols; o.height = h * Math.ceil(n / cols); const g = o.getContext('2d'); g.imageSmoothingQuality = 'high'; ts.forEach((t, i) => { s.seek(+t); s.draw(); g.drawImage(s.canvas, (i % cols) * k, Math.floor(i / cols) * h, k, h) }); return o.toDataURL('image/png') }, [kind, ts])
writeFileSync(out, Buffer.from(url.split(',')[1], 'base64')); await b.close()
