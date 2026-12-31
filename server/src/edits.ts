import { createHash } from 'node:crypto'
import { clean, reject } from './image.ts'
import { PROMPT_VERSION, STYLES, type StyleId, type Subject } from './prompts.ts'
import { ProviderError, type EditProvider } from './providers.ts'
export type Status = 'queued' | 'running' | 'done' | 'failed' | 'cancelled'
type Job = { id: string; print: string; status: Status; error?: string; png?: Buffer; ac: AbortController; at: number; cached: boolean; follow?: Job }
export class EditError extends Error { constructor(readonly code: number, m: string) { super(m) } }
export type EditInput = { requestId?: string; captureId?: string; styleId?: string; subject?: string; scenario?: string; confirmPaid?: string; image?: Buffer }
const ID = /^[\w-]{3,80}$/
/** Trabajos en memoria con expiración. Uno activo por toma y sin cobros repetidos. */
export class Edits {
  private jobs = new Map<string, Job>()
  constructor(readonly provider: EditProvider, private ttl = 30 * 60_000, private keep = 40) {}
  private sweep() { const now = Date.now(); for (const [k, j] of this.jobs) if (now - j.at > this.ttl && j.status !== 'running') this.jobs.delete(k); for (const [k, j] of this.jobs) { if (this.jobs.size <= this.keep) break; if (j.status !== 'running') this.jobs.delete(k) } }
  view(j: Job) { const s = j.follow && j.status !== 'cancelled' ? j.follow : j; return { jobId: j.id, status: s.status, simulated: !this.provider.paid, cached: j.cached, ...(s.error ? { error: s.error } : {}), ...(s.status === 'done' ? { url: `/api/edits/${j.id}/result.png` } : {}) } }
  async create(i: EditInput) {
    this.sweep()
    if (!ID.test(i.requestId ?? '') || !ID.test(i.captureId ?? '')) throw new EditError(400, 'Identificador de solicitud o de captura inválido.')
    if (!STYLES.includes(i.styleId as StyleId)) throw new EditError(400, 'Estilo desconocido.')
    const old = this.jobs.get(i.requestId!); if (old) return this.view(old)
    if (this.provider.paid && i.confirmPaid !== 'true') throw new EditError(402, 'Falta autorizar esta edición de pago.')
    const j: Job = { id: i.requestId!, print: '', status: 'queued', ac: new AbortController(), at: Date.now(), cached: false }; this.jobs.set(j.id, j)
    try {
      const image = await clean(i.image!), subject: Subject = i.subject === 'planta' ? 'planta' : 'objeto', scenario = this.provider.paid ? '' : i.scenario ?? 'exito'
      j.print = createHash('sha256').update(image).update([i.styleId, subject, PROMPT_VERSION, this.provider.name, this.provider.model, this.provider.quality, scenario].join('|')).digest('hex')
      if (j.ac.signal.aborted) return this.view(j)
      const same = [...this.jobs.values()].find(x => x !== j && !x.follow && x.print === j.print && (x.status === 'done' || x.status === 'running')); if (same) { j.follow = same; j.cached = same.status === 'done'; return this.view(j) }
      if ([...this.jobs.values()].some(x => x !== j && x.status === 'running')) throw new EditError(409, 'Ya hay una edición en curso. Espera su resultado o cancélala.')
      j.status = 'running'; void this.run(j, image, i.styleId as StyleId, subject, scenario); return this.view(j)
    } catch (e) { this.jobs.delete(j.id); throw e }
  }
  private async run(j: Job, image: Buffer, styleId: StyleId, subject: Subject, scenario: string) {
    try {
      const png = await this.provider.edit({ image, styleId, subject, scenario }, j.ac.signal); if (j.status !== 'running') return
      const bad = await reject(png, image); if (j.status !== 'running') return
      if (bad) { j.status = 'failed'; j.error = bad + ' Rechazada.' } else { j.png = png; j.status = 'done' }
    } catch (e) { if (j.status === 'running') { j.status = 'failed'; j.error = e instanceof ProviderError ? e.message : 'La edición falló en el servidor.' } }
  }
  get(id: string) { const j = this.jobs.get(id); if (!j) throw new EditError(404, 'Ese trabajo no existe o expiró.'); return this.view(j) }
  result(id: string) { const j = this.jobs.get(id), p = (j?.follow && j.status !== 'cancelled' ? j.follow : j)?.png; if (!p) throw new EditError(404, 'Resultado no disponible.'); return p }
  /** Invalida la petición. Lo que ya comenzó en un proveedor de pago puede tener costo. */
  cancel(id: string) {
    const j = this.jobs.get(id); if (!j) throw new EditError(404, 'Ese trabajo no existe o expiró.')
    if (j.follow) j.status = 'cancelled'; else if (j.status === 'queued' || j.status === 'running') { const heir = [...this.jobs.values()].some(x => x.follow === j && x.status !== 'cancelled'); if (!heir) { j.status = 'cancelled'; j.error = 'Solicitud cancelada.'; j.ac.abort() } }
    return this.view(j)
  }
}
