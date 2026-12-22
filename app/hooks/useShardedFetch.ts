import { useCallback, useEffect, useRef, useState } from 'react';

export interface ShardState<T> {
  status: 'idle' | 'loading' | 'loaded' | 'error';
  data?: T;
  error?: string;
}

export interface UseShardedFetchOptions<T> {
  ids: readonly string[];
  fetcher: (id: string, signal: AbortSignal) => Promise<T>;
  staggerMs?: number;
  maxConcurrency?: number;
  enabled?: boolean;
}

export function useShardedFetch<T>({
  ids, fetcher, staggerMs = 0, maxConcurrency = 3, enabled = true,
}: UseShardedFetchOptions<T>): {
  states: Record<string, ShardState<T>>; retry: (id: string) => void;
} {
  const [states, setStates] = useState<Record<string, ShardState<T>>>({});
  const cacheRef = useRef(new Map<string, T>());
  const controllersRef = useRef(new Map<string, AbortController>());
  const queueRef = useRef<string[]>([]);
  const queuedSetRef = useRef(new Set<string>());
  const activeCountRef = useRef(0);
  const knownIdsRef = useRef(new Set<string>());
  const enabledRef = useRef(false);
  const scheduleRef = useRef<() => void>(() => {});
  const lastStartedRef = useRef<number | null>(null);
  const fetcherRef = useRef(fetcher);
  useEffect(() => { fetcherRef.current = fetcher; }, [fetcher]);
  const retryRef = useRef<(id: string) => void>(() => {});
  const idsKey = JSON.stringify(ids);

  useEffect(() => () => {
    scheduleRef.current = () => {};
    controllersRef.current.forEach((controller) => controller.abort());
    controllersRef.current.clear();
    activeCountRef.current = 0;
    queueRef.current = [];
    queuedSetRef.current.clear();
    knownIdsRef.current.clear();
    enabledRef.current = false;
  }, []);

  useEffect(() => {
    const currentIds: string[] = JSON.parse(idsKey);
    const allowed = new Set(currentIds);
    const controllers = controllersRef.current;
    const cache = cacheRef.current;
    controllers.forEach((controller, id) => {
      if (!allowed.has(id)) {
        controller.abort();
        controllers.delete(id);
        activeCountRef.current--;
      }
    });
    queueRef.current = queueRef.current.filter((id) => allowed.has(id));
    queuedSetRef.current = new Set(queueRef.current);
    if (enabled) {
      for (const id of allowed) {
        if ((!knownIdsRef.current.has(id) || !enabledRef.current) &&
            !cache.has(id) && !controllers.has(id) && !queuedSetRef.current.has(id)) {
          queueRef.current.push(id);
          queuedSetRef.current.add(id);
        }
      }
    }
    knownIdsRef.current = allowed;
    enabledRef.current = enabled;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let active = true;
    const limit = Math.max(1, Math.floor(maxConcurrency) || 1);

    setStates((previous) => Object.fromEntries(currentIds.map((id) => [
      id, cache.has(id) ? { status: 'loaded', data: cache.get(id) } :
        controllers.has(id) ? { status: 'loading' } :
          previous[id]?.status === 'error' && enabled ? previous[id] : { status: 'idle' },
    ])));

    const schedule = () => {
      if (!active || !enabled || timer || !queueRef.current.length || activeCountRef.current >= limit) return;
      const delay = lastStartedRef.current === null ? 0 :
        Math.max(0, lastStartedRef.current + Math.max(0, staggerMs) - Date.now());
      timer = setTimeout(() => {
        timer = undefined;
        if (!active || !enabled || !queueRef.current.length || activeCountRef.current >= limit) return;
        const id = queueRef.current.shift()!;
        queuedSetRef.current.delete(id);
        const controller = new AbortController();
        controllers.set(id, controller);
        activeCountRef.current++;
        lastStartedRef.current = Date.now();
        setStates((previous) => ({ ...previous, [id]: { status: 'loading' } }));
        Promise.resolve().then(() => {
          if (controller.signal.aborted) throw new Error('Aborted');
          return fetcherRef.current(id, controller.signal);
        }).then((data) => {
          if (controller.signal.aborted) return;
          cache.set(id, data);
          setStates((previous) => ({ ...previous, [id]: { status: 'loaded', data } }));
        }, (error: unknown) => {
          if (controller.signal.aborted) return;
          setStates((previous) => ({ ...previous, [id]: {
            status: 'error', error: error instanceof Error ? error.message : String(error),
          } }));
        }).finally(() => {
          if (controllers.get(id) === controller) {
            controllers.delete(id);
            activeCountRef.current--;
          }
          scheduleRef.current();
        });
        schedule();
      }, delay);
    };

    scheduleRef.current = schedule;
    retryRef.current = (id) => {
      if (!active || !enabled || !allowed.has(id) || controllers.has(id) || queuedSetRef.current.has(id)) return;
      cache.delete(id);
      setStates((previous) => ({ ...previous, [id]: { status: 'idle' } }));
      queueRef.current.push(id);
      queuedSetRef.current.add(id);
      schedule();
    };
    schedule();
    return () => {
      active = false;
      clearTimeout(timer);
      retryRef.current = () => {};
    };
  }, [idsKey, enabled, maxConcurrency, staggerMs]);

  const retry = useCallback((id: string) => retryRef.current(id), []);
  return { states, retry };
}
