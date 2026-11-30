// v1.2.9 - Cloudflare Worker - Turnos & Avisos Bot (Multi-Trabajadora + HTML Telegram + Cron 5 min)

const MADRID_TZ = "Europe/Madrid";

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      ...extraHeaders
    }
  });
}

function isAuthorized(request, env) {
  if (!env.SYNC_SECRET) return true;
  const auth = request.headers.get("Authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : auth.trim();
  return token === env.SYNC_SECRET;
}

function getMadridParts(date = new Date()) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: MADRID_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  });
  const map = {};
  for (const part of fmt.formatToParts(date)) {
    map[part.type] = part.value;
  }
  const isoDate = `${map.year}-${map.month}-${map.day}`;
  const minutesOfDay = Number(map.hour) * 60 + Number(map.minute);
  return { isoDate, minutesOfDay };
}

function addDaysIso(isoDate, deltaDays) {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function parseHhMmToMinutes(hhmm) {
  if (!hhmm || !/^\d{1,2}:\d{2}$/.test(hhmm)) return null;
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function formatDateEs(isoDate) {
  const [y, m, d] = isoDate.split("-");
  return `${d}/${m}/${y}`;
}

function escapeHtml(text) {
  return String(text || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function formatToTelegramHtml(rawText) {
  const allowedTags = ["b", "i", "u", "s", "code"];
  let processed = String(rawText || "")
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(/\*([^*]+)\*/g, "<b>$1</b>");

  const lines = processed.split(/\r?\n/);
  return lines.map(line => {
    const cleanedLine = line.replace(/[ \t]+/g, " ").trim();
    const tagRegex = new RegExp(`(<\\/?(?:${allowedTags.join("|")})>)`, "gi");
    const parts = cleanedLine.split(tagRegex);
    return parts.map(part => {
      const lower = part.toLowerCase();
      if (allowedTags.some(t => lower === `<${t}>` || lower === `</${t}>`)) {
        return lower;
      }
      return escapeHtml(part);
    }).join("");
  }).join("\n").trim();
}

function buildMessageText(template, shift, cuandoLabel, includeDateDetail) {
  const fechaEs = shift.fecha_es || formatDateEs(shift.fecha);
  const diaLower = (shift.dia_semana || "").toLowerCase();
  const fechaDetalle = includeDateDetail ? `${diaLower} ${fechaEs}`.trim() : "";
  const turnoUpper = String(shift.turno || "").toUpperCase();
  const trabajadoraUpper = String(shift.trabajadora || "").toUpperCase();

  const raw = template || "🗓️ <b>Recordatorio de turno</b>\n• <b>Cuándo:</b> {cuando} {fecha_detalle}\n• <b>Turno:</b> {turno}\n• <b>Horario:</b> {inicio} - {fin}";
  const filled = raw
    .replaceAll("{cuando}", cuandoLabel)
    .replaceAll("{fecha_detalle}", fechaDetalle)
    .replaceAll("{turno}", turnoUpper)
    .replaceAll("{inicio}", shift.hora_inicio || "")
    .replaceAll("{fin}", shift.hora_fin || "")
    .replaceAll("{trabajadora}", trabajadoraUpper)
    .replaceAll("{fecha}", fechaEs);

  return formatToTelegramHtml(filled);
}

async function sendTelegramMessage(botToken, chatId, htmlText) {
  const url = `https://api.telegram.org/bot${botToken}/sendMessage`;

  let res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: String(chatId),
      text: htmlText,
      parse_mode: "HTML"
    })
  });

  if (!res.ok) {
    const plainText = htmlText.replace(/<[^>]+>/g, "");
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: String(chatId),
        text: plainText
      })
    });
  }

  const bodyText = await res.text();
  if (!res.ok) {
    throw new Error(`Telegram API ${res.status}: ${bodyText}`);
  }
}

function getAllConfiguredChatIds(cfg) {
  const chat1 = String(cfg?.chatId || (Array.isArray(cfg?.chatIds) ? cfg.chatIds[0] : "") || "").trim();
  const chat2 = String(cfg?.chatId2 || (Array.isArray(cfg?.chatIds) ? cfg.chatIds[1] : "") || "").trim();
  return { chat1, chat2 };
}

function getChatIdsForTarget(cfg, targetChats = "both") {
  const { chat1, chat2 } = getAllConfiguredChatIds(cfg);
  const selected = [];
  const mode = targetChats || "both";

  if (mode === "chat1") {
    if (chat1) selected.push(chat1);
    else if (chat2) selected.push(chat2);
  } else if (mode === "chat2") {
    if (chat2) selected.push(chat2);
    else if (chat1) selected.push(chat1);
  } else {
    if (chat1) selected.push(chat1);
    if (chat2 && !selected.includes(chat2)) selected.push(chat2);
  }

  return selected;
}

function shiftMatchesRuleFilter(rule, shift, cfg) {
  const workers = Array.isArray(rule?.workers) && rule.workers.length > 0
    ? rule.workers.map(w => String(w).toUpperCase())
    : (Array.isArray(cfg?.selectedWorkers) && cfg.selectedWorkers.length > 0
      ? cfg.selectedWorkers.map(w => String(w).toUpperCase())
      : []);

  if (workers.length > 0 && !workers.includes("ALL")) {
    if (!workers.includes(String(shift?.trabajadora || "").toUpperCase())) {
      return false;
    }
  }

  const filterMode = rule?.shiftFilter || "all";
  const turnoUpper = String(shift?.turno || "").toUpperCase();
  if (filterMode === "morning") return turnoUpper.includes("MAÑ");
  if (filterMode === "afternoon") return turnoUpper.includes("TAR");
  if (filterMode === "highlighted") {
    const ruleIds = Array.isArray(rule?.highlightedShiftIds) ? rule.highlightedShiftIds : [];
    const globalIds = Array.isArray(cfg?.highlightedShiftIds) ? cfg.highlightedShiftIds : [];
    const allowed = ruleIds.length > 0 ? ruleIds : globalIds;
    return allowed.includes(shift.id);
  }
  return true;
}

async function processScheduledReminders(env) {
  if (!env.TURNOS_KV || !env.TELEGRAM_BOT_TOKEN) return;

  const rawCfg = await env.TURNOS_KV.get("active_config");
  if (!rawCfg) return;

  const cfg = JSON.parse(rawCfg);
  const rules = Array.isArray(cfg.rules) ? cfg.rules.filter(r => r.enabled) : [];
  const shifts = Array.isArray(cfg.shifts) ? cfg.shifts : [];

  if (rules.length === 0 || shifts.length === 0) return;

  const now = getMadridParts(new Date());

  for (const rule of rules) {
    const ruleChatIds = getChatIdsForTarget(cfg, rule.targetChats || "both");
    if (ruleChatIds.length === 0) continue;

    if (rule.type === "exact_datetime") {
      const targetDate = String(rule.exactDate || "").trim();
      const targetMins = parseHhMmToMinutes(rule.fixedTime || "09:00");
      if (!targetDate || targetMins === null || targetDate !== now.isoDate) continue;
      const diff = now.minutesOfDay - targetMins;
      if (diff < 0 || diff >= 5) continue;

      const matchingShifts = shifts.filter(s => shiftMatchesRuleFilter(rule, s, cfg));
      const baseShift = matchingShifts[0] || shifts[0];
      if (!baseShift) continue;

      const msgHtml = buildMessageText(rule.template, baseShift, "Hoy", true);
      for (const chatId of ruleChatIds) {
        const dedupKey = `sent:${chatId}:${rule.id}:${targetDate}:${rule.fixedTime}`;
        const alreadySent = await env.TURNOS_KV.get(dedupKey);
        if (alreadySent) continue;

        await sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, chatId, msgHtml);
        await env.TURNOS_KV.put(dedupKey, new Date().toISOString(), { expirationTtl: 60 * 60 * 48 });
      }
      continue;
    }

    for (const shift of shifts) {
      if (!shift.fecha || !shift.hora_inicio) continue;
      if (!shiftMatchesRuleFilter(rule, shift, cfg)) continue;

      let triggerDateIso = null;
      let triggerMinutes = null;
      let cuandoLabel = "Hoy";
      let includeDateDetail = false;

      if (rule.type === "day_before") {
        triggerDateIso = addDaysIso(shift.fecha, -1);
        triggerMinutes = parseHhMmToMinutes(rule.fixedTime || "20:00");
        cuandoLabel = "Mañana";
        includeDateDetail = true;
      } else if (rule.type === "days_before") {
        const daysBefore = Math.max(1, Number(rule.daysBefore || 1));
        triggerDateIso = addDaysIso(shift.fecha, -daysBefore);
        triggerMinutes = parseHhMmToMinutes(rule.fixedTime || "14:00");
        cuandoLabel = daysBefore === 1 ? "Mañana" : `En ${daysBefore} días`;
        includeDateDetail = true;
      } else if (rule.type === "same_day") {
        triggerDateIso = shift.fecha;
        triggerMinutes = parseHhMmToMinutes(rule.fixedTime || "08:00");
        cuandoLabel = "Hoy";
        includeDateDetail = false;
      } else if (rule.type === "minutes_before") {
        const startMins = parseHhMmToMinutes(shift.hora_inicio);
        const minsBefore = Number(rule.minutesBefore || 30);
        if (startMins !== null) {
          let total = startMins - minsBefore;
          let dayOffset = 0;
          while (total < 0) {
            total += 1440;
            dayOffset -= 1;
          }
          triggerDateIso = addDaysIso(shift.fecha, dayOffset);
          triggerMinutes = total;
          cuandoLabel = "Hoy";
          includeDateDetail = false;
        }
      }

      if (!triggerDateIso || triggerMinutes === null) continue;
      if (triggerDateIso !== now.isoDate) continue;

      const diff = now.minutesOfDay - triggerMinutes;
      if (diff < 0 || diff >= 5) continue;

      const msgHtml = buildMessageText(rule.template, shift, cuandoLabel, includeDateDetail);

      for (const chatId of ruleChatIds) {
        const dedupKey = `sent:${chatId}:${rule.id}:${shift.id}:${triggerDateIso}`;
        const alreadySent = await env.TURNOS_KV.get(dedupKey);
        if (alreadySent) continue;

        await sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, chatId, msgHtml);
        await env.TURNOS_KV.put(dedupKey, new Date().toISOString(), { expirationTtl: 60 * 60 * 48 });
      }
    }
  }
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization"
        }
      });
    }

    const url = new URL(request.url);

    if (url.pathname === "/api/health" && request.method === "GET") {
      return jsonResponse({
        ok: true,
        service: "turnos-telegram-bot",
        version: "1.2.9",
        madridNow: getMadridParts(new Date())
      });
    }

    if (!isAuthorized(request, env)) {
      return jsonResponse({ error: "No autorizado (SYNC_SECRET inválida)" }, 401);
    }

    if (url.pathname === "/api/verify" && request.method === "POST") {
      return jsonResponse({ ok: true, authenticated: true });
    }

    if (url.pathname === "/api/config" && request.method === "GET") {
      if (!env.TURNOS_KV) {
        return jsonResponse({ error: "Falta binding TURNOS_KV en el Worker" }, 500);
      }
      const rawCfg = await env.TURNOS_KV.get("active_config");
      const parsed = rawCfg ? JSON.parse(rawCfg) : null;
      return jsonResponse({ ok: true, config: parsed });
    }

    if (url.pathname === "/api/sync" && request.method === "POST") {
      if (!env.TURNOS_KV) {
        return jsonResponse({ error: "Falta binding TURNOS_KV en el Worker" }, 500);
      }
      if (!env.TELEGRAM_BOT_TOKEN) {
        return jsonResponse({ error: "Falta secret TELEGRAM_BOT_TOKEN en el Worker" }, 500);
      }

      const payload = await request.json();
      const { chat1, chat2 } = getAllConfiguredChatIds(payload);
      const allChats = [chat1, chat2].filter(Boolean);

      if (allChats.length === 0) {
        return jsonResponse({ error: "Falta chatId en la petición" }, 400);
      }

      if (payload.action === "test") {
        const sampleShift = (Array.isArray(payload.shifts) && payload.shifts[0]) || {
          fecha_es: "30/11/2026",
          dia_semana: "Lunes",
          turno: "TARDE",
          hora_inicio: "14:30",
          hora_fin: "22:30",
          trabajadora: payload.workerName || "ADYNA"
        };
        const firstRule = Array.isArray(payload.rules) ? payload.rules[0] : null;
        const firstRuleTpl = firstRule?.template ||
          "🗓️ <b>Recordatorio de turno</b>\n• <b>Cuándo:</b> {cuando} {fecha_detalle}\n• <b>Turno:</b> {turno}\n• <b>Horario:</b> {inicio} - {fin}";
        let sampleCuando = "Mañana";
        let sampleIncludeDetail = true;
        if (firstRule?.type === "days_before") {
          const d = Math.max(1, Number(firstRule.daysBefore || 1));
          sampleCuando = d === 1 ? "Mañana" : `En ${d} días`;
        } else if (firstRule?.type === "same_day" || firstRule?.type === "minutes_before") {
          sampleCuando = "Hoy";
          sampleIncludeDetail = false;
        } else if (firstRule?.type === "exact_datetime") {
          sampleCuando = "Hoy";
          sampleIncludeDetail = true;
        }
        const preview = buildMessageText(firstRuleTpl, sampleShift, sampleCuando, sampleIncludeDetail);
        const testMsg = `✅ <b>Prueba Turnos &amp; Avisos Bot</b>\n\n${preview}`;

        const testTargets = getChatIdsForTarget(
          { chatId: chat1, chatId2: chat2, chatIds: allChats },
          firstRule?.targetChats || "both"
        );

        for (const cid of testTargets) {
          await sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, cid, testMsg);
        }
        return jsonResponse({ ok: true, sentTest: true, chatCount: testTargets.length });
      }

      const toStore = {
        chatId: chat1 || chat2,
        chatId2: chat2 || "",
        chatIds: allChats,
        selectedWorkers: Array.isArray(payload.selectedWorkers) ? payload.selectedWorkers : [payload.workerName || "ADYNA"],
        highlightedShiftIds: Array.isArray(payload.highlightedShiftIds) ? payload.highlightedShiftIds : [],
        workerName: payload.workerName || "ADYNA",
        googleClientId: payload.googleClientId || "",
        timezone: payload.timezone || MADRID_TZ,
        rules: Array.isArray(payload.rules) ? payload.rules : [],
        shifts: Array.isArray(payload.shifts) ? payload.shifts : [],
        updatedAt: new Date().toISOString()
      };

      await env.TURNOS_KV.put("active_config", JSON.stringify(toStore));

      return jsonResponse({
        ok: true,
        storedShifts: toStore.shifts.length,
        storedRules: toStore.rules.length,
        chatCount: allChats.length,
        updatedAt: toStore.updatedAt
      });
    }

    return jsonResponse({ error: "Ruta no encontrada" }, 404);
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(processScheduledReminders(env));
  }
};
