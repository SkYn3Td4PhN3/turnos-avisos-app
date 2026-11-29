// v1.1.0 - Turnos & Avisos Bot PWA Controller (Google Calendar API + 5x ICS + Telegram Worker + PIN Lock)
const STORAGE_KEYS = {
  SHIFTS: "turnos_pwa_shifts_v1",
  SELECTED: "turnos_pwa_selected_v1",
  RULES: "turnos_pwa_rules_v1",
  CONFIG: "turnos_pwa_config_v1",
  PIN_HASH: "turnos_pwa_pin_hash_v1"
};

const DEFAULT_RULES = [
  {
    id: "rule-1",
    enabled: true,
    type: "day_before",
    fixedTime: "14:00",
    minutesBefore: 0,
    repeat: "all_matching",
    template: "Recuerda: {cuando} turno de {turno} de {inicio} a {fin}"
  },
  {
    id: "rule-2",
    enabled: true,
    type: "day_before",
    fixedTime: "20:00",
    minutesBefore: 0,
    repeat: "all_matching",
    template: "Recuerda: {cuando} turno de {turno} de {inicio} a {fin}"
  },
  {
    id: "rule-3",
    enabled: true,
    type: "minutes_before",
    fixedTime: "",
    minutesBefore: 30,
    repeat: "all_matching",
    template: "Aviso 30 min antes: Hoy turno de {turno} de {inicio} a {fin}"
  }
];

let shifts = [];
let selectedIds = new Set();
let rules = [];
let config = { workerUrl: "", apiSecret: "", telegramChatId: "", googleClientId: "" };
let googleAccessToken = null;
let googleCalendarsList = [];

async function sha256Hex(str) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
}

async function handleUnlock() {
  const inputVal = document.getElementById("unlockPassword").value.trim();
  const errEl = document.getElementById("lockError");
  if (!inputVal || inputVal.length < 4) {
    errEl.textContent = "Introduce una clave de al menos 4 caracteres.";
    return;
  }

  const storedHash = localStorage.getItem(STORAGE_KEYS.PIN_HASH);
  const enteredHash = await sha256Hex(inputVal);

  if (config.workerUrl) {
    try {
      const res = await fetch(`${config.workerUrl.replace(/\/$/, "")}/api/verify`, {
        method: "POST",
        headers: { "Authorization": `Bearer ${inputVal}` }
      });
      if (res.status === 401) {
        errEl.textContent = "❌ Clave incorrecta respecto al Worker configurado.";
        return;
      }
    } catch (_) {}
  }

  if (!storedHash) {
    localStorage.setItem(STORAGE_KEYS.PIN_HASH, enteredHash);
    config.apiSecret = inputVal;
    saveState();
  } else if (storedHash !== enteredHash) {
    errEl.textContent = "❌ Clave incorrecta.";
    return;
  }

  sessionStorage.setItem("turnos_unlocked", "1");
  document.getElementById("lockScreen").classList.add("hidden");
  document.getElementById("appShell").classList.remove("hidden");
  if (!document.getElementById("apiSecret").value) {
    document.getElementById("apiSecret").value = inputVal;
  }
}

function loadState() {
  const savedShifts = localStorage.getItem(STORAGE_KEYS.SHIFTS);
  shifts = savedShifts ? JSON.parse(savedShifts) : [...SEED_SHIFTS];

  const savedSelected = localStorage.getItem(STORAGE_KEYS.SELECTED);
  if (savedSelected) {
    selectedIds = new Set(JSON.parse(savedSelected));
  } else {
    selectedIds = new Set(shifts.map(s => s.id));
  }

  const savedRules = localStorage.getItem(STORAGE_KEYS.RULES);
  rules = savedRules ? JSON.parse(savedRules) : JSON.parse(JSON.stringify(DEFAULT_RULES));

  const savedCfg = localStorage.getItem(STORAGE_KEYS.CONFIG);
  if (savedCfg) config = { ...config, ...JSON.parse(savedCfg) };
}

function saveState() {
  localStorage.setItem(STORAGE_KEYS.SHIFTS, JSON.stringify(shifts));
  localStorage.setItem(STORAGE_KEYS.SELECTED, JSON.stringify(Array.from(selectedIds)));
  localStorage.setItem(STORAGE_KEYS.RULES, JSON.stringify(rules));
  localStorage.setItem(STORAGE_KEYS.CONFIG, JSON.stringify(config));
  document.getElementById("statusPill").textContent = `${shifts.length} turnos activos`;
}

document.querySelectorAll(".tab-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach(p => p.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(btn.dataset.tab).classList.add("active");
  });
});

function getFilteredShifts() {
  const from = document.getElementById("filterFrom").value;
  const to = document.getElementById("filterTo").value;
  return shifts.filter(s => (!from || s.fecha >= from) && (!to || s.fecha <= to));
}

function addOneDay(isoDate) {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  return dt.toISOString().slice(0, 10);
}

function buildFiveCalendarsData() {
  const worker = document.getElementById("workerSelect").value;
  const activeFiltered = getFilteredShifts().filter(s => selectedIds.has(s.id));

  const workerShifts = activeFiltered.filter(s => s.trabajadora === worker);
  const othersShifts = activeFiltered.filter(s => s.trabajadora !== worker);

  const byDate = {};
  workerShifts.forEach(s => {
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
      desc: "Eventos de día completo solo los días de mañana.",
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
      desc: "Eventos de día completo solo los días de tarde.",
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
      desc: "Eventos de día completo cuando trabaja mañana y tarde.",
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
      count: workerShifts.length,
      desc: "Turnos con hora exacta de entrada y salida.",
      filename: `${worker.toLowerCase()}_4_horario_exacto.ics`,
      isAllDay: false,
      events: workerShifts,
      ics: generateTimedIcs(`${worker} - Horarios`, workerShifts, false)
    },
    {
      key: "equipo",
      defaultCalName: `Turnos Equipo (Sin ${worker})`,
      title: `5. Equipo (Sin ${worker})`,
      color: "#94a3b8",
      count: othersShifts.length,
      desc: "Turnos con hora del resto de compañeras.",
      filename: `5_turnos_equipo_sin_${worker.toLowerCase()}.ics`,
      isAllDay: false,
      events: othersShifts,
      ics: generateTimedIcs(`Turnos Equipo (Sin ${worker})`, othersShifts, true)
    }
  ];
}

function initGoogleOAuth() {
  const clientId = document.getElementById("googleClientId").value.trim();
  const statusEl = document.getElementById("oauthStatus");
  if (!clientId) {
    statusEl.textContent = "⚠️ Pega primero tu Google OAuth Client ID.";
    return;
  }
  config.googleClientId = clientId;
  saveState();

  if (!window.google || !google.accounts || !google.accounts.oauth2) {
    statusEl.textContent = "⚠️ No se pudo cargar Google Identity Services (revisa conexión a internet).";
    return;
  }

  const tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: clientId,
    scope: "https://www.googleapis.com/auth/calendar",
    callback: async (tokenResponse) => {
      if (tokenResponse.error) {
        statusEl.textContent = "❌ Error OAuth: " + tokenResponse.error;
        return;
      }
      googleAccessToken = tokenResponse.access_token;
      statusEl.textContent = "Cargando tus calendarios de Google...";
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
    mapGrid.innerHTML = "";
    const fiveCals = buildFiveCalendarsData();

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

    document.getElementById("googleCalMappingBox").classList.remove("hidden");
    statusEl.textContent = `✅ Conectado (${googleCalendarsList.length} calendarios encontrados).`;
  } catch (err) {
    statusEl.textContent = "❌ " + err.message;
  }
}

async function pushAllFiveToGoogleCalendar() {
  const statusEl = document.getElementById("oauthStatus");
  if (!googleAccessToken) {
    statusEl.textContent = "⚠️ Autoriza primero tu cuenta de Google.";
    return;
  }

  const fiveCals = buildFiveCalendarsData();
  const selects = document.querySelectorAll(".gcal-map-select");
  const mapping = {};
  selects.forEach(sel => { mapping[sel.dataset.calKey] = sel.value; });

  let totalInserted = 0;
  statusEl.textContent = "Subiendo eventos a Google Calendar... Por favor espera.";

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

      for (const ev of fc.events) {
        let gEvent;
        if (fc.isAllDay) {
          gEvent = {
            summary: ev.title,
            description: ev.desc,
            transparency: "transparent",
            start: { date: ev.fecha },
            end: { date: addOneDay(ev.fecha) }
          };
        } else {
          const descParts = [`Turno: ${ev.turno}`, `Ciclo: ${ev.ciclo}`, `Día: ${ev.dia_semana}`];
          if (ev.observaciones) descParts.push(`Obs: ${ev.observaciones}`);
          gEvent = {
            summary: `Turno ${ev.turno} - ${ev.trabajadora}`,
            description: descParts.join(" | "),
            start: { dateTime: `${ev.fecha}T${ev.hora_inicio}:00`, timeZone: "Europe/Madrid" },
            end: { dateTime: `${ev.fecha}T${ev.hora_fin}:00`, timeZone: "Europe/Madrid" }
          };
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
        totalInserted++;
        if (totalInserted % 10 === 0) {
          statusEl.textContent = `Subiendo eventos... (${totalInserted} insertados)`;
        }
      }
    }
    statusEl.textContent = `🎉 ¡Completado! Se han insertado ${totalInserted} eventos directamente en tus 5 calendarios de Google.`;
  } catch (err) {
    statusEl.textContent = `❌ Error tras insertar ${totalInserted} eventos: ${err.message}`;
  }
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
    const ymdStart = it.fecha.replace(/-/g, "");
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
    const ymd = s.fecha.replace(/-/g, "");
    const hi = s.hora_inicio.replace(":", "") + "00";
    const hf = s.hora_fin.replace(":", "") + "00";
    const summary = `Turno ${s.turno} - ${s.trabajadora}`;
    const parts = [];
    if (includeWorkerInDesc) parts.push(`Trabajadora: ${s.trabajadora}`);
    parts.push(`Turno: ${s.turno}`, `Ciclo: ${s.ciclo}`, `Día: ${s.dia_semana}`);
    if (s.observaciones) parts.push(`Obs: ${s.observaciones}`);

    lines.push(
      "BEGIN:VEVENT",
      `UID:shift-${ymd}-${hi}-${s.trabajadora.toLowerCase()}-${idx + 1}@turnosbot.pwa`,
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

function renderCalendarsGrid() {
  const cals = buildFiveCalendarsData();
  const grid = document.getElementById("calCardsGrid");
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
  const filtered = getFilteredShifts();
  const tbody = document.getElementById("shiftsTbody");
  tbody.innerHTML = "";

  filtered.forEach(s => {
    const tr = document.createElement("tr");
    const checked = selectedIds.has(s.id) ? "checked" : "";
    tr.innerHTML = `
      <td><input type="checkbox" class="row-chk" data-id="${s.id}" ${checked} /></td>
      <td>${s.fecha_es}</td>
      <td>${s.dia_semana}</td>
      <td><strong>${s.trabajadora}</strong></td>
      <td>${s.turno}</td>
      <td>${s.hora_inicio} - ${s.hora_fin}</td>
      <td>${s.ciclo}</td>
      <td>${s.observaciones || "-"}</td>
    `;
    tr.querySelector(".row-chk").addEventListener("change", e => {
      if (e.target.checked) selectedIds.add(s.id);
      else selectedIds.delete(s.id);
      saveState();
      updateSelectedBadge();
      renderCalendarsGrid();
    });
    tbody.appendChild(tr);
  });
  updateSelectedBadge();
}

function updateSelectedBadge() {
  const filtered = getFilteredShifts();
  const count = filtered.filter(s => selectedIds.has(s.id)).length;
  document.getElementById("selectedCountBadge").textContent = `${count} de ${filtered.length} seleccionados`;
}

function renderRules() {
  const list = document.getElementById("rulesList");
  list.innerHTML = "";
  rules.forEach((r, idx) => {
    const timingLabel = r.type === "day_before"
      ? `Día anterior a las ${r.fixedTime}h`
      : r.type === "minutes_before"
      ? `${r.minutesBefore} minutos antes del inicio`
      : `Mismo día a las ${r.fixedTime}h`;
    const repeatLabel = r.repeat === "all_matching" ? "Se repite en cada turno seleccionado" : "Solo una vez";

    const card = document.createElement("div");
    card.className = "rule-card";
    card.innerHTML = `
      <div class="rule-info">
        <strong>${timingLabel} · <span style="color:var(--primary)">${repeatLabel}</span></strong>
        <span>Plantilla: "${r.template}"</span>
      </div>
      <div style="display:flex;align-items:center;gap:8px;">
        <label style="font-size:0.82rem;display:flex;align-items:center;gap:4px;">
          <input type="checkbox" ${r.enabled ? "checked" : ""} /> Activa
        </label>
        <button class="btn btn-danger">Eliminar</button>
      </div>
    `;
    card.querySelector("input[type=checkbox]").addEventListener("change", e => {
      rules[idx].enabled = e.target.checked;
      saveState();
    });
    card.querySelector(".btn-danger").addEventListener("click", () => {
      rules.splice(idx, 1);
      saveState();
      renderRules();
    });
    list.appendChild(card);
  });
}

function updatePreview() {
  const tpl = document.getElementById("ruleTemplate").value || "Recuerda: {cuando} turno de {turno} de {inicio} a {fin}";
  const rType = document.getElementById("ruleType").value;
  const cuando = rType === "day_before" ? "Mañana" : "Hoy";
  const rendered = tpl
    .replaceAll("{cuando}", cuando)
    .replaceAll("{turno}", "tarde")
    .replaceAll("{inicio}", "14:30")
    .replaceAll("{fin}", "22:30")
    .replaceAll("{trabajadora}", document.getElementById("workerSelect").value)
    .replaceAll("{fecha}", "14/01/2027");
  document.getElementById("telegramPreviewMsg").textContent = rendered;
}

function projectCycles(startMondayIso, numWeeks, startCycleNum) {
  const daysNames = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
  const rotOrder = [
    { label: "1 (6)", c1: 1, c2: 6 },
    { label: "2 (4)", c1: 2, c2: 4 },
    { label: "3 (5)", c1: 3, c2: 5 }
  ];
  const startIndex = rotOrder.findIndex(x => x.c1 === Number(startCycleNum));
  const [y, m, d] = startMondayIso.split("-").map(Number);
  const baseDate = new Date(Date.UTC(y, m - 1, d));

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
          const newId = `proj-${iso}-${tKey}-${pos}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          added.push({
            id: newId,
            fecha: iso,
            fecha_es: fechaEs,
            dia_semana: daysNames[dayIdx],
            ciclo: rot.label,
            turno: turnoCap,
            trabajadora: trab,
            hora_inicio: hi,
            hora_fin: hf,
            observaciones: "Proyección automática ciclo"
          });
          selectedIds.add(newId);
        });
      });
    }
  }
  shifts = shifts.concat(added);
  saveState();
  document.getElementById("filterTo").value = shifts[shifts.length - 1].fecha;
  renderShiftsTable();
  renderCalendarsGrid();
  alert(`Se han añadido ${added.length} turnos (${numWeeks} semanas) hasta el ${shifts[shifts.length - 1].fecha_es}.`);
}

function handleFileUpload(file) {
  const reader = new FileReader();
  reader.onload = e => {
    const text = e.target.result;
    try {
      if (file.name.endsWith(".json")) {
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed)) {
          shifts = parsed;
          selectedIds = new Set(shifts.map(s => s.id));
          saveState();
          renderShiftsTable();
          renderCalendarsGrid();
          alert(`JSON cargado con ${shifts.length} turnos.`);
        }
      } else {
        const lines = text.split(/\r?\n/).filter(l => l.trim());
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

          const id = `csv-${i}-${Date.now()}`;
          imported.push({
            id,
            fecha: cols[idxIso],
            fecha_es: cols[idxFecha],
            dia_semana: cols[idxDia],
            ciclo: cols[idxCiclo],
            turno: cols[idxTurno],
            trabajadora: cols[idxTrab].toUpperCase(),
            hora_inicio: cols[idxIni],
            hora_fin: cols[idxFin],
            observaciones: obs
          });
        }
        if (imported.length > 0) {
          shifts = imported;
          selectedIds = new Set(shifts.map(s => s.id));
          saveState();
          document.getElementById("filterFrom").value = shifts[0].fecha;
          document.getElementById("filterTo").value = shifts[shifts.length - 1].fecha;
          renderShiftsTable();
          renderCalendarsGrid();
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
  config.workerUrl = document.getElementById("workerUrl").value.trim().replace(/\/$/, "");
  config.apiSecret = document.getElementById("apiSecret").value.trim();
  config.telegramChatId = document.getElementById("telegramChatId").value.trim();
  saveState();

  const feedback = document.getElementById("syncFeedback");
  if (!config.workerUrl || !config.telegramChatId) {
    feedback.textContent = "⚠️ Introduce la URL de tu Cloudflare Worker y el Chat ID de Telegram.";
    return;
  }

  const workerName = document.getElementById("workerSelect").value;
  const activeShifts = shifts.filter(s => selectedIds.has(s.id) && s.trabajadora === workerName);

  const payload = {
    action: isTest ? "test" : "sync",
    chatId: config.telegramChatId,
    workerName,
    timezone: "Europe/Madrid",
    rules: rules.filter(r => r.enabled),
    shifts: activeShifts
  };

  feedback.textContent = "Conectando con el Worker...";
  try {
    const res = await fetch(`${config.workerUrl}/api/sync`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${config.apiSecret}`
      },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Error HTTP " + res.status);
    feedback.textContent = isTest
      ? "✅ Mensaje de prueba enviado a Telegram."
      : `✅ Sincronizados ${activeShifts.length} turnos de ${workerName} y ${payload.rules.length} reglas activas.`;
  } catch (err) {
    feedback.textContent = `❌ Error: ${err.message}`;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  loadState();

  if (sessionStorage.getItem("turnos_unlocked") === "1") {
    document.getElementById("lockScreen").classList.add("hidden");
    document.getElementById("appShell").classList.remove("hidden");
  }

  document.getElementById("btnUnlock").addEventListener("click", handleUnlock);
  document.getElementById("unlockPassword").addEventListener("keydown", e => {
    if (e.key === "Enter") handleUnlock();
  });
  document.getElementById("btnLockNow").addEventListener("click", () => {
    sessionStorage.removeItem("turnos_unlocked");
    document.getElementById("unlockPassword").value = "";
    document.getElementById("appShell").classList.add("hidden");
    document.getElementById("lockScreen").classList.remove("hidden");
  });

  document.getElementById("workerUrl").value = config.workerUrl;
  document.getElementById("apiSecret").value = config.apiSecret;
  document.getElementById("telegramChatId").value = config.telegramChatId;
  document.getElementById("googleClientId").value = config.googleClientId;

  renderCalendarsGrid();
  renderShiftsTable();
  renderRules();
  updatePreview();

  ["workerSelect", "filterFrom", "filterTo"].forEach(id => {
    document.getElementById(id).addEventListener("change", () => {
      renderCalendarsGrid();
      renderShiftsTable();
      updatePreview();
    });
  });

  document.getElementById("btnDownloadAll5").addEventListener("click", () => {
    const cals = buildFiveCalendarsData();
    cals.forEach((c, idx) => {
      setTimeout(() => triggerDownload(c.filename, c.ics), idx * 350);
    });
  });

  document.getElementById("btnConnectGoogle").addEventListener("click", () => {
    document.getElementById("oauthBox").classList.toggle("hidden");
  });
  document.getElementById("btnGoogleAuth").addEventListener("click", initGoogleOAuth);
  document.getElementById("btnPushToGoogle").addEventListener("click", pushAllFiveToGoogleCalendar);

  document.getElementById("btnSelectAllShifts").addEventListener("click", () => {
    getFilteredShifts().forEach(s => selectedIds.add(s.id));
    saveState();
    renderShiftsTable();
    renderCalendarsGrid();
  });

  document.getElementById("btnDeselectAllShifts").addEventListener("click", () => {
    getFilteredShifts().forEach(s => selectedIds.delete(s.id));
    saveState();
    renderShiftsTable();
    renderCalendarsGrid();
  });

  document.getElementById("chkMaster").addEventListener("change", e => {
    const check = e.target.checked;
    getFilteredShifts().forEach(s => check ? selectedIds.add(s.id) : selectedIds.delete(s.id));
    saveState();
    renderShiftsTable();
    renderCalendarsGrid();
  });

  document.getElementById("ruleType").addEventListener("change", e => {
    const isMins = e.target.value === "minutes_before";
    document.getElementById("ruleMinsField").classList.toggle("hidden", !isMins);
    document.getElementById("ruleTimeField").classList.toggle("hidden", isMins);
    updatePreview();
  });

  document.getElementById("ruleTemplate").addEventListener("input", updatePreview);

  document.getElementById("btnAddRule").addEventListener("click", () => {
    const type = document.getElementById("ruleType").value;
    rules.push({
      id: "rule-" + Date.now(),
      enabled: true,
      type,
      fixedTime: document.getElementById("ruleFixedTime").value || "14:00",
      minutesBefore: Number(document.getElementById("ruleMinutes").value || 30),
      repeat: document.getElementById("ruleRepeat").value,
      template: document.getElementById("ruleTemplate").value.trim()
    });
    saveState();
    renderRules();
  });

  document.getElementById("btnResetDefaultRules").addEventListener("click", () => {
    rules = JSON.parse(JSON.stringify(DEFAULT_RULES));
    saveState();
    renderRules();
  });

  document.getElementById("btnSyncWorker").addEventListener("click", () => syncWithWorker(false));
  document.getElementById("btnTestTelegram").addEventListener("click", () => syncWithWorker(true));

  document.getElementById("fileImportInput").addEventListener("change", e => {
    if (e.target.files[0]) handleFileUpload(e.target.files[0]);
  });

  document.getElementById("btnGenerateProjection").addEventListener("click", () => {
    const start = document.getElementById("projStart").value;
    const weeks = Number(document.getElementById("projWeeks").value || 6);
    const cyc = document.getElementById("projStartCycle").value;
    if (start) projectCycles(start, weeks, cyc);
  });

  document.getElementById("btnResetSeed").addEventListener("click", () => {
    shifts = [...SEED_SHIFTS];
    selectedIds = new Set(shifts.map(s => s.id));
    saveState();
    document.getElementById("filterFrom").value = "2026-11-23";
    document.getElementById("filterTo").value = "2027-01-17";
    renderShiftsTable();
    renderCalendarsGrid();
  });
});
