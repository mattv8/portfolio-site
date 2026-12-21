import Head from 'next/head';
import { ExternalLink, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import styles from '@/styles/Film.module.css';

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

const EDITING_SOFTWARE_ROWS = [
  ['Adobe CC Suite (After Effects, Premiere Pro, Illustrator, Photoshop, Audition)', 'Sony Vegas Pro 12'],
];

const PERSONAL_EQUIPMENT_ROWS = [
  ['Canon C100 Cinema', 'Sony x70 Camcorder', '2x Canon 60D DSLRs', '7 professional lenses'],
  ['Livestreaming kit', 'MoVi M10 Gimbal', 'Fully mobile Sound Mixer kit', '12 ft camera crane'],
];

const PRO_CAMERA_ROWS = [
  ['RED Cinema cameras', 'BlackMagic Cinema cameras', 'Sony A7s/A7r/x70 series', 'Canon DSLRs'],
];

interface BulletTableProps {
  rows: string[][];
}

function BulletTable({ rows }: BulletTableProps) {
  return (
    <table>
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

export default function FilmPage() {
  const [activeVideoId, setActiveVideoId] = useState<string | null>(null);
  const [playerError, setPlayerError] = useState(false);
  const isOpen = activeVideoId !== null;
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const playerSlotRef = useRef<HTMLDivElement | null>(null);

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
              <a href="mailto:matt%40visnovsky.us?subject=Film%20Resume" target="_blank" rel="noopener noreferrer">matt⟬at⟭visnovsky.us</a> | <a href="https://visnovsky.us">https://visnovsky.us</a>
            </h2>
            <h2>
              <a href="https://www.linkedin.com/in/mattvisnovsky" target="_blank" rel="noopener noreferrer">https://www.linkedin.com/in/mattvisnovsky</a>
            </h2>
          </div>
          <div className={styles.right} />
        </div>

        <h3>Video Production Experience</h3>
        <ul>
          <li>
            <h4><span className={`${styles.bold} ${styles.italic}`}>Oversee coordination and scheduling</span> of celebrity interviews for Salt Lake FanX marketing videos.</h4>
          </li>
          <li>
            <h4><span className={`${styles.bold} ${styles.italic}`}>Production experience in all phases of video production</span>, including: writing, directing, editing, SFX, gaffing, etc.</h4>
          </li>
          <li>
            <h4><span className={`${styles.bold} ${styles.italic}`}>Played key role in three award winning films</span> made for the Salt Lake 48 Hour Film Project.</h4>
          </li>
        </ul>

        <h3>Editing Software Expertise</h3>
        <BulletTable rows={EDITING_SOFTWARE_ROWS} />

        <h3>Personal Equipment</h3>
        <BulletTable rows={PERSONAL_EQUIPMENT_ROWS} />

        <h3>ProCamera Experience</h3>
        <BulletTable rows={PRO_CAMERA_ROWS} />

        <div id="divider" className={styles.divider} />

        <h2>
          Film Portfolio – Selected Works <span className={rightAligned} style={{ paddingRight: 0 }}>(Titles are hyperlinked to each respective project)</span>
        </h2>

        <h3>FanX (Formerly Salt Lake Comic Con) Media Team</h3>
        <p className={styles.projectDescription}><VideoButton videoId="Oy8YZKSneH0" label="FanX TV" onOpen={openVideo} /> Creator, Director, Livestream Technologist<span className={rightAligned}>Sep 2021 (3 days of live broadcasts)</span></p>
        <p className={styles.projectDescription}><VideoButton videoId="p-_2k1WGwX8" label="Misc. Celebrity Interviews" onOpen={openVideo} /> Director, Camera A, Editor, Sound Mixer <span className={rightAligned}>Sep 2018</span></p>
        <p className={styles.projectDescription}><VideoButton videoId="nKGkWedlFfI" label="PlayStation Booth Promo Video" onOpen={openVideo} /> Director, Camera, Editor, Sound Mixer <span className={rightAligned}>Sep 2018</span></p>
        <p className={styles.projectDescription}><VideoButton videoId="4AjFg09xkpQ" label="Back StageTour" onOpen={openVideo} /> Director, Camera, Editor, Sound Mixer <span className={rightAligned}>Sep 2017</span></p>
        <p className={styles.projectDescription}><VideoButton videoId="X-1Tl6a5oTM" label="Celebrity Interview - ElijahWood" onOpen={openVideo} /> Director, Camera A, Editor, Sound Mixer <span className={rightAligned}>Sep 2017</span></p>

        <h3>Award Winning - 48 Hour Film Festivals (Films were written, filmed and edited within a 48-hour timeframe)</h3>
        <p className={styles.projectDescription}><VideoButton videoId="l9GNPfLrXcI" label="This Is Not a Test" onOpen={openVideo} /> Producer, Writer, Sound Mixer, VFX Lead <span className={rightAligned}>Jun 2018</span></p>
        <p className={styles.small}>Winner: Best Editing, Salt Lake City</p>
        <p className={styles.projectDescription}><VideoButton videoId="NUAljXljsqk" label="How to Tell if You Are in a Cult" onOpen={openVideo} /> Writer, Editor, Sound Mixer, Post Production Supervisor (uncredited) <span className={rightAligned}>Jun 2018</span></p>
        <p className={styles.small}>Winner: Best Writing &amp; Audience Choice, Salt Lake City</p>
        <p className={styles.projectDescription}><VideoButton videoId="f7pznag24yc" label="Rock your Sax Off" onOpen={openVideo} /> Editor, Sound Mixer <span className={rightAligned}>Jun 2017</span></p>
        <p className={styles.small}>Winner: Best Use of Character, Salt Lake City</p>
        <p className={styles.projectDescription}><VideoButton videoId="szaH8YHdlq8" label="Claves" onOpen={openVideo} /> Director, Editor, Special Effects <span className={rightAligned}>Jun 2013</span></p>
        <p className={styles.small}>Winner: Best Directing, Salt Lake City</p>

        <h3><a style={{ fontSize: 'inherit' }} href="https://bounty.sonic-server.net/" target="_blank" rel="noopener noreferrer">Bounty – A Western Television Project</a></h3>
        <p className={styles.projectDescription}><VideoButton videoId="Sd4aT3uFVhM" label="Bounty - Ep 1 (Work in progress)" onOpen={openVideo} /> Co-Executive Producer, Assistant Director, Editor <span className={rightAligned}>Mar 2016</span></p>
        <p className={styles.projectDescription}><VideoButton videoId="GtR9ga4UDOo" label="Bounty - Cold Open" onOpen={openVideo} /> Co-Executive Producer, Assistant Director, SHOT ON RED <span className={rightAligned}>Mar 2016</span></p>
        <p className={styles.small}>Uncredited: Post Production Supervisor, Editor, Sound Design, Website Design and hosting.</p>
        <p className={styles.projectDescription}><VideoButton videoId="EQirPnQhOSI" label="Bounty IndieGoGo Presentation Video" onOpen={openVideo} /> Co-Executive Producer <span className={rightAligned}>Feb 2016</span></p>
        <p className={styles.small}>Uncredited: Editor, Color correction, VFX (Lower Thirds), Co-writer.</p>

        <h3>Selected Client Projects</h3>
        <p className={styles.projectDescription}><VideoButton videoId="KVlcLL_dktQ" label="Jazz Vespers 25th Anniversary - The Thrill Is Gone" onOpen={openVideo} /> Camera, Editor <span className={rightAligned}>Jan 2014</span></p>
        <p className={styles.projectDescription}><VideoButton videoId="KXYDb8Tby_E" label="Escaping Darkness: A Journey Into the Light (Act 1)" onOpen={openVideo} /> Producer, Director, Camera, Editor <span className={rightAligned}>Nov 2013</span></p>
        <p className={styles.projectDescription}><VideoButton videoId="LFKdSNt_qDE" label="Kristen and Jose's Wedding" onOpen={openVideo} /> Producer, Camera, Editor <span className={rightAligned}>June 2014</span></p>
        <p className={styles.projectDescription}><VideoButton videoId="a80MI0UfYQQ" label="Paris2Rome - Kickstarter Video" onOpen={openVideo} /> Producer, Camera, Editor <span className={rightAligned}>Mar 2014</span></p>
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
