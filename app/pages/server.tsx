import Head from 'next/head';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { HexGrid } from '@/components/hex/HexGrid';
import { HexTile } from '@/components/hex/HexTile';
import { RetryButton } from '@/components/ui/RetryButton';
import { SquaredModalPanel } from '@/components/hex/SquaredModalPanel';
import { ServerMetricsCharts } from '@/components/charts/ServerMetricsCharts';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import styles from '@/styles/Server.module.css';
import type { ServerAvailabilityMap, ServerLiveSummary, ServerStatus } from '@/types/server';
import { fetchApiData } from '@/lib/api-client';
import { HEX_GRID_PRESETS, MOBILE_MEDIA_QUERY } from '@/lib/ui-constants';

const STAGGER_MS = 100;

function percentage(value: number, maximum: number) {
  return maximum > 0 ? value / maximum * 100 : 0;
}

function measurePanel(isMobile: boolean) {
  const inset = isMobile ? 10 : 24;
  const gridTop = document.getElementById('server-grid')?.getBoundingClientRect().top ?? 0;
  const available = Math.max(320, window.innerHeight - 2 * inset);
  return {
    top: inset - gridTop,
    width: isMobile ? '100%' : Math.min(880, window.innerWidth - 2 * inset),
    height: isMobile ? available : Math.min(860, available),
  };
}

export default function ServerPage() {
  const [servers, setServers] = useState<ServerStatus[]>([]);
  const [availability, setAvailability] = useState<ServerAvailabilityMap | null>(null);
  const [availabilityFailed, setAvailabilityFailed] = useState(false);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [loadedCount, setLoadedCount] = useState(0);
  const [squaredId, setSquaredId] = useState<string | null>(null);
  const [dimensions, setDimensions] = useState<{ top: number; width: number | string; height: number }>({ top: 0, width: '100%', height: 600 });
  const measure = useCallback(() => {
    const next = measurePanel(window.matchMedia?.(MOBILE_MEDIA_QUERY).matches ?? false);
    setDimensions((previous) => previous.top === next.top && previous.width === next.width && previous.height === next.height ? previous : next);
  }, []);
  const items = useMemo(() => servers.map((server) => ({ id: server.host })), [servers]);
  const serverIndexByHost = useMemo(() => {
    const index = new Map<string, { server: ServerStatus; index: number }>();
    servers.forEach((server, position) => { if (!index.has(server.host)) index.set(server.host, { server, index: position }); });
    return index;
  }, [servers]);
  const handleClose = useCallback(() => setSquaredId(null), []);

  useEffect(() => {
    if (!squaredId) return;
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [squaredId, measure]);

  useEffect(() => {
    const controller = new AbortController();
    setError(false);
    fetchApiData<ServerLiveSummary>('/api/servers', controller.signal, 'Server list unavailable')
      .then((result) => result.servers)
      .then((data) => { if (!controller.signal.aborted) { setLoadedCount(0); setServers(data); } })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    const controller = new AbortController();
    fetchApiData<ServerAvailabilityMap>('/api/servers/availability', controller.signal, 'Availability unavailable')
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
    {error && <div id="server-load-error" role="alert" className={styles.error}>Server data unavailable. <RetryButton onClick={() => setAttempt((value) => value + 1)} /></div>}
    <HexGrid id="server-grid" desktopWidth={1000} settings={HEX_GRID_PRESETS.compact} className={styles.server}
      items={items} squaredId={squaredId}
      renderTile={({ id, slot, spawnPoint, spawnReady }) => {
        const { server, index } = serverIndexByHost.get(id)!;
        const color = server.status === 'running' ? 'green' : 'gray';
        const entry = availability?.[server.host];
        const memPct = percentage(server.mem, server.maxmem);
        const diskPct = percentage(server.disk, server.maxdisk);
        return <HexTile key={id} id={`server-${id}`} dataAttributes={{ 'data-server-name': server.host }} slot={slot} spawnPoint={spawnPoint} spawnReady={spawnReady}
          roundedRadius={5} title={server.host} backgroundColor={color} flipColor={color}
          extraClassName={server.status === 'running' ? styles.statusRunning : styles.statusStopped}
          loadState={index < loadedCount ? 'loaded' : 'loading'}
          backContent={<>Type: qemu<br />Name: {server.host}<br />Status: {server.status}<br />
            {entry && <>Availability: {(entry.availability * 100).toFixed(2)}%<br /></>}
            Uptime: {server.uptimeHR}<br />Mem Use: {memPct.toFixed(2)}%<br />Disk Use: {diskPct.toFixed(2)}%</>}
          onActivate={() => { measure(); setSquaredId(id); }} isSquared={squaredId === id} isInertBackground={Boolean(squaredId && squaredId !== id)} squaredMode="metric-morph"
          squaredBackgroundColor="transparent" squaredDimensions={dimensions}
          squaredContent={squaredId === id ? <SquaredModalPanel id="server-details" headerBackground={color} headerTextColor="white" title={server.host} onClose={handleClose}>
            <div className={styles.serverSummary} data-server-summary>
              {[{ label: 'Uptime', value: server.uptimeHR || 'N/A' }, { label: 'Availability', value: entry ? `${(entry.availability * 100).toFixed(2)}%` : availabilityFailed || availability ? 'N/A' : <LoadingSpinner variant="small" /> },
                { label: 'Memory Usage', value: `${memPct.toFixed(1)}%` }, { label: 'Disk Usage', value: `${diskPct.toFixed(1)}%` }].map(({ label, value }) =>
                <div className={styles.summaryItem} key={label} data-summary-item={label}>
                  <div className={styles.summaryLabel}>{label}</div><div className={styles.summaryValue}>{value}</div>
                </div>)}
            </div>
            <ServerMetricsCharts host={server.host} />
          </SquaredModalPanel> : undefined} />;
      }} />
  </main>;
}
