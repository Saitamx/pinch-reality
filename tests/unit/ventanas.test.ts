import { expect, test } from 'vitest'
import { TiltDetector } from '../../src/scene/gestures.ts'
import { Windows } from '../../src/render/windows.ts'
import type { Face, Hand, Quad } from '../../src/types.ts'
const cara = (roll: number) => ({ roll }) as unknown as Face
test('cada inclinación leve a la derecha avanza una vez, y se puede repetir', () => {
  const d = new TiltDetector(), out: number[] = []; let t = 1
  const ver = (g: number, s: number) => { for (const e = t + s; t < e; t += .07) { const r = d.update(t, cara(g)); if (r) out.push(r) } }
  ver(2, 1); for (let i = 0; i < 3; i++) { ver(-11, .3); ver(2, .3) } expect(out).toEqual([1, 1, 1]); ver(15, .3); ver(2, .3); expect(out).toEqual([1, 1, 1, -1])
  ver(5, 1); ver(0, 1); expect(out.length).toBe(4)
})
const q = (x: number, y: number): Quad => [{ x, y }, { x: x + 400, y }, { x: x + 400, y: y + 500 }, { x, y: y + 500 }]
test('cada cuadro abre el siguiente video y salta los que ya están', () => {
  const v = new Windows(); v.clips = ['a', 'b', 'c'].map(id => ({ id, name: id, url: '' })); v.add(q(50, 100), 1); v.add(q(550, 100), 2); v.next = 0; v.add(q(50, 900), 3)
  expect(v.items.map(w => w.clip.id)).toEqual(['a', 'b', 'c']); expect(v.items[0].xf).toMatchObject({ x: 250, y: 350, a: 0 }); expect(v.hit({ x: 560, y: 120 })!.clip.id).toBe('b')
  expect(v.down({ x: 600, y: 300 })).toBe(true); v.move({ x: 1500, y: 300 }); v.up(); expect(v.items.length).toBe(2)
})
const mano = (x: number, y: number, dir: number): Hand => { const h: Hand = Array.from({ length: 21 }, (_, i) => ({ x: x - dir * 20, y: y + 160 + i })); h[5] = { x: x - dir * 10, y: y + 90 }; h[8] = { x, y }; h[4] = { x: x + dir * 130, y: y + 200 }; return h }
test('una pinza sobre la ventana la mueve y al abrir queda fija', () => {
  const v = new Windows(); v.clips = [{ id: 'a', name: 'a', url: '' }]; v.add(q(300, 600), 0); const pinza = (x: number, y: number) => { const h = mano(x, y, 1); h[4] = { x: x + 6, y: y + 8 }; return h }
  let t = 2; for (let k = 0; k < 6; k++, t += .066) v.observe(t, pinza(500, 850), null, true); expect(v.over?.held).toBe(true)
  for (let k = 1; k <= 6; k++, t += .066) v.observe(t, pinza(500 + k * 20, 850 - k * 30), null, true); const x = v.items[0].xf.x; expect(x).toBeGreaterThan(560)
  for (let k = 0; k < 8; k++, t += .066) v.observe(t, mano(620, 670, 1), null, true); expect(v.over?.held ?? false).toBe(false); expect(Math.abs(v.items[0].xf.x - x)).toBeLessThan(60)
})
