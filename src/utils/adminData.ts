const cache = new Map<string, unknown>();

export type AdminRequestState = 'loading' | 'success' | 'error';

export const getCachedAdminData = <T,>(key: string): T | undefined => cache.get(key) as T | undefined;

export const fetchAdminJson = async <T>(
  url: string,
  token: string,
  options: RequestInit = {},
  cacheKey = url,
  attempts = 4
): Promise<T> => {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 15000);
      let response: Response;
      try {
        response = await fetch(url, {
          ...options,
          signal: controller.signal,
          headers: {
            ...(options.headers || {}),
            Authorization: `Bearer ${token}`
          }
        });
      } finally {
        window.clearTimeout(timeoutId);
      }
      if (!response.ok) throw new Error(`Request failed (${response.status})`);
      const data = await response.json() as T;
      cache.set(cacheKey, data);
      return data;
    } catch (error) {
      lastError = error;
      if (attempt < attempts - 1) await new Promise(resolve => setTimeout(resolve, 1000 * 2 ** attempt));
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Unable to connect to the server.');
};
