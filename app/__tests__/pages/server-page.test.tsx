import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ServerPage from '@/pages/server';
import { ServerMetricsCharts } from '@/components/charts/ServerMetricsCharts';
import { readFileSync } from 'fs';
import { join } from 'path';
import postcss from 'postcss';

const destroy = jest.fn();
const chart = jest.fn().mockImplementation(() => ({ destroy }));
jest.mock('chart.js/auto', () => ({ __esModule: true, default: function (...args: unknown[]) { return chart(...args); } }));
jest.mock('@/components/hex/HexGrid', () => ({
  HexGrid: ({ items, renderTile }: { items: { id: string }[]; renderTile: (context: object) => React.ReactNode }) => (
    <div>{items.map(({ id }) => renderTile({ id, slot: { x: 0, y: 0, width: 200, height: 173 }, isMobile: false, spawnReady: true }))}</div>
  ),
}));
jest.mock('@/components/hex/HexTile', () => ({
  HexTile: ({ id, title, backContent, onActivate, squaredContent, isSquared, backgroundColor, loadState }: {
    id: string; title: React.ReactNode; backContent: React.ReactNode; onActivate: () => void;
    squaredContent: React.ReactNode; isSquared: boolean; backgroundColor: string; loadState: string;
  }) => <div data-testid={id} data-color={backgroundColor} data-state={loadState}>
    {isSquared ? squaredContent : <button onClick={onActivate}>{title}{backContent}</button>}
  </div>,
}));

const servers = [
  { host: 'alpha', status: 'running', mem: 1, maxmem: 3, disk: 1, maxdisk: 4, uptimeHR: '1d' },
  { host: 'beta', status: 'stopped', mem: 1, maxmem: 2, disk: 1, maxdisk: 2, uptimeHR: '' },
];
const response = (data: unknown) => ({ ok: true, json: async () => ({ success: true, data }) });

afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); chart.mockClear(); destroy.mockClear(); });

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
  global.fetch = jest.fn((_url, options) => {
    signal = options.signal;
    return Promise.resolve(response({ cpu: [], mempercent: [], diskpercent: [] }));
  }) as jest.Mock;
  const { unmount } = render(<ServerMetricsCharts host="chart-host" />);
  await waitFor(() => expect(chart).toHaveBeenCalledTimes(3));
  unmount();
  expect(destroy).toHaveBeenCalledTimes(3);
  expect(signal.aborted).toBe(true);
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

test('server selectors are scoped and do not define a running class', () => {
  const css = readFileSync(join(process.cwd(), 'styles/Server.module.css'), 'utf8');
  expect(css).not.toMatch(/(^|[\s,>])\.running\b/);
  postcss.parse(css).walkRules((rule) => {
    expect(rule.selector === '.serverRoot' || rule.selector.startsWith(':where(.serverRoot)')).toBe(true);
  });
});
