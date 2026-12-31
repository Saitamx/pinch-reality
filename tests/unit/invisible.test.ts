import { expect, it } from 'vitest'
import { matchLight as match, median } from '../../src/source/plate.ts'
it('la mediana ignora a quien cruza por algunos fotogramas', () => {
  const fs = Array.from({ length: 9 }, (_, i) => new Uint8ClampedArray(400).fill(i < 3 ? 240 : 100 + i % 2)), o = new Uint8ClampedArray(400); median(fs, o, 0, 400)
  expect(Math.max(...o.filter((_, i) => i % 4 < 3))).toBeLessThan(102); expect(o[3]).toBe(255)
})
it('iguala la luz aunque la persona ocupe parte de la imagen, y detecta la cámara movida', () => {
  const n = 36 * 64, p = new Uint8ClampedArray(n * 4), l = new Uint8ClampedArray(n * 4)
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const v = 60 + (i * 7 + k * 31) % 120; p[4 * i + k] = v; l[4 * i + k] = i % 36 > 17 ? 30 + (i * 13) % 170 : v * [1.2, 1.1, .9][k] }
  const m = match(l, p); [1.2, 1.1, .9].forEach((v, k) => expect(m.gain![k]).toBeCloseTo(v, 1)); expect(m.off).toBeLessThan(4)
  const q = l.map((_, i) => p[(i + 4 * 11) % p.length]); expect(match(q, p).off).toBeGreaterThan(14)
})
