// v1.1.0 - Cloudflare Worker: Protected Scheduled Telegram Shift Reminders (Europe/Madrid)
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization"
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...CORS_HEADERS }
  });
}

function isAuthorized(request, env) {
  if (!env.SYNC_SECRET) return true;
  const auth = request.headers.get("Authorization") || "";
  return auth === `Bearer ${env.SYNC_SECRET}`;
}

function getMadridParts(dateObj = new Date()) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  });
  const parts = {};
  fmt.formatToParts(dateObj).forEach(p => { parts[p.type] = p.value; });
  return {
    isoDate: `${parts.year}-${parts.month}-${parts.day}`,
    hhmm: `${parts.hour}:${parts.minute}`,
    minutesOfDay: Number(parts.hour) * 60 + Number(parts.minute)
  };
}

function addDaysIso(isoDate, days) {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function formatMessage(template, shift, cuandoLabel) {
  const [y, m, d] = shift.fecha.split("-");
  const fechaEs = `${d}/${m}/${y}`;
  return template
    .replaceAll("{cuando}", cuandoLabel)
    .replaceAll("{turno}", shift.turno.toLowerCase())
    .replaceAll("{inicio}", shift.hora_inicio)
    .replaceAll("{fin}", shift.hora_fin)
    .replaceAll("{trabajadora}", shift.trabajadora)
    .replaceAll("{fecha}", fechaEs);
}

async function sendTelegram(botToken, chatId, text) {
  const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text })
  });
  return res.json();
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: CORS_HEADERS });
    }

    const url = new URL(request.url);

    if (url.pathname === "/api/verify" && request.method === "POST") {
      if (!isAuthorized(request, env)) {
        return jsonResponse({ error: "No autorizado" }, 401);
      }
      return jsonResponse({ ok: true });
    }

    if (url.pathname === "/api/sync" && request.method === "POST") {
      if (!isAuthorized(request, env)) {
        return jsonResponse({ error: "No autorizado (SYNC_SECRET incorrecto)" }, 401);
      }

      const body = await request.json();
      if (!body.chatId || !Array.isArray(body.shifts)) {
        return jsonResponse({ error: "Faltan datos obligatorios (chatId o shifts)" }, 400);
      }

      if (body.action === "test") {
        const tgRes = await sendTelegram(
          env.TELEGRAM_BOT_TOKEN,
          body.chatId,
          "✅ Conexión verificada con TurnosBot v1.1.0. Aquí recibirás tus recordatorios."
        );
        if (!tgRes.ok) return jsonResponse({ error: tgRes.description || "Error Telegram" }, 502);
        return jsonResponse({ ok: true, sent: true });
      }

      await env.TURNOS_KV.put("schedule_config", JSON.stringify({
        chatId: body.chatId,
        workerName: body.workerName || "ADYNA",
        rules: body.rules || [],
        shifts: body.shifts,
        updatedAt: new Date().toISOString()
      }));

      return jsonResponse({ ok: true, count: body.shifts.length });
    }

    return jsonResponse({ error: "Ruta no encontrada" }, 404);
  },

  async scheduled(event, env, ctx) {
    const raw = await env.TURNOS_KV.get("schedule_config");
    if (!raw) return;

    const cfg = JSON.parse(raw);
    const now = getMadridParts(new Date());
    const tomorrowIso = addDaysIso(now.isoDate, 1);

    for (const rule of cfg.rules) {
      if (!rule.enabled) continue;

      if (rule.type === "day_before" && rule.fixedTime) {
        const [rh, rm] = rule.fixedTime.split(":").map(Number);
        const targetMins = rh * 60 + rm;
        if (now.minutesOfDay >= targetMins && now.minutesOfDay < targetMins + 5) {
          const tomorrowShifts = cfg.shifts.filter(s => s.fecha === tomorrowIso);
          for (const sh of tomorrowShifts) {
            const sentKey = `sent:${sh.id}:${rule.id}:${now.isoDate}`;
            if (await env.TURNOS_KV.get(sentKey)) continue;

            const msg = formatMessage(rule.template, sh, "Mañana");
            await sendTelegram(env.TELEGRAM_BOT_TOKEN, cfg.chatId, msg);
            await env.TURNOS_KV.put(sentKey, "1", { expirationTtl: 172800 });
          }
        }
      }

      if (rule.type === "same_day" && rule.fixedTime) {
        const [rh, rm] = rule.fixedTime.split(":").map(Number);
        const targetMins = rh * 60 + rm;
        if (now.minutesOfDay >= targetMins && now.minutesOfDay < targetMins + 5) {
          const todayShifts = cfg.shifts.filter(s => s.fecha === now.isoDate);
          for (const sh of todayShifts) {
            const sentKey = `sent:${sh.id}:${rule.id}:${now.isoDate}`;
            if (await env.TURNOS_KV.get(sentKey)) continue;

            const msg = formatMessage(rule.template, sh, "Hoy");
            await sendTelegram(env.TELEGRAM_BOT_TOKEN, cfg.chatId, msg);
            await env.TURNOS_KV.put(sentKey, "1", { expirationTtl: 172800 });
          }
        }
      }

      if (rule.type === "minutes_before") {
        const todayShifts = cfg.shifts.filter(s => s.fecha === now.isoDate);
        for (const sh of todayShifts) {
          const [shH, shM] = sh.hora_inicio.split(":").map(Number);
          const triggerMins = shH * 60 + shM - Number(rule.minutesBefore || 30);
          if (now.minutesOfDay >= triggerMins && now.minutesOfDay < triggerMins + 5) {
            const sentKey = `sent:${sh.id}:${rule.id}:${now.isoDate}`;
            if (await env.TURNOS_KV.get(sentKey)) continue;

            const msg = formatMessage(rule.template, sh, "Hoy");
            await sendTelegram(env.TELEGRAM_BOT_TOKEN, cfg.chatId, msg);
            await env.TURNOS_KV.put(sentKey, "1", { expirationTtl: 172800 });
          }
        }
      }
    }
  }
};
