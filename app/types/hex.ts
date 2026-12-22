export type RGBTuple = [number, number, number];
export const LANDING_CATEGORIES = ['engineering', 'programming', 'film', 'resume', 'server', 'livestreaming'] as const;
export type LandingCategory = (typeof LANDING_CATEGORIES)[number];

export interface LandingAssetEntry {
  src: string;
  webp: string;
  avif: string;
  palette: RGBTuple[];
}

export interface LandingManifest {
  updatedAt: string;
  categories: Partial<Record<LandingCategory, LandingAssetEntry[]>>;
}

export interface HexGridSettings {
  hexWidth: number;
  margin: number;
}

export interface HexLayoutSlot {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface HexGridLayoutInfo {
  maxCols: number;
  containerHeight: number;
  isMobile: boolean;
}

export interface HexTileRenderContext {
  id: string;
  slot: HexLayoutSlot;
  isMobile: boolean;
  spawnPoint: { x: number; y: number };
  spawnReady: boolean;
}

export interface SquaredDimensions {
  width: number | string;
  height: number | string;
  top: number | string;
}
