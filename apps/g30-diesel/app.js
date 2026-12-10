const BRIDGE_URL = "http://127.0.0.1:8766";
const btnRegen = document.getElementById("btnRegen");
const statusText = document.getElementById("statusText");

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

async function fetchTelemetry() {
  try {
    const res = await fetch(`${BRIDGE_URL}/telemetry`);
    const data = await res.json();
    renderData(data);
    statusText.textContent = "DDE (0x12) • EGS (0x18) • Данные актуальны";
  } catch (e) {
    statusText.textContent = "Нет ответа от telemetry_bridge.py (проверь связь с DoIP)";
  }
}

btnRegen.addEventListener("click", async () => {
  try {
    const res = await fetch(`${BRIDGE_URL}/regen`, { method: "POST" });
    const data = await res.json();
    statusText.textContent = data.status;
  } catch (e) {
    statusText.textContent = "Ошибка отправки запроса регенерации DPF";
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    btnRegen.click();
  }
});

setInterval(fetchTelemetry, 500);
fetchTelemetry();
