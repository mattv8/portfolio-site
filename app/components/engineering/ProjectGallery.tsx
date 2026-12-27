import { useRef, useState, type KeyboardEvent } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { ExternalLink } from 'lucide-react';
import type { EngineeringProject } from '@/lib/engineering/projects';
import { isInternalHref } from '@/lib/links';
import styles from '@/styles/ProjectGallery.module.css';
import { AssemblyView } from './AssemblyView';

const ModelViewer = dynamic(() => import('./ModelViewer'), {
  ssr: false,
  loading: () => <div className={styles.modelCanvas} role="status">Loading 3D model…</div>,
});

export function ProjectGallery({ project }: { project: EngineeringProject }) {
  return <GalleryContent key={project.slug} project={project} />;
}

function GalleryContent({ project }: { project: EngineeringProject }) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const [mode, setMode] = useState<'photos' | 'model' | 'assembly'>('photos');
  const [focusModel, setFocusModel] = useState(false);
  const modelActivated = useRef(false);
  const photosButton = useRef<HTMLButtonElement>(null);
  const image = project.images[selectedIndex] ?? project.images[0];

  function showModel(activatedByKeyboard: boolean) {
    if (mode === 'model') return;
    setFocusModel(!modelActivated.current && activatedByKeyboard);
    modelActivated.current = true;
    setMode('model');
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (project.images.length < 2 || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
    event.preventDefault();
    const direction = event.key === 'ArrowRight' ? 1 : -1;
    const nextIndex = (selectedIndex + direction + project.images.length) % project.images.length;
    setSelectedIndex(nextIndex);
    event.currentTarget.querySelectorAll('button')[nextIndex]?.focus();
  }

  return (
    <section data-gallery={project.slug} className={styles.gallery} aria-label={`${project.title} gallery`}>
      {(!!project.models?.length || project.assembly) && (
        <div data-gallery-mode role="group" aria-label="View" className={styles.segmented}>
          <button ref={photosButton} type="button" aria-pressed={mode === 'photos'} onClick={() => setMode('photos')}>Photos</button>
          {!!project.models?.length && <button type="button" aria-pressed={mode === 'model'} onClick={(event) => showModel(event.detail === 0)}>3D model</button>}
          {project.assembly && <button type="button" aria-pressed={mode === 'assembly'} onClick={() => setMode('assembly')}>Exploded view</button>}
        </div>
      )}
      {mode === 'assembly' && project.assembly ? (
        <AssemblyView name={project.assembly} compact />
      ) : image || (mode === 'model' && project.models?.length) ? (
        <>
          <figure data-gallery-image={mode === 'photos' ? image?.src : undefined} data-gallery-model={mode === 'model' ? project.slug : undefined} className={styles.figure}>
            {mode === 'model' && project.models ? (
              <ModelViewer projectTitle={project.title} models={project.models} focusOnLoad={focusModel} onShowPhotos={() => { setMode('photos'); photosButton.current?.focus(); }} />
            ) : image && (
              <>
                <div data-gallery-viewer className={styles.viewer}>
                  {failedImages.includes(image.src) ? (
                    <p role="status">This image could not be loaded.</p>
                  ) : (
                    // Local project images have varied dimensions and must remain uncropped.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      className={styles.image}
                      src={image.src}
                      alt={image.alt}
                      onError={() => setFailedImages((failed) => [...failed, image.src])}
                    />
                  )}
                </div>
                <figcaption className={styles.caption} aria-live="polite">{image.caption}</figcaption>
              </>
            )}
          </figure>
          {mode === 'photos' && project.images.length > 1 && (
            <div data-gallery-thumbnails className={styles.thumbnails} role="group" aria-label="Choose an image" onKeyDown={handleKeyDown}>
              {project.images.map((item, index) => (
                <button
                  key={item.src}
                  data-gallery-item={item.src}
                  type="button"
                  className={styles.thumbnail}
                  aria-label={`Show ${item.alt}`}
                  aria-pressed={index === selectedIndex}
                  tabIndex={index === selectedIndex ? 0 : -1}
                  onClick={() => setSelectedIndex(index)}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={item.src} alt="" loading="lazy" />
                </button>
              ))}
            </div>
          )}
          {mode === 'photos' && image && !failedImages.includes(image.src) && (
            <a className={styles.link} href={image.src} target="_blank" rel="noopener noreferrer">
              View full size<NewTabHint />
            </a>
          )}
        </>
      ) : <p role="status">No images available.</p>}
      {project.links && project.links.length > 0 && (
        <nav data-gallery-links className={styles.links} aria-label={`${project.title} links`}>
          {project.links.map((link) => isInternalHref(link.href) ? (
            <Link key={link.href} className={styles.link} href={link.href}>{link.label}</Link>
          ) : (
            <a key={link.href} className={styles.link} href={link.href} target="_blank" rel="noopener noreferrer">
              {link.label}<NewTabHint />
            </a>
          ))}
        </nav>
      )}
    </section>
  );
}

function NewTabHint() {
  return <><span className={styles.visuallyHidden}> (opens in new tab)</span><ExternalLink className={styles.linkIcon} size={15} aria-hidden="true" /></>;
}
