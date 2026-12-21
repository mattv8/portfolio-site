import { RESUME_ACCESS } from '@/lib/resume-access';
import { loadFilmResume } from '@/lib/film-resume-data';
import { createResumeHandler } from '@/lib/resume-handler';

export const config = { api: { bodyParser: { sizeLimit: '4kb' } } };

export default createResumeHandler({
  action: RESUME_ACCESS.film.action,
  pathVariable: 'FILM_RESUME_DATA_PATH',
  load: loadFilmResume,
  logLabel: 'Film resume service',
});
