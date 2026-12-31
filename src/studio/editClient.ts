import type { StyleId } from '../types.ts'
export type EditInput = { requestId: string; captureId: string; styleId: StyleId; subject: 'planta' | 'objeto'; image: Blob }
export type EditResult = { blob: Blob; simulated: boolean }
type Job = { jobId: string; status: 'queued' | 'running' | 'done' | 'failed' | 'cancelled'; url?: string; error?: string; simulated: boolean }
export type Health = { provider: 'mock' | 'openai'; model: string | null; paid: boolean; voice: boolean }
/** Contrato propio con el servidor local. Solo viaja el recorte confirmado. */
export class EditClient {
  private jobs = new Map<string, { ac: AbortController; jobId: string }>(); health: Health | null = null; calls = 0
  scenario = 'exito'; allowPaid = false
  async check(): Promise<Health | null> { try { const r = await fetch('/api/health', { signal: AbortSignal.timeout(1500) }); this.health = r.ok && r.headers.get('content-type')?.includes('json') ? await r.json() : null } catch { this.health = null } return this.health }
  async request(i: EditInput, progress: () => void): Promise<EditResult> {
    if (!await this.check()) throw new Error('El servidor de edición no responde. Tu copia local sigue disponible.')
    if (this.health!.paid && !this.allowPaid) throw new Error('El proveedor es de pago. Usa «Autorizar una edición» para enviar solo esta solicitud.')
    this.allowPaid = false; this.calls++
    const ac = new AbortController(), e = { ac, jobId: i.requestId }; this.jobs.set(i.requestId, e)
    try {
      const f = new FormData(); f.set('requestId', i.requestId); f.set('captureId', i.captureId); f.set('styleId', i.styleId); f.set('subject', i.subject); f.set('scenario', this.scenario); f.set('confirmPaid', String(this.health!.paid)); f.set('image', i.image, 'recorte.png')
      const r = await fetch('/api/edits', { method: 'POST', body: f, signal: ac.signal }); let j: Job = await r.json(); if (!r.ok) throw new Error((j as any).message ?? 'El servidor rechazó el recorte.')
      progress()
      for (let n = 0; j.status === 'queued' || j.status === 'running'; n++) { await new Promise((ok, no) => { const t = setTimeout(ok, Math.min(2000, 250 + n * 150)); ac.signal.addEventListener('abort', () => { clearTimeout(t); no(new DOMException('', 'AbortError')) }, { once: true }) }); const q = await fetch('/api/edits/' + j.jobId, { signal: ac.signal }); if (!q.ok) throw new Error('Se perdió el trabajo de edición. Reintenta si lo necesitas.'); j = await q.json() }
      if (j.status !== 'done' || !j.url) throw new Error(j.error ?? 'La edición no se completó.')
      const b = await fetch(j.url, { signal: ac.signal }); if (!b.ok) throw new Error('No se pudo descargar el resultado.'); return { blob: await b.blob(), simulated: j.simulated }
    } catch (x) { if ((x as Error).name === 'AbortError') throw new Error('Solicitud cancelada.'); if (x instanceof TypeError) throw new Error('Se perdió la conexión con el servidor. La copia local sigue disponible.'); throw x } finally { this.jobs.delete(i.requestId) }
  }
  cancel(requestId: string) { const e = this.jobs.get(requestId); if (!e) return; void fetch('/api/edits/' + e.jobId, { method: 'DELETE' }).catch(() => {}); e.ac.abort() }
  cancelAll() { for (const id of [...this.jobs.keys()]) this.cancel(id) }
  get pending() { return this.jobs.size }
}
