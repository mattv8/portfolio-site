import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { computeHexGridLayout } from '@/lib/hex-math';
import type { HexGridLayoutResult, HexItemDescriptor } from '@/lib/hex-math';
import type { HexGridSettings, HexLayoutSlot } from '@/types/hex';
import { useMediaBreakpoint } from '@/hooks/useMediaBreakpoint';

export interface UseHexGridOptions {
  items: readonly HexItemDescriptor[];
  containerRef: React.RefObject<HTMLElement | null>;
  desktopWidth: number;
  settings: HexGridSettings;
  squaredId?: string | null;
  spawnEnabled?: boolean;
}

export function useHexGrid({ items, containerRef, desktopWidth, settings, squaredId, spawnEnabled = true }: UseHexGridOptions): {
  layout: HexGridLayoutResult; isMobile: boolean; maxCols: number; spawnReady: boolean;
} {
  const isMobile = useMediaBreakpoint();
  const [width, setWidth] = useState(desktopWidth);
  const [spawnReady, setSpawnReady] = useState(false);
  const previous = useRef<HexGridLayoutResult | null>(null);
  const [preserved, setPreserved] = useState<{ id: string; slot: HexLayoutSlot } | null>(null);
  useEffect(() => {
    const measure = () => {
      const measured = containerRef.current?.clientWidth || desktopWidth;
      setWidth(isMobile ? Math.min(measured, Math.max(0, window.innerWidth - settings.margin * 2)) : measured);
    };
    measure();
    let timer: ReturnType<typeof setTimeout>;
    const resize = () => {
      clearTimeout(timer);
      timer = setTimeout(measure, 100);
    };
    window.addEventListener('resize', resize);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    if (containerRef.current) observer?.observe(containerRef.current);
    return () => { window.removeEventListener('resize', resize); observer?.disconnect(); clearTimeout(timer); };
  }, [containerRef, desktopWidth, isMobile, settings.margin]);
  useEffect(() => {
    if (!spawnEnabled || spawnReady || items.length === 0) return;
    const frame = requestAnimationFrame(() => setSpawnReady(true));
    return () => cancelAnimationFrame(frame);
  }, [items.length, spawnReady, spawnEnabled]);
  const layout = useMemo(() => {
    const next = computeHexGridLayout(items, width, isMobile, settings);
    if (squaredId && preserved?.id === squaredId && next.slots[squaredId]) {
      next.slots[squaredId] = preserved.slot;
    }
    return next;
  }, [items, width, isMobile, settings, squaredId, preserved]);
  useLayoutEffect(() => {
    if (squaredId && previous.current?.slots[squaredId]) {
      setPreserved({ id: squaredId, slot: previous.current.slots[squaredId] });
    } else if (squaredId && layout.slots[squaredId]) {
      setPreserved({ id: squaredId, slot: layout.slots[squaredId] });
    } else {
      setPreserved(null);
    }
  // Capture the last committed position only when the selected tile changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [squaredId]);
  useLayoutEffect(() => { previous.current = layout; }, [layout]);
  return { layout, isMobile, maxCols: layout.maxCols, spawnReady };
}
