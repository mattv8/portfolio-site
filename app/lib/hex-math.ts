import type { HexGridSettings, HexLayoutSlot, RGBTuple } from '@/types/hex';

export interface HexItemDescriptor {
  id: string;
  isLogo?: boolean;
  isInvisible?: boolean;
}

export interface HexGridLayoutResult {
  slots: Record<string, HexLayoutSlot>;
  orderedVisibleIds: string[];
  containerWidth: number;
  containerHeight: number;
  maxCols: number;
  spawnPoint: { x: number; y: number };
  hexWidth: number;
  hexHeight: number;
}

export function calculateHexHeight(hexWidth: number): number {
  return Math.sqrt(3) * (hexWidth / 2);
}

export function computeHexGridLayout(
  items: readonly HexItemDescriptor[], availableWidth: number, isMobile: boolean, settings: HexGridSettings,
): HexGridLayoutResult {
  const hexWidth = isMobile ? (availableWidth + settings.margin * 2) / 2 : settings.hexWidth;
  const hexHeight = calculateHexHeight(hexWidth);
  const stepX = hexWidth * 0.75 + settings.margin;
  const maxCols = isMobile ? 2 : Math.max(1, Math.floor((availableWidth - hexWidth) / stepX) + 1);
  const ordered = isMobile
    ? [...items.filter((item) => item.isLogo && !item.isInvisible), ...items.filter((item) => !item.isLogo && !item.isInvisible)]
    : [...items];
  const slots: Record<string, HexLayoutSlot> = {};
  let containerHeight = 0;
  ordered.forEach((item, index) => {
    const row = Math.floor(index / maxCols);
    const col = index % maxCols;
    const staggerColumn = col % 2 === 0 ? 1 : 0;
    const x = (isMobile ? settings.margin : 0) + col * stepX;
    const y = isMobile
      ? row * (hexHeight + settings.margin * 2) + col * (hexHeight / 2 + settings.margin)
      : row * (hexHeight + settings.margin) + staggerColumn * (hexHeight / 2 + settings.margin / 2);
    slots[item.id] = { x, y, width: hexWidth, height: hexHeight };
    if (!item.isInvisible) containerHeight = Math.max(containerHeight, y + hexHeight);
  });
  const spawn = containerHeight / 2 - hexWidth / 2 - settings.margin;
  return {
    slots, orderedVisibleIds: ordered.filter((item) => !item.isInvisible).map((item) => item.id),
    containerWidth: availableWidth, containerHeight, maxCols, spawnPoint: { x: spawn, y: spawn }, hexWidth, hexHeight,
  };
}

export function computeRadialSpread(
  slot: { x: number; y: number }, centerSlot: { x: number; y: number }, distancePx = 25,
): { x: number; y: number } {
  const dx = slot.x - centerSlot.x;
  const dy = slot.y - centerSlot.y;
  if (dx === 0) return { x: slot.x, y: slot.y + (dy < 0 ? -distancePx : distancePx) };
  const slope = dy / dx;
  const direction = dx < 0 ? -1 : 1;
  const delta = direction * distancePx / Math.sqrt(1 + slope * slope);
  return { x: slot.x + delta, y: slot.y + slope * delta };
}

function toLinearChannel(value: number): number {
  const normalized = value / 255;
  return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance([r, g, b]: RGBTuple): number {
  return 0.2126 * toLinearChannel(r) + 0.7152 * toLinearChannel(g) + 0.0722 * toLinearChannel(b);
}

export function getReadableTextColorForRgb(rgb: RGBTuple): 'white' | 'black' {
  const luminance = relativeLuminance(rgb);
  const whiteContrast = 1.05 / (luminance + 0.05);
  const blackContrast = (luminance + 0.05) / 0.05;
  return whiteContrast >= blackContrast ? 'white' : 'black';
}

export function rgbToCss(color: RGBTuple | string): string {
  return typeof color === 'string' ? color : `rgb(${color.join(', ')})`;
}

export function hexToRgbTuple(hex: string): RGBTuple | null {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex);
  if (!match) return null;
  const digits = match[1].length === 3 ? [...match[1]].map((digit) => digit + digit).join('') : match[1];
  return [0, 2, 4].map((index) => parseInt(digits.slice(index, index + 2), 16)) as RGBTuple;
}
