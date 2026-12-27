import { act, renderHook } from '@testing-library/react';
import { calculateHexHeight, computeHexGridLayout, computeRadialSpread, getReadableTextColorForRgb, hexToRgbTuple, rgbToCss } from '@/lib/hex-math';
import { useFlipMachine } from '@/hooks/useFlipMachine';
import { useHexGrid } from '@/hooks/useHexGrid';
import { useMediaBreakpoint } from '@/hooks/useMediaBreakpoint';
import { useShardedFetch } from '@/hooks/useShardedFetch';
import type { RGBTuple } from '@/types/hex';

const settings = { hexWidth: 200, margin: 10 };
const items = [{ id: 'a' }, { id: 'hidden', isInvisible: true }, { id: 'logo', isLogo: true }, { id: 'b' }];

beforeEach(() => {
  jest.useFakeTimers();
  (window.matchMedia as jest.Mock).mockReturnValue({
    matches: false, addEventListener: jest.fn(), removeEventListener: jest.fn(),
  });
});
afterEach(() => jest.useRealTimers());

test('computes legacy desktop and mobile grid geometry', () => {
  const height = calculateHexHeight(200);
  expect(height).toBeCloseTo(Math.sqrt(3) * 100);
  const desktop = computeHexGridLayout(items, 520, false, settings);
  expect(desktop.maxCols).toBe(3);
  expect(desktop.slots.a.y).toBeCloseTo(height / 2 + 5);
  expect(desktop.slots.hidden.y).toBe(0);
  expect(desktop.slots.b.x).toBe(0);
  expect(desktop.spawnPoint.x).toBeCloseTo(desktop.containerHeight / 2 - 110);
  expect(desktop.spawnPoint.y).toBe(desktop.spawnPoint.x);
  const mobile = computeHexGridLayout(items, 400, true, settings);
  expect(mobile.orderedVisibleIds).toEqual(['logo', 'a', 'b']);
  expect(mobile.slots.hidden).toBeUndefined();
  expect(mobile.slots.logo.x).toBe(10);
  expect(mobile.slots.a.y).toBeCloseTo(mobile.hexHeight / 2 + 10);
  expect(mobile.slots.b.y).toBeCloseTo(mobile.hexHeight + 20);
});

test('matches radial spread and color conversion', () => {
  expect(computeRadialSpread({ x: 0, y: -10 }, { x: 0, y: 0 })).toEqual({ x: 0, y: -35 });
  const diagonal = computeRadialSpread({ x: 1, y: 1 }, { x: 0, y: 0 });
  expect(diagonal.x).toBeCloseTo(1 + 25 / Math.sqrt(2));
  expect(diagonal.y).toBeCloseTo(diagonal.x);
  expect(hexToRgbTuple('#aabbcc')).toEqual([170, 187, 204]);
  expect(hexToRgbTuple('#abc')).toEqual([170, 187, 204]);
  expect(hexToRgbTuple('bad!')).toBeNull();
  expect(rgbToCss([1, 2, 3])).toBe('rgb(1, 2, 3)');
  expect(rgbToCss('red')).toBe('red');
});

test.each([
  [[255, 87, 51], 'black'], [[255, 165, 51], 'black'], [[255, 51, 168], 'black'],
  [[51, 255, 87], 'black'], [[204, 204, 204], 'black'], [[168, 51, 255], 'white'],
  [[51, 87, 255], 'white'], [[0, 0, 0], 'white'], [[255, 255, 255], 'black'],
] as Array<[RGBTuple, 'black' | 'white']>)('chooses readable text for %s', (rgb, expected) => {
  expect(getReadableTextColorForRgb(rgb)).toBe(expected);
});

test('responds to media query changes', () => {
  let change: (event: { matches: boolean }) => void = () => {};
  (window.matchMedia as jest.Mock).mockReturnValue({
    matches: false, addEventListener: (_: string, listener: typeof change) => { change = listener; },
    removeEventListener: jest.fn(),
  });
  const { result } = renderHook(() => useMediaBreakpoint());
  expect(result.current).toBe(false);
  act(() => change({ matches: true }));
  expect(result.current).toBe(true);
});

test('flip midpoint and rapid reversals settle on intended state', () => {
  const forward = jest.fn();
  const back = jest.fn();
  const { result } = renderHook(() => useFlipMachine({ onMidpointForward: forward, onMidpointBack: back }));
  act(() => result.current.flipForward());
  act(() => jest.advanceTimersByTime(250));
  expect(result.current.showBack).toBe(true);
  expect(forward).toHaveBeenCalledTimes(1);
  act(() => result.current.flipBack());
  act(() => jest.advanceTimersByTime(250));
  expect(result.current.showBack).toBe(false);
  expect(back).toHaveBeenCalledTimes(1);
  act(() => jest.advanceTimersByTime(250));
  expect(result.current.phase).toBe('idle');
  act(() => { result.current.flipForward(); result.current.flipBack(); });
  act(() => jest.advanceTimersByTime(500));
  expect(result.current.phase).toBe('idle');
});

test('activates only after the forward midpoint and settles forward', () => {
  const activate = jest.fn();
  const { result } = renderHook(() => useFlipMachine());
  act(() => result.current.flipForwardOrActivate(activate));
  act(() => jest.advanceTimersByTime(250));
  act(() => result.current.flipForwardOrActivate(activate));
  expect(activate).toHaveBeenCalledTimes(1);
  act(() => jest.advanceTimersByTime(250));
  expect(result.current.isFlipped).toBe(true);
});

test('preserves squared tile geometry on debounced resize', () => {
  const element = document.createElement('div');
  let width = 520;
  Object.defineProperty(element, 'clientWidth', { get: () => width });
  const ref = { current: element };
  const { result } = renderHook(() => useHexGrid({ items, containerRef: ref, desktopWidth: 520, settings, squaredId: 'a' }));
  const original = result.current.layout.slots.a;
  width = 360;
  act(() => window.dispatchEvent(new Event('resize')));
  act(() => jest.advanceTimersByTime(100));
  expect(result.current.layout.slots.a).toEqual(original);
  expect(result.current.maxCols).toBe(2);
  expect(result.current.layout.containerWidth).toBe(computeHexGridLayout(items, 360, false, settings).containerWidth);
  expect(result.current.layout.slots.b).toEqual(computeHexGridLayout(items, 360, false, settings).slots.b);
});

test('bounds mobile initial measurement by the viewport', () => {
  (window.matchMedia as jest.Mock).mockReturnValue({
    matches: true, addEventListener: jest.fn(), removeEventListener: jest.fn(),
  });
  const originalWidth = Object.getOwnPropertyDescriptor(window, 'innerWidth');
  try {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    const element = document.createElement('div');
    Object.defineProperty(element, 'clientWidth', { value: 708 });
    const { result } = renderHook(() => useHexGrid({
      items, containerRef: { current: element }, desktopWidth: 1000, settings,
    }));
    expect(result.current.layout).toEqual(computeHexGridLayout(items, 370, true, settings));
  } finally {
    if (originalWidth) Object.defineProperty(window, 'innerWidth', originalWidth);
    else Reflect.deleteProperty(window, 'innerWidth');
  }
});

test('waits for a nonempty committed layout before enabling spawn', () => {
  const ref = { current: document.createElement('div') };
  const { result, rerender } = renderHook(({ entries }) => useHexGrid({
    items: entries, containerRef: ref, desktopWidth: 520, settings,
  }), { initialProps: { entries: [] as typeof items } });
  act(() => jest.advanceTimersByTime(100));
  expect(result.current.spawnReady).toBe(false);
  rerender({ entries: items });
  expect(result.current.spawnReady).toBe(false);
  act(() => jest.advanceTimersByTime(20));
  expect(result.current.spawnReady).toBe(true);
});

test('remeasures when the container is observed resizing', () => {
  const originalObserver = global.ResizeObserver;
  let notify = () => {};
  const disconnect = jest.fn();
  const observe = jest.fn();
  try {
    global.ResizeObserver = class {
      constructor(callback: ResizeObserverCallback) { notify = () => callback([], this); }
      observe = observe;
      disconnect = disconnect;
      unobserve = jest.fn();
    };
    const element = document.createElement('div');
    let width = 520;
    Object.defineProperty(element, 'clientWidth', { get: () => width });
    const ref = { current: element };
    const { result, unmount } = renderHook(() => useHexGrid({ items, containerRef: ref, desktopWidth: 520, settings }));
    expect(observe).toHaveBeenCalledWith(element);
    width = 360;
    act(() => { notify(); jest.advanceTimersByTime(100); });
    expect(result.current.layout.containerWidth).toBe(computeHexGridLayout(items, 360, false, settings).containerWidth);
    unmount();
    expect(disconnect).toHaveBeenCalled();
  } finally {
    global.ResizeObserver = originalObserver;
  }
});

test('keeps in-flight shards when ids are appended', async () => {
  const signals = new Map<string, AbortSignal>();
  const fetcher = jest.fn((id: string, signal: AbortSignal) => {
    signals.set(id, signal);
    return new Promise<string>(() => {});
  });
  const { result, rerender } = renderHook(({ ids }) => useShardedFetch({ ids, fetcher }), {
    initialProps: { ids: ['a'] },
  });
  await act(async () => { await jest.advanceTimersByTimeAsync(0); });
  rerender({ ids: ['a', 'b'] });
  await act(async () => { await jest.advanceTimersByTimeAsync(0); });
  expect(signals.get('a')?.aborted).toBe(false);
  expect(fetcher.mock.calls.filter(([id]) => id === 'a')).toHaveLength(1);
  expect(result.current.states.a.status).toBe('loading');
  expect(fetcher.mock.calls.filter(([id]) => id === 'b')).toHaveLength(1);
  rerender({ ids: ['b'] });
  expect(signals.get('a')?.aborted).toBe(true);
  expect(signals.get('b')?.aborted).toBe(false);
});

test('caps concurrent fetches and aborts on unmount', async () => {
  const signals: AbortSignal[] = [];
  const resolvers: Array<(value: string) => void> = [];
  const fetcher = jest.fn((_id: string, signal: AbortSignal) => {
    signals.push(signal);
    return new Promise<string>((resolve) => resolvers.push(resolve));
  });
  const { unmount } = renderHook(() => useShardedFetch({ ids: ['a', 'b', 'c'], fetcher, maxConcurrency: 2 }));
  await act(async () => { await jest.runAllTimersAsync(); });
  expect(fetcher).toHaveBeenCalledTimes(2);
  await act(async () => { resolvers[0]('one'); await jest.runAllTimersAsync(); });
  expect(fetcher).toHaveBeenCalledTimes(3);
  unmount();
  expect(signals[1].aborted).toBe(true);
  expect(signals[2].aborted).toBe(true);
});

test('three held shards start in order at 80ms intervals before the queued fourth', async () => {
  const starts: Array<[string, number]> = [];
  const resolvers = new Map<string, (value: string) => void>();
  const fetcher = jest.fn((id: string) => {
    starts.push([id, Date.now()]);
    return new Promise<string>(resolve => resolvers.set(id, resolve));
  });
  const { result } = renderHook(() => useShardedFetch({
    ids: ['a', 'b', 'c', 'd'], fetcher, maxConcurrency: 3, staggerMs: 80,
  }));
  await act(async () => { await jest.advanceTimersByTimeAsync(160); });
  expect(starts.map(([id]) => id)).toEqual(['a', 'b', 'c']);
  expect(starts[1][1] - starts[0][1]).toBe(80);
  expect(starts[2][1] - starts[1][1]).toBe(80);
  await act(async () => { await jest.advanceTimersByTimeAsync(161); });
  expect(starts.map(([id]) => id)).toEqual(['a', 'b', 'c']);
  expect(result.current.states.d.status).toBe('idle');
  await act(async () => { resolvers.get('a')!('a'); await jest.advanceTimersByTimeAsync(1); });
  expect(starts.map(([id]) => id)).toEqual(['a', 'b', 'c', 'd']);
  expect(starts[3][1] - starts[2][1]).toBeGreaterThanOrEqual(80);
  expect(result.current.states.a).toEqual({ status: 'loaded', data: 'a' });
  expect(result.current.states.d.status).toBe('loading');
});

test('retries only the failed id', async () => {
  let attempts = 0;
  const fetcher = jest.fn((id: string): Promise<string> => {
    if (id === 'a' && attempts++ === 0) return Promise.reject(new Error('failed'));
    return Promise.resolve(id);
  });
  const { result } = renderHook(() => useShardedFetch({ ids: ['a', 'b'], fetcher }));
  await act(async () => { await jest.runAllTimersAsync(); });
  expect(result.current.states.a.status).toBe('error');
  expect(result.current.states.b.status).toBe('loaded');
  await act(async () => { result.current.retry('a'); await jest.runAllTimersAsync(); });
  expect(result.current.states.a.status).toBe('loaded');
  expect(fetcher.mock.calls.filter(([id]) => id === 'b')).toHaveLength(1);
});

test('deduplicates ids and retries while an id is queued', async () => {
  const resolvers: Array<(value: string) => void> = [];
  const fetcher = jest.fn(() => new Promise<string>((resolve) => resolvers.push(resolve)));
  const { result } = renderHook(() => useShardedFetch({ ids: ['a', 'b', 'b'], fetcher, maxConcurrency: 1 }));
  await act(async () => { await jest.advanceTimersByTimeAsync(0); });
  act(() => { result.current.retry('b'); result.current.retry('b'); });
  await act(async () => { resolvers[0]('a'); await jest.runAllTimersAsync(); });
  expect(fetcher.mock.calls).toHaveLength(2);
  await act(async () => { resolvers[1]('b'); await jest.runAllTimersAsync(); });
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(result.current.states.b).toEqual({ status: 'loaded', data: 'b' });
});

test('requeues an id removed while waiting and later re-added', async () => {
  const resolvers: Array<(value: string) => void> = [];
  const fetcher = jest.fn<Promise<string>, [string]>(() => new Promise<string>((resolve) => { resolvers.push(resolve); }));
  const { result, rerender } = renderHook(({ ids }) => useShardedFetch({ ids, fetcher, maxConcurrency: 1 }), {
    initialProps: { ids: ['a', 'b'] },
  });
  await act(async () => { await jest.advanceTimersByTimeAsync(0); });
  rerender({ ids: ['a'] });
  rerender({ ids: ['a', 'b'] });
  await act(async () => { resolvers[0]('a'); await jest.runAllTimersAsync(); });
  expect(fetcher.mock.calls.map(([id]) => id)).toEqual(['a', 'b']);
  await act(async () => { resolvers[1]('b'); await jest.runAllTimersAsync(); });
  expect(result.current.states.b).toEqual({ status: 'loaded', data: 'b' });
});

test('stagger delays request starts and disabled requests stay idle', async () => {
  const fetcher = jest.fn((id: string) => Promise.resolve(id));
  const ids = ['a', 'b'];
  const { result, rerender } = renderHook(({ enabled }) => useShardedFetch({
    ids, fetcher, enabled, staggerMs: 100,
  }), { initialProps: { enabled: false } });
  expect(result.current.states.a.status).toBe('idle');
  expect(fetcher).not.toHaveBeenCalled();
  rerender({ enabled: true });
  await act(async () => { await jest.advanceTimersByTimeAsync(0); });
  expect(fetcher).toHaveBeenCalledTimes(1);
  await act(async () => { await jest.advanceTimersByTimeAsync(99); });
  expect(fetcher).toHaveBeenCalledTimes(1);
  await act(async () => { await jest.advanceTimersByTimeAsync(1); });
  expect(fetcher).toHaveBeenCalledTimes(2);
});
