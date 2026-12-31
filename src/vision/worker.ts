/// <reference lib="webworker" />
// Patrón de `import` en workers de módulo tomado de mediapipe-samples-web (Apache-2.0, 7a71c4e).
import { FaceLandmarker, FilesetResolver, HandLandmarker, ImageSegmenter, InteractiveSegmenter } from '@mediapipe/tasks-vision'
import { KEYS } from '../geometry/head.ts'
import { Dresser, type Look } from './cloth.ts'
import { guided, solidify, luma } from './derive.ts'
const g = self as unknown as DedicatedWorkerGlobalScope & { import?: unknown; ModuleFactory?: unknown }
if (typeof g.import !== 'function') g.import = async (url: string) => { const m = await import(/* @vite-ignore */ url); if (m?.default && !g.ModuleFactory) g.ModuleFactory = m.default; return m }
// Los tipos de 1.5.0 declaran BrushMode, pero el paquete no lo exporta en ejecución: 1 = positivo, 2 = negativo.
type Kind = 'hand' | 'face' | 'segment' | 'cloth'
let kind: Kind, task: HandLandmarker | FaceLandmarker | InteractiveSegmenter | ImageSegmenter | null = null, imageId = '', last = 0
async function init(m: { kind: Kind; base: string; delegate: 'GPU' | 'CPU' }) {
  kind = m.kind
  const files = await FilesetResolver.forVisionTasks(m.base + 'wasm', true)
  const name = { hand: 'hand_landmarker.task', face: 'face_landmarker.task', segment: 'interactive_segmentation.task', cloth: 'selfie_multiclass_256x256.tflite' }[kind]
  const r = await fetch(m.base + 'models/' + name)
  if (!r.ok || (r.headers.get('content-type') ?? '').includes('text/html')) throw new Error(`Falta el modelo ${name}. Ejecuta «npm run setup».`)
  const modelAssetBuffer = new Uint8Array(await r.arrayBuffer())
  const make = (delegate: 'GPU' | 'CPU') => {
    const baseOptions = { modelAssetBuffer, delegate }
    if (kind === 'hand') return HandLandmarker.createFromOptions(files, { baseOptions, runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: .5, minHandPresenceConfidence: .5, minTrackingConfidence: .5 })
    if (kind === 'face') return FaceLandmarker.createFromOptions(files, { baseOptions, runningMode: 'VIDEO', numFaces: 1, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true })
    if (kind === 'cloth') return ImageSegmenter.createFromOptions(files, { baseOptions, runningMode: 'VIDEO', outputConfidenceMasks: true, outputCategoryMask: false, canvas: new OffscreenCanvas(1, 1) })
    return InteractiveSegmenter.createFromOptions(files, { baseOptions, canvas: new OffscreenCanvas(1, 1) })
  }
  let used = m.delegate
  try { task = await make(used) } catch (e) { if (used === 'CPU') throw e; used = 'CPU'; task = await make(used) }
  return used
}
function detect(m: { bitmap: ImageBitmap; ms: number; roi?: Look['roi'] | null }) {
  // MediaPipe exige marcas estrictamente crecientes.
  last = Math.max(last + 1, Math.round(m.ms)); const t0 = performance.now()
  try {
    if (kind === 'hand') { const r = (task as HandLandmarker).detectForVideo(m.bitmap, last); return { hands: r.landmarks.map(h => h.map(p => ({ x: p.x, y: p.y }))), ms: performance.now() - t0 } }
    let pic: ImageBitmap | OffscreenCanvas = m.bitmap; const R = m.roi
    if (R) { const sw = (R[2] - R[0]) * m.bitmap.width, sh = (R[3] - R[1]) * m.bitmap.height, k = 512 / Math.max(sw, sh); pic = new OffscreenCanvas(Math.max(16, Math.round(sw * k)), Math.max(16, Math.round(sh * k))); pic.getContext('2d')!.drawImage(m.bitmap, R[0] * m.bitmap.width, R[1] * m.bitmap.height, sw, sh, 0, 0, pic.width, pic.height) }
    const r = (task as FaceLandmarker).detectForVideo(pic, last), f = r.faceLandmarks[0]; if (R && f) for (const p of f) { p.x = R[0] + p.x * (R[2] - R[0]); p.y = R[1] + p.y * (R[3] - R[1]) }
    if (!f) return { face: null, ms: performance.now() - t0 }
    const b = Object.fromEntries(r.faceBlendshapes[0].categories.map(c => [c.categoryName, c.score])), M = r.facialTransformationMatrixes[0]?.data
    const xs = f.map(p => p.x), ys = f.map(p => p.y)
    return { face: { blinkL: b.eyeBlinkLeft ?? 0, blinkR: b.eyeBlinkRight ?? 0, jaw: b.jawOpen ?? 0, roll: Math.atan2((f[263].y - f[33].y) * m.bitmap.height, (f[263].x - f[33].x) * m.bitmap.width) * 180 / Math.PI, pitch: M ? Math.atan2(M[6], M[10]) * 180 / Math.PI : 0, rot: M ? [M[0], M[1], M[2], M[4], M[5], M[6], M[8], M[9], M[10]] : undefined, pts: KEYS.map(i => ({ x: f[i].x, y: f[i].y })), x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }, ms: performance.now() - t0 }
  } finally { m.bitmap.close() }
}
const dresser = new Dresser(); let gain = 1; const side = 256
/** Ropa: recorta a la persona para verla con más detalle, aclara si hay poca luz y separa la ropa. */
function cloth(m: { bitmap: ImageBitmap; ms: number; look: Look }) {
  last = Math.max(last + 1, Math.round(m.ms)); const t0 = performance.now(), [u0, v0, u1, v1] = m.look.roi, W1 = m.bitmap.width, H1 = m.bitmap.height
  try {
    const c = new OffscreenCanvas(side, side).getContext('2d', { willReadFrequently: true })!, put = () => c.drawImage(m.bitmap, u0 * W1, v0 * H1, (u1 - u0) * W1, (v1 - v0) * H1, 0, 0, side, side); put(); const d = c.getImageData(0, 0, side, side).data
    let y = 0; for (let i = 0; i < d.length; i += 64) y += d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11; gain = Math.min(2.2, Math.max(1, 105 / Math.max(1, y / (d.length / 64)))); if (gain > 1.08) { c.filter = `brightness(${gain.toFixed(2)})`; put() }
    const r = (task as ImageSegmenter).segmentForVideo(c.canvas, last), k = r.confidenceMasks!.map(q => q.getAsFloat32Array()), s = dresser.see(k, d, side, side, m.look); r.close(); for (let i = 0; i < s.behind.length; i++) d[i * 4 + 3] = s.behind[i]
    return { ...s, behind: undefined, alpha: d, w: side, h: side, ms: performance.now() - t0 }
  } finally { m.bitmap.close() }
}
export type Stroke2 = { add: boolean; pts: { x: number; y: number }[] }
let L: Float32Array, W0 = 0, H0 = 0
function encode(m: { imageId: string; bitmap: ImageBitmap | null }) {
  const s = task as InteractiveSegmenter
  if (m.bitmap && m.imageId !== imageId) {
    W0 = m.bitmap.width; H0 = m.bitmap.height; imageId = m.imageId
    const c = new OffscreenCanvas(W0, H0).getContext('2d', { willReadFrequently: true })!; c.drawImage(m.bitmap, 0, 0); L = luma(c.getImageData(0, 0, W0, H0).data)
    s.setImage(m.bitmap)
  }
  m.bitmap?.close()
}
function segment(m: { imageId: string; bitmap: ImageBitmap | null; strokes: Stroke2[] }) {
  const t0 = performance.now(), s = task as InteractiveSegmenter
  encode(m)
  if (m.imageId !== imageId) throw new Error('El recorte ya no está cargado.')
  // Un clic se convierte en un trazo mínimo: el modelo descarta trazos de longitud cero.
  const mask = s.segment(m.strokes.map(k => ({ brushMode: (k.add ? 1 : 2) as 1, isCompleted: true, point: k.pts.length > 1 ? k.pts : [0, .006, .012, .018].map(d => ({ x: Math.min(1, k.pts[0].x + d), y: Math.min(1, k.pts[0].y + d / 2) })) })))
  const tm = performance.now() - t0, v = mask.getAsFloat32Array(), tr = performance.now() - t0, mw = mask.width, mh = mask.height; let a: Float32Array = new Float32Array(W0 * H0)
  for (let y = 0; y < H0; y++) for (let x = 0; x < W0; x++) {
    const u = Math.min(mw - 1.001, Math.max(0, (x + .5) * mw / W0 - .5)), w = Math.min(mh - 1.001, Math.max(0, (y + .5) * mh / H0 - .5)), i = u | 0, j = w | 0, p = u - i, q = w - j, o = j * mw + i
    a[y * W0 + x] = (v[o] * (1 - p) + v[o + 1] * p) * (1 - q) + (v[o + mw] * (1 - p) + v[o + mw + 1] * p) * q
  }
  mask.close(); a = solidify(a)
  const r = guided(L, a, W0, H0, Math.max(2, Math.round(Math.max(W0, H0) / 170)), 4e-4)
  // Mezcla: el interior seguro no se perfora y el exterior lejano no deja velo.
  for (let i = 0; i < r.length; i++) { const k = a[i]; r[i] = k > .97 ? 1 : k < .03 ? 0 : Math.min(1, Math.max(0, (r[i] - .12) / .76)) }
  return { alpha: r, w: W0, h: H0, mask: [mw, mh], parts: [tm, tr], ms: performance.now() - t0 }
}
g.onmessage = async (e: MessageEvent) => {
  const m = e.data
  try {
    const r = m.op === 'init' ? { delegate: await init(m) } : m.op === 'detect' ? detect(m) : m.op === 'cloth' ? cloth(m) : m.op === 'segment' ? segment(m) : m.op === 'encode' ? (encode(m), {}) : m.op === 'close' ? (task?.close(), task = null, {}) : {}
    g.postMessage({ id: m.id, ok: true, ...r }, 'alpha' in r ? [(r.alpha as Float32Array | Uint8ClampedArray).buffer as ArrayBuffer] : [])
  } catch (x) { m.bitmap?.close?.(); g.postMessage({ id: m.id, ok: false, error: x instanceof Error ? x.message : String(x) }) }
}
