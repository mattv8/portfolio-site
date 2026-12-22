import type { GetServerSideProps } from 'next';
import Head from 'next/head';
import { useEffect, useRef, useState, type RefObject } from 'react';
import ResumeGate from '@/components/resume/ResumeGate';
import styles from '@/styles/Resume.module.css';
import type { FullResume, ResumeJob, ResumeProject } from '@/types/resume';

interface ResumePageProps { siteKey: string }

export const getServerSideProps: GetServerSideProps<ResumePageProps> = async () => ({
  props: { siteKey: process.env.TURNSTILE_SITE_KEY?.trim() ?? '' },
});

function JobEntry({ job }: { job: ResumeJob }) {
  return <div id={job.id} className={styles.entry}>
    <div className={styles.jobRow}><h3 className={styles.jobTitle}>{job.title}</h3><span className={styles.date}>{job.date}</span></div>
    <ul id={`resume-bullets-${job.id}`}>{job.bullets.map((bullet) => <li key={bullet.lead}><strong className={styles.lead}>{bullet.lead}</strong>{bullet.text}</li>)}</ul>
  </div>;
}

function ProjectEntry({ project }: { project: ResumeProject }) {
  return <div id={project.id} className={styles.entry}>
    <div className={styles.projectRow}>
      <h4 className={styles.projectTitle}>{project.url
        ? <a href={project.url} target="_blank" rel="noopener noreferrer">{project.title}</a>
        : project.title}</h4>
      <span className={styles.technologies}>{project.technologies}</span>
      <span className={styles.leader} aria-hidden="true" />
      <span className={styles.date}>{project.date}</span>
    </div>
    <p className={styles.description}>{project.description}</p>
    {project.url && <p className={styles.printUrl}>{project.url.replace(/^https:\/\//, '')}</p>}
  </div>;
}

function ResumeDetails({ resume, experienceHeadingRef }: { resume: FullResume; experienceHeadingRef: RefObject<HTMLHeadingElement | null> }) {
  return <>
    <section id="resume-experience" aria-labelledby="experience-heading">
      <h2 id="experience-heading" ref={experienceHeadingRef} tabIndex={-1} className={styles.sectionHeading}>Professional Experience</h2>
      {resume.jobs.map((job) => <JobEntry key={job.id} job={job} />)}
    </section>
    <section id="resume-skills" aria-labelledby="skills-heading">
      <h2 id="skills-heading" className={styles.sectionHeading}>Technical Skills</h2>
      <ul id="skills-list">{resume.skillGroups.map((group) => <li key={group.name}><strong className={styles.lead}>{group.name}:</strong> {group.skills}</li>)}</ul>
    </section>
    <section id="resume-education" aria-labelledby="education-heading">
      <h2 id="education-heading" className={styles.sectionHeading}>Education</h2>
      <div id={resume.education.id} className={`${styles.jobRow} ${styles.entry}`}><h3 className={styles.jobTitle}>{resume.education.title}</h3><span className={styles.date}>{resume.education.date}</span></div>
    </section>
    <hr className={styles.divider} />
    <section id="resume-portfolio" aria-labelledby="portfolio-heading">
      <div className={styles.portfolioHeading}><h2 id="portfolio-heading">Software Portfolio – Selected Works</h2><span className={styles.printNote}>(Purple titles link to each project)</span></div>
      <p>I direct AI coding agents on much of this work, and I check what they write with tests.</p>
      {resume.projectGroups.map((group) => <div key={group.name} data-project-group={group.name}>
        <h3 className={styles.groupHeading}>{group.name}</h3>
        {group.projects.map((project) => <ProjectEntry key={project.id} project={project} />)}
      </div>)}
    </section>
  </>;
}

export default function ResumePage({ siteKey }: ResumePageProps) {
  const [resume, setResume] = useState<FullResume | null>(null);
  const experienceHeadingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (resume) experienceHeadingRef.current?.focus();
  }, [resume]);

  return <main id="resume-page" className={styles.resumeRoot}>
    <Head><title>{'Matthew P. Visnovsky – Resume'}</title></Head>
    <article id="resume-content" className={styles.card}>
      <header id="resume-header" className={styles.header}>
        {/* eslint-disable-next-line @next/next/no-img-element -- matches the film page logo */}
        <img src="/assets/images/all/vis_logo_hex.png" height={80} alt="" />
        <div className={styles.contact}>
          <h1>Resume — Matthew P. Visnovsky</h1>
          <p>Full Stack Developer | Salt Lake City, UT</p>
          <p>{resume && <><a href={`mailto:${resume.contactEmail}?subject=Resume`}>{resume.contactEmail}</a> | </>}<a href="https://github.com/mattv8" target="_blank" rel="noopener noreferrer">github.com/mattv8</a></p>
          <p><a href="https://www.linkedin.com/in/mattvisnovsky" target="_blank" rel="noopener noreferrer">linkedin.com/in/mattvisnovsky</a></p>
        </div>
        {resume && <button className={styles.printButton} type="button" onClick={() => window.print()}>Print / PDF</button>}
      </header>
      <section id="resume-summary" aria-labelledby="summary-heading">
        <h2 id="summary-heading" className={styles.sectionHeading}>Summary</h2>
        <p>I&apos;m a full-stack developer, and I build software for the people running day-to-day operations. At Hammerton, I modernize shop-floor workflows and automate billing with Python, TypeScript and SQL. I also manage a junior developer and mentor three engineers.</p>
        <p>I came to software through mechanical engineering (I designed surgical instruments and an optical inspection system for 3D-printed titanium) and five years as an IT manager, so I&apos;m used to taking work from the first conversation with users through deployment and production support. I often watch people work before I choose a fix.</p>
      </section>
      {resume
        ? <ResumeDetails resume={resume} experienceHeadingRef={experienceHeadingRef} />
        : <ResumeGate siteKey={siteKey} onUnlock={setResume} />}
    </article>
  </main>;
}
