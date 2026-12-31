/** Contratos compartidos. `W × H` es el espacio lógico de composición; todo el HUD se mide aquí. */
const saved = () => { try { return localStorage.getItem('re.formato') } catch { return null } }
/** Formato elegido en Creator. Se decide al abrir: cambiarlo recarga la página. Demo y Cinematic son siempre verticales. */
export const WIDE = saved() === 'h'
export const W = WIDE ? 1920 : 1080, H = WIDE ? 1080 : 1920
export type Pt = { x: number; y: number }
/** Índice izquierdo de pantalla, índice derecho, pulgar derecho, pulgar izquierdo. */
export type Quad = [Pt, Pt, Pt, Pt]
export type Source = 'demo' | 'creator' | 'live' | 'cinematic'
export type Origin = 'local' | 'prepared' | 'api' | 'demo'
export type StyleId = 'cyberpunk' | 'cristal' | 'biomecanico'
export const STYLES: { id: StyleId; name: string; key: string }[] = [
  { id: 'cyberpunk', name: 'Cyberpunk', key: '1' },
  { id: 'cristal', name: 'Cristal', key: '2' },
  { id: 'biomecanico', name: 'Biomecánico', key: '3' },
]
export type Capture = {
  id: string; mediaTimeMs: number; sourceSize: [number, number]
  /** Píxeles de la fuente orientada, sin espejo. */
  polygonPx: Quad; seedPx: Pt; cropPx: [number, number, number, number]
  /** Punto de apoyo dentro del recorte, normalizado. */
  anchorUV: Pt; mirroredPreview: boolean
}
export type Layer = {
  id: string; captureId: string; assetId: string; centerUV: Pt
  scale: number; angleRad: number; zIndex: number; locked: boolean; origin: Origin
}
export type Cue = {
  atMs: number; captureId: string; event: string; source: Source
  assetId?: string; values?: Record<string, number>
}
/** Centro en el espacio de composición, escala relativa a la captura y giro en el plano. */
export type XF = { x: number; y: number; s: number; a: number }
export type Hand = Pt[]
export type Face = {
  blinkL: number; blinkR: number; jaw: number; pitch: number; /** Inclinación de los ojos en la imagen sin espejo, en grados. Negativa hacia el hombro derecho de la persona. */ roll?: number
  /** Caja en el espacio de composición. */
  box: [number, number, number, number]
  /** Giro de la cabeza (columnas) y puntos clave en la composición, para el vestuario. */
  rot?: number[]; pts?: Pt[]
}
/** Lo que se sabe de un instante. Las manos van ordenadas por posición en pantalla. */
export type Observation = { t: number; left: Hand | null; right: Hand | null; face: Face | null }
