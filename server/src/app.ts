import 'reflect-metadata'
import { ArgumentsHost, Body, Catch, Controller, Delete, ExceptionFilter, Get, Header, HttpCode, HttpException, Inject, Module, Param, Post, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { FileInterceptor } from '@nestjs/platform-express'
import type { NextFunction, Request, Response } from 'express'
import { EditError, Edits, type EditInput } from './edits.ts'
import { BadImage, MAX_BYTES } from './image.ts'
import type { EditProvider } from './providers.ts'
import { Voice } from './voice.ts'

@Controller('api')
class Api {
  constructor(@Inject(Edits) private edits: Edits, @Inject(Voice) private voice: Voice) {}
  @Get('health') health() { const p = this.edits.provider; return { provider: p.name, model: p.model, paid: p.paid, voice: this.voice.ready } }
  @Post('edits') @HttpCode(202) @UseInterceptors(FileInterceptor('image', { limits: { fileSize: MAX_BYTES, files: 1, fields: 8, fieldSize: 200 } }))
  create(@Body() b: EditInput, @UploadedFile() f?: Express.Multer.File) { return this.edits.create({ ...b, image: f?.buffer }) }
  @Get('edits/:id') get(@Param('id') id: string) { return this.edits.get(id) }
  @Get('edits/:id/result.png') @Header('cache-control', 'no-store') png(@Param('id') id: string) { return new StreamableFile(this.edits.result(id), { type: 'image/png' }) }
  @Delete('edits/:id') cancel(@Param('id') id: string) { return this.edits.cancel(id) }
  @Post('voice/session') @HttpCode(201) @Header('cache-control', 'no-store') session(@Body() b: { confirmPaid?: boolean }) { return this.voice.session(b?.confirmPaid === true) }
}
@Catch()
class Errors implements ExceptionFilter {
  catch(e: unknown, h: ArgumentsHost) {
    const r = h.switchToHttp().getResponse<Response>(), [code, message] = e instanceof EditError ? [e.code, e.message] : e instanceof BadImage ? [422, e.message] : e instanceof HttpException ? [e.getStatus(), e.getStatus() === 413 ? 'El recorte supera 12 MB.' : e.message] : [500, 'Error interno del servidor.']
    if (code === 500) console.error('[api]', e instanceof Error ? e.message : 'error'); r.status(code).json({ message })
  }
}
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/
/** El servidor puede gastar créditos: solo atiende páginas abiertas en este equipo. */
export function onlyLocal(q: Request, r: Response, next: NextFunction) {
  const o = q.headers.origin; let ok = LOCAL.test(q.headers.host ?? ''); if (o) try { ok &&= LOCAL.test(new URL(o).host) } catch { ok = false }
  if (ok) next(); else r.status(403).json({ message: 'Origen no permitido.' })
}
export async function createApp(provider: EditProvider, voice = new Voice(process.env)) {
  @Module({ controllers: [Api], providers: [{ provide: Edits, useValue: new Edits(provider) }, { provide: Voice, useValue: voice }] }) class Root {}
  const app = await NestFactory.create(Root, { logger: ['error', 'warn'] }); app.use(onlyLocal); app.useGlobalFilters(new Errors()); app.enableShutdownHooks(); return app
}
