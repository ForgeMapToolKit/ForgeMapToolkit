import { useRef, useEffect } from 'react';
import './LayerCard.css';

/**
 * LayerCard: one ground layer of a map, in every tab that lists them
 * (Terrain Type, Biome Changer). No box: a head row in the card-section
 * language (name, a read-out on the right, an action), the layer's pictures
 * on the left and its fields on the right, a faint line under each layer.
 *
 * A layer carries no colour of its own here: the pictures are the layer.
 */

// Decoded albedo thumbnail ({ w, h, rgba }) from resolve-stratum-albedos.
export function TextureThumb({ data, label, title, onClick, active }) {
  const ref = useRef(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, cv.width, cv.height);
    if (!data?.rgba) return;
    const off = document.createElement('canvas');
    off.width = data.w; off.height = data.h;
    off.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data.rgba), data.w, data.h), 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(off, 0, 0, cv.width, cv.height);
  }, [data]);
  return (
    <LayerThumb label={label} title={title} onClick={onClick} active={active}>
      {data?.rgba ? <canvas ref={ref} width={64} height={64} /> : <span className="layer-card-thumb-empty">—</span>}
    </LayerThumb>
  );
}

// One picture with its caption under it. `children` is the picture.
export function LayerThumb({ label, title, onClick, active, children }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      className={`layer-card-thumb${onClick ? ' layer-card-thumb--pick' : ''}${active ? ' is-on' : ''}`}
      onClick={onClick}
      title={title}
    >
      {children}
      {label && <span className="layer-card-thumb-label">{label}</span>}
    </Tag>
  );
}

export default function LayerCard({ title, meta, metaOn = false, action, thumbs, children, muted = false }) {
  return (
    <div className={`layer-card${muted ? ' layer-card--muted' : ''}`}>
      <div className="layer-card-head">
        <span className="ctrl-card-section">{title}</span>
        {meta != null && <span className={`layer-card-meta${metaOn ? ' is-on' : ''}`}>{meta}</span>}
        {action}
      </div>
      {thumbs && <div className="layer-card-thumbs">{thumbs}</div>}
      {children && <div className="layer-card-fields">{children}</div>}
    </div>
  );
}
