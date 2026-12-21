import Head from 'next/head';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { HexGrid } from '@/components/hex/HexGrid';
import { HexTile } from '@/components/hex/HexTile';
import { RotateCcw } from 'lucide-react';
import { SquaredModalPanel } from '@/components/hex/SquaredModalPanel';
import { ServerMetricsCharts } from '@/components/charts/ServerMetricsCharts';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import styles from '@/styles/Server.module.css';
import type { ServerAvailabilityMap, ServerLiveSummary, ServerStatus } from '@/types/server';

const SETTINGS = { hexWidth: 200, radius: 5, margin: 10 };
const STAGGER_MS = 100;

function percentage(value: number, maximum: number) {
  return maximum > 0 ? value / maximum * 100 : 0;
}

export default function ServerPage() {
  const [servers, setServers] = useState<ServerStatus[]>([]);
  const [availability, setAvailability] = useState<ServerAvailabilityMap | null>(null);
  const [availabilityFailed, setAvailabilityFailed] = useState(false);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [loadedCount, setLoadedCount] = useState(0);
  const [squaredId, setSquaredId] = useState<string | null>(null);
  const [squaredTop, setSquaredTop] = useState('0px');
  const [layout, setLayout] = useState({ containerHeight: 0, isMobile: false });
  const items = useMemo(() => servers.map((server) => ({ id: server.host })), [servers]);
  const onLayoutChange = useCallback((info: { containerHeight: number; isMobile: boolean }) => {
    setLayout((current) => current.containerHeight === info.containerHeight && current.isMobile === info.isMobile ? current : info);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setError(false);
    fetch('/api/servers', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Server list unavailable');
        const result: { success: boolean; data: ServerLiveSummary } = await response.json();
        if (!result.success) throw new Error('Server list unavailable');
        return result.data.servers;
      })
      .then((data) => { if (!controller.signal.aborted) { setLoadedCount(0); setServers(data); } })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/servers/availability', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Availability unavailable');
        const result: { success: boolean; data: ServerAvailabilityMap } = await response.json();
        if (!result.success) throw new Error('Availability unavailable');
        return result.data;
      })
      .then((data) => { if (!controller.signal.aborted) setAvailability(data); })
      .catch(() => { if (!controller.signal.aborted) setAvailabilityFailed(true); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const timers = servers.map((_, index) => setTimeout(() => setLoadedCount(index + 1), (index + 1) * STAGGER_MS));
    return () => timers.forEach(clearTimeout);
  }, [servers]);

  return <main className={styles.serverRoot} id="server-page">
    <Head><title>Portfolio | Portal</title></Head>
    {error && <div role="alert" className={styles.error}>Server data unavailable. <button type="button" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }} onClick={() => setAttempt((value) => value + 1)}><RotateCcw size={14} strokeWidth={2.25} aria-hidden="true" />Retry</button></div>}
    <HexGrid id="server-grid" desktopWidth={1000} settings={SETTINGS} className={styles.server}
      items={items} squaredId={squaredId} onLayoutChange={onLayoutChange}
      renderTile={({ id, slot, spawnPoint, spawnReady }) => {
        const server = servers.find((item) => item.host === id)!;
        const index = servers.indexOf(server);
        const color = server.status === 'running' ? 'green' : 'gray';
        const entry = availability?.[server.host];
        const memPct = percentage(server.mem, server.maxmem);
        const diskPct = percentage(server.disk, server.maxdisk);
        return <HexTile key={id} id={`server-${id}`} dataAttributes={{ 'data-server-name': server.host }} slot={slot} spawnPoint={spawnPoint} spawnReady={spawnReady}
          roundedRadius={5} title={server.host} backgroundColor={color} flipColor={color}
          extraClassName={server.status === 'running' ? styles.statusRunning : styles.statusStopped}
          loadState={index < loadedCount ? 'loaded' : 'loading'} wrapBackText={false}
          backContent={<div>Type: qemu<br />Name: {server.host}<br />Status: {server.status}<br />
            {entry && <>Availability: {(entry.availability * 100).toFixed(2)}%<br /></>}
            Uptime: {server.uptimeHR}<br />Mem Use: {memPct.toFixed(2)}%<br />Disk Use: {diskPct.toFixed(2)}%</div>}
          onActivate={() => { setSquaredTop(window.innerHeight <= layout.containerHeight || layout.isMobile ? `${window.scrollY}px` : '0px'); setSquaredId(id); }} isSquared={squaredId === id} isInertBackground={Boolean(squaredId && squaredId !== id)} squaredMode="metric-morph"
          squaredDimensions={{ width: layout.isMobile ? '100%' : '80%', height: layout.isMobile ? '98vh' : layout.containerHeight, top: squaredTop }}
          squaredContent={<SquaredModalPanel id="server-details" headerBackground={color} headerTextColor="white" title={server.host} onClose={() => setSquaredId(null)}>
            <div className={styles.serverSummary} data-server-summary>
              {[{ label: 'Uptime', value: server.uptimeHR || 'N/A' }, { label: 'Availability', value: entry ? `${(entry.availability * 100).toFixed(2)}%` : availabilityFailed || availability ? 'N/A' : <LoadingSpinner variant="small" /> },
                { label: 'Memory Usage', value: `${memPct.toFixed(1)}%` }, { label: 'Disk Usage', value: `${diskPct.toFixed(1)}%` }].map(({ label, value }) =>
                <div className={styles.summaryItem} key={label} data-summary-item={label}>
                  <div className={styles.summaryLabel}>{label}</div><div className={styles.summaryValue}>{value}</div>
                </div>)}
            </div>
            <ServerMetricsCharts host={server.host} />
          </SquaredModalPanel>} />;
      }} />
  </main>;
}
