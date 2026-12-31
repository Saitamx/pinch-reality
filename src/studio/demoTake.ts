import { H, W } from '../types.ts'
import type { View } from '../geometry/project.ts'
import { Director } from '../scene/director.ts'
import type { Bmp, Styled } from '../scene/take.ts'
import { bloomOf, palette } from '../vision/derive.ts'
import { C, ctx } from '../render/canvas.ts'
import { DUR, demoObs, type DemoKind, type DemoSource } from '../source/demo.ts'
import type { StyleId, Origin } from '../types.ts'
export const demoView: View = { rawW: W, rawH: H, rot: 0, mirror: false, outW: W, outH: H, fx: .5, fy: .5 }
export function styledFrom(id: string, style: StyleId, origin: Origin, canvas: Bmp): Styled {
  const d = ctx(canvas, true).getImageData(0, 0, canvas.width, canvas.height).data, a = new Float32Array(d.length / 4)
  for (let i = 0; i < a.length; i++) a[i] = d[4 * i + 3] / 255
  return { id, style, origin, canvas, bloom: bloomOf(canvas), palette: style === 'cyberpunk' ? ['#C9794F', C.cyan, '#12303A', C.lime] : palette(d, a) }
}
/** Corre los gestos sintéticos por los mismos detectores que usa la cámara. */
export function buildDemo(src: DemoSource, kind: DemoKind = src.kind): Director {
  const d = new Director(demoView, 'demo', {
    onCapture(l) {
      const r = src.cut('demo-' + l.capture.id, l.capture.cropPx, l.capture.seedPx)
      if (r) { l.name = r.name; pend = r.styled; d.resolveCapture(l.capture.id, r.assets) }
    },
    onStyle(l, r) { d.resolveStyle(now, r, styledFrom(`${l.name}-${r.styleId}`, r.styleId, 'demo', pend!)) },
  })
  let pend: Bmp | null = null, now = 0
  d.mode = 'extract'
  for (let i = 0; i <= DUR * 60; i++) {
    now = i / 60; d.observe(demoObs(now, kind))
    if (i === Math.round(2.45 * 60)) d.style(now, 'cyberpunk')
  }
  return d
}
