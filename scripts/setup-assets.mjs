// Copia el WASM de la versión instalada y descarga los modelos con huella verificada.
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const wasmSrc = join(root, 'node_modules/@mediapipe/tasks-vision/wasm')
const wasmDst = join(root, 'public/wasm'), models = join(root, 'public/models')
mkdirSync(wasmDst, { recursive: true }); mkdirSync(models, { recursive: true })
for (const f of readdirSync(wasmSrc)) if (f.startsWith('vision_')) copyFileSync(join(wasmSrc, f), join(wasmDst, f))
const HF = 'https://huggingface.co/litert-community'
const list = [
  ['hand_landmarker.task', `${HF}/MediaPipe-HandLandmarker-Full/resolve/main/hand_landmarker.task`, 'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1'],
  ['face_landmarker.task', `${HF}/MediaPipe-FaceLandmarker/resolve/main/face_landmarker.task`, '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff'],
  ['interactive_segmentation.task', `${HF}/MediaPipe-InteractiveSegmenter-MagicTouch/resolve/main/interactive_segmentation.task`, '38431bc66b883404e8397f74c3579404315b9b52b04a46c6346fe906a7309b03'],
  ['selfie_multiclass_256x256.tflite', 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite', 'c6748b1253a99067ef71f7e26ca71096cd449baefa8f101900ea23016507e0e0'],
]
const sha = b => createHash('sha256').update(b).digest('hex')
await Promise.all(list.map(async ([name, url, want]) => {
  const p = join(models, name)
  if (existsSync(p) && sha(readFileSync(p)) === want) return
  try {
    const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status)
    const b = Buffer.from(await r.arrayBuffer())
    if (sha(b) !== want) throw new Error('la huella no coincide con la verificada')
    writeFileSync(p, b); console.log('modelo listo:', name)
  } catch (e) { console.warn(`AVISO ${name}: ${e.message}. La aplicación abre igual en modo Demo.`) }
}))
