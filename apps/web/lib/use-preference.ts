'use client';

import { useCallback, useEffect, useState } from 'react';

/**
 * Boolean UI preference persisted to localStorage, following the existing
 * `nexus.*` key convention (theme, workspace selection). Hydration-safe:
 * starts at `initial`, then adopts the stored value in an effect (same
 * pattern as WorkspaceProvider reading `nexus.workspaceId`), so it
 * survives navigation and page refreshes. Changing the value writes
 * through immediately — only an explicit user action toggles it.
 */
export function usePersistentBoolean(key: string, initial = false): [boolean, (v: boolean) => void] {
  const [value, setValue] = useState(initial);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(key);
      if (stored !== null) setValue(stored === 'true');
    } catch { /* storage unavailable (private mode, SSR) — keep initial */ }
  }, [key]);

  const set = useCallback((v: boolean) => {
    setValue(v);
    try { localStorage.setItem(key, String(v)); } catch { /* noop */ }
  }, [key]);

  return [value, set];
}
