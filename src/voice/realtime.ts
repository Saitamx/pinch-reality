import type { Transcript } from './commands.ts'
/** Transcripción en tiempo real por WebRTC. El navegador solo recibe una credencial efímera del servidor local. */
export class RealtimeVoice {
  private pc: RTCPeerConnection | null = null; private mic: MediaStream | null = null; private text = new Map<string, string>(); private vad = 0; private ac: AudioContext | null = null
  get on() { return !!this.pc }
  async start(out: (t: Transcript) => void, lost: (why: string) => void) {
    this.stop()
    try { this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }) } catch { throw new Error('El micrófono está bloqueado. Usa el teclado: 1, 2 y 3 eligen el estilo.') }
    try {
      const r = await fetch('/api/voice/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"confirmPaid":true}' }).catch(() => null)
      if (!r?.ok) throw new Error((await r?.json().catch(() => null))?.message ?? 'El servidor de voz no responde. El teclado sigue funcionando.')
      const { value, url } = await r.json(), pc = this.pc = new RTCPeerConnection(); this.mic.getTracks().forEach(t => pc.addTrack(t, this.mic!))
      pc.onconnectionstatechange = () => { if (['failed', 'disconnected'].includes(pc.connectionState) && this.pc === pc) { this.stop(); lost('Se perdió la conexión de voz. El teclado sigue funcionando.') } }
      const dc = pc.createDataChannel('oai-events'); this.listen(dc); dc.onmessage = e => {
        const m = JSON.parse(e.data), id = m.item_id ?? ''
        if (m.type === 'conversation.item.input_audio_transcription.delta') { const s = (this.text.get(id) ?? '') + m.delta; this.text.set(id, s); out({ id, text: s, final: false, at: performance.now() / 1000 }) }
        else if (m.type === 'conversation.item.input_audio_transcription.completed') { this.text.delete(id); out({ id, text: m.transcript, final: true, at: performance.now() / 1000 }) }
      }
      const o = await pc.createOffer(); await pc.setLocalDescription(o)
      const a = await fetch(url, { method: 'POST', body: o.sdp, headers: { authorization: 'Bearer ' + value, 'content-type': 'application/sdp' } }); if (!a.ok) throw new Error('OpenAI rechazó la sesión de voz (' + a.status + ').')
      await pc.setRemoteDescription({ type: 'answer', sdp: await a.text() })
    } catch (e) { this.stop(); throw e }
  }
  /** El modelo no segmenta por silencio: aquí se detecta el final de la frase y se confirma el turno. */
  private listen(dc: RTCDataChannel) {
    const ac = this.ac = new AudioContext(), an = ac.createAnalyser(), b = new Float32Array(1024); an.fftSize = 1024; ac.createMediaStreamSource(this.mic!).connect(an); let floor = .006, on = 0, quiet = 0
    this.vad = window.setInterval(() => { an.getFloatTimeDomainData(b); let s = 0; for (const v of b) s += v * v; const r = Math.sqrt(s / b.length), loud = r > Math.max(.012, floor * 3); if (!loud) floor += (r - floor) * .05
      if (loud) { on++; quiet = 0 } else if (on) quiet++
      if (quiet >= 9) { if (on >= 3 && dc.readyState === 'open') dc.send(JSON.stringify({ type: 'input_audio_buffer.commit' })); on = quiet = 0 } }, 50)
  }
  stop() { clearInterval(this.vad); void this.ac?.close(); this.ac = null; this.pc?.close(); this.pc = null; this.mic?.getTracks().forEach(t => t.stop()); this.mic = null; this.text.clear() }
}
