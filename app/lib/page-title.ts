const SEPARATOR = ' | ';

export function pageTitle(name: string): string {
  return `${name}${SEPARATOR}Matt Visnovsky`;
}

/** The page's own name, as its browser tab shows it. */
export function pageNameFromTitle(title: string): string {
  return title.split(SEPARATOR)[0];
}
