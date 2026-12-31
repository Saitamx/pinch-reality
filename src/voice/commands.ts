import type { StyleId } from '../types.ts'
export type Command = { do: 'capture' } | { do: 'style'; style: StyleId } | { do: 'fix' } | { do: 'undo' } | { do: 'cancel' }
const WORDS: [RegExp, Command][] = [
  [/^(captura|capturar)$/, { do: 'capture' }], [/^(cyberpunk|cyber punk|ciberpunk|saiberpunk)$/, { do: 'style', style: 'cyberpunk' }], [/^(cristal)$/, { do: 'style', style: 'cristal' }],
  [/^(biomecanico|bio mecanico|biomecanica)$/, { do: 'style', style: 'biomecanico' }], [/^(fija|fijar)$/, { do: 'fix' }], [/^(deshaz|deshacer)$/, { do: 'undo' }], [/^(cancela|cancelar)$/, { do: 'cancel' }],
]
export const normalize = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()
/** Solo frases que sean exactamente un comando. «El cristal de la ventana» no ejecuta nada. */
export const parse = (s: string): Command | null => WORDS.find(([r]) => r.test(normalize(s)))?.[1] ?? null
export type Transcript = { id: string; text: string; final: boolean; at: number }
/** Acepta únicamente texto final, una vez por frase y dentro de una ventana de escucha armada. */
export class VoiceGate {
  armed = false; heard = ''; partial = ''; last: string | null = null; private seen = new Set<string>(); private prev: { key: string; at: number } | null = null
  constructor(private run: (c: Command) => void, private repeat = 1.2) {}
  push(t: Transcript): Command | null {
    if (!t.final) { this.partial = t.text; return null }
    this.partial = ''; this.heard = t.text; if (!this.armed || this.seen.has(t.id)) return null
    this.seen.add(t.id); if (this.seen.size > 200) this.seen.delete(this.seen.values().next().value!)
    const c = parse(t.text); if (!c) return null
    const key = JSON.stringify(c); if (this.prev?.key === key && t.at - this.prev.at < this.repeat) return null
    this.prev = { key, at: t.at }; this.last = normalize(t.text); this.run(c); return c
  }
}
