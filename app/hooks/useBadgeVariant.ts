import { useLayoutEffect, useState, type RefObject } from 'react';
import { DIALOG_ROLE_SELECTOR, HEX_SELECTOR } from '@/lib/hex-dom';
import { parseCssColor, resolveBackdrop, variantForSamples, type BadgeVariant, type LayerColor } from '@/lib/background-contrast';
import type { RGBTuple } from '@/types/hex';

const SAMPLE_INSET_PX = 6;
const REFRESH_EVENTS = ['scroll', 'resize', 'transitionend', 'animationend'] as const;

function layerColor(element: Element): LayerColor {
  if (element.id === 'bgvideo') return 'video';
  const style = getComputedStyle(element);
  const color = parseCssColor(style.backgroundColor);
  if (!color) return 'unknown';
  return color.a === 0 && style.backgroundImage !== 'none' ? 'unknown' : color;
}

/** Hex faces ignore pointer events, so a hit on a tile reads its visible face; dialog content is read as-is. */
function layerSource(hit: Element): Element {
  if (hit.closest(DIALOG_ROLE_SELECTOR)) return hit;
  const hex = hit.closest(HEX_SELECTOR);
  const face = hex?.classList.contains('flipped') ? 'back' : 'front';
  return hex?.querySelector(`[data-hex-face="${face}"]`) ?? hit;
}

function sampleAt(x: number, y: number, badge: Element): RGBTuple | null {
  const seen = new Set<Element>();
  const layers: LayerColor[] = [];
  for (const hit of document.elementsFromPoint(x, y)) {
    if (badge.contains(hit)) continue;
    const source = layerSource(hit);
    if (seen.has(source)) continue;
    seen.add(source);
    layers.push(layerColor(source));
  }
  return resolveBackdrop(layers);
}

/** The centre and four inset corners of each roughly square part, so a wide element is sampled evenly along its length. */
function samplePoints({ left, top, bottom, width, height }: DOMRect): [number, number][] {
  const partCount = height > 0 ? Math.max(1, Math.round(width / height)) : 1;
  const partWidth = width / partCount;
  return Array.from({ length: partCount }, (_, part) => left + part * partWidth).flatMap((partLeft): [number, number][] => {
    const partRight = partLeft + partWidth;
    return [
      [(partLeft + partRight) / 2, (top + bottom) / 2],
      [partLeft + SAMPLE_INSET_PX, top + SAMPLE_INSET_PX], [partRight - SAMPLE_INSET_PX, top + SAMPLE_INSET_PX],
      [partLeft + SAMPLE_INSET_PX, bottom - SAMPLE_INSET_PX], [partRight - SAMPLE_INSET_PX, bottom - SAMPLE_INSET_PX],
    ];
  });
}

/** Pass the displayed page as refreshKey so a page swap is sampled before its fade-in. */
export function useBadgeVariant(badgeRef: RefObject<HTMLElement | null>, refreshKey?: string): BadgeVariant {
  const [variant, setVariant] = useState<BadgeVariant>('light');
  useLayoutEffect(() => {
    const badge = badgeRef.current;
    if (!badge || typeof document.elementsFromPoint !== 'function') return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const points = samplePoints(badge.getBoundingClientRect());
      setVariant((current) => variantForSamples(current, points.map(([x, y]) => sampleAt(x, y, badge))));
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure); };
    measure();
    for (const type of REFRESH_EVENTS) window.addEventListener(type, schedule, { capture: true, passive: true });
    return () => {
      cancelAnimationFrame(frame);
      for (const type of REFRESH_EVENTS) window.removeEventListener(type, schedule, { capture: true });
    };
  }, [badgeRef, refreshKey]);
  return variant;
}
