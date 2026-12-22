import React from 'react';
import Wreckage          from '../features/emitter/wreckage/Wreckage.jsx';
import Props             from '../features/emitter/props/Props.jsx';
import Emitter           from '../features/emitter/emitter/Emitter.jsx';
import CustomProps       from '../features/scenery/custom-props/CustomProps.jsx';
import Trees             from '../features/scenery/trees/Trees.jsx';
import RockErosion       from '../features/scenery/rock-erosion/RockErosion.jsx';
import WaveNormals       from '../features/textures/wave-normals/WaveNormals.jsx';
import TerrainType        from '../features/emitter/terrain-type/TerrainType.jsx';
import Stars             from '../features/skybox/stars/Stars.jsx';
import SkyboxGenerator   from '../features/skybox/skybox-generator/SkyboxGenerator.jsx';
import TextureEditor     from '../features/textures/texture-editor/TextureEditor.jsx';
import Viewer3D          from '../features/textures/viewer3d/Viewer3D.jsx';
import Contributions     from '../features/community/contributions/Contributions.jsx';
import Settings          from '../features/system/settings/Settings.jsx';
import ScmapTool         from '../features/map-tools/scmap/Scmap.jsx';
import AdaptiveMapHelper from '../features/map-tools/adaptive-map-helper/AdaptiveMapHelper.jsx';
import HistoryTab        from '../features/system/history/History.jsx';
import MapResizerTab     from '../features/map-tools/map-resizer/MapResizer.jsx';
import MapRotatorTab     from '../features/map-tools/map-rotator/MapRotator.jsx';
import VersionConverter  from '../features/map-tools/version-converter/VersionConverter.jsx';
import PreviewImageTab   from '../features/map-tools/preview-image/PreviewImage.jsx';
import BiomeChangerTab   from '../features/map-tools/biome-changer/BiomeChanger.jsx';
import SymmetryChecker   from '../features/map-tools/symmetry-checker/SymmetryChecker.jsx';
import FloatingTrees     from '../features/map-tools/floating-trees/FloatingTrees.jsx';
import CliTerminalTab    from '../features/system/cli-terminal/CliTerminal.jsx';
import FooterArticleTab  from './footer/article-tab/FooterArticleTab.jsx';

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
    height: '100%', gap: '20px', fontFamily: 'Poppins, sans-serif', textAlign: 'center', padding: '60px 20px',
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

export const renderTab = (id, ctx) => {
  if (typeof id === 'string' && id.startsWith(FOOTER_PREFIX)) {
    const slug = id.slice(FOOTER_PREFIX.length);
    return <FooterArticleTab slug={slug} {...ctx.tabProps} />;
  }
  return TAB_ROUTES[id]?.(ctx) ?? null;
};
