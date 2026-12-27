import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'fs';
import RunningPage from '@/pages/running';
import type { RunningActivityDetail } from '@/types/running';

const destroy = jest.fn();
const chart = jest.fn().mockImplementation(() => ({ destroy }));
jest.mock('chart.js/auto', () => ({ __esModule: true, default: function (...args: unknown[]) { return chart(...args); } }));
jest.mock('@/components/hex/HexGrid', () => ({
  HexGrid: ({ items, renderTile, onLayoutChange }: {
    items: { id: string }[];
    renderTile: (context: object) => React.ReactNode;
    onLayoutChange: (info: object) => void;
  }) => {
    const React = jest.requireActual('react');
    React.useEffect(() => { onLayoutChange({ maxCols: 2, containerHeight: 900, isMobile: true }); }, [onLayoutChange]);
    return <div id="running-grid">{items.map(({ id }) => renderTile({
      id, slot: { x: 0, y: 0, width: 200, height: 173 }, isMobile: true,
      spawnPoint: { x: 0, y: 0 }, spawnReady: true,
    }))}</div>;
  },
}));
jest.mock('@/components/hex/HexTile', () => ({
  HexTile: ({ id, title, backContent, backgroundColor, isSquared, isInertBackground, squaredContent, onActivate, loadState, squaredDimensions, squaredBackgroundColor }: {
    id: string; title: React.ReactNode; backContent: React.ReactNode; backgroundColor: string;
    isSquared: boolean; isInertBackground: boolean; squaredContent: React.ReactNode; onActivate: () => void; loadState: string;
    squaredDimensions: object; squaredBackgroundColor: string;
  }) => <div id={id} data-testid={id} data-color={backgroundColor} data-state={loadState}
    data-squared-dimensions={JSON.stringify(squaredDimensions)} data-squared-bg={squaredBackgroundColor} data-inert={String(isInertBackground)}>
    {isSquared ? squaredContent : <button onClick={onActivate}>{title}{backContent}</button>}
  </div>,
}));

const activity = (id: string, overrides: Partial<RunningActivityDetail> = {}): RunningActivityDetail => ({
  id, date: '2026-01-01', time: '08:00', timestamp: '2026-01-01T08:00:00Z', distance: 3,
  duration: 1800, pace: 10, paceFormatted: '10:00', activityName: `Run ${id}`, type: 'run', calories: 300,
  summary: { startTime: '08:00', activityDate: '2026-01-01', durationSeconds: 1800,
    durationFormatted: '30:00', distanceMeters: 4828, distanceMiles: 3, calories: 300, paceMinPerMile: 10, paceFormatted: '10:00' },
  chartData: null, ...overrides,
});
const chartData = { labels: ['one', 'two'], heartRate: [100, 120], spo2: [98, 99], temperature: [98, 99] };
const response = (data: unknown) => ({ ok: true, json: async () => data });
const originalFetch = global.fetch;
const originalMatchMedia = window.matchMedia;

beforeEach(() => { destroy.mockClear(); chart.mockClear(); global.fetch = jest.fn(); });
afterEach(() => { jest.restoreAllMocks(); global.fetch = originalFetch; window.matchMedia = originalMatchMedia; });

test('initial load warms details without replacing tiles; cursor appends and ends', async () => {
  const items = Array.from({ length: 18 }, (_, i) => activity(String(i)));
  const fetchMock = jest.spyOn(global, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url === '/api/running?limit=18') return response({ data: items, hasMore: true, nextCursor: 'a/b', lastCacheDate: null }) as Response;
    if (url.startsWith('/api/running?limit=2')) return response({ data: [items[0], activity('18')], hasMore: false, nextCursor: null, lastCacheDate: null }) as Response;
    return response({ success: true, data: activity(url.split('/').pop()!, { activityName: 'Changed detail' }) }) as Response;
  });
  render(<RunningPage />);
  await screen.findByTestId('activity-17');
  expect(fetchMock).toHaveBeenCalledWith('/api/running?limit=18', expect.anything());
  expect(screen.queryByText('Connect Fitbit Account')).not.toBeInTheDocument();
  expect(screen.getByTestId('activity-0')).toHaveAttribute('data-color', '#FF5733');
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/running/0', expect.anything()));
  expect(screen.getByTestId('activity-0')).toHaveTextContent('Run 0');
  expect(screen.getByTestId('activity-0')).not.toHaveTextContent('Changed detail');
  fireEvent.click(screen.getByRole('button', { name: 'Load More Activities' }));
  await screen.findByTestId('activity-18');
  expect(fetchMock).toHaveBeenCalledWith('/api/running?limit=2&cursor=a%2Fb', { signal: expect.any(AbortSignal) });
  expect(screen.getByTestId('activity-0')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'No more activities to load' })).toBeDisabled();
  expect(document.body.style.minHeight).toBe('');
});

test('squared activity displays instant cards and disposes telemetry charts', async () => {
  let resolveDetail!: (value: Response) => void;
  jest.spyOn(global, 'fetch').mockImplementation((input) => {
    if (String(input).includes('?limit=18')) return Promise.resolve(response({ data: [activity('1')], hasMore: false, nextCursor: null }) as Response);
    return new Promise((resolve) => { resolveDetail = resolve; });
  });
  const { unmount } = render(<RunningPage />);
  const tile = await screen.findByTestId('activity-1');
  fireEvent.click(within(tile).getByRole('button'));
  expect(screen.getByText('Distance')).toBeInTheDocument();
  expect(screen.getByText('Duration')).toBeInTheDocument();
  expect(screen.getByText('Pace')).toBeInTheDocument();
  expect(screen.getByText('Calories')).toBeInTheDocument();
  expect(screen.getByText('Loading detailed charts...')).toBeInTheDocument();
  await waitFor(() => expect(resolveDetail).toBeDefined());
  resolveDetail(response({ success: true, data: activity('1', { chartData }) }) as Response);
  await waitFor(() => expect(chart).toHaveBeenCalledTimes(3));
  const expected = [
    ['heart-rate-chart', 'Heart Rate', chartData.heartRate, 'bpm'],
    ['spo2-chart', 'Blood Oxygen', chartData.spo2, '%'],
    ['temperature-chart', 'Temperature', chartData.temperature, '°F'],
  ] as const;
  expected.forEach(([id, label, values, unit], index) => {
    const [canvas, config] = chart.mock.calls[index];
    expect(canvas.id).toBe(id);
    expect(config.data.labels).toEqual(chartData.labels);
    expect(config.data.datasets).toEqual([expect.objectContaining({ label, data: values })]);
    expect(config.options.plugins.tooltip.callbacks.label({ dataset: { label }, raw: values[0] }))
      .toBe(`${label}: ${values[0]} ${unit}`);
    expect(config.options.scales.y.ticks.callback(values[0])).toBe(`${values[0]} ${unit}`);
  });
  expect(document.querySelector('#heart-rate-chart')).toBeInTheDocument();
  expect(document.querySelector('#spo2-chart')).toBeInTheDocument();
  expect(document.querySelector('#temperature-chart')).toBeInTheDocument();
  unmount();
  expect(destroy).toHaveBeenCalledTimes(3);
});

test('omits optional charts when their series are entirely null', async () => {
  jest.spyOn(global, 'fetch').mockImplementation(async (input) => String(input).includes('?limit=18')
    ? response({ data: [activity('1')], hasMore: false, nextCursor: null }) as Response
    : response({ success: true, data: activity('1', { chartData: { ...chartData, spo2: [null, null], temperature: [null, null] } }) }) as Response);
  render(<RunningPage />);
  fireEvent.click(within(await screen.findByTestId('activity-1')).getByRole('button'));
  await waitFor(() => expect(chart).toHaveBeenCalledTimes(1));
  expect(chart.mock.calls[0][1].data.datasets[0].data).toEqual(chartData.heartRate);
  expect(document.querySelector('#spo2-chart')).not.toBeInTheDocument();
  expect(document.querySelector('#temperature-chart')).not.toBeInTheDocument();
});

test('run activity header uses readable black text on its orange background', async () => {
  jest.spyOn(global, 'fetch').mockImplementation(async (input) => String(input).includes('?limit=18')
    ? response({ data: [activity('1')], hasMore: false, nextCursor: null }) as Response
    : new Promise<Response>(() => {}));
  render(<RunningPage />);
  fireEvent.click(within(await screen.findByTestId('activity-1')).getByRole('button'));
  const header = screen.getByRole('heading', { name: 'run on 2026-01-01' });
  expect(header.style.color).toBe('black');
  expect(header.parentElement!.style.color).toBe('black');
  expect(screen.getByRole('button', { name: 'Close panel' }).style.color).toBe('');
});

test('null chart data displays no-data message', async () => {
  jest.spyOn(global, 'fetch').mockImplementation(async (input) => String(input).includes('?limit=18')
    ? response({ data: [activity('1')], hasMore: false, nextCursor: null }) as Response
    : response({ success: true, data: activity('1') }) as Response);
  render(<RunningPage />);
  fireEvent.click(within(await screen.findByTestId('activity-1')).getByRole('button'));
  expect(await screen.findByText('No detailed metrics available for this activity.')).toBeInTheDocument();
});

test('running CSS has no global running class', () => {
  const css = readFileSync('styles/Running.module.css', 'utf8');
  expect(css).not.toMatch(/\.running(?![\w-])/);
  expect(css).not.toMatch(/#activity-details\) > div:first-child\s*\{[^}]*position:\s*sticky/);
  const panel = css.match(/:global\(#activity-details\)\s*\{([^}]*)\}/)?.[1];
  expect(panel).toContain('background: #f8f9fa');
  expect(panel).not.toContain('overscroll-behavior');
  expect(panel).not.toMatch(/overflow:\s*hidden/);
  const hexCss = readFileSync('styles/hexagons.css', 'utf8');
  expect(hexCss).toMatch(/\.hex_dialog_scroll\s*\{[^}]*min-height:\s*0;[^}]*overflow:\s*auto;[^}]*overscroll-behavior:\s*contain/);
  expect(hexCss).toMatch(/\.hex_dialog_shell \.hex_dialog_scroll:focus-visible\s*\{[^}]*outline:\s*2px solid #0066ff;[^}]*outline-offset:\s*-2px/);
  expect(css).toMatch(/\.fastestTag\s*\{[^}]*background:\s*#1565C0/i);
  expect(css).toMatch(/\.secondaryGrid\s*\{[^}]*align-items:\s*start/);
  expect(css).toMatch(/\.telemetryCard h2\s*\{[^}]*font-size:\s*16px/);
});

test('caps modal dimensions and remeasures for mobile on resize', async () => {
  let mobile = false;
  window.matchMedia = jest.fn().mockImplementation(() => ({ matches: mobile })) as typeof window.matchMedia;
  jest.replaceProperty(window, 'innerWidth', 1200);
  jest.replaceProperty(window, 'innerHeight', 700);
  jest.spyOn(global, 'fetch').mockImplementation(async (input) => String(input).includes('?limit=18')
    ? response({ data: [activity('1')], hasMore: false, nextCursor: null }) as Response
    : new Promise<Response>(() => {}));
  render(<RunningPage />);
  const tile = await screen.findByTestId('activity-1');
  fireEvent.click(within(tile).getByRole('button'));
  expect(tile).toHaveAttribute('data-squared-bg', 'transparent');
  expect(JSON.parse(tile.getAttribute('data-squared-dimensions')!)).toEqual({ top: 24, width: 880, height: 652 });
  mobile = true;
  fireEvent.resize(window);
  expect(JSON.parse(tile.getAttribute('data-squared-dimensions')!)).toEqual({ top: 10, width: '100%', height: 680 });
});

test.each([true, false])('enriched cards show compact metrics with elevation present: %s', async (outdoor) => {
  const base = activity('1');
  const detail = activity('1', { calories: 250, summary: { ...base.summary, cadenceSpm: 165,
    ...(outdoor ? { elevationGainFeet: 120 } : {}) }, chartData });
  jest.spyOn(global, 'fetch').mockImplementation(async (input) => String(input).includes('?limit=18')
    ? response({ data: [base], hasMore: false, nextCursor: null }) as Response
    : response({ success: true, data: detail }) as Response);
  render(<RunningPage />);
  fireEvent.click(within(await screen.findByTestId('activity-1')).getByRole('button'));
  await screen.findByText('110 bpm');
  const summary = document.querySelector('[data-activity-summary]')!;
  expect(summary.querySelectorAll('[data-summary-main] [data-summary-card]')).toHaveLength(4);
  expect(summary.querySelectorAll('[data-summary-compact] [data-summary-card]')).toHaveLength(outdoor ? 3 : 2);
  expect(Boolean(summary.querySelector('[data-summary-card="elevation"]'))).toBe(outdoor);
  expect(summary).not.toHaveTextContent('N/A');
});

test('retries failed activity details', async () => {
  let detailCalls = 0;
  const fetchMock = jest.spyOn(global, 'fetch').mockImplementation(async (input) => {
    if (String(input).includes('?limit=18')) return response({ data: [activity('1')], hasMore: false, nextCursor: null }) as Response;
    if (++detailCalls <= 2) throw new Error('offline');
    return response({ success: true, data: activity('1', { chartData }) }) as Response;
  });
  render(<RunningPage />);
  const tile = await screen.findByTestId('activity-1');
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/running/1', expect.anything()));
  fireEvent.click(within(tile).getByRole('button'));
  fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
  await waitFor(() => expect(chart).toHaveBeenCalledTimes(3));
  expect(detailCalls).toBe(3);
});

test('activity types use legacy colors and pagination errors permit retry', async () => {
  const types = ['treadmill run', 'treadmill-run', 'walk', 'bike', 'outdoor bike', 'outdoor-bike', 'hike', 'sport', 'other'];
  const colors = ['#3357FF', '#3357FF', '#33FF57', '#FF33A8', '#FF33A8', '#FF33A8', '#A833FF', '#FFA533', '#CCCCCC'];
  const items = types.map((type, index) => activity(String(index), { type, activityName: type }));
  let paginationCalls = 0;
  const fetchMock = jest.spyOn(global, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes('?limit=18')) return response({ data: items, hasMore: true, nextCursor: 'next' }) as Response;
    if (url.includes('?limit=2')) {
      if (++paginationCalls === 1) throw new Error('network failure');
      return response({ data: [activity('9')], hasMore: false, nextCursor: null }) as Response;
    }
    return response({ success: true, data: items[Number(url.split('/').pop())] }) as Response;
  });
  render(<RunningPage />);
  await screen.findByTestId('activity-8');
  colors.forEach((color, index) => expect(screen.getByTestId(`activity-${index}`)).toHaveAttribute('data-color', color));
  fireEvent.click(screen.getByRole('button', { name: 'Load More Activities' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load more activities');
  expect(screen.getByTestId('activity-0')).toBeInTheDocument();
  expect(screen.getByTestId('activity-8')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Load More Activities' }));
  expect(await screen.findByTestId('activity-9')).toBeInTheDocument();
  expect(screen.getByTestId('activity-0')).toBeInTheDocument();
  expect(fetchMock.mock.calls.filter(([url]) => url === '/api/running?limit=2&cursor=next')).toHaveLength(2);
});

test('load more server error shows transient alert and keeps tiles', async () => {
  const items = [activity('0'), activity('1')];
  jest.spyOn(global, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url === '/api/running?limit=18') return response({ data: items, hasMore: true, nextCursor: 'next', lastCacheDate: null }) as Response;
    if (url.startsWith('/api/running?limit=2')) return { ok: false, status: 500, json: async () => ({}) } as Response;
    return response({ success: true, data: activity(url.split('/').pop()!) }) as Response;
  });
  render(<RunningPage />);
  await screen.findByTestId('activity-1');
  fireEvent.click(screen.getByRole('button', { name: 'Load More Activities' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load more activities');
  expect(screen.getByTestId('activity-0')).toBeInTheDocument();
  expect(screen.getByTestId('activity-1')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Load More Activities' })).toBeEnabled();
});

test('load more 400 drops the stale cursor and reloads page one', async () => {
  let initialCalls = 0;
  const fetchMock = jest.spyOn(global, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url === '/api/running?limit=18') {
      initialCalls += 1;
      return initialCalls === 1
        ? response({ data: [activity('0')], hasMore: true, nextCursor: 'stale', lastCacheDate: null }) as Response
        : response({ data: [activity('fresh')], hasMore: false, nextCursor: null, lastCacheDate: null }) as Response;
    }
    if (url.includes('cursor=stale')) return { ok: false, status: 400, json: async () => ({ error: 'Invalid cursor' }) } as Response;
    return response({ success: true, data: activity(url.split('/').pop()!) }) as Response;
  });
  render(<RunningPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Load More Activities' }));
  await screen.findByTestId('activity-fresh');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  const pageOneCalls = fetchMock.mock.calls.filter(([url]) => url === '/api/running?limit=18');
  expect(pageOneCalls).toHaveLength(2);
});

test.each(['removed', 'surviving', 'failed'] as const)('selection during a stale cursor restart: %s', async (outcome) => {
  let releaseCursor!: (value: Response) => void;
  let pageCalls = 0;
  const oldRevision = '2026-01-01T00:00:00Z';
  const newRevision = '2026-02-01T00:00:00Z';
  const oldDetail = activity('a', { chartData });
  const newSummary = activity('a', { activityName: 'Revised run', distance: 7,
    summary: { ...activity('a').summary, distanceMiles: 7 } });
  const fetchMock = jest.spyOn(global, 'fetch').mockImplementation((input) => {
    const url = String(input);
    if (url === '/api/running?limit=18') {
      pageCalls++;
      if (pageCalls === 1) return Promise.resolve(response({ data: [activity('a'), activity('b')], hasMore: true, nextCursor: 'stale', lastCacheDate: oldRevision }) as Response);
      if (outcome === 'failed') return Promise.reject(new Error('offline'));
      const ids = outcome === 'removed' ? ['b', 'c'] : ['a', 'c'];
      return Promise.resolve(response({ data: ids.map(id => id === 'a' ? newSummary : activity(id)), hasMore: false, nextCursor: null, lastCacheDate: newRevision }) as Response);
    }
    if (url.includes('cursor=stale')) return new Promise(resolve => { releaseCursor = resolve; });
    if (url === '/api/running/a') return Promise.resolve(response({ success: true, data: oldDetail }) as Response);
    return new Promise<Response>(() => {});
  });
  render(<RunningPage />);
  await screen.findByTestId('activity-b');
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/running/a', expect.anything()));
  await waitFor(() => expect(screen.getByTestId('activity-a')).toHaveAttribute('data-state', 'idle'));
  fireEvent.click(screen.getByRole('button', { name: 'Load More Activities' }));
  fireEvent.click(within(screen.getByTestId('activity-a')).getByRole('button'));
  expect(document.querySelector('#activity-details')).toBeInTheDocument();
  await waitFor(() => expect(chart).toHaveBeenCalledTimes(3));
  await act(async () => releaseCursor({ ok: false, status: 400 } as Response));
  await waitFor(() => expect(pageCalls).toBe(2));
  if (outcome === 'failed') {
    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load activities');
    expect(screen.getByTestId('activity-a')).toContainElement(document.querySelector('#activity-details'));
    expect(screen.getByTestId('activity-b')).toBeInTheDocument();
    expect(document.querySelector('#running-cache-info')).toHaveTextContent(new Date(oldRevision).toLocaleString());
    const loadMore = screen.getByRole('button', { name: 'Load More Activities' });
    expect(loadMore).toBeEnabled();
    const callsBeforeClick = fetchMock.mock.calls.length;
    fireEvent.click(loadMore);
    expect(fetchMock).toHaveBeenCalledTimes(callsBeforeClick);
  } else {
    await screen.findByTestId('activity-c');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(Boolean(document.querySelector('#activity-details'))).toBe(outcome === 'surviving');
    expect(Array.from(document.querySelector('#running-grid')!.children, node => node.id))
      .toEqual(outcome === 'removed' ? ['activity-b', 'activity-c'] : ['activity-a', 'activity-c']);
    expect(document.querySelector('#running-cache-info')).toHaveTextContent(new Date(newRevision).toLocaleString());
    if (outcome === 'removed') {
      expect(screen.getByTestId('activity-b')).toHaveAttribute('data-inert', 'true');
      expect(screen.getByTestId('activity-c')).toHaveAttribute('data-inert', 'true');
    } else {
      expect(document.querySelector('#activity-details [data-summary-card="distance"]')).toHaveTextContent('3 mi');
      expect(chart.mock.calls[0][1].data.datasets[0].data).toEqual(chartData.heartRate);
      fireEvent.click(screen.getByRole('button', { name: 'Close panel' }));
      expect(screen.getByTestId('activity-a')).toHaveTextContent('Revised run');
      expect(screen.getByTestId('activity-a')).toHaveTextContent('Distance: 7 mi');
      expect(fetchMock.mock.calls.filter(([url]) => url === '/api/running/a')).toHaveLength(1);
    }
  }
  expect(fetchMock.mock.calls.filter(([url]) => String(url).includes('cursor=stale'))).toHaveLength(1);
});

test('foreground failure remains visible after a queued warm succeeds', async () => {
  const warmResolvers = new Map<string, (value: Response) => void>();
  const starts: string[] = [];
  let targetCalls = 0;
  jest.spyOn(global, 'fetch').mockImplementation((input) => {
    const url = String(input);
    if (url.includes('?limit=18')) return Promise.resolve(response({
      data: ['a', 'b', 'c', 'd'].map(id => activity(id)), hasMore: false, nextCursor: null,
    }) as Response);
    const id = url.split('/').pop()!;
    starts.push(id);
    if (id === 'd' && ++targetCalls === 1) return Promise.reject(new Error('offline'));
    return new Promise(resolve => warmResolvers.set(id, resolve));
  });
  render(<RunningPage />);
  await screen.findByTestId('activity-d');
  await waitFor(() => expect(starts).toEqual(['a', 'b', 'c']));
  fireEvent.click(within(screen.getByTestId('activity-d')).getByRole('button'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load activity data');
  expect(starts).toEqual(['a', 'b', 'c', 'd']);
  await act(async () => warmResolvers.get('a')!(response({ success: true, data: activity('a') }) as Response));
  await waitFor(() => expect(targetCalls).toBe(2));
  await act(async () => warmResolvers.get('d')!(response({ success: true, data: activity('d', { chartData }) }) as Response));
  await waitFor(() => expect(screen.getByTestId('activity-d')).toHaveAttribute('data-state', 'idle'));
  expect(chart).not.toHaveBeenCalled();
  expect(screen.getByRole('alert')).toHaveTextContent('Failed to load activity data');
  expect(screen.getByTestId('activity-d')).toContainElement(document.querySelector('#activity-details'));
  expect(starts).toEqual(['a', 'b', 'c', 'd', 'd']);
  fireEvent.click(screen.getByRole('button', { name: 'Close panel' }));
  fireEvent.click(within(screen.getByTestId('activity-d')).getByRole('button'));
  await waitFor(() => expect(chart).toHaveBeenCalledTimes(3));
  expect(chart.mock.calls[0][1].data.datasets[0].data).toEqual(chartData.heartRate);
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(targetCalls).toBe(2);
  expect(starts).toEqual(['a', 'b', 'c', 'd', 'd']);
});

test('initial failure exposes a retry', async () => {
  global.fetch = jest.fn().mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue(response({ data: [], hasMore: false, nextCursor: null }));
  render(<RunningPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
  await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  expect(global.fetch).toHaveBeenCalledTimes(2);
});

test('aborts a pending load more request on unmount', async () => {
  let signal: AbortSignal | undefined;
  global.fetch = jest.fn((input, options) => {
    if (String(input).includes('limit=18')) return Promise.resolve(response({ data: [], hasMore: true, nextCursor: 'next' }));
    signal = options.signal;
    return new Promise(() => {});
  }) as jest.Mock;
  const { unmount } = render(<RunningPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Load More Activities' }));
  unmount();
  expect(signal?.aborted).toBe(true);
});
