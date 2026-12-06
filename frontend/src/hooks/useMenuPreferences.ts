import { useCallback, useEffect, useMemo, useState } from 'react';

export type MenuPref = { id: string; hidden: boolean };

function storageKey(role: string) {
  return `ewarranty.menu.prefs.v2.${role}`;
}

function loadPrefs(role: string, menuIds: readonly string[]): MenuPref[] {
  const allowed = new Set(menuIds);
  try {
    const raw = localStorage.getItem(storageKey(role));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    const prefs: MenuPref[] = [];
    const known = new Set<string>();

    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (typeof item !== 'object' || item === null) continue;
        const pref = item as Record<string, unknown>;
        if (typeof pref.id !== 'string' || !allowed.has(pref.id) || known.has(pref.id)) continue;
        if (typeof pref.hidden !== 'boolean') continue;
        prefs.push({ id: pref.id, hidden: pref.hidden });
        known.add(pref.id);
      }
    }

    for (const id of menuIds) {
      if (!known.has(id)) prefs.push({ id, hidden: false });
    }
    return prefs;
  } catch {
    return menuIds.map((id) => ({ id, hidden: false }));
  }
}

export function useMenuPreferences(role: string | undefined, menuIds: readonly string[]) {
  const safeRole = role || 'Guest';
  const idsKey = menuIds.join('|');
  const [prefs, setPrefs] = useState<MenuPref[]>(() => loadPrefs(safeRole, menuIds));

  useEffect(() => {
    setPrefs(loadPrefs(safeRole, menuIds));
  }, [safeRole, idsKey]);

  useEffect(() => {
    localStorage.setItem(storageKey(safeRole), JSON.stringify(prefs));
  }, [prefs, safeRole]);

  const orderMap = useMemo(() => {
    const map = new Map<string, number>();
    prefs.forEach((pref, index) => map.set(pref.id, index));
    return map;
  }, [prefs]);

  const isHidden = useCallback(
    (id: string) => prefs.find((pref) => pref.id === id)?.hidden ?? false,
    [prefs]
  );

  const toggleHidden = useCallback((id: string) => {
    setPrefs((previous) =>
      previous.map((pref) => (pref.id === id ? { ...pref, hidden: !pref.hidden } : pref))
    );
  }, []);

  const move = useCallback((id: string, direction: 'up' | 'down') => {
    setPrefs((previous) => {
      const currentIndex = previous.findIndex((pref) => pref.id === id);
      if (currentIndex < 0) return previous;
      const targetIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
      if (targetIndex < 0 || targetIndex >= previous.length) return previous;
      const next = [...previous];
      [next[currentIndex], next[targetIndex]] = [next[targetIndex], next[currentIndex]];
      return next;
    });
  }, []);

  const reset = useCallback(() => {
    setPrefs(menuIds.map((id) => ({ id, hidden: false })));
  }, [idsKey]);

  return { orderMap, isHidden, toggleHidden, move, reset };
}
