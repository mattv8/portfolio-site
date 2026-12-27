import { useState, type ReactNode } from 'react';
import styles from '@/styles/OpticalInspection.module.css';

type Photo = {
  alt: string;
  width: number;
  height: number;
  caption: ReactNode;
  hero?: boolean;
} & ({ name: string; src?: never } | { src: string; name?: never });

export function PhotoFigure({ name, src: imageSrc, alt, width, height, caption, hero }: Photo) {
  const [failed, setFailed] = useState(false);
  const src = imageSrc ?? `/assets/images/engineering/${name}.webp`;

  return <figure data-figure={name ?? src} className={styles.figure}>
    <div data-photo-viewport className={styles.imageBox}>
      {failed ? <p role="status">This image could not be loaded.</p> : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} width={width} height={height} loading={hero ? 'eager' : 'lazy'} onError={() => setFailed(true)} />
      )}
    </div>
    <figcaption>{caption}</figcaption>
    {!failed && <a href={src} target="_blank" rel="noopener noreferrer" aria-label="View full size (opens in new tab)">View full size</a>}
  </figure>;
}
