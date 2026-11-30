# Turnos & Avisos Bot (PWA + Cloudflare Worker)

Aplicación web progresiva (**PWA**) alojada en **GitHub Pages** y respaldada por un **Cloudflare Worker** con almacenamiento en **Workers KV (`TURNOS_KV`)**, para gestionar turnos, exportar o sincronizar 5 calendarios con **Google Calendar** / archivos `.ics` y programar avisos automáticos por **Telegram** sobre los eventos del calendario en zona horaria `Europe/Madrid`.

## Novedades de la versión v1.3.1

* **Sincronización con Cloudflare Worker arriba y más espacio para la URL:** La URL del Worker dispone de mayor anchura en el formulario y se omite la coletilla `- pruebas/copia` en `Chat ID2`.
* **Selección de trabajadora o trabajadoras:** Permite trabajar con la trabajadora o trabajadoras presentes en los datos sin añadir nombres externos.
* **Reglas flexibles sobre eventos de calendario:** Soporta **fecha y hora exactas**, **X días antes a hora fija** y **minutos antes del inicio**, filtrando por franja (`MAÑANA` / `TARDE`) o por **turnos destacados**, mostrando **Chat ID1** / **Chat ID2** y enviando `{turno}` en MAYÚSCULAS.
* **Variables, formato y plantillas separadas:** Barras independientes para insertar/copiar variables, aplicar formato HTML compatible con Telegram (`<b>`, `<i>`, `<u>`, `<s>`, `<code>`, viñetas y emojis), elegir plantillas rápidas y cambiar el estilo de burbuja en la vista previa.

## Estructura del proyecto

* `index.html`: Interfaz de la PWA con las pestañas de calendarios, avisos de Telegram y actualización de cuadrante.
* `styles.css`: Estilos de la aplicación, rejilla de sincronización y estilos de burbuja.
* `data.js`: Datos base de turnos y matrices de ciclos.
* `app.js`: Controlador de estado, calendarios `.ics`/Google Calendar, reglas y sincronización con el Worker.
* `worker/worker.js`: Endpoints `/api/health`, `/api/verify`, `/api/config`, `/api/sync` y disparador programado `scheduled` (`*/5 * * * *`).
* `worker/wrangler.toml`: Configuración del Worker y disparador cron cada 5 minutos.

## Configuración en Cloudflare

1. **Secrets (`Runtime variables and secrets`):** `TELEGRAM_BOT_TOKEN` y `SYNC_SECRET`.
2. **Bindings:** `TURNOS_KV` vinculado al espacio de nombres KV correspondiente.
3. **Trigger events:** Disparador cron `*/5 * * * *` activo en el Worker.
