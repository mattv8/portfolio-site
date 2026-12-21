import type { Project } from '../types/project';

export const PROJECTS: readonly Project[] = [
  {
    slug: 'ragtime', name: 'RAGtime', accent: '#4338a8',
    tagline: 'Give AI assistants your own data and tools',
    role: 'Creator and maintainer', status: 'Open source, v1.2.0',
    tileImage: '/assets/images/projects/ragtime-tile.webp',
    screenshots: [{ src: '/assets/images/projects/ragtime-1.webp', alt: 'RAGtime tool connection wizard listing SQL databases, shell connections and filesystem indexing', width: 1600, height: 951 }],
    problem: "AI assistants can't see the databases, documents and Git history a team already relies on.",
    decision: 'I put retrieval and tools behind two standard interfaces, an OpenAI-style API and MCP, so people can keep the client they already use. SQL tools check queries and cap the rows returned.',
    outcome: "It's public under the MIT license, with 33 stars and 10 forks as of December 2026. It connects to Claude Desktop, VS Code, Cursor and Open WebUI.",
    links: [{ label: 'Source', href: 'https://github.com/mattv8/ragtime' }],
  },
  {
    slug: 'peppy', name: 'Peppy', accent: '#c8402a',
    tagline: "Answer your phone's texts from any computer",
    role: 'Sole architect, built with AI coding agents', status: 'Beta',
    tileImage: '/assets/images/projects/peppy-tile.webp',
    screenshots: [
      { src: '/assets/images/projects/peppy-1.webp', alt: 'Peppy desktop inbox with a sample conversation about meeting for ramen', width: 1600, height: 1022 },
      { src: '/assets/images/projects/peppy-2.webp', alt: 'Peppy Android welcome screen with a server selector and Get started button', width: 1080, height: 2304 },
    ],
    problem: "Peppy puts your phone's texts, contacts and notifications on your computer. They pass through a server, and that server shouldn't be able to read them.",
    decision: "Devices encrypt what they sync, and the server stores it without ever receiving the key phrase. The phone still sends every text, so the carrier's side is ordinary SMS.",
    outcome: 'It runs in the browser, on the desktop and on Android. Three beta testers were using it in December 2026.',
    links: [{ label: 'Live site', href: 'https://peppy.pro' }, { label: 'Source', href: 'https://github.com/mattv8/peppy' }],
  },
  {
    slug: 'rescue-mission', name: 'Rescue Mission', accent: '#0b6aa8',
    tagline: 'Online giving that reaches the accounting books',
    role: 'Developer', status: 'Built, not yet launched',
    tileImage: '/assets/images/projects/rescue-mission-tile.webp',
    screenshots: [
      { src: '/assets/images/projects/rescue-mission-1.webp', alt: 'Rescue Mission donation page with one-time and monthly gift amounts and payment options', width: 1440, height: 900 },
      { src: '/assets/images/projects/rescue-mission-2.webp', alt: 'Rescue Mission home page with a holiday meal campaign and giving links', width: 1440, height: 900 },
    ],
    problem: 'A Salt Lake City shelter needs to take gifts online, publish monthly updates and record each donation in its books.',
    decision: 'One Next.js app covers the public site, giving and staff tools. Roles separate accounting from content, and signed forms for minors sit in private storage.',
    outcome: "Version 1.0.4 takes Stripe gifts, syncs them to DonorPerfect and reconciles payouts for QuickBooks. The public site hasn't switched over yet.",
    links: [],
  },
  {
    slug: 'textaurant', name: 'Textaurant', accent: '#4a2f9e',
    tagline: 'Order dinner by sending a text',
    role: 'Creator', status: 'Experimental, live demo',
    tileImage: '/assets/images/projects/textaurant-tile.webp',
    screenshots: [{ src: '/assets/images/projects/textaurant-1.webp', alt: 'Textaurant landing page with a sample taco order conversation and paid pickup receipt', width: 1440, height: 900 }],
    problem: 'Customers text the way they talk. A kitchen needs exact items, a pickup time and a payment.',
    decision: "The language model reads the message, but nothing is ordered until the customer replies YES and picks a time. Then the app texts a Stripe link, and Stripe's confirmation marks the order paid.",
    outcome: 'You can try it by texting TACO to the demo number on the site. Nothing is charged.',
    links: [{ label: 'Live site', href: 'https://www.textaurant.app' }],
  },
  {
    slug: 'openchamber', name: 'OpenChamber', accent: '#2f6b3a',
    tagline: 'Better tools for running AI coding agents',
    role: 'Contributor and plugin author', status: '13 merged pull requests',
    tileImage: '/assets/images/projects/openchamber-tile.webp',
    screenshots: [{ src: '/assets/images/projects/openchamber-1.webp', alt: 'OpenChamber coding session alongside the Git graph plugin and its branch history', width: 1600, height: 1000 }],
    problem: 'People who run many coding sessions lose track of old prompts, archived work and Git branches.',
    decision: 'I added searchable prompt history and one search across the archive, sidebar and command palette. My Git graph, shown here, ships as a separate plugin.',
    outcome: 'The project merged 13 of my pull requests between August and December 2026. It has about 13,900 GitHub stars.',
    links: [{ label: 'Pull requests', href: 'https://github.com/openchamber/openchamber/pulls?q=is%3Apr+author%3Amattv8+is%3Amerged' }, { label: 'Plugin source', href: 'https://github.com/mattv8/openchamber-plugins' }],
  },
  {
    slug: 'post-portal', name: 'Post Portal', accent: '#1d5fc4',
    tagline: 'A small site for posting updates',
    role: 'Creator', status: 'Open source, public demo',
    tileImage: '/assets/images/projects/post-portal-tile.webp',
    screenshots: [{ src: '/assets/images/projects/post-portal-1.webp', alt: 'Post Portal demo home page with a landscape hero, updates and newsletter information', width: 1440, height: 900 }],
    problem: 'Some groups only need to post news, collect subscribers and link to donations. A full CMS is more than they want to run.',
    decision: "It's a self-hosted PHP app that starts with Docker Compose. The public demo resets twice a day, so visitors can edit anything.",
    outcome: 'The code is public, with 12 GitHub stars as of December 2026, and anyone can try the demo.',
    links: [{ label: 'Live demo', href: 'https://postportal.dev.visnovsky.us' }, { label: 'Source', href: 'https://github.com/mattv8/postportal' }],
  },
];

export function findProject(slug: unknown): Project | undefined {
  return typeof slug === 'string' ? PROJECTS.find(project => project.slug === slug) : undefined;
}
