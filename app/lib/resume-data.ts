import { readFile } from 'node:fs/promises';
import type { FullResume } from '@/types/resume';

type RecordValue = Record<string, unknown>;

function hasExactKeys(value: unknown, required: string[], optional: string[] = []): value is RecordValue {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as RecordValue;
  return required.every((key) => Object.hasOwn(record, key))
    && Object.keys(record).every((key) => required.includes(key) || optional.includes(key));
}

function text(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function id(value: unknown, prefix: string): boolean {
  return typeof value === 'string' && value.startsWith(prefix)
    && /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(value.slice(prefix.length));
}

function httpsUrl(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  try { return new URL(value).protocol === 'https:'; } catch { return false; }
}

function validResume(value: unknown): value is FullResume {
  if (!hasExactKeys(value, ['contactEmail', 'jobs', 'skillGroups', 'projectGroups', 'education'])) return false;
  if (typeof value.contactEmail !== 'string' || !/^[^\s@]+@[^\s@]+$/.test(value.contactEmail)
    || /[\x00-\x1f\x7f-\x9f]/.test(value.contactEmail)) return false;
  if (!Array.isArray(value.jobs) || !value.jobs.every((job: unknown) =>
    hasExactKeys(job, ['id', 'title', 'date', 'bullets']) && id(job.id, 'job-') && text(job.title) && text(job.date)
    && Array.isArray(job.bullets) && job.bullets.every((bullet: unknown) =>
      hasExactKeys(bullet, ['lead', 'text']) && text(bullet.lead) && text(bullet.text)))) return false;
  if (!Array.isArray(value.skillGroups) || !value.skillGroups.every((group: unknown) =>
    hasExactKeys(group, ['name', 'skills']) && text(group.name) && text(group.skills))) return false;
  if (!Array.isArray(value.projectGroups) || !value.projectGroups.every((group: unknown) =>
    hasExactKeys(group, ['name', 'projects']) && text(group.name) && Array.isArray(group.projects)
    && group.projects.every((project: unknown) =>
      hasExactKeys(project, ['id', 'title', 'technologies', 'date', 'description'], ['url'])
      && id(project.id, 'project-') && text(project.title) && text(project.technologies) && text(project.date)
      && text(project.description) && (!Object.hasOwn(project, 'url') || httpsUrl(project.url))))) return false;
  if (!hasExactKeys(value.education, ['id', 'title', 'date'])
    || !id(value.education.id, 'edu-') || !text(value.education.title) || !text(value.education.date)) return false;
  const ids = [
    ...value.jobs.map((job) => job.id),
    ...value.projectGroups.flatMap((group) => group.projects.map((project: RecordValue) => project.id)),
    value.education.id,
  ];
  return new Set(ids).size === ids.length;
}

export async function loadResume(path: string): Promise<FullResume> {
  const value: unknown = JSON.parse(await readFile(path, 'utf8'));
  if (!validResume(value)) throw new Error('Invalid resume data');
  return value;
}
