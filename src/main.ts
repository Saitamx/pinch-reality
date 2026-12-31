import '@fontsource/ibm-plex-mono/500.css'
import '@fontsource/ibm-plex-mono/600.css'
import { DemoSource } from './source/demo.ts'
import { buildDemo } from './studio/demoTake.ts'
import { Renderer } from './render/renderer.ts'
import { W, H } from './types.ts'
const cv = document.createElement('canvas'); cv.width = W; cv.height = H; document.body.append(cv)
await Promise.all([document.fonts.load('600 30px "IBM Plex Mono"'), document.fonts.load('500 30px "IBM Plex Mono"')])
const k = new URLSearchParams(location.search).get('k') as any ?? 'planta'
const s = new DemoSource(k), d = buildDemo(s), r = new Renderer(cv)
;(window as any).cues = d.cues
;(window as any).seek = (t: number) => { const f = s.frame(t); r.paint({ background: c => c.drawImage(f, 0, 0, W, H), take: d.take, t, hud: true, guides: false, tag: 'SIM', confirm: t > 1.45 && t < 1.8 ? .6 : 0 }); return true }
;(window as any).seek(0)
