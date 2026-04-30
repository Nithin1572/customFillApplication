# Custom Fill

A personal Chrome extension that replaces typed shortcuts with saved values from
`customFill.json`. It also adds a Chrome toolbar popup and small page buttons for
filling fields and viewing shortcuts.

For example, typing `.nkr` in an empty text field replaces it with
`Nithin kumar reddy`.

## Files

- `manifest.json` - Chrome extension manifest.
- `content.js` - Watches editable fields and performs replacements.
- `customFill.json` - Shortcut/value map.
- `popup.html`, `popup.css`, `popup.js` - Chrome toolbar popup for viewing
  shortcuts.

## Install

1. Open Chrome and go to `chrome://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked**.
4. Select this project folder.

## Usage

Type any key from `customFill.json` into an empty text input, textarea, or
editable text area. The extension replaces the key as soon as it is typed.

Click the **Fill** button in the bottom-right corner of a page to fill empty
visible form fields. The extension looks at each field's label, placeholder,
`name`, `id`, type, and autocomplete hints to decide which value belongs there.

Click the Chrome extension button, or the page **Shortcuts** button, to view all
shortcuts from `customFill.json` sorted by key.

After editing `customFill.json`, reload the extension from `chrome://extensions`.
