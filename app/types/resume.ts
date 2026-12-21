export interface ResumeBullet { lead: string; text: string }
export interface ResumeJob { id: string; title: string; date: string; bullets: ResumeBullet[] }
export interface ResumeSkillGroup { name: string; skills: string }
export interface ResumeProject {
  id: string; title: string; url?: string; technologies: string; date: string; description: string;
}
export interface ResumeProjectGroup { name: string; projects: ResumeProject[] }
export interface FullResume {
  contactEmail: string;
  jobs: ResumeJob[];
  skillGroups: ResumeSkillGroup[];
  projectGroups: ResumeProjectGroup[];
  education: { id: string; title: string; date: string };
}
