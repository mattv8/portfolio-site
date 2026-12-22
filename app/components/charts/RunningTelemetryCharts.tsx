import { useEffect, useRef } from 'react';
import Chart from 'chart.js/auto';
import type { RunningChartData } from '@/types/running';
import { LINE_DATASET_DEFAULTS } from './chart-defaults';

interface SeriesProps {
  id: string;
  title: string;
  height: number;
  color: string;
  unit: string;
  labels: string[];
  values: (number | null)[];
}

function TelemetryChart({ id, title, height, color, unit, labels, values }: SeriesProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!canvas.current) return;
    const numbers = values.filter((value): value is number => value !== null && Number.isFinite(value));
    const min = numbers.length ? Math.min(...numbers) : 0;
    const max = numbers.length ? Math.max(...numbers) : 1;
    const padding = (max - min) * 0.1;
    const chart = new Chart(canvas.current, {
      type: 'line',
      data: { labels, datasets: [{ ...LINE_DATASET_DEFAULTS, label: title, data: values, backgroundColor: `${color}20`,
        borderColor: color, fill: true,
        pointHoverRadius: 6, pointHoverBackgroundColor: color, pointHoverBorderColor: '#ffffff', pointHoverBorderWidth: 2 }] },
      options: { responsive: true, maintainAspectRatio: false, layout: { padding: { top: 10, bottom: 10 } },
        plugins: { title: { display: true, text: title, font: { size: 16, weight: 500 }, color: '#343a40', padding: { top: 10, bottom: 20 } },
          legend: { display: false }, tooltip: { callbacks: { label: (context) => `${context.dataset.label}: ${context.raw} ${unit}` } } },
        scales: {
          x: { grid: { color: '#e9ecef' }, ticks: { color: '#6c757d', maxRotation: 0, minRotation: 0,
            callback: function (value, index) { return index % 5 === 0 ? this.getLabelForValue(Number(value)) : ''; } } },
          y: { min: Math.max(0, min - padding), max: max + padding, grid: { color: '#e9ecef' },
            ticks: { color: '#6c757d', callback: (value) => `${Math.round(Number(value))} ${unit}` } },
        }, interaction: { intersect: false, mode: 'index' } },
    });
    return () => chart.destroy();
  }, [title, color, unit, labels, values]);
  return <div data-chart={id} style={{ position: 'relative', height, marginBottom: 20 }}><canvas id={id} ref={canvas} /></div>;
}

export function RunningTelemetryCharts({ chartData }: { chartData: RunningChartData }) {
  return <div id="running-telemetry-charts" style={{ padding: 20, background: '#f8f9fa', flex: 1, minHeight: 300 }}>
    <TelemetryChart id="heart-rate-chart" title="Heart Rate" height={200} color="#FF6384" unit="bpm" labels={chartData.labels} values={chartData.heartRate} />
    {chartData.spo2.some((value) => value !== null) && <TelemetryChart id="spo2-chart" title="Blood Oxygen" height={150} color="#4BC0C0" unit="%" labels={chartData.labels} values={chartData.spo2} />}
    {chartData.temperature.some((value) => value !== null) && <TelemetryChart id="temperature-chart" title="Temperature" height={150} color="#FFCE56" unit="°F" labels={chartData.labels} values={chartData.temperature} />}
  </div>;
}
