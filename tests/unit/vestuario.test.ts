import { describe, expect, it } from 'vitest'
import { TouchDetector, fitHead, framing, place, zoneOf, type Head, type V3 } from '../../src/geometry/head.ts'
import type { Hand } from '../../src/types.ts'
const CANON: V3[] = [[0, -1.127, 7.476], [0, 8.262, 4.482], [-4.446, 2.664, 3.173], [-1.856, 2.585, 3.758], [0, -9.403, 4.264], [0, 3.271, 5.236], [-7.664, .673, -2.436], [4.446, 2.664, 3.173], [1.856, 2.585, 3.758], [7.664, .673, -2.436]]
const h: Head = { t: 0, x: 540, y: 800, s: 20, r: [1, 0, 0], u: [0, 1, 0], f: [0, 0, 1] }
/** Mano con el índice estirado en (x, y). `L`: pulgar abierto hacia abajo, como en un cuadro. */
const hand = (x: number, y: number, d: number, L = false): Hand => { const k: Hand = Array.from({ length: 21 }, () => ({ x: x - d * 60, y: y + 110 })); k[0] = { x: x - d * 190, y: y + 210 }; k[5] = { x: x - d * 75, y: y + 75 }; k[6] = { x: x - d * 50, y: y + 50 }; k[17] = { x: x - d * 130, y: y + 170 }; k[9] = { x: x - d * 95, y: y + 95 }; k[8] = { x, y }; k[4] = L ? { x, y: y + 330 } : { x: x - d * 55, y: y + 95 }; return k }
const pair = (dx: number, cy: number, L = false) => [hand(h.x - dx * h.s, h.y - cy * h.s, 1, L), hand(h.x + dx * h.s, h.y - cy * h.s, -1, L)] as const
describe('pose de la cabeza', () => {
  it.each([[0, false], [.5, false], [-.6, true]])('recupera lugar y tamaño con giro %s y espejo %s', (a, mirror) => {
    const rot = [Math.cos(a), 0, -Math.sin(a), 0, 1, 0, Math.sin(a), 0, Math.cos(a)], sx = mirror ? -1 : 1, pts = CANON.map(c => ({ x: 300 + sx * 17 * (Math.cos(a) * c[0] + Math.sin(a) * c[2]), y: 700 - 17 * c[1] })), q = fitHead(1, rot, pts, mirror)!
    expect(q.s).toBeCloseTo(17, 1); expect(q.x).toBeCloseTo(300, 0); expect(q.y).toBeCloseTo(700, 0); CANON.forEach((c, i) => { const p = place(q, c); expect(p.x).toBeCloseTo(pts[i].x, 0) })
  })
})
describe('toque con los dos índices', () => {
  const run = (t: TouchDetector, l: Hand | null, r: Hand | null, from: number, to: number) => { const out = []; for (let i = from; i < to; i += .05) { const z = t.update(i, { ...h, t: i }, l, r); if (z) out.push(z) } return out }
  it('reconoce ojos, frente y cuello', () => { const z = (y: number) => zoneOf(h, { x: h.x - 80, y: h.y - y * 20 }, { x: h.x + 80, y: h.y - y * 20 }); expect([z(2.6), z(9), z(-15), z(-4), z(40)]).toEqual(['gafas', 'jockey', 'collar', null, null]) })
  it('cambia una sola vez hasta retirar las manos', () => { const t = new TouchDetector(), [l, r] = pair(5, 2.6); expect(run(t, l, r, 0, 2)).toEqual(['gafas']); expect(t.busy).toBe(true); run(t, null, null, 2, 2.6); expect(t.busy).toBe(false); expect(run(t, l, r, 2.6, 3.6)).toEqual(['gafas']) })
  it('pasar de los ojos a la frente cuenta como otro toque', () => { const t = new TouchDetector(); expect([...run(t, ...pair(5, 2.6), 0, 1), ...run(t, ...pair(4, 10), 1, 2)]).toEqual(['gafas', 'jockey']) })
  it('un cuadro alrededor de la cara no es un toque', () => { const [l, r] = pair(8, 10, true), t = new TouchDetector(); expect(framing(l, r)).toBe(true); expect(run(t, l, r, 0, 2)).toEqual([]); expect(t.busy).toBe(false) })
  it('necesita las dos manos', () => { const t = new TouchDetector(), [l] = pair(5, 2.6); expect(run(t, l, null, 0, 2)).toEqual([]) })
})
