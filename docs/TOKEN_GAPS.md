# Token gaps

Values the UI needs for which `src/design-system/tokens.css` has no token.
No token is invented for them: each one is used where it already was, with a
comment pointing here, until a token is decided. Add a line whenever a new
one turns up; remove it once the token exists.

| Need | Value in use | Where | Note |
|---|---|---|---|
| Width of a text input in a one-line bar | 160–320 px | `MapNameField.css` (`.mnf--inline`), formerly `.amh-topbar-input` | The Adaptive Map Helper's top bar. `--size-search-bar` (420 px) is the only input-width token. |
| Spawn (army) icon on a map preview | 24 px | `MapCanvas.jsx` (`armR = 12`), `terrainScene.js` (`markerIcon`) | Mass and hydro use `--size-icon-sm`; the largest icon token is `--size-icon-lg` (22 px). |
| Ring around a marker icon | 2 px | `MapCanvas.jsx` (`RING`) | SVG geometry; no stroke/offset token. |
| Border width | 1 px / 2 px | `--line-sm` / `--line-md` | Exist only as the compat bridge in `tokens.css`, not as part of the canonical scale. |
| Spacing of 32 px | 32 px | `.pte-preview-panel` (prop texture editor) | The scale goes `--space-xl` 28 → `--space-2xl` 36. New code uses `--space-xl`. |
| Minimum height of a toolbar row | `--space-xl` (28 px) | `.mp-view-tools` (`EntityPanel.css`) | Keeps the field from moving while the 3D layers load; a spacing token used as a height. |
| Greatest height of a suggestion list | 280 px | `MapNameInput.jsx` (`MAX_HEIGHT`) | About ten rows; it also decides whether the list opens upwards. |

Recorded 2026-12-24.
