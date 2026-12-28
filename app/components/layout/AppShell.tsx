import { useEffect, useRef, useState, type ReactNode } from 'react';
import Router, { useRouter } from 'next/router';
import { flushSync } from 'react-dom';
import { ArrivalScrollContext } from '@/hooks/useArrivalScroll';
import { pageNameFromTitle } from '@/lib/page-title';
import { describePreviousPage, EMPTY_TRAIL, isAhead, isSamePage, realignPreviousPage, recordEntry, type PageTrail, type PreviousPage, type VisitedPage } from '@/lib/page-trail';
import { PAGE_TRANSITION_MS } from '@/lib/ui-constants';
import SiteHeader from './SiteHeader';

const COLOR_MATRIX = '1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 19 -9';
/** Direct visits to these pages keep the poster: the video is 19.8 MB and served without a CDN. */
const STILL_BACKGROUND_PATHNAMES = ['/programming/trace'];

/** The router gives each browser-history entry a key. Replacing an entry keeps it. */
function historyEntryKey(): string | undefined {
  return window.history.state?.key;
}

export interface AppShellProps {
  children: ReactNode;
  fontClassName?: string;
}

function AppShell({ children, fontClassName }: AppShellProps) {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const isStillPage = STILL_BACKGROUND_PATHNAMES.includes(router.pathname);
  const [openedOnStillPage] = useState(isStillPage);
  const [videoRequested, setVideoRequested] = useState(!isStillPage);
  const [transitionState, setTransitionState] = useState<'in' | 'out'>('in');
  const [displayedPathname, setDisplayedPathname] = useState(router.pathname);
  const latestChildren = useRef(children);
  const pathnameRef = useRef(router.pathname);
  const [outgoingChildren, setOutgoingChildren] = useState<ReactNode>(children);
  const scrollPositionsRef = useRef<Record<string, number>>({});
  const currentRouteRef = useRef(router.asPath);
  const isPopRef = useRef(false);
  const popRequestedRef = useRef(false);
  const trailRef = useRef<PageTrail>(EMPTY_TRAIL);
  const leavingRef = useRef<VisitedPage | null>(null);
  const [previousPage, setPreviousPage] = useState<PreviousPage | null>(null);
  const [arrivalScroll, setArrivalScroll] = useState(0);
  const startedAtRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const scrollFrameRef = useRef(0);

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
    const onPageShow = (event: PageTransitionEvent) => {
      // A full-page navigation may have replaced forward history while this page was cached.
      if (event.persisted) setPreviousPage((page) => isAhead(page) ? null : page);
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, []);

  useEffect(() => {
    if (!isStillPage) setVideoRequested(true);
  }, [isStillPage]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = true;
    if (openedOnStillPage) return;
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
  }, [openedOnStillPage]);

  useEffect(() => {
    // Running adds its tiles after the page appears, so aim again until the page is tall enough or the visitor scrolls.
    const scrollToPosition = (top: number) => {
      const deadline = performance.now() + PAGE_TRANSITION_MS;
      const aim = () => {
        window.scrollTo(0, top);
        setArrivalScroll((count) => count + 1);
        const reached = window.scrollY;
        if (reached >= top - 1 || performance.now() >= deadline) return;
        scrollFrameRef.current = requestAnimationFrame(() => { if (window.scrollY === reached) aim(); });
      };
      aim();
    };
    const beforePop = () => {
      popRequestedRef.current = true;
      return true;
    };
    const start = (url: string, { shallow }: { shallow: boolean }) => {
      isPopRef.current = popRequestedRef.current;
      popRequestedRef.current = false;
      cancelAnimationFrame(scrollFrameRef.current);
      // Back and Forward can report a shallow change even when the page differs.
      if (shallow && isSamePage(url, currentRouteRef.current)) {
        // Closing a project cancels a loading navigation, so no page is being left.
        leavingRef.current = null;
        return;
      }
      clearTimeout(timerRef.current);
      if (!isPopRef.current) trailRef.current = recordEntry(trailRef.current, historyEntryKey(), false);
      if (!leavingRef.current) {
        const { keys, index } = trailRef.current;
        leavingRef.current = { key: keys[index], url: currentRouteRef.current, label: pageNameFromTitle(document.title) };
        scrollPositionsRef.current[currentRouteRef.current] = window.scrollY;
        setOutgoingChildren(latestChildren.current);
      }
      startedAtRef.current = Date.now();
      setTransitionState('out');
    };
    const complete = (url: string, { shallow }: { shallow: boolean }) => {
      const staysOnPage = shallow && isSamePage(url, currentRouteRef.current);
      currentRouteRef.current = url;
      const restore = isPopRef.current;
      trailRef.current = recordEntry(trailRef.current, historyEntryKey(), restore);
      if (staysOnPage) {
        // The browser's history menu can jump between two entries of the same page.
        setPreviousPage((page) => realignPreviousPage(trailRef.current, page));
        return;
      }
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        const left = leavingRef.current;
        leavingRef.current = null;
        // Put the arriving page in place first. Until then the window can only scroll as far as the old page.
        flushSync(() => {
          // A redirect or a quick return ends on the entry being left, so the page before it is still the previous one.
          if (left && left.key !== historyEntryKey()) setPreviousPage(describePreviousPage(trailRef.current, left, url));
          else setPreviousPage((page) => realignPreviousPage(trailRef.current, page));
          setDisplayedPathname(pathnameRef.current);
          setTransitionState('in');
        });
        scrollToPosition(restore ? (scrollPositionsRef.current[url] ?? 0) : 0);
      }, Math.max(0, PAGE_TRANSITION_MS - (Date.now() - startedAtRef.current)));
    };
    // In-page links add a history entry too, but never emit routeChange events.
    const hashComplete = (url: string) => {
      currentRouteRef.current = url;
      trailRef.current = recordEntry(trailRef.current, historyEntryKey(), popRequestedRef.current);
      popRequestedRef.current = false;
      setPreviousPage((page) => realignPreviousPage(trailRef.current, page));
    };
    const error = (err: { cancelled?: boolean }) => {
      clearTimeout(timerRef.current);
      // A newer navigation cancelled this one, leaving the same page on screen.
      if (!err.cancelled) leavingRef.current = null;
      setTransitionState('in');
    };
    const previousScrollRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    Router.beforePopState(beforePop);
    Router.events.on('routeChangeStart', start);
    Router.events.on('routeChangeComplete', complete);
    Router.events.on('routeChangeError', error);
    Router.events.on('hashChangeComplete', hashComplete);
    return () => {
      clearTimeout(timerRef.current);
      cancelAnimationFrame(scrollFrameRef.current);
      Router.events.off('routeChangeStart', start);
      Router.events.off('routeChangeComplete', complete);
      Router.events.off('routeChangeError', error);
      Router.events.off('hashChangeComplete', hashComplete);
      Router.beforePopState(() => true);
      window.history.scrollRestoration = previousScrollRestoration;
    };
  }, []);

  return (
    <div id="app-shell" className={fontClassName}>
      <video id="bgvideo" ref={videoRef} poster="/assets/videos/BGVideo_2_poster.jpg" autoPlay muted loop playsInline style={{ opacity: openedOnStillPage ? 1 : 0 }}>
        {videoRequested && <source src="/assets/videos/BGVideo_2.mp4" type="video/mp4" />}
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
        <SiteHeader pathname={displayedPathname} previousPage={previousPage} isLeaving={transitionState === 'out'} />
        <ArrivalScrollContext value={arrivalScroll}>{transitionState === 'out' ? outgoingChildren : children}</ArrivalScrollContext>
      </div>
    </div>
  );
}

export default AppShell;
