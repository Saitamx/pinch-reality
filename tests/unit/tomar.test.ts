import { expect, it } from 'vitest'
import { Director } from '../../src/scene/director.ts'
import { xfAt, type ObjectAssets } from '../../src/scene/take.ts'
import { solidify } from '../../src/vision/derive.ts'
import type { Hand } from '../../src/types.ts'
import type { View } from '../../src/geometry/project.ts'
const view: View = { rawW: 1080, rawH: 1920, rot: 0, mirror: false, outW: 1080, outH: 1920, fx: .5, fy: .5 }
/** Mano con el punto de pinza en (x, y) y separación `gap` entre yemas. La palma mide 100. */
const mano = (x: number, y: number, gap: number): Hand => { const h: Hand = Array.from({ length: 21 }, (_, i) => ({ x, y: y + 150 - i })); h[0] = { x, y: y + 260 }; h[9] = { x, y: y + 150 }; h[5] = { x: x - 50, y: y + 150 }; h[17] = { x: x + 50, y: y + 150 }; h[8] = { x, y: y - gap / 2 }; h[4] = { x, y: y + gap / 2 }; for (const i of [12, 16, 20]) h[i] = { x, y: y - 40 }; return h }
function escena() {
  const d = new Director(view, 'live', { onCapture: () => {}, onStyle: () => {} }); d.handy = true; let t = 0
  const paso = (left: Hand | null, right: Hand | null, s: number) => { for (let i = 0; i < Math.round(s * 25); i++) d.observe({ t: t += .04, left, right, face: null }) }
  d.manual = [{ x: 400, y: 700 }, { x: 700, y: 700 }, { x: 700, y: 1100 }, { x: 400, y: 1100 }]; const l = d.capture(t)!
  d.resolveCapture(l.capture.id, { bounds: [.1, .1, .9, .9], base: { x: .5, y: 1 }, doubt: false } as unknown as ObjectAssets, t); return { d, l, paso, xf: () => xfAt(l, t) }
}
it('el recorte aparece donde se capturó', () => { const { l } = escena(); expect(l.home.x).toBeCloseTo(550, 0); expect(l.home.y).toBeCloseTo(900, 0) })
it('avisa al pasar la mano, se toma con una pinza imperfecta, se arrastra y queda donde se suelta', () => {
  const { d, paso, xf } = escena()
  paso(mano(560, 900, 90), null, .2); expect(d.over).toMatchObject({ held: false }); expect(d.state).toBe('Copia')
  paso(mano(560, 900, 38), null, .2); expect(d.over).toMatchObject({ held: true })
  for (let k = 1; k <= 10; k++) paso(mano(560 - 20 * k, 900 + 30 * k, k === 5 ? 80 : 40), null, .04) // una lectura mala no lo suelta
  expect(d.state).toBe('Movimiento'); expect(xf().x).toBeCloseTo(350, 0); expect(xf().y).toBeCloseTo(1200, 0)
  paso(mano(360, 1200, 95), null, .3); expect(d.state).toBe('Copia'); expect(xf().x).toBeCloseTo(350, 0)
})
it('soltar cerca del origen no lo devuelve, y se puede volver a tomar', () => {
  const { d, paso, xf } = escena(); paso(mano(560, 900, 30), null, .2); paso(mano(585, 900, 30), null, .1); paso(mano(585, 900, 95), null, .5)
  expect(xf().x).toBeCloseTo(575, 0); expect(d.state).toBe('Copia'); paso(null, mano(585, 900, 30), .2); expect(d.state).toBe('Movimiento')
})
it('al retirar las manos y volver se enmarca otro, y el anterior sigue disponible', () => {
  const { d, l, paso, xf } = escena(); paso(mano(560, 900, 30), null, .2); paso(mano(260, 1300, 30), null, .2); paso(mano(260, 1300, 95), null, .3); paso(null, null, .8)
  paso(mano(300, 500, 400), mano(800, 500, 400), .1); expect(d.state).toBe('Buscar'); expect(l.fix).not.toBeNull(); expect(xf().x).toBeCloseTo(250, 0)
  paso(mano(260, 1300, 20), null, .2); expect(d.state).toBe('Movimiento'); expect(d.active).toBe(l); expect(l.tRemoved).toBeNull()
})
it('cerrar la mano sobre el recorte lo toma y no lo borra; si la mano desaparece queda suelto', () => {
  const { d, l, paso } = escena(), h = mano(560, 900, 60); for (const i of [8, 12, 16, 20]) { h[i - 2] = { x: 560, y: 1000 }; h[i] = { x: 560, y: 1060 } } h[4] = { x: 570, y: 1040 }
  paso(h, null, .8); expect(l.tRemoved).toBeNull(); expect(d.state).toBe('Movimiento'); paso(null, null, 1.6); expect(d.state).toBe('Copia')
})
it('la duda del modelo dentro del objeto no lo vuelve transparente', () => {
  const a = Float32Array.from([...Array(500).fill(.02), ...Array(300).fill(.42), ...Array(80).fill(.62), ...Array(60).fill(.98)]), s = solidify(a)
  expect(s[0]).toBe(0); expect(s[600]).toBeGreaterThan(.95); expect(s[850]).toBe(1); expect(solidify(new Float32Array(10))[0]).toBe(0)
})
it('sacar el recorte por un borde y soltarlo lo borra, y deshacer lo devuelve a su lugar', () => {
  const { d, l, paso } = escena(); paso(mano(560, 900, 30), null, .2); for (let k = 1; k <= 12; k++) paso(mano(560 - 20 * k, 900, 30), null, .04); expect(d.leaving(9)).toBe(false)
  for (let k = 13; k <= 26; k++) paso(mano(560 - 20 * k, 900, 30), null, .04); expect(d.leaving(9)).toBe(true); paso(mano(40, 900, 95), null, .3)
  expect(l.tRemoved).not.toBeNull(); expect(d.active).toBeNull(); expect(d.undo(9)).toBe(true); expect(d.active!.tRemoved).toBeNull(); expect(xfAt(d.active!, 9).x).toBeCloseTo(550, 0)
})
