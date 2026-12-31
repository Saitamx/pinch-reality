// Captura la interfaz: node scripts/ui-shot.mjs <salida.png> <ancho> <alto> "<código sobre studio>"
import { chromium } from '@playwright/test'
const [out, w, h, code = '', wait = '900'] = process.argv.slice(2), b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: +w, height: +h } })
p.on('console', m => ['error', 'warning'].includes(m.type()) && console.log('consola:', m.text())); p.on('pageerror', e => console.log('error:', e.message))
await p.goto(process.env.URL_BASE ?? 'http://localhost:5317'); await p.waitForFunction(() => window.studio, null, { timeout: 12000 })
const r = await p.evaluate(c => new Function('s', 'return (async()=>{' + c + '})()')(window.studio), code); if (r !== undefined) console.log(JSON.stringify(r))
await p.waitForTimeout(+wait); await p.screenshot({ path: out }); await b.close()
