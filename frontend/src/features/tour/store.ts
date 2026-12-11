import { create } from 'zustand';
import { CHAPTERS } from './chapters';

const DONE_KEY = 'pf-tour-done';
const SEEN_KEY = 'pf-tour-seen';

function readDone(): string[] {
  try {
    return JSON.parse(localStorage.getItem(DONE_KEY) ?? '[]');
  } catch {
    return [];
  }
}
function writeDone(ids: string[]) {
  try {
    localStorage.setItem(DONE_KEY, JSON.stringify(ids));
  } catch {
    /* storage unavailable — progress just isn't remembered */
  }
}

export function tourSeen(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return true;
  }
}
export function markTourSeen() {
  try {
    localStorage.setItem(SEEN_KEY, '1');
  } catch {
    /* ignore */
  }
}

interface TourState {
  /** Tutorial hub (chapter picker) visible. */
  hubOpen: boolean;
  /** Hub opened automatically on first visit: shows the welcome copy. */
  welcome: boolean;
  /** Running tour; null when idle. */
  run: { chapter: number; step: number; full: boolean; dir: 1 | -1 } | null;
  done: string[];
  openHub: (welcome?: boolean) => void;
  closeHub: () => void;
  start: (chapterId: string, full?: boolean) => void;
  startFull: () => void;
  next: () => void;
  back: () => void;
  stop: () => void;
  resetProgress: () => void;
}

export const useTour = create<TourState>((set, get) => ({
  hubOpen: false,
  welcome: false,
  run: null,
  done: readDone(),
  openHub: (welcome = false) => {
    markTourSeen();
    set({ hubOpen: true, welcome, run: null });
  },
  closeHub: () => {
    markTourSeen();
    set({ hubOpen: false, welcome: false });
  },
  start: (chapterId, full = false) => {
    const chapter = Math.max(0, CHAPTERS.findIndex((c) => c.id === chapterId));
    markTourSeen();
    set({ hubOpen: false, welcome: false, run: { chapter, step: 0, full, dir: 1 } });
  },
  startFull: () => get().start(CHAPTERS[0].id, true),
  next: () => {
    const r = get().run;
    if (!r) return;
    const ch = CHAPTERS[r.chapter];
    if (r.step < ch.steps.length - 1) return set({ run: { ...r, step: r.step + 1, dir: 1 } });
    // Chapter finished.
    const done = Array.from(new Set([...get().done, ch.id]));
    writeDone(done);
    if (r.full && r.chapter < CHAPTERS.length - 1) return set({ done, run: { chapter: r.chapter + 1, step: 0, full: true, dir: 1 } });
    set({ done, run: null, hubOpen: !r.full });
  },
  back: () => {
    const r = get().run;
    if (!r) return;
    if (r.step > 0) return set({ run: { ...r, step: r.step - 1, dir: -1 } });
    if (r.full && r.chapter > 0) return set({ run: { ...r, chapter: r.chapter - 1, step: CHAPTERS[r.chapter - 1].steps.length - 1, dir: -1 } });
    // Already at the very first step: a skipped first step must still move forward.
    if (r.dir === -1) set({ run: { ...r, dir: 1 } });
  },
  stop: () => set({ run: null }),
  resetProgress: () => {
    writeDone([]);
    set({ done: [] });
  },
}));
