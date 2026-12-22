import { render } from '@testing-library/react';
import { useRef } from 'react';
import { useHexTextFit } from '@/hooks/useHexTextFit';
import { fitHexText } from '@/lib/fit-hex-text';

jest.mock('@/lib/fit-hex-text', () => ({
  ...jest.requireActual('@/lib/fit-hex-text'),
  fitHexText: jest.fn(),
}));

const fit = jest.mocked(fitHexText);
const addFontListener = jest.fn();
const removeFontListener = jest.fn();
const originalFonts = Object.getOwnPropertyDescriptor(document, 'fonts');

type Tile = { id: string; text: string; open?: boolean; kind?: 'title' | 'back'; isList?: boolean };

function Grid({ tiles }: { tiles: Tile[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useHexTextFit(ref, 200, 100);
  return <div ref={ref}>{tiles.map(({ id, text, open, kind = 'title', isList }) =>
    <div className="hex" id={id} key={id}>{!open && <span data-hex-text={kind}>{text}{isList && <br />}</span>}</div>)}</div>;
}

beforeEach(() => {
  fit.mockReset();
  fit.mockImplementation((element, _host, _size, options) => {
    const sizes: Record<string, number> = { Small: 10, Medium: 20, Large: 30, Changed: 15 };
    return { fontSize: options?.cap ?? sizes[element.textContent ?? ''] ?? 10, width: 100 };
  });
  Object.defineProperty(document, 'fonts', { configurable: true, value: {
    ready: new Promise(() => {}), addEventListener: addFontListener, removeEventListener: removeFontListener,
  } });
  addFontListener.mockClear();
  removeFontListener.mockClear();
});

afterAll(() => {
  if (originalFonts) Object.defineProperty(document, 'fonts', originalFonts);
  else Reflect.deleteProperty(document, 'fonts');
});

test('caches unchanged text and solves changed text again', () => {
  const { rerender, getByText } = render(<Grid tiles={[{ id: 'a', text: 'Small' }]} />);
  expect(fit).toHaveBeenCalledTimes(1);
  rerender(<Grid tiles={[{ id: 'a', text: 'Small' }]} />);
  expect(fit).toHaveBeenCalledTimes(1);
  rerender(<Grid tiles={[{ id: 'a', text: 'Changed' }]} />);
  expect(fit).toHaveBeenCalledTimes(2);
  expect(getByText('Changed').style.fontSize).toBe('15px');
});

test('caps at the median and retains opened tiles in that median', () => {
  const tiles = [{ id: 'a', text: 'Small' }, { id: 'b', text: 'Medium' }, { id: 'c', text: 'Large' }];
  const { rerender, getByText } = render(<Grid tiles={tiles} />);
  expect(getByText('Large').style.fontSize).toBe('20px');
  expect(fit).toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.anything(), expect.objectContaining({ cap: 20, maxLines: 2 }));
  const calls = fit.mock.calls.length;
  rerender(<Grid tiles={tiles.map(tile => tile.id === 'b' ? { ...tile, open: true } : tile)} />);
  expect(getByText('Large').style.fontSize).toBe('20px');
  rerender(<Grid tiles={tiles} />);
  expect(getByText('Medium').style.fontSize).toBe('20px');
  expect(getByText('Medium')).toHaveAttribute('data-hex-text-fitted');
  expect(fit).toHaveBeenCalledTimes(calls);
});

test('keeps flipped sentences below the median size that fits', () => {
  const { getByText } = render(<Grid tiles={[
    { id: 'a', text: 'Small', kind: 'back' }, { id: 'b', text: 'Medium', kind: 'back' }, { id: 'c', text: 'Large', kind: 'back' },
  ]} />);
  expect(getByText('Small').style.fontSize).toBe('10px');
  expect(parseFloat(getByText('Medium').style.fontSize)).toBeCloseTo(16);
  expect(parseFloat(getByText('Large').style.fontSize)).toBeCloseTo(16);
});

test('sizes flipped stat lists to the longest list', () => {
  const { getByText } = render(<Grid tiles={[
    { id: 'a', text: 'Small', kind: 'back', isList: true }, { id: 'b', text: 'Large', kind: 'back', isList: true },
  ]} />);
  expect(getByText('Small').style.fontSize).toBe('10px');
  expect(getByText('Large').style.fontSize).toBe('10px');
});

test('ignores a failed measurement when sizing the rest of the grid', () => {
  fit.mockImplementationOnce(() => { throw new Error('failed'); });
  const { getByText } = render(<Grid tiles={[
    { id: 'a', text: 'Small', kind: 'back', isList: true }, { id: 'b', text: 'Medium', kind: 'back', isList: true },
  ]} />);
  expect(getByText('Small')).toHaveAttribute('data-hex-text-fitted');
  expect(getByText('Medium').style.fontSize).toBe('20px');
});

test('marks empty text fitted without including it in the median', () => {
  const { container, getByText } = render(<Grid tiles={[
    { id: 'empty', text: '' }, { id: 'a', text: 'Medium' }, { id: 'b', text: 'Large' },
  ]} />);
  expect(container.querySelector('#empty span')).toHaveAttribute('data-hex-text-fitted');
  expect(fit).toHaveBeenCalledTimes(3);
  expect(getByText('Large').style.fontSize).toBe('20px');
});

test('retries an initial failure on the next render while keeping text fitted', () => {
  fit.mockImplementationOnce(() => { throw new Error('failed'); });
  const tiles = [{ id: 'a', text: 'Medium' }];
  const { rerender, getByText } = render(<Grid tiles={tiles} />);
  expect(getByText('Medium')).toHaveAttribute('data-hex-text-fitted');
  expect(getByText('Medium').style.fontSize).toBe('10px');
  rerender(<Grid tiles={tiles} />);
  expect(fit).toHaveBeenCalledTimes(2);
  expect(getByText('Medium').style.fontSize).toBe('20px');
});

test('retries a failed capped fit on the next render', () => {
  const original = fit.getMockImplementation()!;
  fit.mockImplementation((element, host, size, options) => {
    if (options?.cap && fit.mock.calls.filter(call => call[3]?.cap).length === 1) throw new Error('failed');
    return original(element, host, size, options);
  });
  const tiles = [{ id: 'a', text: 'Small' }, { id: 'b', text: 'Large' }];
  const { rerender, getByText } = render(<Grid tiles={tiles} />);
  expect(getByText('Large')).toHaveAttribute('data-hex-text-fitted');
  rerender(<Grid tiles={tiles} />);
  expect(fit.mock.calls.filter(call => call[3]?.cap)).toHaveLength(2);
});

test('removes the font loading listener on unmount', () => {
  const { unmount } = render(<Grid tiles={[]} />);
  const listener = addFontListener.mock.calls[0][1];
  expect(addFontListener).toHaveBeenCalledWith('loadingdone', listener);
  unmount();
  expect(removeFontListener).toHaveBeenCalledWith('loadingdone', listener);
});
