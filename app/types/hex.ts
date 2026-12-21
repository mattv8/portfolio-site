export type RGBTuple = [number, number, number];
export type LandingCategory = 'server' | 'resume' | 'programming' | 'film' | 'livestreaming' | 'engineering';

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
  radius: number;
  margin: number;
}

export interface HexLayoutSlot {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SquaredDimensions {
  width: number | string;
  height: number | string;
  top: number | string;
}
