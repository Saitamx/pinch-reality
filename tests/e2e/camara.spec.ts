import { expect, test } from '@playwright/test'
import { abrir } from './ayuda.ts'
test('la lista se actualiza al conectar una cámara y elegir otra la cambia al instante', async ({ page }) => {
  await page.addInitScript(() => {
    const g = window as any; g.lista = [{ kind: 'videoinput', deviceId: 'hp', label: 'HP Wide Vision HD Camera' }]; g.pedidas = []
    navigator.mediaDevices.enumerateDevices = async () => g.lista
    navigator.mediaDevices.getUserMedia = async (c: any) => { g.pedidas.push(c.video.deviceId?.exact ?? 'predeterminada'); const v = document.createElement('canvas'); v.width = 1280; v.height = 720; const x = v.getContext('2d')!; setInterval(() => { x.fillStyle = `hsl(${performance.now() / 20 % 360} 60% 50%)`; x.fillRect(0, 0, 1280, 720) }, 33); return v.captureStream(30) }
  })
  await abrir(page); await page.getByRole('radio', { name: 'Creator' }).click(); const cam = page.getByLabel('Cámara', { exact: true }); await expect(cam.locator('option')).toHaveCount(2)
  await page.getByRole('button', { name: 'Iniciar cámara' }).click(); await expect.poll(() => page.evaluate(() => window.studio.live.active)).toBe(true)
  await page.evaluate(() => { (window as any).lista.push({ kind: 'videoinput', deviceId: 'gopro', label: 'GoPro Webcam' }); navigator.mediaDevices.dispatchEvent(new Event('devicechange')) }); await expect(cam.locator('option')).toHaveCount(3)
  await cam.selectOption({ label: 'GoPro Webcam' }); await expect.poll(() => page.evaluate(() => (window as any).pedidas.at(-1))).toBe('gopro'); await expect.poll(() => page.evaluate(() => window.studio.live.active)).toBe(true); await expect(cam).toHaveValue('gopro')
})

test('sin permiso avisa, el botón busca las cámaras y recuerda la elegida', async ({ page }) => {
  await page.addInitScript(() => {
    const g = window as any; g.ok = false; g.pedidas = []; const L = [['hp', 'HP Wide Vision HD Camera'], ['gopro', 'GoPro Webcam']]
    navigator.mediaDevices.enumerateDevices = async () => L.map(([deviceId, label]) => ({ kind: 'videoinput', deviceId: g.ok ? deviceId : '', label: g.ok ? label : '' })) as any
    navigator.mediaDevices.getUserMedia = async (c: any) => { g.ok = true; const id = c.video?.deviceId?.exact ?? 'hp'; g.pedidas.push(id); const v = document.createElement('canvas'); v.width = 1280; v.height = 720; const x = v.getContext('2d')!; setInterval(() => { x.fillStyle = `hsl(${performance.now() / 20 % 360} 60% 50%)`; x.fillRect(0, 0, 1280, 720) }, 33); return v.captureStream(30) }
  })
  await abrir(page); await page.getByRole('radio', { name: 'Creator' }).click(); const cam = page.getByLabel('Cámara', { exact: true }), buscar = page.getByRole('button', { name: 'Buscar cámaras' })
  await expect(page.getByText('Chrome todavía no tiene permiso')).toBeVisible(); await buscar.click(); await expect(cam.locator('option')).toHaveCount(3); await expect(buscar).toBeHidden(); await cam.selectOption({ label: 'GoPro Webcam' })
  // Tras recargar sin permiso, «Iniciar cámara» termina en la GoPro sin elegirla otra vez.
  await page.reload(); await page.waitForFunction(() => window.studio); await page.getByRole('radio', { name: 'Creator' }).click(); await expect(buscar).toBeVisible(); await page.getByRole('button', { name: 'Iniciar cámara' }).click()
  await expect.poll(() => page.evaluate(() => (window as any).pedidas.at(-1))).toBe('gopro'); await expect(cam).toHaveValue('gopro'); await expect.poll(() => page.evaluate(() => window.studio.live.active)).toBe(true)
})
