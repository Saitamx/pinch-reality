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
