import Head from 'next/head';
import { useRouter } from 'next/router';
import { useEffect, useRef, useState } from 'react';
import { Heart } from 'lucide-react';
import { HexGrid } from '@/components/hex/HexGrid';
import { HexTile } from '@/components/hex/HexTile';
import { SquaredModalPanel } from '@/components/hex/SquaredModalPanel';
import { ResumePanel } from '@/components/landing/ResumePanel';
import { ProgrammingPanel } from '@/components/landing/ProgrammingPanel';
import { PlaceholderPanel } from '@/components/landing/PlaceholderPanel';
import { LANDING_MANIFEST } from '@/generated/landing-manifest';
import { computeHexGridLayout, computeRadialSpread, getReadableTextColorForRgb, rgbToCss } from '@/lib/hex-math';
import type { LandingCategory, RGBTuple } from '@/types/hex';
import styles from '@/styles/Landing.module.css';

const settings = { hexWidth: 275, radius: 10, margin: 10 };
const tiles = [
  { id: 'server', title: 'Homelab', text: 'Live dashboard of my homelab.', route: '/server' },
  { id: 'resume', title: 'About Me', text: 'Read a bit about me.' },
  { id: 'programming', title: 'Programming', text: 'Git Repositories and other open source code.' },
  { id: 'film', title: 'Film Portfolio', text: 'View my film resume.', route: '/film' },
  { id: 'logo', isLogo: true },
  { id: 'livestreaming', title: 'Running', text: 'View my running stats.', route: '/running' },
  { id: 'inv-1', isInvisible: true },
  { id: 'engineering', title: 'Engineering', text: 'Showcase of engineering projects.' },
  { id: 'inv-2', isInvisible: true },
] as const;
const categories: LandingCategory[] = ['server', 'resume', 'programming', 'film', 'livestreaming', 'engineering'];
type Selection = Record<LandingCategory, { image: number; palette: number }>;
const initialSelection = Object.fromEntries(categories.map((category) => [category, { image: 0, palette: 0 }])) as Selection;
const logoSlot = computeHexGridLayout(tiles, 708, false, settings).slots.logo;
const fallbackColor: RGBTuple = [0, 0, 0];

export default function LandingPage({ rng = Math.random }: { rng?: () => number }) {
  const router = useRouter();
  const [selection, setSelection] = useState(initialSelection);
  const [squaredId, setSquaredId] = useState<string | null>(null);
  const [spread, setSpread] = useState(false);
  const [spreadEngaged, setSpreadEngaged] = useState(false);
  const [squaredScrollY, setSquaredScrollY] = useState(0);
  const prefetched = useRef(new Set<string>());
  const preloadedImages = useRef<HTMLImageElement[]>([]);

  function shuffle() {
    setSelection((previous) => {
      const next = { ...previous };
      for (const category of categories) {
        const entries = LANDING_MANIFEST.categories[category] ?? [];
        const count = entries.length;
        const image = count > 1
          ? (previous[category].image + 1 + Math.floor(rng() * (count - 1))) % count
          : 0;
        const paletteCount = entries[image]?.palette.length ?? 0;
        next[category] = { image, palette: paletteCount ? Math.floor(rng() * paletteCount) : 0 };
      }
      return next;
    });
  }

  useEffect(() => {
    shuffle();
    // Initial selection is deterministic for server rendering and hydration.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    preloadedImages.current = categories.flatMap((category) => {
      const entries = LANDING_MANIFEST.categories[category] ?? [];
      return entries.map((entry) => {
        const image = new Image();
        image.src = entry.src;
        return image;
      });
    });
  }, []);

  useEffect(() => {
    const reset = () => { setSpread(false); setSpreadEngaged(false); };
    window.addEventListener('resize', reset);
    return () => window.removeEventListener('resize', reset);
  }, []);

  function prefetch(id: string, route?: string) {
    if (!route || prefetched.current.has(route)) return;
    prefetched.current.add(route);
    void router.prefetch(route);
    if (id === 'server') void fetch('/api/servers').catch(() => {});
    if (id === 'livestreaming') void fetch('/api/running?limit=18').catch(() => {});
  }

  return <main className={styles.landingRoot} id="landing-page">
    <Head><title>Portfolio | Portal</title></Head>
    <HexGrid id="landing-grid" className={styles.landing} desktopWidth={708} desktopHeight={736}
      settings={settings} items={tiles} squaredId={squaredId}
      onGridMouseEnter={() => { if (window.innerWidth > 1000 && !squaredId) { setSpread(true); setSpreadEngaged(true); } }}
      onGridMouseLeave={() => { setSpread(false); setSpreadEngaged(false); }}
      renderTile={({ id, slot, isMobile, spawnPoint, spawnReady }) => {
        const tile = tiles.find((item) => item.id === id)!;
        if ('isLogo' in tile) return <HexTile key={id} id={id} slot={slot} spawnPoint={spawnPoint}
          spawnReady={spawnReady} isLogo isInertBackground={Boolean(squaredId && squaredId !== id)} buttonTitle="Shuffle images!!"
          backgroundImage="/assets/images/all/vis_logo_light.png" onActivate={shuffle} />;
        if (!('title' in tile)) return null;
        const category = id as LandingCategory;
        const selected = selection[category];
        const asset = LANDING_MANIFEST.categories[category]?.[selected.image];
        const flipRgb = asset?.palette[selected.palette] ?? fallbackColor;
        const textColor = getReadableTextColorForRgb(flipRgb);
        const isSquared = squaredId === id;
        const panel = id === 'resume' ? <ResumePanel textColor={textColor} />
          : id === 'programming' ? <ProgrammingPanel textColor={textColor} />
          : <PlaceholderPanel variant="squared" textColor={textColor} />;
        const route = 'route' in tile ? tile.route : undefined;
        return <HexTile key={id} id={id} slot={slot} spawnPoint={spawnPoint} spawnReady={spawnReady}
          offsetOverride={spread && !isMobile && !squaredId ? computeRadialSpread(slot, logoSlot, 25) : undefined}
          transitionDurationMs={spreadEngaged ? 1000 : 400} roundedRadius={10} wrapBackText title={tile.title} backContent={tile.text}
          backgroundImage={asset?.src} flipColor={flipRgb} isSquared={isSquared} isInertBackground={Boolean(squaredId && squaredId !== id)} squaredMode="landing-instant"
          squaredBackgroundColor={rgbToCss(flipRgb)}
          squaredDimensions={isMobile
            ? { height: window.innerHeight - 20, width: '100%', top: `${squaredScrollY}px` }
            : { height: id === 'resume' ? '600px' : id === 'programming' ? '420px' : '275px', width: id === 'resume' ? '100%' : '80%', top: '10%' }}
          squaredContent={isSquared ? <SquaredModalPanel id={`${id}-panel`} ariaLabel={tile.title}
            headerTextColor={textColor} onClose={() => setSquaredId(null)}>{panel}</SquaredModalPanel> : undefined}
          onActivate={() => { if (route) void router.push(route); else { setSquaredScrollY(window.scrollY); setSpread(false); setSquaredId(id); } }}
          onMidpointForward={() => prefetch(id, route)} />;
      }} />
    <footer id="landing-footer" className={styles.footer}>
      <div className={styles.footerContent}><div>Made with <span className={styles.heart} role="img" aria-label="love"><Heart size="1em" strokeWidth={2} fill="#e2264d" color="#e2264d" aria-hidden="true" style={{ verticalAlign: '-0.125em' }} /></span> by Matt</div>
        <div className={styles.lastUpdated}>Last updated on <span id="last-updated">{LANDING_MANIFEST.updatedAt}</span></div>
      </div>
    </footer>
  </main>;
}
