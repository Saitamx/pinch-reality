import { expect, test } from 'vitest'
import { TiltDetector } from '../../src/scene/gestures.ts'
import { Windows, shapeFrom } from '../../src/render/windows.ts'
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
test('la ventana conserva las cuatro esquinas exactas del cuadro', () => {
  const c: Quad = [{ x: 210, y: 330 }, { x: 640, y: 270 }, { x: 700, y: 820 }, { x: 160, y: 760 }], { poly, xf } = shapeFrom(c)
  poly.forEach((p, i) => { expect(p.x * Math.cos(xf.a) - p.y * Math.sin(xf.a) + xf.x).toBeCloseTo(c[i].x, 6); expect(p.x * Math.sin(xf.a) + p.y * Math.cos(xf.a) + xf.y).toBeCloseTo(c[i].y, 6) })
})
const abre = (x: number, y: number, r: number, k = 1): Hand => { // k = tamaño de la mano; r = separación índice y pulgar respecto de la palma
  const h: Hand = Array.from({ length: 21 }, () => ({ x: x + 40 * k, y: y + 90 * k })); h[0] = { x, y: y + 230 * k }; h[5] = { x: x - 40 * k, y: y + 90 * k }; h[17] = { x: x + 60 * k, y: y + 90 * k }; h[9] = { x, y: y + 80 * k }
  for (const i of [6, 10, 14, 18]) h[i] = { x: x + (i - 6) * 8 * k, y: y + 40 * k }; for (const i of [12, 16, 20]) h[i] = { x: x + (i - 6) * 8 * k, y: y + 60 * k }; h[8] = { x: x - 50 * r * k, y }; h[4] = { x: x + 50 * r * k, y: y + 10 * k }; return h
}
test('abrir poco suelta en el lugar, con mano grande o chica, y no se vuelve a pegar', () => {
  for (const k of [1, .4]) {
    const v = new Windows(); v.clips = [{ id: 'a', name: 'a', url: '' }]; v.add(q(300, 600), 0); let t = 2; const ver = (n: number, h: () => Hand) => { for (let i = 0; i < n; i++, t += .066) v.observe(t, h(), null, false) }
    ver(5, () => abre(500, 800, .12, k)); expect(v.over?.held).toBe(true); let i = 0; ver(6, () => abre(500 + 15 * ++i, 800, .12, k)); const x = v.items[0].xf.x
    let r = .12; ver(5, () => abre(590 + 12, 812, r += .07, k)); expect(v.over?.held ?? false).toBe(false); expect(Math.abs(v.items[0].xf.x - x)).toBeLessThan(20)
    ver(12, () => abre(640, 850, .38, k)); expect(v.over?.held ?? false).toBe(false); expect(Math.abs(v.items[0].xf.x - x)).toBeLessThan(20) // dedos a medio abrir encima
    ver(4, () => abre(640, 850, .75, k)); ver(4, () => abre(640, 850, .12, k)); expect(v.over?.held).toBe(true) // al abrir y volver a juntar sí la toma
  }
})
test('sacarla por un borde y soltar la borra con aviso, y deshacer la devuelve a su lugar', () => {
  const v = new Windows(); v.clips = ['a', 'b'].map(id => ({ id, name: id, url: '' })); v.add(q(300, 600), 0); v.add(q(300, 1300), 0); let t = 2; const ver = (n: number, h: () => Hand | null) => { for (let i = 0; i < n; i++, t += .066) v.observe(t, h(), null, false) }
  ver(5, () => abre(500, 800, .12)); let x = 500; ver(10, () => abre(x += 20, 800, .12)); expect(v.doomed).toBeNull(); ver(16, () => abre(x += 20, 800, .12)); expect(v.doomed?.clip.id).toBe('a')
  ver(5, () => abre(x, 800, .6)); expect(v.items.map(w => w.clip.id)).toEqual(['b']); expect(v.undo()).toBe(true); expect(v.items.find(w => w.clip.id === 'a')!.xf).toMatchObject({ x: 500, y: 850 })
  ver(3, () => null); ver(4, () => abre(500, 800, .8)); x = 500; ver(5, () => abre(500, 800, .12)); ver(27, () => abre(x += 20, 800, .12)); ver(16, () => null); expect(v.items.length).toBe(1) // la mano sale de cámara con la ventana en el borde
  v.undo(); v.removeAll(77); expect(v.items.length).toBe(0); v.undo(); expect(v.items.length).toBe(2)
})
