/**
 * SkyView3D — the skybox as the game draws it, looked at from the map.
 *
 * sky.js (the port of effects/sky.fx) fed with the skyBox block the Skybox
 * tab would write into the map: the dome with its horizon and zenith
 * colours, the planets and stars cut from the albedo atlas, and the cirrus
 * layers drifting at the game's speed. Drag looks around, the wheel zooms.
 *
 *   <SkyView3D sky={buildSkyboxObject(...)} mapName="My_Map.v0001" />
 *
 * The textures are loaded by path ('node-editor-load-texture': the game's
 * archives, or the map's own folder for a /maps/ path) and kept until the
 * path changes; the numbers rebuild the sky on every change, which is cheap.
 * It only draws while it changes or the clouds move, and the clouds stop
 * while the window is behind another one (shared/appActivity.js).
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as THREE from 'three';
import { createSky } from './sky.js';
import { isAppActive, onAppActivity } from '../appActivity.js';
import { electronAPI } from '../../ipc';
import './SkyView3D.css';

function fromBase64(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** One texture by game path, or null; re-read only when the path changes. */
function useSkyTexture(path, mapName) {
  const [state, setState] = useState({ path: null, image: null });
  useEffect(() => {
    if (!path) { setState({ path: null, image: null }); return undefined; }
    let alive = true;
    electronAPI().invoke('node-editor-load-texture', { texturePath: path, mapName: mapName || null })
      .then((res) => {
        if (!alive) return;
        setState({ path, image: res?.success ? { width: res.width, height: res.height, data: fromBase64(res.rgba) } : null });
      })
      .catch(() => { if (alive) setState({ path, image: null }); });
    return () => { alive = false; };
  }, [path, mapName]);
  return state.path === path ? state.image : null;
}

/**
 * Expanded, the view moves to the document body: a tab aside sits under a
 * transformed ancestor, where position: fixed stays inside the aside. The
 * move remounts it, which costs one GL context and the texture reads.
 */
export default function SkyView3D(props) {
  const view = <SkyCanvas {...props} />;
  return props.expanded
    ? createPortal(<div className="sky3d-overlay">{view}</div>, document.body)
    : view;
}

function SkyCanvas({ sky, mapName = null, expanded = false, onToggleExpand = null }) {
  const mountRef = useRef(null);
  const ctx = useRef(null);
  const albedoImage = useSkyTexture(sky?.albedo, mapName);
  const cirrusImage = useSkyTexture(sky?.cirrusTexture, mapName);
  const [info, setInfo] = useState(null);

  // ── renderer, camera and the loop: once ──
  useEffect(() => {
    const mount = mountRef.current;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      setInfo({ error: 'No WebGL context available.' });
      return undefined;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.domElement.className = 'sky3d-canvas';
    mount.appendChild(renderer.domElement);
    const camera = new THREE.PerspectiveCamera(70, 1, 1, 10);
    camera.rotation.order = 'YXZ';
    const c = { renderer, camera, sky: null, yaw: 0, pitch: 0.18, time: 0, last: null, dirty: true, frame: 0, visible: true };
    ctx.current = c;

    const draw = (now) => {
      if (c.last != null && c.sky?.stats.cirrus && isAppActive()) c.time += ((now - c.last) / 1000) * 10;
      c.last = now;
      camera.rotation.set(c.pitch, c.yaw, 0);
      camera.updateMatrixWorld();
      if (c.sky) c.sky.render(renderer, camera, c.time);
      else { renderer.setClearColor(0x0b0e12, 1); renderer.clear(); }
    };
    const tick = (now) => {
      c.frame = 0;
      if (!c.visible || document.hidden) { c.last = null; return; }
      const animated = !!c.sky?.stats.cirrus && isAppActive();
      if (animated || c.dirty) { c.dirty = false; draw(now); } else c.last = now;
      if (animated) c.frame = requestAnimationFrame(tick);
    };
    c.kick = () => { c.dirty = true; if (!c.frame) c.frame = requestAnimationFrame(tick); };

    const resize = () => {
      const w = Math.max(1, mount.clientWidth), h = Math.max(1, mount.clientHeight);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      c.kick();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(mount);
    const io = new IntersectionObserver(([e]) => { c.visible = e.isIntersecting; if (c.visible) c.kick(); });
    io.observe(mount);
    const offActivity = onAppActivity(() => c.kick());

    // look around: drag turns the view, the wheel narrows or widens it
    let drag = null;
    const down = (e) => { drag = { x: e.clientX, y: e.clientY, yaw: c.yaw, pitch: c.pitch }; mount.setPointerCapture(e.pointerId); };
    const move = (e) => {
      if (!drag) return;
      const k = (camera.fov * Math.PI / 180) / Math.max(1, mount.clientHeight);
      c.yaw = drag.yaw + (e.clientX - drag.x) * k;
      c.pitch = Math.max(-0.6, Math.min(Math.PI / 2 - 0.01, drag.pitch + (e.clientY - drag.y) * k));
      c.kick();
    };
    const up = () => { drag = null; };
    const wheel = (e) => {
      e.preventDefault();
      camera.fov = Math.max(20, Math.min(110, camera.fov * Math.exp(e.deltaY * 0.001)));
      camera.updateProjectionMatrix();
      c.kick();
    };
    mount.addEventListener('pointerdown', down);
    mount.addEventListener('pointermove', move);
    mount.addEventListener('pointerup', up);
    mount.addEventListener('pointercancel', up);
    mount.addEventListener('wheel', wheel, { passive: false });
    resize();

    return () => {
      cancelAnimationFrame(c.frame);
      offActivity();
      ro.disconnect();
      io.disconnect();
      mount.removeEventListener('pointerdown', down);
      mount.removeEventListener('pointermove', move);
      mount.removeEventListener('pointerup', up);
      mount.removeEventListener('pointercancel', up);
      mount.removeEventListener('wheel', wheel);
      c.sky?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
      ctx.current = null;
    };
  }, []);

  // Escape leaves the expanded view
  useEffect(() => {
    if (!expanded || !onToggleExpand) return undefined;
    const key = (e) => { if (e.key === 'Escape') onToggleExpand(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [expanded, onToggleExpand]);

  // ── the sky itself: rebuilt from the numbers and the two textures ──
  useEffect(() => {
    const c = ctx.current;
    if (!c) return;
    c.sky?.dispose();
    c.sky = sky ? createSky({ ...sky, albedoImage, cirrusImage }) : null;
    setInfo(c.sky ? { decals: c.sky.stats.decals, cirrus: c.sky.stats.cirrus } : { error: 'No skybox to draw.' });
    c.kick();
  }, [sky, albedoImage, cirrusImage]);

  return (
    <div className={`sky3d${expanded ? ' sky3d--expanded' : ''}`}>
      <div className="sky3d-mount" ref={mountRef} />
      <div className="sky3d-bar">
        {info?.error
          ? <span>{info.error}</span>
          : <span>{info?.decals ?? 0} decals · {info?.cirrus ? 'cirrus moving' : 'no cirrus'} · drag to look, wheel to zoom</span>}
        {onToggleExpand && (
          <button type="button" className="sky3d-btn" onClick={onToggleExpand}>{expanded ? 'Close' : '⤢ Expand'}</button>
        )}
      </div>
    </div>
  );
}
