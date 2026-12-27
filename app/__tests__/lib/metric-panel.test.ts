import { metricPanelDimensions } from '@/lib/metric-panel';

describe('metricPanelDimensions', () => {
  it.each([
    [false, 1000, 1000, 100, { top: -76, width: 880, height: 860 }],
    [false, 999, 700, -50, { top: 74, width: 880, height: 652 }],
    [true, 999, 700, 100, { top: -90, width: '100%', height: 680 }],
    [true, 400, 200, -50, { top: 60, width: '100%', height: 320 }],
    [false, 400, 200, 0, { top: 24, width: 352, height: 320 }],
    [false, 1200, 500, 0, { top: 24, width: 880, height: 452 }],
  ])('calculates dimensions for mobile=%s, viewport %sx%s and grid top %s',
    (isMobile, viewportWidth, viewportHeight, gridTop, expected) => {
      expect(metricPanelDimensions({ isMobile, viewportWidth, viewportHeight, gridTop })).toEqual(expected);
    });
});
