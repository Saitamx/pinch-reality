import { EditError } from './edits.ts'
/** Entrega al navegador una credencial efímera de transcripción. La clave principal no sale de aquí. */
export class Voice {
  readonly ready: boolean; private key: string; readonly model: string
  constructor(env: NodeJS.ProcessEnv, private call: typeof fetch = fetch) { this.key = env.OPENAI_API_KEY ?? ''; this.ready = env.VOICE_PROVIDER === 'openai' && !!this.key; this.model = env.OPENAI_VOICE_MODEL || 'gpt-live-transcribe' }
  async session(ok: boolean) {
    if (!this.ready) throw new EditError(503, 'La voz no está configurada en el servidor. Usa el teclado: 1, 2 y 3 eligen el estilo.')
    if (!ok) throw new EditError(402, 'Falta autorizar el uso de la voz.')
    const r = await this.call('https://api.openai.com/v1/realtime/client_secrets', { method: 'POST', signal: AbortSignal.timeout(15_000), headers: { authorization: `Bearer ${this.key}`, 'content-type': 'application/json' }, body: JSON.stringify({ session: { type: 'transcription', audio: { input: { transcription: { model: this.model } } } } }) }).catch(() => null)
    if (!r?.ok) throw new EditError(502, `OpenAI no entregó la sesión de voz${r ? ` (${r.status})` : ''}.`)
    const d = await r.json() as { value?: string; expires_at?: number }; if (!d.value) throw new EditError(502, 'OpenAI entregó una sesión de voz incompleta.')
    return { value: d.value, expiresAt: d.expires_at, url: 'https://api.openai.com/v1/realtime/calls' }
  }
}
