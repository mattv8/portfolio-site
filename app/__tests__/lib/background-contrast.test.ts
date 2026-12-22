import {
  nextVariant, parseCssColor, resolveBackdrop, variantForSamples, VIDEO_BACKDROP_RGB,
} from '@/lib/background-contrast';
import { getReadableTextColorForRgb } from '@/lib/hex-math';
import type { RGBTuple } from '@/types/hex';

describe('parseCssColor', () => {
  it.each([
    ['rgb(1, 2, 3)', { r: 1, g: 2, b: 3, a: 1 }],
    ['rgba(0, 0, 0, 0)', { r: 0, g: 0, b: 0, a: 0 }],
    ['rgb(1 2 3 / 50%)', { r: 1, g: 2, b: 3, a: 0.5 }],
    ['color(srgb 1 0 0)', null],
  ])('parses %s', (value, expected) => {
    expect(parseCssColor(value)).toEqual(expected);
  });
});

describe('resolveBackdrop', () => {
  it('uses the page backdrop when there are no layers', () => {
    expect(resolveBackdrop([])).toEqual([0, 0, 0]);
  });

  it('uses the video backdrop', () => {
    expect(resolveBackdrop(['video'])).toEqual(VIDEO_BACKDROP_RGB);
  });

  it('composites translucent layers over video', () => {
    expect(resolveBackdrop([{ r: 230, g: 230, b: 230, a: 0.9 }, 'video'])).toEqual([211, 211, 211]);
  });

  it('returns null for an unknown layer', () => {
    expect(resolveBackdrop(['unknown', 'video'])).toBeNull();
  });

  it('ignores transparent layers', () => {
    expect(resolveBackdrop([{ r: 0, g: 0, b: 0, a: 0 }, { r: 255, g: 255, b: 255, a: 1 }])).toEqual([255, 255, 255]);
  });
});

describe('nextVariant', () => {
  it.each([
    ['light', 0.2, 'light'],
    ['dark', 0.15, 'dark'],
    ['dark', 0.1, 'light'],
    ['light', 0.3, 'dark'],
  ] as const)('changes %s at luminance %s to %s', (current, luminance, expected) => {
    expect(nextVariant(current, luminance)).toBe(expected);
  });
});

describe('variantForSamples', () => {
  it('retains the current variant when no samples are known', () => {
    expect(variantForSamples('dark', [null, null])).toBe('dark');
  });

  it('uses known samples', () => {
    expect(variantForSamples('light', [[255, 255, 255], null])).toBe('dark');
  });
});

describe('getReadableTextColorForRgb', () => {
  it.each([
    [[255, 255, 255], 'black'],
    [[0, 0, 0], 'white'],
  ] as [RGBTuple, 'black' | 'white'][])('chooses a readable color for %s', (rgb, expected) => {
    expect(getReadableTextColorForRgb(rgb)).toBe(expected);
  });
});
