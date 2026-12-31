import { expect, it } from 'vitest'
import { Bands } from '../../src/render/portal.ts'
import type { Hand } from '../../src/types.ts'
/** Mano sintética: `up` indica qué puntas están estiradas. */
const hand = (x: number, up: number[]): Hand => { const h: Hand = Array.from({ length: 21 }, (_, i) => ({ x: x + i, y: 500 - i })); h[0] = { x, y: 900 }; for (const [t, j] of [[8, 6], [12, 10], [16, 14], [20, 18]]) { h[j] = { x: x + t, y: 600 }; h[t] = { x: x + t, y: up.includes(t) ? 400 : 700 } } return h }
it('una banda con índice y pulgar; otra por cada dedo contiguo estirado en ambas manos', () => {
  const b = new Bands(), n = (l: number[], r = l) => b.update(hand(200, l), hand(700, r)).length
  expect(n([8])).toBe(1); expect(n([8, 12])).toBe(2); expect(n([8, 12], [8])).toBe(1); expect(n([8, 12, 16, 20])).toBe(4); expect(n([8, 20])).toBe(1)
})
