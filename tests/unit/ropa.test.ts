import { describe, expect, it } from 'vitest'
import { core, solid, Dresser, collar, skull, split } from '../../src/vision/cloth.ts'
import { toMask } from '../../src/render/garment.ts'
import { shift } from '../../src/render/drift.ts'
import { SkullPose, zoneOf, type Head } from '../../src/geometry/head.ts'
const w = 40, h = 80, scene = (top: number[], low: number[], cut = 50) => { const a = new Uint8Array(w * h), d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, on = y > 20 && x > 8 && x < 32; a[i] = on ? 255 : 0; d.set([...(on ? y < cut ? top : low : [250, 250, 250]), 255], i * 4) } return { a, d } }
describe('ropa', () => {
  it('encuentra la cintura donde cambia el color', () => { const { a, d } = scene([30, 30, 32], [60, 90, 150]), r = split(a, d, w, h, [.45, .85]); expect(r.waist! * h).toBeGreaterThan(47); expect(r.waist! * h).toBeLessThan(53); expect(r.ref[1]).toBeGreaterThan(r.ref[0] * 3) })
  it('sin cambio de color no inventa una cintura', () => { const { a, d } = scene([90, 90, 90], [92, 90, 91]); expect(split(a, d, w, h, [.45, .85]).waist).toBeNull() })
  it('lleva la composición a la silueta, también en espejo y con desplazamiento', () => { const at = (m: number[], x: number, y: number) => [m[0] * x + m[3] * y + m[6], m[1] * x + m[4] * y + m[7]], a = at(toMask([{ x: 1080, y: 0 }, { x: 0, y: 0 }, { x: 1080, y: 1920 }]), 270, 480), b = at(toMask([{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 0, y: 1000 }], 100, 50), 600, 550); expect(a[0]).toBeCloseTo(.75); expect(a[1]).toBeCloseTo(.25); expect(b[0]).toBeCloseTo(.5); expect(b[1]).toBeCloseTo(.5) })
  it('reconoce pecho y pantalón, y deja libre la franja entre ambos', () => { const H: Head = { t: 0, x: 540, y: 300, s: 10, r: [1, 0, 0], u: [0, 1, 0], f: [0, 0, 1] }, z = (y: number) => zoneOf(H, { x: 460, y: 300 + y * 10 }, { x: 620, y: 300 + y * 10 }); expect([z(35), z(57), z(80)]).toEqual(['torso', null, 'pantalon']); })
  it('recuerda la ropa detrás de una mano y no la inventa en el rostro', () => {
    const n = 64, D = new Dresser(), look = { roi: [0, 0, 1, 1] as [number, number, number, number], range: [.6, .9] as [number, number], anchor: [.5, .2] as [number, number], neck: [.5, .2, .4] as [number, number, number] }
    const sees = (hx: number) => { const c = Array.from({ length: 6 }, () => new Float32Array(n * n)), d = new Uint8ClampedArray(n * n * 4); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x, face = y < 16 && x > 24 && x < 40, hand = hx >= 0 && x >= hx && x < hx + 10 && y > 30 && y < 42, cl = y >= 20 && x > 12 && x < 52, k = face ? 3 : hand ? 2 : cl ? 4 : 0; c[k][i] = 1; d.set(k === 3 || k === 2 ? [210, 160, 130, 255] : k === 4 ? [40, 60, 120, 255] : [240, 240, 235, 255], i * 4) } return D.see(c, d, n, n, look) }
    for (let i = 0; i < 3; i++) sees(-1); let r = sees(26); for (let i = 0; i < 12; i++) r = sees(26); expect(r.behind[36 * n + 30]).toBeGreaterThan(200); expect(r.behind[8 * n + 32]).toBeLessThan(40); expect(r.behind[36 * n + 5]).toBeLessThan(40)
    const at = (q: number[]) => { const k = (q[0] >> 4) + (q[1] >> 4) * 16 + (q[2] >> 4) * 256; return [r.lut[k * 4], r.lut[k * 4 + 1]] }; expect(at([40, 60, 120])[0]).toBeGreaterThan(180); expect(at([210, 160, 130])[1]).toBeGreaterThan(180); expect(at([210, 160, 130])[0]).toBeLessThan(80)
  })
  it('mide el ancho del cuello donde entra en la ropa', () => { const n = 64, cl = new Uint8Array(n * n), sk = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { if (y < 30 && x >= 26 && x < 38) sk[y * n + x] = 1; else if (y >= 26 && x > 8 && x < 56) cl[y * n + x] = 255 } const r = collar(cl, sk, n, n, [.5, .2, .7])!; expect(r.x0).toBeCloseTo(26 / n, 2); expect(r.x1).toBeCloseTo(38 / n, 2); expect(r.y).toBeCloseTo(26 / n, 1); expect(collar(cl, new Float32Array(n * n), n, n, [.5, .2, .7])).toBeNull() })
  it('sostiene la pose de perfil y de espaldas, y vuelve por el otro lado', () => {
    const P = new SkullPose(), h: Head = { t: 0, x: 540, y: 400, s: 10, r: [1, 0, 0], u: [0, 1, 0], f: [0, 0, 1] }; for (let i = 0; i < 20; i++) P.learn(h, { x: 540, y: 375, h: 250, face: .6, off: 0 }); const g = P.guess(1, { x: 540, y: 375, h: 250, face: .6, off: 0 }); expect(g.s).toBeCloseTo(10, 0); expect(g.y).toBeCloseTo(400, -1)
    const go = (face: number, off: number) => { let q = g; for (let i = 0; i < 8; i++) q = P.guess(2, { x: 540, y: 375, h: 250, face, off }); return q }; expect(go(.3, .3).f[0]).toBeGreaterThan(.8); expect(go(0, 0).f[2]).toBeLessThan(-.9); expect(go(.3, -.3).f[0]).toBeLessThan(-.8); expect(go(.6, 0).f[2]).toBeGreaterThan(.9)
  })
  it('sin persona no hay cabeza', () => { const n = 32; expect(skull(Array.from({ length: 6 }, () => new Float32Array(n * n)), n, n)).toBeNull() })
  it('mide cuánto se movió el cuerpo entre dos imágenes', () => { const w = 60, h = 80, im = (dx: number, dy: number) => { const g = new Uint8Array(w * h).fill(200); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const X = x - 20 - dx, Y = y - 20 - dy; if (X >= 0 && X < 20 && Y >= 0 && Y < 30) g[y * w + x] = 60 + (X * 37 + Y * 91) % 50 } return g }, m = shift(im(0, 0), im(4, -3), w, h, 30, 35, 12); expect(m[0]).toBeCloseTo(4, 0); expect(m[1]).toBeCloseTo(-3, 0); expect(shift(im(0, 0), im(0, 0), w, h, 30, 35, 12)).toEqual([0, 0]) })
})
describe('tela sólida', () => {
  it('una duda media es ropa completa, no transparencia', () => { expect(solid(.6)).toBe(1); expect(solid(.25)).toBe(0) })
  it('encuentra la cintura entre dos telas oscuras', () => { const { a, d } = scene([14, 16, 32], [15, 15, 16]); const r = split(a, d, w, h, [.45, .85]); expect(r.waist! * h).toBeGreaterThan(47); expect(r.waist! * h).toBeLessThan(53) })
  it('completa el centro del torso, pero no tapa una mano', () => {
    const n = 100, a = new Uint8Array(n * n), skin = new Float32Array(n * n); for (let y = 20; y < 32; y++) for (let x = 30; x < 70; x++) a[y * n + x] = 255
    for (let x = 48; x < 53; x++) skin[45 * n + x] = .9
    core(a, skin, n, n, { roi: [0, 0, 1, 1], range: [.6, .9], anchor: [.5, .15], neck: [.5, .2, .345], aspect: 1 })
    expect(a[40 * n + 50]).toBe(200); expect(a[45 * n + 50]).toBe(0); expect(a[40 * n + 20]).toBe(0); expect(a[80 * n + 50]).toBe(0)
  })
})
