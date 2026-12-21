export interface ProjectScreenshot {
  src: string;
  alt: string;
  width: number;
  height: number;
}

export interface ProjectLink {
  label: string;
  href: string;
}

export interface Project {
  slug: string;
  name: string;
  tagline: string;
  role: string;
  status: string;
  accent: string;
  tileImage: string;
  screenshots: ProjectScreenshot[];
  problem: string;
  decision: string;
  outcome: string;
  links: ProjectLink[];
}
