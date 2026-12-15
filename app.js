// v1.3.6 - Turnos & Avisos Bot PWA Controller (AdyNa Alerts + Full Roster Coworker Swap)
const APP_VERSION = "v1.3.6";
const TARGET_WORKER = "ADYNA";

const STORAGE_KEYS = {
  SHIFTS: "turnos_pwa_shifts_v1",
  SELECTED: "turnos_pwa_selected_v1",
  HIGHLIGHTED: "turnos_pwa_highlighted_v1",
  RULES: "turnos_pwa_rules_v1",
  CONFIG: "turnos_pwa_config_v1",
  PIN_HASH: "turnos_pwa_pin_hash_v1",
  SHOW_PAST: "turnos_pwa_show_past_v1"
};

const AVAILABLE_VARIABLES = [
  "{cuando}",
  "{fecha_detalle}",
  "{turno}",
  "{inicio}",
  "{fin}",
  "{fecha}"
];

const DEFAULT_WORKER_URL = "https://turnos-telegram-bot.skyn3td4phn3.workers.dev";

const VISUAL_PRESETS = [
  {
    label: "✨ Tarjeta clara",
    template: "🗓️ <b>Recordatorio de turno (ADYNA)</b>\n• <b>Cuándo:</b> {cuando} {fecha_detalle}\n• <b>Turno:</b> {turno}\n• <b>Horario:</b> {inicio} - {fin}"
  },
  {
    label: "⚡ Aviso rápido",
    template: "⚡ <b>{cuando}</b> · <b>{turno}</b> de <code>{inicio}</code> a <code>{fin}</code>"
  },
  {
    label: "📌 Destacado",
    template: "📌 <b>AVISO DE TURNO</b>\n▸ <b>{cuando}</b> {fecha_detalle}\n▸ <b>Turno:</b> <u>{turno}</u> (<i>{inicio} - {fin}</i>)"
  }
];

const DEFAULT_RULES = [
  {
    id: "rule-1",
    enabled: true,
    type: "days_before",
    exactDate: "",
    daysBefore: 1,
    fixedTime: "14:00",
    minutesBefore: 0,
    shiftFilter: "all",
    highlightedShiftIds: [],
    targetChats: "both",
    repeat: "all_matching",
    template: "🗓️ <b>Recordatorio de turno (ADYNA)</b>\n• <b>Cuándo:</b> {cuando} {fecha_detalle}\n• <b>Turno:</b> {turno}\n• <b>Horario:</b> {inicio} - {fin}"
  },
  {
    id: "rule-2",
    enabled: true,
    type: "days_before",
    exactDate: "",
    daysBefore: 1,
    fixedTime: "20:00",
    minutesBefore: 0,
    shiftFilter: "all",
    highlightedShiftIds: [],
    targetChats: "both",
    repeat: "all_matching",
    template: "📌 <b>AVISO DE TURNO</b>\n▸ <b>{cuando}</b> {fecha_detalle}\n▸ <b>Turno:</b> <u>{turno}</u> (<i>{inicio} - {fin}</i>)"
  },
  {
    id: "rule-3",
    enabled: true,
    type: "minutes_before",
    exactDate: "",
    daysBefore: 0,
    fixedTime: "",
    minutesBefore: 30,
    shiftFilter: "all",
    highlightedShiftIds: [],
    targetChats: "both",
    repeat: "all_matching",
    template: "⚡ <b>{cuando}</b> · <b>{turno}</b> de <code>{inicio}</code> a <code>{fin}</code>"
  }
];

let shifts = [];
let selectedIds = new Set();
let highlightedIds = new Set();
let rules = [];
let editingRuleId = null;
let editingShiftId = null;
let showPastShifts = true;
let config = {
  workerUrl: DEFAULT_WORKER_URL,
  apiSecret: "",
  telegramChatId: "",
  telegramChatId2: "",
  googleClientId: ""
};
let googleAccessToken = null;
let googleCalendarsList = [];

function getAdyNaShifts() {
  return shifts.filter(s => String(s?.trabajadora || "").toUpperCase() === TARGET_WORKER);
}

function getCoworkerShifts() {
  return shifts.filter(s => {
    const w = String(s?.trabajadora || "").trim().toUpperCase();
    return w && w !== TARGET_WORKER;
  });
}

function getWeekdayNameFromIso(isoDate) {
  const norm = normalizeIsoDate(isoDate);
  const m = norm.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return "-";
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"][dt.getUTCDay()] || "-";
}

function safeJsonParse(raw, fallback) {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch (_) {
    return fallback;
  }
}

function normalizeWorkerUrl(rawUrl) {
  const cleaned = String(rawUrl || "").trim().replace(/^\[|\]$/g, "").replace(/\/+$/, "");
  if (!cleaned) return DEFAULT_WORKER_URL;
  if (!/^https?:\/\//i.test(cleaned)) return `https://${cleaned}`;
  return cleaned;
}

function normalizeIsoDate(rawDate) {
  const str = String(rawDate || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const m = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) {
    return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  }
  return str;
}

function formatEsDate(isoDate) {
  const norm = normalizeIsoDate(isoDate);
  const m = norm.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(isoDate || "");
}

async function sha256Hex(str) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
}

function applyVersionLabels() {
  document.querySelectorAll(".ver-tag").forEach(el => {
    el.textContent = APP_VERSION;
  });
  document.title = `Turnos & Avisos Bot · ${APP_VERSION}`;
}

function showLockView(message = "") {
  sessionStorage.removeItem("turnos_unlocked");
  const errEl = document.getElementById("lockError");
  if (errEl) errEl.textContent = message;
  const appShell = document.getElementById("appShell");
  const lockScreen = document.getElementById("lockScreen");
  if (appShell) appShell.classList.add("hidden");
  if (lockScreen) lockScreen.classList.remove("hidden");
}

function showAppView() {
  sessionStorage.setItem("turnos_unlocked", "1");
  const lockScreen = document.getElementById("lockScreen");
  const appShell = document.getElementById("appShell");
  if (lockScreen) lockScreen.classList.add("hidden");
  if (appShell) appShell.classList.remove("hidden");
}

function normalizeRuleItem(r) {
  return {
    ...r,
    exactDate: r?.exactDate || "",
    shiftFilter: r?.shiftFilter || "all",
    highlightedShiftIds: Array.isArray(r?.highlightedShiftIds) ? r.highlightedShiftIds : [],
    targetChats: r?.targetChats || "both"
  };
}

function ensureCoworkersRosterPresent() {
  if (getCoworkerShifts().length > 0) return;
  if (typeof SEED_SHIFTS === "undefined" || !Array.isArray(SEED_SHIFTS)) return;
  const existingIds = new Set(shifts.map(s => s.id));
  SEED_SHIFTS.forEach((s, idx) => {
    const w = String(s?.trabajadora || "").trim().toUpperCase();
    if (w && w !== TARGET_WORKER) {
      const id = s.id || `shift-${idx}`;
      if (!existingIds.has(id)) {
        shifts.push({
          ...s,
          id,
          fecha: normalizeIsoDate(s.fecha),
          fecha_es: s.fecha_es || formatEsDate(s.fecha),
          trabajadora: w
        });
        existingIds.add(id);
      }
    }
  });
}

function applyCloudConfig(cloudCfg) {
  if (!cloudCfg || typeof cloudCfg !== "object") return;
  if (cloudCfg.chatId) {
    config.telegramChatId = String(cloudCfg.chatId);
  }
  if (cloudCfg.chatId2 !== undefined) {
    config.telegramChatId2 = String(cloudCfg.chatId2 || "");
  } else if (Array.isArray(cloudCfg.chatIds) && cloudCfg.chatIds[1]) {
    config.telegramChatId2 = String(cloudCfg.chatIds[1]);
  }
  if (Array.isArray(cloudCfg.highlightedShiftIds)) {
    highlightedIds = new Set(cloudCfg.highlightedShiftIds);
  }
  if (cloudCfg.googleClientId) {
    config.googleClientId = String(cloudCfg.googleClientId);
  }
  if (Array.isArray(cloudCfg.rules) && cloudCfg.rules.length > 0) {
    rules = cloudCfg.rules.map(normalizeRuleItem);
  }
  if (Array.isArray(cloudCfg.shifts) && cloudCfg.shifts.length > 0) {
    const coworkerShifts = getCoworkerShifts();
    const mergedMap = new Map();
    coworkerShifts.forEach(s => mergedMap.set(s.id, s));

    cloudCfg.shifts.forEach((s, idx) => {
      if (s && s.fecha) {
        const w = String(s.trabajadora || TARGET_WORKER).toUpperCase();
        const cleanShift = {
          ...s,
          id: s.id || `cloud-${idx}`,
          fecha: normalizeIsoDate(s.fecha),
          fecha_es: s.fecha_es || formatEsDate(s.fecha),
          trabajadora: w
        };
        mergedMap.set(cleanShift.id, cleanShift);
        if (w === TARGET_WORKER) {
          selectedIds.add(cleanShift.id);
        }
      }
    });
    const nextShifts = Array.from(mergedMap.values()).sort((a, b) =>
      String(a.fecha || "").localeCompare(String(b.fecha || "")) ||
      String(a.hora_inicio || "").localeCompare(String(b.hora_inicio || ""))
    );
    if (nextShifts.length > 0) shifts = nextShifts;
  }
  ensureCoworkersRosterPresent();
  syncInputsFromConfig();
  saveState();
  renderAllViews();
}

async function pullConfigFromCloud(secretOverride = null, urlOverride = null, silent = false) {
  const workerUrlEl = document.getElementById("workerUrl");
  const apiSecretEl = document.getElementById("apiSecret");
  const feedback = document.getElementById("syncFeedback");

  const wUrl = normalizeWorkerUrl(urlOverride || (workerUrlEl ? workerUrlEl.value : "") || config.workerUrl);
  const secret = (secretOverride !== null ? secretOverride : ((apiSecretEl ? apiSecretEl.value : "") || config.apiSecret)).trim();

  if (!secret) {
    if (!silent && feedback) feedback.textContent = "⚠️ Introduce tu SYNC_SECRET para descargar la configuración de la nube.";
    return false;
  }

  try {
    const res = await fetch(`${wUrl}/api/config`, {
      method: "GET",
      headers: { "Authorization": `Bearer ${secret}` }
    });
    if (res.status === 401) {
      if (!silent && feedback) feedback.textContent = "❌ Clave SYNC_SECRET incorrecta al consultar la nube.";
      return { unauthorized: true };
    }
    if (!res.ok) {
      if (!silent && feedback) feedback.textContent = `⚠️ No se pudo leer la configuración de la nube (HTTP ${res.status}).`;
      return false;
    }
    const data = await res.json();
    if (data && data.config) {
      config.workerUrl = wUrl;
      config.apiSecret = secret;
      applyCloudConfig(data.config);
      if (!silent && feedback) {
        feedback.textContent = `✅ Turnos y avisos de ADYNA cargados desde la nube (${data.config.shifts?.length || 0} turnos).`;
      }
    }
    return true;
  } catch (err) {
    if (!silent && feedback) feedback.textContent = `⚠️ Sin conexión con el Worker para descargar: ${err.message}`;
    return false;
  }
}

async function handleUnlock() {
  const passEl = document.getElementById("unlockPassword");
  const urlEl = document.getElementById("unlockWorkerUrl");
  const errEl = document.getElementById("lockError");

  const inputVal = passEl ? passEl.value.trim() : "";
  const customUrl = urlEl ? urlEl.value.trim() : "";

  if (!inputVal || inputVal.length < 4) {
    if (errEl) errEl.textContent = "Introduce una clave de al menos 4 caracteres.";
    return;
  }

  const targetUrl = normalizeWorkerUrl(customUrl || config.workerUrl);
  const storedHash = localStorage.getItem(STORAGE_KEYS.PIN_HASH);
  const enteredHash = await sha256Hex(inputVal);

  let verifiedRemote = false;
  try {
    const res = await fetch(`${targetUrl}/api/verify`, {
      method: "POST",
      headers: { "Authorization": `Bearer ${inputVal}` }
    });
    if (res.status === 401) {
      if (errEl) errEl.textContent = "❌ Clave incorrecta respecto al Worker.";
      return;
    }
    if (res.ok) {
      verifiedRemote = true;
    }
  } catch (_) {}

  if (!verifiedRemote && storedHash && storedHash !== enteredHash) {
    if (errEl) errEl.textContent = "❌ Clave incorrecta.";
    return;
  }

  localStorage.setItem(STORAGE_KEYS.PIN_HASH, enteredHash);
  config.workerUrl = targetUrl;
  config.apiSecret = inputVal;
  saveState();
  syncInputsFromConfig();
  showAppView();

  await pullConfigFromCloud(inputVal, targetUrl, false);
}

function loadState() {
  const baseSeed = typeof SEED_SHIFTS !== "undefined" && Array.isArray(SEED_SHIFTS) ? SEED_SHIFTS : [];
  const parsedShifts = safeJsonParse(localStorage.getItem(STORAGE_KEYS.SHIFTS), null);
  const rawList = Array.isArray(parsedShifts) && parsedShifts.length > 0 ? parsedShifts : [...baseSeed];

  shifts = rawList.map((s, idx) => ({
    ...s,
    id: s.id || `shift-${idx}`,
    fecha: normalizeIsoDate(s.fecha),
    fecha_es: s.fecha_es || formatEsDate(s.fecha),
    trabajadora: String(s.trabajadora || TARGET_WORKER).toUpperCase()
  }));

  ensureCoworkersRosterPresent();

  const parsedSelected = safeJsonParse(localStorage.getItem(STORAGE_KEYS.SELECTED), null);
  if (Array.isArray(parsedSelected) && parsedSelected.length > 0) {
    selectedIds = new Set(parsedSelected);
  } else {
    selectedIds = new Set(getAdyNaShifts().map(s => s.id));
  }

  const parsedHighlighted = safeJsonParse(localStorage.getItem(STORAGE_KEYS.HIGHLIGHTED), []);
  highlightedIds = new Set(Array.isArray(parsedHighlighted) ? parsedHighlighted : []);

  const parsedRules = safeJsonParse(localStorage.getItem(STORAGE_KEYS.RULES), null);
  rules = Array.isArray(parsedRules) && parsedRules.length > 0
    ? parsedRules.map(normalizeRuleItem)
    : JSON.parse(JSON.stringify(DEFAULT_RULES));

  const parsedCfg = safeJsonParse(localStorage.getItem(STORAGE_KEYS.CONFIG), null);
  if (parsedCfg && typeof parsedCfg === "object") {
    config = { ...config, ...parsedCfg };
  }
  config.workerUrl = normalizeWorkerUrl(config.workerUrl);

  const savedPast = localStorage.getItem(STORAGE_KEYS.SHOW_PAST);
  if (savedPast !== null) showPastShifts = savedPast === "1";
}

function saveState() {
  localStorage.setItem(STORAGE_KEYS.SHIFTS, JSON.stringify(shifts));
  localStorage.setItem(STORAGE_KEYS.SELECTED, JSON.stringify(Array.from(selectedIds)));
  localStorage.setItem(STORAGE_KEYS.HIGHLIGHTED, JSON.stringify(Array.from(highlightedIds)));
  localStorage.setItem(STORAGE_KEYS.RULES, JSON.stringify(rules));
  localStorage.setItem(STORAGE_KEYS.CONFIG, JSON.stringify(config));
  localStorage.setItem(STORAGE_KEYS.SHOW_PAST, showPastShifts ? "1" : "0");
  const pill = document.getElementById("statusPill");
  const adynaCount = getAdyNaShifts().length;
  if (pill) pill.textContent = `${adynaCount} turnos ADYNA · ${APP_VERSION}`;
}

function syncInputsFromConfig() {
  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = val;
  };
  setVal("workerUrl", normalizeWorkerUrl(config.workerUrl));
  setVal("unlockWorkerUrl", normalizeWorkerUrl(config.workerUrl));
  setVal("apiSecret", config.apiSecret || "");
  setVal("telegramChatId", config.telegramChatId || "");
  setVal("telegramChatId2", config.telegramChatId2 || "");
  setVal("googleClientId", config.googleClientId || "");
  const workerSelect = document.getElementById("workerSelect");
  if (workerSelect) workerSelect.value = TARGET_WORKER;
}

function getFilteredShifts() {
  const adynaShifts = getAdyNaShifts();
  const fromEl = document.getElementById("filterFrom");
  const toEl = document.getElementById("filterTo");
  const from = fromEl ? fromEl.value : "";
  const to = toEl ? toEl.value : "";
  const matched = adynaShifts.filter(s => (!from || s.fecha >= from) && (!to || s.fecha <= to));
  return matched.length > 0 ? matched : [...adynaShifts];
}

function addOneDay(isoDate) {
  const [y, m, d] = String(normalizeIsoDate(isoDate) || "2026-01-01").split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + 1));
  return dt.toISOString().slice(0, 10);
}

function buildFiveCalendarsData() {
  const worker = TARGET_WORKER;
  const activeFiltered = getFilteredShifts().filter(s => selectedIds.has(s.id));
  const fromEl = document.getElementById("filterFrom");
  const toEl = document.getElementById("filterTo");
  const from = fromEl ? fromEl.value : "";
  const to = toEl ? toEl.value : "";
  const othersFiltered = getCoworkerShifts().filter(s => (!from || s.fecha >= from) && (!to || s.fecha <= to));

  const byDate = {};
  activeFiltered.forEach(s => {
    if (!byDate[s.fecha]) byDate[s.fecha] = [];
    byDate[s.fecha].push(s);
  });

  const allDayManana = [];
  const allDayTarde = [];
  const allDayPartido = [];

  Object.keys(byDate).sort().forEach(fecha => {
    const dayItems = byDate[fecha];
    const hasM = dayItems.some(i => i.turno === "Mañana");
    const hasT = dayItems.some(i => i.turno === "Tarde");
    const baseInfo = dayItems[0];
    const franjas = dayItems.map(i => `${i.turno} (${i.hora_inicio}-${i.hora_fin})`).join(" y ");

    if (hasM && hasT) {
      allDayPartido.push({ fecha, title: "Turno Partido", desc: `${worker} | Turno Partido | Horario: ${franjas} | Ciclo: ${baseInfo.ciclo} | Día: ${baseInfo.dia_semana}` });
    } else if (hasM) {
      allDayManana.push({ fecha, title: "Turno Mañana", desc: `${worker} | Turno Mañana | Horario: ${franjas} | Ciclo: ${baseInfo.ciclo} | Día: ${baseInfo.dia_semana}` });
    } else {
      allDayTarde.push({ fecha, title: "Turno Tarde", desc: `${worker} | Turno Tarde | Horario: ${franjas} | Ciclo: ${baseInfo.ciclo} | Día: ${baseInfo.dia_semana}` });
    }
  });

  return [
    {
      key: "manana",
      defaultCalName: `${worker} - Turno Mañana`,
      title: `1. ${worker} - Turno Mañana`,
      color: "#22c55e",
      count: allDayManana.length,
      desc: "Eventos de día completo los días de mañana de ADYNA.",
      filename: `${worker.toLowerCase()}_1_turno_manana.ics`,
      isAllDay: true,
      events: allDayManana,
      ics: generateAllDayIcs(`${worker} - Turno Mañana`, allDayManana)
    },
    {
      key: "tarde",
      defaultCalName: `${worker} - Turno Tarde`,
      title: `2. ${worker} - Turno Tarde`,
      color: "#38bdf8",
      count: allDayTarde.length,
      desc: "Eventos de día completo los días de tarde de ADYNA.",
      filename: `${worker.toLowerCase()}_2_turno_tarde.ics`,
      isAllDay: true,
      events: allDayTarde,
      ics: generateAllDayIcs(`${worker} - Turno Tarde`, allDayTarde)
    },
    {
      key: "partido",
      defaultCalName: `${worker} - Turno Partido`,
      title: `3. ${worker} - Turno Partido`,
      color: "#f59e0b",
      count: allDayPartido.length,
      desc: "Eventos de día completo cuando ADYNA trabaja mañana y tarde.",
      filename: `${worker.toLowerCase()}_3_turno_partido.ics`,
      isAllDay: true,
      events: allDayPartido,
      ics: generateAllDayIcs(`${worker} - Turno Partido`, allDayPartido)
    },
    {
      key: "horas",
      defaultCalName: `${worker} - Horario Exacto`,
      title: `4. ${worker} - Horario Exacto`,
      color: "#a855f7",
      count: activeFiltered.length,
      desc: "Turnos de ADYNA con hora exacta de entrada y salida.",
      filename: `${worker.toLowerCase()}_4_horario_exacto.ics`,
      isAllDay: false,
      events: activeFiltered,
      ics: generateTimedIcs(`${worker} - Horarios`, activeFiltered, false)
    },
    {
      key: "equipo",
      defaultCalName: `Turnos Equipo (Sin ${worker})`,
      title: `5. Equipo (Sin ${worker})`,
      color: "#94a3b8",
      count: othersFiltered.length,
      desc: "Turnos de las compañeras disponibles para intercambios.",
      filename: `5_turnos_equipo_sin_${worker.toLowerCase()}.ics`,
      isAllDay: false,
      events: othersFiltered,
      ics: generateTimedIcs(`Turnos Equipo (Sin ${worker})`, othersFiltered, true)
    }
  ];
}

function initGoogleOAuth() {
  const clientIdEl = document.getElementById("googleClientId");
  const statusEl = document.getElementById("oauthStatus");
  const clientId = clientIdEl ? clientIdEl.value.trim() : "";
  if (!clientId) {
    if (statusEl) statusEl.textContent = "⚠️ Pega primero tu Google OAuth Client ID.";
    return;
  }
  config.googleClientId = clientId;
  saveState();

  if (!window.google || !google.accounts || !google.accounts.oauth2) {
    if (statusEl) statusEl.textContent = "⚠️ No se pudo cargar Google Identity Services (revisa conexión).";
    return;
  }

  const tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: clientId,
    scope: "https://www.googleapis.com/auth/calendar",
    callback: async (tokenResponse) => {
      if (tokenResponse.error) {
        if (statusEl) statusEl.textContent = "❌ Error OAuth: " + tokenResponse.error;
        return;
      }
      googleAccessToken = tokenResponse.access_token;
      if (statusEl) statusEl.textContent = "Cargando tus calendarios de Google...";
      await fetchUserGoogleCalendars();
    }
  });
  tokenClient.requestAccessToken({ prompt: "consent" });
}

async function fetchUserGoogleCalendars() {
  const statusEl = document.getElementById("oauthStatus");
  try {
    const res = await fetch("https://www.googleapis.com/calendar/v3/users/me/calendarList", {
      headers: { Authorization: `Bearer ${googleAccessToken}` }
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || "Error al listar calendarios");
    googleCalendarsList = (data.items || []).filter(c => c.accessRole === "owner" || c.accessRole === "writer");

    const mapGrid = document.getElementById("googleMappingGrid");
    if (mapGrid) {
      mapGrid.innerHTML = "";
      const fiveCals = buildFiveCalendarsData();
      const calOptions = googleCalendarsList.map(gc => `<option value="${gc.id}">${gc.summary}</option>`).join("");
      const importSelect = document.getElementById("gcalImportTarget");
      if (importSelect) importSelect.innerHTML = calOptions;

      fiveCals.forEach(fc => {
        const div = document.createElement("div");
        div.className = "field";
        const optionsHtml = [
          `<option value="__CREATE__">+ Crear "${fc.defaultCalName}"</option>`,
          ...googleCalendarsList.map(gc => {
            const selected = gc.summary.toLowerCase() === fc.defaultCalName.toLowerCase() ? "selected" : "";
            return `<option value="${gc.id}" ${selected}>${gc.summary}</option>`;
          })
        ].join("");
        div.innerHTML = `
          <label>${fc.title} (${fc.count} ev.)</label>
          <select class="gcal-map-select" data-cal-key="${fc.key}">${optionsHtml}</select>
        `;
        mapGrid.appendChild(div);
      });
    }

    const mappingBox = document.getElementById("googleCalMappingBox");
    if (mappingBox) mappingBox.classList.remove("hidden");
    if (statusEl) statusEl.textContent = `✅ Conectado (${googleCalendarsList.length} calendarios disponibles).`;
  } catch (err) {
    if (statusEl) statusEl.textContent = "❌ " + err.message;
  }
}

async function listExistingEventSignatures(calendarId) {
  const sigs = new Set();
  let pageToken = "";
  do {
    const q = new URLSearchParams({ singleEvents: "true", maxResults: "250" });
    if (pageToken) q.set("pageToken", pageToken);
    const res = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?${q.toString()}`, {
      headers: { Authorization: `Bearer ${googleAccessToken}` }
    });
    const data = await res.json();
    if (!res.ok) break;
    (data.items || []).forEach(ev => {
      const startKey = ev.start?.date || ev.start?.dateTime || "";
      const sumKey = (ev.summary || "").trim().toLowerCase();
      sigs.add(`${sumKey}__${startKey}`);
    });
    pageToken = data.nextPageToken || "";
  } while (pageToken);
  return sigs;
}

async function syncEventsFromGoogle() {
  const statusEl = document.getElementById("oauthStatus");
  if (!googleAccessToken) {
    if (statusEl) statusEl.textContent = "⚠️ Autoriza primero tu cuenta de Google.";
    return;
  }
  const selects = document.querySelectorAll(".gcal-map-select");
  let importedCount = 0;
  if (statusEl) statusEl.textContent = "Leyendo eventos existentes desde tus calendarios de Google...";

  try {
    for (const sel of selects) {
      const calId = sel.value;
      if (!calId || calId === "__CREATE__") continue;

      const res = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calId)}/events?singleEvents=true&maxResults=250`, {
        headers: { Authorization: `Bearer ${googleAccessToken}` }
      });
      const data = await res.json();
      if (!res.ok) continue;

      for (const ev of (data.items || [])) {
        if (!ev.start?.dateTime) continue;
        const summary = ev.summary || "";
        const match = summary.match(/^Turno\s+(Mañana|Tarde)\s*-\s*(.+)$/i);
        if (!match) continue;

        const turno = match[1].toLowerCase().includes("mañ") ? "Mañana" : "Tarde";
        const trabajadora = match[2].trim().toUpperCase() || TARGET_WORKER;
        const startDt = new Date(ev.start.dateTime);
        const endDt = ev.end?.dateTime ? new Date(ev.end.dateTime) : null;

        const mParts = new Intl.DateTimeFormat("en-CA", {
          timeZone: "Europe/Madrid",
          year: "numeric", month: "2-digit", day: "2-digit",
          hour: "2-digit", minute: "2-digit", hour12: false
        }).formatToParts(startDt);
        const mp = {};
        mParts.forEach(p => { mp[p.type] = p.value; });
        const isoDate = `${mp.year}-${mp.month}-${mp.day}`;
        const fechaEs = `${mp.day}/${mp.month}/${mp.year}`;
        const horaIni = `${mp.hour}:${mp.minute}`;

        let horaFin = turno === "Mañana" ? "14:30" : "22:30";
        if (endDt) {
          const eParts = new Intl.DateTimeFormat("en-CA", {
            timeZone: "Europe/Madrid",
            hour: "2-digit", minute: "2-digit", hour12: false
          }).formatToParts(endDt);
          const ep = {};
          eParts.forEach(p => { ep[p.type] = p.value; });
          horaFin = `${ep.hour}:${ep.minute}`;
        }

        const exists = shifts.some(s =>
          s.fecha === isoDate &&
          s.turno === turno &&
          String(s.trabajadora || "").toUpperCase() === trabajadora &&
          s.hora_inicio === horaIni
        );
        if (!exists) {
          const newId = `gcal-${isoDate}-${turno}-${trabajadora}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
          shifts.push({
            id: newId,
            fecha: isoDate,
            fecha_es: fechaEs,
            dia_semana: ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"][startDt.getDay()],
            ciclo: "Google Cal.",
            turno,
            trabajadora,
            hora_inicio: horaIni,
            hora_fin: horaFin,
            observaciones: "Sincronizado desde Google Calendar"
          });
          if (trabajadora === TARGET_WORKER) selectedIds.add(newId);
          importedCount++;
        }
      }
    }
    saveState();
    renderAllViews();
    if (statusEl) statusEl.textContent = `✅ Sincronización desde Google completada (${importedCount} turnos nuevos añadidos).`;
  } catch (err) {
    if (statusEl) statusEl.textContent = "❌ Error al leer desde Google: " + err.message;
  }
}

async function pushAllFiveToGoogleCalendar() {
  const statusEl = document.getElementById("oauthStatus");
  if (!googleAccessToken) {
    if (statusEl) statusEl.textContent = "⚠️ Autoriza primero tu cuenta de Google.";
    return;
  }

  const fiveCals = buildFiveCalendarsData();
  const selects = document.querySelectorAll(".gcal-map-select");
  const mapping = {};
  selects.forEach(sel => { mapping[sel.dataset.calKey] = sel.value; });

  let totalInserted = 0;
  let totalSkipped = 0;
  if (statusEl) statusEl.textContent = "Comprobando calendarios y evitando duplicados...";

  try {
    for (const fc of fiveCals) {
      if (fc.events.length === 0) continue;
      let targetCalId = mapping[fc.key];

      if (targetCalId === "__CREATE__") {
        const createRes = await fetch("https://www.googleapis.com/calendar/v3/calendars", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${googleAccessToken}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ summary: fc.defaultCalName, timeZone: "Europe/Madrid" })
        });
        const created = await createRes.json();
        if (!createRes.ok) throw new Error(created.error?.message || "No se pudo crear calendario");
        targetCalId = created.id;
      }

      const existingSigs = await listExistingEventSignatures(targetCalId);

      for (const ev of fc.events) {
        let gEvent;
        let sig;
        if (fc.isAllDay) {
          sig = `${ev.title.trim().toLowerCase()}__${ev.fecha}`;
          gEvent = {
            summary: ev.title,
            description: ev.desc,
            transparency: "transparent",
            start: { date: ev.fecha },
            end: { date: addOneDay(ev.fecha) }
          };
        } else {
          const wName = String(ev.trabajadora || TARGET_WORKER).toUpperCase();
          const sum = `Turno ${ev.turno} - ${wName}`;
          const startIso = `${ev.fecha}T${ev.hora_inicio}:00`;
          sig = `${sum.trim().toLowerCase()}__${startIso}`;
          const descParts = [`Turno: ${ev.turno}`, `Ciclo: ${ev.ciclo}`, `Día: ${ev.dia_semana}`];
          if (ev.observaciones) descParts.push(`Obs: ${ev.observaciones}`);
          gEvent = {
            summary: sum,
            description: descParts.join(" | "),
            start: { dateTime: startIso, timeZone: "Europe/Madrid" },
            end: { dateTime: `${ev.fecha}T${ev.hora_fin}:00`, timeZone: "Europe/Madrid" }
          };
        }

        if (existingSigs.has(sig)) {
          totalSkipped++;
          continue;
        }

        const insRes = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(targetCalId)}/events`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${googleAccessToken}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify(gEvent)
        });
        if (!insRes.ok) {
          const errD = await insRes.json();
          throw new Error(errD.error?.message || "Error insertando evento");
        }
        existingSigs.add(sig);
        totalInserted++;
      }
    }
    if (statusEl) statusEl.textContent = `🎉 ¡Completado! ${totalInserted} eventos añadidos y ${totalSkipped} duplicados omitidos.`;
  } catch (err) {
    if (statusEl) statusEl.textContent = `❌ Error: ${err.message}`;
  }
}

async function handleDirectIcsToGoogle(file) {
  const statusEl = document.getElementById("oauthStatus");
  const targetSel = document.getElementById("gcalImportTarget");
  const targetCalId = targetSel ? targetSel.value : "";
  if (!googleAccessToken || !targetCalId) {
    if (statusEl) statusEl.textContent = "⚠️ Conecta Google y elige el calendario destino antes de importar el .ics.";
    return;
  }

  const text = await file.text();
  const blocks = text.split("BEGIN:VEVENT").slice(1);
  const existingSigs = await listExistingEventSignatures(targetCalId);
  let added = 0;

  if (statusEl) statusEl.textContent = `Importando ${blocks.length} eventos del archivo .ics a Google Calendar...`;

  for (const rawBlock of blocks) {
    const getField = (prefix) => {
      const line = rawBlock.split(/\r?\n/).find(l => l.startsWith(prefix));
      if (!line) return "";
      const idx = line.indexOf(":");
      return idx >= 0 ? line.slice(idx + 1).trim().replace(/\\,/g, ",").replace(/\\;/g, ";").replace(/\\n/g, "\n") : "";
    };

    const summary = getField("SUMMARY");
    const description = getField("DESCRIPTION");
    const dtStartLine = rawBlock.split(/\r?\n/).find(l => l.startsWith("DTSTART")) || "";
    const dtEndLine = rawBlock.split(/\r?\n/).find(l => l.startsWith("DTEND")) || "";

    const valStart = (dtStartLine.split(":")[1] || "").trim();
    const valEnd = (dtEndLine.split(":")[1] || "").trim();
    if (!summary || !valStart) continue;

    let gEvent;
    let sig;
    if (/^\d{8}$/.test(valStart)) {
      const sDate = `${valStart.slice(0, 4)}-${valStart.slice(4, 6)}-${valStart.slice(6, 8)}`;
      const eDate = /^\d{8}$/.test(valEnd)
        ? `${valEnd.slice(0, 4)}-${valEnd.slice(4, 6)}-${valEnd.slice(6, 8)}`
        : addOneDay(sDate);
      sig = `${summary.toLowerCase()}__${sDate}`;
      gEvent = { summary, description, transparency: "transparent", start: { date: sDate }, end: { date: eDate } };
    } else {
      const mStart = valStart.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})/);
      const mEnd = valEnd.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})/);
      if (!mStart) continue;
      const startDtStr = `${mStart[1]}-${mStart[2]}-${mStart[3]}T${mStart[4]}:${mStart[5]}:00`;
      const endDtStr = mEnd
        ? `${mEnd[1]}-${mEnd[2]}-${mEnd[3]}T${mEnd[4]}:${mEnd[5]}:00`
        : `${mStart[1]}-${mStart[2]}-${mStart[3]}T${mStart[4]}:${mStart[5]}:00`;
      sig = `${summary.toLowerCase()}__${startDtStr}`;
      gEvent = {
        summary,
        description,
        start: { dateTime: startDtStr, timeZone: "Europe/Madrid" },
        end: { dateTime: endDtStr, timeZone: "Europe/Madrid" }
      };
    }

    if (existingSigs.has(sig)) continue;
    const res = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(targetCalId)}/events`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${googleAccessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(gEvent)
    });
    if (res.ok) {
      existingSigs.add(sig);
      added++;
    }
  }

  if (statusEl) statusEl.textContent = `✅ Archivo .ics procesado: ${added} eventos añadidos sin duplicados.`;
}

function escapeIcs(str) {
  return String(str || "")
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\n/g, "\\n");
}

function getDtstamp() {
  return new Date().toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
}

function getVtimezoneBlock() {
  return [
    "BEGIN:VTIMEZONE",
    "TZID:Europe/Madrid",
    "X-LIC-LOCATION:Europe/Madrid",
    "BEGIN:STANDARD",
    "TZOFFSETFROM:+0200",
    "TZOFFSETTO:+0100",
    "TZNAME:CET",
    "DTSTART:19701025T030000",
    "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU",
    "END:STANDARD",
    "BEGIN:DAYLIGHT",
    "TZOFFSETFROM:+0100",
    "TZOFFSETTO:+0200",
    "TZNAME:CEST",
    "DTSTART:19700329T020000",
    "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU",
    "END:DAYLIGHT",
    "END:VTIMEZONE"
  ];
}

function generateAllDayIcs(calName, items) {
  const dtstamp = getDtstamp();
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//TurnosBot PWA//AllDay//ES",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcs(calName)}`,
    "X-WR-TIMEZONE:Europe/Madrid"
  ];
  items.forEach((it, idx) => {
    const ymdStart = normalizeIsoDate(it.fecha).replace(/-/g, "");
    const ymdEnd = addOneDay(it.fecha).replace(/-/g, "");
    lines.push(
      "BEGIN:VEVENT",
      `UID:allday-${ymdStart}-${idx + 1}@turnosbot.pwa`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART;VALUE=DATE:${ymdStart}`,
      `DTEND;VALUE=DATE:${ymdEnd}`,
      `SUMMARY:${escapeIcs(it.title)}`,
      `DESCRIPTION:${escapeIcs(it.desc)}`,
      "TRANSP:TRANSPARENT",
      "END:VEVENT"
    );
  });
  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}

function generateTimedIcs(calName, shiftItems, includeWorkerInDesc) {
  const dtstamp = getDtstamp();
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//TurnosBot PWA//Timed//ES",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcs(calName)}`,
    "X-WR-TIMEZONE:Europe/Madrid",
    ...getVtimezoneBlock()
  ];
  shiftItems.forEach((s, idx) => {
    const ymd = normalizeIsoDate(s.fecha).replace(/-/g, "");
    const hi = String(s.hora_inicio || "06:30").replace(":", "") + "00";
    const hf = String(s.hora_fin || "14:30").replace(":", "") + "00";
    const wName = String(s.trabajadora || TARGET_WORKER).toUpperCase();
    const summary = `Turno ${s.turno} - ${wName}`;
    const parts = [];
    if (includeWorkerInDesc) parts.push(`Trabajadora: ${wName}`);
    parts.push(`Turno: ${s.turno}`, `Ciclo: ${s.ciclo}`, `Día: ${s.dia_semana}`);
    if (s.observaciones) parts.push(`Obs: ${s.observaciones}`);

    lines.push(
      "BEGIN:VEVENT",
      `UID:shift-${ymd}-${hi}-${wName.toLowerCase()}-${idx + 1}@turnosbot.pwa`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART;TZID=Europe/Madrid:${ymd}T${hi}`,
      `DTEND;TZID=Europe/Madrid:${ymd}T${hf}`,
      `SUMMARY:${escapeIcs(summary)}`,
      `DESCRIPTION:${escapeIcs(parts.join(" | "))}`,
      "END:VEVENT"
    );
  });
  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}

function triggerDownload(filename, content, mime = "text/calendar;charset=utf-8") {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getMadridNowIsoAndMinutes() {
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
  fmt.formatToParts(new Date()).forEach(p => { parts[p.type] = p.value; });
  return {
    isoDate: `${parts.year}-${parts.month}-${parts.day}`,
    minutesOfDay: Number(parts.hour) * 60 + Number(parts.minute)
  };
}

function isShiftPast(shift, nowInfo) {
  if (!shift || !shift.fecha) return false;
  const iso = normalizeIsoDate(shift.fecha);
  if (iso < nowInfo.isoDate) return true;
  if (iso > nowInfo.isoDate) return false;
  const [eh, em] = String(shift.hora_fin || shift.hora_inicio || "23:59").split(":").map(Number);
  const endMins = (Number.isFinite(eh) ? eh : 23) * 60 + (Number.isFinite(em) ? em : 59);
  return endMins <= nowInfo.minutesOfDay;
}

function orderShiftsNextFirst(list) {
  const nowInfo = getMadridNowIsoAndMinutes();
  const upcoming = [];
  const past = [];
  const pastIds = new Set();

  list.forEach(s => {
    if (isShiftPast(s, nowInfo)) {
      past.push(s);
      pastIds.add(s.id);
    } else {
      upcoming.push(s);
    }
  });

  const byDateTime = (a, b) =>
    String(normalizeIsoDate(a.fecha) || "").localeCompare(String(normalizeIsoDate(b.fecha) || "")) ||
    String(a.hora_inicio || "").localeCompare(String(b.hora_inicio || ""));

  upcoming.sort(byDateTime);
  past.sort((a, b) => byDateTime(b, a));

  return { upcoming, past, pastIds, nextId: upcoming[0]?.id || null };
}

function ensureTableToolbar() {
  const actionsBar = document.querySelector(".table-actions");
  if (!actionsBar || document.getElementById("togglePastShiftsBtn")) return;

  const toggleBtn = document.createElement("button");
  toggleBtn.id = "togglePastShiftsBtn";
  toggleBtn.type = "button";
  toggleBtn.className = "btn btn-sm";
  toggleBtn.textContent = showPastShifts ? "Ocultar pasados" : "Mostrar pasados";
  toggleBtn.addEventListener("click", () => {
    showPastShifts = !showPastShifts;
    toggleBtn.textContent = showPastShifts ? "Ocultar pasados" : "Mostrar pasados";
    saveState();
    renderShiftsTable();
    renderActiveReminderShiftsTable();
  });

  const restoreBtn = document.createElement("button");
  restoreBtn.id = "restoreSeedShiftsBtn";
  restoreBtn.type = "button";
  restoreBtn.className = "btn btn-sm";
  restoreBtn.textContent = "↺ Restaurar turnos base";
  restoreBtn.addEventListener("click", () => {
    if (typeof SEED_SHIFTS !== "undefined" && Array.isArray(SEED_SHIFTS)) {
      shifts = SEED_SHIFTS.map((s, idx) => ({
        ...s,
        id: s.id || `shift-${idx}`,
        fecha: normalizeIsoDate(s.fecha),
        fecha_es: s.fecha_es || formatEsDate(s.fecha),
        trabajadora: String(s.trabajadora || TARGET_WORKER).toUpperCase()
      }));
      selectedIds = new Set(getAdyNaShifts().map(s => s.id));
      saveState();
      renderAllViews();
      if (config.apiSecret && config.telegramChatId) {
        syncWithWorker(false);
      }
    }
  });

  actionsBar.appendChild(toggleBtn);
  actionsBar.appendChild(restoreBtn);
}

function openShiftModal(shiftObj = null) {
  ensureCoworkersRosterPresent();
  const modal = document.getElementById("shiftModal");
  const titleEl = document.getElementById("shiftModalTitle");
  const dateEl = document.getElementById("editShiftDate");
  const turnoEl = document.getElementById("editShiftTurno");
  const startEl = document.getElementById("editShiftStart");
  const endEl = document.getElementById("editShiftEnd");
  const cicloEl = document.getElementById("editShiftCiclo");
  const obsEl = document.getElementById("editShiftObs");
  const swapSel = document.getElementById("swapTargetShiftSelect");
  const delBtn = document.getElementById("btnDeleteShiftModal");

  const nowInfo = getMadridNowIsoAndMinutes();
  const upcomingCoworkers = getCoworkerShifts()
    .filter(s => !isShiftPast(s, nowInfo))
    .sort((a, b) =>
      String(normalizeIsoDate(a.fecha) || "").localeCompare(String(normalizeIsoDate(b.fecha) || "")) ||
      String(a.hora_inicio || "").localeCompare(String(b.hora_inicio || ""))
    );

  if (shiftObj) {
    editingShiftId = shiftObj.id;
    if (titleEl) titleEl.textContent = `Editar turno de ADYNA (${shiftObj.fecha_es || formatEsDate(shiftObj.fecha)})`;
    if (dateEl) dateEl.value = normalizeIsoDate(shiftObj.fecha);
    if (turnoEl) turnoEl.value = shiftObj.turno === "Tarde" ? "Tarde" : "Mañana";
    if (startEl) startEl.value = shiftObj.hora_inicio || (shiftObj.turno === "Tarde" ? "14:30" : "06:30");
    if (endEl) endEl.value = shiftObj.hora_fin || (shiftObj.turno === "Tarde" ? "22:30" : "14:30");
    if (cicloEl) cicloEl.value = shiftObj.ciclo || "";
    if (obsEl) obsEl.value = shiftObj.observaciones || "";
    if (delBtn) delBtn.classList.remove("hidden");

    if (swapSel) {
      swapSel.innerHTML = `<option value="">-- Sin intercambio (solo editar este turno de ADYNA) --</option>` +
        upcomingCoworkers.map(o => `<option value="${o.id}">${o.fecha_es || formatEsDate(o.fecha)} (${o.dia_semana || ""}) · ${o.trabajadora} · ${String(o.turno || "").toUpperCase()} (${o.hora_inicio}-${o.hora_fin})</option>`).join("");
    }
  } else {
    editingShiftId = null;
    if (titleEl) titleEl.textContent = "Añadir nuevo turno de ADYNA";
    if (dateEl) dateEl.value = normalizeIsoDate(new Date().toISOString().slice(0, 10));
    if (turnoEl) turnoEl.value = "Mañana";
    if (startEl) startEl.value = "06:30";
    if (endEl) endEl.value = "14:30";
    if (cicloEl) cicloEl.value = "Manual";
    if (obsEl) obsEl.value = "";
    if (delBtn) delBtn.classList.add("hidden");
    if (swapSel) swapSel.innerHTML = `<option value="">-- Sin intercambio --</option>`;
  }

  if (modal) modal.classList.remove("hidden");
}

function closeShiftModal() {
  editingShiftId = null;
  const modal = document.getElementById("shiftModal");
  if (modal) modal.classList.add("hidden");
}

function saveShiftFromModal() {
  const dateVal = normalizeIsoDate(document.getElementById("editShiftDate")?.value || "");
  const turnoVal = document.getElementById("editShiftTurno")?.value || "Mañana";
  const startVal = document.getElementById("editShiftStart")?.value || "06:30";
  const endVal = document.getElementById("editShiftEnd")?.value || "14:30";
  const cicloVal = document.getElementById("editShiftCiclo")?.value || "Manual";
  const obsVal = document.getElementById("editShiftObs")?.value || "";
  const swapTargetId = document.getElementById("swapTargetShiftSelect")?.value || "";

  if (!dateVal) {
    alert("Indica una fecha válida para el turno.");
    return;
  }

  const fechaEs = formatEsDate(dateVal);
  const diaSemana = getWeekdayNameFromIso(dateVal);

  if (editingShiftId) {
    const idx = shifts.findIndex(s => s.id === editingShiftId);
    if (idx >= 0) {
      const current = shifts[idx];
      if (swapTargetId) {
        const swapIdx = shifts.findIndex(s => s.id === swapTargetId);
        if (swapIdx >= 0) {
          const coworkerShift = shifts[swapIdx];
          const coworkerName = String(coworkerShift.trabajadora || "COMPAÑERA").toUpperCase();

          shifts[idx] = {
            ...current,
            trabajadora: coworkerName,
            observaciones: obsVal || `Cambio con ${TARGET_WORKER}`
          };
          shifts[swapIdx] = {
            ...coworkerShift,
            trabajadora: TARGET_WORKER,
            observaciones: obsVal || `Cambio con ${coworkerName} (antes ${current.fecha_es || formatEsDate(current.fecha)})`
          };
          selectedIds.delete(shifts[idx].id);
          selectedIds.add(shifts[swapIdx].id);
        }
      } else {
        shifts[idx] = {
          ...current,
          fecha: dateVal,
          fecha_es: fechaEs,
          dia_semana: diaSemana,
          trabajadora: TARGET_WORKER,
          turno: turnoVal,
          hora_inicio: startVal,
          hora_fin: endVal,
          ciclo: cicloVal,
          observaciones: obsVal
        };
        selectedIds.add(shifts[idx].id);
      }
    }
  } else {
    const newId = `adyna-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    shifts.push({
      id: newId,
      fecha: dateVal,
      fecha_es: fechaEs,
      dia_semana: diaSemana,
      trabajadora: TARGET_WORKER,
      turno: turnoVal,
      hora_inicio: startVal,
      hora_fin: endVal,
      ciclo: cicloVal,
      observaciones: obsVal
    });
    selectedIds.add(newId);
  }

  saveState();
  closeShiftModal();
  renderAllViews();
  if (config.apiSecret && config.telegramChatId) {
    syncWithWorker(false);
  }
}

function deleteShiftFromModal() {
  if (!editingShiftId) return;
  shifts = shifts.filter(s => s.id !== editingShiftId);
  selectedIds.delete(editingShiftId);
  highlightedIds.delete(editingShiftId);
  saveState();
  closeShiftModal();
  renderAllViews();
  if (config.apiSecret && config.telegramChatId) {
    syncWithWorker(false);
  }
}

function renderCalendarsGrid() {
  const grid = document.getElementById("calCardsGrid");
  if (!grid) return;
  const cals = buildFiveCalendarsData();
  grid.innerHTML = "";
  cals.forEach(c => {
    const div = document.createElement("div");
    div.className = "cal-item";
    div.innerHTML = `
      <div>
        <div class="cal-item-top">
          <span class="cal-title"><span class="cal-dot" style="background:${c.color}"></span>${c.title}</span>
          <span class="cal-count">${c.count} ev.</span>
        </div>
        <p class="cal-desc" style="margin-top:6px;">${c.desc}</p>
      </div>
      <button class="btn btn-sm" data-cal-key="${c.key}">⬇ Descargar .ics</button>
    `;
    div.querySelector("button").addEventListener("click", () => {
      triggerDownload(c.filename, c.ics);
    });
    grid.appendChild(div);
  });
}

function renderShiftsTable() {
  ensureTableToolbar();
  const filtered = getFilteredShifts();
  const tbody = document.getElementById("shiftsTbody");
  if (!tbody) return;
  tbody.innerHTML = "";

  const { upcoming, past, pastIds, nextId } = orderShiftsNextFirst(filtered);
  const rowsToShow = showPastShifts ? [...upcoming, ...past] : upcoming;

  if (rowsToShow.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8">No hay turnos próximos de ADYNA en el rango seleccionado. Pulsa "Mostrar pasados" para ver los anteriores.</td></tr>`;
    updateSelectedBadge();
    return;
  }

  rowsToShow.forEach(s => {
    const tr = document.createElement("tr");
    const isPastRow = pastIds.has(s.id);
    const isNextRow = s.id === nextId;
    if (isPastRow) tr.classList.add("is-past");
    if (isNextRow) tr.classList.add("is-next");

    const checked = selectedIds.has(s.id) ? "checked" : "";
    const nextBadge = isNextRow ? `<span class="next-pill">Siguiente</span>` : "";

    tr.innerHTML = `
      <td><input type="checkbox" class="row-chk" data-id="${s.id}" ${checked} /></td>
      <td>${s.fecha_es || formatEsDate(s.fecha)}${nextBadge}</td>
      <td>${s.dia_semana || "-"}</td>
      <td>${String(s.turno || "").toUpperCase()}</td>
      <td>${s.hora_inicio || "-"} - ${s.hora_fin || "-"}</td>
      <td>${s.ciclo || "-"}</td>
      <td>${s.observaciones || "-"}</td>
      <td><button type="button" class="btn btn-sm btn-edit-shift">Editar / Cambio</button></td>
    `;
    tr.querySelector(".row-chk").addEventListener("change", e => {
      if (e.target.checked) selectedIds.add(s.id);
      else selectedIds.delete(s.id);
      saveState();
      updateSelectedBadge();
      renderCalendarsGrid();
      renderActiveReminderShiftsTable();
    });
    tr.querySelector(".btn-edit-shift").addEventListener("click", () => {
      openShiftModal(s);
    });
    tbody.appendChild(tr);
  });
  updateSelectedBadge();
}

function formatRuleShortBadge(r) {
  if (r.type === "exact_datetime") {
    return `${formatEsDate(r.exactDate)} ${r.fixedTime}h`;
  }
  if (r.type === "days_before") {
    const d = Math.max(1, Number(r.daysBefore || 1));
    return d === 1 ? `1 día ant. ${r.fixedTime}h` : `${d} días ant. ${r.fixedTime}h`;
  }
  if (r.type === "day_before") return `Día ant. ${r.fixedTime}h`;
  if (r.type === "minutes_before") return `-${r.minutesBefore} min`;
  return `Mismo día ${r.fixedTime}h`;
}

function populateHighlightedSelect(selectedShiftIds = []) {
  const sel = document.getElementById("ruleHighlightedShifts");
  if (!sel) return;
  const list = getAdyNaShifts();
  const chosenSet = new Set(selectedShiftIds.length > 0 ? selectedShiftIds : Array.from(highlightedIds));

  sel.innerHTML = "";
  list.forEach(s => {
    const opt = document.createElement("option");
    opt.value = s.id;
    opt.textContent = `${s.fecha_es || formatEsDate(s.fecha)} · ${String(s.turno || "").toUpperCase()} (${s.hora_inicio}-${s.hora_fin})`;
    opt.selected = chosenSet.has(s.id);
    sel.appendChild(opt);
  });
}

function renderActiveReminderShiftsTable() {
  const enabledRules = rules.filter(r => r.enabled);
  const tbody = document.getElementById("activeReminderShiftsTbody");
  if (!tbody) return;

  const adynaShifts = getAdyNaShifts();
  const selectedAdyNaShifts = adynaShifts.filter(s => selectedIds.has(s.id));
  const candidateShifts = selectedAdyNaShifts.length > 0 ? selectedAdyNaShifts : adynaShifts;

  const { upcoming, past, pastIds, nextId } = orderShiftsNextFirst(candidateShifts);
  const rowsToShow = showPastShifts ? [...upcoming, ...past] : upcoming;

  tbody.innerHTML = "";
  if (rowsToShow.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6">No hay turnos de ADYNA seleccionados. Pulsa "Mostrar pasados" si todos han finalizado.</td></tr>`;
    return;
  }

  const ruleSummary = enabledRules.length > 0
    ? enabledRules.map(formatRuleShortBadge).join(" · ")
    : "Sin reglas activas";

  rowsToShow.forEach(s => {
    const tr = document.createElement("tr");
    const isPastRow = pastIds.has(s.id);
    const isNextRow = s.id === nextId;
    const isStarred = highlightedIds.has(s.id);
    if (isPastRow) tr.classList.add("is-past");
    if (isNextRow) tr.classList.add("is-next");

    const nextBadge = isNextRow ? `<span class="next-pill">Toca ahora</span>` : "";

    tr.innerHTML = `
      <td><input type="checkbox" class="star-chk" data-id="${s.id}" ${isStarred ? "checked" : ""} title="Destacar turno" /></td>
      <td>${s.fecha_es || formatEsDate(s.fecha)}${nextBadge}</td>
      <td>${s.dia_semana || "-"}</td>
      <td>${String(s.turno || "").toUpperCase()}</td>
      <td>${s.hora_inicio || "-"} - ${s.hora_fin || "-"}</td>
      <td>${isPastRow ? "Turno ya pasado" : ruleSummary}</td>
    `;
    tr.querySelector(".star-chk").addEventListener("change", e => {
      if (e.target.checked) highlightedIds.add(s.id);
      else highlightedIds.delete(s.id);
      saveState();
      populateHighlightedSelect();
    });
    tbody.appendChild(tr);
  });
}

function updateSelectedBadge() {
  const badge = document.getElementById("selectedCountBadge");
  if (!badge) return;
  const filtered = getFilteredShifts();
  const count = filtered.filter(s => selectedIds.has(s.id)).length;
  badge.textContent = `${count} de ${filtered.length} seleccionados`;
}

function updateRuleFieldsVisibility() {
  const typeEl = document.getElementById("ruleType");
  const filterEl = document.getElementById("ruleShiftFilter");
  const rType = typeEl ? typeEl.value : "exact_datetime";
  const rFilter = filterEl ? filterEl.value : "all";

  const exactDateField = document.getElementById("ruleExactDateField");
  const minsField = document.getElementById("ruleMinsField");
  const timeField = document.getElementById("ruleTimeField");
  const daysField = document.getElementById("ruleDaysField");
  const highlightBox = document.getElementById("ruleHighlightBox");

  if (exactDateField) exactDateField.classList.toggle("hidden", rType !== "exact_datetime");
  if (daysField) daysField.classList.toggle("hidden", rType !== "days_before");
  if (minsField) minsField.classList.toggle("hidden", rType !== "minutes_before");
  if (timeField) timeField.classList.toggle("hidden", rType === "minutes_before");
  if (highlightBox) highlightBox.classList.toggle("hidden", rFilter !== "highlighted");
}

function setRuleFormMode(ruleObj = null) {
  const titleEl = document.querySelector(".add-rule-box h3");
  const addBtn = document.getElementById("btnAddRule");
  const typeEl = document.getElementById("ruleType");
  const exactDateEl = document.getElementById("ruleExactDate");
  const daysEl = document.getElementById("ruleDaysBefore");
  const timeEl = document.getElementById("ruleFixedTime");
  const minsEl = document.getElementById("ruleMinutes");
  const filterEl = document.getElementById("ruleShiftFilter");
  const targetEl = document.getElementById("ruleTargetChats");
  const repeatEl = document.getElementById("ruleRepeat");
  const tplEl = document.getElementById("ruleTemplate");

  if (ruleObj) {
    editingRuleId = ruleObj.id;
    if (titleEl) titleEl.textContent = "Editando regla de aviso";
    if (addBtn) addBtn.textContent = "Guardar cambios de regla";
    const resolvedType = ruleObj.type === "day_before" ? "days_before" : (ruleObj.type || "exact_datetime");
    if (typeEl) typeEl.value = resolvedType;
    if (exactDateEl) exactDateEl.value = ruleObj.exactDate || "2026-12-01";
    if (daysEl) daysEl.value = String(Math.max(1, Number(ruleObj.daysBefore || 1)));
    if (timeEl) timeEl.value = ruleObj.fixedTime || "14:00";
    if (minsEl) minsEl.value = String(ruleObj.minutesBefore || 30);
    if (filterEl) filterEl.value = ruleObj.shiftFilter || "all";
    if (targetEl) targetEl.value = ruleObj.targetChats || "both";
    if (repeatEl) repeatEl.value = ruleObj.repeat || "all_matching";
    if (tplEl) tplEl.value = ruleObj.template || "";
    populateHighlightedSelect(ruleObj.highlightedShiftIds || []);
  } else {
    editingRuleId = null;
    if (titleEl) titleEl.textContent = "Añadir o editar regla de aviso";
    if (addBtn) addBtn.textContent = "+ Añadir regla";
    if (targetEl) targetEl.value = "both";
    if (filterEl) filterEl.value = "all";
    populateHighlightedSelect([]);
  }

  updateRuleFieldsVisibility();
  updatePreview();
}

function insertAtCursor(textarea, snippet) {
  if (!textarea) return;
  const start = textarea.selectionStart ?? textarea.value.length;
  const end = textarea.selectionEnd ?? textarea.value.length;
  textarea.value = textarea.value.slice(0, start) + snippet + textarea.value.slice(end);
  const newPos = start + snippet.length;
  textarea.focus();
  textarea.setSelectionRange(newPos, newPos);
  updatePreview();
}

function wrapSelection(textarea, openTag, closeTag) {
  if (!textarea) return;
  const start = textarea.selectionStart ?? textarea.value.length;
  const end = textarea.selectionEnd ?? textarea.value.length;
  const selectedText = textarea.value.slice(start, end);
  const replacement = selectedText
    ? `${openTag}${selectedText}${closeTag}`
    : `${openTag}${closeTag}`;
  textarea.value = textarea.value.slice(0, start) + replacement + textarea.value.slice(end);
  const cursorPos = selectedText ? start + replacement.length : start + openTag.length;
  textarea.focus();
  textarea.setSelectionRange(cursorPos, cursorPos);
  updatePreview();
}

function ensureTemplateHelpers() {
  const tplEl = document.getElementById("ruleTemplate");
  const varBar = document.getElementById("variablesBar");
  const fmtBar = document.getElementById("formatToolsBar");
  const presetsBar = document.getElementById("presetsBar");
  if (!tplEl) return;

  if (varBar && !varBar.dataset.ready) {
    varBar.dataset.ready = "1";
    AVAILABLE_VARIABLES.forEach(v => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-sm";
      btn.textContent = v;
      btn.title = `Pulsar para insertar ${v}`;
      btn.addEventListener("click", () => {
        insertAtCursor(tplEl, v);
        if (navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(v).catch(() => {});
        }
      });
      varBar.appendChild(btn);
    });
  }

  if (fmtBar && !fmtBar.dataset.ready) {
    fmtBar.dataset.ready = "1";
    const formatActions = [
      { label: "B Negrita", fn: () => wrapSelection(tplEl, "<b>", "</b>") },
      { label: "I Cursiva", fn: () => wrapSelection(tplEl, "<i>", "</i>") },
      { label: "U Subrayado", fn: () => wrapSelection(tplEl, "<u>", "</u>") },
      { label: "S Tachado", fn: () => wrapSelection(tplEl, "<s>", "</s>") },
      { label: "Código", fn: () => wrapSelection(tplEl, "<code>", "</code>") },
      { label: "• Viñeta", fn: () => insertAtCursor(tplEl, "\n• ") },
      { label: "▸ Viñeta 2", fn: () => insertAtCursor(tplEl, "\n▸ ") },
      { label: "🗓️", fn: () => insertAtCursor(tplEl, "🗓️") },
      { label: "🕒", fn: () => insertAtCursor(tplEl, "🕒") },
      { label: "⚡", fn: () => insertAtCursor(tplEl, "⚡") },
      { label: "📌", fn: () => insertAtCursor(tplEl, "📌") },
      { label: "✅", fn: () => insertAtCursor(tplEl, "✅") }
    ];

    formatActions.forEach(item => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-sm";
      btn.textContent = item.label;
      btn.addEventListener("click", item.fn);
      fmtBar.appendChild(btn);
    });
  }

  if (presetsBar && !presetsBar.dataset.ready) {
    presetsBar.dataset.ready = "1";
    VISUAL_PRESETS.forEach(p => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-sm";
      btn.textContent = p.label;
      btn.addEventListener("click", () => {
        tplEl.value = p.template;
        updatePreview();
      });
      presetsBar.appendChild(btn);
    });

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "btn btn-sm";
    cancelBtn.textContent = "Nueva regla limpia";
    cancelBtn.addEventListener("click", () => setRuleFormMode(null));
    presetsBar.appendChild(cancelBtn);
  }
}

function formatTargetLabelOnly(targetChats) {
  const mode = targetChats || "both";
  if (mode === "chat1") return "Chat ID1";
  if (mode === "chat2") return "Chat ID2";
  return "Chat ID1 y Chat ID2";
}

function formatShiftFilterDetail(r) {
  const mode = r?.shiftFilter || "all";
  if (mode === "morning") return "Solo turnos de MAÑANA";
  if (mode === "afternoon") return "Solo turnos de TARDE";
  if (mode === "highlighted") {
    const count = (Array.isArray(r?.highlightedShiftIds) && r.highlightedShiftIds.length > 0)
      ? r.highlightedShiftIds.length
      : highlightedIds.size;
    return `Solo turnos destacados (${count})`;
  }
  return "Todos los turnos seleccionados de ADYNA";
}

function renderRules() {
  ensureTemplateHelpers();
  const list = document.getElementById("rulesList");
  if (!list) return;
  list.innerHTML = "";
  rules.forEach((r, idx) => {
    let timingLabel = "";
    if (r.type === "exact_datetime") {
      timingLabel = `Fecha ${formatEsDate(r.exactDate)} a las ${r.fixedTime}h`;
    } else if (r.type === "days_before") {
      const d = Math.max(1, Number(r.daysBefore || 1));
      timingLabel = d === 1
        ? `1 día antes a las ${r.fixedTime}h`
        : `${d} días antes a las ${r.fixedTime}h`;
    } else if (r.type === "day_before") {
      timingLabel = `Día anterior a las ${r.fixedTime}h`;
    } else if (r.type === "minutes_before") {
      timingLabel = `${r.minutesBefore} minutos antes del inicio`;
    } else {
      timingLabel = `Mismo día a las ${r.fixedTime}h`;
    }

    const destLabel = formatTargetLabelOnly(r.targetChats || "both");
    const filterDetail = formatShiftFilterDetail(r);

    const card = document.createElement("div");
    card.className = "rule-card";
    card.innerHTML = `
      <div class="rule-info">
        <strong>${timingLabel} · <span style="color:var(--primary)">${destLabel}</span></strong>
        <span style="color:#cbd5e1;font-weight:600;">${filterDetail}</span>
        <span>${String(r.template || "").replace(/<[^>]+>/g, "").replace(/\*/g, "")}</span>
      </div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn btn-sm btn-edit-rule">Editar</button>
        <label style="font-size:0.82rem;display:flex;align-items:center;gap:4px;">
          <input type="checkbox" ${r.enabled ? "checked" : ""} /> Activa
        </label>
        <button type="button" class="btn btn-danger">Eliminar</button>
      </div>
    `;
    card.querySelector(".btn-edit-rule").addEventListener("click", () => {
      setRuleFormMode(r);
      document.querySelector(".add-rule-box")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
    card.querySelector("input[type=checkbox]").addEventListener("change", e => {
      rules[idx].enabled = e.target.checked;
      if (e.target.checked && !rules[idx].targetChats) {
        rules[idx].targetChats = "both";
      }
      saveState();
      renderActiveReminderShiftsTable();
    });
    card.querySelector(".btn-danger").addEventListener("click", () => {
      if (editingRuleId === r.id) setRuleFormMode(null);
      rules.splice(idx, 1);
      saveState();
      renderRules();
      renderActiveReminderShiftsTable();
    });
    list.appendChild(card);
  });
}

function formatPreviewMessage(tpl, cuando, includeDateDetail) {
  const fechaDetalle = includeDateDetail ? "lunes 30/11/2026" : "";
  return String(tpl || "")
    .replaceAll("{cuando}", cuando)
    .replaceAll("{fecha_detalle}", fechaDetalle)
    .replaceAll("{turno}", "TARDE")
    .replaceAll("{inicio}", "14:30")
    .replaceAll("{fin}", "22:30")
    .replaceAll("{trabajadora}", TARGET_WORKER)
    .replaceAll("{fecha}", "30/11/2026")
    .replace(/[ \t]+/g, " ")
    .replace(/\n[ \t]+/g, "\n")
    .trim();
}

function updatePreview() {
  const tplEl = document.getElementById("ruleTemplate");
  const typeEl = document.getElementById("ruleType");
  const daysEl = document.getElementById("ruleDaysBefore");
  const styleEl = document.getElementById("previewStyleSelect");
  const previewEl = document.getElementById("telegramPreviewMsg");
  if (!previewEl) return;

  const tpl = (tplEl ? tplEl.value : "") || VISUAL_PRESETS[0].template;
  const rType = typeEl ? typeEl.value : "exact_datetime";

  let cuando = "Mañana";
  let includeDateDetail = true;
  if (rType === "minutes_before") {
    cuando = "Hoy";
    includeDateDetail = false;
  } else if (rType === "exact_datetime") {
    cuando = "Hoy";
    includeDateDetail = true;
  } else if (rType === "days_before") {
    const d = Math.max(1, Number(daysEl ? daysEl.value : 1));
    cuando = d === 1 ? "Mañana" : `En ${d} días`;
    includeDateDetail = true;
  }

  const formatted = formatPreviewMessage(tpl, cuando, includeDateDetail)
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(/\*([^*]+)\*/g, "<b>$1</b>");

  const mode = styleEl ? styleEl.value : "classic";
  previewEl.classList.remove("tg-style-mono", "tg-style-card");
  if (mode === "mono") previewEl.classList.add("tg-style-mono");
  if (mode === "card") previewEl.classList.add("tg-style-card");

  previewEl.innerHTML = formatted;
}

function renderAllViews() {
  renderCalendarsGrid();
  renderShiftsTable();
  populateHighlightedSelect();
  renderRules();
  renderActiveReminderShiftsTable();
  updatePreview();
}

function projectCycles(startMondayIso, numWeeks, startCycleNum) {
  if (typeof CYCLES_1_3 === "undefined" || typeof CYCLES_4_6 === "undefined" || typeof MAP_1_3 === "undefined" || typeof MAP_4_6 === "undefined") {
    alert("No están cargadas las matrices de ciclos en data.js.");
    return;
  }
  const daysNames = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
  const rotOrder = [
    { label: "1 (6)", c1: 1, c2: 6 },
    { label: "2 (4)", c1: 2, c2: 4 },
    { label: "3 (5)", c1: 3, c2: 5 }
  ];
  const startIndex = Math.max(0, rotOrder.findIndex(x => x.c1 === Number(startCycleNum)));
  const [y, m, d] = String(startMondayIso || "2027-01-18").split("-").map(Number);
  const baseDate = new Date(Date.UTC(y, (m || 1) - 1, d || 1));

  const added = [];
  for (let w = 0; w < numWeeks; w++) {
    const rot = rotOrder[(startIndex + w) % 3];
    for (let dayIdx = 0; dayIdx < 7; dayIdx++) {
      const cur = new Date(baseDate.getTime() + (w * 7 + dayIdx) * 86400000);
      const iso = cur.toISOString().slice(0, 10);
      const [yy, mm, dd] = iso.split("-");
      const fechaEs = `${dd}/${mm}/${yy}`;

      ["MAÑANA", "TARDE"].forEach(tKey => {
        const hi = tKey === "MAÑANA" ? "06:30" : "14:30";
        const hf = tKey === "MAÑANA" ? "14:30" : "22:30";
        const turnoCap = tKey === "MAÑANA" ? "Mañana" : "Tarde";
        const w1 = MAP_1_3[CYCLES_1_3[rot.c1][tKey][dayIdx]];
        const w2 = MAP_4_6[CYCLES_4_6[rot.c2][tKey][dayIdx]];

        [w1, w2].forEach((trab, pos) => {
          const wName = String(trab || TARGET_WORKER).toUpperCase();
          const newId = `proj-${iso}-${tKey}-${pos}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          added.push({
            id: newId,
            fecha: iso,
            fecha_es: fechaEs,
            dia_semana: daysNames[dayIdx],
            ciclo: rot.label,
            turno: turnoCap,
            trabajadora: wName,
            hora_inicio: hi,
            hora_fin: hf,
            observaciones: "Proyección automática ciclo"
          });
          if (wName === TARGET_WORKER) selectedIds.add(newId);
        });
      });
    }
  }
  shifts = shifts.concat(added);
  saveState();
  const toEl = document.getElementById("filterTo");
  if (toEl && shifts.length > 0) toEl.value = shifts[shifts.length - 1].fecha;
  renderAllViews();
  alert(`Se han añadido ${added.length} turnos al cuadrante (${numWeeks} semanas).`);
  if (config.apiSecret && config.telegramChatId) {
    syncWithWorker(false);
  }
}

function handleFileUpload(file) {
  const reader = new FileReader();
  reader.onload = e => {
    const text = e.target.result;
    try {
      if (file.name.endsWith(".json")) {
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed)) {
          shifts = parsed.map((s, idx) => ({
            ...s,
            id: s.id || `json-${idx}`,
            fecha: normalizeIsoDate(s.fecha),
            fecha_es: s.fecha_es || formatEsDate(s.fecha),
            trabajadora: String(s.trabajadora || TARGET_WORKER).toUpperCase()
          }));
          ensureCoworkersRosterPresent();
          selectedIds = new Set(getAdyNaShifts().map(s => s.id));
          saveState();
          renderAllViews();
          alert(`JSON cargado con ${shifts.length} turnos.`);
        }
      } else {
        const lines = String(text || "").split(/\r?\n/).filter(l => l.trim());
        const sep = lines[0].includes(";") ? ";" : ",";
        const headers = lines[0].split(sep).map(h => h.trim());
        const idxIso = headers.findIndex(h => h.toLowerCase().includes("fecha_iso"));
        const idxFecha = headers.findIndex(h => h.toLowerCase() === "fecha");
        const idxDia = headers.findIndex(h => h.toLowerCase().includes("día"));
        const idxCiclo = headers.findIndex(h => h.toLowerCase().includes("ciclo"));
        const idxTurno = headers.findIndex(h => h.toLowerCase() === "turno");
        const idxTrab = headers.findIndex(h => h.toLowerCase().includes("trabajadora"));
        const idxIni = headers.findIndex(h => h.toLowerCase().includes("inicio"));
        const idxFin = headers.findIndex(h => h.toLowerCase().includes("fin"));
        const idxEstado = headers.findIndex(h => h.toLowerCase().includes("estado"));
        const idxObs = headers.findIndex(h => h.toLowerCase().includes("observaciones"));

        const imported = [];
        for (let i = 1; i < lines.length; i++) {
          const cols = lines[i].split(sep).map(c => c.trim());
          const estado = idxEstado >= 0 ? cols[idxEstado] : "";
          const obs = idxObs >= 0 ? cols[idxObs] : "";
          if (estado === "Tachado" || obs.toLowerCase().includes("rojo tachado")) continue;

          const trabVal = idxTrab >= 0 ? String(cols[idxTrab] || TARGET_WORKER).toUpperCase() : TARGET_WORKER;
          const iso = normalizeIsoDate(cols[idxIso] || cols[idxFecha]);
          const id = `csv-${i}-${Date.now()}`;
          imported.push({
            id,
            fecha: iso,
            fecha_es: cols[idxFecha] || formatEsDate(iso),
            dia_semana: cols[idxDia],
            ciclo: cols[idxCiclo],
            turno: cols[idxTurno],
            trabajadora: trabVal,
            hora_inicio: cols[idxIni],
            hora_fin: cols[idxFin],
            observaciones: obs
          });
        }
        if (imported.length > 0) {
          shifts = imported;
          ensureCoworkersRosterPresent();
          selectedIds = new Set(getAdyNaShifts().map(s => s.id));
          saveState();
          const fromEl = document.getElementById("filterFrom");
          const toEl = document.getElementById("filterTo");
          if (fromEl) fromEl.value = shifts[0].fecha;
          if (toEl) toEl.value = shifts[shifts.length - 1].fecha;
          renderAllViews();
          alert(`CSV importado correctamente: ${shifts.length} turnos activos.`);
        }
      }
    } catch (err) {
      alert("Error al leer el archivo: " + err.message);
    }
  };
  reader.readAsText(file, "UTF-8");
}

async function syncWithWorker(isTest = false) {
  const urlEl = document.getElementById("workerUrl");
  const secEl = document.getElementById("apiSecret");
  const cid1El = document.getElementById("telegramChatId");
  const cid2El = document.getElementById("telegramChatId2");
  const gcidEl = document.getElementById("googleClientId");
  const feedback = document.getElementById("syncFeedback");

  config.workerUrl = normalizeWorkerUrl(urlEl ? urlEl.value : config.workerUrl);
  config.apiSecret = secEl ? secEl.value.trim() : config.apiSecret;
  config.telegramChatId = cid1El ? cid1El.value.trim() : config.telegramChatId;
  config.telegramChatId2 = cid2El ? cid2El.value.trim() : config.telegramChatId2;
  config.googleClientId = gcidEl ? gcidEl.value.trim() : config.googleClientId;
  saveState();

  if (!config.workerUrl || !config.telegramChatId) {
    if (feedback) feedback.textContent = "⚠️ Introduce la URL del Worker y al menos el Chat ID1.";
    return;
  }

  const activeAdyNaShifts = getAdyNaShifts().filter(s => selectedIds.has(s.id));
  const shiftsToSync = activeAdyNaShifts.length > 0 ? activeAdyNaShifts : getAdyNaShifts();
  const chatIds = [config.telegramChatId, config.telegramChatId2].filter(Boolean);
  const enabledRules = rules.filter(r => r.enabled).map(normalizeRuleItem);

  const payload = {
    action: isTest ? "test" : "sync",
    chatId: config.telegramChatId,
    chatId2: config.telegramChatId2 || "",
    chatIds,
    highlightedShiftIds: Array.from(highlightedIds),
    workerName: TARGET_WORKER,
    googleClientId: config.googleClientId,
    timezone: "Europe/Madrid",
    rules: enabledRules,
    shifts: shiftsToSync
  };

  if (feedback) feedback.textContent = "Conectando con el Worker...";
  try {
    const res = await fetch(`${config.workerUrl}/api/sync`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${config.apiSecret}`
      },
      body: JSON.stringify(payload)
    });
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch (_) {
      throw new Error(`Respuesta no JSON del servidor (HTTP ${res.status}): ${text.slice(0, 80)}`);
    }
    if (!res.ok) throw new Error(data.error || "Error HTTP " + res.status);
    if (feedback) {
      feedback.textContent = isTest
        ? `✅ Mensaje de prueba enviado (${data.chatCount || chatIds.length} chat(s)).`
        : `✅ Sincronizados ${shiftsToSync.length} turnos de ADYNA en la nube (${chatIds.length} chat(s) y ${payload.rules.length} reglas).`;
    }
  } catch (err) {
    if (feedback) feedback.textContent = `❌ Error: ${err.message}`;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  applyVersionLabels();
  loadState();
  syncInputsFromConfig();
  updateRuleFieldsVisibility();
  renderAllViews();

  document.querySelectorAll(".tab-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
      document.querySelectorAll(".tab-panel").forEach(p => p.classList.remove("active"));
      btn.classList.add("active");
      const panel = document.getElementById(btn.dataset.tab);
      if (panel) panel.classList.add("active");
    });
  });

  if (sessionStorage.getItem("turnos_unlocked") === "1") {
    showAppView();
    if (config.apiSecret) {
      pullConfigFromCloud(config.apiSecret, config.workerUrl, true);
    }
  } else {
    showLockView("");
  }

  const bindClick = (id, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("click", fn);
  };

  bindClick("btnUnlock", handleUnlock);
  const unlockPass = document.getElementById("unlockPassword");
  if (unlockPass) {
    unlockPass.addEventListener("keydown", e => {
      if (e.key === "Enter") handleUnlock();
    });
  }

  bindClick("btnLockNow", () => {
    const passInput = document.getElementById("unlockPassword");
    if (passInput) passInput.value = "";
    showLockView("");
  });

  bindClick("btnPullCloud", () => pullConfigFromCloud(null, null, false));

  ["filterFrom", "filterTo"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("change", () => renderAllViews());
  });

  bindClick("btnNewShift", () => openShiftModal(null));
  bindClick("btnCancelShiftModal", closeShiftModal);
  bindClick("btnSaveShiftModal", saveShiftFromModal);
  bindClick("btnDeleteShiftModal", deleteShiftFromModal);

  bindClick("btnDownloadAll5", () => {
    const cals = buildFiveCalendarsData();
    cals.forEach((c, idx) => {
      setTimeout(() => triggerDownload(c.filename, c.ics), idx * 350);
    });
  });

  bindClick("btnConnectGoogle", () => {
    const box = document.getElementById("oauthBox");
    if (box) box.classList.toggle("hidden");
  });
  bindClick("btnGoogleAuth", initGoogleOAuth);
  bindClick("btnSyncFromGoogle", syncEventsFromGoogle);
  bindClick("btnPushToGoogle", pushAllFiveToGoogleCalendar);

  const icsInput = document.getElementById("gcalIcsFileInput");
  if (icsInput) {
    icsInput.addEventListener("change", e => {
      if (e.target.files && e.target.files[0]) handleDirectIcsToGoogle(e.target.files[0]);
    });
  }

  bindClick("btnSelectAllShifts", () => {
    getFilteredShifts().forEach(s => selectedIds.add(s.id));
    saveState();
    renderAllViews();
  });

  bindClick("btnDeselectAllShifts", () => {
    getFilteredShifts().forEach(s => selectedIds.delete(s.id));
    saveState();
    renderAllViews();
  });

  const chkMaster = document.getElementById("chkMaster");
  if (chkMaster) {
    chkMaster.addEventListener("change", e => {
      const check = e.target.checked;
      getFilteredShifts().forEach(s => check ? selectedIds.add(s.id) : selectedIds.delete(s.id));
      saveState();
      renderAllViews();
    });
  }

  const ruleTypeEl = document.getElementById("ruleType");
  if (ruleTypeEl) {
    ruleTypeEl.addEventListener("change", () => {
      updateRuleFieldsVisibility();
      updatePreview();
    });
  }

  const ruleFilterEl = document.getElementById("ruleShiftFilter");
  if (ruleFilterEl) {
    ruleFilterEl.addEventListener("change", () => {
      updateRuleFieldsVisibility();
    });
  }

  const ruleDaysEl = document.getElementById("ruleDaysBefore");
  if (ruleDaysEl) ruleDaysEl.addEventListener("input", updatePreview);

  const ruleTplEl = document.getElementById("ruleTemplate");
  if (ruleTplEl) ruleTplEl.addEventListener("input", updatePreview);

  const styleEl = document.getElementById("previewStyleSelect");
  if (styleEl) styleEl.addEventListener("change", updatePreview);

  bindClick("btnAddRule", () => {
    const type = document.getElementById("ruleType")?.value || "exact_datetime";
    const exactDate = document.getElementById("ruleExactDate")?.value || "";
    const daysBefore = Math.max(1, Number(document.getElementById("ruleDaysBefore")?.value || 1));
    const fixedTime = document.getElementById("ruleFixedTime")?.value || "14:00";
    const minutesBefore = Number(document.getElementById("ruleMinutes")?.value || 30);
    const shiftFilter = document.getElementById("ruleShiftFilter")?.value || "all";
    const targetChats = document.getElementById("ruleTargetChats")?.value || "both";
    const repeat = document.getElementById("ruleRepeat")?.value || "all_matching";
    const template = (document.getElementById("ruleTemplate")?.value || "").trim() || VISUAL_PRESETS[0].template;

    const hlSelect = document.getElementById("ruleHighlightedShifts");
    const chosenShiftIds = hlSelect
      ? Array.from(hlSelect.selectedOptions).map(o => o.value)
      : [];

    if (chosenShiftIds.length > 0) {
      chosenShiftIds.forEach(id => highlightedIds.add(id));
    }

    const updatedRuleData = {
      type,
      exactDate: type === "exact_datetime" ? exactDate : "",
      daysBefore: type === "days_before" ? daysBefore : (type === "day_before" ? 1 : 0),
      fixedTime,
      minutesBefore,
      shiftFilter,
      highlightedShiftIds: chosenShiftIds,
      targetChats,
      repeat,
      template
    };

    if (editingRuleId) {
      const idx = rules.findIndex(item => item.id === editingRuleId);
      if (idx >= 0) {
        rules[idx] = {
          ...rules[idx],
          ...updatedRuleData
        };
      }
      setRuleFormMode(null);
    } else {
      rules.push({
        id: "rule-" + Date.now(),
        enabled: true,
        ...updatedRuleData
      });
    }

    saveState();
    renderRules();
    renderActiveReminderShiftsTable();
  });

  bindClick("btnResetDefaultRules", () => {
    rules = JSON.parse(JSON.stringify(DEFAULT_RULES));
    setRuleFormMode(null);
    saveState();
    renderRules();
    renderActiveReminderShiftsTable();
  });

  bindClick("btnSyncWorker", () => syncWithWorker(false));
  bindClick("btnTestTelegram", () => syncWithWorker(true));

  const fileImportEl = document.getElementById("fileImportInput");
  if (fileImportEl) {
    fileImportEl.addEventListener("change", e => {
      if (e.target.files && e.target.files[0]) handleFileUpload(e.target.files[0]);
    });
  }

  bindClick("btnGenerateProjection", () => {
    const start = document.getElementById("projStart")?.value;
    const weeks = Number(document.getElementById("projWeeks")?.value || 6);
    const cyc = document.getElementById("projStartCycle")?.value || "3";
    if (start) projectCycles(start, weeks, cyc);
  });

  bindClick("btnResetSeed", () => {
    if (typeof SEED_SHIFTS !== "undefined" && Array.isArray(SEED_SHIFTS)) {
      shifts = SEED_SHIFTS.map((s, idx) => ({
        ...s,
        id: s.id || `shift-${idx}`,
        fecha: normalizeIsoDate(s.fecha),
        fecha_es: s.fecha_es || formatEsDate(s.fecha),
        trabajadora: String(s.trabajadora || TARGET_WORKER).toUpperCase()
      }));
      selectedIds = new Set(getAdyNaShifts().map(s => s.id));
      saveState();
      const fromEl = document.getElementById("filterFrom");
      const toEl = document.getElementById("filterTo");
      if (fromEl) fromEl.value = "2026-11-23";
      if (toEl) toEl.value = "2027-01-17";
      renderAllViews();
    }
  });
});
