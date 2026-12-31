import type { Take } from '../scene/take.ts'
import { CH } from '../scene/director.ts'
import { LAG } from '../render/graph.ts'
export type Snd = { t: number; kind: 'click' | 'contacto' | 'roce' | 'pinza' | 'apoyo'; i?: number }
/** La banda sonora se deduce de la toma: no hay una segunda línea de tiempo que sincronizar. */
export function sounds(take: Take): Snd[] {
  const o: Snd[] = []
  for (const l of take.layers) {
    o.push({ t: l.tLock, kind: 'click' }); if (l.assets) LAG.forEach((d, i) => o.push({ t: l.tOpen + d, kind: 'contacto', i }))
    for (const s of l.skins) o.push({ t: s.at, kind: 'roce' }); if (l.tGrab !== null) o.push({ t: l.tGrab, kind: 'pinza' }); if (l.fix) o.push({ t: l.fix.t + .16, kind: 'apoyo' })
  }
  return o.sort((a, b) => a.t - b.t)
}
let noiseBuf: AudioBuffer | null = null
function noise(c: BaseAudioContext) {
  if (noiseBuf?.sampleRate === c.sampleRate) return noiseBuf
  const b = c.createBuffer(1, c.sampleRate * 2.4, c.sampleRate), d = b.getChannelData(0); let s = 1234567; for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = s / 1073741823.5 - 1 } return noiseBuf = b
}
export function play(c: BaseAudioContext, out: AudioNode, s: Snd, at: number) {
  const env = (peak: number, a: number, d: number, t = at) => { const g = c.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); g.connect(out); return g }
  const tone = (f: number, f2: number, peak: number, d: number, type: OscillatorType = 'sine', t = at) => { const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f2, t + d); o.connect(env(peak, .003, d, t)); o.start(t); o.stop(t + d + .05) }
  const hiss = (f: number, q: number, peak: number, a: number, d: number, t = at, type: BiquadFilterType = 'bandpass', f2 = f) => { const n = c.createBufferSource(), b = c.createBiquadFilter(); n.buffer = noise(c); b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(f2, t + a + d); n.connect(b); b.connect(env(peak, a, d, t)); n.start(t); n.stop(t + a + d + .05) }
  if (s.kind === 'click') { hiss(3200, 1.2, .5, .001, .028); hiss(1500, 2, .4, .001, .05, at + .055); tone(190, 90, .22, .07) }
  else if (s.kind === 'contacto') { const f = [1180, 1480, 1980][s.i ?? 0]; tone(f, f * .985, .11, .16); tone(f * 2.76, f * 2.7, .035, .09); hiss(5200, 3, .1, .001, .02) }
  else if (s.kind === 'roce') {
    const D = CH.sweepDur; hiss(900, 5, .2, .35, D - .4, at, 'bandpass', 4600); hiss(5200, 9, .1, .7, D - .7, at, 'bandpass', 2400)
    for (const [i, f] of [523, 784, 1174, 1760].entries()) tone(f, f * 1.004, .035, 1.5, 'sine', at + .25 + i * .33); tone(70, 118, .12, D)
  } else if (s.kind === 'pinza') { hiss(2400, 4, .14, .001, .03); tone(620, 840, .06, .09) }
  else { tone(150, 52, .55, .2); hiss(420, 1, .24, .002, .09, at, 'lowpass'); tone(1320, 1300, .03, .5, 'sine', at + .02) }
}
/** Pista completa en WAV de 48 kHz para montar en la edición. */
export async function renderWav(take: Take, seconds: number): Promise<{ wav: Blob; buffer: AudioBuffer }> {
  const c = new OfflineAudioContext(2, Math.ceil(seconds * 48000), 48000), g = c.createGain(); g.gain.value = .8; g.connect(c.destination)
  for (const s of sounds(take)) if (s.t < seconds) play(c, g, s, s.t)
  const buffer = await c.startRendering(), n = buffer.length, v = new DataView(new ArrayBuffer(44 + n * 4)), str = (o: number, s: string) => [...s].forEach((k, i) => v.setUint8(o + i, k.charCodeAt(0)))
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, 48000, true); v.setUint32(28, 192000, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 4, true)
  const L = buffer.getChannelData(0), R = buffer.getChannelData(1); for (let i = 0; i < n; i++) { v.setInt16(44 + i * 4, Math.max(-1, Math.min(1, L[i])) * 32767, true); v.setInt16(46 + i * 4, Math.max(-1, Math.min(1, R[i])) * 32767, true) }
  return { wav: new Blob([v.buffer], { type: 'audio/wav' }), buffer }
}
/** Monitor en vivo y mezcla opcional hacia la grabación. */
export class Foley {
  private c: AudioContext | null = null; private bus: GainNode | null = null; private tap: MediaStreamAudioDestinationNode | null = null; private last = 0; on = false
  enable(v: boolean) { this.on = v; if (v && !this.c) { this.c = new AudioContext(); this.bus = this.c.createGain(); this.bus.gain.value = .8; this.tap = this.c.createMediaStreamDestination(); this.bus.connect(this.c.destination); this.bus.connect(this.tap) } void this.c?.resume() }
  track() { return this.on ? this.tap?.stream.getAudioTracks()[0].clone() ?? null : null }
  advance(take: Take, t: number) {
    if (this.on && this.c && t > this.last && t - this.last < .4) for (const s of sounds(take)) if (s.t > this.last && s.t <= t) play(this.c, this.bus!, s, this.c.currentTime + .005)
    this.last = t
  }
}
