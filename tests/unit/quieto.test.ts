import { expect, test } from 'vitest'
import { Director } from '../../src/scene/director.ts'
import type { Hand } from '../../src/types.ts'
const mano = (x: number, y: number, dir: 1 | -1): Hand => { const h = Array.from({ length: 21 }, () => ({ x: x - dir * 160, y: y + 120 })); h[5] = { x: x - dir * 90, y: y + 40 }; h[17] = { x: x - dir * 170, y: y + 60 }; h[8] = { x, y }; h[4] = { x, y: y + 420 }; return h }
const nuevo = (mode: 'still' | 'wink') => { const caps: number[] = [], d = new Director({ rawW: 1080, rawH: 1920, rot: 0, mirror: false, outW: 1080, outH: 1920, fx: .5, fy: .5 }, 'creator', { onCapture: (_, t) => caps.push(t), onStyle: () => {} }); d.handy = d.faceFeed = true; d.confirm.mode = mode; return { d, caps } }
const ver = (d: Director, t: number, dx = 0, una = false) => d.observe({ t, left: mano(300 + dx, 600, 1), right: una ? null : mano(780 + dx, 600, -1), face: null })
test('el cuadro quieto captura solo, con temblor normal', () => {
  const { d, caps } = nuevo('still'); for (let t = 0; t < 2.6; t += .066) ver(d, t, Math.sin(t * 9) * 12); expect(caps.length).toBe(1); expect(caps[0]).toBeGreaterThan(1.8)
})
test('en movimiento no captura, y con otro gesto elegido tampoco', () => {
  const { d, caps } = nuevo('still'); for (let t = 0; t < 4; t += .066) ver(d, t, Math.sin(t * 2) * 110); expect(caps.length).toBe(0)
  const w = nuevo('wink'); for (let t = 0; t < 4; t += .066) ver(w.d, t); expect(w.caps.length).toBe(0)
})
test('al bajar una mano, el último cuadro sirve tres segundos', () => {
  const { d, caps } = nuevo('wink'); let t = 0; for (; t < 1; t += .066) ver(d, t); for (; t < 2.2; t += .066) ver(d, t, 0, true)
  expect(d.state).toBe('Buscar'); expect(d.captureLast(t)).not.toBeNull(); expect(caps.length).toBe(1); expect(d.state).toBe('Recorte')
  const e = nuevo('wink'); for (t = 0; t < 1; t += .066) ver(e.d, t); for (; t < 5; t += .066) ver(e.d, t, 0, true); expect(e.d.captureLast(t)).toBeNull()
})
test('las manos que formaron el cuadro no toman el recorte hasta apartarse', () => {
  const { d } = nuevo('still'); let t = 0; for (; d.state !== 'Recorte' && t < 4; t += .066) ver(d, t)
  const l = d.active!; d.resolveCapture(l.capture.id, { bounds: [0, 0, 1, 1], base: { x: .5, y: 1 }, doubt: null } as any, t); expect(d.state).toBe('Copia')
  const pinza = (x: number, y: number): Hand => { const h = mano(x, y, 1); h[4] = { x: x + 8, y: y + 10 }; return h }
  for (let k = 0; k < 10; k++, t += .066) d.observe({ t, left: pinza(320, 640), right: null, face: null }); expect(d.state).toBe('Copia'); expect(d.over).toBeNull()
  for (let k = 0; k < 10; k++, t += .066) d.observe({ t, left: pinza(520, 800), right: null, face: null }); expect(d.state).toBe('Movimiento')
})
