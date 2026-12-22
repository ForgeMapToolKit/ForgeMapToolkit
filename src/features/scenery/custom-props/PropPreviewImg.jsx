import React from 'react';
import useDdsPreview from '../../../shared/dds/useDdsPreview';

// ── Small component: img that handles DDS preview URLs transparently ─────────
export default function PropPreviewImg({ src, className, alt, style }) {
  const resolved = useDdsPreview(src);
  if (!resolved) return (
    <div className={className} style={{ ...style, display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: 'var(--surface-ghost)', color: 'var(--ink-22)', fontSize: 'var(--text-2xs)', fontFamily: 'var(--font-mono)' }}>DDS</div>
  );
  return <img className={className} src={resolved} alt={alt} style={style} />;
}
