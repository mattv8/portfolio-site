import { ExternalLink, X } from 'lucide-react';
import { useEffect, useRef, useState, type MouseEvent, type RefObject } from 'react';
import styles from '@/styles/VideoModal.module.css';

const YOUTUBE_IFRAME_API_SRC = 'https://www.youtube.com/iframe_api';

interface YouTubePlayer {
  destroy: () => void;
}

interface YouTubePlayerOptions {
  height: string;
  width: string;
  videoId: string;
  events: {
    onReady: (event: { target: { playVideo: () => void } }) => void;
    onError: () => void;
  };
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

function loadYouTubeIframeApi(): Promise<YouTubeApi> {
  if (window.YT?.Player) return Promise.resolve(window.YT);

  return new Promise((resolve, reject) => {
    const previousReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previousReady?.();
      if (window.YT?.Player) resolve(window.YT);
    };

    const existing = document.querySelector<HTMLScriptElement>(`script[src="${YOUTUBE_IFRAME_API_SRC}"]`);
    const script = existing ?? document.createElement('script');
    script.addEventListener('error', () => {
      script.remove();
      reject(new Error('YouTube IFrame API failed to load'));
    }, { once: true });
    if (!existing) {
      script.src = YOUTUBE_IFRAME_API_SRC;
      script.async = true;
      document.head.appendChild(script);
    }
  });
}

interface VideoModalProps {
  videoId: string | null;
  onClose: () => void;
  triggerRef?: RefObject<HTMLButtonElement | null>;
  label?: string;
}

export function VideoModal({ videoId, onClose, triggerRef, label = 'Video player' }: VideoModalProps) {
  const [playerError, setPlayerError] = useState(false);
  const modalRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const playerSlotRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (videoId === null) return;
    const modal = modalRef.current;
    if (!modal) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const trigger = triggerRef?.current;
    const isolated: HTMLElement[] = [];
    let current: HTMLElement = modal;
    while (current.parentElement && current !== document.body) {
      for (const sibling of Array.from(current.parentElement.children)) {
        if (sibling instanceof HTMLElement && sibling !== current && !sibling.hasAttribute('inert')) {
          sibling.setAttribute('inert', '');
          isolated.push(sibling);
        }
      }
      current = current.parentElement;
    }
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
      } else if (event.key === 'Tab') {
        const focusable = Array.from(modal.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], #player:not([hidden]) iframe',
        ));
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (first && (!modal.contains(document.activeElement) || (event.shiftKey ? document.activeElement === first : document.activeElement === last))) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        }
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      isolated.forEach((element) => element.removeAttribute('inert'));
      (trigger ?? previousFocus)?.focus();
    };
  }, [videoId, triggerRef]);

  useEffect(() => {
    const slot = playerSlotRef.current;
    if (videoId === null || !slot) return;
    setPlayerError(false);
    const host = document.createElement('div');
    slot.appendChild(host);
    let player: YouTubePlayer | undefined;
    let cancelled = false;
    const reportFailure = () => { if (!cancelled) setPlayerError(true); };
    loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled) return;
        player = new YT.Player(host, {
          height: '100%',
          width: '100%',
          videoId,
          events: {
            onReady: (event) => { if (!cancelled) event.target.playVideo(); },
            onError: reportFailure,
          },
        });
      })
      .catch(reportFailure);
    return () => {
      cancelled = true;
      player?.destroy();
      host.remove();
    };
  }, [videoId]);

  const handleBackdropClick = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) onClose();
  };

  return (
    <div id="video-modal" ref={modalRef} className={videoId !== null ? `${styles.modal} ${styles.modalOpen}` : styles.modal} role="dialog" aria-modal="true" aria-label={label} hidden={videoId === null} onClick={handleBackdropClick}>
      <div id="video-modal-panel" className={styles.modalContent}>
        <button type="button" className={styles.close} aria-label="Close video" ref={closeButtonRef} onClick={onClose}>
          <X size={20} strokeWidth={2.25} aria-hidden="true" focusable="false" />
        </button>
        <div id="player" className={styles.playerSlot} ref={playerSlotRef} hidden={playerError} />
        {playerError && videoId && <a href={`https://www.youtube.com/watch?v=${videoId}`} target="_blank" rel="noopener noreferrer">Watch on YouTube <ExternalLink size={14} strokeWidth={2} aria-hidden="true" /></a>}
      </div>
    </div>
  );
}
