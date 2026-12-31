import { AudioBufferSource, BufferTarget, CanvasSource, EncodedAudioPacketSource, EncodedPacketSink, Mp4OutputFormat, Output, StreamTarget, WebMOutputFormat, canEncodeAudio, canEncodeVideo, type InputAudioTrack, type VideoCodec } from 'mediabunny'
import { encoderKind } from './recorder.ts'
import { Renderer, type Paint } from '../render/renderer.ts'
export type ExportSpec = {
  width: number; fps: number; duration: number
  /** Prepara el fotograma de `t` y devuelve lo que se pinta. Depende solo del tiempo. */
  paint: (t: number, i: number) => Promise<Paint>
  audio?: { buffer: AudioBuffer } | { track: InputAudioTrack } | null
  signal?: AbortSignal; progress?: (k: number) => void
  /** Escritura directa a disco: la memoria no crece con la duración. */
  sink?: FileSystemWritableFileStream | null
}
export type Exported = { blob: Blob | null; codec: string; ext: 'mp4' | 'webm'; frames: number; ms: number; w: number; h: number }
export async function pickCodec(w: number, h: number, bitrate: number): Promise<{ codec: VideoCodec; ext: 'mp4' | 'webm' } | null> {
  for (const [codec, ext] of [['avc', 'mp4'], ['hevc', 'mp4'], ['vp9', 'webm'], ['vp8', 'webm']] as const) if (await canEncodeVideo(codec, { width: w, height: h, bitrate })) return { codec, ext }
  return null
}
/** Exporta por marca de tiempo, no por reloj: un equipo lento tarda más, pero no pierde cuadros. */
export async function exportVideo(s: ExportSpec): Promise<Exported> {
  const w = s.width, h = Math.round(w * 16 / 9 / 2) * 2, bitrate = w >= 2160 ? 45e6 : w >= 1080 ? 18e6 : 9e6, c = await pickCodec(w, h, bitrate)
  if (!c) throw new Error(`Este navegador no puede codificar video de ${w} × ${h}. Prueba con una resolución menor.`)
  const canvas = new OffscreenCanvas(w, h), r = new Renderer(canvas), t0 = performance.now()
  const target = s.sink ? new StreamTarget(s.sink as unknown as WritableStream<any>, { chunked: true }) : new BufferTarget()
  const out = new Output({ format: c.ext === 'mp4' ? new Mp4OutputFormat({ fastStart: s.sink ? false : 'in-memory' }) : new WebMOutputFormat(), target }), v = new CanvasSource(canvas, { codec: c.codec, ...(c.codec === 'avc' ? { hardwareAcceleration: await encoderKind(w, h, bitrate) } : {}), bitrate, keyFrameInterval: 1 })
  out.addVideoTrack(v, { frameRate: s.fps })
  let feed: (() => Promise<void>) | null = null
  if (s.audio && 'buffer' in s.audio) { const codec = c.ext === 'mp4' && await canEncodeAudio('aac') ? 'aac' as const : 'opus' as const; if (await canEncodeAudio(codec)) { const a = new AudioBufferSource({ codec, bitrate: 192e3 }), b = s.audio.buffer; out.addAudioTrack(a); feed = async () => { await a.add(b); a.close() } } }
  else if (s.audio && 'track' in s.audio) {
    // El audio original se copia sin recodificar cuando el contenedor lo admite.
    const tr = s.audio.track, codec = await tr.getCodec()
    if (codec && out.format.getSupportedCodecs().includes(codec)) { const a = new EncodedAudioPacketSource(codec); out.addAudioTrack(a); const cfg = await tr.getDecoderConfig(); feed = async () => { let first = true; for await (const p of new EncodedPacketSink(tr).packets()) { if (p.timestamp >= s.duration) break; if (p.timestamp < 0) continue; await a.add(p, first && cfg ? { decoderConfig: cfg } : undefined); first = false } a.close() } }
  }
  const n = Math.max(1, Math.round(s.duration * s.fps))
  try {
    await out.start(); const sound = feed?.()
    for (let i = 0; i < n; i++) { if (s.signal?.aborted) throw new DOMException('Exportación cancelada.', 'AbortError'); r.paint(await s.paint(i / s.fps, i)); await v.add(i / s.fps, 1 / s.fps); s.progress?.((i + 1) / n) }
    v.close(); await sound; await out.finalize()
  } catch (e) { await out.cancel().catch(() => {}); throw e } finally { r.mat.dispose() }
  const buf = target instanceof BufferTarget ? target.buffer : null
  return { blob: buf ? new Blob([buf], { type: c.ext === 'mp4' ? 'video/mp4' : 'video/webm' }) : null, codec: c.codec, ext: c.ext, frames: n, ms: performance.now() - t0, w, h }
}
