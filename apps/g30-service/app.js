const BRIDGE_URL = "http://127.0.0.1:8767";
const btnScan = document.getElementById("btnScan");
const btnClear = document.getElementById("btnClear");
const statusText = document.getElementById("statusText");
const focusables = [btnScan, btnClear];
let focusIndex = 0;

function updateFocus() {
  focusables.forEach((el, idx) => el.classList.toggle("focused", idx === focusIndex));
}

function updateCards(results) {
  Object.entries(results).forEach(([addr, info]) => {
    const card = document.getElementById(`ecu_${addr}`);
    if (!card) return;
    card.classList.remove("ok", "fault");

    const statusEl = card.querySelector(".ecu-status");
    const codesEl = card.querySelector(".ecu-codes");

    if (!info.online) {
      statusEl.textContent = "Нет ответа от блока";
      codesEl.textContent = "Коды: —";
    } else if (info.codes.length === 0) {
      card.classList.add("ok");
      statusEl.textContent = "Ошибок нет (OK)";
      codesEl.textContent = "Коды: чисто";
    } else {
      card.classList.add("fault");
      statusEl.textContent = `Найдено ошибок: ${info.codes.length}`;
      codesEl.textContent = `Коды: ${info.codes.join(", ")}`;
    }
  });
}

async function runAction(endpoint, label) {
  statusText.textContent = label;
  try {
    const res = await fetch(`${BRIDGE_URL}/${endpoint}`, { method: "POST" });
    const data = await res.json();
    if (data.results) updateCards(data.results);
    statusText.textContent = data.status;
  } catch (e) {
    statusText.textContent = "Нет связи с service_bridge.py (проверь DoIP)";
  }
}

btnScan.addEventListener("click", () => runAction("scan", "Сканирование блоков DDE, EGS, BDC, FLM2, ATM2..."));
btnClear.addEventListener("click", () => runAction("clear", "Отправка команды очистки DTC по всем блокам..."));

document.addEventListener("keydown", (e) => {
  if (e.key === "ArrowRight" || e.key === "ArrowDown" || e.key === "ArrowLeft" || e.key === "ArrowUp") {
    focusIndex = (focusIndex + 1) % focusables.length;
    updateFocus();
  } else if (e.key === "Enter") {
    focusables[focusIndex].click();
  }
});

// Автосканирование при открытии экрана
runAction("scan", "Автоматическая проверка блоков при запуске...");
