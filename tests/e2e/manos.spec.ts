import { expect, test } from '@playwright/test'
import { abrir } from './ayuda.ts'
/** Las manos y el rostro son sintéticos, pero recorren el mismo camino que la cámara: normalizador, director, captura y lienzo. */
test('guiño captura y el filtro cambia lo que hay dentro del marco', async ({ page }) => {
  await abrir(page); await page.getByRole('radio', { name: 'Creator' }).click(); const [c] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Abrir clip' }).click()]); await c.setFiles('tests/fixtures/clip/actor.mp4')
  await expect.poll(() => page.evaluate(() => window.studio.visionState), { timeout: 20_000 }).toBe('lista')
  await page.evaluate(() => {
    const n = window.studio.pump.norm, g = window as any; g.ojo = [.1, .1]
    const mano = (x: number) => { const h = Array.from({ length: 21 }, (_, i) => ({ x: x + i, y: 1000 })); h[0] = { x, y: 1300 }; h[8] = { x, y: 560 }; h[4] = { x, y: 1040 }; for (const [t, j] of [[12, 10], [16, 14], [20, 18]]) { h[j].y = 980; h[t].y = 1060 } return h }
    n.hands = () => ({ left: mano(180), right: mano(640) }); n.face = () => ({ blinkL: g.ojo[0], blinkR: g.ojo[1], jaw: 0, pitch: 0, box: [600, 200, 200, 280] })
  })
  await expect.poll(() => page.evaluate(() => window.studio.director.state)).toBe('Armado'); await expect(page.locator('.seen .on')).toHaveCount(3)
  const color = () => page.evaluate(() => { const c = window.studio.canvas, k = c.width / 1080, o = new OffscreenCanvas(1, 1).getContext('2d')!; o.drawImage(c, 250 * k, 620 * k, 300 * k, 300 * k, 0, 0, 1, 1); return [...o.getImageData(0, 0, 1, 1).data].slice(0, 3) })
  await page.getByRole('button', { name: 'Sin efecto' }).click(); await page.waitForTimeout(400); const base = await color()
  for (const f of ['Negativo', 'Térmico']) { await page.getByRole('button', { name: f, exact: true }).click(); await page.waitForTimeout(400); const v = await color(); expect(Math.max(...v.map((x, i) => Math.abs(x - base[i])))).toBeGreaterThan(40) }
  // Girar una mano cruza los lados. El cuadro sigue ahí, también si la otra se pierde un momento.
  const giro = await page.evaluate(async () => {
    const n = window.studio.pump.norm, f = n.hands, P = window.studio.portal as any; let min = 1; const t0 = performance.now()
    n.hands = (r: any, t: number) => { const o = f.call(n, r, t), k = Math.min(1, (performance.now() - t0) / 900) * Math.PI, h = o.right!; h[8] = { x: 640 + Math.sin(k) * 120, y: 800 - Math.cos(k) * 240 }; h[4] = { x: 640 - Math.sin(k) * 120, y: 800 + Math.cos(k) * 240 }; const el = performance.now() - t0; return { left: el > 400 && el < 650 ? null : o.left, right: h } }
    while (performance.now() - t0 < 1800) { await new Promise(r => requestAnimationFrame(r)); min = Math.min(min, P.a) } const q = P.held[0]; n.hands = f; return { min, cruzado: q[1].y > q[2].y }
  })
  expect(giro).toEqual({ min: 1, cruzado: true }); await expect.poll(() => page.evaluate(() => window.studio.director.state)).toBe('Armado')
  const malos = await page.evaluate(() => { const p = window.studio.portal as any; return ['cyber', 'negativo', 'tono', 'aceite', 'termico', 'comic', 'glitch', 'pixel', 'vapor', 'rayosx', 'noir', 'matrix', 'solar', 'caricatura', 'vangogh', 'lapiz', 'caleido', 'borroso'].filter(f => !p.use(f)) }); expect(malos).toEqual([])
  await page.evaluate(() => { (window as any).ojo = [.62, .3] }); await page.waitForTimeout(320); await page.evaluate(() => { (window as any).ojo = [.1, .1] })
  await expect.poll(() => page.evaluate(() => window.studio.director.take.layers.length), { timeout: 3000 }).toBe(1)
  // Con el recorte listo, una sola mano lo toma, lo arrastra y lo deja donde se suelta.
  await expect.poll(() => page.evaluate(() => { const d = window.studio.director; d.accept(); return d.state }), { timeout: 20_000 }).toBe('Copia')
  const desde = await page.evaluate(() => { const l = window.studio.director.active!, g = window as any; g.m = [l.home.x, l.home.y, 90]
    window.studio.pump.norm.hands = () => { const [x, y, s] = g.m, h = Array.from({ length: 21 }, () => ({ x, y: y + 150 })); h[0] = { x, y: y + 260 }; h[5] = { x: x - 50, y: y + 150 }; h[17] = { x: x + 50, y: y + 150 }; h[8] = { x, y: y - s / 2 }; h[4] = { x, y: y + s / 2 }; for (const i of [12, 16, 20]) h[i] = { x, y: y - 40 }; return { left: h, right: null } }; return { x: l.home.x, y: l.home.y } })
  const over = () => page.evaluate(() => window.studio.director.over?.held ?? null)
  await expect.poll(over).toBe(false); await page.evaluate(() => { (window as any).m[2] = 38 }); await expect.poll(over).toBe(true)
  for (let k = 1; k <= 6; k++) { await page.evaluate(k => { const m = (window as any).m; m[1] += 40; void k }, k); await page.waitForTimeout(70) } await page.waitForTimeout(200); await page.evaluate(() => { (window as any).m[2] = 110 })
  await expect.poll(() => page.evaluate(() => window.studio.director.state)).toBe('Copia'); const y = await page.evaluate(() => window.studio.director.active!.keys.at(-1)!.xf.y); expect(Math.abs(y - desde.y - 240)).toBeLessThan(25)
})
