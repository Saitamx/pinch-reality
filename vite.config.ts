import { defineConfig } from 'vitest/config'
export default defineConfig({
  server: { host: 'localhost', port: 5317, strictPort: true, proxy: { '/api': 'http://127.0.0.1:5318' } },
  preview: { host: 'localhost', port: 5317, strictPort: true, proxy: { '/api': 'http://127.0.0.1:5318' } },
  worker: { format: 'es' },
  optimizeDeps: { include: ['@mediapipe/tasks-vision', 'mediabunny'] },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  test: { include: ['tests/unit/**/*.test.ts', 'server/test/**/*.test.ts'], environment: 'node' },
})
