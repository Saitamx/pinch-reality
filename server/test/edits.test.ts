import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import sharp from 'sharp'
import type { INestApplication } from '@nestjs/common'
import { createApp } from '../src/app.ts'
import { Edits } from '../src/edits.ts'
import { MockProvider, OpenAIProvider, chooseProvider } from '../src/providers.ts'
import { prompt } from '../src/prompts.ts'
import { clean, reject } from '../src/image.ts'
import { Voice } from '../src/voice.ts'
const blob = (c = '#3a8', w = 300, h = 400) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><ellipse cx="${w / 2}" cy="${h / 2}" rx="${w * .35}" ry="${h * .4}" fill="${c}"/></svg>`)).withMetadata({ exif: { IFD0: { Artist: 'privado' } } }).png().toBuffer()
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
const until = async (e: Edits, id: string) => { for (let n = 0; n < 200; n++) { const v = e.get(id); if (v.status !== 'running' && v.status !== 'queued') return v; await sleep(10) } throw new Error('sin respuesta') }
const input = async (requestId: string, scenario = 'exito', c?: string) => ({ requestId, captureId: 'cap-1', styleId: 'cyberpunk', scenario, image: await blob(c) })
describe('trabajos de edición', () => {
  it('éxito: PNG con alfa y marcado como simulado', async () => { const e = new Edits(new MockProvider(.05)); expect(await e.create(await input('r-1'))).toMatchObject({ jobId: 'r-1', status: 'running', simulated: true }); const v = await until(e, 'r-1'); expect(v.status).toBe('done'); expect((await sharp(e.result('r-1')).metadata()).hasAlpha).toBe(true) })
  it('error y cuota agotada no dejan resultado', async () => { const e = new Edits(new MockProvider(.02)); await e.create(await input('r-1', 'error')); expect((await until(e, 'r-1')).status).toBe('failed'); await e.create(await input('r-2', 'cuota')); expect((await until(e, 'r-2')).error).toMatch(/Cuota agotada/); expect(() => e.result('r-2')).toThrow() })
  it('espera larga se puede cancelar', async () => { const e = new Edits(new MockProvider(.1)); await e.create(await input('r-1', 'espera')); expect(e.cancel('r-1').status).toBe('cancelled'); await sleep(30); expect(e.get('r-1').status).toBe('cancelled') })
  it('respuesta tardía de un trabajo cancelado se descarta', async () => { const e = new Edits(new MockProvider(.05)); await e.create(await input('r-1', 'tardia')); e.cancel('r-1'); await sleep(260); expect(e.get('r-1').status).toBe('cancelled'); expect(() => e.result('r-1')).toThrow() })
  it('doble confirmación: un solo trabajo, también con envíos simultáneos', async () => { const p = new MockProvider(.05), e = new Edits(p), i = await input('r-1'); await Promise.all([e.create(i), e.create(i), e.create(i)]); await e.create({ ...i, requestId: 'r-2' }); await until(e, 'r-1'); expect(e.get('r-2').status).toBe('done'); expect(p.runs).toBe(1); expect(await e.create({ ...i, requestId: 'r-3' })).toMatchObject({ status: 'done', cached: true }); expect(p.runs).toBe(1) })
  it('otra edición distinta espera su turno', async () => { const e = new Edits(new MockProvider(.1)); await e.create(await input('r-1', 'espera')); await expect(e.create(await input('r-2', 'exito', '#a33'))).rejects.toMatchObject({ code: 409 }) })
  it('expira resultados viejos', async () => { const e = new Edits(new MockProvider(.01), 60); await e.create(await input('r-1')); await until(e, 'r-1'); await sleep(80); await e.create(await input('r-2', 'exito', '#a33')); expect(() => e.get('r-1')).toThrow(/expiró/) })
})
describe('imágenes', () => {
  it('rechaza el cuarto completo, tipos falsos y basura', async () => { const full = await sharp({ create: { width: 300, height: 300, channels: 4, background: '#445566' } }).png().toBuffer(); await expect(clean(full)).rejects.toThrow(/fondo transparente/); await expect(clean(await sharp(full).jpeg().toBuffer())).rejects.toThrow(/PNG o WebP/); await expect(clean(Buffer.from('<svg/>'))).rejects.toThrow() })
  it('recodifica a 1024 con margen y sin metadatos', async () => { const src = await blob(); expect((await sharp(src).metadata()).exif).toBeTruthy(); const m = await sharp(await clean(src)).metadata(); expect([m.width, m.height, m.hasAlpha]).toEqual([1024, 1024, true]); expect(m.exif).toBeUndefined() })
  it('revisa la salida del proveedor', async () => { const i = await clean(await blob()); expect(await reject(i, i)).toBeNull(); expect(await reject(await sharp(i).flatten({ background: '#fff' }).png().toBuffer(), i)).toMatch(/alfa/); expect(await reject(await clean(await blob('#fff', 900, 200)), i)).toMatch(/proporción/) })
})
describe('proveedor OpenAI sin red', () => {
  it('por defecto es el simulador y el real exige clave', () => { expect(chooseProvider({}).name).toBe('mock'); expect(() => chooseProvider({ EDIT_PROVIDER: 'openai' })).toThrow(/OPENAI_API_KEY/) })
  it('arma la petición documentada con un solo recorte', async () => {
    let url = '', form: FormData | null = null, n = 0; const out = await clean(await blob())
    const f = (async (u: any, o: any) => { n++; url = String(u.url ?? u); form = o.body; return new Response(JSON.stringify({ created: 1, data: [{ b64_json: out.toString('base64') }] }), { headers: { 'content-type': 'application/json' } }) }) as typeof fetch
    const p = new OpenAIProvider('clave-de-prueba', 'gpt-image-2.6-flare', 'low', f), e = new Edits(p); await expect(e.create(await input('r-1'))).rejects.toMatchObject({ code: 402 }); expect(n).toBe(0)
    await e.create({ ...await input('r-1'), confirmPaid: 'true', subject: 'planta' }); expect((await until(e, 'r-1')).status).toBe('done'); expect(url).toMatch(/\/v1\/images\/edits$/)
    const g = Object.fromEntries([...form!.entries()].filter(([, v]) => typeof v === 'string')); expect(g).toMatchObject({ model: 'gpt-image-2.6-flare', n: '1', size: '1024x1024', quality: 'low', output_format: 'png', background: 'transparent' }); expect([...form!.entries()].filter(([, v]) => typeof v !== 'string').length).toBe(1)
  })
  it('no reintenta y explica la cuota', async () => { let n = 0; const f = (async (u: any) => { if (String(u.url ?? u).startsWith('https')) n++; return new Response(JSON.stringify({ error: { code: 'insufficient_quota', message: 'x' } }), { status: 429, headers: { 'content-type': 'application/json' } }) }) as typeof fetch, e = new Edits(new OpenAIProvider('k', 'm', 'low', f)); await e.create({ ...await input('r-1'), confirmPaid: 'true' }); expect((await until(e, 'r-1')).error).toMatch(/Cuota de OpenAI agotada/); expect(n).toBe(1) })
  it('los objetos genéricos no reciben instrucciones de hojas', () => { for (const s of ['cyberpunk', 'cristal', 'biomecanico'] as const) { expect(prompt(s, 'objeto')).not.toMatch(/hoja|maceta|planta/i); expect(prompt(s, 'planta')).toMatch(/maceta/) } })
})
describe('HTTP', () => {
  let app: INestApplication, base = ''; beforeAll(async () => { app = await createApp(new MockProvider(.02), new Voice({})); await app.listen(0, '127.0.0.1'); base = await app.getUrl() }); afterAll(() => app.close())
  const send = async (o: Record<string, string>, img?: Buffer, headers = {}) => { const f = new FormData(); for (const k in o) f.set(k, o[k]); if (img) f.set('image', new Blob([new Uint8Array(img)], { type: 'image/png' }), 'r.png'); return fetch(base + '/api/edits', { method: 'POST', body: f, headers }) }
  it('202, consulta y descarga', async () => { const r = await send({ requestId: 'h-1', captureId: 'cap-1', styleId: 'cristal' }, await blob()); expect(r.status).toBe(202); let j = await r.json() as any; while (j.status === 'running') { await sleep(15); j = await (await fetch(base + '/api/edits/h-1')).json() } const p = await fetch(base + j.url); expect(p.headers.get('content-type')).toBe('image/png'); expect((await sharp(Buffer.from(await p.arrayBuffer())).metadata()).hasAlpha).toBe(true) })
  it('valida estilo, imagen y origen', async () => { expect((await send({ requestId: 'h-2', captureId: 'cap-1', styleId: 'otro' }, await blob())).status).toBe(400); expect((await send({ requestId: 'h-3', captureId: 'cap-1', styleId: 'cristal' })).status).toBe(422); expect((await send({ requestId: 'h-4', captureId: 'cap-1', styleId: 'cristal' }, await blob(), { origin: 'https://ajeno.example' })).status).toBe(403) })
  it('la voz apagada responde con una alternativa', async () => { const r = await fetch(base + '/api/voice/session', { method: 'POST' }); expect(r.status).toBe(503); expect((await r.json() as any).message).toMatch(/teclado/) })
  it('la voz entrega solo la credencial efímera', async () => { const v = new Voice({ VOICE_PROVIDER: 'openai', OPENAI_API_KEY: 'principal' }, (async () => new Response(JSON.stringify({ value: 'ek_1', expires_at: 9 }))) as any); expect(JSON.stringify(await v.session(true))).not.toContain('principal'); await expect(v.session(false)).rejects.toMatchObject({ code: 402 }) })
})
