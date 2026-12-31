import '@fontsource/ibm-plex-mono/500.css'
import '@fontsource/ibm-plex-mono/600.css'
import '@fontsource/ibm-plex-sans/400.css'
import '@fontsource/ibm-plex-sans/500.css'
import '@fontsource/ibm-plex-sans/600.css'
import './studio/style.css'
import { mount } from './studio/ui.ts'
import { crop, segment } from './vision/cutout.ts'
import { derive, roomTint } from './vision/derive.ts'
import { styledFrom } from './studio/demoTake.ts'
import { uid } from './scene/director.ts'
import { DemoSource } from './source/demo.ts'
import { Task } from './vision/vision.ts'
import { seeds, build } from './vision/cutout.ts'

// Las fuentes del HUD deben existir antes del primer cuadro grabable.
await Promise.allSettled(['500 28px "IBM Plex Mono"', '600 30px "IBM Plex Mono"'].map(f => document.fonts.load(f)))
const app = mount(document.getElementById('app')!)
let segCine: Task | null = null
app.cine.providers = {
  async cut(d, frame, clean) {
    const l = d.active!, raw = crop(uid('cine'), frame, l.capture.cropPx, clean, roomTint(frame, d.view.mirror)); segCine ??= new Task('segment'); await segCine.boot().catch(() => app.warn('Sin modelo de recorte. Uso el fondo limpio o una forma simple.'))
    return build(raw.id, raw, await segment(segCine, raw, seeds(l.capture)))
  },
  async style(a, s) {
    const p = app.scene.props.flatMap(x => x.variants).find(v => v.style === s && app.cineVariant === v.id)
    if (p) { const { fitStyled } = await import('./vision/derive.ts'); return styledFrom(p.id, s, p.origin, fitStyled(await app.bmp(p.blob), a, p.adj)) }
    return styledFrom(uid('fx'), s, 'local', app.renderer.mat.bakeLocal(a, s))
  },
}
// Acceso para pruebas visuales repetibles y diagnóstico.
Object.assign(window, { studio: app, lab: { DemoSource, derive } })
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) app.toggle(); else app.seek(3.8)
