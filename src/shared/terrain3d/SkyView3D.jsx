/**
 * SkyView3D — the skybox as the game draws it, looked at from the map.
 *
 * sky.js (the port of effects/sky.fx) fed with the skyBox block the Skybox
 * tab would write into the map: the dome with its horizon and zenith
 * colours, the planets and stars cut from the albedo atlas, and the cirrus
 * layers drifting at the game's speed.
 *
 * With a map named, the map's own terrain stands under that sky (the 3D
 * Viewer's terrain scene, terrainScene.js, with the tab's sky in place of the
 * map's); "Hide terrain" shows the bare sky. The clock runs at the game's
 * speed, faster (4×, 16×) to see the clouds travel, or stops; "Turn" turns
 * the view slowly on its own. Drag looks around (around the map, with the
 * terrain), the wheel zooms.
 *
 *   <SkyView3D sky={buildSkyboxObject(...)} mapName="My_Map.v0001" mapFolder="…\\My_Map.v0001" />
 *
 * The textures are loaded by path ('node-editor-load-texture': the game's
 * archives, or the map's own folder for a /maps/ path) and kept until the
 * path changes; the numbers rebuild the sky on every change, which is cheap.
 * It draws only while something changes or moves, at most 30 times a second,
 * and nothing moves while the window is behind another one
 * (shared/appActivity.js).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as THREE from 'three';
import { createSky } from './sky.js';
import { createBloom } from './bloom.js';
import { useMapTerrain, useTerrainProps } from './useMapTerrain.js';
import { isAppActive, onAppActivity, createFrameScheduler } from '../appActivity.js';
import { electronAPI } from '../../ipc';
import Switch from '../../design-system/components/switch/Switch.jsx';
import './SkyView3D.css';

const RATES = [1, 4, 16];
const SKY_TURN = 0.05;       // radians a second: a full turn in about two minutes
const TERRAIN_TURN = 0.06;
const ANIMATION_FPS = 30;

/** One texture by game path, or null; re-read only when the path changes. */
function useSkyTexture(path, mapName) {
  const [state, setState] = useState({ path: null, image: null });
  useEffect(() => {
    if (!path) { setState({ path: null, image: null }); return undefined; }
    let alive = true;
    electronAPI().invoke('node-editor-load-texture', { texturePath: path, mapName: mapName || null })
      .then((res) => {
        if (!alive) return;
        setState({ path, image: res?.success ? { width: res.width, height: res.height, data: res.rgba } : null });
      })
      .catch(() => { if (alive) setState({ path, image: null }); });
    return () => { alive = false; };
  }, [path, mapName]);
  return state.path === path ? state.image : null;
}

// The tab's colours, read where the view sat in the tab, for the overlay.
const TAB_VARS = ['--tab-color', '--tab-glow', '--tab-glow-strong', '--current-accent'];

/**
 * Expanded, the view moves to the document body: a tab aside sits under a
 * transformed ancestor, where position: fixed stays inside the aside. The
 * move remounts the canvas, which costs one GL context and the texture
 * reads; the controls' state lives here and survives it.
 */
export default function SkyView3D(props) {
  const [terrainOn, setTerrainOn] = useState(true);
  const [playing, setPlaying] = useState(true);
  const [rate, setRate] = useState(1);
  const [turning, setTurning] = useState(false);
  const controls = { terrainOn, setTerrainOn, playing, setPlaying, rate, setRate, turning, setTurning };
  const view = <SkyCanvas {...props} controls={controls} />;
  // On the body the tab's colours are gone: carry them over from where the
  // view sat.
  const anchorRef = useRef(null);
  const [tabVars, setTabVars] = useState(null);
  useLayoutEffect(() => {
    if (!props.expanded || !anchorRef.current) return;
    const cs = getComputedStyle(anchorRef.current);
    setTabVars(Object.fromEntries(TAB_VARS.map((n) => [n, cs.getPropertyValue(n)]).filter(([, v]) => v)));
  }, [props.expanded]);
  if (!props.expanded) return view;
  // `panel`: what the tab sets beside the big view, its options
  return (
    <>
      <span ref={anchorRef} hidden />
      {createPortal(
        props.panel
          ? <div className="sky3d-overlay sky3d-overlay--panel trace-tab" style={tabVars || undefined}>{view}<aside className="sky3d-panel">{props.panel}</aside></div>
          : <div className="sky3d-overlay" style={tabVars || undefined}>{view}</div>,
        document.body)}
    </>
  );
}

/**
 * `extraPlanets` (with no `sky`): the map's own sky with these planets added
 * ([{ position, rotation, scale, uv }] in sky units), as the Stars tab's
 * inject appends its stars to the map's list. The map's sky comes from the
 * terrain's load, so the sky alone shows it once the terrain view has read it.
 */
function SkyCanvas({ sky: ownSky = null, extraPlanets = null, mapName = null, mapFolder = null, expanded = false, onToggleExpand = null, controls, onPlanetMove = null, planetCount = 0 }) {
  const [mapSky, setMapSky] = useState(null);
  useEffect(() => { setMapSky(null); }, [mapFolder]);
  const sky = useMemo(() => {
    if (ownSky || !extraPlanets) return ownSky;
    return mapSky ? { ...mapSky, planets: [...(mapSky.planets || []), ...extraPlanets] } : null;
  }, [ownSky, extraPlanets, mapSky]);
  // dragging a planet: the tab's own planets (the first planetCount) move
  const planetMoveRef = useRef(onPlanetMove);
  planetMoveRef.current = onPlanetMove;
  const planetCountRef = useRef(planetCount);
  planetCountRef.current = planetCount;
  const albedoImage = useSkyTexture(sky?.albedo, mapName);
  const cirrusImage = useSkyTexture(sky?.cirrusTexture, mapName);
  const glowImage = useSkyTexture(sky?.decalGlowMultiplier > 0 ? sky?.glow : null, mapName);
  // a map's sky arrives with its images; a tab's gets them read here
  const full = useMemo(() => (sky ? { ...sky, albedoImage: albedoImage || sky.albedoImage || null, cirrusImage: cirrusImage || sky.cirrusImage || null, glowImage: glowImage || sky.glowImage || null } : null), [sky, albedoImage, cirrusImage, glowImage]);
  const [info, setInfo] = useState(null);
  const { terrainOn, setTerrainOn, playing, setPlaying, rate, setRate, turning, setTurning } = controls;
  const withTerrain = terrainOn && !!mapFolder;
  const speed = playing ? rate : 0;

  // Escape leaves the expanded view
  useEffect(() => {
    if (!expanded || !onToggleExpand) return undefined;
    const key = (e) => { if (e.key === 'Escape') onToggleExpand(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [expanded, onToggleExpand]);

  const nextRate = RATES[(RATES.indexOf(rate) + 1) % RATES.length];
  // Only what needs saying: the terrain still loading, or an error.
  const text = info?.error ? info.error : info?.loading ? 'Loading the terrain…' : '';

  // The controls sit in the row above the view, as over every preview
  // (EntityPanel's .mp-view-row): the view's own switches on the left, the
  // actions on the right. The picture itself carries nothing.
  return (
    <div className={`sky3d-frame${expanded ? ' sky3d-frame--expanded' : ''}`}>
      <div className="mp-view-row">
        <div className="mp-view-tools">
          <Switch inline value={turning} onChange={setTurning} label="Turn" title="Turn the view slowly on its own" />
          {mapFolder && (
            <Switch inline value={withTerrain} onChange={() => setTerrainOn(!terrainOn)} label="Terrain"
              title="The map's terrain under the sky" />
          )}
          {text && <span className="mp-loading" role={info?.error ? 'alert' : undefined}>{text}</span>}
        </div>
        <div className="mp-action-tools">
          <button type="button" className="ctrl-btn-meta" onClick={() => setPlaying(!playing)}
            title={playing ? 'Stop the clouds' : 'Let the clouds move again'}>{playing ? 'Pause' : 'Play'}</button>
          <button type="button" className="ctrl-btn-meta" onClick={() => setRate(nextRate)}
            title={`The clouds at ${rate}× the game's speed; click for ${nextRate}×`}>{rate}×</button>
          {onToggleExpand && (
            <button type="button" className="ctrl-btn-meta" onClick={onToggleExpand}
              title={expanded ? 'Back to the tab (Escape)' : 'Fill the window'}>{expanded ? 'Close' : 'Expand'}</button>
          )}
        </div>
      </div>
      <div className={`sky3d${expanded ? ' sky3d--expanded' : ''}`} data-sky-mode={withTerrain ? 'terrain' : 'sky'}>
        {withTerrain
          ? <TerrainSky key={mapFolder} sky={full} mapFolder={mapFolder} mapName={mapName} speed={speed} turn={turning ? TERRAIN_TURN : 0} onInfo={setInfo} onMapSky={extraPlanets ? setMapSky : null} />
          : <BareSky sky={full} speed={speed} turn={turning ? SKY_TURN : 0} onInfo={setInfo} planetMoveRef={planetMoveRef} planetCountRef={planetCountRef} />}
      </div>
    </div>
  );
}

/** The map's terrain and props under the tab's sky: the 3D Viewer's scene, framed low. */
function TerrainSky({ sky, mapFolder, mapName, speed, turn, onInfo, onMapSky = null }) {
  const t = useMapTerrain({ active: true, mapFolder, mapName });
  useTerrainProps(t, mapName);   // the map's own props stand on it too
  const { setSpeed } = t;
  const framed = useRef(false);
  const loaded = !!t.status?.scmap;

  useEffect(() => {
    const stats = t.sceneRef.current?.setSky(sky);
    if (t.failed) onInfo({ error: 'No WebGL context available.' });
    else if (t.status?.error) onInfo({ error: t.status.error });
    else if (!loaded) onInfo({ loading: true });
    else onInfo({ decals: stats?.decals ?? 0, cirrus: stats?.cirrus ?? 0, glow: !!stats?.glow, map: t.status.scmap });
  }, [sky, t.status, t.failed, t.sceneRef, loaded, onInfo]);

  useEffect(() => {
    if (loaded && !framed.current) { framed.current = true; t.sceneRef.current?.frame({ horizon: true }); }
  }, [loaded, t.sceneRef]);
  useEffect(() => { if (loaded) onMapSky?.(t.sceneRef.current?.mapSkyObject?.() || null); }, [loaded, onMapSky, t.sceneRef]);
  useEffect(() => { setSpeed(speed); }, [speed, setSpeed]);
  useEffect(() => { t.sceneRef.current?.setTurn(turn); }, [turn, t.status, t.sceneRef]);

  return <div ref={t.mountRef} className="sky3d-mount" />;
}

/** The sky alone, seen from the middle of the map. */
function BareSky({ sky, speed, turn, onInfo, planetMoveRef, planetCountRef }) {
  const mountRef = useRef(null);
  const ctx = useRef(null);

  // ── renderer, camera and the loop: once ──
  useEffect(() => {
    const mount = mountRef.current;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      onInfo({ error: 'No WebGL context available.' });
      return undefined;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.domElement.className = 'sky3d-canvas';
    mount.appendChild(renderer.domElement);
    const camera = new THREE.PerspectiveCamera(70, 1, 1, 10);
    camera.rotation.order = 'YXZ';
    const c = { renderer, camera, sky: null, yaw: 0, pitch: 0.18, time: 0, last: null, lastDraw: 0, dirty: true, visible: true, speed: 1, turn: 0 };
    ctx.current = c;

    const animating = () => isAppActive() && (!!c.turn || (c.speed > 0 && !!c.sky?.stats.cirrus));
    const draw = (now) => {
      if (c.last != null && isAppActive()) {
        const dt = (now - c.last) / 1000;
        c.time += dt * 10 * c.speed;
        c.yaw += dt * c.turn;
      }
      c.last = now;
      c.lastDraw = now;
      camera.rotation.set(c.pitch, c.yaw, 0);
      camera.updateMatrixWorld();
      if (c.sky && c.sky.stats.glow) {
        // the game's bloom over the sky (bloom.js): the frame, the decals'
        // glow into the mask, then copy, blur and add
        c.bloom ||= createBloom(renderer);
        c.bloom.resize();
        renderer.setRenderTarget(c.bloom.frame);
        c.sky.render(renderer, camera, c.time);
        renderer.setRenderTarget(c.bloom.mask);
        c.sky.renderGlow(renderer, camera);
        c.bloom.compose();
      } else if (c.sky) c.sky.render(renderer, camera, c.time);
      else { renderer.setClearColor(0x0b0e12, 1); renderer.clear(); }
    };
    const tick = (now) => {
      if (!c.visible || document.hidden) { c.last = null; return; }
      const animated = animating();
      if (c.dirty || (animated && now - c.lastDraw >= 800 / ANIMATION_FPS)) { c.dirty = false; draw(now); }
      else if (!animated) c.last = null;
      if (animated) frames.after(c.lastDraw + 1000 / ANIMATION_FPS - performance.now() - 2);
    };
    const frames = createFrameScheduler(tick);
    c.kick = () => { c.dirty = true; frames.now(); };

    // A hidden tab lays the mount out at 0 x 0; resizing the canvas to that
    // and back cleared it, and the dome flashed when the tab came back. A
    // zero size is skipped, a real one redraws at once instead of a frame later.
    let sized = '';
    const resize = () => {
      const w = mount.clientWidth, h = mount.clientHeight;
      if (w < 1 || h < 1 || `${w}x${h}` === sized) return;
      sized = `${w}x${h}`;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      c.dirty = false;
      draw(performance.now());
    };
    const ro = new ResizeObserver(resize);
    ro.observe(mount);
    const io = new IntersectionObserver(([e]) => { c.visible = e.isIntersecting; if (c.visible) c.kick(); });
    io.observe(mount);
    const offActivity = onAppActivity(() => c.kick());

    // look around: drag turns the view, the wheel narrows or widens it around
    // the spot under the cursor
    let drag = null;
    let planetDrag = null;
    const ndcOf = (e) => {
      const b = mount.getBoundingClientRect();
      return [((e.clientX - b.left) / b.width) * 2 - 1, -(((e.clientY - b.top) / b.height) * 2 - 1)];
    };
    const down = (e) => {
      if (planetMoveRef.current && c.sky?.planetAt && e.button === 0) {
        const [nx, ny] = ndcOf(e);
        const i = c.sky.planetAt(nx, ny, planetCountRef.current);
        if (i >= 0) { planetDrag = { i, pos: null }; mount.setPointerCapture(e.pointerId); return; }
      }
      drag = { x: e.clientX, y: e.clientY, yaw: c.yaw, pitch: c.pitch }; mount.setPointerCapture(e.pointerId);
    };
    const move = (e) => {
      if (planetDrag) {
        const [nx, ny] = ndcOf(e);
        planetDrag.pos = c.sky.movePlanet(planetDrag.i, nx, ny) || planetDrag.pos;
        c.kick();
        return;
      }
      if (!drag) return;
      const k = (camera.fov * Math.PI / 180) / Math.max(1, mount.clientHeight);
      c.yaw = drag.yaw + (e.clientX - drag.x) * k;
      c.pitch = Math.max(-0.6, Math.min(Math.PI / 2 - 0.01, drag.pitch + (e.clientY - drag.y) * k));
      c.kick();
    };
    const up = () => {
      drag = null;
      if (planetDrag?.pos) planetMoveRef.current?.(planetDrag.i, planetDrag.pos);
      planetDrag = null;
    };
    const wheel = (e) => {
      e.preventDefault();
      const [nx, ny] = ndcOf(e);
      camera.rotation.set(c.pitch, c.yaw, 0);   // several wheel events can come before one draw
      camera.updateMatrixWorld();
      const held = new THREE.Vector3(nx, ny, 0.5).unproject(camera).sub(camera.position).normalize();
      camera.fov = Math.max(20, Math.min(110, camera.fov * Math.exp(e.deltaY * 0.001)));
      camera.updateProjectionMatrix();
      // Turn the view (pitch, then yaw) so the cursor is on that spot again.
      const t = Math.tan((camera.fov * Math.PI) / 360);
      const v = new THREE.Vector3(nx * t * camera.aspect, ny * t, -1).normalize();
      const s = held.y / Math.hypot(v.y, v.z);
      if (Math.abs(s) <= 1) {
        // two pitches put it at that height, one of them past the zenith: the nearer one
        const up = Math.asin(s), off = Math.atan2(v.y, -v.z);
        const near = (p) => Math.abs(p - off - c.pitch);
        const p = near(up) <= near(Math.PI - up) ? up : Math.PI - up;
        c.pitch = Math.max(-0.6, Math.min(Math.PI / 2 - 0.01, p - off));
        const z = v.y * Math.sin(c.pitch) + v.z * Math.cos(c.pitch);
        c.yaw = Math.atan2(held.x, held.z) - Math.atan2(v.x, z);
      }
      c.kick();
    };
    mount.addEventListener('pointerdown', down);
    mount.addEventListener('pointermove', move);
    mount.addEventListener('pointerup', up);
    mount.addEventListener('pointercancel', up);
    mount.addEventListener('wheel', wheel, { passive: false });
    resize();

    return () => {
      frames.cancel();
      offActivity();
      ro.disconnect();
      io.disconnect();
      mount.removeEventListener('pointerdown', down);
      mount.removeEventListener('pointermove', move);
      mount.removeEventListener('pointerup', up);
      mount.removeEventListener('pointercancel', up);
      mount.removeEventListener('wheel', wheel);
      c.sky?.dispose();
      c.bloom?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
      ctx.current = null;
    };
  }, [onInfo]);

  // the clock and the turn
  useEffect(() => {
    const c = ctx.current;
    if (!c) return;
    c.speed = speed;
    c.turn = turn;
    c.kick();
  }, [speed, turn]);

  // ── the sky itself: rebuilt from the numbers and the two textures ──
  useEffect(() => {
    const c = ctx.current;
    if (!c) return;
    c.sky?.dispose();
    c.sky = sky ? createSky(sky) : null;
    onInfo(c.sky ? { decals: c.sky.stats.decals, cirrus: c.sky.stats.cirrus, glow: c.sky.stats.glow } : { error: 'No skybox to draw.' });
    c.kick();
  }, [sky, onInfo]);

  return <div className="sky3d-mount" ref={mountRef} title="Drag a planet to move it; drag the sky to look around" />;
}
