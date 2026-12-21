import { RESUME_ACCESS } from '@/lib/resume-access';
import { loadResume } from '@/lib/resume-data';
import { createResumeHandler } from '@/lib/resume-handler';

export const config = { api: { bodyParser: { sizeLimit: '4kb' } } };

export default createResumeHandler({
  action: RESUME_ACCESS.personal.action,
  pathVariable: 'RESUME_DATA_PATH',
  load: loadResume,
});
