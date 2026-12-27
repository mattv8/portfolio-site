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

export type AssemblyName = 'sizer' | 'augment';

export type EngineeringProject = {
  slug: string;
  title: string;
  summary: string;
  description: string;
  images: { src: string; alt: string; caption: string }[];
  models?: { label: string; src: string; explode?: boolean }[];
  assembly?: AssemblyName;
  links?: ProjectLink[];
  page?: string;
};

export interface Project {
  slug: string;
  name: string;
  tagline: string;
  role: string;
  status: string;
  accent: string;
  tileImage: string;
  screenshots: [ProjectScreenshot, ...ProjectScreenshot[]];
  problem: string;
  decision: string;
  outcome: string;
  links: ProjectLink[];
}
