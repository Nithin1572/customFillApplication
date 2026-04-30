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

  const button = document.createElement("button");
  button.id = "custom-fill-button";
  button.type = "button";
  button.textContent = "Fill";
  button.title = "Fill visible form fields";
  button.addEventListener("click", () => {
    const filledCount = autofillCurrentPage();
    button.textContent = filledCount > 0 ? `Filled ${filledCount}` : "No fields";
    window.setTimeout(() => {
      button.textContent = "Fill";
    }, 1400);
  });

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

  controls.append(button, shortcutsButton);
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

function autofillCurrentPage() {
  const fields = Array.from(document.querySelectorAll("input, textarea, select"));
  let filledCount = 0;

  for (const field of fields) {
    if (!canAutofill(field) || hasValue(field)) {
      continue;
    }

    const value = getAutofillValue(field);

    if (!value) {
      continue;
    }

    if (field instanceof HTMLSelectElement) {
      filledCount += fillSelect(field, value) ? 1 : 0;
      continue;
    }

    fillField(field, value);
    filledCount += 1;
  }

  return filledCount;
}

function canAutofill(field) {
  if (field.disabled || field.readOnly || field.hidden || field.closest("[hidden], [aria-hidden='true']")) {
    return false;
  }

  const rect = field.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) {
    return false;
  }

  if (field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement) {
    return true;
  }

  if (!(field instanceof HTMLInputElement)) {
    return false;
  }

  const type = (field.type || "text").toLowerCase();
  return TEXT_INPUT_TYPES.has(type) || type === "number";
}

function hasValue(field) {
  if (field instanceof HTMLSelectElement) {
    return field.selectedIndex > 0 && field.value !== "";
  }

  return field.value.trim() !== "";
}

function getAutofillValue(field) {
  const hint = getFieldHint(field);
  const values = getNamedValues();

  const rules = [
    [["confirm", "password"], values.password],
    [["password", "pwd"], values.password],
    [["email", "e-mail"], values.email],
    [["username", "user name", "userid", "user id"], values.email],
    [["phone", "mobile", "cell", "telephone", "tel"], values.phone],
    [["linkedin name", "linked in name"], values.linkedinName],
    [["github name", "git hub name"], values.githubName],
    [["portfolio name"], values.portfolioName],
    [["linkedin", "linked in"], values.linkedinUrl || values.linkedinName],
    [["github", "git hub"], values.githubUrl || values.githubName],
    [["portfolio", "website", "personal site", "web site"], values.portfolioUrl || values.portfolioName],
    [["given name", "first name", "fname"], values.firstName],
    [["family name", "last name", "surname", "lname"], values.lastName],
    [["address line1", "address line 1", "street address"], values.address],
    [["address level2"], values.city],
    [["address level1"], values.state],
    [["postal code"], values.zip],
    [["country name"], values.country],
    [["first", "given", "fname"], values.firstName],
    [["last", "surname", "family", "lname"], values.lastName],
    [["full", "name"], values.fullName],
    [["name"], values.fullName],
    [["city", "town", "locality"], values.city],
    [["state", "province", "region"], values.state],
    [["address", "street", "addr", "line1"], values.address],
    [["country", "nation"], values.country],
    [["zip", "postal", "postcode"], values.zip],
    [["county"], values.county],
    [["second company", "company 2", "employer 2", "organization 2", "organisation 2"], values.secondCompany],
    [["second role", "second title", "role 2", "title 2", "position 2"], values.secondRole],
    [["second experience", "experience 2", "responsibilities 2", "description 2", "summary 2"], values.secondExperience],
    [["third company", "company 3", "employer 3", "organization 3", "organisation 3"], values.thirdCompany],
    [["third role", "third title", "role 3", "title 3", "position 3"], values.thirdRole],
    [["third experience", "experience 3", "responsibilities 3", "description 3", "summary 3"], values.thirdExperience],
    [["company", "employer", "organization", "organisation"], values.company],
    [["experience", "responsibilities", "description", "summary"], values.experience],
    [["school", "university", "college", "institution"], values.school],
    [["degree", "qualification"], values.degree],
    [["major", "field of study", "study"], values.major],
    [["gpa", "grade point"], values.gpa],
    [["job", "title", "role", "position", "occupation"], values.role]
  ];

  for (const [keywords, value] of rules) {
    if (value && keywords.some((keyword) => hint.includes(keyword))) {
      return value;
    }
  }

  if (field instanceof HTMLInputElement) {
    const type = (field.type || "text").toLowerCase();
    if (type === "email") {
      return values.email;
    }
    if (type === "tel") {
      return values.phone;
    }
    if (type === "password") {
      return values.password;
    }
    if (type === "number" && /(zip|postal|phone|mobile|tel)/.test(hint)) {
      return hint.includes("zip") || hint.includes("postal") ? values.zip : values.phone;
    }
  }

  return "";
}

function getNamedValues() {
  const fullName = getFillValue(".ankr", ".ff", "/ff") || getFillValue(".nkr", ".f", "/f") || "";
  const firstName = getFillValue(".nkr", ".f", "/f") || fullName.split(/\s+/)[0] || "";
  const lastName = getFillValue(".ar", ".l", "/l") || fullName.split(/\s+/).slice(1).join(" ");

  return {
    fullName,
    firstName,
    lastName,
    email: getFillValue(".em", "/em", "/e"),
    password: getFillValue(".pa", "/pa", "/p"),
    phone: getFillValue(".mo", "/mo", "/m"),
    linkedinName: getFillValue(".ln"),
    linkedinUrl: getFillValue(".lu"),
    githubName: getFillValue(".gn"),
    githubUrl: getFillValue(".gu"),
    portfolioName: getFillValue(".pn"),
    portfolioUrl: getFillValue(".pu"),
    address: getFillValue(".ad", "/ad", "/a"),
    city: getFillValue(".ct", "/ct"),
    state: getFillValue(".st", "/st", "/s"),
    country: getFillValue(".cr", "/cr", "/c1", "/c"),
    zip: getFillValue(".zc", "/zc", "/z"),
    county: getFillValue(".cn", "/cn", "/c2"),
    company: getFillValue(".in", "/in", "/i"),
    role: getFillValue(".ir", "/ir"),
    experience: getFillValue(".ie"),
    secondCompany: getFillValue(".sn"),
    secondRole: getFillValue(".sr"),
    secondExperience: getFillValue(".se"),
    thirdCompany: getFillValue(".fn"),
    thirdRole: getFillValue(".fr"),
    thirdExperience: getFillValue(".fe"),
    school: getFillValue(".uis"),
    degree: getFillValue(".msc"),
    major: getFillValue(".dat", ".mac"),
    gpa: getFillValue(".gpa")
  };
}

function getFillValue(...keys) {
  for (const key of keys) {
    if (fillValues[key]) {
      return fillValues[key];
    }
  }

  return "";
}

function getFieldHint(field) {
  const parts = [
    field.getAttribute("autocomplete"),
    field.getAttribute("aria-label"),
    field.getAttribute("placeholder"),
    field.getAttribute("name"),
    field.id,
    field.className,
    getLabelText(field),
    getNearbyText(field)
  ];

  return parts
    .filter(Boolean)
    .join(" ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .toLowerCase();
}

function getLabelText(field) {
  const labels = [];

  if (field.id) {
    const label = document.querySelector(`label[for="${CSS.escape(field.id)}"]`);
    if (label) {
      labels.push(label.textContent);
    }
  }

  const wrappedLabel = field.closest("label");
  if (wrappedLabel) {
    labels.push(wrappedLabel.textContent);
  }

  return labels.join(" ");
}

function getNearbyText(field) {
  const container = field.closest("label, div, p, li, td, th, section, fieldset");
  if (!container) {
    return "";
  }

  return Array.from(container.childNodes)
    .filter((node) => node !== field)
    .map((node) => node.textContent)
    .join(" ")
    .slice(0, 300);
}

function fillField(field, value) {
  field.focus();
  setNativeValue(field, value);
  field.dispatchEvent(new InputEvent("input", {
    bubbles: true,
    cancelable: false,
    data: value,
    inputType: "insertReplacementText"
  }));
  field.dispatchEvent(new Event("change", { bubbles: true }));
}

function fillSelect(field, value) {
  const normalizedValue = normalize(value);
  const option = Array.from(field.options).find((item) => {
    return normalize(item.textContent) === normalizedValue
      || normalize(item.value) === normalizedValue
      || normalize(item.textContent).includes(normalizedValue)
      || normalizedValue.includes(normalize(item.textContent));
  });

  if (!option || option.disabled) {
    return false;
  }

  field.focus();
  setNativeValue(field, option.value);
  field.dispatchEvent(new Event("input", { bubbles: true }));
  field.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}

function setNativeValue(field, value) {
  const prototype = Object.getPrototypeOf(field);
  const descriptor = Object.getOwnPropertyDescriptor(prototype, "value");

  if (descriptor?.set) {
    descriptor.set.call(field, value);
    return;
  }

  field.value = value;
}

function normalize(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\./g, "")
    .replace(/\s+/g, " ");
}
