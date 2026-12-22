import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { useHexGrid } from '@/hooks/useHexGrid';
import { useHexTextFit } from '@/hooks/useHexTextFit';
import type { HexItemDescriptor } from '@/lib/hex-math';
import type { HexGridSettings, HexLayoutSlot } from '@/types/hex';

export interface HexGridProps {
  id?: string;
  className?: string;
  desktopWidth: number;
  desktopHeight?: number;
  settings: HexGridSettings;
  items: readonly HexItemDescriptor[];
  squaredId?: string | null;
  spawnEnabled?: boolean;
  onGridMouseEnter?: () => void;
  onGridMouseLeave?: () => void;
  onLayoutChange?: (info: { maxCols: number; containerHeight: number; isMobile: boolean }) => void;
  renderTile: (context: {
    id: string; slot: HexLayoutSlot; isMobile: boolean; hexWidth: number; hexHeight: number;
    spawnPoint: { x: number; y: number }; spawnReady: boolean;
  }) => ReactNode;
}

export function HexGrid({ id, className, desktopWidth, desktopHeight, settings, items, squaredId, spawnEnabled,
  onGridMouseEnter, onGridMouseLeave, onLayoutChange, renderTile }: HexGridProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const { layout, isMobile, maxCols, spawnReady } = useHexGrid({ items, containerRef, desktopWidth, settings, squaredId, spawnEnabled });
  const { containerHeight, hexWidth, hexHeight, spawnPoint, orderedVisibleIds, slots } = layout;
  useHexTextFit(containerRef, hexWidth, hexHeight);
  useEffect(() => {
    onLayoutChange?.({ maxCols, containerHeight, isMobile });
  }, [maxCols, containerHeight, isMobile, onLayoutChange]);

  return <div id={id} ref={containerRef} data-hex-grid className={className}
    onMouseEnter={onGridMouseEnter} onMouseLeave={onGridMouseLeave}
    style={{ width: isMobile ? '100%' : desktopWidth, height: isMobile ? containerHeight : desktopHeight ?? containerHeight }}>
    {orderedVisibleIds.map((tileId) => renderTile({ id: tileId, slot: slots[tileId], isMobile, hexWidth, hexHeight, spawnPoint, spawnReady }))}
  </div>;
}
