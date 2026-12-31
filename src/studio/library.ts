import type { Origin, StyleId } from '../types.ts'
import type { Bmp } from '../scene/take.ts'
import { ctx, make } from '../render/canvas.ts'
import { overlap, type Box } from '../geometry/quad.ts'
export type Adj = { s: number; dx: number; dy: number; r: number }
export type Variant = { id: string; style: StyleId; origin: Origin; blob: Blob; adj: Adj }
/** Objeto registrado: zona en la fuente orientada (normalizada), recorte aprobado y variantes. */
export type Prop = { id: string; name: string; zone: Box; cut: Blob; variants: Variant[] }
export type Scene = { id: string; name: string; view: { rot: number; mirror: boolean; fx: number; fy: number }; clean: Blob | null; present: Blob | null; props: Prop[]; saved: number }
export const emptyScene = (): Scene => ({ id: 'repisa', name: 'Repisa', view: { rot: 0, mirror: true, fx: .5, fy: .5 }, clean: null, present: null, props: [], saved: 0 })
const open = () => new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('reality-editor', 1); r.onupgradeneeded = () => r.result.createObjectStore('scenes', { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
async function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> { const d = await open(); try { return await new Promise<T>((ok, no) => { const r = f(d.transaction('scenes', mode).objectStore('scenes')); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) }) } finally { d.close() } }
export const saveScene = (s: Scene) => tx('readwrite', o => o.put({ ...s, saved: Date.now() }))
export const loadScene = (id = 'repisa') => tx<Scene | undefined>('readonly', o => o.get(id))
export async function toBlob(c: Bmp, type = 'image/png', q?: number): Promise<Blob> { return c instanceof OffscreenCanvas ? c.convertToBlob({ type, quality: q }) : new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('No se pudo codificar la imagen.')), type, q)) }
export async function fromBlob(b: Blob): Promise<Bmp> { const i = await createImageBitmap(b), c = make(i.width, i.height); ctx(c, true).drawImage(i, 0, 0); i.close(); return c }
/** Objetos cuya zona coincide con la selección: centro dentro y superposición suficiente. */
export function match(props: Prop[], sel: Box): Prop[] {
  const cx = sel[0] + sel[2] / 2, cy = sel[1] + sel[3] / 2
  return props.filter(({ zone: z }) => { const o = overlap(z, sel), u = z[2] * z[3] + sel[2] * sel[3] - o; return cx > z[0] && cx < z[0] + z[2] && cy > z[1] && cy < z[1] + z[3] && o / u > .3 })
}
const b64 = (b: Blob) => new Promise<string>(ok => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.readAsDataURL(b) })
const unb64 = async (s: string) => { if (!/^data:image\/(png|jpeg|webp);base64,/.test(s)) throw new Error('El manifiesto contiene un archivo que no es imagen.'); return (await fetch(s)).blob() }
export async function exportScene(s: Scene): Promise<Blob> {
  const m = { formato: 'reality-editor/1', ...s, clean: s.clean && await b64(s.clean), present: s.present && await b64(s.present), props: await Promise.all(s.props.map(async p => ({ ...p, cut: await b64(p.cut), variants: await Promise.all(p.variants.map(async v => ({ ...v, blob: await b64(v.blob) }))) }))) }
  return new Blob([JSON.stringify(m)], { type: 'application/json' })
}
export async function importScene(b: Blob): Promise<Scene> {
  const m = JSON.parse(await b.text()); if (m.formato !== 'reality-editor/1' || !Array.isArray(m.props)) throw new Error('El archivo no es una escena de Reality Editor.')
  return { id: 'repisa', name: String(m.name), view: m.view, saved: 0, clean: m.clean ? await unb64(m.clean) : null, present: m.present ? await unb64(m.present) : null, props: await Promise.all(m.props.map(async (p: any) => ({ ...p, cut: await unb64(p.cut), variants: await Promise.all(p.variants.map(async (v: any) => ({ ...v, blob: await unb64(v.blob) }))) }))) }
}
