const BRIDGE_URL = "http://127.0.0.1:8768";
const cards = Array.from(document.querySelectorAll(".color-card"));
const btnApplyRgb = document.getElementById("btnApplyRgb");
const btnReset = document.getElementById("btnReset");
const rangeR = document.getElementById("rangeR");
const rangeG = document.getElementById("rangeG");
const rangeB = document.getElementById("rangeB");
const rgbPreview = document.getElementById("rgbPreview");
const brightRange = document.getElementById("brightRange");
const brightVal = document.getElementById("brightVal");
const statusText = document.getElementById("statusText");

const focusables = [...cards, btnApplyRgb, btnReset];
let focusIndex = 0;

function updateFocus() {
  focusables.forEach((el, i) => el.classList.toggle("focused", i === focusIndex));
}

function updatePreview() {
  const r = rangeR.value;
  const g = rangeG.value;
  const b = rangeB.value;
  rgbPreview.style.background = `rgb(${r}, ${g}, ${b})`;
  rgbPreview.textContent = `RGB(${r}, ${g}, ${b})`;
}

async function sendAmbient(payload) {
  try {
    const res = await fetch(`${BRIDGE_URL}/ambient`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    statusText.textContent = data.status;
  } catch (e) {
    statusText.textContent = "Нет связи с ambient_bridge.py (проверь BDC 0x40)";
  }
}

cards.forEach((card, idx) => {
  card.addEventListener("click", () => {
    focusIndex = idx;
    updateFocus();
    cards.forEach(c => c.classList.remove("active"));
    card.classList.add("active");

    rangeR.value = card.dataset.r;
    rangeG.value = card.dataset.g;
    rangeB.value = card.dataset.b;
    updatePreview();

    sendAmbient({
      action: "set",
      preset: card.dataset.preset,
      r: parseInt(rangeR.value, 10),
      g: parseInt(rangeG.value, 10),
      b: parseInt(rangeB.value, 10),
      brightness: parseInt(brightRange.value, 10)
    });
  });
});

[rangeR, rangeG, rangeB].forEach(inp => inp.addEventListener("input", updatePreview));

btnApplyRgb.addEventListener("click", () => {
  cards.forEach(c => c.classList.remove("active"));
  sendAmbient({
    action: "set",
    preset: "custom",
    r: parseInt(rangeR.value, 10),
    g: parseInt(rangeG.value, 10),
    b: parseInt(rangeB.value, 10),
    brightness: parseInt(brightRange.value, 10)
  });
});

brightRange.addEventListener("input", () => {
  brightVal.textContent = brightRange.value;
  sendAmbient({
    action: "brightness",
    r: parseInt(rangeR.value, 10),
    g: parseInt(rangeG.value, 10),
    b: parseInt(rangeB.value, 10),
    brightness: parseInt(brightRange.value, 10)
  });
});

btnReset.addEventListener("click", () => {
  cards.forEach(c => c.classList.remove("active"));
  sendAmbient({ action: "reset" });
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
