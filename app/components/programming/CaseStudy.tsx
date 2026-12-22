import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ExternalLink } from 'lucide-react';
import { DIALOG_SCROLL_SELECTOR } from '@/lib/hex-dom';
import { isInternalHref } from '@/lib/links';
import type { Project } from '@/types/project';
import styles from '@/styles/Programming.module.css';

interface CaseStudyProps {
  project: Project;
  previous: Project;
  next: Project;
  onNavigate: (slug: string) => void;
}

export function CaseStudy({ project, previous, next, onNavigate }: CaseStudyProps) {
  const [selected, setSelected] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const previousSlug = useRef(project.slug);
  useEffect(() => {
    if (previousSlug.current === project.slug) return;
    previousSlug.current = project.slug;
    setSelected(0);
    const root = rootRef.current;
    root?.closest(DIALOG_SCROLL_SELECTOR)?.scrollTo?.(0, 0);
    root?.focus({ preventScroll: true });
  }, [project.slug]);
  const screenshot = project.screenshots[selected] ?? project.screenshots[0];

  return <div ref={rootRef} tabIndex={-1} className={styles.caseStudy} data-case-study>
    <div className={styles.caseGrid} data-case-grid>
      <section className={styles.media} aria-label="Project screenshots" data-case-section="media">
        <a className={styles.imageLink} href={screenshot.src} target="_blank" rel="noopener noreferrer">
          {/* eslint-disable-next-line @next/next/no-img-element -- screenshots are static project assets */}
          <img src={screenshot.src} alt={screenshot.alt} width={screenshot.width} height={screenshot.height} />
          <span className={styles.visuallyHidden}> (opens in new tab)</span>
        </a>
        {project.screenshots.length > 1 && <div className={styles.thumbnails} role="group" aria-label="Choose screenshot" data-case-thumbnails>
          {project.screenshots.map((image, i) => <button key={image.src} type="button" data-screenshot-thumbnail={image.src}
            aria-label={`Show screenshot ${i + 1}`} aria-pressed={selected === i} onClick={() => setSelected(i)}>
            {/* eslint-disable-next-line @next/next/no-img-element -- static thumbnail */}
            <img src={image.src} alt="" width={image.width} height={image.height} />
          </button>)}
        </div>}
        <dl className={styles.metadata} data-case-metadata><div><dt>Role</dt><dd>{project.role}</dd></div><div><dt>Status</dt><dd>{project.status}</dd></div></dl>
      </section>
      <section className={styles.story} aria-label="Project case study" data-case-section="story">
        <p className={styles.lead}>{project.tagline}</p>
        <h2>Problem</h2><p>{project.problem}</p>
        <h2>Decision</h2><p>{project.decision}</p>
        <h2>Outcome</h2><p>{project.outcome}</p>
        <div className={styles.projectLinks} data-case-links>{project.links.map((link) => isInternalHref(link.href)
          ? <Link key={link.href} href={link.href}>{link.label}</Link>
          : <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer">{link.label} <span className={styles.visuallyHidden}>(opens in new tab)</span><ExternalLink size={15} aria-hidden="true" /></a>)}</div>
      </section>
    </div>
    <footer className={styles.footer} data-case-footer><button type="button" onClick={() => onNavigate(previous.slug)}>← Previous: {previous.name}</button><button type="button" onClick={() => onNavigate(next.slug)}>Next: {next.name} →</button></footer>
  </div>;
}
