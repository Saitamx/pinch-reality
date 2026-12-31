// Rendimiento: node scripts/medir.mjs <segundos> <ancho> <escena> [no|si] [clip] — con un clip mide el modo Creator con visión y grabación activas
import { chromium } from '@playwright/test'
const [sec = '10', w = '720', kind = 'planta', head, clip] = process.argv.slice(2)
const b = await chromium.launch({ channel: 'chrome', headless: head !== 'si', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 1440, height: 900 } })
p.on('pageerror', e => console.log('error:', e.message)); await p.goto('http://localhost:5317'); await p.waitForFunction(() => window.studio, null, { timeout: 15000 })
if (clip) { await p.getByRole('radio', { name: 'Creator' }).click(); const [c] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: 'Abrir clip' }).click()]); await c.setFiles(clip); await p.waitForFunction(() => window.studio.visionState === 'lista', null, { timeout: 20000 }); await p.waitForTimeout(1500) }
const r = await p.evaluate(async ([sec, w, kind, clip]) => {
  const s = window.studio; s.setQuality(w); if (clip) { s.rec.start(s.canvas).then(c => { window.toma = c }) } else { s.setDemo(kind); s.playing = true }
  const g = document.createElement('canvas').getContext('webgl2'), x = g.getExtension('WEBGL_debug_renderer_info'), draw = s.draw.bind(s), cost = []; s.draw = () => { const a = performance.now(); draw(); cost.push(performance.now() - a) }
  await new Promise(r => setTimeout(r, 800)); cost.length = 0; const t = []; let on = true; const f = n => { t.push(n); if (on) requestAnimationFrame(f) }; requestAnimationFrame(f); await new Promise(r => setTimeout(r, sec * 1000)); on = false
  const q = (a, k) => +a.slice().sort((a, b) => a - b)[Math.floor(a.length * k)]?.toFixed(1), d = t.slice(1).map((v, i) => v - t[i]); return { gpu: x && g.getParameter(x.UNMASKED_RENDERER_WEBGL), cuadros: t.length, fps: +(1000 * d.length / (t.at(-1) - t[0])).toFixed(1), p50: q(d, .5), p95: q(d, .95), dibujo50: q(cost, .5), dibujo95: q(cost, .95), grabando: s.rec.active, manos: s.pump?.stats.hand | 0, rostro: s.pump?.stats.face | 0 }
}, [+sec, +w, kind, !!clip]); console.log(JSON.stringify({ ancho: +w, kind, visible: head === 'si', chrome: b.version(), ...r })); await b.close()
