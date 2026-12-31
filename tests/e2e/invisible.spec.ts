import { expect, test } from '@playwright/test'
import { abrir } from './ayuda.ts'
test('capa de invisibilidad: espera la escena vacía, reinicia si alguien entra y muestra el fondo dentro del cuadro', async ({ page }) => {
  await abrir(page); await page.getByRole('radio', { name: 'Creator' }).click(); const [c] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Abrir clip' }).click()]); await c.setFiles('tests/fixtures/clip/actor.mp4')
  await expect.poll(() => page.evaluate(() => window.studio.visionState), { timeout: 20_000 }).toBe('lista')
  await page.evaluate(() => { const n = window.studio.pump.norm, g = window as any; g.cara = true; g.manos = false; n.face = () => g.cara ? { blinkL: .1, blinkR: .1, jaw: 0, pitch: 0, box: [600, 200, 200, 280] } : null
    const m = (x: number) => { const h = Array.from({ length: 21 }, (_, i) => ({ x: x + i, y: 1000 })); h[0] = { x, y: 1300 }; h[8] = { x, y: 560 }; h[4] = { x, y: 1040 }; return h }; n.hands = () => g.manos ? { left: m(180), right: m(640) } : { left: null, right: null } })
  const st = () => page.evaluate(() => window.studio.cloak + window.studio.cloakN), set = (o: object) => page.evaluate(o => { Object.assign(window, o) }, o)
  await page.waitForTimeout(300); await page.getByRole('button', { name: 'Invisible', exact: true }).click(); await expect(page.locator('.count')).toHaveText('Sal de la escena'); await page.waitForTimeout(1300); expect(await st()).toBe('sal0')
  await set({ cara: false }); await expect.poll(st, { timeout: 5000 }).toBe('cuenta2'); await set({ cara: true }); await expect.poll(st).toBe('sal0')
  await set({ cara: false }); await expect.poll(() => page.evaluate(() => window.studio.hasPlate && !window.studio.cloak), { timeout: 9000 }).toBe(true)
  // Un fondo reconocible prueba que lo de adentro viene de la captura y no del video.
  await page.evaluate(() => { const s = window.studio as any, e = s.empty, g = e.getContext('2d'); g.fillStyle = '#d020c0'; g.fillRect(0, 0, e.width, e.height); s.plateKey = ''; s.fitT = 0 }); await set({ cara: true, manos: true }); await page.waitForTimeout(900)
  const [r, g, b] = await page.evaluate(() => { const c = window.studio.canvas, k = c.width / 1080, o = new OffscreenCanvas(1, 1).getContext('2d')!; o.drawImage(c, 250 * k, 620 * k, 100 * k, 100 * k, 0, 0, 1, 1); return [...o.getImageData(0, 0, 1, 1).data] })
  expect(r).toBeGreaterThan(g + 60); expect(b).toBeGreaterThan(g + 60)
  await page.getByRole('button', { name: 'Capturar fondo otra vez' }).click(); await page.getByRole('button', { name: 'Cancelar captura' }).click(); expect(await st()).toBe('0')
})
