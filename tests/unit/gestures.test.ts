import { describe, expect, it } from 'vitest'
import { ConfirmDetector, FistDetector, FrameDetector, PinchDetector, calibrate, quadFrom } from '../../src/scene/gestures.ts'
import type { Face, Hand } from '../../src/types.ts'
const face = (o: Partial<Face> = {}): Face => ({ blinkL: .05, blinkR: .05, jaw: 0, pitch: 0, box: [0, 0, 1, 1], ...o })
/** Corre a 30 Hz y devuelve los instantes de confirmación. */
function run(d: ConfirmDetector, until: number, f: (t: number) => Face | null) {
  const out: number[] = []
  for (let i = 0; i / 30 <= until; i++) if (d.update(i / 30, f(i / 30))) out.push(i / 30)
  return out
}
const between = (t: number, a: number, b: number) => t >= a && t < b
describe('confirmación', () => {
  it('un guiño confirma una vez, con cualquiera de los ojos', () => {
    expect(run(new ConfirmDetector(), 3, t => face(between(t, 1, 1.3) ? { blinkL: .8 } : {}))).toHaveLength(1)
    expect(run(new ConfirmDetector(), 3, t => face(between(t, 1, 1.3) ? { blinkR: .8 } : {}))).toHaveLength(1)
  })
  it('rechaza parpadeo bilateral y toque breve', () => {
    for (const [b, o] of [[1.3, { blinkL: .8, blinkR: .8 }], [1.1, { blinkL: .8 }]] as const)
      expect(run(new ConfirmDetector(), 3, t => face(between(t, 1, b) ? o : {}))).toHaveLength(0)
  })
  it('acepta guiños reales: sostenido, a medias, con el otro ojo entrecerrado y con pocas muestras', () => {
    expect(run(new ConfirmDetector(), 3, t => face(between(t, 1, 2) ? { blinkL: .8 } : {}))).toHaveLength(1)
    expect(run(new ConfirmDetector(), 3, t => face(between(t, 1, 1.4) ? { blinkL: .56, blinkR: .22 } : {}))).toHaveLength(1)
    expect(run(new ConfirmDetector(), 3, t => face(between(t, 1, 1.4) ? { blinkL: .45, blinkR: .85 } : {}))).toHaveLength(1)
    const d = new ConfirmDetector(); let n = 0; for (let t = 0; t < 3; t += .09) if (d.update(t, face(between(t, 1, 1.3) ? { blinkL: .7, blinkR: .3 } : {}))) n++
    expect(n).toBe(1)
  })
  it('mirar hacia abajo no bloquea el guiño ni lo dispara', () => {
    const down = (t: number) => t > .5 ? .42 : .05
    expect(run(new ConfirmDetector(), 6, t => face({ blinkL: down(t), blinkR: down(t) }))).toHaveLength(0)
    expect(run(new ConfirmDetector(), 6, t => face({ blinkL: between(t, 4, 4.4) ? .85 : down(t), blinkR: down(t) }))).toHaveLength(1)
  })
  it('un fotograma sin rostro no corta el guiño', () =>
    expect(run(new ConfirmDetector(), 3, t => between(t, 1.1, 1.17) ? null : face(between(t, 1, 1.35) ? { blinkL: .8 } : {}))).toHaveLength(1))
  it('un parpadeo desfasado no pasa por guiño', () =>
    expect(run(new ConfirmDetector(), 3, t => face({ blinkL: between(t, 1, 1.25) ? .8 : 0, blinkR: between(t, 1.07, 1.25) ? .8 : 0 }))).toHaveLength(0))
  it('espera 900 ms antes de rearmar', () => {
    const f = (gap: number) => (t: number) => face(between(t, 1, 1.25) || between(t, 1.25 + gap, 1.5 + gap) ? { blinkL: .8 } : {})
    expect(run(new ConfirmDetector(), 4, f(.4))).toHaveLength(1)
    expect(run(new ConfirmDetector(), 4, f(1.2))).toHaveLength(2)
  })
  it('perder el rostro durante el guiño no confirma', () =>
    expect(run(new ConfirmDetector(), 3, t => between(t, 1.1, 1.3) ? null : face(between(t, 1, 1.3) ? { blinkL: .8 } : {}))).toHaveLength(0))
  it('asentir y boca abierta', () => {
    const n = new ConfirmDetector(); n.mode = 'nod'
    expect(run(n, 3, t => face({ pitch: between(t, 1, 1.4) ? 15 : 0 }))).toHaveLength(1)
    expect(run(Object.assign(new ConfirmDetector(), { mode: 'nod' as const }), 4, t => face({ pitch: between(t, 1, 2.2) ? 15 : 0 }))).toHaveLength(0)
    expect(run(Object.assign(new ConfirmDetector(), { mode: 'mouth' as const }), 3, t => face({ jaw: between(t, 1, 1.6) ? .7 : 0 }))).toHaveLength(1)
  })
  it('la calibración absorbe un ojo naturalmente entrecerrado', () => {
    const d = new ConfirmDetector(); d.calib = calibrate(Array.from({ length: 60 }, () => face({ blinkL: .35 })))
    expect(run(d, 3, t => face({ blinkL: between(t, 1, 1.3) ? .9 : .35 }))).toHaveLength(1)
  })
})
const hand = (gap: number, x = 0): Hand => {
  const h: Hand = Array.from({ length: 21 }, (_, i) => ({ x: x + i, y: 200 - i }))
  h[0] = { x, y: 300 }; h[9] = { x, y: 200 }; h[5] = { x: x - 50, y: 200 }; h[17] = { x: x + 50, y: 200 }
  h[8] = { x, y: 100 }; h[4] = { x, y: 100 + gap }; return h
}
it('pinza con histéresis; la pérdida no suelta', () => {
  const p = new PinchDetector()
  expect(p.update(0, hand(35)).on).toBe(false); expect(p.update(.03, hand(20)).on).toBe(true)
  expect(p.update(.06, hand(38)).on).toBe(true)
  expect(p.update(.16, null)).toEqual({ on: true, lost: false }); expect(p.update(.3, null)).toEqual({ on: true, lost: true })
  expect(p.update(.33, hand(50)).on).toBe(false)
})
it('el marco pide 300 ms seguidos y usa solo 4 y 8', () => {
  const d = new FrameDetector(1080 * 1920), l = hand(500, 200), r = hand(500, 700)
  l[12] = { x: 999, y: 5 }
  expect(quadFrom(l, r)).toEqual([l[8], r[8], r[4], l[4]])
  expect(d.update(0, quadFrom(l, r))).toBe(false); expect(d.update(.2, quadFrom(l, r))).toBe(false)
  expect(d.update(.25, null)).toBe(false); expect(d.update(.4, quadFrom(l, r))).toBe(false); expect(d.update(.71, quadFrom(l, r))).toBe(true)
  expect(d.update(.8, quadFrom(r, l))).toBe(false)
})
it('el puño dispara una vez y nunca durante una pinza', () => {
  const h = hand(10); h[0] = { x: 0, y: 300 }
  for (const i of [8, 12, 16, 20]) { h[i - 2] = { x: 0, y: 180 }; h[i] = { x: 0, y: 240 } } h[4] = { x: 10, y: 220 }
  const f = new FistDetector(); let n = 0
  for (let i = 0; i < 60; i++) if (f.update(i / 30, h, false)) n++
  expect(n).toBe(1); expect(f.update(3, h, true)).toBe(false)
})
