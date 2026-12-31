import { expect, test } from '@playwright/test'
test('elegir horizontal recarga en Creator a 16:9 y volver a Demo lo devuelve a vertical', async ({ page }) => {
  const med = () => page.evaluate(() => { const c = (window as any).studio.canvas; return [c.width, c.height, (window as any).studio.mode] })
  await page.goto('/'); await page.waitForFunction(() => (window as any).studio); expect(await med()).toEqual([1080, 1920, 'demo'])
  await page.getByRole('radio', { name: 'Creator' }).click(); await page.getByRole('radio', { name: 'Horizontal 16:9' }).click()
  await page.waitForFunction(() => (window as any).studio?.canvas.width === 1920); expect(await med()).toEqual([1920, 1080, 'creator'])
  await page.getByLabel('Resolución').selectOption('720'); expect((await med()).slice(0, 2)).toEqual([1280, 720])
  await page.getByRole('radio', { name: 'Demo' }).click(); await page.waitForFunction(() => (window as any).studio?.canvas.width === 1080); expect(await med()).toEqual([1080, 1920, 'demo'])
})
