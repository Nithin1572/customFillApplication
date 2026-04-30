const TEXT_INPUT_TYPES = new Set([
  "email",
  "password",
  "search",
  "tel",
  "text",
  "url"
]);

let shortcuts = [];
let fillValues = {};
let isReplacing = false;

loadShortcuts();
addCustomFillControls();

document.addEventListener("input", handleInput, true);
document.addEventListener("keyup", handleInput, true);
document.addEventListener("compositionstart", () => {
  isReplacing = true;
}, true);
document.addEventListener("compositionend", (event) => {
  isReplacing = false;
  handleInput(event);
}, true);

async function loadShortcuts() {
  try {
    const response = await fetch(chrome.runtime.getURL("customFill.json"));
    const fillMap = await response.json();

    fillValues = fillMap;
    setShortcuts(fillValues);
  } catch (error) {
    console.warn("Custom Fill could not load customFill.json", error);
  }
}

function setShortcuts(fillMap) {
  shortcuts = Object.entries(fillMap)
    .filter(([key, value]) => key && typeof value === "string")
    .sort(([left], [right]) => right.length - left.length);
}

function handleInput(event) {
  if (isReplacing || shortcuts.length === 0) {
    return;
  }

  const field = event.target;

  if (isTextField(field)) {
    replaceInTextField(field);
    return;
  }

  const editable = field.closest?.("[contenteditable]");
  if (editable?.getAttribute("contenteditable")?.toLowerCase() === "false") {
    return;
  }

  if (editable) {
    replaceInContentEditable(editable);
  }
}

function isTextField(field) {
  if (field instanceof HTMLTextAreaElement) {
    return true;
  }

  if (!(field instanceof HTMLInputElement)) {
    return false;
  }

  return TEXT_INPUT_TYPES.has((field.type || "text").toLowerCase());
}

function replaceInTextField(field) {
  const start = field.selectionStart;
  const end = field.selectionEnd;

  if (start === null || end === null || start !== end) {
    return;
  }

  const textBeforeCursor = field.value.slice(0, start);
  const match = shortcuts.find(([key]) => textBeforeCursor.endsWith(key));

  if (!match || shouldSkipShortcut(field.value, match[0], start)) {
    return;
  }

  const [key, value] = match;

  try {
    isReplacing = true;
    field.setRangeText(value, start - key.length, start, "end");
    field.dispatchEvent(new InputEvent("input", {
      bubbles: true,
      cancelable: false,
      data: value,
      inputType: "insertReplacementText"
    }));
  } finally {
    isReplacing = false;
  }
}

function replaceInContentEditable(editable) {
  const selection = window.getSelection();

  if (!selection || selection.rangeCount === 0 || !selection.isCollapsed) {
    return;
  }

  const caretRange = selection.getRangeAt(0);

  if (!editable.contains(caretRange.startContainer)) {
    return;
  }

  const beforeRange = caretRange.cloneRange();
  beforeRange.selectNodeContents(editable);
  beforeRange.setEnd(caretRange.startContainer, caretRange.startOffset);

  const textBeforeCursor = beforeRange.toString();
  const match = shortcuts.find(([key]) => textBeforeCursor.endsWith(key));

  if (!match || shouldSkipShortcut(editable.textContent || "", match[0], textBeforeCursor.length)) {
    return;
  }

  const [key, value] = match;
  const endOffset = textBeforeCursor.length;
  const startOffset = endOffset - key.length;
  const replacementRange = createCharacterRange(editable, startOffset, endOffset);

  if (!replacementRange) {
    return;
  }

  try {
    isReplacing = true;
    replacementRange.deleteContents();

    const textNode = document.createTextNode(value);
    replacementRange.insertNode(textNode);

    const nextCaretRange = document.createRange();
    nextCaretRange.setStart(textNode, value.length);
    nextCaretRange.collapse(true);
    selection.removeAllRanges();
    selection.addRange(nextCaretRange);

    editable.dispatchEvent(new InputEvent("input", {
      bubbles: true,
      cancelable: false,
      data: value,
      inputType: "insertReplacementText"
    }));
  } finally {
    isReplacing = false;
  }
}

function createCharacterRange(root, startOffset, endOffset) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let currentOffset = 0;
  let startSet = false;

  while (walker.nextNode()) {
    const node = walker.currentNode;
    const nextOffset = currentOffset + node.nodeValue.length;

    if (!startSet && startOffset <= nextOffset) {
      range.setStart(node, Math.max(0, startOffset - currentOffset));
      startSet = true;
    }

    if (startSet && endOffset <= nextOffset) {
      range.setEnd(node, Math.max(0, endOffset - currentOffset));
      return range;
    }

    currentOffset = nextOffset;
  }

  return null;
}

function shouldSkipShortcut(text, key, cursorPosition) {
  const textBeforeShortcut = text.slice(0, cursorPosition - key.length);
  const textAfterShortcut = text.slice(cursorPosition);

  return textBeforeShortcut.trim() !== "" || textAfterShortcut.trim() !== "";
}

function addCustomFillControls() {
  if (window.top !== window || document.getElementById("custom-fill-controls")) {
    return;
  }

  const controls = document.createElement("div");
  controls.id = "custom-fill-controls";

  const shortcutsButton = document.createElement("button");
  shortcutsButton.id = "custom-fill-shortcuts-button";
  shortcutsButton.type = "button";
  shortcutsButton.textContent = "Shortcuts";
  shortcutsButton.title = "View Custom Fill shortcuts";
  shortcutsButton.addEventListener("click", openShortcutsPanel);

  const style = document.createElement("style");
  style.textContent = `
    #custom-fill-controls {
      position: fixed;
      right: 18px;
      bottom: 18px;
      z-index: 2147483645;
      display: flex;
      gap: 8px;
      align-items: center;
      font-family: Arial, sans-serif;
    }

    #custom-fill-controls button {
      height: 40px;
      padding: 0 14px;
      border: 0;
      border-radius: 8px;
      background: #111827;
      color: #ffffff;
      box-shadow: 0 8px 24px rgba(15, 23, 42, 0.22);
      cursor: pointer;
      font: 600 14px/40px Arial, sans-serif;
    }

    #custom-fill-controls button:hover {
      background: #1f2937;
    }

    #custom-fill-shortcuts-backdrop {
      position: fixed;
      inset: 0;
      z-index: 2147483646;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 18px;
      background: rgba(17, 24, 39, 0.42);
      font-family: Arial, sans-serif;
    }

    #custom-fill-shortcuts-panel {
      width: min(720px, 100%);
      max-height: min(760px, calc(100vh - 36px));
      display: grid;
      grid-template-rows: auto 1fr;
      overflow: hidden;
      border-radius: 8px;
      background: #ffffff;
      color: #111827;
      box-shadow: 0 24px 72px rgba(15, 23, 42, 0.34);
    }

    #custom-fill-shortcuts-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 16px 18px;
      border-bottom: 1px solid #e5e7eb;
    }

    #custom-fill-shortcuts-header h2 {
      margin: 0;
      font: 700 18px/1.2 Arial, sans-serif;
    }

    #custom-fill-shortcuts-close {
      width: 36px;
      height: 36px;
      border: 0;
      border-radius: 8px;
      background: #f3f4f6;
      color: #111827;
      cursor: pointer;
      font: 700 20px/36px Arial, sans-serif;
    }

    #custom-fill-shortcuts-list {
      overflow: auto;
      padding: 6px 0;
    }

    .custom-fill-shortcut-row {
      display: grid;
      grid-template-columns: minmax(80px, 150px) minmax(0, 1fr);
      gap: 12px;
      padding: 9px 18px;
      border-bottom: 1px solid #f3f4f6;
    }

    .custom-fill-shortcut-key {
      color: #111827;
      font: 700 13px/1.4 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      overflow-wrap: anywhere;
    }

    .custom-fill-shortcut-value {
      color: #374151;
      font: 13px/1.45 Arial, sans-serif;
      overflow-wrap: anywhere;
      white-space: pre-wrap;
    }

    @media (max-width: 560px) {
      #custom-fill-controls {
        left: 12px;
        right: 12px;
        justify-content: flex-end;
      }

      .custom-fill-shortcut-row {
        grid-template-columns: 1fr;
      }
    }
  `;

  controls.append(shortcutsButton);
  document.documentElement.append(style, controls);
}

function openShortcutsPanel() {
  document.getElementById("custom-fill-shortcuts-backdrop")?.remove();

  const backdrop = document.createElement("div");
  backdrop.id = "custom-fill-shortcuts-backdrop";
  backdrop.addEventListener("click", (event) => {
    if (event.target === backdrop) {
      backdrop.remove();
    }
  });

  const panel = document.createElement("section");
  panel.id = "custom-fill-shortcuts-panel";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "true");
  panel.setAttribute("aria-labelledby", "custom-fill-shortcuts-title");

  const header = document.createElement("div");
  header.id = "custom-fill-shortcuts-header";

  const title = document.createElement("h2");
  title.id = "custom-fill-shortcuts-title";
  title.textContent = "Custom Fill Shortcuts";

  const closeButton = document.createElement("button");
  closeButton.id = "custom-fill-shortcuts-close";
  closeButton.type = "button";
  closeButton.textContent = "x";
  closeButton.title = "Close shortcuts";
  closeButton.addEventListener("click", () => backdrop.remove());

  const list = document.createElement("div");
  list.id = "custom-fill-shortcuts-list";

  header.append(title, closeButton);
  panel.append(header, list);
  backdrop.append(panel);
  document.documentElement.append(backdrop);
  renderShortcutsList(list);
  closeButton.focus();
}

function renderShortcutsList(list) {
  list.replaceChildren();

  const rows = Object.entries(fillValues)
    .filter(([key, value]) => key && typeof value === "string")
    .sort(([left], [right]) => left.localeCompare(right));

  for (const [key, value] of rows) {
    const row = document.createElement("div");
    row.className = "custom-fill-shortcut-row";

    const keyCell = document.createElement("div");
    keyCell.className = "custom-fill-shortcut-key";
    keyCell.textContent = key;

    const valueCell = document.createElement("div");
    valueCell.className = "custom-fill-shortcut-value";
    valueCell.textContent = value;

    row.append(keyCell, valueCell);
    list.append(row);
  }
}
