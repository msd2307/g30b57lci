const BRIDGE_URL = "http://127.0.0.1:8766";
const btnScanDtc = document.getElementById("btnScanDtc");
const btnRegen = document.getElementById("btnRegen");
const btnClearDtc = document.getElementById("btnClearDtc");
const dtcBadge = document.getElementById("dtcBadge");
const statusText = document.getElementById("statusText");

const focusables = [btnScanDtc, btnRegen, btnClearDtc];
let focusIndex = 0;

function updateFocus() {
  focusables.forEach((el, idx) => el.classList.toggle("focused", idx === focusIndex));
}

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

function updateDtcBadge(codes) {
  if (!codes || codes.length === 0) {
    dtcBadge.classList.remove("has-errors");
    dtcBadge.textContent = "Ошибки DTC: чисто (0)";
  } else {
    dtcBadge.classList.add("has-errors");
    dtcBadge.textContent = `Ошибки (${codes.length}): ${codes.slice(0, 4).join(", ")}`;
  }
}

async function fetchTelemetry() {
  try {
    const res = await fetch(`${BRIDGE_URL}/telemetry`);
    const data = await res.json();
    renderData(data);
  } catch (e) {
    statusText.textContent = "Ожидание подключения к DoIP-мосту (telemetry_bridge.py)";
  }
}

async function callPost(endpoint, waitLabel) {
  statusText.textContent = waitLabel;
  try {
    const res = await fetch(`${BRIDGE_URL}/${endpoint}`, { method: "POST" });
    const data = await res.json();
    if (data.codes !== undefined) updateDtcBadge(data.codes);
    statusText.textContent = data.status;
  } catch (e) {
    statusText.textContent = "Нет связи с DoIP-мостом";
  }
}

btnScanDtc.addEventListener("click", () => {
  focusIndex = 0;
  updateFocus();
  callPost("scan_dtc", "Чтение ошибок по блокам DDE, EGS, BDC, DSC, DKOMBI...");
});

btnRegen.addEventListener("click", () => {
  focusIndex = 1;
  updateFocus();
  callPost("regen", "Отправка запроса принудительной регенерации DPF...");
});

btnClearDtc.addEventListener("click", () => {
  focusIndex = 2;
  updateFocus();
  callPost("clear_dtc", "Удаление всех ошибок DTC (UDS 0x10 0x03 -> 0x14 FF FF FF)...");
});

document.addEventListener("keydown", (e) => {
  if (e.key === "ArrowRight" || e.key === "ArrowDown") {
    focusIndex = (focusIndex + 1) % focusables.length;
    updateFocus();
  } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
    focusIndex = (focusIndex - 1 + focusables.length) % focusables.length;
    updateFocus();
  } else if (e.key === "Enter") {
    focusables[focusIndex].click();
  }
});

setInterval(fetchTelemetry, 500);
fetchTelemetry();
callPost("scan_dtc", "Первичная проверка ошибок при запуске...");
