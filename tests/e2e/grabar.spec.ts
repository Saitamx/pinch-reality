import { expect, test } from '@playwright/test'
import { statSync } from 'node:fs'
import { abrir, desvio, gris, probe } from './ayuda.ts'
test('dos tomas seguidas, descargadas y reproducibles @solo', async ({ page }) => {
  test.setTimeout(75_000); await abrir(page); await page.getByLabel('Resolución').selectOption('720'); const cam = await page.evaluate(() => window.studio.resources())
  for (const n of [1, 2]) {
    if (n === 1) await page.keyboard.press('v'); else await page.getByRole('button', { name: 'Grabar otra' }).click()
    await expect(page.locator('.count')).toHaveText('3'); await expect(page.locator('dialog video')).toBeVisible({ timeout: 22_000 })
    const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Descargar' }).click()]), f = `evidence/tmp/${d.suggestedFilename()}`; await d.saveAs(f)
    const i = probe(f), v = i.streams.find((s: any) => s.codec_type === 'video'); expect([v.width, v.height]).toEqual([720, 1280]); expect(i.streams.length).toBe(1); expect(+v.nb_read_frames).toBeGreaterThan(12 * 24); if (+i.format.duration) { expect(+i.format.duration).toBeGreaterThan(11.4); expect(+i.format.duration).toBeLessThan(13) }
    expect(f.endsWith('.mp4')).toBe(i.format.format_name.includes('mp4')); expect(statSync(f).size).toBeGreaterThan(400_000)
    // Los negros de la grabación coinciden con los del lienzo (sin confundir el rango de color).
    const dark = gris(f, 11.5, '720:300:0:960').reduce((a, v) => a + v, 0) / 4096; expect(dark).toBeGreaterThan(9)
    // Los nodos están dentro del video durante la transformación y ausentes en el cierre.
    expect(desvio(gris(f, 4, '680:330:20:800'))).toBeGreaterThan(desvio(gris(f, 11.5, '680:330:20:800')) * 1.5)
  }
  const r = await page.evaluate(() => window.studio.resources()); expect(r.clips).toBe(2); expect(r.tracks).toBe(cam.tracks)
})
test('exportar la demo por marca de tiempo con sonido @solo', async ({ page }) => {
  await abrir(page); await page.getByLabel('Resolución').selectOption('720'); await page.getByLabel('Sonido', { exact: true }).check(); await page.getByRole('button', { name: 'Exportar' }).click(); await expect(page.locator('dialog video')).toBeVisible({ timeout: 25_000 }); await expect(page.locator('dialog')).not.toContainText('null')
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Descargar' }).click()]), f = 'evidence/tmp/' + d.suggestedFilename(); await d.saveAs(f); const i = probe(f), v = i.streams.find((s: any) => s.codec_type === 'video'); expect(+v.nb_read_frames).toBe(360); expect(i.streams.some((s: any) => s.codec_type === 'audio')).toBe(true); expect(Math.abs(+i.format.duration - 12)).toBeLessThan(.1)
})
