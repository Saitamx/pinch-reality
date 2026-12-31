# Referencias, modelos y licencias

Consultado el 31 de diciembre de 2026. No se copió código de Finger Quad ni de Noise Portal.

## Repositorios estudiados

| Fuente | Revisión | Licencia encontrada | Uso |
|---|---|---|---|
| tdhanesh1992/mediapipe-experiments (Finger Quad) | f7956a9 | Ninguna en la raíz | Solo comportamiento: marco con los puntos 4 y 8 de cada mano |
| google-ai-edge/mediapipe-samples-web | 7a71c4e | Apache-2.0 | Patrón `self.import` para workers de módulo, en `src/vision/worker.ts` |
| neempata/Noise-Portal-Handtracking-Touchdesigner | c0717a8 | Ninguna encontrada | Solo idea visual: superficie flexible y barrido |
| torinmb/mediapipe-touchdesigner | 21db824 | MIT | Solo idea: señales a partir de puntos |
| cyrildiagne/ar-cutpaste | 155fddc | MIT | Solo idea de interacción |

La maqueta del plan está sin cambios en `references/hud-motion.html`.

## Modelos

Se descargan de `huggingface.co/litert-community` (Apache-2.0 según sus fichas) y se comprueba su SHA-256 en `scripts/setup-assets.mjs`. No se incluyen en git.

| Archivo | Origen | SHA-256 |
|---|---|---|
| hand_landmarker.task | MediaPipe-HandLandmarker-Full | fbc2a300… |
| face_landmarker.task | MediaPipe-FaceLandmarker | 64184e22… |
| interactive_segmentation.task | MediaPipe-InteractiveSegmenter-MagicTouch | 38431bc6… |

El WASM se copia desde el paquete instalado, así que biblioteca y binarios tienen siempre la misma versión.

## Paquetes principales

`@mediapipe/tasks-vision` 1.5.0 (Apache-2.0) · `mediabunny` 1.66.8 (MPL-2.0) · NestJS 11 (MIT) · `openai` 6.49.0 (Apache-2.0) · `sharp` (Apache-2.0) · IBM Plex (OFL-1.1) · Vite 8, Vitest 4 y Playwright 1.66 en desarrollo. Las versiones exactas están en `package-lock.json`. No se usan `openai` 7 ni `vitest` 5 porque piden Node 22.

## Particularidades comprobadas

- `BrushMode` figura en los tipos de tasks-vision 1.5.0, pero no se exporta en ejecución. El worker usa 1 (sumar) y 2 (quitar).
- El segmentador ignora trazos de longitud cero. Un clic se convierte en un trazo mínimo.
- En esta gráfica integrada, detectar en CPU rinde igual que en GPU y evita una espera inicial de 2 a 5 segundos.
- `MediaRecorder` con H.264 y VP8 escribió un rango de color equivocado en este equipo y los negros se veían aplastados. Por eso se graba con WebCodecs y `MediaRecorder` queda como respaldo.
- `gpt-live-transcribe` no detecta silencios. El navegador detecta el fin de frase y confirma el turno.
- `gpt-image-2.6-flare` figura en la documentación con `background: transparent` en PNG. La petición se comprobó con una respuesta simulada, no contra la API.

## Material de prueba

`tests/fixtures/img/coffee_mug.jpg` viene de los ejemplos de Google (Apache-2.0). Los clips de `tests/fixtures/clip` se generan desde la escena dibujada con `scripts/hacer-clip.mjs`.
