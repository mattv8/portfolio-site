export const RESUME_ACCESS = {
  personal: { endpoint: '/api/resume', action: 'view_resume' },
  film: { endpoint: '/api/film-resume', action: 'view_film_resume' },
} as const;
