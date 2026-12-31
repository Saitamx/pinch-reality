import { execFileSync } from 'node:child_process'
import { expect, type Page } from '@playwright/test'
declare global { interface Window { studio: any } }
export async function abrir(p: Page) { const errors: string[] = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && !/Failed to load resource|^INFO:/.test(m.text()) && errors.push(m.text())); await p.goto('/'); await p.waitForFunction(() => window.studio); return errors }
export const estado = (p: Page) => p.evaluate(() => { const d = window.studio.current(); return { state: d.state, layers: d.take.layers.filter((l: any) => l.tRemoved === null).map((l: any) => ({ name: l.name, style: l.style, origin: l.skins.at(-1)?.styled.origin ?? null, fix: !!l.fix, gen: l.gen?.status ?? null })) } })
/** Punto de la composición (1080 × 1920) en coordenadas de la página. */
export async function punto(p: Page, x: number, y: number) { const b = (await p.locator('.stage canvas').boundingBox())!; return [b.x + x / 1080 * b.width, b.y + y / 1920 * b.height] as const }
export async function objeto(p: Page, n: string) { return p.evaluate(n => { const o = (window as any).lab.SCENES[window.studio.kind].objects.find((o: any) => o.name === n); return { x: o.x, y: o.y, s: o.s } }, n) }
export async function capturar(p: Page, n: string) { const o = await objeto(p, n); await p.mouse.click(...await punto(p, o.x, o.y - 110 * o.s)); await expect.poll(async () => (await estado(p)).state).toBe('Armado'); await p.keyboard.press('Space'); await expect.poll(async () => (await estado(p)).state).toBe('Copia') }
export const probe = (f: string) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-show_entries', 'format=duration,format_name:stream=codec_name,codec_type,width,height,nb_read_frames', '-of', 'json', f], { encoding: 'utf8' }))
/** Fotograma a gris reducido, para comprobar contenido sin depender del códec. */
export const gris = (f: string, t: number, crop: string, w = 64, h = 64) => new Uint8Array(execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', f, '-frames:v', '1', '-vf', `crop=${crop},scale=${w}:${h}`, '-pix_fmt', 'gray', '-f', 'rawvideo', '-']))
export const desvio = (a: Uint8Array) => { const m = a.reduce((s, v) => s + v, 0) / a.length; return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length) }
export const mudo = (code: number) => ({ status: code, contentType: 'application/json', body: '{"message":"apagado"}' })
