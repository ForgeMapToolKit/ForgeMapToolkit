/**
 * PropPreview3D — the prop being created, in 3D, before it is saved.
 *
 * Mounts the shared Scene3D (the 3D Viewer's engine) with the LOD0 mesh, its
 * albedo and the blueprint's UniformScale, and puts the measured size next to
 * the blueprint's SizeX/Y/Z. That pair is the check that matters most here:
 * a wrong UniformScale turns a tree into a skyscraper or a pebble, and a
 * Size far from the mesh gives the prop a collision box nobody can see.
 */
import { useEffect, useRef, useState } from 'react';
import { Scene3D } from '../../../shared/scene3d';
import { loadLooseMesh } from '../../../shared/scene3d/load.js';

const fmt = (v) => (Number.isFinite(v) ? v.toFixed(2) : '–');
const sizeText = (s) => (s ? `${fmt(s.x)} × ${fmt(s.y)} × ${fmt(s.z)}` : '–');

export default function PropPreview3D({ scmFile, albedoFile, scale, declared }) {
  const engineRef = useRef(null);
  const [engineTick, setEngineTick] = useState(0);
  const [state, setState] = useState({ status: 'idle' });
  const numScale = Number(scale) > 0 ? Number(scale) : 1;

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return undefined;
    if (!scmFile) { engine.setObject('prop', null); setState({ status: 'idle' }); return undefined; }
    let gone = false;
    setState({ status: 'loading' });
    loadLooseMesh(scmFile, albedoFile, numScale)
      .then((asset) => {
        if (gone) return;
        engine.setObject('prop', {
          ...asset.mesh, scale: asset.scale, texture: asset.texture, alphaCutout: asset.alphaCutout,
        });
        engine.frame('prop', { reset: true });
        setState({ status: 'ok', size: engine.objectSize('prop') });
      })
      .catch((e) => { if (!gone) setState({ status: 'failed', error: e.message }); });
    return () => { gone = true; };
  }, [scmFile, albedoFile, numScale, engineTick]);

  const d = declared && { x: Number(declared.x), y: Number(declared.y), z: Number(declared.z) };
  const off = state.size && d && [state.size.x / d.x, state.size.y / d.y, state.size.z / d.z]
    .some((k) => Number.isFinite(k) && (k > 2 || k < 0.5));

  return (
    <div className="acpo-preview3d">
      <Scene3D className="acpo-preview3d-scene" onEngine={(e) => { engineRef.current = e; if (e) setEngineTick((n) => n + 1); }} />
      <div className="acpo-preview3d-readout">
        {state.status === 'idle' && <span>Drop a LOD0 mesh to see the prop.</span>}
        {state.status === 'loading' && <span>Loading the mesh…</span>}
        {state.status === 'failed' && <span role="alert">The mesh could not be read: {state.error}</span>}
        {state.status === 'ok' && (
          <>
            <span>In game, at UniformScale {numScale}: {sizeText(state.size)}</span>
            {d && <span>Blueprint Size X × Y × Z: {sizeText(d)}</span>}
            {off && <span role="alert">Mesh and blueprint size differ by more than half. Check UniformScale or the Size values.</span>}
            {!albedoFile && <span>No albedo yet: drawn untextured.</span>}
          </>
        )}
      </div>
    </div>
  );
}
