const HORIZONTAL_GAP = 0.25;
const VERTICAL_GAP = 0.5;
const LINE_EXTENT = 0.36;
const HEX_ASPECT = 2 / Math.sqrt(3);
const SEARCH_STEPS = 7;
const SINGLE_LINE_TOLERANCE = 1.5;
const DEFAULT_LINE_HEIGHT = 1.2;

export function hexHalfWidth(width: number, height: number, offset: number): number {
  return Math.max(0, width / 2 - Math.abs(offset) / height * width / 2);
}

export function lineFitsHex(width: number, height: number, offset: number, halfLine: number, fontSize: number): boolean {
  const edge = Math.abs(offset) + fontSize * LINE_EXTENT;
  return edge <= height / 2 - fontSize * VERTICAL_GAP
    && halfLine <= hexHalfWidth(width, height, edge) - fontSize * HORIZONTAL_GAP;
}

export function medianCap(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)];
}

export interface TextFit {
  fontSize: number;
  width: number;
}

interface HexSize { width: number; height: number }
interface FitOptions { cap?: number; maxLines?: number }
interface Measurement {
  clone: HTMLElement;
  range: Range;
  size: HexSize;
  breaks: number;
  lineHeight: number;
}

function createMeasuringClone(element: HTMLElement, host: HTMLElement): { clone: HTMLElement; lineHeight: number } {
  const style = getComputedStyle(element);
  const clone = element.cloneNode(true) as HTMLElement;
  for (const node of [clone, ...clone.querySelectorAll<HTMLElement>('*')]) {
    node.removeAttribute('id');
    node.removeAttribute('data-hex-text');
    node.removeAttribute('data-hex-text-fitted');
  }
  clone.removeAttribute('style');
  clone.setAttribute('aria-hidden', 'true');
  Object.assign(clone.style, {
    position: 'absolute', visibility: 'hidden', left: '0', top: '0', display: 'block',
    fontFamily: style.fontFamily, fontWeight: style.fontWeight, fontStyle: style.fontStyle,
    lineHeight: style.lineHeight === 'normal' ? 'normal' : String(parseFloat(style.lineHeight) / parseFloat(style.fontSize)),
    textWrap: style.textWrap, textAlign: style.textAlign, letterSpacing: style.letterSpacing,
    boxSizing: style.boxSizing,
  });
  host.appendChild(clone);
  return { clone, lineHeight: parseFloat(style.lineHeight) / parseFloat(style.fontSize) || DEFAULT_LINE_HEIGHT };
}

function fittingWidth(measurement: Measurement, fontSize: number, lines: number): number {
  const { clone, range, size: { width, height }, breaks, lineHeight } = measurement;
  const widest = width - fontSize * HORIZONTAL_GAP * 2;
  const narrowest = width * (1 - (lines * fontSize * lineHeight - fontSize * (lineHeight - LINE_EXTENT * 2)) / (2 * height))
    - fontSize * HORIZONTAL_GAP * 2;
  if (narrowest <= 0) return 0;
  clone.style.fontSize = `${fontSize}px`;
  for (const candidate of [widest, (widest + narrowest) / 2, narrowest]) {
    clone.style.width = `${candidate}px`;
    const actualLines = Math.round(clone.offsetHeight / (fontSize * lineHeight));
    if (clone.scrollWidth > clone.clientWidth || actualLines > lines || (breaks > 0 && actualLines !== lines)) continue;
    const box = clone.getBoundingClientRect();
    const cx = (box.left + box.right) / 2;
    const cy = (box.top + box.bottom) / 2;
    let half = 0;
    const rects = Array.from(range.getClientRects());
    if (!rects.length) continue;
    const valid = rects.every((rect) => {
      const lineHalf = Math.max(cx - rect.left, rect.right - cx);
      half = Math.max(half, lineHalf);
      return lineFitsHex(width, height, (rect.top + rect.bottom) / 2 - cy, lineHalf, fontSize);
    });
    if (valid && (breaks > 0 || clone.offsetHeight <= fontSize * lineHeight * SINGLE_LINE_TOLERANCE || 2 * half / clone.offsetHeight >= HEX_ASPECT)) return candidate;
  }
  return 0;
}

function searchFontSize(measurement: Measurement, options: FitOptions): TextFit {
  const { clone, breaks, size: { height } } = measurement;
  const words = (clone.textContent || '').trim().split(/\s+/).length;
  const first = breaks ? breaks + 1 : 1;
  const last = breaks ? first : options.maxLines ?? words;
  const cap = options.cap ?? Infinity;
  let best = 0;
  let bestWidth = 0;
  for (let lines = first; lines <= last && height / lines > best; lines++) {
    if (Number.isFinite(cap) && cap <= height / lines) {
      const cappedWidth = fittingWidth(measurement, cap, lines);
      if (cappedWidth) return { fontSize: cap, width: cappedWidth };
    }
    let low = 0;
    let high = Math.min(height / lines, cap);
    for (let iteration = 0; iteration < SEARCH_STEPS; iteration++) {
      const middle = (low + high) / 2;
      if (fittingWidth(measurement, middle, lines)) low = middle;
      else high = middle;
    }
    if (low > best) {
      best = low;
      bestWidth = fittingWidth(measurement, low, lines);
    }
  }
  if (!best || !bestWidth) throw new Error('Text could not be measured');
  return { fontSize: best, width: bestWidth };
}

export function fitHexText(element: HTMLElement, host: HTMLElement, size: HexSize, options: FitOptions = {}): TextFit {
  if (size.width <= 0 || size.height <= 0) throw new Error('Empty hexagon');
  const { clone, lineHeight } = createMeasuringClone(element, host);
  try {
    const range = document.createRange();
    range.selectNodeContents(clone);
    const breaks = clone.querySelectorAll('br').length;
    return searchFontSize({ clone, range, size, breaks, lineHeight }, options);
  } finally {
    clone.remove();
  }
}
