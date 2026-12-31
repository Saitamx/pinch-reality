# Estado · 31 de diciembre de 2026

Las ocho fases están implementadas y probadas con fuentes simuladas o archivos. **Falta la prueba con tu cámara, tus manos y tu guiño**, que decide si la primera toma sirve.

## Por fase

| Fase | Comprobado | Pendiente |
|---|---|---|
| P0 Base | Abre sin permisos. El mismo instante da el mismo cuadro al avanzar y retroceder. | |
| P1 Enmarcar | 24 casos de proyección con error menor a un píxel. Guiño, parpadeo, manos cruzadas y pérdida breve, con datos sintéticos. Manos y rostro detectados en fotografías reales. | Guiño real, calibración y marco con una persona frente a la cámara |
| P2 Extraer | Modelo local sobre planta dibujada y fotografía de una taza con asa. Corrección, pincel, deshacer y uso sin modelo. | Planta real contra tu fondo |
| P3 Transformar | Guion completo, lado opuesto, cinco vistas del objeto, tres materiales y textura PNG. Los paneles no tapan rostro ni yemas en los instantes revisados. | Variante definitiva preparada por ti |
| P4 Grabar | Dos tomas seguidas de 12 s descargadas y revisadas con ffprobe: H.264, 720 × 1280, sin panel técnico. | Toma larga con cámara y micrófono reales |
| P5 Edición remota | Éxito, espera, cancelación, cuota, respuesta tardía y doble confirmación. No reintenta. | Una edición real, que tiene costo y autorizas tú |
| P6 Voz y objetos | Tres objetos independientes, comandos parciales y finales, micrófono denegado y servidor apagado. | Voz real con OpenAI, no probada |
| P7 Cinematic | Abre MP4 H.264 (720p y 1080p), MP4 con giro en metadatos y WebM VP9. Exportó un clip de 720 × 1280 con sus 360 cuadros y su audio AAC. | Archivo 4K o HEVC de tu cámara, y medición de memoria con videos largos |

## Mediciones

Ryzen 7 5700U con Radeon integrada, 23 GB, Windows 11, Chrome 159, con cargador. Chrome se ejecutó sin ventana visible, salvo una medición a 720 que dio 57 cuadros por segundo.

| Prueba | Meta | Resultado |
|---|---|---|
| Clip con manos y rostro, visión y grabación activas, 30 s a 720 × 1280 | 27 cps, p95 bajo 50 ms | 49 cps, p95 17 ms |
| Demo a 1080 × 1920, 15 s, sin grabar | | 58 cps, p95 17 ms |
| Guiño simulado de 0,26 s sobre manos y rostro detectados, hasta la captura | | 0,3 a 0,4 s |
| Filtros en las manos a 1080 × 1920 | | 55 a 61 cps, uno por uno en 10 filtros |
| Confirmación por teclado al primer cambio visible | mediana bajo 120 ms | 11 a 20 ms en 4 capturas |
| Recorte listo tras el guiño, con rostro a la vista | | 3,3 a 4,9 s |
| Detección de manos | | unos 70 a 90 ms por cuadro |
| Diez reinicios | sin crecimiento | mismo número de texturas, cuadros y pistas |
| Exportar la demo a 1080 con sonido | | 12,4 s para 12 s |

La latencia no incluye el tiempo de detectar el guiño. Con batería baja, el mismo equipo cayó a unos 22 a 27 cps. Con otras pruebas pesadas en paralelo, una grabación bajó a 16 cps: cierra otras aplicaciones al grabar.

## Corrección del guiño

Con cámara real el guiño no capturaba. Adelantar el recorte ocupaba la gráfica y dejaba la detección sin responder entre 1,5 y 2 segundos, justo después de formar el marco. Ahora el recorte espera al gesto cuando hay un rostro a la vista: el guiño es confiable y el recorte tarda más. Además el detector acepta guiños sostenidos o con el otro ojo entrecerrado, y una detección fallida ya no desarma el marco. Falta confirmarlo con una persona guiñando.

## Tomar recortes con la mano

En vivo, el agarre acepta una pinza imperfecta o la mano cerrada, con 120 px de margen, y una lectura suelta no lo deja caer. No hay imán hacia el origen: el recorte queda donde se suelta y se puede volver a tomar. El interior de la máscara ahora es sólido; antes la duda del modelo sobre personas se veía como transparencia. Probado con manos simuladas; falta con una mano real.

## Capa de invisibilidad

Probada con un clip donde la escena está vacía, luego entra una persona y cambia la luz. El fondo calza y la cara desaparece dentro del cuadro. Falta con la cámara real, donde cualquier movimiento del equipo se nota.

## Fluidez del video en vivo

El visor mostraba solo los cuadros con detección de manos terminada. Medido con un clip 1920 × 1080 a 30 y el equipo con batería: 12 cuadros por segundo en pantalla y pausas de 118 ms. Ahora `src/scene/playhead.ts` mantiene un retardo constante (hasta 170 ms) e interpola las manos: 28 a 29 cuadros por segundo. Con la GoPro real: 23 con batería y 29 con el cargador puesto.

## Cuadros perdidos al grabar

Causa: el codificador H.264 por hardware de la gráfica integrada. Medido solo, 56 cuadros por segundo a 720 y 67 a 1080; al compartir la gráfica con cámara y efectos no alcanzaba 30. Por software da 166 y 101, así que ahora es el preferido. Las dos pruebas `@solo` pasaron dos veces seguidas con el cambio (antes fallaban de forma intermitente). La aplicación avisa si una toma pierde más del 10 % de los cuadros.

## Pruebas

- `npm test`: 92 de 92.
- `npm run test:e2e`: 28 de 28 en Chrome sobre la versión compilada, con capturas de referencia de ambos lados. Las dos de grabación se ejecutan solas porque dependen del reloj; una falló por tiempo al correr junto a las demás.
- Ese total de extremo a extremo es de una versión anterior. Sobre la del 31-12-2026 solo se corrieron formato, cámara, manos y clip: 8 de 8. Falta repetir el resto cuando el equipo no esté grabando.
- Cinco ventanas de video y grabando, con manos simuladas: 29 cuadros por segundo en 9:16 y en 16:9, sin aviso de pérdida.
- El usuario confirmó con su GoPro el cambio de filtro con la cabeza. Soltar y la forma de las ventanas están pendientes de confirmar con cámara.
- `npm run build`: correcto.

## Evidencias

- `evidence/guion.png` y `evidence/lado-opuesto.png`: 0,9 · 3,8 · 5,8 · 9 · 11,8 s.
- `evidence/demo-1080.mp4`: la toma simulada completa, con sonido.

## Límites conocidos

- Los efectos sin variante preparada son gráficos locales, no imágenes de IA. La interfaz lo indica.
- El modo Extraer exige cámara fija. Un brazo que pase sobre el lugar original queda detrás del fondo limpio.
- Solo se probó en Chrome para Windows.
- No se hizo push ni despliegue. No se hizo ninguna llamada pagada.
