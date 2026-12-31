import sharp from 'sharp'
import OpenAI, { toFile } from 'openai'
import { prompt, type StyleId, type Subject } from './prompts.ts'
export type EditTask = { image: Buffer; styleId: StyleId; subject: Subject; scenario: string }
export interface EditProvider { name: 'mock' | 'openai'; model: string | null; quality: string; paid: boolean; edit(t: EditTask, signal: AbortSignal): Promise<Buffer> }
export class ProviderError extends Error {}
const wait = (ms: number, s?: AbortSignal) => new Promise<void>((ok, no) => { const t = setTimeout(ok, ms); s?.addEventListener('abort', () => { clearTimeout(t); no(new ProviderError('Solicitud cancelada.')) }, { once: true }) })
/** Simulador local. Tiñe el recorte para ejercitar el flujo; nunca se presenta como resultado de IA. */
export class MockProvider implements EditProvider {
  readonly name = 'mock'; readonly model = null; readonly quality = 'simulada'; readonly paid = false; runs = 0
  constructor(private k = 1) {}
  async edit(t: EditTask, s: AbortSignal) {
    this.runs++; await wait((t.scenario === 'espera' ? 8000 : t.scenario === 'tardia' ? 2500 : 700) * this.k, t.scenario === 'tardia' ? undefined : s)
    if (t.scenario === 'error') throw new ProviderError('El simulador devolvió un error. Tu copia local sigue disponible.')
    if (t.scenario === 'cuota') throw new ProviderError('Cuota agotada (simulada). Usa una variante preparada o el efecto local.')
    const c = { cyberpunk: { r: 90, g: 230, b: 232 }, cristal: { r: 255, g: 205, b: 140 }, biomecanico: { r: 190, g: 200, b: 214 } }[t.styleId], alpha = await sharp(t.image).extractChannel('alpha').toBuffer()
    const rgb = await sharp(t.image).removeAlpha().tint(c).linear(1.45, -40).sharpen({ sigma: 1.4 }).png().toBuffer(); return sharp(rgb).joinChannel(alpha).png().toBuffer()
  }
}
export class OpenAIProvider implements EditProvider {
  readonly name = 'openai'; readonly paid = true; private client: OpenAI
  constructor(key: string, readonly model: string, readonly quality: string, fetcher?: typeof fetch) { this.client = new OpenAI({ apiKey: key, maxRetries: 0, timeout: 180_000, fetch: fetcher }) }
  async edit(t: EditTask, signal: AbortSignal) {
    try {
      const r = await this.client.images.edit({ model: this.model, image: await toFile(t.image, 'recorte.png', { type: 'image/png' }), prompt: prompt(t.styleId, t.subject), n: 1, size: '1024x1024', quality: this.quality as 'low', output_format: 'png', background: 'transparent' }, { signal })
      const b = r.data?.[0]?.b64_json; if (!b) throw new ProviderError('OpenAI no devolvió una imagen.'); return Buffer.from(b, 'base64')
    } catch (e) {
      if (e instanceof ProviderError) throw e; if (e instanceof OpenAI.APIUserAbortError) throw new ProviderError('Solicitud cancelada. Si ya había comenzado, puede tener costo.')
      if (e instanceof OpenAI.APIConnectionTimeoutError) throw new ProviderError('OpenAI tardó demasiado. No se reintentó porque la solicitud pudo procesarse.')
      const s = e instanceof OpenAI.APIError ? e.status : undefined, code = e instanceof OpenAI.APIError ? e.code : ''
      throw new ProviderError(s === 401 ? 'La clave de OpenAI no es válida.' : code === 'insufficient_quota' ? 'Cuota de OpenAI agotada. Usa una variante preparada.' : s === 429 ? 'OpenAI limitó las solicitudes. Espera antes de reintentar.' : s === 403 || s === 404 ? `Tu cuenta no tiene acceso a ${this.model}. Cambia OPENAI_IMAGE_MODEL o importa un PNG.` : s === 400 ? `OpenAI rechazó los parámetros o el contenido${code ? ` (${code})` : ''}.` : 'No se pudo completar la edición en OpenAI. No se reintentó automáticamente.')
    }
  }
}
export function chooseProvider(env: NodeJS.ProcessEnv): EditProvider {
  if (env.EDIT_PROVIDER !== 'openai') return new MockProvider()
  if (!env.OPENAI_API_KEY) throw new Error('EDIT_PROVIDER=openai necesita OPENAI_API_KEY en .env')
  return new OpenAIProvider(env.OPENAI_API_KEY, env.OPENAI_IMAGE_MODEL || 'gpt-image-2.6-flare', env.OPENAI_IMAGE_QUALITY || 'low')
}
