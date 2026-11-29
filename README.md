# Turnos & Avisos Bot (PWA + Cloudflare Worker)

Aplicación web progresiva (**PWA**) alojada en **GitHub Pages** y respaldada por un **Cloudflare Worker** con almacenamiento en **Workers KV (`TURNOS_KV`)**, diseñada para gestionar cuadrantes de turnos, generar o sincronizar 5 calendarios con **Google Calendar** / archivos `.ics` y programar avisos automáticos por **Telegram** en zona horaria `Europe/Madrid`.

## Características principales

* **Sincronización multi-dispositivo (`TURNOS_KV`):** Guarda y recupera turnos, reglas activas, `SYNC_SECRET` y hasta 2 `Chat ID` de Telegram entre dispositivos.
* **Ordenación y control de turnos pasados:** Muestra los próximos turnos primero, destaca el siguiente turno y permite atenuar, ocultar o restaurar los turnos ya pasados.
* **Reglas editables y plantillas visuales:** Permite añadir, editar o eliminar reglas de aviso (`día anterior a hora fija`, `mismo día a hora fija` o `minutos antes del inicio`), aplicar plantillas visuales con formato HTML (`<b>...</b>`) y saltos de línea, y previsualizar el mensaje antes de sincronizar.
* **Motor programado (`Cron Trigger` cada 5 minutos):** El Worker evalúa las reglas activas en `Europe/Madrid` con la expresión `*/5 * * * *` y evita duplicados mediante claves de deduplicación en `TURNOS_KV`.
* **5 calendarios y exportación `.ics`:** Genera y sincroniza calendarios separados para turno de mañana, tarde, partido, horario exacto y equipo.

## Estructura del proyecto

* `index.html`: Interfaz principal de la PWA dividida en pestañas (**1. Google Calendar (5 Cal.)**, **2. Avisos Telegram** y **3. Actualizar Cuadrante**).
* `styles.css`: Estilos de la interfaz, estados de turnos pasados/siguientes y vista previa de mensajes.
* `data.js`: Datos base de cuadrante (`SEED_SHIFTS`) y matrices de rotación de ciclos.
* `app.js`: Lógica de estado local, sincronización con la nube, edición de reglas, generación `.ics` e integración OAuth con Google Calendar.
* `worker/worker.js`: Endpoints `/api/health`, `/api/verify`, `/api/config`, `/api/sync` y disparador programado `scheduled` hacia la API de Telegram.
* `worker/wrangler.toml`: Configuración del Worker y disparador cron `*/5 * * * *`.

## Configuración en Cloudflare

1. **Secrets (`Runtime variables and secrets`):**
   * `TELEGRAM_BOT_TOKEN`: Token del bot de Telegram generado con `@BotFather`.
   * `SYNC_SECRET`: Clave de acceso compartida entre la PWA y el Worker.
2. **Bindings:**
   * `TURNOS_KV`: Espacio de nombres Workers KV vinculado como `TURNOS_KV`.
3. **Trigger events:**
   * Configurar el *Cron Trigger* `*/5 * * * *` para ejecutar la comprobación automática cada 5 minutos.
4. **Despliegue:**
   * Publicar el código actualizado de `worker/worker.js` en el Worker y comprobar que el despliegue quede en estado **Ready**.

## Uso rápido en la PWA

1. Abre la aplicación con conexión activa y desbloquea con tu `SYNC_SECRET`.
2. En **2. Avisos Telegram**, configura o edita tus reglas, revisa la vista previa y pulsa **Guardar y Sincronizar con el Bot**.
3. Usa **Enviar mensaje de prueba ahora** para verificar la entrega inmediata o espera al ciclo de 5 minutos del reloj programado.
