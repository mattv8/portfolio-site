import { fireEvent, render, screen } from '@testing-library/react';
import MachineVisionPage from '@/pages/programming/machine-vision';
import { CELL_SIZE, COLUMNS, HEIGHT, WIDTH, generatePattern, judgePattern } from '@/lib/threshold-demo';

afterEach(() => jest.restoreAllMocks());

test('updates the accessible result when the threshold changes without a canvas context', () => {
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  render(<MachineVisionPage />);
  const slider = screen.getByRole('slider', { name: 'Threshold' });
  expect(slider).toHaveAttribute('aria-valuetext', '50. Too low: it misses the broken wall.');
  fireEvent.change(slider, { target: { value: '100' } });
  expect(slider).toHaveAttribute('aria-valuetext', '100. About right: it only flags the broken cell.');
  expect(screen.getByText('About right: it only flags the broken cell.')).toBeVisible();
});

test('draws threshold pixels and classification outlines on render and slider changes', () => {
  const outlines: Array<{ style: string; dash: number[]; rect: number[] }> = [];
  let dash: number[] = [];
  const context = {
    strokeStyle: '',
    lineWidth: 0,
    createImageData: jest.fn((width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4) })),
    putImageData: jest.fn(),
    setLineDash: jest.fn((value: number[]) => { dash = value; }),
    strokeRect: jest.fn((...rect: number[]) => { outlines.push({ style: context.strokeStyle, dash, rect }); }),
  };
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
  render(<MachineVisionPage />);
  fireEvent.change(screen.getByRole('slider', { name: 'Threshold' }), { target: { value: '100' } });
  expect(context.createImageData).toHaveBeenCalledTimes(2);
  expect(context.createImageData).toHaveBeenCalledWith(WIDTH, HEIGHT);
  expect(context.putImageData).toHaveBeenCalledTimes(2);
  const pattern = generatePattern();
  for (const [index, threshold] of [50, 100].entries()) {
    const image = context.putImageData.mock.calls[index][0] as { data: Uint8ClampedArray };
    expect(image.data.length).toBe(WIDTH * HEIGHT * 4);
    const expected = new Uint8ClampedArray(image.data.length);
    for (let pixel = 0; pixel < pattern.length; pixel++) {
      const gray = pattern[pixel];
      expected.set(gray < threshold ? [15, 95, 99, 255] : [gray, gray, gray, 255], pixel * 4);
    }
    expect(image.data).toEqual(expected);
    expect(outlines.slice(index * 12, (index + 1) * 12)).toEqual(judgePattern(pattern, threshold).map((result, cell) => ({
      style: result === 'good' ? '#135c39' : result === 'flagged' ? '#a12323' : '#172f83',
      dash: result === 'good' ? [] : result === 'flagged' ? [8, 4] : [2, 4],
      rect: [(cell % COLUMNS) * CELL_SIZE + 2, Math.floor(cell / COLUMNS) * CELL_SIZE + 2, CELL_SIZE - 4, CELL_SIZE - 4],
    })));
  }
  expect(outlines).toHaveLength(24);
});
