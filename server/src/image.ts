import sharp, { type Metadata } from 'sharp'
export const MAX_BYTES = 12 * 1024 * 1024
export class BadImage extends Error {}
/** Decodifica de verdad, exige alfa y vuelve a codificar en un lienzo cuadrado con margen. Los metadatos no sobreviven. */
export async function clean(buf: Buffer, side = 1024): Promise<Buffer> {
  if (!buf?.length) throw new BadImage('Falta el recorte.')
  if (buf.length > MAX_BYTES) throw new BadImage('El recorte supera 12 MB.')
  let m: Metadata; const read = () => sharp(buf, { limitInputPixels: 4096 * 4096, failOn: 'error' })
  try { m = await read().metadata() } catch { throw new BadImage('El archivo no es una imagen válida.') }
  if (m.format !== 'png' && m.format !== 'webp') throw new BadImage('El recorte debe ser PNG o WebP.')
  if (m.pages && m.pages > 1) throw new BadImage('No se aceptan imágenes animadas.')
  if (Math.min(m.width ?? 0, m.height ?? 0) < 24) throw new BadImage('El recorte es demasiado pequeño.')
  if (!m.hasAlpha) throw new BadImage('El recorte no tiene canal alfa. No se envía el cuarto completo.')
  try {
    const a = await read().extractChannel('alpha').raw().toBuffer(); let n = 0; for (const v of a) if (v < 8) n++
    if (n / a.length < .02) throw new BadImage('El recorte no tiene fondo transparente. No se envía el cuarto completo.')
    const inner = Math.round(side * .86), pad = await read().resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer(), e = side - inner, t = e >> 1
    return await sharp(pad).extend({ top: t, left: t, bottom: e - t, right: e - t, background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer()
  } catch (e) { if (e instanceof BadImage) throw e; throw new BadImage('No se pudo decodificar el recorte.') }
}
type Shape = { cover: number; edge: number; ratio: number; parts: number }
async function shape(buf: Buffer): Promise<Shape> {
  const { data, info } = await sharp(buf).ensureAlpha().extractChannel('alpha').resize(160, 160, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true }), w = info.width, h = info.height
  let n = 0, edge = 0, x0 = w, x1 = 0, y0 = h, y1 = 0; const seen = new Uint8Array(w * h), sizes: number[] = []
  for (let i = 0; i < w * h; i++) { const x = i % w, y = i / w | 0; if (data[i] > 40) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (!x || !y || x === w - 1 || y === h - 1) edge++ } }
  for (let i = 0; i < w * h; i++) if (data[i] > 40 && !seen[i]) { let c = 0; const st = [i]; seen[i] = 1; while (st.length) { const j = st.pop()!, x = j % w; c++; for (const k of [x ? j - 1 : -1, x < w - 1 ? j + 1 : -1, j - w, j + w]) if (k >= 0 && k < w * h && data[k] > 40 && !seen[k]) { seen[k] = 1; st.push(k) } } sizes.push(c) }
  return { cover: n / (w * h), edge: edge / (2 * (w + h)), ratio: n ? (x1 - x0 + 1) / (y1 - y0 + 1) : 0, parts: sizes.filter(s => s > n * .12).length }
}
/** Revisa la salida del proveedor. Devuelve el motivo del rechazo o null. */
export async function reject(out: Buffer, input: Buffer): Promise<string | null> {
  let m: Metadata; try { m = await sharp(out).metadata() } catch { return 'El proveedor devolvió un archivo ilegible.' }
  if (!m.hasAlpha) return 'La imagen recibida no tiene canal alfa.'
  const a = await shape(out), b = await shape(input)
  if (a.cover < .02) return 'La imagen recibida está vacía.'
  if (a.cover > .92 || a.edge > .5) return 'La imagen recibida no tiene fondo transparente.'
  if (a.parts > b.parts + 1) return 'La imagen recibida contiene más de un objeto.'
  if (Math.abs(Math.log(a.ratio / b.ratio)) > .45) return 'La proporción del objeto cambió demasiado.'
  return null
}
