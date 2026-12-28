import { computePaceBounds, formatPace, formatZoneDuration, smoothPaceSeries } from '@/components/running/pace-utils';
import { render, screen, within } from '@testing-library/react';
import Chart from 'chart.js/auto';
import type { ChartConfiguration } from 'chart.js';
import { RunningTelemetryCharts } from '@/components/charts/RunningTelemetryCharts';
import type { RunningChartData, RunningSplit } from '@/types/running';
import styles from '@/styles/Running.module.css';

jest.mock('chart.js/auto', () => jest.fn().mockImplementation(() => ({ destroy: mockDestroy })));
jest.mock('@/components/running/pace-utils', () => {
  const actual = jest.requireActual('@/components/running/pace-utils');
  return { ...actual, smoothPaceSeries: jest.fn(actual.smoothPaceSeries), computePaceBounds: jest.fn(actual.computePaceBounds) };
});
const mockDestroy = jest.fn();
const chartMock = Chart as jest.MockedClass<typeof Chart>;
const summary = { startTime: '', activityDate: '', durationSeconds: 1000, durationFormatted: '16:40',
  distanceMeters: 4000, distanceMiles: 2.5, calories: 100, paceMinPerMile: 8, paceFormatted: '8:00' };
const zones = { lightSeconds: 200, moderateSeconds: 300, vigorousSeconds: 300, peakSeconds: 100 };
const splits: RunningSplit[] = [
  { mile: 1, distanceMeters: 1609.344, durationSeconds: 500, paceMinPerMile: 8, paceFormatted: '8:00' },
  { mile: 2, distanceMeters: 1609.344, durationSeconds: 450, paceMinPerMile: 7.5, paceFormatted: '7:30' },
  { mile: 3, distanceMeters: 611.55, durationSeconds: 150, paceMinPerMile: 6, paceFormatted: '6:00', isPartial: true },
];
const outdoor: RunningChartData = { labels: ['clock', 'clock2', 'clock3'], elapsedLabels: ['0:00', '1:00', '2:00'],
  heartRate: [140, null, 160], spo2: [], temperature: [], pace: { labels: ['0:00', '1:00', '2:00'], paceMinPerMile: [8, null, 9] } };

beforeEach(() => { chartMock.mockClear(); mockDestroy.mockClear(); });

describe('running pace utilities', () => {
  it('formats pace and durations with carry', () => {
    expect(formatPace(7.999)).toBe('8:00');
    expect(formatZoneDuration(3601)).toBe('1:00:01');
  });

  it('preserves gaps while smoothing and clips bounds', () => {
    expect(smoothPaceSeries([8, 20, 9, null, 10])).toEqual([8, 9, 9, null, 10]);
    expect(computePaceBounds([0.1, 0.2]).min).toBe(0);
    const bounds = computePaceBounds([...Array(98).fill(8), 1, 100]);
    expect(bounds.min).toBeGreaterThan(7);
    expect(bounds.max).toBeLessThan(9);
    expect(bounds.max - bounds.min).toBeGreaterThanOrEqual(1);
    expect(bounds.min % bounds.stepSize).toBe(0);
    expect(bounds.max % bounds.stepSize).toBe(0);
  });
});

describe('running telemetry', () => {
  it('computes pace once from raw values without pace calculations for other charts', () => {
    const smooth = jest.mocked(smoothPaceSeries);
    const bounds = jest.mocked(computePaceBounds);
    smooth.mockClear();
    bounds.mockClear();
    const data: RunningChartData = { ...outdoor, pace: { labels: ['0', '1', '2'], paceMinPerMile: [8, 5, 9] } };
    const { rerender, unmount } = render(<RunningTelemetryCharts chartData={data} summary={summary} />);
    const config = chartMock.mock.calls[0][1] as ChartConfiguration<'line'>;
    expect(smooth).toHaveBeenCalledTimes(1);
    expect(bounds).toHaveBeenCalledTimes(1);
    expect(bounds).toHaveBeenCalledWith([8, 5, 9], 8);
    expect(config.data.datasets[0].data).toEqual([8, 8, 9]);
    expect(config.options?.scales?.y?.min).toBe(5);
    expect(config.options?.scales?.y?.max).toBe(10);
    expect(screen.getByRole('img', { name: 'Pace over elapsed time, Avg 8:00 /mi, fastest 8:00' })).toBeInTheDocument();
    rerender(<RunningTelemetryCharts chartData={data} summary={summary} />);
    expect(smooth).toHaveBeenCalledTimes(1);
    expect(bounds).toHaveBeenCalledTimes(1);
    expect(chartMock).toHaveBeenCalledTimes(2);
    expect(mockDestroy).not.toHaveBeenCalled();
    unmount();
    expect(mockDestroy).toHaveBeenCalledTimes(2);
  });

  it('renders outdoor data, pace options, accessible splits and cleans up charts', () => {
    const { container, unmount } = render(<RunningTelemetryCharts chartData={outdoor} summary={summary} heartRateZones={zones} splits={splits} />);
    expect(screen.getAllByRole('img')).toHaveLength(2);
    expect(screen.getByRole('img', { name: /pace over elapsed time/i })).toBeInTheDocument();
    const config = chartMock.mock.calls[0][1] as ChartConfiguration<'line'>;
    expect(config.options?.scales?.y?.reverse).toBe(true);
    expect(config.data.datasets[0].spanGaps).toBe(false);
    expect(config.data.datasets[0].data).toEqual([8, null, 9]);
    expect(config.data.datasets[1].borderDash).toEqual([4, 4]);
    expect(chartMock.mock.calls[1][1].data.labels).toEqual(outdoor.elapsedLabels);
    const ticks = config.options?.scales?.y?.ticks;
    expect((ticks?.callback as (value: number) => string)(7.5)).toBe('7:30');
    expect(screen.getByRole('table', { name: 'Mile splits' })).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader').every((header) => header.getAttribute('scope') === 'col')).toBe(true);
    const partial = container.querySelector('[data-split="3"]') as HTMLElement;
    expect(partial).toHaveAttribute('data-partial', 'true');
    expect(partial).toHaveTextContent('0.38 mi (partial split)');
    expect(within(partial).getByText('100% of top speed')).toBeInTheDocument();
    expect(partial.querySelector(`.${styles.splitBarPartial}`)).toHaveStyle({ width: '100%' });
    expect(within(partial).queryByText('Fastest')).not.toBeInTheDocument();
    expect(partial.querySelector(`.${styles.splitBarPartial}`)).toBeInTheDocument();
    expect(within(container.querySelector('[data-split="2"]') as HTMLElement).getByText('Fastest')).toBeInTheDocument();
    expect(within(container.querySelector('[data-split="1"]') as HTMLElement).getByText('94% of top speed')).toBeInTheDocument();
    expect(screen.getByText('Below zones')).toBeInTheDocument();
    expect(container.querySelector('[data-zone="below"] span')).toHaveStyle({ backgroundColor: '#ced4da' });
    expect(screen.getByRole('heading', { name: 'Heart Rate Zones' }).parentElement).toHaveClass(styles.chartHeader);
    expect(screen.getByRole('heading', { name: 'Mile Splits' }).parentElement).toHaveClass(styles.chartHeader);
    unmount();
    expect(mockDestroy).toHaveBeenCalledTimes(2);
  });

  it('uses a single column for treadmill zones and omits splits', () => {
    const { container } = render(<RunningTelemetryCharts chartData={outdoor} summary={{ ...summary, durationSeconds: 960 }} heartRateZones={zones} />);
    expect(container.querySelector('#running-secondary-telemetry')).toHaveClass(styles.secondaryGridSingle);
    expect(screen.queryByText('Below zones')).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('uses legacy clock labels for heart rate, oxygen and temperature', () => {
    const legacy: RunningChartData = { labels: ['12:00', '12:01'], heartRate: [130, 140], spo2: [98, 99], temperature: [98.6, 99] };
    render(<RunningTelemetryCharts chartData={legacy} summary={summary} />);
    expect(screen.getAllByRole('img')).toHaveLength(3);
    expect(screen.getByRole('img', { name: 'Blood Oxygen over elapsed time, 98–99 %' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Temperature over elapsed time, 98.6–99 °F' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Heart Rate over elapsed time, Avg 135 bpm, peak 140 bpm' })).toBeInTheDocument();
    expect(chartMock.mock.calls.map((call) => call[1].data.labels)).toEqual([legacy.labels, legacy.labels, legacy.labels]);
  });

  it('uses elapsed labels when supplied while retaining the accessible time-axis name', () => {
    render(<RunningTelemetryCharts chartData={outdoor} summary={summary} />);
    expect(screen.getByRole('img', { name: 'Heart Rate over elapsed time, Avg 150 bpm, peak 160 bpm' })).toBeInTheDocument();
    expect(chartMock.mock.calls[1][1].data.labels).toEqual(['0:00', '1:00', '2:00']);
  });

  it('reports the fastest plotted pace rather than an isolated outlier', () => {
    render(<RunningTelemetryCharts chartData={{ ...outdoor, pace: { labels: ['0', '1', '2'], paceMinPerMile: [8, 5, 9] } }} summary={summary} />);
    expect(screen.getByRole('img', { name: 'Pace over elapsed time, Avg 8:00 /mi, fastest 8:00' })).toBeInTheDocument();
  });

  it('omits heart rate when the pace-only run has no readings', () => {
    render(<RunningTelemetryCharts chartData={{ ...outdoor, heartRate: [null, null] }} summary={summary} />);
    expect(screen.getAllByRole('img')).toHaveLength(1);
    expect(screen.queryByRole('img', { name: /heart rate/i })).not.toBeInTheDocument();
  });
});
