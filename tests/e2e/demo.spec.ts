import { expect, test } from '@playwright/test'
import { abrir } from './ayuda.ts'
for (const kind of ['planta', 'derecha']) test(`fotogramas del guion: ${kind}`, async ({ page }) => {
  const err = await abrir(page)
  for (const t of [.9, 3.8, 5.8, 9, 11.8]) {
    const url = await page.evaluate(([k, t]) => { const s = window.studio; if (s.kind !== k) s.setDemo(k); s.seek(t); s.draw(); const c = document.createElement('canvas'); c.width = 540; c.height = 960; const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(s.canvas, 0, 0, 540, 960); return c.toDataURL('image/png') }, [kind, t] as const)
    expect(Buffer.from(url.split(',')[1], 'base64')).toMatchSnapshot(`${kind}-${String(t).replace('.', '_')}.png`)
  }
  expect(err).toEqual([])
})
test('el mismo instante produce el mismo cuadro al avanzar y retroceder', async ({ page }) => {
  await abrir(page); const same = await page.evaluate(() => { const s = window.studio, shot = (t: number) => { s.seek(t); s.draw(); return s.canvas.toDataURL('image/png') }; const a = [3.8, 5.8, 9].map(shot); shot(11.9); shot(.2); const b = [9, 5.8, 3.8].map(shot).reverse(); return a.map((v, i) => v === b[i]) }); expect(same).toEqual([true, true, true])
})
test('el grafo no tapa el rostro ni las yemas y cabe en el lienzo', async ({ page }) => {
  await abrir(page); const hits = await page.evaluate(() => {
    const s = window.studio, out: string[] = []
    for (const k of ['planta', 'derecha']) { s.setDemo(k); for (const t of [2, 2.6, 3.8, 4.7]) { s.seek(t); const o = s.director.take.track.obs.filter((x: any) => x.t <= t && x.face).at(-1), g = s.director.active.graph, f = o.face.box; const r = (window as any).lab.nodeRects(g), tips = [o.left, o.right].filter(Boolean).flatMap((h: any) => [4, 8].map(i => h[i])); for (const n of [r.take, ...r.mids, r.out]) { if (n.x < f[0] + f[2] && n.x + n.w > f[0] && n.y < f[1] + f[3] && n.y + n.h > f[1]) out.push(`rostro ${k} ${t}`); if (n.x < 0 || n.x + n.w > 1080 || n.y + n.h > 1920) out.push(`fuera ${k} ${t}`); for (const p of tips) if (p.x > n.x && p.x < n.x + n.w && p.y > n.y && p.y < n.y + n.h) out.push(`yema ${k} ${t}`) } } } return out
  }); expect(hits).toEqual([])
})
test('movimiento reducido no arranca solo', async ({ browser }) => { const p = await browser.newPage({ reducedMotion: 'reduce', baseURL: 'http://localhost:5317' }); await abrir(p); expect(await p.evaluate(() => window.studio.playing)).toBe(false); await p.close() })
test('la interfaz se usa en pantalla angosta y solo abre un panel', async ({ page }) => { await page.setViewportSize({ width: 390, height: 844 }); await abrir(page); await page.getByRole('button', { name: 'Fuente' }).click(); await expect(page.locator('.left')).toBeVisible(); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true) })
