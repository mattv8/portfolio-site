import { fitHexText, hexHalfWidth, lineFitsHex, medianCap } from '@/lib/fit-hex-text';

describe('hex text geometry', () => {
  it('calculates the chord at the center and edges', () => {
    expect(hexHalfWidth(200, 100, 0)).toBe(100);
    expect(hexHalfWidth(200, 100, 50)).toBe(50);
    expect(hexHalfWidth(200, 100, -50)).toBe(50);
  });
  it('respects horizontal and vertical gaps', () => {
    expect(lineFitsHex(200, 100, 0, 80, 10)).toBe(true);
    expect(lineFitsHex(200, 100, 0, 100, 10)).toBe(false);
    expect(lineFitsHex(200, 100, 45, 1, 10)).toBe(false);
  });
  it('uses the lower median without mutating inputs', () => {
    const values = [4, 1, 3, 2];
    expect(medianCap(values)).toBe(2);
    expect(values).toEqual([4, 1, 3, 2]);
    expect(medianCap([])).toBe(0);
    expect(medianCap([7])).toBe(7);
  });
  it('removes the measurement clone when measurement fails', () => {
    const host = document.createElement('div');
    const text = document.createElement('span');
    text.dataset.hexText = 'title';
    text.id = 'original';
    text.textContent = 'Example';
    host.append(text);
    document.body.append(host);
    expect(() => fitHexText(text, host, { width: 100, height: 80 })).toThrow('Text could not be measured');
    expect(host.children).toHaveLength(1);
    expect(host.querySelectorAll('[data-hex-text]')).toHaveLength(1);
    host.remove();
  });
  it('returns the measured wrap width at a fitting cap', () => {
    const host = document.createElement('div');
    const text = document.createElement('span');
    text.textContent = 'Example';
    text.style.fontSize = '10px';
    text.style.lineHeight = '12px';
    host.append(text);
    document.body.append(host);
    const height = jest.spyOn(HTMLElement.prototype, 'offsetHeight', 'get')
      .mockImplementation(function (this: HTMLElement) { return parseFloat(this.style.fontSize) * 1.2; });
    const client = jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get')
      .mockImplementation(function (this: HTMLElement) { return parseFloat(this.style.width); });
    const scroll = jest.spyOn(HTMLElement.prototype, 'scrollWidth', 'get')
      .mockImplementation(function (this: HTMLElement) { return parseFloat(this.style.width); });
    const box = jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        return { left: 0, right: parseFloat(this.style.width), top: 0, bottom: parseFloat(this.style.fontSize) * 1.2 } as DOMRect;
      });
    const rects = jest.spyOn(Range.prototype, 'getClientRects').mockImplementation(() => {
      const clone = host.querySelector<HTMLElement>('[aria-hidden="true"]')!;
      const center = parseFloat(clone.style.width) / 2;
      const middle = parseFloat(clone.style.fontSize) * 0.6;
      return [{ left: center - 10, right: center + 10, top: middle - 5, bottom: middle + 5 }] as unknown as DOMRectList;
    });
    try {
      expect(fitHexText(text, host, { width: 100, height: 80 }, { cap: 20, maxLines: 2 }))
        .toEqual({ fontSize: 20, width: 90 });
      expect(host.children).toHaveLength(1);
    } finally {
      height.mockRestore();
      client.mockRestore();
      scroll.mockRestore();
      box.mockRestore();
      rects.mockRestore();
      host.remove();
    }
  });
});
