// Genera los clips de prueba sin HUD a partir de la escena dibujada. Requiere el servidor de desarrollo y ffmpeg.
import { chromium } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage(); await p.goto('http://localhost:5317'); await p.waitForFunction(() => window.studio)
const d = await p.evaluate(async () => { const { exportVideo } = await import('/src/recording/export.ts'), { newTake } = await import('/src/scene/take.ts'), s = new window.lab.DemoSource('planta'), r = await exportVideo({ width: 720, fps: 30, duration: 12, paint: async t => { const f = s.frame(t); return { background: c => c.drawImage(f, 0, 0, 1080, 1920), take: newTake(), t, hud: false, guides: false } } }); const f = new FileReader(); return new Promise(ok => { f.onload = () => ok(f.result.split(',')[1]); f.readAsDataURL(r.blob) }) })
await b.close(); writeFileSync('evidence/tmp/actor.mp4', Buffer.from(d, 'base64')); const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]), dir = 'tests/fixtures/clip/'
ff('-i', 'evidence/tmp/actor.mp4', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=12', '-c:v', 'libx264', '-crf', '27', '-g', '30', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', dir + 'actor.mp4')
// Mismo video guardado acostado con giro en los metadatos, como lo entrega un teléfono.
ff('-i', 'evidence/tmp/actor.mp4', '-t', '4', '-vf', 'transpose=1', '-c:v', 'libx264', '-crf', '27', '-pix_fmt', 'yuv420p', '-an', 'evidence/tmp/acostado.mp4'); ff('-display_rotation:v:0', '90', '-i', 'evidence/tmp/acostado.mp4', '-c', 'copy', dir + 'girado.mp4')
ff('-i', 'evidence/tmp/actor.mp4', '-t', '3', '-c:v', 'libvpx-vp9', '-b:v', '900k', '-an', dir + 'corto.webm')
