const BRIDGE_URL = "http://127.0.0.1:8765";
let currentMode = null;
let focusIndex = 0;

const cards = Array.from(document.querySelectorAll(".card"));
const stopBtn = document.getElementById("stopBtn");
const speedRange = document.getElementById("speedRange");
const speedVal = document.getElementById("speedVal");
const statusText = document.getElementById("statusText");
const focusables = [...cards, stopBtn];

function updateFocus() {
  focusables.forEach((el, idx) => {
    el.classList.toggle("focused", idx === focusIndex);
  });
}

async function sendCommand(payload) {
  try {
    const res = await fetch(`${BRIDGE_URL}/command`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    statusText.textContent = data.status || "Команда отправлена";
  } catch (e) {
    statusText.textContent = "Ошибка связи с DoIP-мостом (проверь uds_bridge.py)";
  }
}

function selectMode(card) {
  cards.forEach(c => c.classList.remove("active"));
  card.classList.add("active");
  currentMode = card.dataset.mode;
  sendCommand({
    action: "start",
    mode: currentMode,
    interval_ms: parseInt(speedRange.value, 10)
  });
}

function stopStrobe() {
  cards.forEach(c => c.classList.remove("active"));
  currentMode = null;
  sendCommand({ action: "stop" });
}

cards.forEach((card, idx) => {
  card.addEventListener("click", () => {
    focusIndex = idx;
    updateFocus();
    selectMode(card);
  });
});

stopBtn.addEventListener("click", stopStrobe);

speedRange.addEventListener("input", () => {
  speedVal.textContent = speedRange.value;
  if (currentMode) {
    sendCommand({
      action: "update",
      mode: currentMode,
      interval_ms: parseInt(speedRange.value, 10)
    });
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key === "ArrowRight" || e.key === "ArrowDown") {
    focusIndex = (focusIndex + 1) % focusables.length;
    updateFocus();
  } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
    focusIndex = (focusIndex - 1 + focusables.length) % focusables.length;
    updateFocus();
  } else if (e.key === "Enter") {
    const target = focusables[focusIndex];
    if (target === stopBtn) stopStrobe();
    else selectMode(target);
  }
});
