import { hasExactKeys, loadValidatedJson, nonBlankText as text } from '@/lib/resume-validation';
import type { RecordValue } from '@/lib/resume-validation';
import type { FilmResume } from '@/types/film-resume';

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
  return loadValidatedJson(path, validFilmResume, 'Invalid film resume data');
}
