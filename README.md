# Turnos & Avisos Bot (PWA + Cloudflare Worker)

Aplicación web progresiva (**PWA**) alojada en **GitHub Pages** y respaldada por un **Cloudflare Worker** con almacenamiento en **Workers KV (`TURNOS_KV`)**, enfocada en la gestión de turnos y avisos automáticos por **Telegram** en zona horaria `Europe/Madrid`.

## Instalación rápida

### 1. Instalar la PWA en el móvil (iPhone / Android)
1. Abre la URL de la aplicación en **GitHub Pages** desde Safari (iPhone) o Chrome (Android).
2. Desbloquea con tu clave (`SYNC_SECRET`) y verifica la conexión con el Worker.
3. En **Safari (iPhone)**, pulsa **Compartir** y selecciona **Añadir a pantalla de inicio** (en Chrome/Android, usa **Añadir a pantalla de inicio** o **Instalar aplicación**).
4. Abre el acceso directo desde la pantalla de inicio para usarla como aplicación independiente.

### 2. Desplegar el Cloudflare Worker y `TURNOS_KV`
1. Crea un espacio de nombres en **Workers KV** y vincúlalo en el Worker como `TURNOS_KV`.
2. Configura en **Runtime variables and secrets** los secretos `TELEGRAM_BOT_TOKEN` y `SYNC_SECRET`.
3. Publica `worker/worker.js` y activa el disparador programado (**Trigger events / Cron Trigger**) cada 5 minutos: `*/5 * * * *`.
4. Sincroniza desde la pestaña **2. Avisos Telegram** pulsando **Guardar y Sincronizar con el Bot**.

---

## Novedades de la versión v1.3.3 / v1.3.4

* **Enfoque en los turnos y avisos:** Gestión directa de turnos, edición y cambios entre turnos con actualización automática en `TURNOS_KV` sin necesidad de importar archivos cada vez.
* **Reglas flexibles sobre eventos de calendario:** Avisos por **fecha y hora exactas**, **X días antes a hora fija** o **minutos antes del inicio**, con filtro por franja o **turnos destacados**, `Chat ID1` / `Chat ID2` y `{turno}` en MAYÚSCULAS.
* **Formato compatible con Telegram:** Soporte para etiquetas HTML básicas (`<b>`, `<i>`, `<u>`, `<s>`, `<code>`), viñetas, emojis y plantillas rápidas.

## Estructura del proyecto

* `index.html`: Interfaz de la PWA dividida en pestañas de calendarios, avisos de Telegram y actualización de cuadrante.
* `styles.css`: Estilos de la aplicación, rejilla de sincronización, modal de edición/cambio y vista previa.
* `data.js`: Datos base de turnos y matrices de ciclos.
* `app.js`: Lógica de estado, edición/intercambio de turnos, exportación `.ics` / Google Calendar y sincronización con el Worker.
* `worker/worker.js`: Endpoints `/api/health`, `/api/verify`, `/api/config`, `/api/sync` y disparador `scheduled` (`*/5 * * * *`).
* `worker/wrangler.toml`: Configuración del Worker y disparador cron.
