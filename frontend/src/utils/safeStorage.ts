/**
 * localStorage that never throws. Storage can be unavailable (private mode, blocked cookies,
 * quota exceeded), and none of these preferences are worth crashing the page for.
 */
export function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Not persisted; the preference simply resets next visit.
  }
}

/** sessionStorage that never throws; used for "already done this session" flags. */
export function readSession(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeSession(key: string, value = '1'): void {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    // Not persisted; the flag simply resets.
  }
}
