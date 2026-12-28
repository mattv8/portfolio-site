export const MOBILE_BREAKPOINT_PX = 1000;
export const MOBILE_MEDIA_QUERY = `(max-width: ${MOBILE_BREAKPOINT_PX}px)`;
/** Keeps project dialogs below the fixed site header. */
export const PROJECT_PANEL_TOP = 'max(64px, 8dvh)';
export const PAGE_TRANSITION_MS = 500;
export const HEX_FLIP_DURATION_MS = 500;
export const HEX_MORPH_DURATION_MS = 500;
export const HEX_GRID_PRESETS = {
  large: { hexWidth: 275, margin: 10 },
  compact: { hexWidth: 200, margin: 10 },
} as const;
