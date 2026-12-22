import { useEffect, useRef, useState, type ReactNode } from 'react';
import Router, { useRouter } from 'next/router';
import { PAGE_TRANSITION_MS } from '@/lib/ui-constants';
import HomeHexBadge from './HomeHexBadge';

const COLOR_MATRIX = '1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 19 -9';

export interface AppShellProps {
  children: ReactNode;
  fontClassName?: string;
}

function AppShell({ children, fontClassName }: AppShellProps) {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [transitionState, setTransitionState] = useState<'in' | 'out'>('in');
  const [displayedPathname, setDisplayedPathname] = useState(router.pathname);
  const latestChildren = useRef(children);
  const pathnameRef = useRef(router.pathname);
  const [outgoingChildren, setOutgoingChildren] = useState<ReactNode>(children);
  const scrollPositionsRef = useRef<Record<string, number>>({});
  const currentRouteRef = useRef(router.asPath);
  const isPopRef = useRef(false);
  const startedAtRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    pathnameRef.current = router.pathname;
  }, [router.pathname]);

  useEffect(() => {
    latestChildren.current = children;
  }, [children]);

  useEffect(() => {
    if (transitionState === 'in') setDisplayedPathname(router.pathname);
  }, [router.pathname, transitionState]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = true;
    const navigation = performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined;
    if (navigation?.type === 'back_forward') {
      video.style.opacity = '1';
      return;
    }

    let fadeTimer: ReturnType<typeof setInterval> | undefined;
    let started = false;
    let opacity = 0.1;
    const startFade = () => {
      if (started) return;
      started = true;
      clearInterval(readyTimer);
      video.style.opacity = String(opacity);
      fadeTimer = setInterval(() => {
        opacity = Math.min(1, opacity * 1.1);
        video.style.opacity = String(opacity);
        if (opacity >= 1) clearInterval(fadeTimer);
      }, 20);
    };
    const checkReady = () => { if (video.readyState >= 4) startFade(); };
    const readyTimer = setInterval(checkReady, 100);
    checkReady();
    return () => {
      clearInterval(readyTimer);
      clearInterval(fadeTimer);
    };
  }, []);

  useEffect(() => {
    const beforePop = () => {
      isPopRef.current = true;
      return true;
    };
    const start = (_url: string, { shallow }: { shallow: boolean }) => {
      if (shallow) return;
      clearTimeout(timerRef.current);
      scrollPositionsRef.current[currentRouteRef.current] = window.scrollY;
      startedAtRef.current = Date.now();
      setOutgoingChildren(latestChildren.current);
      setTransitionState('out');
    };
    const complete = (url: string, { shallow }: { shallow: boolean }) => {
      if (shallow) {
        currentRouteRef.current = url;
        isPopRef.current = false;
        return;
      }
      const restore = isPopRef.current;
      isPopRef.current = false;
      currentRouteRef.current = url;
      timerRef.current = setTimeout(() => {
        setDisplayedPathname(pathnameRef.current);
        setTransitionState('in');
        window.scrollTo(0, restore ? (scrollPositionsRef.current[url] ?? 0) : 0);
      }, Math.max(0, PAGE_TRANSITION_MS - (Date.now() - startedAtRef.current)));
    };
    const error = () => {
      clearTimeout(timerRef.current);
      isPopRef.current = false;
      setTransitionState('in');
    };
    const previousScrollRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    Router.beforePopState(beforePop);
    Router.events.on('routeChangeStart', start);
    Router.events.on('routeChangeComplete', complete);
    Router.events.on('routeChangeError', error);
    return () => {
      clearTimeout(timerRef.current);
      Router.events.off('routeChangeStart', start);
      Router.events.off('routeChangeComplete', complete);
      Router.events.off('routeChangeError', error);
      Router.beforePopState(() => true);
      window.history.scrollRestoration = previousScrollRestoration;
    };
  }, []);

  return (
    <div id="app-shell" className={fontClassName}>
      <video id="bgvideo" ref={videoRef} poster="/assets/videos/BGVideo_2_poster.jpg" autoPlay muted loop playsInline style={{ opacity: 0 }}>
        <source src="/assets/videos/BGVideo_2.mp4" type="video/mp4" />
      </video>
      <svg id="hex-filter-defs" width="0" height="0" aria-hidden="true" style={{ position: 'absolute', visibility: 'hidden' }}>
        <defs>
          {[10, 5].map((radius) => (
            <filter id={`rounded-edges-${radius}`} key={radius} x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur in="SourceGraphic" stdDeviation={radius} result="blur" />
              <feColorMatrix in="blur" mode="matrix" values={COLOR_MATRIX} result="rounded" />
              <feComposite in="SourceGraphic" in2="rounded" operator="atop" />
            </filter>
          ))}
          <filter id="outline" x="-25%" y="-25%" width="150%" height="150%">
            <feMorphology in="SourceAlpha" operator="dilate" radius="2" result="expanded" />
            <feFlood floodColor="black" floodOpacity="1" result="color" />
            <feComposite in="color" in2="expanded" operator="in" result="stroke" />
            <feMerge><feMergeNode in="stroke" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
        </defs>
      </svg>
      <div id="page-content" data-transition-state={transitionState} style={{ opacity: transitionState === 'out' ? 0 : 1, transition: `opacity ${PAGE_TRANSITION_MS}ms ease` }}>
          {displayedPathname !== '/' && <HomeHexBadge pathname={displayedPathname} />}
        {transitionState === 'out' ? outgoingChildren : children}
      </div>
    </div>
  );
}

export default AppShell;
