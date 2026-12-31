import { expect, test } from '@playwright/test'
import { abrir, estado, punto } from './ayuda.ts'
const abrirClip = async (page: any, f = 'actor.mp4') => { await page.getByRole('radio', { name: 'Creator' }).click(); const [c] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Abrir clip' }).click()]); await c.setFiles('tests/fixtures/clip/' + f) }
const marco = async (page: any) => { await page.mouse.move(...await punto(page, 200, 600)); await page.mouse.down(); await page.mouse.move(...await punto(page, 600, 1040), { steps: 5 }); await page.mouse.up() }
test('clip como fuente: marco con ratón, modelo local, estilo, mover y repetir sin red', async ({ page }) => {
  await abrir(page); const api: string[] = []; page.on('request', r => r.url().includes('/api/edits') && api.push(r.url()))
  await abrirClip(page); await expect.poll(() => page.evaluate(() => window.studio.visionState), { timeout: 20_000 }).toBe('lista'); await page.evaluate(() => { window.studio.live.video.pause() }); await page.waitForTimeout(150)
  await marco(page); await page.keyboard.press('Space'); await expect.poll(async () => (await estado(page)).state, { timeout: 12_000 }).toMatch(/Copia|Corregir/); if ((await estado(page)).state === 'Corregir') await page.keyboard.press('Space')
  await page.keyboard.press('1'); await expect.poll(async () => (await estado(page)).layers[0].origin).toBe('local'); await page.waitForTimeout(3300); await page.screenshot({ path: 'evidence/tmp/clip.png' })
  const cover = await page.evaluate(() => { const a = window.studio.director.active.assets, d = a.orig.getContext('2d').getImageData(0, 0, a.w, a.h).data; let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i] > 128 ? 1 : 0; return n / (a.w * a.h) }); expect(cover).toBeGreaterThan(.12); expect(cover).toBeLessThan(.7)
  await page.keyboard.press('x'); expect((await estado(page)).layers.length).toBe(0); expect(api).toEqual([])
})
test('cámara denegada: mensaje claro y la demo sigue', async ({ page }) => { await abrir(page); await page.getByRole('radio', { name: 'Creator' }).click(); await page.getByRole('button', { name: 'Iniciar cámara' }).click(); await expect(page.locator('.toast.on')).toContainText(/permiso|cámara/); await page.getByRole('radio', { name: 'Demo' }).click(); expect(await page.evaluate(() => window.studio.scripted)).toBe(true) })
test('sin modelos: aviso y recorte manual utilizable', async ({ page }) => {
  await page.route('**/models/**', r => r.abort()); await abrir(page); await abrirClip(page); await expect.poll(() => page.evaluate(() => window.studio.visionState), { timeout: 20_000 }).toBe('parcial'); await expect(page.locator('.toast')).toContainText('ratón y teclado')
  await page.evaluate(() => { window.studio.live.video.pause() }); await marco(page); await page.keyboard.press('Space'); await expect.poll(async () => (await estado(page)).state).toBe('Corregir'); await page.keyboard.press('Space'); expect((await estado(page)).state).toBe('Copia')
})
test('cámara simulada: encender, apagar y no dejar pistas', async ({ playwright }) => {
  const b = await playwright.chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }), p = await b.newPage({ baseURL: 'http://localhost:5317', viewport: { width: 1440, height: 900 } }); await abrir(p); await p.getByRole('radio', { name: 'Creator' }).click()
  for (let i = 0; i < 2; i++) { await p.keyboard.press('c'); await expect.poll(() => p.evaluate(() => window.studio.resources().tracks)).toBe(1); await expect.poll(() => p.evaluate(() => window.studio.resources().ring)).toBeGreaterThan(2); await p.keyboard.press('c'); expect(await p.evaluate(() => window.studio.resources())).toMatchObject({ tracks: 0, ring: 0 }) } await b.close()
})
