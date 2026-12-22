import { readFile } from 'node:fs/promises';

export type RecordValue = Record<string, unknown>;

export function hasExactKeys(value: unknown, required: string[], optional: string[] = []): value is RecordValue {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as RecordValue;
  return required.every((key) => Object.hasOwn(record, key))
    && Object.keys(record).every((key) => required.includes(key) || optional.includes(key));
}

export function nonBlankText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export async function loadValidatedJson<T>(
  filePath: string, guard: (value: unknown) => value is T, errorMessage: string,
): Promise<T> {
  const value: unknown = JSON.parse(await readFile(filePath, 'utf8'));
  if (!guard(value)) throw new Error(errorMessage);
  return value;
}
