# Turnos & Avisos Bot (PWA + Cloudflare Worker)

Aplicación web progresiva (**PWA**) alojada en **GitHub Pages** y respaldada por un **Cloudflare Worker** con almacenamiento en **Workers KV (`TURNOS_KV`)**, para gestionar eventos de calendario, exportar o sincronizar 5 calendarios con **Google Calendar** / archivos `.ics` y programar avisos automáticos por **Telegram** sobre los eventos del calendario en zona horaria `Europe/Madrid`.

## Novedades de la versión v1.3.0

* **Sincronización con Cloudflare Worker arriba:** En la pestaña de avisos de Telegram, la configuración de `TURNOS_KV` y los `Chat ID1` / `Chat ID2` se sitúan al principio para mantener la conexión base clara.
* **Avisos sobre eventos del calendario:** Las reglas evalúan los eventos seleccionados y permiten disparar por **fecha y hora exactas**, **X días antes a hora fija** o **minutos antes del inicio**, filtrando por franja (`MAÑANA` / `TARDE`) o por **eventos destacados**.
* **Destinatarios y `{turno}` en MAYÚSCULAS:** Cada regla muestra **Chat ID1**, **Chat ID2** o **Chat ID1 y Chat ID2** (sin exponer los números en la tarjeta) y envía `{turno}` en MAYÚSCULAS.
* **Variables y etiquetas clicables:** Barra de variables insertables/copiables y etiquetas compatibles con Telegram (`<b>`, `<i>`, `<u>`, `<s>`, `<code>`, viñetas y emojis), junto con plantillas separadas.

## Estructura del proyecto

* `index.html`: Interfaz de la PWA con las pestañas de calendarios, avisos de Telegram y actualización de cuadrante.
* `styles.css`: Estilos de la aplicación y vista previa de mensaje.
* `data.js`: Datos base de eventos y matrices de ciclos.
* `app.js`: Controlador de estado, calendarios `.ics`/Google Calendar, reglas y sincronización con el Worker.
* `worker/worker.js`: Endpoints `/api/health`, `/api/verify`, `/api/config`, `/api/sync` y disparador programado `scheduled` (`*/5 * * * *`).
* `worker/wrangler.toml`: Configuración del Worker y disparador cron cada 5 minutos.

## Configuración en Cloudflare

1. **Secrets (`Runtime variables and secrets`):** `TELEGRAM_BOT_TOKEN` y `SYNC_SECRET`.
2. **Bindings:** `TURNOS_KV` vinculado al espacio de nombres KV correspondiente.
3. **Trigger events:** Disparador cron `*/5 * * * *` activo en el Worker.
