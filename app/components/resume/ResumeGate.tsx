import { useCallback, useEffect, useRef, useState } from 'react';
import { RESUME_ACCESS } from '@/lib/resume-access';
import personalStyles from '@/styles/Resume.module.css';
import type { FullResume } from '@/types/resume';

const WIDGET_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const SCRIPT_TIMEOUT_MS = 10000;
const VERIFY_TIMEOUT_MS = 10000;
const COMPACT_MIN_WIDTH_PX = 300;
const LOADING_TEXT = 'Complete the check below.';
const VERIFYING_TEXT = 'Verifying…';
const DENIED_TEXT = "Verification didn't go through. Try again.";
const EXPIRED_TEXT = 'The check expired. Try again.';
const TIMED_OUT_TEXT = 'The check timed out. Try again.';

export type ResumeDocument = keyof typeof RESUME_ACCESS;

export interface GateClassNames {
  access: string;
  status: string;
  turnstileHost: string;
  accessButton: string;
}

const RESUME_CLASS_NAMES: GateClassNames = {
  access: personalStyles.access,
  status: personalStyles.status,
  turnstileHost: personalStyles.turnstileHost,
  accessButton: personalStyles.accessButton,
};

interface GateCopy {
  name: string;
  idleButton: string;
  unavailable: string;
  noscript: string;
}

interface GateIds {
  section: string;
  status: string;
  host: string;
  button: string;
}

const GATE_CONFIG: Record<ResumeDocument, { copy: GateCopy; ids: GateIds }> = {
  personal: {
    copy: {
      name: 'Full resume',
      idleButton: 'View full resume',
      unavailable: "The full resume isn't available right now.",
      noscript: "You'll need JavaScript turned on to view the full resume.",
    },
    ids: {
      section: 'resume-access',
      status: 'resume-access-status',
      host: 'resume-turnstile',
      button: 'resume-access-button',
    },
  },
  film: {
    copy: {
      name: 'Full film resume',
      idleButton: 'View full film resume',
      unavailable: "The full film resume isn't available right now.",
      noscript: "You'll need JavaScript turned on to view the full film resume.",
    },
    ids: {
      section: 'film-access',
      status: 'film-access-status',
      host: 'film-turnstile',
      button: 'film-access-button',
    },
  },
};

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

interface ResumeGateProps<T> {
  siteKey: string;
  document?: ResumeDocument;
  onUnlock: (details: T) => void;
  classNames?: GateClassNames;
}

export default function ResumeGate<T = FullResume>({
  siteKey,
  document: kind = 'personal',
  onUnlock,
  classNames = RESUME_CLASS_NAMES,
}: ResumeGateProps<T>) {
  const { endpoint, action } = RESUME_ACCESS[kind];
  const { copy, ids } = GATE_CONFIG[kind];
  const [notice, setNotice] = useState<Notice>(() => (siteKey
    ? { phase: 'idle', message: '' }
    : { phase: 'unavailable', message: copy.unavailable }));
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
      const result = await fetch(endpoint, {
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
      const body = result.ok ? (await result.json()) as { data?: T } | null : null;
      if (!mountedRef.current) return;
      if (!body?.data) {
        fail('unavailable', copy.unavailable);
        return;
      }
      onUnlock(body.data);
    } catch {
      fail('unavailable', copy.unavailable);
    } finally {
      window.clearTimeout(timer);
      abortRef.current = null;
      busyRef.current = false;
    }
  }, [announce, copy.unavailable, endpoint, fail, onUnlock]);

  const mountWidget = useCallback(() => {
    const host = hostRef.current;
    const turnstile = window.turnstile;
    if (!host || !turnstile) {
      fail('unavailable', copy.unavailable);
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
        action,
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
      fail('unavailable', copy.unavailable);
    }
  }, [action, copy.unavailable, fail, siteKey, verify]);

  useEffect(() => {
    if (attempt === 0) return undefined;
    let active = true;
    const load = loadWidgetScript();
    load.ready.then(
      () => {
        if (active) mountWidget();
      },
      () => {
        if (active) fail('unavailable', copy.unavailable);
      },
    );
    return () => {
      active = false;
      load.cancel();
    };
  }, [attempt, copy.unavailable, fail, mountWidget]);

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
      id={ids.section}
      className={classNames.access}
      aria-label={copy.name}
      data-state={phase}
    >
      <p id={ids.status} ref={statusRef} role="status" tabIndex={-1} className={classNames.status} hidden={!message}>{message}</p>
      {showHost && <div id={ids.host} ref={hostRef} className={classNames.turnstileHost} />}
      {showButton && (
        <button id={ids.button} className={classNames.accessButton} type="button" onClick={handleAction}>
          {phase === 'idle' ? copy.idleButton : 'Try again'}
        </button>
      )}
      <noscript>
        <style>{`#${ids.button} { display: none; }`}</style>
        <p className={classNames.status}>{copy.noscript}</p>
      </noscript>
    </section>
  );
}
