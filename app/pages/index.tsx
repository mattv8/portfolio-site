import Head from 'next/head';
import { useRouter } from 'next/router';
import { useEffect, useRef, useState } from 'react';
import { Heart } from 'lucide-react';
import { HexGrid } from '@/components/hex/HexGrid';
import { HexTile } from '@/components/hex/HexTile';
import { LANDING_MANIFEST } from '@/generated/landing-manifest';
import { computeHexGridLayout, computeRadialSpread } from '@/lib/hex-math';
import { DEFAULT_ACTIVITY_PAGE_SIZE } from '@/lib/running/constants';
import { HEX_GRID_PRESETS, MOBILE_BREAKPOINT_PX } from '@/lib/ui-constants';
import { LANDING_CATEGORIES, type LandingCategory, type RGBTuple } from '@/types/hex';
import styles from '@/styles/Landing.module.css';

const settings = HEX_GRID_PRESETS.large;
const tiles = [
  { id: 'server', title: 'Homelab', text: 'Live dashboard of my homelab.', route: '/server' },
  { id: 'resume', title: 'About Me', text: 'View my resume.', route: '/resume' },
  { id: 'programming', title: 'Programming', text: 'Software I’ve built, and why I built it.', route: '/programming' },
  { id: 'film', title: 'Film Portfolio', text: 'View my film resume.', route: '/film' },
  { id: 'logo', isLogo: true },
  { id: 'livestreaming', title: 'Running', text: 'View my running stats.', route: '/running' },
  { id: 'inv-1', isInvisible: true },
  { id: 'engineering', title: 'Engineering', text: 'Medical instruments, machine vision and circuit boards.', route: '/engineering' },
  { id: 'inv-2', isInvisible: true },
] as const;
const categories = tiles.flatMap((tile) => 'title' in tile ? [tile.id] : []);
type Selection = Map<LandingCategory, { image: number; palette: number }>;
const initialSelection: Selection = new Map(LANDING_CATEGORIES.map((category) => [category, { image: 0, palette: 0 }]));
const emptySelection = { image: 0, palette: 0 };
function selectionFor(map: Selection, category: LandingCategory) {
  return map.get(category) ?? emptySelection;
}
const logoSlot = computeHexGridLayout(tiles, 708, false, settings).slots.logo;
const fallbackColor: RGBTuple = [0, 0, 0];
const fallbackBackground = '#181818';
const logoSrc = '/assets/images/all/vis_logo_light.png';
const imageWaitMs = 1500;

export default function LandingPage({ rng = Math.random }: { rng?: () => number }) {
  const router = useRouter();
  const [requested, setRequested] = useState<Selection | null>(null);
  const [displayed, setDisplayed] = useState<{ selection: Selection; ready: ReadonlySet<string> } | null>(null);
  const [spread, setSpread] = useState(false);
  const prefetched = useRef(new Set<string>());
  const selectionGeneration = useRef(0);

  function shuffle() {
    selectionGeneration.current += 1;
    setRequested((current) => {
      const previous = current ?? initialSelection;
      const next = new Map(previous);
      for (const category of categories) {
        const entries = LANDING_MANIFEST.categories[category] ?? [];
        const count = entries.length;
        const image = count > 1
          ? (selectionFor(previous, category).image + 1 + Math.floor(rng() * (count - 1))) % count
          : 0;
        const paletteCount = entries[image]?.palette.length ?? 0;
        next.set(category, { image, palette: paletteCount ? Math.floor(rng() * paletteCount) : 0 });
      }
      return next;
    });
  }

  useEffect(() => {
    shuffle();
    // Select only after hydration so the server and client render the same empty grid.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!requested) return;
    const generation = selectionGeneration.current;
    const sources = new Set([logoSrc, ...categories.flatMap((category) => {
      const src = LANDING_MANIFEST.categories[category]?.[selectionFor(requested, category).image]?.src;
      return src ? [src] : [];
    })]);
    const ready = new Set<string>();
    const images: HTMLImageElement[] = [];
    let remaining = sources.size;
    let active = true;
    let revealed = false;
    const reveal = () => {
      if (!active || generation !== selectionGeneration.current) return;
      revealed = true;
      clearTimeout(timer);
      setDisplayed({ selection: requested, ready: new Set(ready) });
    };
    const timer = setTimeout(reveal, imageWaitMs);
    sources.forEach((src) => {
      const image = new Image();
      images.push(image);
      const settled = (decoded: boolean) => {
        image.onload = null;
        image.onerror = null;
        if (!active || generation !== selectionGeneration.current) return;
        if (decoded) ready.add(src);
        remaining -= 1;
        // After the deadline, fill in each fallback as its image becomes ready.
        if (revealed ? decoded : remaining === 0) reveal();
      };
      image.onload = () => {
        if (typeof image.decode !== 'function') { settled(true); return; }
        void image.decode().then(() => settled(true), () => settled(false));
      };
      image.onerror = () => settled(false);
      image.src = src;
    });
    return () => {
      active = false;
      clearTimeout(timer);
      images.forEach((image) => { image.onload = null; image.onerror = null; });
    };
  }, [requested]);

  useEffect(() => {
    const reset = () => setSpread(false);
    window.addEventListener('resize', reset);
    return () => window.removeEventListener('resize', reset);
  }, []);

  function prefetch(id: string, route?: string) {
    if (!route || prefetched.current.has(route)) return;
    prefetched.current.add(route);
    void router.prefetch(route);
    if (id === 'server') void fetch('/api/servers').catch(() => {});
    if (id === 'livestreaming') void fetch(`/api/running?limit=${DEFAULT_ACTIVITY_PAGE_SIZE}`).catch(() => {});
  }

  const logoReady = displayed?.ready.has(logoSrc);
  return <main className={styles.landingRoot} id="landing-page">
    <Head><title>Portfolio | Portal</title></Head>
    <HexGrid id="landing-grid" className={styles.landing} desktopWidth={708} desktopHeight={736}
      settings={settings} items={tiles} spawnEnabled={displayed !== null}
      onGridMouseEnter={() => { if (window.innerWidth > MOBILE_BREAKPOINT_PX) setSpread(true); }}
      onGridMouseLeave={() => setSpread(false)}
      renderTile={({ id, slot, isMobile, spawnPoint, spawnReady }) => {
        if (!displayed) return null;
        const tile = tiles.find((item) => item.id === id)!;
        if ('isLogo' in tile) return <HexTile key={id} id={id} slot={slot} spawnPoint={spawnPoint}
          spawnReady={spawnReady} isLogo buttonTitle="Shuffle images!!"
          backgroundImage={logoReady ? logoSrc : undefined}
          backgroundColor={logoReady ? undefined : fallbackBackground}
          title={logoReady ? undefined : <span aria-hidden="true">V</span>} onActivate={shuffle} />;
        if (!('title' in tile)) return null;
        const selected = selectionFor(displayed.selection, tile.id);
        const asset = LANDING_MANIFEST.categories[tile.id]?.[selected.image];
        const flipRgb = asset?.palette[selected.palette] ?? fallbackColor;
        const route = tile.route;
        return <HexTile key={id} id={id} slot={slot} spawnPoint={spawnPoint} spawnReady={spawnReady}
          offsetOverride={spread && !isMobile ? computeRadialSpread(slot, logoSlot, 25) : undefined}
          transitionDurationMs={spread ? 1000 : 400} roundedRadius={10} title={tile.title} backContent={tile.text}
          backgroundImage={asset && displayed.ready.has(asset.src) ? asset.src : undefined} backgroundColor={fallbackBackground} flipColor={flipRgb}
          onActivate={() => { void router.push(route); }}
          onMidpointForward={() => prefetch(id, route)} />;
      }} />
    <footer id="landing-footer" className={styles.footer}>
      <div className={styles.footerContent}><div>Made with <span className={styles.heart} role="img" aria-label="love"><Heart size="1em" strokeWidth={2} fill="#e2264d" color="#e2264d" aria-hidden="true" style={{ verticalAlign: '-0.125em' }} /></span> by Matt</div>
        <div className={styles.lastUpdated}>Last updated on <span id="last-updated">{LANDING_MANIFEST.updatedAt}</span></div>
      </div>
    </footer>
  </main>;
}
