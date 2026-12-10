const BRIDGE_URL = "http://127.0.0.1:8766";
const statusText = document.getElementById("statusText");

const tabs = Array.from(document.querySelectorAll(".tab-btn"));
const pages = Array.from(document.querySelectorAll(".page"));
const ecuCards = Array.from(document.querySelectorAll(".ecu-card"));

let currentPage = "pageTelemetry";
let focusIndex = 0;

function getPageFocusables() {
  if (currentPage === "pageTelemetry") {
    return [
      document.getElementById("tabTelemetry"),
      document.getElementById("tabDtc"),
      document.getElementById("btnToDtc"),
      document.getElementById("btnRegen")
    ];
  }
  return [
    document.getElementById("tabTelemetry"),
    document.getElementById("tabDtc"),
    ...ecuCards,
    document.getElementById("btnScanDtc"),
    document.getElementById("btnClearDtc")
  ];
}

function updateFocus() {
  document.querySelectorAll(".focused").forEach(el => el.classList.remove("focused"));
  const list = getPageFocusables();
  if (list[focusIndex]) list[focusIndex].classList.add("focused");
}

function switchPage(pageId) {
  currentPage = pageId;
  tabs.forEach(t => t.classList.toggle("active", t.dataset.page === pageId));
  pages.forEach(p => p.classList.toggle("active", p.id === pageId));
  focusIndex = 0;
  updateFocus();

  if (pageId === "pageDtc") {
    callPost("scan_dtc", "Сканирование ошибок по 7 блокам G30 LCI...");
  }
}

tabs.forEach(tab => {
  tab.addEventListener("click", () => switchPage(tab.dataset.page));
});

document.getElementById("btnToDtc").addEventListener("click", () => switchPage("pageDtc"));

function renderData(d) {
  document.getElementById("valOil").innerHTML = `${d.oil_temp}<span>°C</span>`;
  document.getElementById("valAtf").innerHTML = `${d.atf_temp}<span>°C</span>`;
  document.getElementById("valEgt").innerHTML = `${d.egt_temp}<span>°C</span>`;
  document.getElementById("valSoot").innerHTML = `${d.soot_mass}<span>г</span>`;
  document.getElementById("valBoost").innerHTML = `${d.boost_bar}<span>бар</span>`;
  document.getElementById("valCoolant").innerHTML = `${d.coolant_temp}<span>°C</span>`;
  document.getElementById("valVolt").textContent = `Бортсеть: ${d.voltage} В`;

  const regenEl = document.getElementById("regenStatus");
  regenEl.textContent = d.regen_active ? "РЕГЕНЕРАЦИЯ АКТИВНА" : "Регенерация: ожидание";
  regenEl.style.color = d.regen_active ? "#e60000" : "#7f8fa6";

  const pct = Math.min(100, Math.round((parseFloat(d.soot_mass) / 45.0) * 100));
  document.getElementById("sootBar").style.width = `${pct}%`;

  document.getElementById("cardOil").classList.toggle("warn", d.oil_temp > 115);
  document.getElementById("cardAtf").classList.toggle("warn", d.atf_temp > 105);
  document.getElementById("cardEgt").classList.toggle("warn", d.egt_temp > 580);
  document.getElementById("cardSoot").classList.toggle("warn", d.soot_mass > 35);
}

function renderDtcMap(ecuMap) {
  Object.entries(ecuMap).forEach(([ecuName, info]) => {
    const card = document.getElementById(`ecu_${ecuName}`);
    if (!card) return;
    card.classList.remove("ok", "fault");
    const st = card.querySelector(".ecu-status");
    const cd = card.querySelector(".ecu-codes");

    if (!info.online) {
      st.textContent = "Нет ответа";
      cd.textContent = "Коды: —";
    } else if (info.codes.length === 0) {
      card.classList.add("ok");
      st.textContent = "Ошибок нет";
      cd.textContent = "Память чиста";
    } else {
      card.classList.add("fault");
      st.textContent = `Ошибок: ${info.codes.length}`;
      cd.textContent = `Коды: ${info.codes.join(", ")}`;
    }
  });
}

async function fetchTelemetry() {
  if (currentPage !== "pageTelemetry") return;
  try {
    const res = await fetch(`${BRIDGE_URL}/telemetry`);
    const data = await res.json();
    renderData(data);
  } catch (e) {
    statusText.textContent = "Нет связи с DoIP-мостом (telemetry_bridge.py)";
  }
}

async function callPost(endpoint, waitLabel, payload = {}) {
  statusText.textContent = waitLabel;
  try {
    const res = await fetch(`${BRIDGE_URL}/${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.ecu_map) renderDtcMap(data.ecu_map);
    statusText.textContent = data.status;
  } catch (e) {
    statusText.textContent = "Нет связи с DoIP-мостом";
  }
}

document.getElementById("btnRegen").addEventListener("click", () => {
  callPost("regen", "Отправка запроса принудительной регенерации DPF...");
});

document.getElementById("btnScanDtc").addEventListener("click", () => {
  callPost("scan_dtc", "Сканирование ошибок по 7 блокам...");
});

document.getElementById("btnClearDtc").addEventListener("click", () => {
  callPost("clear_dtc", "Полная очистка ошибок по всем блокам (UDS 0x14 FF FF FF)...");
});

ecuCards.forEach(card => {
  card.addEventListener("click", () => {
    const ecu = card.dataset.ecu;
    callPost("clear_one", `Удаление ошибок в блоке ${ecu}...`, { ecu });
  });
});

document.addEventListener("keydown", (e) => {
  const list = getPageFocusables();
  if (e.key === "ArrowRight" || e.key === "ArrowDown") {
    focusIndex = (focusIndex + 1) % list.length;
    updateFocus();
  } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
    focusIndex = (focusIndex - 1 + list.length) % list.length;
    updateFocus();
  } else if (e.key === "Enter") {
    if (list[focusIndex]) list[focusIndex].click();
  }
});

updateFocus();
setInterval(fetchTelemetry, 500);
fetchTelemetry();
