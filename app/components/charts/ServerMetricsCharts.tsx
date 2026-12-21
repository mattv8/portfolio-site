import { useEffect, useRef, useState } from 'react';
import Chart from 'chart.js/auto';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import styles from '@/styles/Server.module.css';
import type { ServerChartSeries } from '@/types/server';

const CACHE_TTL_MS = 60_000;
const cache = new Map<string, { fetchedAt: number; data: ServerChartSeries }>();
function getCached(host: string) {
  const entry = cache.get(host);
  return entry && Date.now() - entry.fetchedAt < CACHE_TTL_MS ? entry.data : null;
}
const metrics = [
  { key: 'cpu', color: '#007bff' },
  { key: 'mempercent', color: '#28a745' },
  { key: 'diskpercent', color: '#dc3545' },
] as const;

function formatTimestamp(timestamp: string) {
  const date = new Date(timestamp);
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  const time = `${pad(date.getHours() % 12 || 12)}:${pad(date.getMinutes())}:${pad(date.getSeconds())} ${date.getHours() >= 12 ? 'PM' : 'AM'}`;
  return date.toDateString() === now.toDateString() ? time :
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${time}`;
}

export function ServerMetricsCharts({ host }: { host: string }) {
  const [data, setData] = useState<ServerChartSeries | null>(() => getCached(host));
  const [error, setError] = useState(false);
  const canvases = useRef<(HTMLCanvasElement | null)[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    const cached = getCached(host);
    setData(cached ?? null);
    setError(false);
    if (!cached) {
      fetch(`/api/servers/${encodeURIComponent(host)}/chart`, { signal: controller.signal })
        .then(async (response) => {
          if (!response.ok) throw new Error('Chart unavailable');
          const result: { success: boolean; data: ServerChartSeries } = await response.json();
          if (!result.success) throw new Error('Chart unavailable');
          return result.data;
        })
        .then((result) => { if (!controller.signal.aborted) { cache.set(host, { fetchedAt: Date.now(), data: result }); setData(result); } })
        .catch(() => { if (!controller.signal.aborted) setError(true); });
    }
    return () => controller.abort();
  }, [host]);

  useEffect(() => {
    if (!data) return;
    const charts = metrics.flatMap(({ key, color }, index) => {
      const canvas = canvases.current[index];
      if (!canvas) return [];
      return [new Chart(canvas, {
        type: 'line',
        data: { labels: data[key].map((point) => formatTimestamp(point.timestamp)), datasets: [{
          label: key, data: data[key].map((point) => point.value), backgroundColor: `${color}20`, borderColor: color,
          fill: false, tension: 0.4, borderWidth: 3, pointRadius: 0, pointHoverRadius: 6,
          pointHoverBackgroundColor: color, pointHoverBorderColor: '#ffffff', pointHoverBorderWidth: 2,
        }] },
        options: { responsive: true, plugins: { title: { display: true, text: key.charAt(0).toUpperCase() + key.slice(1) },
          legend: { display: false }, tooltip: { callbacks: {
            label: (context) => `${context.dataset.label}: ${key === 'cpu' ? context.raw : `${(Number(context.raw) * 100).toFixed(2)}%`}`,
          } } }, scales: { y: { ticks: { callback: (value) => key === 'cpu' ? value : `${(Number(value) * 100).toFixed(2)}%` } } },
          interaction: { intersect: false, mode: 'index' } },
      })];
    });
    return () => charts.forEach((instance) => instance.destroy());
  }, [data]);

  if (error) return <div className={styles.error} role="alert"><h3>Chart Data Unavailable</h3></div>;
  if (!data) return <LoadingSpinner variant="server" label="Loading chart data..." />;
  return <div className={styles.charts} data-server-charts>
    {metrics.map(({ key }, index) => <canvas id={`dash-chart-${key}`} key={key} ref={(element) => { canvases.current[index] = element; }} />)}
  </div>;
}
