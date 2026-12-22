import { useEffect, useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { fitHexText, medianCap } from '@/lib/fit-hex-text';
import { HEX_SELECTOR, HEX_TEXT_SELECTOR, isStatListElement } from '@/lib/hex-dom';
import type { TextFit } from '@/lib/fit-hex-text';

const FALLBACK_HEIGHT_RATIO = 0.1;
const TITLE_LINES = 2;
const BACK_SCALE = 0.8;

interface HexSize { width: number; height: number }

interface CachedFit {
  tileId: string;
  kind: string;
  isList: boolean;
  measured: boolean;
  signature: string;
  height: number;
  solved: TextFit;
  applied: TextFit;
  cap: number;
}

function fitOrFallback(element: HTMLElement, host: HTMLElement, size: HexSize, fallback: TextFit, cap?: number): { fit: TextFit; success: boolean } {
  try { return { fit: fitHexText(element, host, size, { cap, maxLines: element.dataset.hexText === 'title' ? TITLE_LINES : undefined }), success: true }; }
  catch { return { fit: fallback, success: false }; }
}

function capForKind(entries: CachedFit[], kind: string, height: number): number {
  const matching = entries.filter((entry) => entry.kind === kind && entry.measured);
  if (!matching.length) return Infinity;
  const ratios = matching.map((entry) => entry.solved.fontSize / entry.height);
  if (kind === 'title') return medianCap(ratios) * height;
  // Stat lists are already dense, so they only shrink to the size their longest list needs.
  if (matching.some((entry) => entry.isList)) return Math.min(...ratios) * height;
  return medianCap(ratios) * BACK_SCALE * height;
}

function fitGrid(host: HTMLElement, cache: Map<string, CachedFit>, size: HexSize) {
  const tileIds = new Set(Array.from(host.querySelectorAll(HEX_SELECTOR), ({ id }) => id));
  // An opened tile has no text element, but its entry stays so its neighbours keep their size.
  for (const [key, { tileId }] of cache) if (!tileIds.has(tileId)) cache.delete(key);
  const elements = new Map<string, HTMLElement>();
  for (const element of host.querySelectorAll<HTMLElement>(HEX_TEXT_SELECTOR)) {
    const tileId = element.closest(HEX_SELECTOR)?.id ?? '';
    const kind = element.dataset.hexText ?? '';
    const key = `${tileId}:${kind}`;
    if (!element.textContent?.trim()) {
      cache.delete(key);
      element.dataset.hexTextFitted = '';
      continue;
    }
    elements.set(key, element);
    const signature = JSON.stringify([element.innerHTML, size.width, size.height]);
    if (cache.get(key)?.signature === signature) continue;
    const result = fitOrFallback(element, host, size, { fontSize: size.height * FALLBACK_HEIGHT_RATIO, width: size.width });
    cache.set(key, { tileId, kind, isList: isStatListElement(element), measured: result.success,
      signature: result.success ? signature : '', height: size.height, solved: result.fit, applied: result.fit, cap: Infinity });
  }
  const entries = [...cache.values()];
  const caps = { title: capForKind(entries, 'title', size.height), back: capForKind(entries, 'back', size.height) };
  for (const [key, element] of elements) {
    const entry = cache.get(key)!;
    const cap = caps[entry.kind as keyof typeof caps];
    if (entry.cap !== cap) {
      if (entry.solved.fontSize > cap) {
        const result = fitOrFallback(element, host, size, { fontSize: cap, width: entry.solved.width }, cap);
        entry.applied = result.fit;
        if (result.success) entry.cap = cap;
      } else {
        entry.applied = entry.solved;
        entry.cap = cap;
      }
    }
    element.style.fontSize = `${entry.applied.fontSize}px`;
    element.style.width = `${entry.applied.width}px`;
    element.dataset.hexTextFitted = '';
  }
}

/** Every tile in a grid shares one size, so the grid fits all of their text together. */
export function useHexTextFit(containerRef: RefObject<HTMLElement | null>, width: number, height: number) {
  const cache = useRef(new Map<string, CachedFit>());
  const refresh = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    refresh.current = () => {
      if (!containerRef.current) return;
      fitGrid(containerRef.current, cache.current, { width, height });
    };
    refresh.current();
  });
  useEffect(() => {
    const fonts = document.fonts;
    let active = true;
    const refit = () => {
      if (!active) return;
      for (const entry of cache.current.values()) entry.signature = '';
      refresh.current();
    };
    void fonts?.ready.then(refit);
    fonts?.addEventListener('loadingdone', refit);
    return () => {
      active = false;
      fonts?.removeEventListener('loadingdone', refit);
    };
  }, [containerRef]);
}
