import { useState, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { ExternalLink } from 'lucide-react';
import type { EngineeringProject } from '@/lib/engineering/projects';
import { isInternalHref } from '@/lib/links';
import styles from '@/styles/ProjectGallery.module.css';

export function ProjectGallery({ project }: { project: EngineeringProject }) {
  return <GalleryContent key={project.slug} project={project} />;
}

function GalleryContent({ project }: { project: EngineeringProject }) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const image = project.images[selectedIndex] ?? project.images[0];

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
      {image ? (
        <>
          <figure data-gallery-image={image.src} className={styles.figure}>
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
          </figure>
          {project.images.length > 1 && (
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
          {!failedImages.includes(image.src) && (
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
