import { describe, expect, it } from 'vitest'
import { orient, pointerToComp, project, unorient, unproject, type Rot, type View } from '../../src/geometry/project.ts'
import { cropBox, validQuad } from '../../src/geometry/quad.ts'
import { grip, manipulate, place, sampleKeys, unplace } from '../../src/geometry/transform.ts'
import { HandIdentity } from '../../src/geometry/filter.ts'
import type { Hand, Quad } from '../../src/types.ts'
const sizes = [[1920, 1080], [1080, 1920], [1440, 1080]], rots: Rot[] = [0, 90, 180, 270]
describe('proyección', () => {
  for (const [rawW, rawH] of sizes) for (const rot of rots) for (const mirror of [false, true])
    it(`${rawW}×${rawH} giro ${rot} espejo ${mirror}`, () => {
      const v: View = { rawW, rawH, rot, mirror, outW: 1080, outH: 1920, fx: .3, fy: .5 }
      for (const p of [{ x: 0, y: 0 }, { x: 311.5, y: 742.25 }, { x: rawW, y: rawH }]) {
        const q = unorient(v, unproject(v, project(v, orient(v, p))))
        expect(Math.hypot(q.x - p.x, q.y - p.y)).toBeLessThan(.001)
      }
    })
  it('el espejo refleja en coordenadas continuas y cubre el lienzo', () => {
    const v: View = { rawW: 1920, rawH: 1080, rot: 0, mirror: false, outW: 1080, outH: 1920, fx: .5, fy: .5 }
    const a = project(v, { x: 700, y: 300 }), b = project({ ...v, mirror: true }, { x: 700, y: 300 })
    expect(a.x + b.x).toBeCloseTo(1080); expect(a.y).toBeCloseTo(b.y)
    expect(unproject(v, { x: 1080, y: 0 }).x - unproject(v, { x: 0, y: 0 }).x).toBeCloseTo(607.5)
  })
  it('descuenta las bandas del visor', () => {
    const p = pointerToComp({ left: 10, top: 20, width: 1000, height: 960 }, 510, 500, 1080, 1920)
    expect(p.x).toBeCloseTo(540); expect(p.y).toBeCloseTo(960)
  })
})
describe('cuadro', () => {
  const q: Quad = [{ x: 200, y: 300 }, { x: 700, y: 310 }, { x: 690, y: 900 }, { x: 210, y: 890 }], A = 1080 * 1920
  it('acepta el orden estable y rechaza cruces y áreas pequeñas', () => {
    expect(validQuad(q, A)).toBe(true)
    expect(validQuad([q[1], q[0], q[2], q[3]], A)).toBe(false)
    expect(validQuad([q[1], q[0], q[3], q[2]], A)).toBe(false)
    expect(validQuad(q.map(p => ({ x: p.x / 6, y: p.y / 6 })) as Quad, A)).toBe(false)
  })
  it('limita el recorte a la fuente', () => expect(cropBox(q, 720, 920)).toEqual([140, 228, 580, 692]))
})
describe('manipulación', () => {
  const f = { x: 400, y: 500, s: 1, a: 0 }
  it('dos pinzas: escala y giro alrededor del centro', () => {
    const r = manipulate(grip([{ x: 300, y: 500 }, { x: 500, y: 500 }], f), [{ x: 400, y: 350 }, { x: 400, y: 650 }])
    expect(r.s).toBeCloseTo(1.5); expect(r.a).toBeCloseTo(Math.PI / 2); expect(r.x).toBeCloseTo(400); expect(r.y).toBeCloseTo(500)
  })
  it('toma el camino angular corto', () => {
    const g = grip([{ x: 500, y: 501 }, { x: 300, y: 499 }], f)
    expect(Math.abs(manipulate(g, [{ x: 500, y: 499 }, { x: 300, y: 501 }]).a)).toBeLessThan(.05)
  })
  it('de dos pinzas a una no salta', () => {
    const p = [{ x: 250, y: 480 }, { x: 640, y: 530 }]
    const a = manipulate(grip([{ x: 300, y: 500 }, { x: 500, y: 500 }], f), p), b = manipulate(grip([p[1]], a), [p[1]])
    expect(b).toEqual(a)
  })
  it('respeta los límites', () => {
    const g = grip([{ x: 0, y: 0 }, { x: 10, y: 0 }], { ...f, s: 3 })
    expect(manipulate(g, [{ x: 0, y: 0 }, { x: 900, y: 0 }]).s).toBeCloseTo(4)
  })
  it('place y unplace son inversas', () => {
    const xf = { x: 10, y: 20, s: 1.7, a: .6 }, q = unplace(xf, place(xf, { x: 33, y: -8 }))
    expect(q.x).toBeCloseTo(33); expect(q.y).toBeCloseTo(-8)
  })
  it('interpola claves', () => expect(sampleKeys([{ t: 0, xf: f }, { t: 1, xf: { ...f, x: 500 } }], .25).x).toBeCloseTo(425))
})
it('cruzar las manos no intercambia su identidad', () => {
  const h = (x: number): Hand => Array.from({ length: 21 }, () => ({ x, y: 500 })), id = new HandIdentity()
  id.assign([h(300), h(700)], 0); id.assign([h(480), h(520)], .1)
  const r = id.assign([h(560), h(440)], .15)
  expect([r.left![0].x, r.right![0].x]).toEqual([560, 440])
  const s = new HandIdentity(); s.assign([h(300), h(700)], 0)
  for (let i = 1; i <= 8; i++) s.assign([h(700 - 50 * i), h(300 + 50 * i)], i * .03) // coinciden en i = 4
  expect(s.assign([h(690), h(310)], .27).left![0].x).toBe(690)
})
