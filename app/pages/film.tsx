import type { GetServerSideProps } from 'next';
import Head from 'next/head';
import { ExternalLink, X } from 'lucide-react';
import { Fragment, useCallback, useEffect, useRef, useState, type MouseEvent, type RefObject } from 'react';
import ResumeGate, { type GateClassNames } from '@/components/resume/ResumeGate';
import styles from '@/styles/Film.module.css';
import type { FilmResume } from '@/types/film-resume';

interface FilmPageProps { siteKey: string }

export const getServerSideProps: GetServerSideProps<FilmPageProps> = async () => ({
  props: { siteKey: process.env.TURNSTILE_SITE_KEY?.trim() ?? '' },
});

const gateClassNames: GateClassNames = {
  access: styles.access,
  status: styles.status,
  turnstileHost: styles.turnstileHost,
  accessButton: styles.accessButton,
};

const YOUTUBE_IFRAME_API_SRC = 'https://www.youtube.com/iframe_api';

interface YouTubePlayer {
  destroy: () => void;
}

interface YouTubePlayerOptions {
  height: string;
  width: string;
  videoId: string;
  events: { onReady: (event: { target: { playVideo: () => void } }) => void };
}

interface YouTubeApi {
  Player: new (element: HTMLElement, options: YouTubePlayerOptions) => YouTubePlayer;
}

declare global {
  interface Window {
    YT?: YouTubeApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

/**
 * Resolves the YouTube IFrame API once per window. Reuses an existing <script> tag and
 * an already-defined window.YT, so repeated SPA visits never re-declare or duplicate it.
 */
function loadYouTubeIframeApi(): Promise<YouTubeApi> {
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }

  return new Promise((resolve, reject) => {
    const previousReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previousReady?.();
      if (window.YT) {
        resolve(window.YT);
      }
    };

    if (document.querySelector(`script[src="${YOUTUBE_IFRAME_API_SRC}"]`)) {
      return;
    }

    const script = document.createElement('script');
    script.src = YOUTUBE_IFRAME_API_SRC;
    script.async = true;
    script.onerror = () => {
      script.remove();
      reject(new Error('YouTube IFrame API failed to load'));
    };
    document.head.appendChild(script);
  });
}

const rightAligned = `${styles.textRight} ${styles.right}`;

interface BulletTableProps {
  id: string;
  rows: string[][];
}

function BulletTable({ id, rows }: BulletTableProps) {
  return (
    <table id={id}>
      <tbody>
        {rows.map((cells) => (
          <tr key={cells[0]}>
            {cells.map((text) => (
              <td key={text}>
                <ul>
                  <li>
                    <p className={styles.bulletPoint}>{text}</p>
                  </li>
                </ul>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

interface VideoButtonProps {
  videoId: string;
  label: string;
  onOpen: (videoId: string, trigger: HTMLButtonElement) => void;
}

function VideoButton({ videoId, label, onOpen }: VideoButtonProps) {
  return (
    <button type="button" data-video-id={videoId} onClick={(event) => onOpen(videoId, event.currentTarget)}>
      {label}
    </button>
  );
}

/** Restores the word gap that trimmed continuation text lost, except before punctuation or existing whitespace. */
function experienceSeparator(text: string): string {
  return /^[\s,.;:!?)\]]/.test(text) ? '' : ' ';
}

interface FilmDetailsProps {
  film: FilmResume;
  experienceHeadingRef: RefObject<HTMLHeadingElement | null>;
  onOpenVideo: (videoId: string, trigger: HTMLButtonElement) => void;
}

function FilmDetails({ film, experienceHeadingRef, onOpenVideo }: FilmDetailsProps) {
  return <>
    <h3 id="film-experience-heading" ref={experienceHeadingRef} tabIndex={-1}>Video Production Experience</h3>
    <ul id="film-experience-list">
      {film.experience.map((entry) => (
        <li key={entry.lead}>
          <h4><span className={`${styles.bold} ${styles.italic}`}>{entry.lead}</span>{experienceSeparator(entry.text)}{entry.text}</h4>
        </li>
      ))}
    </ul>

    <h3>Editing Software Expertise</h3>
    <BulletTable id="film-editing-software" rows={film.editingSoftware} />

    <h3>Personal Equipment</h3>
    <BulletTable id="film-personal-equipment" rows={film.personalEquipment} />

    <h3>ProCamera Experience</h3>
    <BulletTable id="film-professional-cameras" rows={film.professionalCameras} />

    <div id="divider" className={styles.divider} />

    <h2>
      Film Portfolio – Selected Works <span className={`${rightAligned} ${styles.printNote}`} style={{ paddingRight: 0 }}>(Titles are hyperlinked to each respective project)</span>
    </h2>

    {film.projectGroups.map((group) => (
      <div key={group.id} id={group.id}>
        <h3>
          {group.url
            ? <a style={{ fontSize: 'inherit' }} href={group.url} target="_blank" rel="noopener noreferrer">{group.title}</a>
            : group.title}
        </h3>
        {group.projects.map((project) => (
          <Fragment key={project.videoId}>
            <p className={styles.projectDescription}><VideoButton videoId={project.videoId} label={project.title} onOpen={onOpenVideo} /> {project.role}<span className={rightAligned}>{project.date}</span></p>
            {project.note && <p className={styles.small}>{project.note}</p>}
          </Fragment>
        ))}
      </div>
    ))}
  </>;
}

export default function FilmPage({ siteKey }: FilmPageProps) {
  const [details, setDetails] = useState<FilmResume | null>(null);
  const experienceHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const [activeVideoId, setActiveVideoId] = useState<string | null>(null);
  const [playerError, setPlayerError] = useState(false);
  const isOpen = activeVideoId !== null;
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const playerSlotRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (details) experienceHeadingRef.current?.focus();
  }, [details]);

  const openVideo = useCallback((videoId: string, trigger: HTMLButtonElement) => {
    triggerRef.current = trigger;
    setPlayerError(false);
    setActiveVideoId(videoId);
  }, []);

  const closeVideo = useCallback(() => {
    setActiveVideoId(null);
    triggerRef.current?.focus();
    triggerRef.current = null;
  }, []);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeVideo();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, closeVideo]);

  useEffect(() => {
    if (isOpen) {
      closeButtonRef.current?.focus();
    }
  }, [isOpen]);

  // One player per open. Cleanup runs on close and on route unmount, so the
  // player is always destroyed and the next visit starts from a clean slate.
  useEffect(() => {
    const slot = playerSlotRef.current;
    if (activeVideoId === null || !slot) {
      return;
    }

    const host = document.createElement('div');
    slot.appendChild(host);
    let player: YouTubePlayer | undefined;
    let cancelled = false;

    loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled) {
          return;
        }
        player = new YT.Player(host, {
          height: '100%',
          width: '95%',
          videoId: activeVideoId,
          events: { onReady: (event) => { if (!cancelled) event.target.playVideo(); } },
        });
      })
      .catch(() => { if (!cancelled) setPlayerError(true); });

    return () => {
      cancelled = true;
      player?.destroy();
      host.remove();
    };
  }, [activeVideoId]);

  const handleBackdropClick = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) {
      closeVideo();
    }
  };

  const filmClassName = isOpen ? `${styles.film} ${styles.bodyBlur}` : styles.film;
  const modalClassName = isOpen ? `${styles.modal} ${styles.modalOpen}` : styles.modal;

  return (
    <div className={styles.filmRoot}>
      <Head>
        <title>Portfolio | Portal</title>
      </Head>

      <div id="film" className={filmClassName}>
        <div className={styles.container}>
          <div className={styles.left}>
            {/* eslint-disable-next-line @next/next/no-img-element -- static image parity */}
            <img style={{ height: '80px' }} src="/assets/images/all/vis_logo_hex.png" alt="" />
          </div>
          <div className={styles.center}>
            <h1>Film Resume — Matthew P. Visnovsky</h1>
            <h2>
              {details && <><a href={`mailto:${encodeURIComponent(details.contactEmail).replace('%40', '@')}?subject=Film%20Resume`} target="_blank" rel="noopener noreferrer">{details.contactEmail}</a> | </>}
              <a href="https://www.visnovsky.us">https://www.visnovsky.us</a>
            </h2>
            <h2>
              <a href="https://www.linkedin.com/in/mattvisnovsky" target="_blank" rel="noopener noreferrer">https://www.linkedin.com/in/mattvisnovsky</a>
            </h2>
          </div>
          <div className={styles.right}>
            {details && <button className={styles.printButton} type="button" onClick={() => window.print()}>Print / PDF</button>}
          </div>
        </div>

        <section id="film-summary" aria-labelledby="film-summary-heading">
          <h3 id="film-summary-heading">Summary</h3>
          <p>I&apos;ve worked on film and video projects in most of the roles, including writing, directing, camera, editing and sound. I coordinated celebrity interviews for Salt Lake FanX, and multiple short films I worked on won awards at the Salt Lake 48 Hour Film Project.</p>
        </section>

        {details
          ? <FilmDetails film={details} experienceHeadingRef={experienceHeadingRef} onOpenVideo={openVideo} />
          : <ResumeGate<FilmResume> document="film" siteKey={siteKey} onUnlock={setDetails} classNames={gateClassNames} />}
      </div>

      <div id="video-modal" className={modalClassName} role="dialog" aria-modal="true" aria-label="Video player" onClick={handleBackdropClick}>
        <div className={styles.modalContent}>
          <button type="button" className={styles.close} aria-label="Close video" ref={closeButtonRef} onClick={closeVideo}>
            <X size={20} strokeWidth={2.25} aria-hidden="true" focusable="false" />
          </button>
          <div id="player" className={styles.playerSlot} ref={playerSlotRef} />
          {playerError && activeVideoId && <a href={`https://www.youtube.com/watch?v=${activeVideoId}`} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>Watch on YouTube<ExternalLink size={14} strokeWidth={2} aria-hidden="true" /></a>}
        </div>
      </div>
    </div>
  );
}
