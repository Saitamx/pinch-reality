# Manual

Todo el detalle de la aplicación, que por dentro aún se llama Reality Editor. La presentación está en el [README](../README.es.md).

Estudio local para grabar el Reel «La planta del futuro»: enmarcas un objeto con los dedos, guiñas, se despega de la imagen, se transforma y vuelve a su sitio. Todo el video sale de un solo lienzo vertical.

## Arranque

Requiere Node 20.19 o posterior y Chrome. La primera vez descarga unos 42 MB de modelos.

```powershell
npm install
```

```powershell
npm run dev:all
```

Abre <http://localhost:5317>. La página parte en Demo, sin pedir cámara. `dev:all` enciende también el servidor de ediciones en `127.0.0.1:5318`; para grabar en Creator basta `npm run dev`.

Versión compilada: `npm run build` y luego `npm start`, en la misma dirección. Cierra la aplicación antes de compilar: Windows bloquea los modelos mientras están en uso.

## Los cuatro modos

| Modo | Para qué sirve | Red |
|---|---|---|
| Demo | Ensayar el guion sin cámara. Persona, planta y manos son dibujos y el video lleva la marca SIM. Incluye una escena con tres objetos. | Ninguna |
| Creator | Grabar con cámara o clip y variantes preparadas. | Ninguna |
| Live | Igual que Creator, con opción de edición remota. | Solo si la eliges |
| Cinematic | Procesar un archivo de video por marca de tiempo y exportarlo. | Ninguna |

## Controles

| Tecla | Acción |
|---|---|
| Espacio | Capturar lo enmarcado, o aceptar el recorte |
| 1 · 2 · 3 | Cyberpunk · Cristal · Biomecánico |
| Intro | Fijar en su sitio |
| N | Otro objeto, conservando los fijados |
| Supr | Borrar el objeto activo |
| Ctrl Z | Deshacer en el objeto activo |
| Esc | Cancelar el paso actual |
| X | Repetir la escena sin borrar la biblioteca |
| V | Grabar o detener, con cuenta de tres segundos |
| E | Siguiente efecto dentro del marco de los dedos |
| C · G · H | Cámara · guías · ocultar controles |

Con las manos: índices y pulgares forman el marco, dejar el cuadro quieto confirma con una cuenta 3, 2, 1 (o un guiño, si lo eliges), una pinza mueve y dos pinzas escalan y giran. Con ratón: arrastra un rectángulo, mueve la copia y usa la rueda para escalar (con Mayús, girar). Si el guiño no te acomoda, elige asentir o abrir la boca en «Confirmar con».

**Tomar un recorte con la mano.** Aparece justo donde lo capturaste, encima del original. Pon una mano sobre él: el contorno celeste avisa que está al alcance. Junta índice y pulgar, o cierra la mano, y el contorno pasa a verde: ya lo tienes. Muévelo y separa los dedos para soltarlo; se queda ahí y puedes volver a tomarlo cuando quieras. Para enmarcar otro objeto, retira ambas manos un momento y vuelve con ellas abiertas. Un puño fuera de los recortes borra el activo.

## Efectos en las manos

En Creator y Live, el marco de tus dedos transforma en vivo lo que encierra, también tu cara. Hay 19 filtros en el panel izquierdo; la tecla E pasa al siguiente. Si estiras además el medio, el anular o el meñique de ambas manos aparece otra banda, con el filtro que sigue en la lista. «Otro filtro al volver las manos» cambia el filtro cada vez que las retiras y regresas.

**Capa de invisibilidad.** Deja la cámara fija y pulsa «Invisible». Sal de la escena: cuando la cámara ya no te ve, cuenta 3, 2, 1 con un aviso sonoro y guarda el fondo vacío. Si vuelves antes, la cuenta parte de nuevo. Al terminar suena un aviso más agudo; vuelve y haz el cuadro: lo que encierres muestra lo que hay detrás. La luz se corrige sola. Si mueves la cámara, usa «Capturar fondo otra vez». El fondo queda solo en memoria.

Las esquinas siguen tus yemas en cualquier giro. Si giras las manos en sentidos opuestos, los lados se cruzan y el filtro queda en ambas partes. Para capturar un objeto hay que volver a un cuadro sin cruces.

Inclina levemente la cabeza hacia tu derecha para el filtro siguiente y hacia tu izquierda para el anterior. Cada cuadro nuevo parte con Cyberpunk; lo que elijas en el panel se mantiene hasta recargar. Al recargar se quitan también las prendas y el ambiente.

**Ventanas de video:** cada cuadro quieto abre un video con la forma exacta de tus dedos y lo deja fijo. Se mueven con una pinza y se sueltan abriendo un poco los dedos. Para borrar una ventana o un recorte, sácalo por un borde y suéltalo; Ctrl Z lo recupera y «Limpiar pantalla» quita todo. Los seis clips de `public/anio` son de Wikimedia Commons: al publicar hay que nombrar a sus autores (`public/anio/CREDITOS.md`), y las licencias BY-SA piden compartir el resultado con la misma licencia. También puedes agregar los tuyos.

**Vestuario:** activa «Cambiar con los índices», toca con ambas yemas los ojos, la frente, el cuello, el pecho o el pantalón y espera un instante. El primer toque en cada zona pone el diseño Cyberpunk, cada toque pasa al siguiente y el último lo quita. Son modelos 3D con telas y metales que reflejan la imagen de tu cámara y siguen el rostro: van encima de lo que llevas y no borran tu ropa. En torso y pantalón cambia el color y la tela de tu propia ropa y conserva sus arrugas: no la convierte en otra prenda. Los estampados, cordones y cierres se cubren; pliegues muy marcados y bolsillos pueden notarse. El pantalón necesita que salgas de cuerpo entero. Puedes alejarte, moverte de lado y girar: de perfil y de espaldas la ropa y el jockey se guían por tu silueta, con menos precisión que de frente, y las gafas se ocultan. Salen en la grabación, pero los recortes usan la imagen original, sin accesorios. Los modelos ajenos y sus autores están en `public/vestuario/CREDITOS.md`; las gafas «De sol» piden nombrar a su autor al publicar.

**Ambiente:** difumina el fondo y le pone luces en movimiento (Neón, Lluvia cyber, Luces doradas o Aurora). La silueta se estima con el rostro y las manos, así que el borde es una transición suave y no un recorte exacto. Las capturas usan la imagen original, sin ambiente.

**Formato:** Creator y Live graban en 9:16 o 16:9. Cambiarlo recarga la página. Demo y Cinematic son verticales.

El filtro se graba en la toma y desaparece al capturar, para dejar limpio el objeto. El recorte siempre usa la imagen original.

El panel «Toma» muestra si se ven tus manos, tu rostro y el marco, y cuánto se cierra cada ojo. Si guiñas y no captura, ahí se ve qué falta.

## Primera grabación

1. Conecta el cargador y cierra otras aplicaciones que usen la cámara. Con poca batería Chrome baja a 30 cuadros por segundo.
2. En **Creator**, inicia la cámara. Deja la planta a un lado, a la altura del pecho, con luz pareja y el fondo separado de tu ropa.
3. Pulsa **Calibrar rostro** y mira al frente dos segundos.
4. Para que el objeto desaparezca de su sitio al levantarlo, retira la planta, pulsa **Fondo limpio**, devuélvela y pulsa **Objeto presente**. No muevas la cámara después. Sin este paso, trabaja en modo Copiar.
5. Enmarca la planta, sostén el marco medio segundo y guiña, corto o sostenido. La captura sale al instante con la forma del cuadro; «Forma de la captura: Silueta» separa el objeto, pero tarda varios segundos y frena el video.
6. Revisa el recorte sobre el damero. Corrige con Punto + y Punto −, o con el pincel, y pulsa **Registrar recorte actual**.
7. Con el objeto activo, **Importar PNG** agrega tu variante preparada. Ajusta tamaño, base y giro. Sin variante se usa un efecto gráfico local, rotulado así en el inspector.
8. Pulsa **Guardar**, luego **V**, y repite el gesto. Graba al menos tres tomas: una estable, una con movimiento amplio y otra con una pausa antes del barrido.
9. Descarga cada toma. El navegador avisa si cierras con tomas sin guardar.

## Edición real con OpenAI

El servidor parte con un simulador gratuito. Para una edición real copia `.env.example` como `.env`, pon tu clave, cambia `EDIT_PROVIDER=openai` y reinicia el servidor. En **Live**, elige «Edición remota» y pulsa **Autorizar una edición**: cada autorización envía un recorte y puede tener costo. No hay reintentos automáticos. El servidor solo atiende páginas abiertas en este equipo; no lo publiques sin agregar autenticación y cuotas.

La voz real necesita además `VOICE_PROVIDER=openai` y cobra mientras está encendida. El campo «Escribe una palabra» prueba los mismos comandos sin costo.

## Cinematic

Abre el archivo original y pulsa **Detectar gestos**, o dibuja un marco sobre el video. Arrastra los marcadores, o muévelos con las flechas (Mayús avanza diez cuadros). Cambiar marcador, estilo o textura no repite la detección. **Exportar** procesa cada cuadro y conserva el audio original. Si marcas «Sonido», el diseño sonoro lo reemplaza.

## Si algo falla

| Se ve esto | Qué hacer |
|---|---|
| «Falta el modelo…» | `npm run setup` con internet. Demo funciona igual. |
| La cámara no abre | Revisa el permiso en el candado de la barra y cierra Zoom, Teams u OBS. |
| El punto no coincide con la yema | Revisa Giro y Espejo. |
| La planta queda duplicada | Usa Fondo limpio y modo Extraer. |
| Halo o fondo dentro del recorte | Punto − sobre el fondo. Funciona mejor con contraste entre objeto y pared. |
| Va lento | Baja a 720 × 1280 y conecta el cargador. `?vision=gpu` prueba la detección en la gráfica. |
| Puerto ocupado | La web usa 5317 y el servidor 5318 (`API_PORT`; ajusta también `vite.config.ts`). |

## Pruebas

```powershell
npm test
```

```powershell
npm run test:e2e
```

Las pruebas de navegador usan Chrome y necesitan `ffmpeg` y `ffprobe`. Mediciones: `node scripts/medir.mjs` y `node scripts/latencia.mjs`. Resultados en [STATUS.md](../STATUS.md); procedencia y licencias en [docs/REFERENCES.md](REFERENCES.md).
