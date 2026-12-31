export type StyleId = 'cyberpunk' | 'cristal' | 'biomecanico'
export type Subject = 'planta' | 'objeto'
export const STYLES: StyleId[] = ['cyberpunk', 'cristal', 'biomecanico']
/** Cambiarla invalida la caché de resultados. */
export const PROMPT_VERSION = '1'
const PLANT = 'Edita únicamente el objeto de referencia. Es la misma planta con su maceta, vista por la misma cámara. Mantén el ángulo de la cámara, la forma general, la distribución reconocible de sus hojas, la proporción y el punto de apoyo inferior. Conserva huecos naturales entre las hojas.'
const OBJECT = 'Transforma el único objeto central de esta referencia. Conserva su categoría, orientación, partes funcionales, huecos y proporciones. Respeta el borde de apoyo y mantén el encuadre.'
const LIGHT = 'Luz suave y cálida desde la izquierda, reflejo frío tenue por la derecha. Mantén detalle oscuro y un contraste que permita reconocer el objeto al verlo pequeño.'
const MATERIAL: Record<StyleId, Record<Subject, string>> = {
  cyberpunk: {
    planta: 'Imagina que la planta creció en un invernadero tecnológico de Concepción en el año 2150. Convierte cada nervadura principal en una fibra óptica cian muy fina. Usa hojas de titanio verde petróleo semitranslúcido, bordes de vidrio y pequeñas uniones de cobre. La maceta conserva su silueta de cerámica, ahora en grafito cepillado con una única línea luminosa.',
    objeto: 'Imagina que el objeto se fabricó en Concepción en el año 2150. Usa titanio verde petróleo y grafito cepillado, bordes de vidrio, pequeñas uniones de cobre y fibras ópticas cian muy finas que siguen sus líneas estructurales, con una única línea luminosa en la base.',
  },
  cristal: {
    planta: 'Convierte la planta y su maceta en vidrio óptico tallado, con facetas limpias que siguen la forma de cada hoja, refracciones internas y cáusticas ámbar contenidas dentro del propio objeto.',
    objeto: 'Convierte el objeto en vidrio óptico tallado, con facetas limpias que siguen su forma, refracciones internas y cáusticas ámbar contenidas dentro del propio objeto.',
  },
  biomecanico: {
    planta: 'Reconstruye la planta con filamentos de níquel, tendones de polímero y articulaciones orgánicas. Las nervaduras son tendones tensados y la maceta es una carcasa de níquel satinado.',
    objeto: 'Reconstruye el objeto con filamentos de níquel, tendones de polímero y articulaciones orgánicas que siguen sus partes funcionales.',
  },
}
const OUT = (s: Subject) => `Entrega ${s === 'planta' ? 'una sola planta completa y centrada' : 'un solo objeto completo y centrado'}, con margen transparente y alfa real. Sin suelo, habitación, sombras proyectadas, persona, manos, tipografía, logos ni elementos de interfaz. No cortes puntas ni agregues otros objetos.`
export const prompt = (s: StyleId, subject: Subject) => [subject === 'planta' ? PLANT : OBJECT, `${MATERIAL[s][subject]} ${LIGHT}`, OUT(subject)].join('\n\n')
