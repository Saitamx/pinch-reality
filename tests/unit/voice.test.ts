import { describe, expect, it } from 'vitest'
import { VoiceGate, parse, type Command } from '../../src/voice/commands.ts'
const T = (text: string, final = true, id = text, at = 0) => ({ id, text, final, at })
describe('voz', () => {
  it('reconoce la lista cerrada con tildes, mayúsculas y puntuación', () => { expect(parse('¡Biomecánico!')).toEqual({ do: 'style', style: 'biomecanico' }); expect(parse('Ciberpunk.')).toEqual({ do: 'style', style: 'cyberpunk' }); expect(parse('  FIJA ')).toEqual({ do: 'fix' }); expect(parse('el cristal de la ventana')).toBeNull(); expect(parse('')).toBeNull() })
  it('solo actúa con texto final y ventana armada', () => { const c: Command[] = [], g = new VoiceGate(x => c.push(x)); g.push(T('captura')); expect(c).toEqual([]); g.armed = true; g.push(T('captura', false, 'a')); g.push(T('capturá', false, 'a')); expect(c).toEqual([]); g.push(T('captura', true, 'a')); expect(c).toEqual([{ do: 'capture' }]) })
  it('no repite por eco ni por el mismo identificador', () => { const c: Command[] = [], g = new VoiceGate(x => c.push(x)); g.armed = true; g.push(T('cristal', true, 'a', 1)); g.push(T('cristal', true, 'a', 5)); g.push(T('cristal', true, 'b', 1.8)); expect(c.length).toBe(1); g.push(T('cristal', true, 'c', 6)); expect(c.length).toBe(2) })
})
