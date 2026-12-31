const LIN = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2.2)
/** `a`: silueta de la ropa (0 a 255). `d`: imagen RGBA del mismo tamaño. `range`: filas, de 0 a 1, donde puede estar la cintura. La cintura es la fila con el cambio de color más claro entre lo de arriba y lo de abajo. */
export function split(a: Uint8Array, d: Uint8ClampedArray | Uint8Array, w: number, h: number, range: [number, number]): { waist: number | null; ref: [number, number] } {
  const row = new Float32Array(h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (a[i] < 150) continue; row[y * 4] += d[i * 4]; row[y * 4 + 1] += d[i * 4 + 1]; row[y * 4 + 2] += d[i * 4 + 2]; row[y * 4 + 3]++ }
  const B = Math.max(3, Math.round(h * .03)), y0 = Math.max(B, Math.round(range[0] * h)), y1 = Math.min(h - B - 1, Math.round(range[1] * h)), need = w * .06 * B; let best = 0, at = -1
  const mean = (p: number, q: number) => { const s = [0, 0, 0, 0]; for (let y = p; y < q; y++) for (let k = 0; k < 4; k++) s[k] += row[y * 4 + k]; return s }
  for (let y = y0; y <= y1; y++) { const p = mean(y - B, y), q = mean(y + 1, y + 1 + B); if (p[3] < need || q[3] < need) continue; const e = Math.hypot(...[0, 1, 2].map(k => p[k] / p[3] - q[k] / q[3])); if (e > best) { best = e; at = y } }
  const waist = best > 26 ? (at + .5) / h : null, cut = waist === null ? h : at, bins = [new Uint32Array(64), new Uint32Array(64)], n = [0, 0]
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (a[i] < 200) continue; const k = y < cut ? 0 : 1, l = LIN[d[i * 4]] * .2126 + LIN[d[i * 4 + 1]] * .7152 + LIN[d[i * 4 + 2]] * .0722; bins[k][Math.min(63, Math.sqrt(l) * 64 | 0)]++; n[k]++ }
  const med = (k: number) => { let s = 0; for (let i = 0; i < 64; i++) { s += bins[k][i]; if (s >= n[k] * .55) return ((i + .5) / 64) ** 2 } return .2 }, r0 = n[0] ? med(0) : .2
  return { waist, ref: [r0, n[1] > 40 ? med(1) : r0] }
}
