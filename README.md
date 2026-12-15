# Turnos & Avisos Bot (PWA + Cloudflare Worker)

Aplicación web progresiva (**PWA**) alojada en **GitHub Pages** y respaldada por un **Cloudflare Worker** con almacenamiento en **Workers KV (`TURNOS_KV`)**, enfocada en la gestión de turnos de **ADYNA**, intercambios con compañeras y avisos automáticos por **Telegram** en zona horaria `Europe/Madrid`.

## Instalación rápida

### 1. Instalar la PWA en el móvil (iPhone / Android)
1. Abre la URL de la aplicación en **GitHub Pages** desde Safari (iPhone) o Chrome (Android).
2. Desbloquea con tu clave (`SYNC_SECRET`) para sincronizar los turnos y reglas desde la nube.
3. En **Safari (iPhone)**, pulsa **Compartir** y selecciona **Añadir a pantalla de inicio** (en Chrome/Android, usa **Añadir a pantalla de inicio** o **Instalar aplicación**).
4. Abre el acceso directo desde la pantalla de inicio para usarla como aplicación independiente.

### 2. Desplegar el Cloudflare Worker y `TURNOS_KV`
1. Crea un espacio de nombres en **Workers KV** y vincúlalo en el Worker como `TURNOS_KV`.
2. Configura en **Runtime variables and secrets** los secretos `TELEGRAM_BOT_TOKEN` y `SYNC_SECRET`.
3. Publica `worker/worker.js` y activa el disparador programado (**Trigger events / Cron Trigger**) cada 5 minutos: `*/5 * * * *`.
4. Sincroniza desde la pestaña **2. Avisos Telegram** pulsando **Guardar y Sincronizar con el Bot**.

---

## Novedades de la versión v1.3.6

* **Intercambio directo con los turnos próximos de las compañeras:** Conserva todo el cuadrante en memoria para que, al pulsar **Editar / Cambio** en un turno de **ADYNA**, aparezcan ordenados los turnos próximos de sus compañeras (como los días 17 y 18), transfiriendo el turno elegido a **ADYNA** y actualizando al instante sus 5 calendarios y avisos de Telegram.
* **Avisos centrados en ADYNA:** Tanto los recordatorios automáticos de Telegram como los calendarios activos se generan exclusivamente sobre los turnos vigentes de **ADYNA**, enviando `{turno}` en MAYÚSCULAS.

## Estructura del proyecto

* `index.html`: Interfaz de la PWA con pestañas de turnos/calendarios, avisos de Telegram y actualización de cuadrante.
* `styles.css`: Estilos de la aplicación, rejilla de sincronización, modal de edición/intercambio y vista previa.
* `data.js`: Cuadrante base completo y matrices de ciclos.
* `app.js`: Controlador de estado, intercambio con compañeras, exportación `.ics` / Google Calendar y sincronización con el Worker.
* `worker/worker.js`: Endpoints `/api/health`, `/api/verify`, `/api/config`, `/api/sync` y disparador `scheduled` (`*/5 * * * *`).
* `worker/wrangler.toml`: Configuración del Worker y disparador cron.
