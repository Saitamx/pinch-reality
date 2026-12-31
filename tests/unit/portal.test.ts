import { expect, it } from 'vitest'
import { Bands } from '../../src/render/portal.ts'
import type { Hand } from '../../src/types.ts'
/** Mano sintética: `up` indica qué puntas están estiradas. */
const hand = (x: number, up: number[]): Hand => { const h: Hand = Array.from({ length: 21 }, (_, i) => ({ x: x + i, y: 500 - i })); h[0] = { x, y: 900 }; for (const [t, j] of [[8, 6], [12, 10], [16, 14], [20, 18]]) { h[j] = { x: x + t, y: 600 }; h[t] = { x: x + t, y: up.includes(t) ? 400 : 700 } } return h }
it('una banda con índice y pulgar; otra por cada dedo contiguo estirado en ambas manos', () => {
  const b = new Bands(), n = (l: number[], r = l) => b.update(hand(200, l), hand(700, r)).length
  expect(n([8])).toBe(1); expect(n([8, 12])).toBe(2); expect(n([8, 12], [8])).toBe(1); expect(n([8, 12, 16, 20])).toBe(4); expect(n([8, 20])).toBe(1)
})
import { area, pieces } from '../../src/geometry/quad.ts'
import type { Quad } from '../../src/types.ts'
it('al girar las manos en sentidos opuestos el cuadro nunca se abre ni salta: pasa a dos triángulos', () => {
  const q = (k: number): Quad => { const a = k * Math.PI, e = (x: number, s: number, w: number) => ({ x: x + Math.sin(a) * 150 * s * w, y: 800 - Math.cos(a * w) * 200 * s }); return [e(300, 1, 1), e(800, 1, 0), e(800, -1, 0), e(300, -1, 1)] }
  const total = (k: number) => pieces(q(k)).tris.reduce((s, t) => s + area(t), 0); let before = total(0), min = before
  expect(pieces(q(0)).x).toBeNull(); expect(total(0)).toBeCloseTo(200000, -2)
  for (let k = 0; k <= 1.0001; k += .01) { const n = total(k); expect(Math.abs(n - before)).toBeLessThan(12000); before = n; min = Math.min(min, n) }
  expect(min).toBeGreaterThan(60000); const end = pieces(q(1)); expect(end.x!.x).toBeCloseTo(550, 0); expect(end.x!.y).toBeCloseTo(800, 0)
})
