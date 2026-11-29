# Turnos & Avisos Bot v1.1.0 (Google Calendar API + 5x iCal + Telegram Worker + PIN Lock)

Aplicación web instalable en **Android** e **iPhone** (PWA) para inyectar turnos directamente en **5 calendarios de Google** (vía OAuth 2.0 o archivos `.ics`) y programar recordatorios automáticos por **Telegram** (100 % gratuito).

## Estructura del Proyecto
- `index.html`, `styles.css`, `app.js`, `data.js`, `manifest.json`, `icon.svg`: Web App protegida con pantalla de bloqueo por clave (`SYNC_SECRET`) lista para **GitHub Pages**.
- `worker/worker.js` y `worker/wrangler.toml`: Motor programado (Cron cada 5 minutos en zona horaria `Europe/Madrid`) con verificación `/api/verify` y sincronización `/api/sync`.
- `.github/workflows/deploy.yml`: Despliegue automático a GitHub Pages.
