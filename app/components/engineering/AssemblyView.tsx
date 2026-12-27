import { useCallback, useState } from 'react';
import type { AssemblyName } from '@/types/project';
import styles from '@/styles/AssemblyView.module.css';

const GRID_SIZE = 5;
const LAST_FRAME = GRID_SIZE ** 2 - 1;

const SUBJECTS = {
  sizer: {
    alt: 'Gap balancing sizer',
    parts: 'sizing arm, vertical post, body and base',
    caption: 'Gap balancing sizer, May 2018 prototype',
  },
  inspection: {
    alt: 'Optical inspection fixture',
    parts: 'touchscreen, coupon tray, enclosure, camera and base plate',
    caption: 'Optical inspection fixture assembly',
  },
  augment: {
    alt: 'Augment assembly tool',
    parts: 'cup, jaws, pivot pin and handles',
    caption: 'Augment assembly tool',
  },
};

export function AssemblyView({ name, compact = false }: { name: AssemblyName; compact?: boolean }) {
  const [frame, setFrame] = useState(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const imageRef = useCallback((image: HTMLImageElement | null) => {
    if (image?.complete) setStatus(image.naturalWidth > 0 ? 'ready' : 'error');
  }, []);
  const valueText = frame === 0 ? 'Assembled' : frame === LAST_FRAME ? 'Fully separated' : `Partly separated, step ${frame} of ${LAST_FRAME}`;
  const subject = SUBJECTS[name];
  const alt = frame === 0 ? `${subject.alt}, assembled`
    : `${subject.alt} with the ${subject.parts} ${frame === LAST_FRAME ? 'fully' : 'partly'} separated`;
  const basePath = `/assets/images/engineering/${name}-assembly`;
  const x = (frame % GRID_SIZE) * 100 / GRID_SIZE;
  const y = Math.floor(frame / GRID_SIZE) * 100 / GRID_SIZE;

  return <figure id={`${name}-explode`} data-figure={`${name}-explode`} className={`${styles.figure} ${compact ? styles.compact : ''}`}>
    <div className={styles.spriteBox}>
      {status === 'error' ? <p role="status">This image could not be loaded.</p> : (
        <picture>
          <source media="(max-width: 500px)" srcSet={`${basePath}-small.webp`} />
          <img ref={imageRef} src={`${basePath}.webp`} width={4000} height={3500} loading="lazy" draggable={false}
            alt={alt} data-explode-frame={frame} style={{ width: `${GRID_SIZE * 100}%`, transform: `translate(-${x}%, -${y}%)` }}
            onLoad={() => setStatus('ready')} onError={() => setStatus('error')} />
        </picture>
      )}
    </div>
    {status === 'ready' && <div data-assembly-control={name} className={styles.control}>
      <label htmlFor={`${name}-separation`}>Separate parts</label>
      <input id={`${name}-separation`} type="range" min="0" max={LAST_FRAME} step="1" value={frame} aria-describedby={`${name}-parts`}
        aria-valuetext={valueText} onChange={(event) => setFrame(Number(event.target.value))} />
      <span hidden id={`${name}-parts`}>{subject.alt}: {subject.parts}</span>
      <div className={styles.endpoints} aria-hidden="true"><span>Assembled</span><span>Exploded</span></div>
    </div>}
    <figcaption>{subject.caption}</figcaption>
  </figure>;
}
