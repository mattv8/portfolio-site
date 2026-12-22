export const DEFAULT_ACTIVITY_PAGE_SIZE = 18;
const ACTIVITY_ID_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;

export function isValidActivityId(value: unknown): value is string {
  return typeof value === 'string' && ACTIVITY_ID_PATTERN.test(value);
}
