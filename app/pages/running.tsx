import Head from 'next/head';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { HexGrid } from '@/components/hex/HexGrid';
import { HexTile } from '@/components/hex/HexTile';
import { RotateCcw } from 'lucide-react';
import { getReadableTextColorForRgb, hexToRgbTuple } from '@/lib/hex-math';
import { SquaredModalPanel } from '@/components/hex/SquaredModalPanel';
import { RunningTelemetryCharts } from '@/components/charts/RunningTelemetryCharts';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { useShardedFetch } from '@/hooks/useShardedFetch';
import type { RunningActivityDetail } from '@/types/running';
import styles from '@/styles/Running.module.css';

const activityTypeMap: Record<string, string> = {
  run: '#FF5733', 'treadmill run': '#3357FF', 'treadmill-run': '#3357FF',
  walk: '#33FF57', bike: '#FF33A8', 'outdoor bike': '#FF33A8',
  'outdoor-bike': '#FF33A8', hike: '#A833FF', sport: '#FFA533',
};
const settings = { hexWidth: 200, radius: 5, margin: 10 };
const INITIAL_ACTIVITIES_LIMIT = 18;

interface ActivityResponse {
  data: RunningActivityDetail[];
  nextCursor: string | null;
  hasMore: boolean;
  lastCacheDate: string | null;
}

async function fetchDetail(id: string, signal: AbortSignal): Promise<RunningActivityDetail> {
  const response = await fetch(`/api/running/${encodeURIComponent(id)}`, { signal });
  if (!response.ok) throw new Error('Unable to load activity details');
  const payload: { success: boolean; data: RunningActivityDetail } = await response.json();
  if (!payload.success) throw new Error('Unable to load activity details');
  return payload.data;
}

export default function RunningPage() {
  const [activities, setActivities] = useState<RunningActivityDetail[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [lastCacheDate, setLastCacheDate] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<RunningActivityDetail | null>(null);
  const [detailError, setDetailError] = useState(false);
  const [layout, setLayout] = useState({ maxCols: 6, containerHeight: 0, isMobile: false });
  const [topPinned, setTopPinned] = useState(false);
  const [pinnedTop, setPinnedTop] = useState(0);
  const [squaredTop, setSquaredTop] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const gridWrapperRef = useRef<HTMLDivElement>(null);
  const lastUnpinnedTopRef = useRef<number | null>(null);
  const loadMoreController = useRef<AbortController | null>(null);
  const activityById = useMemo(() => new Map(activities.map((item) => [item.id, item])), [activities]);
  const items = useMemo(() => activities.map(({ id }) => ({ id })), [activities]);
  const titles = useMemo(() => new Map(activities.map((activity) =>
    [activity.id, <>{activity.activityName}<br />{activity.date}</>])), [activities]);
  const { states } = useShardedFetch({
    ids: activities.map((activity) => activity.id), fetcher: fetchDetail,
    staggerMs: 80, maxConcurrency: 3, enabled: activities.length > 0,
  });

  useEffect(() => {
    const controller = new AbortController();
    setLoadError(false);
    fetch(`/api/running?limit=${INITIAL_ACTIVITIES_LIMIT}`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error('Unable to load activities');
        return response.json() as Promise<ActivityResponse>;
      })
      .then((page) => {
        if (controller.signal.aborted) return;
        setActivities(page.data);
        setNextCursor(page.nextCursor);
        setHasMore(page.hasMore);
        setLastCacheDate(page.lastCacheDate);
      }).catch(() => { if (!controller.signal.aborted) setLoadError(true); });
    return () => controller.abort();
  }, [attempt]);

  useLayoutEffect(() => {
    const update = () => {
      if (layout.isMobile) {
        lastUnpinnedTopRef.current = null;
        setTopPinned(false);
        return;
      }
      const shouldPin = layout.containerHeight > window.innerHeight * 0.9;
      if (!shouldPin && !topPinned && gridWrapperRef.current && layout.containerHeight > 0) {
        lastUnpinnedTopRef.current = Math.max(0, gridWrapperRef.current.getBoundingClientRect().top + window.scrollY);
      }
      if (shouldPin && !topPinned && gridWrapperRef.current) {
        setPinnedTop(lastUnpinnedTopRef.current ?? Math.max(0, gridWrapperRef.current.getBoundingClientRect().top + window.scrollY));
      }
      setTopPinned(shouldPin);
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [layout.containerHeight, layout.isMobile, topPinned]);

  useEffect(() => () => loadMoreController.current?.abort(), []);

  const selectedStatus = selectedId ? states[selectedId]?.status : undefined;
  useEffect(() => {
    if (!selectedId || selectedStatus === 'loaded' || selectedStatus === 'loading') return;
    const controller = new AbortController();
    fetchDetail(selectedId, controller.signal).then(setSelectedDetail).catch(() => {
      if (!controller.signal.aborted) setDetailError(true);
    });
    return () => controller.abort();
  }, [selectedId, selectedStatus]);

  const onLayoutChange = useCallback((info: typeof layout) => setLayout((previous) =>
    previous.maxCols === info.maxCols && previous.containerHeight === info.containerHeight && previous.isMobile === info.isMobile
      ? previous : info), []);

  async function loadMore() {
    if (!nextCursor || loadingMore) return;
    const controller = new AbortController();
    loadMoreController.current = controller;
    setLoadingMore(true);
    setLoadMoreError(false);
    try {
      const response = await fetch(`/api/running?limit=${layout.maxCols}&cursor=${encodeURIComponent(nextCursor)}`, { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (response.status === 400) {
        // The cursor was invalidated by an archive replacement: drop it and restart from page 1.
        setNextCursor(null);
        setAttempt((value) => value + 1);
        return;
      }
      if (!response.ok) throw new Error('Unable to load activities');
      const page: ActivityResponse = await response.json();
      if (controller.signal.aborted) return;
      setActivities((existing) => {
        const ids = new Set(existing.map((activity) => activity.id));
        return [...existing, ...page.data.filter((activity) => {
          if (ids.has(activity.id)) return false;
          ids.add(activity.id);
          return true;
        })];
      });
      setNextCursor(page.nextCursor);
      setHasMore(page.hasMore);
      setLastCacheDate(page.lastCacheDate);
    } catch {
      // Keep the cursor and existing tiles so the user can retry.
      if (!controller.signal.aborted) setLoadMoreError(true);
    } finally {
      if (!controller.signal.aborted) setLoadingMore(false);
      if (loadMoreController.current === controller) loadMoreController.current = null;
    }
  }

  return <main id="running-page" className={styles.runningRoot}>
    <Head><title>Portfolio | Portal</title></Head>
    {loadError && <div role="alert">Unable to load activities. <button type="button" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }} onClick={() => setAttempt((value) => value + 1)}><RotateCcw size={14} strokeWidth={2.25} aria-hidden="true" />Retry</button></div>}
    <div id="running-content" ref={gridWrapperRef} className={topPinned ? styles.topPinned : styles.content}
      style={topPinned && !layout.isMobile ? { paddingBottom: '100px', top: `${pinnedTop}px` } : undefined}>
      <HexGrid id="running-grid" desktopWidth={1000} settings={settings} className={styles.runningGrid}
        items={items} squaredId={selectedId} onLayoutChange={onLayoutChange}
        renderTile={({ id, slot, spawnPoint, spawnReady, isMobile }) => {
          const activity = activityById.get(id)!;
          const color = activityTypeMap[activity.type.toLowerCase()] || activityTypeMap[activity.activityName.toLowerCase()] || '#CCCCCC';
          const headerTextColor = getReadableTextColorForRgb(hexToRgbTuple(color) ?? [204, 204, 204]);
          const detail = selectedId === id ? states[id]?.data || selectedDetail || activity : activity;
          const detailLoading = selectedId === id && !states[id]?.data && !selectedDetail && !detailError;
          const hasChartData = detail.chartData && [detail.chartData.heartRate, detail.chartData.spo2, detail.chartData.temperature]
            .some((values) => values.some((value) => value !== null));
          return <HexTile key={id} id={`activity-${id}`} slot={slot} spawnPoint={spawnPoint} spawnReady={spawnReady}
            roundedRadius={5} backgroundColor={color} flipColor={color} wrapBackText={false}
            loadState={states[id]?.status === 'loading' ? 'loading' : 'idle'}
            title={titles.get(id)}
            backContent={<span>Time: {activity.time}<br />Date: {activity.date}<br />Distance: {activity.distance} mi<br />
              Duration: {activity.summary.durationFormatted}<br />Pace: {activity.paceFormatted} min/mi<br />Activity: {activity.activityName}</span>}
            isSquared={selectedId === id} isInertBackground={Boolean(selectedId && selectedId !== id)} squaredMode="metric-morph" squaredBackgroundColor="#ffffff"
            squaredDimensions={{ width: isMobile ? '100%' : '80%', height: isMobile ? '98vh' : layout.containerHeight, top: squaredTop }}
            onActivate={() => { setSquaredTop(window.innerHeight <= layout.containerHeight || isMobile ? window.scrollY : 0); setSelectedDetail(null); setDetailError(false); setSelectedId(id); }}
            squaredContent={<SquaredModalPanel id="activity-details" title={`${detail.type} on ${detail.date}`}
              headerBackground={color} headerTextColor={headerTextColor} onClose={() => setSelectedId(null)}>
              <div className={styles.activitySummary}>
                {[['Distance', `${detail.summary.distanceMiles} mi`], ['Duration', detail.summary.durationFormatted],
                  ['Pace', `${detail.summary.paceFormatted} min/mi`], ['Calories', detail.calories]].map(([label, value]) =>
                  <div className={styles.summaryItem} key={label} data-summary-card={String(label).toLowerCase()}><div className={styles.summaryLabel}>{label}</div>
                    <div className={styles.summaryValue}>{value}</div></div>)}
              </div>
              {detailLoading ? <LoadingSpinner variant="small" label="Loading detailed charts..." /> :
                detailError ? <div className={styles.errorMessage}>Failed to load activity data. Please check your connection.</div> :
                  hasChartData && detail.chartData ? <RunningTelemetryCharts chartData={detail.chartData} /> :
                    <div className={styles.noDataMessage}>No detailed metrics available for this activity.</div>}
            </SquaredModalPanel>} />;
        }} />
      <div id="running-load-more" className={styles.loadMoreContainer}>
        <button id="load-more-btn" type="button" disabled={!hasMore || loadingMore} onClick={loadMore}>
          {loadingMore ? 'Loading...' : hasMore ? 'Load More Activities' : 'No more activities to load'}
        </button>
        {loadMoreError && <div role="alert" className={styles.errorMessage}>Unable to load more activities. Try again.</div>}
      </div>
    </div>
    <div id="running-cache-info" className={styles.cacheInfo}>
      {lastCacheDate ? `Activities last updated: ${new Date(lastCacheDate).toLocaleString()}` : 'Activities cache: Not available'}
    </div>
  </main>;
}
