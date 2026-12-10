/** Request deduplication IDs, including HTTP and Safari before 15.4. */
export function createRequestId(cryptoApi: Pick<Crypto, 'getRandomValues'> & Partial<Pick<Crypto, 'randomUUID'>> = globalThis.crypto): string {
  if (typeof cryptoApi?.randomUUID === 'function') return cryptoApi.randomUUID();
  const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Keep the current tab usable when privacy settings deny persistence. */
export function createBrowserStorage(getStorage: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>) {
  const memory = new Map<string, string>();
  let unavailable = false;
  return {
    getItem(key: string): string | null {
      if (!unavailable) {
        try { return getStorage().getItem(key); } catch { unavailable = true; }
      }
      return memory.get(key) ?? null;
    },
    setItem(key: string, value: string): void {
      memory.set(key, value);
      if (!unavailable) {
        try { getStorage().setItem(key, value); } catch { unavailable = true; }
      }
    },
    removeItem(key: string): void {
      memory.delete(key);
      if (!unavailable) {
        try { getStorage().removeItem(key); } catch { unavailable = true; }
      }
    }
  };
}

export const browserStorage = createBrowserStorage(() => window.localStorage);
export const browserSessionStorage = createBrowserStorage(() => window.sessionStorage);
