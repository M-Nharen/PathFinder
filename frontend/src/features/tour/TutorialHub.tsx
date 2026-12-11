import { Check, GraduationCap, PlayCircle, RotateCcw } from 'lucide-react';
import { useEffect } from 'react';
import { Button, Modal } from '@/components/ui';
import { cn } from '@/lib/cn';
import { CHAPTERS } from './chapters';
import { tourSeen, useTour } from './store';
import { TourOverlay } from './TourOverlay';

function Hub() {
  const { hubOpen, welcome, done, closeHub, start, startFull, resetProgress } = useTour();
  const total = CHAPTERS.reduce((n, c) => n + c.steps.length, 0);
  return (
    <Modal
      open={hubOpen}
      onClose={closeHub}
      size="lg"
      title={
        <span className="flex items-center gap-2">
          <GraduationCap className="h-5 w-5 text-accent" />
          {welcome ? 'Welcome to PathFinder!' : 'Tutorial'}
        </span>
      }
      description={
        welcome
          ? 'Take a quick guided tour of every feature, or jump into one topic. You can reopen this anytime from Tutorial in the sidebar.'
          : `Guided walkthroughs that point at the real screens. ${CHAPTERS.length} chapters, about ${Math.round(total / 6)} minutes in total.`
      }
      footer={
        <>
          {done.length > 0 && (
            <Button variant="ghost" size="sm" leftIcon={<RotateCcw className="h-3.5 w-3.5" />} onClick={resetProgress} className="mr-auto">
              Reset progress
            </Button>
          )}
          <Button variant="secondary" onClick={closeHub}>
            {welcome ? 'Maybe later' : 'Close'}
          </Button>
          <Button variant="primary" leftIcon={<PlayCircle className="h-4 w-4" />} onClick={startFull} data-autofocus>
            Start full tour
          </Button>
        </>
      }
    >
      <ul className="-mx-2 grid gap-1 sm:grid-cols-2">
        {CHAPTERS.map((c, i) => {
          const isDone = done.includes(c.id);
          const Icon = c.icon;
          return (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => start(c.id)}
                className="group flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <span className={cn('mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', isDone ? 'bg-success/15 text-success' : 'bg-accent/10 text-accent')}>
                  {isDone ? <Check className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2 text-[0.875rem] font-medium text-text">
                    <span className="text-muted/70 tabular-nums">{i + 1}.</span>
                    {c.title}
                    <span className="ml-auto text-[0.6875rem] font-normal text-muted/70">{c.steps.length} steps</span>
                  </span>
                  <span className="mt-0.5 block text-[0.8125rem] leading-snug text-muted">{c.blurb}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}

/** Mounted once in AppShell: hub + running tour + first-visit welcome. */
export function TourRoot() {
  const openHub = useTour((s) => s.openHub);
  useEffect(() => {
    if (tourSeen()) return;
    const t = window.setTimeout(() => openHub(true), 900);
    return () => window.clearTimeout(t);
  }, [openHub]);
  return (
    <>
      <Hub />
      <TourOverlay />
    </>
  );
}
