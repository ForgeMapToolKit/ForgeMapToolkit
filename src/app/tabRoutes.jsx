import { Suspense, lazy, useState } from 'react';
import TabErrorBoundary from './TabErrorBoundary.jsx';

// Every tab is its own chunk, loaded when it is first opened: the start
// screen no longer parses all 26 tabs. preloadTabs() loads the rest once the
// app is idle, so a tab switch does not wait for its chunk.
const LOADERS = {
  Wreckage:           () => import('../features/emitter/wreckage/Wreckage.jsx'),
  Props:              () => import('../features/emitter/props/Props.jsx'),
  Emitter:            () => import('../features/emitter/emitter/Emitter.jsx'),
  CustomProps:        () => import('../features/scenery/custom-props/CustomProps.jsx'),
  Trees:              () => import('../features/scenery/trees/Trees.jsx'),
  RockErosion:        () => import('../features/scenery/rock-erosion/RockErosion.jsx'),
  WaveNormals:        () => import('../features/textures/wave-normals/WaveNormals.jsx'),
  TerrainType:        () => import('../features/emitter/terrain-type/TerrainType.jsx'),
  Stars:              () => import('../features/skybox/stars/Stars.jsx'),
  SkyboxGenerator:    () => import('../features/skybox/skybox-generator/SkyboxGenerator.jsx'),
  TextureEditor:      () => import('../features/textures/texture-editor/TextureEditor.jsx'),
  Viewer3D:           () => import('../features/textures/viewer3d/Viewer3D.jsx'),
  Contributions:      () => import('../features/community/contributions/Contributions.jsx'),
  Settings:           () => import('../features/system/settings/Settings.jsx'),
  ScmapTool:          () => import('../features/map-file/scmap/Scmap.jsx'),
  AdaptiveMapHelper:  () => import('../features/map-file/adaptive-map-helper/AdaptiveMapHelper.jsx'),
  HistoryTab:         () => import('../features/system/history/History.jsx'),
  MapResizerTab:      () => import('../features/transform/map-resizer/MapResizer.jsx'),
  MapRotatorTab:      () => import('../features/transform/map-rotator/MapRotator.jsx'),
  VersionConverter:   () => import('../features/transform/version-converter/VersionConverter.jsx'),
  PreviewImageTab:    () => import('../features/map-file/preview-image/PreviewImage.jsx'),
  BiomeChangerTab:    () => import('../features/transform/biome-changer/BiomeChanger.jsx'),
  SymmetryChecker:    () => import('../features/checks/symmetry-checker/SymmetryChecker.jsx'),
  FloatingTrees:      () => import('../features/checks/floating-trees/FloatingTrees.jsx'),
  CliTerminalTab:     () => import('../features/system/cli-terminal/CliTerminal.jsx'),
  FooterArticleTab:   () => import('./footer/article-tab/FooterArticleTab.jsx'),
};
const {
  Wreckage, Props, Emitter, CustomProps, Trees, RockErosion,
  WaveNormals, TerrainType, Stars, SkyboxGenerator, TextureEditor, Viewer3D,
  Contributions, Settings, ScmapTool, AdaptiveMapHelper, HistoryTab, MapResizerTab,
  MapRotatorTab, VersionConverter, PreviewImageTab, BiomeChangerTab, SymmetryChecker, FloatingTrees,
  CliTerminalTab, FooterArticleTab,
} = Object.fromEntries(
  Object.entries(LOADERS).map(([name, load]) => [name, lazyTab(load)]),
);

/**
 * React.lazy, except that once its chunk is loaded the tab renders at once.
 * Plain lazy() suspends on first render even when the chunk is already there,
 * which shows the empty fallback frame on every first visit to a tab. Which of
 * the two a mount uses is fixed for its lifetime: switching component type
 * later would remount the tab and lose its state.
 */
function lazyTab(load) {
  let mod = null;
  const loadOnce = () => load().then((m) => { mod = m; return m; });
  const Lazy = lazy(loadOnce);
  function Tab(props) {
    const [Impl] = useState(() => (mod ? mod.default : Lazy));
    return <Impl {...props} />;
  }
  Tab.load = loadOnce;
  return Tab;
}

let preloaded = false;
/** Fetch every tab chunk in the background; safe to call more than once. */
export function preloadTabs() {
  if (preloaded) return;
  preloaded = true;
  for (const C of [Wreckage, Props, Emitter, CustomProps, Trees, RockErosion,
    WaveNormals, TerrainType, Stars, SkyboxGenerator, TextureEditor, Viewer3D,
    Contributions, Settings, ScmapTool, AdaptiveMapHelper, HistoryTab, MapResizerTab,
    MapRotatorTab, VersionConverter, PreviewImageTab, BiomeChangerTab, SymmetryChecker, FloatingTrees,
    CliTerminalTab, FooterArticleTab]) C.load().catch(() => {});
}

/**
 * tabRoutes — single render registry for the suite's tabs.
 *
 * Keyed by the same section ids used for navigation (see home/data/toolRegistry.js).
 * Each entry is a renderer `(ctx) => element`, where ctx exposes everything a tab
 * may need; most tabs spread the common `tabProps`, a few take bespoke props.
 *
 * Footer articles are not listed individually -- ids of the form "footer:<slug>"
 * are caught in renderTab() below and routed to FooterArticleTab.
 *
 *   ctx = { tabProps, settings, setSettings, sharedState }
 */

const GuidesPlaceholder = () => (
  <div style={{
    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
    height: '100%', gap: '20px', fontFamily: 'var(--font-display)', textAlign: 'center', padding: '60px 20px',
  }}>
    <div style={{ fontSize: '3rem', opacity: 0.25 }}>📖</div>
    <div style={{ fontSize: '1.4rem', fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.7)' }}>
      Guides
    </div>
    <div style={{
      display: 'inline-flex', alignItems: 'center', gap: '8px',
      padding: '6px 16px', borderRadius: '4px',
      background: 'rgba(200,111,255,0.1)', border: '1px solid rgba(200,111,255,0.3)',
      color: '#C86FFF', fontSize: '0.78rem', fontWeight: 700, letterSpacing: '0.1em',
    }}>
      COMING IN V2
    </div>
    <p style={{ maxWidth: '400px', fontSize: '0.88rem', color: 'rgba(255,255,255,0.35)', lineHeight: 1.75, margin: 0 }}>
      An in-app guide library with tutorials, mapping tips and reference articles is planned for the next major release.
    </p>
  </div>
);

export const TAB_ROUTES = {
  wreckages:          (c) => <Wreckage        {...c.tabProps} />,
  props:              (c) => <Props           {...c.tabProps} />,
  customprops:        (c) => <CustomProps     {...c.tabProps} />,
  treemap:            (c) => <Trees           {...c.tabProps} />,
  rockerosion:        (c) => <RockErosion     {...c.tabProps} />,
  wavenormals:        (c) => <WaveNormals     {...c.tabProps} />,
  terraintype:        (c) => <TerrainType     {...c.tabProps} />,
  emitter:            (c) => <Emitter         {...c.tabProps} />,
  stars:              (c) => <Stars           {...c.tabProps} />,
  'skybox-generator': (c) => <SkyboxGenerator {...c.tabProps} />,
  'node-editor':      (c) => <TextureEditor   {...c.tabProps} />,
  viewer3d:           (c) => <Viewer3D        {...c.tabProps} />,
  scmaptool:          (c) => <ScmapTool       {...c.tabProps} />,
  adaptivemaphelper:  (c) => <AdaptiveMapHelper {...c.tabProps} />,
  history:            (c) => <HistoryTab settings={c.settings} shared={c.sharedState} />,
  mapresizer:         (c) => <MapResizerTab   {...c.tabProps} />,
  maprotator:         (c) => <MapRotatorTab   {...c.tabProps} />,
  versionconverter:   (c) => <VersionConverter  {...c.tabProps} />,
  previewimage:       (c) => <PreviewImageTab {...c.tabProps} />,
  biomechanger:       (c) => <BiomeChangerTab  {...c.tabProps} />,
  symmetrychecker:    (c) => <SymmetryChecker  {...c.tabProps} />,
  floatingtrees:      (c) => <FloatingTrees    {...c.tabProps} />,
  cliterminal:        (c) => <CliTerminalTab  {...c.tabProps} />,
  contributions:      (c) => <Contributions   {...c.tabProps} />,
  guides:             () => <GuidesPlaceholder />,
  settings:           (c) => <Settings onSave={c.setSettings} />,
};

/** Section ids that render their own full-bleed chrome (no suite footer). */
export const CHROMELESS_SECTIONS = new Set(['settings', 'guides']);

// Footer articles aren't entered in TAB_ROUTES individually -- one entry per
// id (about-fmt, changelog, licenses, ...) would just duplicate the list
// already in footerContentRegistry.js. Instead any id of the form
// "footer:<slug>" is recognised here and routed to a single shared component,
// which looks up its own title/teaser from the registry by slug.
const FOOTER_PREFIX = 'footer:';

/**
 * Load the chunk of one section, so the start tab mounts as it did before the
 * tabs were split (see lazyTab). Resolves at once for ids without a chunk.
 * Building the element renders nothing; it only names the component.
 */
const STUB_CTX = { tabProps: {}, settings: null, setSettings: () => {}, sharedState: {} };
export function loadTab(id) {
  const type = typeof id === 'string' && id.startsWith(FOOTER_PREFIX)
    ? FooterArticleTab
    : TAB_ROUTES[id]?.(STUB_CTX)?.type;
  return type?.load ? type.load().catch(() => {}) : Promise.resolve();
}

/** Whether a section id names something renderTab can show. */
export const hasTab = (id) =>
  typeof id === 'string' && (id.startsWith(FOOTER_PREFIX) || Object.hasOwn(TAB_ROUTES, id));

export const renderTab = (id, ctx) => {
  let element;
  if (typeof id === 'string' && id.startsWith(FOOTER_PREFIX)) {
    const slug = id.slice(FOOTER_PREFIX.length);
    element = <FooterArticleTab slug={slug} {...ctx.tabProps} />;
  } else {
    element = TAB_ROUTES[id]?.(ctx) ?? null;
  }
  // The fallback keeps the tab's box: an empty frame for the few
  // milliseconds a chunk needs, never a layout jump.
  return element && (
    <TabErrorBoundary key={id}>
      <Suspense fallback={<div className="tab-loading" />}>{element}</Suspense>
    </TabErrorBoundary>
  );
};
