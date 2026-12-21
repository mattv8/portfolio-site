import { useCallback, useEffect, useRef, useState } from 'react';
import styles from '@/styles/Resume.module.css';
import type { FullResume } from '@/types/resume';

const WIDGET_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const SCRIPT_TIMEOUT_MS = 10000;
const VERIFY_TIMEOUT_MS = 10000;
const VERIFY_ENDPOINT = '/api/resume';
const COMPACT_MIN_WIDTH_PX = 300;
const LOADING_TEXT = 'Complete the check below.';
const VERIFYING_TEXT = 'Verifying…';
const DENIED_TEXT = "Verification didn't go through. Try again.";
const EXPIRED_TEXT = 'The check expired. Try again.';
const TIMED_OUT_TEXT = 'The check timed out. Try again.';
const UNAVAILABLE_TEXT = "The full résumé isn't available right now. The summary and links above still work.";
const NOSCRIPT_TEXT = 'The full résumé needs JavaScript for an automated check. The summary and links above still work.';

type Phase = 'idle' | 'loading' | 'verifying' | 'denied' | 'unavailable';
interface Notice { phase: Phase; message: string }

export interface TurnstileOptions {
  sitekey: string;
  action: string;
  theme: 'light';
  appearance: 'always';
  size: 'flexible' | 'compact';
  retry: 'never';
  'refresh-expired': 'never';
  'refresh-timeout': 'never';
  callback: (token: string) => void;
  'error-callback': () => void;
  'expired-callback': () => void;
  'timeout-callback': () => void;
}

interface TurnstileApi {
  render(container: HTMLElement, options: TurnstileOptions): string;
  remove(widgetId: string): void;
}

declare global {
  interface Window { turnstile?: TurnstileApi }
}

interface WidgetScriptLoad {
  ready: Promise<void>;
  cancel: () => void;
}

/**
 * Loads the Turnstile API with a plain script element so a failed download can be retried with a new request.
 * next/script caches the failed src, so a retry would never fetch again.
 */
function loadWidgetScript(): WidgetScriptLoad {
  if (window.turnstile) return { ready: Promise.resolve(), cancel: () => undefined };
  const element = document.createElement('script');
  element.src = WIDGET_SRC;
  element.async = true;
  let stop = () => undefined;
  const ready = new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => fail(new Error('Turnstile script timed out')), SCRIPT_TIMEOUT_MS);
    const onLoad = () => (window.turnstile ? finish(resolve) : fail(new Error('Turnstile script did not define turnstile')));
    const onError = () => fail(new Error('Turnstile script failed to load'));
    function detach() {
      window.clearTimeout(timer);
      element.removeEventListener('load', onLoad);
      element.removeEventListener('error', onError);
      stop = () => undefined;
    }
    function finish(settle: () => void) {
      detach();
      settle();
    }
    function fail(error: Error) {
      detach();
      element.remove();
      reject(error);
    }
    stop = () => {
      detach();
      element.remove();
      reject(new Error('Turnstile script load cancelled'));
    };
    element.addEventListener('load', onLoad);
    element.addEventListener('error', onError);
    document.head.append(element);
  });
  return { ready, cancel: () => stop() };
}

interface ResumeGateProps {
  siteKey: string;
  onUnlock: (details: FullResume) => void;
}

export default function ResumeGate({ siteKey, onUnlock }: ResumeGateProps) {
  const [notice, setNotice] = useState<Notice>(() => (siteKey
    ? { phase: 'idle', message: '' }
    : { phase: 'unavailable', message: UNAVAILABLE_TEXT }));
  const [attempt, setAttempt] = useState(0);
  const hostRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const focusPendingRef = useRef(false);
  const widgetIdRef = useRef<string | null>(null);
  const widgetGenerationRef = useRef(0);
  const busyRef = useRef(false);
  const mountedRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  const announce = useCallback((phase: Phase, message: string) => {
    focusPendingRef.current = phase === 'loading' || phase === 'denied' || phase === 'unavailable';
    setNotice({ phase, message });
  }, []);

  useEffect(() => {
    if (!focusPendingRef.current) return;
    focusPendingRef.current = false;
    statusRef.current?.focus();
  }, [notice]);

  const removeWidget = useCallback(() => {
    widgetGenerationRef.current += 1;
    const widgetId = widgetIdRef.current;
    widgetIdRef.current = null;
    if (widgetId !== null) window.turnstile?.remove(widgetId);
  }, []);

  const fail = useCallback((phase: 'denied' | 'unavailable', message: string) => {
    if (!mountedRef.current) return;
    removeWidget();
    announce(phase, message);
  }, [announce, removeWidget]);

  const verify = useCallback(async (token: string) => {
    busyRef.current = true;
    announce('verifying', VERIFYING_TEXT);
    const controller = new AbortController();
    abortRef.current = controller;
    const timer = window.setTimeout(() => controller.abort(), VERIFY_TIMEOUT_MS);
    try {
      const result = await fetch(VERIFY_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token }),
        cache: 'no-store',
        credentials: 'same-origin',
        signal: controller.signal,
      });
      if (!mountedRef.current) return;
      if (result.status === 400 || result.status === 403) {
        fail('denied', DENIED_TEXT);
        return;
      }
      const body = result.ok ? (await result.json()) as { data?: FullResume } | null : null;
      if (!mountedRef.current) return;
      if (!body?.data) {
        fail('unavailable', UNAVAILABLE_TEXT);
        return;
      }
      onUnlock(body.data);
    } catch {
      fail('unavailable', UNAVAILABLE_TEXT);
    } finally {
      window.clearTimeout(timer);
      abortRef.current = null;
      busyRef.current = false;
    }
  }, [announce, fail, onUnlock]);

  const mountWidget = useCallback(() => {
    const host = hostRef.current;
    const turnstile = window.turnstile;
    if (!host || !turnstile) {
      fail('unavailable', UNAVAILABLE_TEXT);
      return;
    }
    widgetGenerationRef.current += 1;
    const generation = widgetGenerationRef.current;
    const isCurrent = () => mountedRef.current && widgetGenerationRef.current === generation;
    const acceptsWidgetEvent = () => isCurrent() && !busyRef.current;
    const size = host.clientWidth >= COMPACT_MIN_WIDTH_PX ? 'flexible' : 'compact';
    host.dataset.size = size;
    try {
      widgetIdRef.current = turnstile.render(host, {
        sitekey: siteKey,
        action: 'view_resume',
        theme: 'light',
        appearance: 'always',
        size,
        retry: 'never',
        'refresh-expired': 'never',
        'refresh-timeout': 'never',
        callback: (token) => {
          if (acceptsWidgetEvent()) void verify(token);
        },
        'error-callback': () => {
          if (acceptsWidgetEvent()) fail('denied', DENIED_TEXT);
        },
        'expired-callback': () => {
          if (acceptsWidgetEvent()) fail('denied', EXPIRED_TEXT);
        },
        'timeout-callback': () => {
          if (acceptsWidgetEvent()) fail('denied', TIMED_OUT_TEXT);
        },
      });
    } catch {
      fail('unavailable', UNAVAILABLE_TEXT);
    }
  }, [fail, siteKey, verify]);

  useEffect(() => {
    if (attempt === 0) return undefined;
    let active = true;
    const load = loadWidgetScript();
    load.ready.then(
      () => {
        if (active) mountWidget();
      },
      () => {
        if (active) fail('unavailable', UNAVAILABLE_TEXT);
      },
    );
    return () => {
      active = false;
      load.cancel();
    };
  }, [attempt, fail, mountWidget]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
      removeWidget();
    };
  }, [removeWidget]);

  const handleAction = useCallback(() => {
    announce('loading', LOADING_TEXT);
    setAttempt((value) => value + 1);
  }, [announce]);

  const { phase, message } = notice;
  const showHost = phase === 'loading' || phase === 'verifying';
  const showButton = phase === 'idle' || phase === 'denied' || (phase === 'unavailable' && Boolean(siteKey));

  return (
    <section
      id="resume-access"
      className={styles.access}
      aria-labelledby="access-heading"
      data-state={phase}
    >
      <h2 id="access-heading" className={styles.sectionHeading}>Full résumé</h2>
      <p>Experience, skills, education and projects open after a quick automated check. No sign-in needed.</p>
      <p id="resume-access-status" ref={statusRef} role="status" tabIndex={-1} className={styles.status}>{message}</p>
      {showHost && <div id="resume-turnstile" ref={hostRef} className={styles.turnstileHost} />}
      {showButton && (
        <button id="resume-access-button" className={styles.accessButton} type="button" onClick={handleAction}>
          {phase === 'idle' ? 'View full résumé' : 'Try again'}
        </button>
      )}
      <noscript>
        <style>{'#resume-access-button { display: none; }'}</style>
        <p className={styles.status}>{NOSCRIPT_TEXT}</p>
      </noscript>
    </section>
  );
}
