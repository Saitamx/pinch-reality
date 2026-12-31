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
| Confirmación por teclado al primer cambio visible | mediana bajo 120 ms | 11 a 20 ms en 4 capturas |
| Recorte listo tras confirmar, con el marco quieto antes | | 0,8 a 1,7 s |
| Detección de manos | | unos 70 a 90 ms por cuadro |
| Diez reinicios | sin crecimiento | mismo número de texturas, cuadros y pistas |
| Exportar la demo a 1080 con sonido | | 12,4 s para 12 s |

La latencia no incluye el tiempo de detectar el guiño. Con batería baja, el mismo equipo cayó a unos 22 a 27 cps. Con otras pruebas pesadas en paralelo, una grabación bajó a 16 cps: cierra otras aplicaciones al grabar.

## Pruebas

- `npm test`: 66 de 66.
- `npm run test:e2e`: 24 de 24 en Chrome sobre la versión compilada, con capturas de referencia de ambos lados. Las dos de grabación se ejecutan solas porque dependen del reloj; una falló por tiempo al correr junto a las demás.
- `npm run build`: correcto.

## Evidencias

- `evidence/guion.png` y `evidence/lado-opuesto.png`: 0,9 · 3,8 · 5,8 · 9 · 11,8 s.
- `evidence/demo-1080.mp4`: la toma simulada completa, con sonido.

## Límites conocidos

- Los efectos sin variante preparada son gráficos locales, no imágenes de IA. La interfaz lo indica.
- El modo Extraer exige cámara fija. Un brazo que pase sobre el lugar original queda detrás del fondo limpio.
- Solo se probó en Chrome para Windows.
- No se hizo push ni despliegue. No se hizo ninguna llamada pagada.
