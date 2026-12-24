import { useState, useEffect, useRef, createContext, useContext, useCallback } from 'react';
import '../design-system/modals-root.css';
import { commitHistoryEntry } from '../shared/ScmapHistoryTracker.js';
import HomeScreen from './home/HomeScreen.jsx';
import { getTool } from './home/data/toolRegistry.js';
import Banner from './banner/Banner.jsx';
import MegaNavbar from './navbar/Navbar.jsx';
import FirstRunModal from './chrome/FirstRunModal.jsx';
import UpdateModal from './chrome/UpdateModal.jsx';
import ScanProgressBanner from './chrome/ScanProgressBanner.jsx';
import { renderTab, preloadTabs, loadTab, hasTab, CHROMELESS_SECTIONS } from './tabRoutes.jsx';

// Start-tab values older versions offered under ids that are not routes.
const START_TAB_ALIASES = { scmap: 'scmaptool' };
import { loadPersistedShared, persistShared, projectMapName } from './sharedState.js';
import { primeMapFolders } from '../shared/map-logic/mapFolders.js';
import { setDdsCacheSize } from '../shared/dds/useDdsPreview';
import { setViewTexturePx } from '../shared/scene3d/load';
import { setUndoLimit } from '../shared/map-logic/useUndoHistory';
import { setMapPreviewDefaultView } from '../design-system/components/entity-panel/mapPreviewPrefs.js';
import Footer from './footer/Footer.jsx';
import './ForgeMapToolkit.css';
import { electronAPI } from '../ipc';
import { startGrainClock } from '../shared/appActivity.js';
import ShortcutOverlay from './shortcuts/ShortcutOverlay.jsx';
import { ruleFromSpec } from '../features/scenery/rock-erosion/placement.js';
import { luxuryAlert } from '../design-system/components/notifications/notifications.js';
import { connectWindowControl } from './automation/windowControl.js';

startGrainClock();

// ═══════════════════════════════════════════════════════════════════════════════
// LIBRARY CONTEXT
// ═══════════════════════════════════════════════════════════════════════════════

export const LibraryContext = createContext({
  emitters:   [],
  props:      [],
  units:      [],
  scanned:    false,
  scanning:   false,
  scanCounts: null,
  reload:     () => {},
});

export const useLibrary = () => useContext(LibraryContext);

// ═══════════════════════════════════════════════════════════════════════════════
// MAIN
// ═══════════════════════════════════════════════════════════════════════════════

const ForgeMapToolkit = () => {
  const [activeSection, setActiveSection] = useState(null);
  const [showFirstRun, setShowFirstRun]   = useState(false);
  const [updateInfo,   setUpdateInfo]     = useState(null);
  const [settings,     setSettings]       = useState(null);
  const [appVersion,   setAppVersion]     = useState('');

  // ── Footer-article back-navigation ──────────────────────────────────────
  // previousSectionRef captures whatever tab was active right before a
  // footer article opened, so Back returns there instead of falling back to
  // Home. footerReopenToken is bumped on every Back press -- Footer.jsx's
  // expanded/collapsed state lives in its own local useFooterPanelState
  // hook, unreachable from here directly, so this is the side-channel that
  // tells it "re-open" without lifting that whole hook up.
  const previousSectionRef = useRef(null);
  const [footerReopenToken, setFooterReopenToken] = useState(null);

  const handleOpenFooterArticle = useCallback((slug) => {
    previousSectionRef.current = activeSection;
    setActiveSection(`footer:${slug}`);
  }, [activeSection]);

  const handleBackFromFooterArticle = useCallback(() => {
    setActiveSection(previousSectionRef.current ?? null);
    setFooterReopenToken(Date.now());
  }, []);


  const [library,    setLibrary]    = useState({ emitters: [], props: [], units: [], scanned: false });
  const [scanning,   setScanning]   = useState(false);
  const [scanCounts, setScanCounts] = useState(null);

  useEffect(() => {
    electronAPI().invoke('settings-get-version').then(v => setAppVersion(v)).catch(() => {});
  }, []);

  // Tabs are separate chunks; load them once the start screen has settled.
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((fn) => setTimeout(fn, 1500));
    const cancel = window.cancelIdleCallback ?? clearTimeout;
    const handle = idle(() => preloadTabs(), { timeout: 3000 });
    return () => cancel(handle);
  }, []);

  // Interface theme — single source of truth lives on <html data-theme>, read
  // by tokens-light.css. Re-asserted whenever settings load or a Settings-tab
  // commit lands (onSave → setSettings), so it's correct from first paint and
  // never depends on the Settings tab having been opened this session.
  useEffect(() => {
    document.documentElement.dataset.theme = settings?.colorTheme === 'light' ? 'light' : 'dark';
  }, [settings?.colorTheme]);

  useEffect(() => {
    electronAPI().invoke('settings-load').then(s => {
      setSettings(s);
      if (s.firstRun) setShowFirstRun(true);
      else if (s.startTab) {
        // An id that is no route (an old 'civilians') opens the start screen
        // rather than an empty page. The chunk first, so it mounts in one go.
        const start = START_TAB_ALIASES[s.startTab] ?? s.startTab;
        // The map folder list too, so the tab resolves an unversioned map
        // name against the folders that exist (see finalizeMapName).
        if (hasTab(start)) Promise.all([loadTab(start), primeMapFolders(s.mapsFolder)]).then(() => setActiveSection(start));
      }
    });

    electronAPI().invoke('library-load').then(data => {
      setLibrary({ emitters: data.emitters, props: data.props, units: data.units, scanned: data.scanned });
    });

electronAPI().invoke('check-update').then(res => {
  if (res?.latestVersion && res?.currentVersion) {
    const parse = s => s.split('.').map(Number).reduce((a, n, i) => a + n * Math.pow(1000, 2 - i), 0);
    if (parse(res.latestVersion) > parse(res.currentVersion)) setUpdateInfo(res);
  }
}).catch(() => {});

    // The preload hands listeners the payload only, without the IPC event.
    const offStarted = electronAPI().on('library-scan-started', () => {
      setScanning(true);
      setScanCounts(null);
    });

    const offComplete = electronAPI().on('library-scan-complete', (result) => {
      setScanning(false);
      if (result?.success) {
        setScanCounts(result.counts);
        electronAPI().invoke('library-load').then(data => {
          setLibrary({ emitters: data.emitters, props: data.props, units: data.units, scanned: true });
        });
        setTimeout(() => setScanCounts(null), 4000);
      }
    });

    // Only this component's listeners: removeAllListeners would also take
    // the ones tabs registered.
    return () => {
      offStarted();
      offComplete();
    };
  }, []);

  const reloadLibrary = async () => {
    const data = await electronAPI().invoke('library-load');
    setLibrary({ emitters: data.emitters, props: data.props, units: data.units, scanned: data.scanned });
  };

  const handleFirstRunSkip = async () => {
    const s = await electronAPI().invoke('settings-load');
    await electronAPI().invoke('settings-save', { ...s, firstRun: false });
    setShowFirstRun(false);
  };

  // The MCP server works the window through automation/windowControl.js; it
  // opens a tab the way the navbar does, chunk first.
  const activeSectionRef = useRef(activeSection);
  activeSectionRef.current = activeSection;
  useEffect(() => connectWindowControl({
    open: async (id) => { await loadTab(id); setActiveSection(id); },
    current: () => activeSectionRef.current,
  }), []);

  const isHomepage = activeSection === null;

  // ─── Last real tool — single source of truth for the accent carry-over ────
  // "footer:<slug>" article tabs have no toolRegistry entry by design, so
  // getTool() returns null while one is open. Banner and Footer used to each
  // track this with their own useRef (duplicated logic); now it's computed
  // once here and handed down, so FooterArticleTab can use the exact same
  // value to theme --tab-color on .fat-root.
  const currentTool = getTool(activeSection);
  const lastToolRef = useRef(null);
  if (currentTool) lastToolRef.current = currentTool;
  const isFooterArticle = typeof activeSection === 'string' && activeSection.startsWith('footer:');
  const lastRealTool = currentTool ?? (isFooterArticle ? lastToolRef.current : null);

  // --current-accent (read by ForgeMapToolkit.css's [data-active-theme="..."]
  // rules, e.g. the mega navbar's indicator) used to go blind whenever a
  // footer article was open: activeSection was the literal "footer:<slug>"
  // string, which never matches any [data-active-theme] selector, so the
  // app idled on the default theme while Banner/Footer/FooterArticleTab
  // already carried lastRealTool's hue via their own --tab-color props.
  // Resolving to lastRealTool.id here keeps both theming layers in sync.
  const activeThemeKey = isFooterArticle ? (lastRealTool?.id ?? 'home') : (activeSection || 'home');

  // Scrollbars follow the open tab everywhere, also in windows portalled to
  // <body>, outside every element that carries the tab's --tab-color.
  const scrollbarVar = lastRealTool?.colorVar;
  useEffect(() => {
    const root = document.documentElement;
    if (scrollbarVar) root.style.setProperty('--scrollbar-color', `var(${scrollbarVar})`);
    else root.style.removeProperty('--scrollbar-color');
  }, [scrollbarVar]);

  // Tool currently hovered on the home screen — lets the banner preview its hue.
  const [homeHoverId, setHomeHoverId] = useState(null);

  const libraryContextValue = {
    ...library,
    scanning,
    scanCounts,
    reload: reloadLibrary,
  };

  // ─── Shared store — flat per-tab-prefixed object (see core/sharedState.js) ────
  const [sharedState, setSharedState] = useState(loadPersistedShared);

  const handleRecordSnapshot = useCallback((tabId, mapName, snapBefore, snapAfter) => {
    commitHistoryEntry(tabId, mapName, snapBefore, snapAfter);
  }, []);

  const updateShared = (key, val) => setSharedState(prev => ({ ...prev, [key]: val }));

  // An AI assistant set a generator up over MCP (electron/services/mcp-server.js):
  // fill the tab's settings, open it fresh so it reads them, and say so. The
  // tab writes nothing until the user presses Generate.
  const [tabEpoch, setTabEpoch] = useState(0);
  useEffect(() => electronAPI().on('mcp-prepare', (req) => {
    if (req?.tab !== 'rockerosion' || !Array.isArray(req.rules)) return;
    const rules = req.rules.map((r, i) => ruleFromSpec(r, i));
    setSharedState(prev => ({
      ...prev,
      re_mapName: req.map,
      ...(req.mirror ? { re_mirrorMode: req.mirror } : {}),
      re_rules: rules,
    }));
    setActiveSection('rockerosion');
    setTabEpoch(n => n + 1);
    luxuryAlert(
      `The AI assistant set Rock Erosion up on ${req.map}: ${rules.map(r => r.name).join(', ')}. ` +
      'Nothing is written yet. Check the rules and the preview, then press Generate yourself.',
      'Prepared by the assistant',
    );
  }), []);

  // Which map folders exist, for finalizeMapName; again whenever the maps
  // folder changes in Settings.
  useEffect(() => { primeMapFolders(settings?.mapsFolder); }, [settings?.mapsFolder]);
  useEffect(() => { setDdsCacheSize(settings?.ddsCacheSize ?? 200); }, [settings?.ddsCacheSize]);
  useEffect(() => { setViewTexturePx(settings?.viewTexturePx ?? 1024); }, [settings?.viewTexturePx]);
  useEffect(() => { setUndoLimit(settings?.undoSteps ?? 100); }, [settings?.undoSteps]);
  useEffect(() => { setMapPreviewDefaultView(settings?.mapPreviewView ?? 'last'); }, [settings?.mapPreviewView]);

  // Project a saved settings.mapName into every tab's map field (authoritative
  // when non-empty; empty leaves tabs untouched).
  useEffect(() => {
    if (!settings?.mapName) return;
    setSharedState(prev => projectMapName(prev, settings.mapName));
  }, [settings?.mapName]);  

  // Persist the persisted-prefix slice whenever the shared store changes.
  useEffect(() => { persistShared(sharedState); }, [sharedState]);

const tabProps = {
  settings,
  shared: sharedState,
  onSharedChange: updateShared,
  onNavigateTab: setActiveSection,
  onNavigateBack: handleBackFromFooterArticle,
  onRecordSnapshot: handleRecordSnapshot,
  lastRealTool,
};

  return (
    <LibraryContext.Provider value={libraryContextValue}>
      <div className="forgemaptoolkit" data-active-theme={activeThemeKey}>

        {showFirstRun && (
          <FirstRunModal
            onDone={s => { setSettings(s); setShowFirstRun(false); }}
            onSkip={handleFirstRunSkip}
          />
        )}
        {updateInfo && !showFirstRun && (
          <UpdateModal {...updateInfo} onClose={() => setUpdateInfo(null)} />
        )}

        {/* Suite chrome — banner + navbar retract as one body when a help
            overlay mounts (see .forgemaptoolkit-chrome rule), clearing the help rail. */}
        <div className="forgemaptoolkit-chrome">
          {/* The banner is the home screen's. In a tab it only repeated the
              suite's name above the navbar, so every tab gets that height for
              its own work, as the Texture Editor and 3D Viewer already did. */}
          {isHomepage && (
            <Banner activeSection={activeSection} previewSection={homeHoverId} lastRealTool={lastRealTool} />
          )}

          {(scanning || scanCounts) && (
            <ScanProgressBanner counts={scanning ? null : scanCounts} />
          )}

          {!isHomepage && (
            <MegaNavbar
              activeSection={activeSection}
              onNavigate={id => setActiveSection(id)}
            />
          )}
        </div>

        {isHomepage && (
          <HomeScreen
            onNavigate={(id) => { setHomeHoverId(null); setActiveSection(id); }}
            onFocusChange={setHomeHoverId}
            appVersion={appVersion}
            libraryScanned={library.scanned}
            scanning={scanning}
            settings={settings}
            mapName={settings?.mapName || null}
          />
        )}

        {!isHomepage && (
          <div className="tab-content" key={tabEpoch}>
            {renderTab(activeSection, { tabProps, settings, setSettings, sharedState })}
          </div>
        )}

{!isHomepage && !CHROMELESS_SECTIONS.has(activeSection) && (
  <Footer
    activeSection={activeSection}
    appVersion={appVersion}
    mapName={settings?.mapName || null}
    quickLinks={!!settings?.footerQuickLinks}
    onOpenArticle={handleOpenFooterArticle}
    footerReopenToken={footerReopenToken}
    lastRealTool={lastRealTool}
  />
)}

        <ShortcutOverlay activeSection={activeSection} />

        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    </LibraryContext.Provider>
  );
};

export default ForgeMapToolkit;
