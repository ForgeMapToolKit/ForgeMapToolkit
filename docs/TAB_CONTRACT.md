# Tab-Contract — Authoring-Guide für ForgeMapToolkit-Tabs

> **Gegen den Code geprüft am 2026-12-24.**
>
> Verbindliche Bauanleitung für einen Tab im UI-System. Wer einen Tab neu baut oder
> migriert (du oder eine andere KI), folgt diesem Contract → das Ergebnis ist
> konsistent zum Rest der App ohne Repo-weites Vorwissen.
>
> **Scope-Hinweis (Ist-Stand):** 21 der 25 gerouteten Tabs rendern `TabLayout`. Die vier
> Ausnahmen sind bewusst, nicht "noch offen": `system/settings` und `system/cli-terminal`
> (eigene Shell), `textures/texture-editor` (Graph-Canvas, TAB_UI_CONTRACT §11) und
> `textures/viewer3d` (3D-Viewport, TAB_UI_CONTRACT §12). `guides` ist noch nicht geroutet
> und zeigt einen Platzhalter. Details in `PROJECT_STRUCTURE.md`.
>
> *Auf `TabLayout` zu sein heißt nicht, `TAB_UI_CONTRACT` zu erfüllen.* Das misst
> `pnpm run lint:design`; die aktuellen Zahlen stehen in `TAB_UI_CONTRACT.md`.
>
> Referenz-Implementierungen zum Abschauen:
> `src/features/emitter/{wreckage,props,emitter}/` — die ältesten Tabs auf dem
> System und weiterhin die saubersten (je 0–2 Lint-Findings).
>
> **Pfad-Schreibweise:** Ordner heißen kebab-case, Dateien behalten ihren Namen
> (`wreckage/Wreckage.jsx`). Imports müssen beides exakt so schreiben;
> `pnpm run check:architecture` lehnt alles andere ab.

---

## 0. TL;DR — die 5 Regeln

1. **Ein Tab = dünne Orchestrierung.** Der Tab-Parent hält State/Hooks/Handler/Overlays
   und rendert pro Sektion eine eigene Komponente. Keine 1500-Zeilen-Datei.
2. **Logik kommt aus `src/shared/map-logic`** — nicht im Tab neu schreiben.
3. **Layout/Chrome kommt aus `src/design-system/components`** — `TabLayout` + `EntityPanel`.
4. **Styling nur über Design-System-Tokens** + `--tab-color`. Keine Hex/px im Tab.
5. **Hilfe nur über `HelpPanel`.** Neue IPC-Channels nur über den Contract + Guard (§8).

---

## 1. Datei- & Ordnerstruktur

```
src/features/<bereich>/<name>/
  <Name>.jsx           ← Parent (Orchestrierung): State, Hooks, Handler, Overlays, Slots
  <Name>.css            ← nur tab-spezifische Ausnahmen; mappt --tab-color (s. §5)
  Configuration.jsx      ← Sektion 01
  <Entities>.jsx          ← Sektion 02 (Units / PropList / Emitters …)
  Export.jsx              ← Sektion 03 (letzte Sektion)
  Help.jsx                ← Hilfe via HelpPanel (s. §7)
```

Sektions-Dateien tragen **keinen Tab-Präfix** mehr im Dateinamen (`Configuration.jsx`,
nicht `WreckageConfiguration.jsx`) — der Tab-Parent importiert sie mit einem lokal
sinnvollen Alias, z. B. `import WreckageUnits from './Units.jsx';`. Sektions-Dateien
sind **rein präsentational**: sie destrukturieren Props und rendern JSX. Keine Hooks,
kein IPC, kein State darin (außer trivialen lokalen UI-Toggles).

Beispiel (echter Stand, `src/features/emitter/wreckage/`):
```
Wreckage.jsx   Wreckage.css   Configuration.jsx   Units.jsx   Export.jsx   Help.jsx
```

---

## 2. Parent-Skelett

```jsx
const NameTab = ({ settings, shared = {}, onSharedChange = () => {}, onRecordSnapshot }) => {
  const s = shared;

  // 2a. Persistenter State — ein Kürzel pro Tab ('wr_'/'pt_'/'em_'), via usePersistentState
  const [mapName, setMapName] = usePersistentState(s, 'xx_mapName', '', onSharedChange);
  // … weitere Felder analog …

  // 2b. Abgeleiteter State über shared Hooks
  const { mapInfo, mapSize, mapOffsetX, mapOffsetY } = useMapInfo({
    mapName, mapsFolderPath, settings, onMapSize: v => onSharedChange('xx_mapSize', v),
  });
  const { previewImage, previewImageData, setPreviewImageData, previewLoading } =
    useScmapPreview({ mapName, mapsFolderPath, settings });

  // 2c. Lokaler UI-State (Auswahl, geöffnete Picker …) via useState
  // 2d. Handler (CRUD, Generate) — nutzen scmapIO/mapGeometry
  // 2e. Section-Props bündeln
  const configProps = { mapName, setMapName, mapInfo, /* … */ };
  // 2f. Render: <TabLayout> mit Sektions-Komponenten
};
```

Die drei Gold-Standard-Tabs nutzen jeweils ihr eigenes Kürzel: `wr_` (Wreckage),
`pt_` (Props), `em_` (Emitter). Neuer Tab → neues, eindeutiges Kürzel.

### Gemeinsame Bausteine
- **`src/shared/map-logic`** (`index.js`) — die vollständige öffentliche Fläche:
  - Hooks: `usePersistentState`, `useUndoHistory` (Strg+Z für Platzierungen), `useMapInfo`,
    `useScmapPreview`, `useTerrainData`, `useKeepAwayZones`
  - Re-Exports (`export *`): `mapGeometry` (`getMirroredCoords`, `kmLabel`, …),
    `scmapIO` (`ensureDir`, `writeFile`, `readFile`, `injectPropsLua`,
    `resolveToolkitEmitterPublicPaths`, …), `mapCanvas` (`drawPlacementCanvas`)
  - `mapFrame`: `toPreview`, `fromPreview`, `drawOnPreview` — die Vorschau zeigt die **ganze
    Karte**, nicht die Playable Area. Jeder Klick, jeder Punkt und jedes Overlay geht hier durch
  - Terrain: `createTerrainSampler`, `loadImageChannel`, `sampleChannel`,
    `STRATUM_SLOTS`, `shaderUsesHalfRange`, `computeDominantStratum`,
    `buildTerrainTypeBytes`
  - Prüf- und Rechenlogik der Tabs Symmetry Checker, Floating Trees und Biome Changer
    (`symmetryLogic`, `floatingPropsLogic`, `biomeLogic`)
  > Ein Hook namens `useEmitterCategories` existiert **nicht** (mehr) — die
  > alte "Matching-Mode"-Sektion mit eigener Tab-Stufe wurde ersetzt durch
  > `EmitterToggleBlock` innerhalb der Entity-Karte (Declare-Source /
  > Inherit-from-Source-Modell) — s. §4.
- **`src/design-system/components/entity-panel/EntityPanel.jsx`**: `EntityCard`, `EntityCardGrid`,
  `AddTile`, `CoordinateList`, `OutputChecklist`, `MapPreview`, `Dropdown`,
  `MirrorDropdown`, `EmitterToggleBlock`, `CommitBlock`, `ToggleSwitch`, `DropSlot`,
  `useFileDrop`, `FileDragOverlay`.
- **Weitere Komponenten in `src/design-system/components/`**: `switch/Switch` (jeder
  An/Aus-Schalter), `map-name-field/MapNameField` (das Kartenfeld jedes Tabs,
  mit Vorschlägen aus dem Maps-Ordner; für einen Kartennamen als Einstellung allein: `MapNameInput`),
  `advanced/Advanced` (eingeklappte Zusatzoptionen), `layer-card/LayerCard`,
  `keep-away/KeepAwayBlock`. Kein Tab baut eines davon nach; `lint:design` meldet das als
  SHARED.
- **`src/shared/terrain3d/useMap3dPreview.jsx`**: die 3D-Ansicht einer Kartenvorschau, als
  `render3d` an `MapPreview`. Schalter stehen in der Leiste über dem Bild, nie darauf.
- **`src/shared/presets/`**: `usePresets` + `PresetBar` für benannte Einstellungen.
- **`src/design-system/components/tab-layout/TabLayout.jsx`**: die Konsolen-Shell (Sektions-Rail,
  Aside-/Standby-/Grid-/Toolbar-Slot je nach `layoutMode`). Nimmt `sections`,
  `activeSection`, `onSelect`, `layoutMode` (`'x'|'y'|'z'|'w'`, Default `'x'`),
  `asideSlot`, `asideMirror`, `asideCaption`, `renderEyebrow` u. a. —
  **die vollständige Prop-Liste mit echten Defaults steht in `docs/LAYOUTS.md`.**
  Eigene CSS-Datei hat `TabLayout` nicht; die Klassen liegen in
  `src/design-system/layout.css`.
  Rail-Pin/Collapse-Status ist app-weit, nicht pro Tab — persistiert intern unter
  einem einzigen `localStorage`-Key (`RAIL_PINNED_KEY`), kein `railStorageKey`-Prop
  mehr.
  > Faustregel: **nichts übergeben = `layoutMode="x"` + `controlsWidth="half"`**,
  > und genau das nutzen 19 der 21 Tabs auf `TabLayout`. `controlsWidth="fixed"`
  > nutzt derzeit kein einziger Tab.
- **`src/shared/libraries/{unit,emitter,props,skybox,texture}-library/`**: die
  Overlay-Bibliotheken,
  eigenständig importiert, nicht Teil von `EntityPanel`.
- **`src/design-system/components/notifications/notifications.js`**: `luxuryAlert`, `luxuryConfirm`
  (nicht mehr unter `modals/`).

---

## 3. State- & Persistenz-Vertrag

- **Ein Kürzel pro Tab**: `wr_` (Wreckage), `pt_` (Props), `em_` (Emitter) …
  Neuer Tab → neues, eindeutiges Kürzel. Keys: `<kürzel>_<feldName>`.
- **Jedes** persistente Feld läuft über `usePersistentState(shared, key, initial, onSharedChange)`
  (unterstützt funktionale Updates wie `useState`). Kein manuelles `setXxxState`+Wrapper mehr.
- `mapInfo` (inkl. Größe/Offset) kommt **ausschließlich** aus `useMapInfo` —
  nicht selbst per `read-map-info`-Effekt nachbauen.
- Preview-Bild **ausschließlich** aus `useScmapPreview` — kein eigenes `loadPreviewFromScmap`.

---

## 4. Sektions-Komponenten & Props-Bündel

- Pro Sektion ein gruppiertes Props-Objekt im Parent, in die Komponente gespreadet:
  `{activeSection === 'config' && <WreckageConfiguration {...configProps} />}`.
- **Inline-Closures vermeiden**: Logik, die `setState(prev => …)` o. ä. nutzt, wird im
  Parent zu benannten Handlern (`onAddEntity`, `onToggleEmitter`, `onSetSource` …) und
  ins Props-Objekt gelegt. Sektionen bleiben dumm.
- Präsentationale Imports (`EntityCard`, `CoordinateList`, `EmitterToggleBlock`,
  `luxuryConfirm` …) stehen in der **Sektionsdatei**, nicht im Parent (der Parent
  importiert i. d. R. nur `MapPreview` + `MirrorDropdown` für den Aside-Slot).
- **Emitter-Zuordnung**: kein eigener Matching-Schritt mehr. `EmitterToggleBlock`
  sitzt in der ausgewählten Entity-Karte selbst und trägt `entity`, `entityIdx`,
  `allEntities`, `configuredEmitters`, `getEmitterName`, `labelOf` +
  `onToggleEmitter`/`onSetSource`/`onClearSource`/`onSetIsSource` als Props.

---

## 5. Styling-Vertrag (Design-System)

- Tab-Root mappt die Achse aus der **zentralen Registry** (`src/design-system/tokens.css`
  §11 PER-TAB ACCENT REGISTRY):
  ```css
  .name-tab { --tab-color: var(--name-color);
              --tab-glow: var(--name-glow);
              --tab-glow-strong: var(--name-glow-strong); }
  ```
  **Niemals** Hex/rgba direkt für die Tab-Farbe setzen — immer `var(--<id>-…)`.
  Der Token-Id entspricht dem Tab-Id aus der Registry (z. B. `wreckages`, Plural —
  nicht `wreckage`).
- Neue Tab-Farbe? **Einen Block** in `tokens.css` (§11) + je einen Eintrag in
  `src/app/home/data/toolRegistry.js` (Nav-Metadaten) und `src/app/tabRoutes.jsx`
  (Render-Wiring). Sonst nichts. Die `id` muss in allen drei identisch sein.
- Werte (Spacing/Typo/Ink/Lines/Radius/Shadow) **nur** über Tokens (`--space-*`,
  `--text-*`, `--ink-*`, `--line-*`, `--radius-*`, `--shadow-*`). Keine
  Magic-Numbers/Hex im Tab-CSS.
- Inline-`style={{…}}` in JSX nur für echt Dynamisches. Statisches Styling gehört
  ins CSS mit Tokens.
- **Lichtmodus existiert.** `tokens-light.css` kollabiert die Pro-Tab-Akzente auf
  einen gemeinsamen Steel-Akzent, getoggelt über `document.documentElement.dataset.theme`
  (aus `settings.colorTheme`, gesetzt in `src/app/ForgeMapToolkit.jsx`). Referenziere
  immer `var(--tab-color)` — nie die Registry-Variable direkt — damit der Tab in
  beiden Modi korrekt einfärbt.

---

## 6. Datei-Generierung & IPC

- SCMAP/props.lua-Ausgabe **immer** über `src/shared/map-logic`: `injectPropsLua({ mapFolderPath,
  content, exportRawLua })`, `ensureDir`, `writeFile`, `resolveToolkitEmitterPublicPaths`.
  Keinen Unpack→Pack→copy-back-Flow im Tab duplizieren.
- Map-Namen/Label kommen aus `kmLabel(size)` und dem `mapInfo`-Objekt von `useMapInfo`.

---

## 7. Hilfe-System

- **Zielbild**: Hilfe als `<Name>/Help.jsx` über **`src/design-system/components/help-panel/HelpPanel.jsx`**
  (Default-Export `HelpConsole`, Named-Export `HelpButton`) + Section-Komponenten aus
  `src/design-system/components/help-panel/sections/index.js` (`WorkflowSection`, `MediaSection`,
  `TroubleshootSection`, `ShortcutsSection`, `CodeSection`).
  Vorlage: `src/features/emitter/wreckage/Help.jsx`.

- **Ist-Stand (2026-12-24)** — alle 25 gerouteten Tabs haben ein eigenes `Help.jsx` auf
  `HelpPanel`; `system/settings`, `system/cli-terminal` und `textures/texture-editor` kamen
  zuletzt dazu. Ohne Hilfe ist nur der `Guides`-Platzhalter.

---

## 8. Security-Vertrag (bei neuen IPC-Channels)

- Jeder neue Channel gehört in `electron/ipc/contract.js`, danach `pnpm run gen:ipc`: das
  erzeugt die Allowlists in `electron/preload.js`, die niemand von Hand ändert. Ohne Eintrag
  wird `invoke()` mit einem Fehler abgewiesen. Alle Kanäle stehen in `docs/IPC.md`.
- Datei-schreibende/-lesende Handler **müssen** durch `withPathGuard`
  (`electron/services/file-ipc.js`, basierend auf `electron/infra/security.js`)
  laufen. `isPathAllowed()` prüft den aufgelösten Zielpfad gegen statische Roots
  (`userData`, `temp`, `appPath`) plus dynamische, live aus den Settings gelesene
  Roots (`mapsFolder`, `faInstallPath`, `backupFolder`, `emitterBpFolder`, …) via
  `path.resolve()` + `startsWith()`.
- Externe Programme/URLs (`shell.openPath`/`openExternal`) nur mit Whitelist.
- Prozesse nur via `execFile` (nie `exec`), Argumente nie aus ungeprüftem User-Input.

---

## 9. Definition of Done (Checkliste pro Tab)

- [ ] Parent < ~400 Zeilen, nur Orchestrierung; je Sektion eine Datei ohne
      Tab-Präfix im Dateinamen.
- [ ] Kein dupliziertes map-info / preview / scmap-IO — alles aus `src/shared/map-logic`.
- [ ] State über `usePersistentState` mit eindeutigem Kürzel.
- [ ] Tab-Farbe via `var(--<id>-…)` aus `tokens.css` §11; keine Hex/px im Tab;
      funktioniert in Light- und Dark-Mode.
- [ ] Emitter-Zuordnung (falls zutreffend) über `EmitterToggleBlock`, nicht neu gebaut.
- [ ] Hilfe über `HelpPanel` (`Help.jsx`).
- [ ] `pnpm run build` grün.
- [ ] `pnpm run lint:design <TabName>` ohne ORPHAN/FOREIGN (die beiden lassen den Lauf
      mit Exit-Code 1 fehlschlagen). BOXED/LITERAL werden gemeldet, brechen aber nicht —
      dort ist eine menschliche Entscheidung nötig (§5 funktionale Boxen, §7 Datenfarbe).
- [ ] `pnpm run lint` (ESLint) grün.
- [ ] App-Smoke-Test: Map laden → mapInfo-Badge + Preview → Sektionen durchklicken →
      Generate (SCMAP-Repack **und** Raw-Lua) → Tab wechseln/zurück (State bleibt).
