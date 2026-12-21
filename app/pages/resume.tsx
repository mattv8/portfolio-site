import Head from 'next/head';
import styles from '@/styles/Resume.module.css';

interface Bullet { lead: string; text: string }
interface Job { id: string; title: string; date: string; bullets: Bullet[] }
interface SkillGroup { name: string; skills: string }
interface Project { id: string; title: string; url?: string; technologies: string; date: string; description: string }
interface ProjectGroup { name: string; projects: Project[] }

const jobs: Job[] = [
  { id: 'job-hammerton', title: 'Full Stack Developer, Hammerton', date: 'Sep 2024 – Present', bullets: [
    { lead: 'I modernized an inherited shop-floor application', text: ' with a React and TypeScript frontend, Python services, and PostgreSQL. I ran focus groups with its users and prototyped with the manufacturing manager.' },
    { lead: 'The new workflows match the legacy system,', text: " and we're rolling them out by department. They handled 5,565 production work orders between April and December 2026." },
    { lead: 'I built a Python parity checker', text: ' that replays current and past work orders and compares their routing with the legacy system.' },
    { lead: 'I developed Odoo invoicing automation', text: ' in Python and SQL, and worked with colleagues on deposits, credit notes, and reconciliation. It posted 5,843 billing documents between February and December 2026.' },
    { lead: 'I set up blue/green deployment with automatic recovery', text: ' and maintain CI/CD in GitLab CI and GitHub Actions.' },
    { lead: 'I trace production problems', text: ' through Sentry and browser network activity, and I often watch operators work before I choose a fix.' },
    { lead: 'I hired and manage a junior developer,', text: ' and I mentor three engineers through code reviews and work with AI coding tools.' },
  ] },
  { id: 'job-webguy-internet', title: 'IT Manager, WebGuy Internet, Inc.', date: 'Jun 2019 – Sep 2024', bullets: [
    { lead: 'I planned, bought, and installed infrastructure', text: ' for more than 80 small and midsize businesses.' },
    { lead: 'I ran virtualization, storage, backups, and networks', text: ' across about 14 locations and two datacenters, using Linux, Proxmox, VMware, and Hyper-V.' },
    { lead: 'I helped hire two junior technicians', text: ' and supervised about 12 interns over two years at a client.' },
  ] },
  { id: 'job-ortho-development', title: 'Product Development Engineer, Ortho Development, Corp.', date: 'Aug 2016 – Jun 2019', bullets: [
    { lead: 'I developed an automated optical inspection system', text: ' for 3D-printed porous titanium, using a Cognex camera, custom infrared lighting, and Arduino/C++ controls.' },
    { lead: 'I validated its measurements', text: ' through Gauge R&R and IQ/OQ/PQ studies, with reported uncertainty of 1.25–2.40%.' },
  ] },
];

const skillGroups: SkillGroup[] = [
  { name: 'Languages', skills: 'Python, TypeScript, JavaScript, SQL, PHP, Bash, C++ (Arduino), C#' },
  { name: 'Frameworks', skills: 'React, Next.js, FastAPI, Flask, SQLAlchemy, Odoo' },
  { name: 'Data', skills: 'PostgreSQL, Prisma, pgvector, FAISS, InfluxDB' },
  { name: 'Operations', skills: 'Docker, GitHub Actions, GitLab CI, Linux, Proxmox, Sentry, Grafana' },
  { name: 'AI', skills: 'MCP, RAG, LangChain, Claude Code, Copilot' },
];

const projectGroups: ProjectGroup[] = [
  { name: 'AI and Developer Tools', projects: [
    { id: 'project-ragtime', title: 'RAGtime', url: 'https://github.com/mattv8/ragtime', technologies: 'Python, FastAPI, React', date: 'Dec 2025 – Present', description: 'A self-hosted platform that lets AI clients search documents, SQL data, and Git history over MCP.' },
    { id: 'project-trace', title: 'Trace', url: 'https://github.com/mattv8/trace', technologies: 'Python, TypeScript, KiCad', date: 'Dec 2026', description: 'Turns a circuit description into an editable KiCad project, with previews, simulation, and an MCP server. Early release.' },
    { id: 'project-openchamber-plugins', title: 'OpenChamber Plugins', url: 'https://github.com/mattv8/openchamber-plugins', technologies: 'TypeScript', date: 'Sep 2026 – Present', description: "A Git graph and a Google Antigravity connector for OpenChamber, an open-source AI coding app. I've also had pull requests merged into OpenChamber itself." },
  ] },
  { name: 'Products and Client Work', projects: [
    { id: 'project-peppy', title: 'Peppy', url: 'https://peppy.pro', technologies: 'React, TypeScript, Tauri, Rust, Kotlin', date: 'Oct 2026 – Present', description: "Encrypted messaging that lets you read and answer your phone's texts from a computer. I designed the architecture; AI agents wrote the Rust and Kotlin. In beta." },
    { id: 'project-rescue-mission', title: 'Rescue Mission of Salt Lake', technologies: 'Next.js, PostgreSQL, Stripe', date: 'Dec 2026', description: 'A replacement website with online giving, staff publishing, and sync to DonorPerfect and QuickBooks. Not yet launched.' },
    { id: 'project-textaurant', title: 'Textaurant', url: 'https://app.textaurant.app', technologies: 'Next.js, PostgreSQL, Twilio, Stripe', date: 'Jun 2025 – Present', description: 'An experimental app for ordering restaurant food by text message, with defenses against prompt injection.' },
  ] },
  { name: 'Hardware', projects: [
    { id: 'project-garage-door-controller', title: 'Garage Door Controller', url: 'https://github.com/mattv8/garage-door-opener', technologies: 'C++, ESP32, MQTT', date: 'Dec 2026', description: 'Runs a garage door from Home Assistant without a cloud account, and installs signed firmware updates.' },
    { id: 'project-opentally', title: 'OpenTally', url: 'https://github.com/mattv8/open-tally', technologies: 'C#, C++, custom circuit board', date: '2021', description: 'A low-cost tally light system for livestreams, with 3D-printed housings.' },
  ] },
];

function JobEntry({ job }: { job: Job }) {
  return <div id={job.id} className={styles.entry}>
    <div className={styles.jobRow}><h3 className={styles.jobTitle}>{job.title}</h3><span className={styles.date}>{job.date}</span></div>
    <ul>{job.bullets.map((bullet) => <li key={bullet.lead}><strong className={styles.lead}>{bullet.lead}</strong>{bullet.text}</li>)}</ul>
  </div>;
}

function ProjectEntry({ project }: { project: Project }) {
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

export default function ResumePage() {
  return <main id="resume-page" className={styles.resumeRoot}>
    <Head><title>{'Matthew P. Visnovsky – Resume'}</title></Head>
    <article id="resume-content" className={styles.card}>
      <header id="resume-header" className={styles.header}>
        {/* eslint-disable-next-line @next/next/no-img-element -- matches the film page logo */}
        <img src="/assets/images/all/vis_logo_hex.png" height={80} alt="" />
        <div className={styles.contact}>
          <h1>Resume — Matthew P. Visnovsky</h1>
          <p>Full Stack Developer | Salt Lake City, UT</p>
          <p><a href="mailto:matt@visnovsky.us?subject=Resume">matt@visnovsky.us</a> | <a href="https://github.com/mattv8" target="_blank" rel="noopener noreferrer">github.com/mattv8</a></p>
          <p><a href="https://www.linkedin.com/in/mattvisnovsky" target="_blank" rel="noopener noreferrer">linkedin.com/in/mattvisnovsky</a></p>
        </div>
        <button className={styles.printButton} type="button" onClick={() => window.print()}>Print / PDF</button>
      </header>
      <section id="resume-summary" aria-labelledby="summary-heading">
        <h2 id="summary-heading" className={styles.sectionHeading}>Summary</h2>
        <p>I&apos;m a full-stack developer who builds software for the people running day-to-day operations. At Hammerton, I modernize shop-floor workflows and automate billing with Python, TypeScript, and SQL. I came to software through mechanical engineering and five years as an IT manager, so I&apos;m used to taking work from the first conversation with users through deployment and production support.</p>
      </section>
      <section id="resume-experience" aria-labelledby="experience-heading">
        <h2 id="experience-heading" className={styles.sectionHeading}>Professional Experience</h2>
        {jobs.map((job) => <JobEntry key={job.id} job={job} />)}
      </section>
      <section id="resume-skills" aria-labelledby="skills-heading">
        <h2 id="skills-heading" className={styles.sectionHeading}>Technical Skills</h2>
        <ul>{skillGroups.map((group) => <li key={group.name}><strong className={styles.lead}>{group.name}:</strong> {group.skills}</li>)}</ul>
      </section>
      <section id="resume-education" aria-labelledby="education-heading">
        <h2 id="education-heading" className={styles.sectionHeading}>Education</h2>
        <div id="edu-university-of-utah" className={`${styles.jobRow} ${styles.entry}`}><h3 className={styles.jobTitle}>BS Mechanical Engineering, University of Utah</h3><span className={styles.date}>Spring 2016</span></div>
      </section>
      <hr className={styles.divider} />
      <section id="resume-portfolio" aria-labelledby="portfolio-heading">
        <div className={styles.portfolioHeading}><h2 id="portfolio-heading">Software Portfolio – Selected Works</h2><span className={styles.printNote}>(Purple titles link to each project)</span></div>
        <p>I direct AI coding agents on much of this work, and I check what they write with tests.</p>
        {projectGroups.map((group) => <div key={group.name} data-project-group={group.name}>
          <h3 className={styles.groupHeading}>{group.name}</h3>
          {group.projects.map((project) => <ProjectEntry key={project.id} project={project} />)}
        </div>)}
      </section>
    </article>
  </main>;
}
