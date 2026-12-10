import { useEffect } from 'react';

/** `combo` like "mod+k", "shift+?", "g d". "mod" = Ctrl on Win/Linux, ⌘ on macOS. */
export function useHotkey(combo: string, handler: (e: KeyboardEvent) => void, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    const parts = combo.toLowerCase().split('+');
    const key = parts.pop()!;
    const fn = (e: KeyboardEvent) => {
      const mod = parts.includes('mod');
      if (mod && !(e.metaKey || e.ctrlKey)) return;
      if (parts.includes('shift') && !e.shiftKey) return;
      if (parts.includes('alt') && !e.altKey) return;
      if (e.key.toLowerCase() !== key) return;
      if (!mod) {
        const el = e.target as HTMLElement | null;
        if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))) return;
      }
      handler(e);
    };
    window.addEventListener('keydown', fn);
    return () => window.removeEventListener('keydown', fn);
  }, [combo, handler, enabled]);
}

export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
export const modKeyLabel = isMac ? '⌘' : 'Ctrl';
