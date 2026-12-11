import { ArrowLeft, ArrowRight, Check, Lock, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { peopleApi, projectsApi } from '@/api';
import { Button, IconButton } from '@/components/ui';
import { useIsAdmin } from '@/lib/auth';
import { cn } from '@/lib/cn';
import { CHAPTERS, type Target } from './chapters';
import { useTour } from './store';

const CARD_W = 380;
const GAP = 14;
const PAD = 8;

type Rect = { top: number; left: number; width: number; height: number };

/** Find the element a step points at. Only visible elements count. */
function findTarget(t: Target): HTMLElement | null {
  const scope = t.in ? document.querySelector(t.in) : document;
  if (!scope) return null;
  const sel = t.sel ?? 'button,a,[role=tab],[role=switch],h1,h2,h3,h4,input,label';
  const needle = t.text?.toLowerCase();
  for (const el of Array.from(scope.querySelectorAll<HTMLElement>(sel))) {
    if (el.closest('[data-tour-ui]')) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    if (needle !== undefined) {
      const label = (el.getAttribute('aria-label') || el.innerText || el.getAttribute('placeholder') || '').trim().toLowerCase();
      if (!label.startsWith(needle)) continue;
    }
    return el;
  }
  return null;
}

/** Resolve ":project" / ":person" route tokens to the first real one. */
async function resolveRoute(route: string): Promise<{ path: string; missing: 'project' | 'person' | null }> {
  if (route.includes(':project')) {
    const list = await projectsApi.list().catch(() => []);
    const p = list.find((x) => x.status !== 'archived') ?? list[0];
    return p ? { path: route.replace(':project', String(p.id)), missing: null } : { path: '/projects', missing: 'project' };
  }
  if (route.includes(':person')) {
    const list = await peopleApi.list().catch(() => []);
    const p = list.find((x) => x.active) ?? list[0];
    return p ? { path: route.replace(':person', String(p.id)), missing: null } : { path: '/people', missing: 'person' };
  }
  return { path: route, missing: null };
}

function place(rect: Rect | null, card: { w: number; h: number }) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const w = Math.min(card.w, vw - 24);
  if (!rect) return { top: Math.max(16, (vh - card.h) / 2), left: (vw - w) / 2, w };
  const clampL = (l: number) => Math.min(Math.max(12, l), vw - w - 12);
  const clampT = (t: number) => Math.min(Math.max(12, t), vh - card.h - 12);
  const below = rect.top + rect.height + PAD + GAP;
  const above = rect.top - PAD - GAP - card.h;
  const right = rect.left + rect.width + PAD + GAP;
  const left = rect.left - PAD - GAP - w;
  if (below + card.h <= vh - 12) return { top: below, left: clampL(rect.left), w };
  if (above >= 12) return { top: above, left: clampL(rect.left), w };
  if (right + w <= vw - 12) return { top: clampT(rect.top), left: right, w };
  if (left >= 12) return { top: clampT(rect.top), left, w };
  // Huge target: put the card inside it, bottom-right.
  return { top: clampT(vh - card.h - 24), left: clampL(vw - w - 24), w };
}

export function TourOverlay() {
  const { run, next, back, stop } = useTour();
  const isAdmin = useIsAdmin();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [rect, setRect] = useState<Rect | null>(null);
  const [searching, setSearching] = useState(false);
  const [missing, setMissing] = useState<'project' | 'person' | null>(null);
  const [cardSize, setCardSize] = useState({ w: CARD_W, h: 220 });
  const cardRef = useRef<HTMLDivElement>(null);
  const elRef = useRef<HTMLElement | null>(null);

  const chapter = run ? CHAPTERS[run.chapter] : null;
  const step = chapter && run ? chapter.steps[run.step] : null;
  const skip = !!step?.only && (step.only === 'admin') !== isAdmin;

  // Steps meant for the other role are skipped in the direction of travel.
  useEffect(() => {
    if (!run || !skip) return;
    if (run.dir === 1) next();
    else back();
  }, [run, skip, next, back]);

  // Navigate, then wait for the target to appear.
  useEffect(() => {
    if (!step || skip) return;
    let cancelled = false;
    let poll: number | undefined;
    elRef.current = null;
    setRect(null);
    setSearching(!!step.target);
    (async () => {
      let miss: typeof missing = null;
      if (step.route) {
        const r = await resolveRoute(step.route);
        if (cancelled) return;
        miss = r.missing;
        if (r.path !== window.location.pathname) navigate(r.path);
      }
      setMissing(miss);
      if (!step.target || miss) return setSearching(false);
      const started = Date.now();
      const look = () => {
        if (cancelled) return;
        const el = findTarget(step.target!);
        if (el) {
          elRef.current = el;
          const r = el.getBoundingClientRect();
          if (r.top < 70 || r.bottom > window.innerHeight - 40) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
          setSearching(false);
          return;
        }
        // Admin-only controls won't appear for view-only users: give up quickly and show the unlock hint.
        if (Date.now() - started > (step.admin && !isAdmin ? 500 : 3000)) return setSearching(false);
        poll = window.setTimeout(look, 120);
      };
      poll = window.setTimeout(look, 150);
    })();
    return () => {
      cancelled = true;
      window.clearTimeout(poll);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, skip, isAdmin]);

  // Follow the target as the page scrolls, resizes or animates.
  useEffect(() => {
    if (!step) return;
    let raf = 0;
    const tick = () => {
      const el = elRef.current;
      if (el && el.isConnected) {
        const r = el.getBoundingClientRect();
        setRect((prev) =>
          prev && Math.abs(prev.top - r.top) < 0.5 && Math.abs(prev.left - r.left) < 0.5 && Math.abs(prev.width - r.width) < 0.5 && Math.abs(prev.height - r.height) < 0.5
            ? prev
            : { top: r.top, left: r.left, width: r.width, height: r.height },
        );
      } else if (el) {
        elRef.current = findTarget(step.target!) ;
        if (!elRef.current) setRect(null);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [step, pathname]);

  useLayoutEffect(() => {
    const c = cardRef.current;
    if (c) setCardSize((s) => (Math.abs(s.h - c.offsetHeight) > 1 ? { w: CARD_W, h: c.offsetHeight } : s));
  });

  // Keyboard: → / Enter next, ← back, Esc close.
  useEffect(() => {
    if (!run) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); stop(); }
      else if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); next(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); back(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [run, next, back, stop]);

  useEffect(() => {
    if (run) cardRef.current?.focus({ preventScroll: true });
  }, [run]);

  if (!run || !chapter || !step || skip) return null;

  const shown = searching ? null : rect;
  const pos = place(shown, cardSize);
  const lastStep = run.step === chapter.steps.length - 1;
  const lastChapter = run.chapter === CHAPTERS.length - 1;
  const nextLabel = !lastStep ? 'Next' : run.full && !lastChapter ? `Next: ${CHAPTERS[run.chapter + 1].title}` : 'Finish';
  const firstOverall = run.step === 0 && (!run.full || run.chapter === 0);
  const needsUnlock = step.admin && !isAdmin && !!step.target && !shown && !searching && !missing;
  const Icon = chapter.icon;

  return createPortal(
    <div data-tour-ui className="fixed inset-0 z-[80]" role="dialog" aria-modal="true" aria-label={`Tutorial: ${chapter.title}`}>
      {/* Click shield: the page stays put while the tour runs. */}
      <div className="absolute inset-0" onClick={(e) => e.stopPropagation()} />
      {shown ? (
        <div
          className="pointer-events-none absolute rounded-xl ring-2 ring-accent transition-all duration-300 ease-out"
          style={{
            top: shown.top - PAD,
            left: shown.left - PAD,
            width: shown.width + PAD * 2,
            height: shown.height + PAD * 2,
            boxShadow: '0 0 0 9999px rgb(0 0 0 / 0.58), 0 0 24px 2px rgb(var(--accent) / 0.35)',
          }}
        />
      ) : (
        <div className="pointer-events-none absolute inset-0 bg-black/60 transition-opacity duration-300" />
      )}

      <div
        ref={cardRef}
        tabIndex={-1}
        className="pf-tour-card absolute rounded-2xl border border-border bg-surface p-5 shadow-pop focus:outline-none"
        style={{ top: pos.top, left: pos.left, width: pos.w, transition: 'top 300ms ease-out, left 300ms ease-out' }}
      >
        <div className="mb-3 flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent/15 text-accent">
            <Icon className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1 text-[0.6875rem] font-semibold uppercase tracking-[0.1em] text-muted">
            {chapter.title}
            {run.full && <span className="ml-1.5 font-normal normal-case tracking-normal text-muted/70">· chapter {run.chapter + 1} of {CHAPTERS.length}</span>}
          </div>
          <IconButton label="Close tutorial" size="sm" onClick={stop} className="-mr-1.5">
            <X className="h-4 w-4" />
          </IconButton>
        </div>

        <h3 className="text-[1.0625rem] font-semibold tracking-tight text-text">{step.title}</h3>
        <div className="mt-1.5 text-[0.875rem] leading-relaxed text-muted">{step.body}</div>

        {missing && (
          <p className="mt-3 rounded-lg bg-accent-2/10 px-3 py-2 text-[0.8125rem] text-accent-2">
            You don't have any {missing === 'project' ? 'projects' : 'people'} yet, so there's nothing to point at. Create one and replay this chapter to see it live.
          </p>
        )}
        {needsUnlock && (
          <p className="mt-3 flex items-start gap-2 rounded-lg bg-surface-2 px-3 py-2 text-[0.8125rem] text-muted">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            This control appears once you unlock admin mode (the lock icon at the top right).
          </p>
        )}

        <div className="mt-4 flex items-center gap-3">
          <div className="flex flex-1 flex-wrap gap-1" aria-label={`Step ${run.step + 1} of ${chapter.steps.length}`}>
            {chapter.steps.map((_, i) => (
              <span key={i} className={cn('h-1.5 rounded-full transition-all', i === run.step ? 'w-4 bg-accent' : i < run.step ? 'w-1.5 bg-accent/50' : 'w-1.5 bg-border')} />
            ))}
          </div>
          {!firstOverall && (
            <Button variant="ghost" size="sm" leftIcon={<ArrowLeft className="h-3.5 w-3.5" />} onClick={back}>
              Back
            </Button>
          )}
          <Button
            variant="primary"
            size="sm"
            rightIcon={lastStep && !(run.full && !lastChapter) ? <Check className="h-3.5 w-3.5" /> : <ArrowRight className="h-3.5 w-3.5" />}
            onClick={next}
          >
            {nextLabel}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
