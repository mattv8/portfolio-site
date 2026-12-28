export interface VisitedPage {
  /** Identifies the browser-history entry. */
  key: string | undefined;
  url: string;
  label: string;
}

export interface PreviousPage {
  url: string;
  label: string;
  key?: string;
  /** Steps to it in browser history: negative is back, positive is forward. Absent when it was never visited. */
  offset?: number;
}

/** The history entries this page load knows about, oldest first. */
export interface PageTrail {
  keys: readonly string[];
  index: number;
}

export const EMPTY_TRAIL: PageTrail = { keys: [], index: -1 };

/** Pages whose tab title is not their name. The résumé's title names its saved PDF. */
const PAGE_NAMES: Record<string, string | undefined> = { '/': 'Home', '/resume': 'Resume' };

const SECTIONS: Record<string, { label: string; kind: string } | undefined> = {
  engineering: { label: 'Engineering projects', kind: 'hardware' },
  programming: { label: 'Software projects', kind: 'software' },
};

function parsePageUrl(url: string) {
  const { pathname, searchParams } = new URL(url, 'http://localhost');
  const [section, page] = pathname.split('/').filter(Boolean);
  return { pathname, section, page, project: page ?? searchParams.get('project') };
}

export function isSamePage(first: string, second: string): boolean {
  return parsePageUrl(first).pathname === parsePageUrl(second).pathname;
}

export function recordEntry({ keys, index }: PageTrail, key: string | undefined, isPop: boolean): PageTrail {
  if (key === undefined) return EMPTY_TRAIL;
  const known = keys.indexOf(key);
  if (known !== -1) return { keys, index: known };
  // Back or Forward reached an entry from before a reload, so its distance to the others is unknown.
  if (isPop) return { keys: [key], index: 0 };
  return { keys: [...keys.slice(0, index + 1), key], index: index + 1 };
}

function offsetToEntry(trail: PageTrail, key: string | undefined): number | undefined {
  const position = key === undefined ? -1 : trail.keys.indexOf(key);
  return position === -1 || position === trail.index ? undefined : position - trail.index;
}

/** Re-aims a link after a move through history, or drops it when history no longer leads there. */
export function realignPreviousPage(trail: PageTrail, page: PreviousPage | null): PreviousPage | null {
  if (!page) return null;
  const offset = offsetToEntry(trail, page.key);
  return offset === undefined ? null : { ...page, offset };
}

export function isAhead(page: PreviousPage | null): boolean {
  return (page?.offset ?? 0) > 0;
}

/** Describes the page just left, or null when browser history cannot lead back to it. */
export function describePreviousPage(trail: PageTrail, left: VisitedPage, currentUrl: string): PreviousPage | null {
  const offset = offsetToEntry(trail, left.key);
  if (offset === undefined) return null;
  const previous = parsePageUrl(left.url);
  const current = parsePageUrl(currentUrl);
  const sharesProject = previous.project !== null && previous.project === current.project;
  const kind = sharesProject && previous.section !== current.section ? SECTIONS[previous.section]?.kind : undefined;
  const label = PAGE_NAMES[previous.pathname] ?? left.label;
  return { url: left.url, label: kind ? `${label} ${kind}` : label, key: left.key, offset };
}

/** The section a project page belongs to, for visitors who arrive without an earlier page. */
export function sectionPage(pathname: string): PreviousPage | null {
  const { section, page } = parsePageUrl(pathname);
  const label = page && SECTIONS[section]?.label;
  return label ? { url: `/${section}`, label } : null;
}
