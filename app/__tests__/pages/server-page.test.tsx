import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ServerPage from '@/pages/server';
import { ServerMetricsCharts } from '@/components/charts/ServerMetricsCharts';
import { readFileSync } from 'fs';
import { join } from 'path';
import { assertScopedCssModule } from '@/__tests__/support/css-isolation';

const destroy = jest.fn();
const chart = jest.fn().mockImplementation(() => ({ destroy }));
jest.mock('chart.js/auto', () => ({ __esModule: true, default: function (...args: unknown[]) { return chart(...args); } }));
jest.mock('@/components/hex/HexGrid', () => ({
  HexGrid: ({ items, renderTile }: { items: { id: string }[]; renderTile: (context: object) => React.ReactNode }) => (
    <div id="server-grid">{items.map(({ id }) => renderTile({ id, slot: { x: 0, y: 0, width: 200, height: 173 }, isMobile: false, spawnReady: true }))}</div>
  ),
}));
jest.mock('@/components/hex/HexTile', () => ({
  HexTile: ({ id, title, backContent, onActivate, squaredContent, isSquared, backgroundColor, loadState, squaredDimensions, squaredBackgroundColor }: {
    id: string; title: React.ReactNode; backContent: React.ReactNode; onActivate: () => void;
    squaredContent: React.ReactNode; isSquared: boolean; backgroundColor: string; loadState: string;
    squaredDimensions: object; squaredBackgroundColor: string;
  }) => <div data-testid={id} data-color={backgroundColor} data-state={loadState}
    data-squared-dimensions={JSON.stringify(squaredDimensions)} data-squared-bg={squaredBackgroundColor}>
    {isSquared ? squaredContent : <button onClick={onActivate}>{title}{backContent}</button>}
  </div>,
}));

const servers = [
  { host: 'alpha', status: 'running', mem: 1, maxmem: 3, disk: 1, maxdisk: 4, uptimeHR: '1d' },
  { host: 'beta', status: 'stopped', mem: 1, maxmem: 2, disk: 1, maxdisk: 2, uptimeHR: '' },
];
const response = (data: unknown) => ({ ok: true, json: async () => ({ success: true, data }) });
const originalFetch = global.fetch;
const originalMatchMedia = window.matchMedia;

afterEach(() => {
  jest.useRealTimers(); jest.restoreAllMocks(); global.fetch = originalFetch; chart.mockClear(); destroy.mockClear();
  window.matchMedia = originalMatchMedia;
});

function setViewport(width: number, height: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: width });
  Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: height });
}

function mockGridTop(top: number) {
  jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return { top: this.id === 'server-grid' ? top : 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: top, toJSON: () => ({}) } as DOMRect;
  });
}

function squaredDimensions(testId: string) {
  return JSON.parse(screen.getByTestId(testId).getAttribute('data-squared-dimensions') ?? 'null');
}

function mockMobileQuery(matches: boolean) {
  window.matchMedia = jest.fn().mockImplementation((query: string) => ({ matches, media: query })) as typeof window.matchMedia;
}

test('renders live tiles before availability and inserts it silently', async () => {
  let resolveAvailability!: (value: unknown) => void;
  const availability = new Promise((resolve) => { resolveAvailability = resolve; });
  global.fetch = jest.fn((url) => url === '/api/servers' ? Promise.resolve(response({ servers })) : availability) as jest.Mock;
  render(<ServerPage />);
  expect(await screen.findByText(/Name: alpha/)).toBeInTheDocument();
  expect(screen.getByTestId('server-alpha')).toHaveAttribute('data-color', 'green');
  expect(screen.getByTestId('server-beta')).toHaveAttribute('data-color', 'gray');
  expect(screen.getByText(/Mem Use: 33.33%/)).toBeInTheDocument();
  expect(screen.queryByText(/Availability:/)).not.toBeInTheDocument();
  await act(async () => resolveAvailability(response({ alpha: { host: 'alpha', availability: 0.9876 } })));
  expect(await screen.findByText(/Availability: 98.76%/)).toBeInTheDocument();
});

test('shows zero availability while a missing host has no availability entry', async () => {
  global.fetch = jest.fn((url) => url === '/api/servers'
    ? Promise.resolve(response({ servers }))
    : url === '/api/servers/availability'
      ? Promise.resolve(response({ alpha: { host: 'alpha', availability: 0 } }))
      : new Promise(() => {})) as jest.Mock;
  render(<ServerPage />);
  expect(await screen.findByText(/Availability: 0.00%/)).toBeInTheDocument();
  expect(screen.getByTestId('server-beta')).not.toHaveTextContent('Availability:');
  fireEvent.click(screen.getByRole('button', { name: /beta/ }));
  expect(document.querySelector('[data-summary-item="Availability"]')).toHaveTextContent('N/A');
});

test('characterizes a sparse availability lookup for a hostname inherited from Object', async () => {
  global.fetch = jest.fn((url) => url === '/api/servers'
    ? Promise.resolve(response({ servers: [{ ...servers[0], host: 'constructor' }] }))
    : Promise.resolve(response({}))) as jest.Mock;
  render(<ServerPage />);
  expect(await screen.findByText(/Availability: NaN%/)).toBeInTheDocument();
});

test('squares a server with a pending availability spinner', async () => {
  global.fetch = jest.fn((url) => url === '/api/servers' ? Promise.resolve(response({ servers })) : new Promise(() => {})) as jest.Mock;
  render(<ServerPage />);
  fireEvent.click(await screen.findByRole('button', { name: /alpha/ }));
  expect(screen.getByText('Uptime')).toBeInTheDocument();
  expect(screen.getByText('Memory Usage')).toBeInTheDocument();
  expect(screen.getByText('Disk Usage')).toBeInTheDocument();
  expect(screen.getByText('Availability')).toBeInTheDocument();
  expect(document.querySelector('[data-spinner-variant="small"]')).toBeInTheDocument();
});

test('destroys all charts and aborts the chart request on unmount', async () => {
  let signal!: AbortSignal;
  const timestamps = ['2000-01-01T10:00:00', '2000-01-02T15:30:45'];
  const data = {
    cpu: [{ timestamp: timestamps[0], value: 12 }, { timestamp: timestamps[1], value: 34 }],
    mempercent: [{ timestamp: timestamps[0], value: 0.21 }, { timestamp: timestamps[1], value: 0.45 }],
    diskpercent: [{ timestamp: timestamps[0], value: 0.67 }, { timestamp: timestamps[1], value: 0.89 }],
  };
  global.fetch = jest.fn((_url, options) => {
    signal = options.signal;
    return Promise.resolve(response(data));
  }) as jest.Mock;
  const { unmount } = render(<ServerMetricsCharts host="chart-host" />);
  await waitFor(() => expect(chart).toHaveBeenCalledTimes(3));
  (['cpu', 'mempercent', 'diskpercent'] as const).forEach((key, index) => {
    const [canvas, config] = chart.mock.calls[index];
    expect(canvas.id).toBe(`dash-chart-${key}`);
    expect(canvas).toBeInstanceOf(HTMLCanvasElement);
    expect(canvas.parentElement).toHaveAttribute('data-server-chart', key);
    expect(config.type).toBe('line');
    expect(config.options.responsive).toBe(true);
    expect(config.options.maintainAspectRatio).toBe(false);
    expect(config.options.plugins.legend.display).toBe(false);
    expect(config.options.plugins.title).toEqual({ display: true, text: key.charAt(0).toUpperCase() + key.slice(1) });
    expect(config.options.interaction).toEqual({ intersect: false, mode: 'index' });
    expect(config.data.labels).toEqual(['2000-01-01 10:00:00 AM', '2000-01-02 03:30:45 PM']);
    expect(config.data.datasets).toEqual([expect.objectContaining({ label: key, data: data[key].map((point) => point.value) })]);
    const expected = key === 'cpu' ? '12' : key === 'mempercent' ? '21.00%' : '67.00%';
    expect(config.options.plugins.tooltip.callbacks.label({ dataset: { label: key }, raw: data[key][0].value }))
      .toBe(`${key}: ${expected}`);
    expect(String(config.options.scales.y.ticks.callback(data[key][0].value))).toBe(expected);
  });
  unmount();
  expect(destroy).toHaveBeenCalledTimes(3);
  expect(signal.aborted).toBe(true);
});

test('shows chart failure', async () => {
  global.fetch = jest.fn().mockRejectedValue(new Error('offline'));
  const { container } = render(<ServerMetricsCharts host="error-host" />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Chart Data Unavailable');
  expect(container.querySelector('[data-chart-error]')).toBeInTheDocument();
  expect(chart).not.toHaveBeenCalled();
});

test('ignores an earlier host response after switching hosts', async () => {
  let resolveAlpha!: (value: unknown) => void;
  const alpha = new Promise((resolve) => { resolveAlpha = resolve; });
  const series = (value: number) => ({
    cpu: [{ timestamp: '2000-01-01T10:00:00', value }],
    mempercent: [{ timestamp: '2000-01-01T10:00:00', value }],
    diskpercent: [{ timestamp: '2000-01-01T10:00:00', value }],
  });
  global.fetch = jest.fn((url) => String(url).includes('late-alpha') ? alpha : Promise.resolve(response(series(2)))) as jest.Mock;
  const { rerender } = render(<ServerMetricsCharts host="late-alpha" />);
  rerender(<ServerMetricsCharts host="current-beta" />);
  await waitFor(() => expect(chart).toHaveBeenCalledTimes(3));
  expect(chart.mock.calls.map(([, config]) => config.data.datasets[0].data)).toEqual([[2], [2], [2]]);
  await act(async () => resolveAlpha(response(series(1))));
  expect(chart).toHaveBeenCalledTimes(3);
});

test('aborts a pending chart fetch on close', () => {
  let signal!: AbortSignal;
  global.fetch = jest.fn((_url, options) => {
    signal = options.signal;
    return new Promise(() => {});
  }) as jest.Mock;
  const { unmount } = render(<ServerMetricsCharts host="pending-host" />);
  unmount();
  expect(signal.aborted).toBe(true);
});

test('retries a failed live shard', async () => {
  let calls = 0;
  global.fetch = jest.fn((url) => {
    if (url !== '/api/servers') return new Promise(() => {});
    calls += 1;
    return calls === 1 ? Promise.reject(new Error('offline')) : Promise.resolve(response({ servers }));
  }) as jest.Mock;
  render(<ServerPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
  expect(await screen.findByText(/Name: alpha/)).toBeInTheDocument();
});

test('omits availability when its shard fails', async () => {
  global.fetch = jest.fn((url) => url === '/api/servers' ? Promise.resolve(response({ servers })) : Promise.reject(new Error('offline'))) as jest.Mock;
  render(<ServerPage />);
  fireEvent.click(await screen.findByRole('button', { name: /alpha/ }));
  expect(await screen.findByText('N/A')).toBeInTheDocument();
  expect(screen.queryByText(/Availability:/)).not.toBeInTheDocument();
});

test('stagger transitions by 100ms', async () => {
  jest.useFakeTimers();
  global.fetch = jest.fn((url) => url === '/api/servers' ? Promise.resolve(response({ servers })) : new Promise(() => {})) as jest.Mock;
  render(<ServerPage />);
  await act(async () => {});
  expect(screen.getByTestId('server-alpha')).toHaveAttribute('data-state', 'loading');
  act(() => jest.advanceTimersByTime(100));
  expect(screen.getByTestId('server-alpha')).toHaveAttribute('data-state', 'loaded');
  expect(screen.getByTestId('server-beta')).toHaveAttribute('data-state', 'loading');
  act(() => jest.advanceTimersByTime(100));
  expect(screen.getByTestId('server-beta')).toHaveAttribute('data-state', 'loaded');
});

test('chart cache expires after one minute', async () => {
  const now = jest.spyOn(Date, 'now').mockReturnValue(1000);
  global.fetch = jest.fn().mockResolvedValue(response({ cpu: [], mempercent: [], diskpercent: [] }));
  const first = render(<ServerMetricsCharts host="ttl-host" />);
  await waitFor(() => expect(chart).toHaveBeenCalledTimes(3));
  first.unmount();
  const second = render(<ServerMetricsCharts host="ttl-host" />);
  expect(global.fetch).toHaveBeenCalledTimes(1);
  second.unmount();
  now.mockReturnValue(61000);
  render(<ServerMetricsCharts host="ttl-host" />);
  await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2));
});

test('desktop modal caps height and width against the viewport and grid top', async () => {
  setViewport(1200, 1000);
  mockGridTop(100);
  mockMobileQuery(false);
  global.fetch = jest.fn((url) => url === '/api/servers' ? Promise.resolve(response({ servers })) : new Promise(() => {})) as jest.Mock;
  render(<ServerPage />);
  fireEvent.click(await screen.findByRole('button', { name: /alpha/ }));
  expect(squaredDimensions('server-alpha')).toEqual({
    top: 24 - 100,
    width: Math.min(880, 1200 - 48),
    height: Math.min(860, Math.max(320, 1000 - 48)),
  });
  expect(screen.getByTestId('server-alpha')).toHaveAttribute('data-squared-bg', 'transparent');
});

test('mobile modal uses full width and a viewport-height inset', async () => {
  setViewport(400, 700);
  mockGridTop(50);
  mockMobileQuery(true);
  global.fetch = jest.fn((url) => url === '/api/servers' ? Promise.resolve(response({ servers })) : new Promise(() => {})) as jest.Mock;
  render(<ServerPage />);
  fireEvent.click(await screen.findByRole('button', { name: /alpha/ }));
  expect(squaredDimensions('server-alpha')).toEqual({
    top: 10 - 50,
    width: '100%',
    height: Math.max(320, 700 - 20),
  });
});

test('resizing while a modal is open re-measures its dimensions', async () => {
  setViewport(1200, 1000);
  mockGridTop(100);
  mockMobileQuery(false);
  global.fetch = jest.fn((url) => url === '/api/servers' ? Promise.resolve(response({ servers })) : new Promise(() => {})) as jest.Mock;
  render(<ServerPage />);
  fireEvent.click(await screen.findByRole('button', { name: /alpha/ }));
  expect(squaredDimensions('server-alpha').height).toBe(860);
  setViewport(1200, 600);
  act(() => { window.dispatchEvent(new Event('resize')); });
  expect(squaredDimensions('server-alpha').height).toBe(Math.max(320, 600 - 48));
});

test('server modal CSS uses the light dialog background without sticky or overscroll rules', () => {
  const css = readFileSync(join(process.cwd(), 'styles/Server.module.css'), 'utf8');
  expect(css).toMatch(/:where\(\.serverRoot\) :global\(#server-details\) \{[^}]*background: #f8f9fa;/);
  expect(css).not.toMatch(/overscroll-behavior/);
  expect(css).not.toMatch(/position: sticky/);
});

test('server chart canvases sit in sized wrappers at desktop and narrow widths', () => {
  const css = readFileSync(join(process.cwd(), 'styles/Server.module.css'), 'utf8');
  expect(css).toMatch(/:where\(\.serverRoot\) \.chartCanvasWrap \{[^}]*position: relative;[^}]*flex: none;[^}]*width: 100%;[^}]*height: 400px;/);
  expect(css).toMatch(/@media \(max-width: 1000px\) \{[\s\S]*:where\(\.serverRoot\) \.chartCanvasWrap \{ height: 220px; \}/);
});

test('server selectors are scoped and do not define a running class', () => {
  const css = readFileSync(join(process.cwd(), 'styles/Server.module.css'), 'utf8');
  expect(css).not.toMatch(/(^|[\s,>])\.running\b/);
  // The module has one direct root declaration as well as :where-scoped rules.
  assertScopedCssModule(join(process.cwd(), 'styles/Server.module.css'), ':where(.serverRoot)', ['.serverRoot']);
});
