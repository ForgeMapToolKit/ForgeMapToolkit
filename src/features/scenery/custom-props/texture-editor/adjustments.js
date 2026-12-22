// ── Default adjustment state ──────────────────────────────────────────────────
// Shared by the texture sub-editor and the CustomProps parent. These used to
// live in TextureAdjustModal.jsx next to an overlay component nothing rendered.
export const DEFAULT_ADJUSTMENTS = {
  hue:        0,
  saturation: 100,
  brightness: 100,
  contrast:   100,
  gamma:      100,
  tint: { r: 255, g: 128, b: 0, opacity: 0 },
  selection: { enabled: false, x: 0, y: 0, w: 1, h: 1 },
};

export const adjHasChanges = (adj) => adj && (
  adj.hue !== 0 || adj.saturation !== 100 ||
  adj.brightness !== 100 || adj.contrast !== 100 ||
  (adj.gamma !== undefined && adj.gamma !== 100) ||
  (adj.tint && adj.tint.opacity > 0) ||
  adj.selection?.enabled
);
