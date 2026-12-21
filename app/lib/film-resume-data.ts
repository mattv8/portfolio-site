import { readFile } from 'node:fs/promises';
import type { FilmResume } from '@/types/film-resume';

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

function httpsUrl(value: unknown): boolean {
  if (typeof value !== 'string' || !/^https:\/\/[^/\\?#\s]+/i.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && Boolean(url.hostname);
  } catch { return false; }
}

function textRows(value: unknown): boolean {
  return Array.isArray(value) && value.every((row: unknown) =>
    Array.isArray(row) && row.every(text));
}

function validFilmResume(value: unknown): value is FilmResume {
  if (!hasExactKeys(value, ['contactEmail', 'experience', 'editingSoftware', 'personalEquipment', 'professionalCameras', 'projectGroups'])) return false;
  if (typeof value.contactEmail !== 'string' || !value.contactEmail.isWellFormed()
    || !/^[^\s@]+@[^\s@]+$/.test(value.contactEmail) || /[\x00-\x1f\x7f-\x9f]/.test(value.contactEmail)) return false;
  if (!Array.isArray(value.experience) || !value.experience.every((entry: unknown) =>
    hasExactKeys(entry, ['lead', 'text']) && text(entry.lead) && text(entry.text))) return false;
  if (!textRows(value.editingSoftware) || !textRows(value.personalEquipment) || !textRows(value.professionalCameras)) return false;
  if (!Array.isArray(value.projectGroups) || !value.projectGroups.every((group: unknown) =>
    hasExactKeys(group, ['id', 'title', 'projects'], ['url'])
    && typeof group.id === 'string' && /^film-group-[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(group.id)
    && text(group.title) && (!Object.hasOwn(group, 'url') || httpsUrl(group.url))
    && Array.isArray(group.projects) && group.projects.every((project: unknown) =>
      hasExactKeys(project, ['videoId', 'title', 'role', 'date'], ['note'])
      && typeof project.videoId === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(project.videoId)
      && text(project.title) && text(project.role) && text(project.date)
      && (!Object.hasOwn(project, 'note') || text(project.note))))) return false;
  const ids = value.projectGroups.map((group: RecordValue) => group.id);
  return new Set(ids).size === ids.length;
}

export async function loadFilmResume(path: string): Promise<FilmResume> {
  const value: unknown = JSON.parse(await readFile(path, 'utf8'));
  if (!validFilmResume(value)) throw new Error('Invalid film resume data');
  return value;
}
