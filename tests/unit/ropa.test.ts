import { describe, expect, it } from 'vitest'
import { split } from '../../src/vision/cloth.ts'
import { toMask, waistRange } from '../../src/render/garment.ts'
import { zoneOf, type Head } from '../../src/geometry/head.ts'
const w = 40, h = 80, scene = (top: number[], low: number[], cut = 50) => { const a = new Uint8Array(w * h), d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, on = y > 20 && x > 8 && x < 32; a[i] = on ? 255 : 0; d.set([...(on ? y < cut ? top : low : [250, 250, 250]), 255], i * 4) } return { a, d } }
describe('ropa', () => {
  it('encuentra la cintura donde cambia el color', () => { const { a, d } = scene([30, 30, 32], [60, 90, 150]), r = split(a, d, w, h, [.45, .85]); expect(r.waist! * h).toBeGreaterThan(47); expect(r.waist! * h).toBeLessThan(53); expect(r.ref[1]).toBeGreaterThan(r.ref[0] * 3) })
  it('sin cambio de color no inventa una cintura', () => { const { a, d } = scene([90, 90, 90], [92, 90, 91]); expect(split(a, d, w, h, [.45, .85]).waist).toBeNull() })
  it('lleva la composición a la silueta, también en espejo y con desplazamiento', () => { const at = (m: number[], x: number, y: number) => [m[0] * x + m[3] * y + m[6], m[1] * x + m[4] * y + m[7]], a = at(toMask([{ x: 1080, y: 0 }, { x: 0, y: 0 }, { x: 1080, y: 1920 }]), 270, 480), b = at(toMask([{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 0, y: 1000 }], 100, 50), 600, 550); expect(a[0]).toBeCloseTo(.75); expect(a[1]).toBeCloseTo(.25); expect(b[0]).toBeCloseTo(.5); expect(b[1]).toBeCloseTo(.5) })
  it('reconoce pecho y pantalón, y deja libre la franja entre ambos', () => { const H: Head = { t: 0, x: 540, y: 300, s: 10, r: [1, 0, 0], u: [0, 1, 0], f: [0, 0, 1] }, z = (y: number) => zoneOf(H, { x: 460, y: 300 + y * 10 }, { x: 620, y: 300 + y * 10 }); expect([z(35), z(57), z(80)]).toEqual(['torso', null, 'pantalon']); const r = waistRange(H, [{ x: 0, y: 0 }, { x: 1080, y: 0 }, { x: 0, y: 1920 }]); expect(r[0]).toBeLessThan(r[1]) })
})
