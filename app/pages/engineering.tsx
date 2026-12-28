import Head from 'next/head';
import { useRouter } from 'next/router';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { HexGrid } from '@/components/hex/HexGrid';
import { HexTile } from '@/components/hex/HexTile';
import { SquaredModalPanel } from '@/components/hex/SquaredModalPanel';
import { ProjectGallery } from '@/components/engineering/ProjectGallery';
import { useArrivalScroll } from '@/hooks/useArrivalScroll';
import { projects } from '@/lib/engineering/projects';
import { getReadableTextColorForRgb, hexToRgbTuple } from '@/lib/hex-math';
import { hexButtonSelector } from '@/lib/hex-dom';
import { pageTitle } from '@/lib/page-title';
import { PROJECT_PANEL_TOP } from '@/lib/ui-constants';
import styles from '@/styles/Engineering.module.css';

const settings = { hexWidth: 230, margin: 10 };
const colors = ['#176b69', '#304c73', '#7a3a45', '#623e68', '#4a5560', '#87502e', '#506633'];
const items = projects.map(({ slug }) => ({ id: slug }));

export default function EngineeringPage() {
  const router = useRouter();
  const arrivalScroll = useArrivalScroll();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [gridTop, setGridTop] = useState(0);
  const gridRef = useRef<HTMLDivElement>(null);
  const redirectedPage = useRef<string | null>(null);
  const selected = projects.find((project) => project.slug === selectedId);

  useEffect(() => {
    if (!router.isReady) return;
    const linked = projects.find((project) => project.slug === router.query.project);
    if (linked?.page) {
      setSelectedId(null);
      // While this page fades out, the router already holds the next page's address.
      if (router.pathname === '/engineering' && redirectedPage.current !== linked.page) {
        redirectedPage.current = linked.page;
        void router.replace(linked.page);
      }
      return;
    }
    redirectedPage.current = null;
    setSelectedId(linked?.slug ?? null);
  }, [router, router.isReady, router.query.project]);
  // AppShell scrolls the window after this page has rendered, so arrivalScroll measures again.
  useLayoutEffect(() => {
    if (!selectedId) return;
    const measure = () => setGridTop(gridRef.current?.getBoundingClientRect().top ?? 0);
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [selectedId, arrivalScroll]);
  const syncUrl = useCallback((slug: string | null) => {
    void router.replace({ pathname: '/engineering', query: slug ? { project: slug } : {} }, undefined, { shallow: true, scroll: false });
  }, [router]);
  const close = useCallback(() => {
    setSelectedId(null);
    syncUrl(null);
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(hexButtonSelector(`project-${selectedId}`))?.focus());
  }, [selectedId, syncUrl]);

  return <main id="engineering-page" className={styles.engineeringRoot}>
    <Head><title>{pageTitle(selected?.title ?? 'Engineering projects')}</title></Head>
    <div id="engineering-content" className={styles.content}>
      <header id="engineering-intro" className={styles.intro}>
        <h1>Engineering projects</h1>
        <p>Medical instruments, machine vision and custom hardware</p>
      </header>
      <div id="engineering-grid-wrapper" ref={gridRef} className={styles.gridWrapper}>
        <HexGrid id="engineering-grid" desktopWidth={778} settings={settings} className={styles.grid}
          items={items} squaredId={selectedId}
          renderTile={({ id, slot, spawnPoint, spawnReady, isMobile }) => {
            const index = projects.findIndex((project) => project.slug === id);
            const project = projects[index];
            const color = colors[index % colors.length];
            const textColor = getReadableTextColorForRgb(hexToRgbTuple(color) ?? [0, 0, 0]);
            return <HexTile key={id} id={`project-${id}`} slot={slot} spawnPoint={spawnPoint} spawnReady={spawnReady}
              roundedRadius={5} title={project.title} backContent={project.summary}
              backgroundImage={project.images[0]?.src} backgroundColor={color} flipColor={color}
              href={project.page} linkLabel={project.page ? `${project.title}, full project page` : undefined}
              isSquared={selectedId === id} isInertBackground={Boolean(selectedId && selectedId !== id)}
              squaredMode="metric-morph" squaredBackgroundColor="#fff"
              squaredDimensions={{ width: isMobile ? '100%' : 'min(902px, calc(100vw - 48px))', height: 'min(84dvh, 100dvh - 76px, 860px)', top: `calc(${PROJECT_PANEL_TOP} - ${gridTop}px)` }}
              onActivate={() => {
                setSelectedId(id);
                syncUrl(id);
              }}
              squaredContent={selectedId === id ? <SquaredModalPanel id="project-details" title={project.title}
                headerBackground={color} headerTextColor={textColor} onClose={close}>
                <div id="project-content" className={styles.projectContent}>
                  <p>{project.description}</p>
                  <ProjectGallery project={project} />
                </div>
              </SquaredModalPanel> : undefined} />;
          }} />
      </div>
    </div>
  </main>;
}
