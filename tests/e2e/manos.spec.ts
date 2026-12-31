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
  const malos = await page.evaluate(() => { const p = window.studio.portal as any; return ['cyber', 'negativo', 'tono', 'aceite', 'termico', 'comic', 'glitch', 'pixel', 'vapor', 'rayosx', 'noir', 'matrix', 'solar', 'caricatura', 'vangogh', 'lapiz', 'caleido', 'borroso'].filter(f => !p.use(f)) }); expect(malos).toEqual([])
  await page.evaluate(() => { (window as any).ojo = [.62, .3] }); await page.waitForTimeout(320); await page.evaluate(() => { (window as any).ojo = [.1, .1] })
  await expect.poll(() => page.evaluate(() => window.studio.director.take.layers.length), { timeout: 3000 }).toBe(1)
})
