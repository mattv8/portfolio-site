import Head from 'next/head';
import { useRouter } from 'next/router';
import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { HexGrid } from '@/components/hex/HexGrid';
import { HexTile } from '@/components/hex/HexTile';
import { SquaredModalPanel } from '@/components/hex/SquaredModalPanel';
import { CaseStudy } from '@/components/programming/CaseStudy';
import { useArrivalScroll } from '@/hooks/useArrivalScroll';
import { getReadableTextColorForRgb, hexToRgbTuple } from '@/lib/hex-math';
import { hexButtonSelector, SCREENSHOT_THUMBNAIL_SELECTOR } from '@/lib/hex-dom';
import { findProject, PROJECTS } from '@/lib/projects';
import { pageTitle } from '@/lib/page-title';
import { HEX_GRID_PRESETS, MOBILE_MEDIA_QUERY, PROJECT_PANEL_TOP } from '@/lib/ui-constants';
import type { SquaredDimensions } from '@/types/hex';
import styles from '@/styles/Programming.module.css';

const settings = HEX_GRID_PRESETS.large;
const items = PROJECTS.map(({ slug }) => ({ id: slug }));

function measurePanel(isMobile: boolean) {
  const inset = isMobile ? 10 : 24;
  const gridTop = document.getElementById('programming-grid')!.getBoundingClientRect().top;
  // Viewport units need no measuring, so the panel stays right while a phone's address bar hides or shows.
  const available = `100dvh - ${PROJECT_PANEL_TOP} - ${inset}px`;
  return {
    top: `calc(${PROJECT_PANEL_TOP} - ${gridTop}px)`,
    width: isMobile ? '100%' : Math.min(1100, window.innerWidth - 2 * inset),
    height: isMobile ? `calc(${available})` : `min(760px, ${available})`,
  };
}

export default function ProgrammingPage() {
  const router = useRouter();
  const arrivalScroll = useArrivalScroll();
  const [anchorSlug, setAnchorSlug] = useState<string | null>(null);
  const [shownSlug, setShownSlug] = useState<string | null>(null);
  const [dimensions, setDimensions] = useState<SquaredDimensions>({ top: 0, width: '100%', height: 600 });
  const project = findProject(shownSlug);
  const index = PROJECTS.findIndex((item) => item.slug === shownSlug);
  const previous = PROJECTS[(index - 1 + PROJECTS.length) % PROJECTS.length];
  const next = PROJECTS[(index + 1) % PROJECTS.length];

  const measure = useCallback(() => setDimensions(measurePanel(window.matchMedia?.(MOBILE_MEDIA_QUERY).matches ?? false)), []);
  useEffect(() => {
    if (!router.isReady) return;
    const linked = findProject(router.query.project);
    setAnchorSlug((current) => linked ? current ?? linked.slug : null);
    setShownSlug(linked?.slug ?? null);
  }, [router.isReady, router.query.project]);
  // AppShell scrolls the window after this page has rendered, so arrivalScroll measures again.
  useLayoutEffect(() => {
    if (!shownSlug) return;
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [shownSlug, arrivalScroll, measure]);

  const syncUrl = useCallback((slug: string | null) => {
    void router.replace({ pathname: '/programming', query: slug ? { project: slug } : {} }, undefined, { shallow: true, scroll: false });
  }, [router]);
  const close = useCallback(() => {
    const focusSlug = shownSlug;
    setAnchorSlug(null); setShownSlug(null); syncUrl(null);
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(hexButtonSelector(`project-${focusSlug}`))?.focus());
  }, [shownSlug, syncUrl]);
  const navigate = useCallback((slug: string) => { setShownSlug(slug); syncUrl(slug); }, [syncUrl]);
  useEffect(() => {
    if (!project) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.target instanceof Element && event.target.closest(SCREENSHOT_THUMBNAIL_SELECTOR)) return;
      if (event.key === 'ArrowLeft') { event.preventDefault(); navigate(previous.slug); }
      if (event.key === 'ArrowRight') { event.preventDefault(); navigate(next.slug); }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [project, previous, next, navigate]);

  return <main id="programming-page" className={styles.programmingRoot}>
    <Head><title>{pageTitle(project?.name ?? 'Software projects')}</title></Head>
    <header id="programming-header" className={styles.header}>
      <h1>Software projects</h1>
      <nav id="programming-profiles-nav" aria-label="Code profiles"><a href="https://github.com/mattv8" target="_blank" rel="noopener noreferrer">GitHub</a><a href="https://git.visnovsky.us/Matt" target="_blank" rel="noopener noreferrer">GitLab</a></nav>
    </header>
    <HexGrid id="programming-grid" className={styles.grid} desktopWidth={924} settings={settings} items={items} squaredId={anchorSlug}
      renderTile={({ id, slot, spawnPoint, spawnReady }) => {
        const tile = findProject(id)!;
        return <HexTile key={id} id={`project-${id}`} slot={slot} spawnPoint={spawnPoint} spawnReady={spawnReady}
          roundedRadius={10} title={tile.name} backContent={tile.tagline} backgroundImage={tile.tileImage}
          flipColor={tile.accent} buttonTitle={`${tile.name}: ${tile.tagline}`} isSquared={anchorSlug === id}
          isInertBackground={Boolean(anchorSlug && anchorSlug !== id)} squaredMode="metric-morph" squaredBackgroundColor="#ffffff"
          squaredDimensions={dimensions} onActivate={() => { setAnchorSlug(id); setShownSlug(id); syncUrl(id); }}
          squaredContent={project && anchorSlug === id ? <SquaredModalPanel id="project-details" title={project.name} headerBackground={project.accent}
            headerTextColor={getReadableTextColorForRgb(hexToRgbTuple(project.accent) ?? [255, 255, 255])} onClose={close}>
            <CaseStudy project={project} previous={previous} next={next} onNavigate={navigate} />
          </SquaredModalPanel> : undefined} />;
      }} />
    <nav id="programming-experiments" className={styles.experiments} aria-label="Experiments">
      <span>Experiments:</span> <a href="/pub/chrome-sign-builder.html">Chrome Sign Builder</a> <a href="/pub/prng-tests.html">Random number tests</a>
    </nav>
  </main>;
}
