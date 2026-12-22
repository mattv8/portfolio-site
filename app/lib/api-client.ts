export async function fetchApiData<T>(url: string, signal: AbortSignal, errorMessage: string): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(errorMessage);
  const payload = (await response.json()) as { success: boolean; data: T };
  if (!payload.success) throw new Error(errorMessage);
  return payload.data;
}
