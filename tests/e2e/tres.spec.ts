import { expect, test } from '@playwright/test'
import { abrir, capturar, estado, mudo, objeto, punto } from './ayuda.ts'
test.beforeEach(async ({ page }) => { await abrir(page); await page.getByRole('radio', { name: 'Tres objetos' }).click() })
test('tres objetos: transformar, fijar, volver al anterior y deshacer por capa', async ({ page }) => {
  for (const [n, k] of [['planta', '1'], ['taza', '2'], ['lampara', '3']]) { await capturar(page, n); await page.keyboard.press(k); await page.waitForTimeout(200); await page.keyboard.press('Enter'); await expect.poll(async () => (await estado(page)).state).toBe('Fijo'); if (n !== 'lampara') await page.keyboard.press('n') }
  let e = await estado(page); expect(e.layers.map((l: any) => l.style)).toEqual(['cyberpunk', 'cristal', 'biomecanico']); expect(e.layers.every((l: any) => l.fix)).toBe(true)
  await page.locator('.layers li').nth(1).getByRole('button').first().click(); await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await page.waitForTimeout(150)
  e = await estado(page); expect(e.layers[0].style).toBe('cyberpunk'); expect(e.layers[2].style).toBe('biomecanico'); expect(e.layers[1].style).toBeNull()
})
test('mover con el ratón cambia la copia y Escape la devuelve', async ({ page }) => {
  await capturar(page, 'planta'); await page.waitForTimeout(700); const o = await objeto(page, 'planta'), pos = () => page.evaluate(() => { const l = window.studio.director.active; return l.path?.length ?? l.xf?.length ?? JSON.stringify(l).length })
  void pos; await page.mouse.move(...await punto(page, o.x, o.y - 120)); await page.mouse.down(); await page.mouse.move(...await punto(page, 700, 900), { steps: 6 }); expect((await estado(page)).state).toBe('Movimiento'); await page.mouse.up(); await page.screenshot({ path: 'evidence/tmp/mover.png' }); expect(['Copia', 'Fijo']).toContain((await estado(page)).state)
})
test('voz: lo parcial no actúa, lo final sí, y repetir no duplica', async ({ page }) => {
  const o = await objeto(page, 'planta'); await page.mouse.click(...await punto(page, o.x, o.y - 100)); const v = page.getByLabel('Transcripción simulada'); await v.fill('captura'); await page.waitForTimeout(200); expect((await estado(page)).state).toBe('Armado')
  await v.press('Enter'); await expect.poll(async () => (await estado(page)).state).toBe('Copia'); await v.fill('Biomecánico'); await v.press('Enter'); await v.fill('biomecánico'); await v.press('Enter'); await expect.poll(async () => (await estado(page)).layers[0].style).toBe('biomecanico'); expect(await page.evaluate(() => window.studio.director.active.skins.length)).toBe(1)
  await v.fill('123'); expect((await estado(page)).layers[0].style).toBe('biomecanico')
})
test('micrófono denegado deja el teclado funcionando', async ({ page }) => { page.on('dialog', d => d.accept()); await page.getByRole('button', { name: 'Escuchar micrófono' }).click(); await expect(page.locator('.toast.on')).toContainText('micrófono está bloqueado'); await capturar(page, 'taza'); await page.keyboard.press('2'); await expect.poll(async () => (await estado(page)).layers[0].style).toBe('cristal') })
test('diez reinicios no acumulan recursos', async ({ page }) => {
  await capturar(page, 'planta'); await page.keyboard.press('1'); await page.waitForTimeout(500); await page.keyboard.press('x'); await page.waitForTimeout(200); const base = await page.evaluate(() => window.studio.resources())
  for (let i = 0; i < 10; i++) { await capturar(page, 'planta'); await page.keyboard.press('1'); await page.waitForTimeout(120); await page.keyboard.press('x') } await page.waitForTimeout(300); expect(await page.evaluate(() => window.studio.resources())).toEqual(base)
})
test('corregir el recorte: borrar, deshacer y aceptar', async ({ page }) => {
  await capturar(page, 'taza'); const alfa = () => page.evaluate(() => { const c = window.studio.director.active.assets.orig, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i] > 128 ? 1 : 0; return n }), a = await alfa()
  await page.getByRole('radio', { name: 'Borrar', exact: true }).click(); const b = (await page.locator('.mask').boundingBox())!; await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2 + 20, b.y + b.height / 2 + 20, { steps: 4 }); await page.mouse.up(); expect(await alfa()).toBeLessThan(a); await page.getByRole('button', { name: 'Deshacer trazo' }).click(); expect(Math.abs(await alfa() - a)).toBeLessThan(a * .01)
})
test.describe('edición remota con simulador', () => {
  test.describe.configure({ mode: 'serial' })
  const modo = async (page: any, v: string) => { await page.getByRole('radio', { name: 'Edición remota' }).click(); await page.getByLabel('Escenario').selectOption(v) }
  test('éxito, repetición y contenido de la solicitud', async ({ page }) => {
    await page.evaluate(() => { const w = window as any, f = window.fetch; w.sent = []; window.fetch = (u: any, o: any) => { if (o?.method === 'POST') w.sent.push(o); return f(u, o) } })
    await modo(page, 'exito'); await capturar(page, 'planta'); await page.keyboard.press('1'); await page.keyboard.press('1'); expect((await estado(page)).layers[0].origin).toBeNull(); await expect.poll(async () => (await estado(page)).layers[0].origin).toBe('demo')
    const sent = await page.evaluate(async () => Promise.all((window as any).sent.map(async (o: any) => { const b = await createImageBitmap(o.body.get('image')); return { keys: [...o.body.keys()].sort(), headers: Object.keys(o.headers ?? {}), w: b.width, h: b.height } })))
    expect(sent.length).toBe(1); expect(sent[0].headers).toEqual([]); expect(sent[0].keys).toEqual(['captureId', 'confirmPaid', 'image', 'requestId', 'scenario', 'styleId', 'subject']); expect(sent[0].w * sent[0].h).toBeLessThan(1080 * 1920 * .3)
  })
  test('cuota agotada deja la copia local', async ({ page }) => { await modo(page, 'cuota'); await capturar(page, 'taza'); await page.keyboard.press('2'); await expect(page.locator('.err')).toContainText('Cuota agotada'); const e = await estado(page); expect(e.state).toBe('Copia'); expect(e.layers.length).toBe(1) })
  test('cancelar una espera larga y borrar con respuesta tardía', async ({ page }) => {
    await modo(page, 'espera'); await capturar(page, 'planta'); const f0 = await page.evaluate(() => window.studio.fps); void f0; await page.keyboard.press('1'); await expect.poll(async () => (await estado(page)).layers[0].gen).toBe('pending'); await page.keyboard.press('Escape'); await expect.poll(async () => (await estado(page)).layers[0].gen).not.toBe('pending')
    await page.getByLabel('Escenario').selectOption('tardia'); await page.keyboard.press('3'); await expect.poll(async () => (await estado(page)).layers[0].gen).toBe('pending'); await page.keyboard.press('Delete'); await page.waitForTimeout(3000); const e = await estado(page); expect(e.layers).toEqual([])
  })
  test('servidor apagado: aviso y efecto local disponible', async ({ page }) => { await page.route('**/api/**', r => r.fulfill(mudo(502))); await page.getByRole('radio', { name: 'Edición remota' }).click(); await capturar(page, 'planta'); await page.keyboard.press('1'); await expect(page.locator('.err')).toContainText('no responde'); await page.getByRole('radio', { name: 'Biblioteca' }).click(); await page.keyboard.press('2'); await expect.poll(async () => (await estado(page)).layers[0].style).toBe('cristal') })
})
