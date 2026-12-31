import { expect, test } from 'vitest'
import { Playhead } from '../../src/scene/playhead.ts'
/** Cámara a 30 y pantalla a 60. La detección tarda `lat` y procesa un cuadro a la vez. */
function run(lat: number) {
  const p = new Playhead(), shown = new Set<number>(); let busy = -1, job = -1, last = -9, ahead = 0, n0 = 0, prev = -9, back = false
  for (let i = 0; i < 600; i++) {
    const n = i / 60, cam = Math.floor(n * 30 + 1e-6) / 30
    if (job >= 0 && n >= busy) { p.seen(job, n); last = job; job = -1 }
    if (job < 0 && cam > last) { job = cam; busy = n + lat }
    const t = p.at(n); if (t < prev) back = true; prev = t
    if (n > 4) { shown.add(Math.floor(t * 30 + 1e-6)); n0++; if (t <= last + 1e-6) ahead++ }
  }
  return { fps: shown.size / 6, cubierto: ahead / n0, back, delay: p.delay }
}
test('el video conserva sus 30 cuadros aunque la detección sea lenta', () => {
  for (const lat of [.02, .05, .08]) { const r = run(lat); expect(r.fps).toBeGreaterThan(29); expect(r.back).toBe(false); expect(r.cubierto).toBeGreaterThan(.85); expect(r.delay).toBeLessThan(.18) }
})
