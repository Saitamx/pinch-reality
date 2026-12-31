import { existsSync } from 'node:fs'
import { createApp } from './app.ts'
import { chooseProvider } from './providers.ts'
if (existsSync('.env')) process.loadEnvFile('.env')
const p = chooseProvider(process.env), port = Number(process.env.API_PORT || 5318), app = await createApp(p)
await app.listen(port, '127.0.0.1')
console.log(`Servidor de edición en http://127.0.0.1:${port} · proveedor ${p.name}${p.model ? ` · ${p.model} · con costo por edición` : ' · sin costo'}`)
