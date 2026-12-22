import Head from 'next/head';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { HexGrid } from '@/components/hex/HexGrid';
import { HexTile } from '@/components/hex/HexTile';
import { getReadableTextColorForRgb, hexToRgbTuple } from '@/lib/hex-math';
import { RetryButton } from '@/components/ui/RetryButton';
import { ActivityDetailPanel } from '@/components/running/ActivityDetailPanel';
import { useShardedFetch } from '@/hooks/useShardedFetch';
import { fetchApiData } from '@/lib/api-client';
import { DEFAULT_ACTIVITY_PAGE_SIZE } from '@/lib/running/constants';
import { HEX_GRID_PRESETS, MOBILE_MEDIA_QUERY } from '@/lib/ui-constants';
import type { RunningActivityListResponse } from '@/types/api';
import type { HexGridLayoutInfo } from '@/types/hex';
import type { RunningActivityDetail } from '@/types/running';
import styles from '@/styles/Running.module.css';

const activityTypeMap: Record<string, string> = {
  run: '#FF5733', 'treadmill run': '#3357FF', 'treadmill-run': '#3357FF',
  walk: '#33FF57', bike: '#FF33A8', 'outdoor bike': '#FF33A8',
  'outdoor-bike': '#FF33A8', hike: '#A833FF', sport: '#FFA533',
};
async function fetchDetail(id: string, signal: AbortSignal): Promise<RunningActivityDetail> {
  return fetchApiData<RunningActivityDetail>(`/api/running/${encodeURIComponent(id)}`, signal, 'Unable to load activity details');
}

function measurePanel(isMobile: boolean) {
  const inset = isMobile ? 10 : 24;
  const gridTop = document.getElementById('running-grid')?.getBoundingClientRect().top ?? 0;
  const available = Math.max(320, window.innerHeight - 2 * inset);
  return { top: inset - gridTop, width: isMobile ? '100%' : Math.min(880, window.innerWidth - 2 * inset),
    height: isMobile ? available : Math.min(860, available) };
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
  const [dimensions, setDimensions] = useState<{ top: number; width: number | string; height: number }>({ top: 0, width: 880, height: 860 });
  const [detailAttempt, setDetailAttempt] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const gridWrapperRef = useRef<HTMLDivElement>(null);
  const lastUnpinnedTopRef = useRef<number | null>(null);
  const loadMoreController = useRef<AbortController | null>(null);
  const handleClose = useCallback(() => setSelectedId(null), []);
  const measure = useCallback(() => {
    const next = measurePanel(window.matchMedia?.(MOBILE_MEDIA_QUERY).matches ?? false);
    setDimensions((previous) => previous.top === next.top && previous.width === next.width && previous.height === next.height ? previous : next);
  }, []);
  const retryDetail = useCallback(() => {
    setDetailError(false); setSelectedDetail(null); setDetailAttempt((value) => value + 1);
  }, []);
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
    fetch(`/api/running?limit=${DEFAULT_ACTIVITY_PAGE_SIZE}`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error('Unable to load activities');
        return response.json() as Promise<RunningActivityListResponse>;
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

  useLayoutEffect(() => {
    if (!selectedId) return;
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [selectedId, topPinned, pinnedTop, measure]);

  useEffect(() => () => loadMoreController.current?.abort(), []);

  const selectedStatus = selectedId ? states[selectedId]?.status : undefined;
  useEffect(() => {
    if (!selectedId || selectedStatus === 'loaded' || selectedStatus === 'loading') return;
    const controller = new AbortController();
    fetchDetail(selectedId, controller.signal).then(setSelectedDetail).catch(() => {
      if (!controller.signal.aborted) setDetailError(true);
    });
    return () => controller.abort();
  }, [selectedId, selectedStatus, detailAttempt]);

  const onLayoutChange = useCallback((info: HexGridLayoutInfo) => setLayout((previous) =>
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
      const page: RunningActivityListResponse = await response.json();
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
    {loadError && <div id="running-load-error" role="alert">Unable to load activities. <RetryButton onClick={() => setAttempt((value) => value + 1)} /></div>}
    <div id="running-content" ref={gridWrapperRef} className={topPinned ? styles.topPinned : styles.content}
      style={topPinned && !layout.isMobile ? { paddingBottom: '100px', top: `${pinnedTop}px` } : undefined}>
      <HexGrid id="running-grid" desktopWidth={1000} settings={HEX_GRID_PRESETS.compact} className={styles.runningGrid}
        items={items} squaredId={selectedId} onLayoutChange={onLayoutChange}
        renderTile={({ id, slot, spawnPoint, spawnReady }) => {
          const activity = activityById.get(id)!;
          const color = activityTypeMap[activity.type.toLowerCase()] || activityTypeMap[activity.activityName.toLowerCase()] || '#CCCCCC';
          const headerTextColor = getReadableTextColorForRgb(hexToRgbTuple(color) ?? [204, 204, 204]);
          const detail = selectedId === id ? states[id]?.data || selectedDetail || activity : activity;
          const detailLoading = selectedId === id && !states[id]?.data && !selectedDetail && !detailError;
          return <HexTile key={id} id={`activity-${id}`} slot={slot} spawnPoint={spawnPoint} spawnReady={spawnReady}
            roundedRadius={5} backgroundColor={color} flipColor={color}
            loadState={states[id]?.status === 'loading' ? 'loading' : 'idle'}
            title={titles.get(id)}
            backContent={<>Time: {activity.time}<br />Date: {activity.date}<br />Distance: {activity.distance} mi<br />
              Duration: {activity.summary.durationFormatted}<br />Pace: {activity.paceFormatted} min/mi<br />Activity: {activity.activityName}</>}
            isSquared={selectedId === id} isInertBackground={Boolean(selectedId && selectedId !== id)} squaredMode="metric-morph" squaredBackgroundColor="transparent"
            squaredDimensions={dimensions}
            onActivate={() => { measure(); setSelectedDetail(null); setDetailError(false); setSelectedId(id); }}
            squaredContent={selectedId === id ? <ActivityDetailPanel detail={detail} detailLoading={detailLoading}
              detailError={detailError} color={color} headerTextColor={headerTextColor} onClose={handleClose} onRetryDetail={retryDetail} /> : undefined} />;
        }} />
      <div id="running-load-more" className={styles.loadMoreContainer}>
        <button id="load-more-btn" type="button" disabled={!hasMore || loadingMore} onClick={loadMore}>
          {loadingMore ? 'Loading...' : hasMore ? 'Load More Activities' : 'No more activities to load'}
        </button>
        {loadMoreError && <div id="running-load-more-error" role="alert" className={styles.errorMessage}>Unable to load more activities. Try again.</div>}
      </div>
    </div>
    <div id="running-cache-info" className={styles.cacheInfo}>
      {lastCacheDate ? `Activities last updated: ${new Date(lastCacheDate).toLocaleString()}` : 'Activities cache: Not available'}
    </div>
  </main>;
}
