import { useEffect, useMemo, useRef } from 'react';
import Chart from 'chart.js/auto';
import type { RunningActivitySummary, RunningChartData, RunningHeartRateZones, RunningSplit } from '@/types/running';
import styles from '@/styles/Running.module.css';
import { HeartRateZonesCard } from '@/components/running/HeartRateZonesCard';
import { MileSplitsCard } from '@/components/running/MileSplitsCard';
import { computePaceBounds, formatPace, smoothPaceSeries } from '@/components/running/pace-utils';
import { LINE_DATASET_DEFAULTS } from './chart-defaults';

export interface RunningTelemetryChartsProps {
  chartData: RunningChartData | null;
  summary: RunningActivitySummary;
  heartRateZones?: RunningHeartRateZones | null;
  splits?: RunningSplit[];
}

interface SeriesProps {
  id: string;
  sectionId: string;
  title: string;
  color: string;
  unit: string;
  labels: string[];
  values: (number | null)[];
  summary?: RunningActivitySummary;
}

function TelemetryChart({ id, sectionId, title, color, unit, labels, values, summary }: SeriesProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const numbers = values.filter((value): value is number => value !== null && Number.isFinite(value));
  const isPace = id === 'pace-chart';
  const average = numbers.reduce((sum, value) => sum + value, 0) / numbers.length;
  const peak = Math.max(...numbers);
  const { smoothed, fastest } = useMemo(() => {
    if (!isPace) return { smoothed: values, fastest: 0 };
    const smoothed = smoothPaceSeries(values);
    return { smoothed, fastest: Math.min(...smoothed.filter((value): value is number => value !== null && Number.isFinite(value))) };
  }, [isPace, values]);
  useEffect(() => {
    if (!canvas.current) return;
    const finiteValues = values.filter((value): value is number => value !== null && Number.isFinite(value));
    const min = Math.min(...finiteValues);
    const max = Math.max(...finiteValues);
    const padding = (max - min) * 0.1;
    const bounds = isPace ? computePaceBounds(values, summary?.paceMinPerMile) : undefined;
    const chart = new Chart(canvas.current, {
      type: 'line',
      data: { labels, datasets: [
        { ...LINE_DATASET_DEFAULTS, label: title, data: isPace ? [...smoothed] : values,
          backgroundColor: `${color}20`, borderColor: color, fill: !isPace, tension: 0.3, spanGaps: false,
          pointHoverRadius: 6, pointHoverBackgroundColor: color, pointHoverBorderColor: '#ffffff', pointHoverBorderWidth: 2 },
        ...(isPace && summary ? [{ label: `Avg ${summary.paceFormatted}`, data: labels.map(() => summary.paceMinPerMile),
          borderColor: '#6c757d', borderDash: [4, 4], borderWidth: 1.5, pointRadius: 0, fill: false }] : []),
      ] },
      options: { responsive: true, maintainAspectRatio: false, layout: { padding: { top: 10, bottom: 10 } },
        plugins: { title: { display: false }, legend: { display: false }, tooltip: {
          filter: (context) => !isPace || context.datasetIndex === 0,
          callbacks: { label: (context) => isPace
            ? `Pace ${formatPace(Number(context.raw))} /mi · ${context.label} elapsed`
            : `${context.dataset.label}: ${context.raw} ${unit}` },
        } },
        scales: {
          x: { grid: { color: '#e9ecef' }, ticks: { color: '#6c757d', maxRotation: 0, minRotation: 0,
            callback: function (value, index) { return index % 5 === 0 ? this.getLabelForValue(Number(value)) : ''; } } },
          y: { min: bounds?.min ?? Math.max(0, min - padding), max: bounds?.max ?? max + padding,
            reverse: isPace, title: { display: isPace, text: 'min/mi' }, grid: { color: '#e9ecef' },
            ticks: { color: '#6c757d', stepSize: bounds?.stepSize,
              callback: (value) => isPace ? formatPace(Number(value)) : `${Math.round(Number(value))} ${unit}` } },
        }, interaction: { intersect: false, mode: 'index' } },
    });
    return () => chart.destroy();
  }, [title, color, unit, labels, values, summary, isPace, smoothed]);
  const subline = isPace && summary ? `Avg ${summary.paceFormatted} /mi · fastest ${formatPace(fastest)}`
    : id === 'heart-rate-chart' ? `Avg ${Math.round(average)} bpm · peak ${peak} bpm` : undefined;
  const canvasClass = isPace ? styles.chartCanvasPace : id === 'heart-rate-chart' ? styles.chartCanvasHr : styles.chartCanvasSecondary;
  return <section id={sectionId} data-chart={id} className={styles.telemetryCard}>
    <div className={styles.chartHeader}><h2>{title}</h2>{subline && <p className={styles.chartSubline}>{subline}</p>}</div>
    <div className={`${styles.chartCanvasWrap} ${canvasClass}`}><canvas id={id} role="img" aria-label={`${title} over elapsed time${subline ? `, ${subline.replace(' · ', ', ')}` : `, ${Math.min(...numbers)}–${peak} ${unit}`}`} ref={canvas} /></div>
  </section>;
}

function hasValues(values?: (number | null)[]): boolean {
  return !!values?.some((value) => value !== null && Number.isFinite(value));
}

export function RunningTelemetryCharts({ chartData, summary, heartRateZones, splits = [] }: RunningTelemetryChartsProps) {
  const hasZones = !!heartRateZones && Object.values(heartRateZones).reduce((sum, value) => sum + value, 0) > 0;
  const hasSplits = splits.length > 0;
  const labels = chartData?.elapsedLabels ?? chartData?.labels ?? [];
  return <div id="running-telemetry-charts" className={styles.telemetryBody}>
    {chartData?.pace && hasValues(chartData.pace.paceMinPerMile) && <TelemetryChart id="pace-chart" sectionId="running-pace-chart" title="Pace" color="#1E88E5" unit="min/mi" labels={chartData.pace.labels} values={chartData.pace.paceMinPerMile} summary={summary} />}
    {chartData && hasValues(chartData.heartRate) && <TelemetryChart id="heart-rate-chart" sectionId="running-hr-chart" title="Heart Rate" color="#FF6384" unit="bpm" labels={labels} values={chartData.heartRate} />}
    {chartData && hasValues(chartData.spo2) && <TelemetryChart id="spo2-chart" sectionId="running-spo2-chart" title="Blood Oxygen" color="#4BC0C0" unit="%" labels={labels} values={chartData.spo2} />}
    {chartData && hasValues(chartData.temperature) && <TelemetryChart id="temperature-chart" sectionId="running-temperature-chart" title="Temperature" color="#FFCE56" unit="°F" labels={labels} values={chartData.temperature} />}
    {(hasZones || hasSplits) && <div id="running-secondary-telemetry" className={hasZones && hasSplits ? styles.secondaryGrid : styles.secondaryGridSingle}>
      {hasZones && heartRateZones && <HeartRateZonesCard zones={heartRateZones} durationSeconds={summary.durationSeconds} />}
      {hasSplits && <MileSplitsCard splits={splits} />}
    </div>}
  </div>;
}
