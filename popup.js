const message = document.getElementById("message");
const list = document.getElementById("shortcut-list");

let fillValues = {};

loadShortcuts();

async function loadShortcuts() {
  try {
    const response = await fetch("customFill.json");
    fillValues = await response.json();
    renderShortcuts();
  } catch (error) {
    message.textContent = `Could not load shortcuts: ${error.message || error}`;
  }
}

function renderShortcuts() {
  list.replaceChildren();

  const rows = Object.entries(fillValues)
    .filter(([key, value]) => key && typeof value === "string")
    .sort(([left], [right]) => left.localeCompare(right));

  for (const [key, value] of rows) {
    const row = document.createElement("div");
    row.className = "shortcut-row";

    const keyCell = document.createElement("div");
    keyCell.className = "shortcut-key";
    keyCell.textContent = key;

    const valueCell = document.createElement("div");
    valueCell.className = "shortcut-value";
    valueCell.textContent = value;

    row.append(keyCell, valueCell);
    list.append(row);
  }
}
