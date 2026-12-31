import { expect, test } from 'vitest'
import { withoutHands } from '../../src/vision/hands.ts'
import type { Hand } from '../../src/types.ts'
test('borra los dedos del borde y conserva el objeto', () => {
  const w = 400, h = 400, a = new Float32Array(w * h), en = (x: number, y: number) => a[y * w + x]
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (Math.hypot(x - 230, y - 200) < 90 || y > 190 && y < 214 && x < 150) a[y * w + x] = 1 // objeto y un dedo que lo toca
  const m: Hand = Array.from({ length: 21 }, () => ({ x: -60, y: 260 })); m[5] = { x: -40, y: 205 }; m[17] = { x: -40, y: 275 }; m[6] = { x: 20, y: 203 }; m[7] = { x: 70, y: 202 }; m[8] = { x: 118, y: 202 }
  const cut = withoutHands(a, w, h, [m], { x: 230, y: 200 }); expect(cut).toBeGreaterThan(.05); expect(cut).toBeLessThan(.3)
  expect(en(60, 202)).toBe(0); expect(en(110, 202)).toBe(0); expect(en(230, 200)).toBe(1); expect(en(300, 200)).toBe(1)
})
