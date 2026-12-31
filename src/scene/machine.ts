export type State = 'Buscar' | 'Armado' | 'Recorte' | 'Corregir' | 'Copia' | 'Movimiento' | 'Fijo'
export type Ev = 'marco' | 'marco-perdido' | 'confirmar' | 'mascara-dudosa' | 'semilla' | 'alfa' | 'pinza' | 'soltar-lejos' | 'soltar-cerca' | 'otro' | 'cancelar' | 'fijar'
const table: Record<State, Partial<Record<Ev, State>>> = {
  Buscar: { marco: 'Armado' },
  Armado: { 'marco-perdido': 'Buscar', confirmar: 'Recorte' },
  Recorte: { 'mascara-dudosa': 'Corregir', alfa: 'Copia', cancelar: 'Buscar' },
  Corregir: { semilla: 'Recorte', alfa: 'Copia', cancelar: 'Buscar' },
  Copia: { pinza: 'Movimiento', cancelar: 'Buscar', fijar: 'Fijo', otro: 'Buscar', semilla: 'Recorte' },
  Movimiento: { 'soltar-lejos': 'Copia', 'soltar-cerca': 'Fijo', cancelar: 'Copia', fijar: 'Fijo' },
  Fijo: { otro: 'Buscar', pinza: 'Movimiento', semilla: 'Recorte' },
}
/** `null` si la acción no es válida en el estado actual. */
export const next = (s: State, e: Ev): State | null => table[s][e] ?? null
export const can = (s: State, e: Ev) => e in table[s]
