import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import type { NavSection } from '../types';

export const CURRENT_TOUR_VERSION = 2;
export const TOUR_STORAGE_KEY = 'the_book_tour_seen_pages_v2';

export interface TourStep {
  id: string;
  target: string; // matches [data-tour="<target>"]
  title: string;
  line: string; // strictly 1 short plain line
  skipWhen?: (ctx: TourContextData) => boolean;
}

export interface TourContextData {
  tasksCount: number;
  diaryCount: number;
  habitsCount: number;
  companionName: string;
}

type Placement = 'bottom' | 'top' | 'right' | 'left';

interface RectBox {
  top: number;
  left: number;
  width: number;
  height: number;
  right: number;
  bottom: number;
}

const SUPPORTED_TOUR_PAGES = new Set<NavSection>([
  'home',
  'tasks',
  'diary',
  'calendar',
  'spotify',
  'settings',
]);

function buildPageSteps(page: NavSection, ctx: TourContextData): TourStep[] {
  const companion = ctx.companionName || 'Milo';
  switch (page) {
    case 'home':
      return [
        {
          id: 'home-add-task',
          target: 'home-add-task',
          title: 'Add a task',
          line:
            ctx.tasksCount > 0
              ? 'Add a new task with a time for background alerts anytime.'
              : 'Add your first task with a time to get alerts outside the app.',
        },
        {
          id: 'home-quick-add',
          target: 'home-quick-add',
          title: 'Quick capture',
          line: 'Type here and tap Add to save something for today fast.',
          skipWhen: (c) => c.tasksCount >= 5,
        },
        {
          id: 'home-quotes',
          target: 'home-quotes',
          title: 'Daily notes',
          line: 'Fresh quotes every midnight—tap the heart to save favorites.',
        },
        {
          id: 'home-companion',
          target: 'home-companion',
          title: companion,
          line: `Tap ${companion} anytime to chat, send voice notes, or check off tasks.`,
        },
      ];
    case 'tasks':
      return [
        {
          id: 'tasks-new',
          target: 'tasks-new',
          title: 'New task',
          line: 'Set a date and time to trigger an outside-app alert.',
        },
        {
          id: 'tasks-tabs',
          target: 'tasks-tabs',
          title: 'Task views',
          line: 'Switch between Today, Upcoming, Completed, and Habits here.',
        },
        {
          id: 'tasks-filters',
          target: 'tasks-filters',
          title: 'Search & filter',
          line: 'Quickly narrow tasks by status, category, or priority.',
        },
      ];
    case 'diary':
      return [
        {
          id: 'diary-tabs',
          target: 'diary-tabs',
          title: 'Your diary',
          line: 'Jump between Journal entries, Mood calendar, and Memories.',
        },
        {
          id: 'diary-mood',
          target: 'diary-mood',
          title: 'Mood color',
          line: 'Pick a mood to add its color dot onto your calendar.',
        },
        {
          id: 'diary-dictate',
          target: 'diary-dictate',
          title: 'Voice typing',
          line: 'Speak your thoughts straight into editable text.',
        },
      ];
    case 'calendar':
      return [
        {
          id: 'calendar-modes',
          target: 'calendar-modes',
          title: 'Calendar views',
          line: 'Flip between Monthly, Weekly, and Yearly layouts here.',
        },
        {
          id: 'calendar-settings',
          target: 'calendar-settings',
          title: 'Display filter',
          line: 'Choose whether to show Tasks, Diary entries, or Both.',
        },
        {
          id: 'calendar-notes',
          target: 'calendar-notes',
          title: 'Monthly notes',
          line: 'Jot freeform reminders or intentions for the month.',
        },
      ];
    case 'spotify':
      return [
        {
          id: 'spotify-tabs',
          target: 'spotify-tabs',
          title: 'Spotify tabs',
          line: 'Explore your Overview, listening Insights, and Alarms.',
        },
        {
          id: 'spotify-menu',
          target: 'spotify-menu',
          title: 'Spotify menu',
          line: 'Sync your listening data or manage connection settings here.',
        },
      ];
    case 'settings':
      return [
        {
          id: 'settings-task-alerts',
          target: 'settings-task-alerts',
          title: 'Task alerts',
          line: 'Turn on background push alerts for scheduled tasks here.',
        },
        {
          id: 'settings-appearance',
          target: 'settings-appearance',
          title: 'Appearance',
          line: 'Switch between Black dark mode and calm Light mode anytime.',
        },
        {
          id: 'settings-replay-tour',
          target: 'settings-replay-tour',
          title: 'Replay guides',
          line: 'Tap here anytime to show these arrows on every page again.',
        },
      ];
    default:
      return [];
  }
}

export function readLocalTourSeenPages(): Record<string, number> {
  try {
    const raw = localStorage.getItem(TOUR_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'number' && Number.isFinite(v)) clean[k] = v;
    }
    return clean;
  } catch {
    return {};
  }
}

export function writeLocalTourSeenPages(map: Record<string, number>): void {
  try {
    localStorage.setItem(TOUR_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors gracefully
  }
}

export function clearLocalTourSeenPages(): void {
  try {
    localStorage.removeItem(TOUR_STORAGE_KEY);
  } catch {
    // Ignore storage errors gracefully
  }
}

function measureVisibleTarget(targetId: string): { el: HTMLElement; rect: RectBox } | null {
  const nodes = document.querySelectorAll<HTMLElement>(`[data-tour="${targetId}"]`);
  for (const el of nodes) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      return {
        el,
        rect: {
          top: r.top,
          left: r.left,
          width: r.width,
          height: r.height,
          right: r.right,
          bottom: r.bottom,
        },
      };
    }
  }
  return null;
}

function computeTooltipLayout(
  target: RectBox,
  tooltipWidth: number,
  tooltipHeight: number,
  vw: number,
  vh: number,
): {
  placement: Placement;
  top: number;
  left: number;
  arrowX1: number;
  arrowY1: number;
  arrowX2: number;
  arrowY2: number;
} {
  const margin = 12;
  const gap = 36;
  const pad = 6;
  const cx = target.left + target.width / 2;
  const cy = target.top + target.height / 2;

  const spaceBottom = vh - (target.bottom + pad);
  const spaceTop = target.top - pad;
  const spaceRight = vw - (target.right + pad);
  const spaceLeft = target.left - pad;

  let placement: Placement = 'bottom';
  if (vw >= 768) {
    if (spaceBottom >= tooltipHeight + gap + margin) placement = 'bottom';
    else if (spaceTop >= tooltipHeight + gap + margin) placement = 'top';
    else if (spaceRight >= tooltipWidth + gap + margin) placement = 'right';
    else if (spaceLeft >= tooltipWidth + gap + margin) placement = 'left';
    else placement = spaceBottom >= spaceTop ? 'bottom' : 'top';
  } else {
    // On narrow phones prefer vertical stacking so the card stays wide and readable
    placement = spaceBottom >= tooltipHeight + gap + margin || spaceBottom >= spaceTop ? 'bottom' : 'top';
  }

  let left = Math.max(margin, Math.min(vw - tooltipWidth - margin, cx - tooltipWidth / 2));
  let top = Math.max(margin, Math.min(vh - tooltipHeight - margin, cy - tooltipHeight / 2));

  if (placement === 'bottom') {
    top = Math.min(vh - tooltipHeight - margin, target.bottom + pad + gap);
  } else if (placement === 'top') {
    top = Math.max(margin, target.top - pad - gap - tooltipHeight);
  } else if (placement === 'right') {
    left = Math.min(vw - tooltipWidth - margin, target.right + pad + gap);
  } else {
    left = Math.max(margin, target.left - pad - gap - tooltipWidth);
  }

  // Clamp arrow endpoints directly from callout card edge → target edge
  let arrowX1 = cx;
  let arrowY1 = top;
  let arrowX2 = cx;
  let arrowY2 = target.bottom + pad;

  if (placement === 'bottom') {
    arrowX1 = Math.max(left + 28, Math.min(left + tooltipWidth - 28, cx));
    arrowY1 = top - 2;
    arrowX2 = Math.max(target.left + 8, Math.min(target.right - 8, cx));
    arrowY2 = target.bottom + pad + 4;
  } else if (placement === 'top') {
    arrowX1 = Math.max(left + 28, Math.min(left + tooltipWidth - 28, cx));
    arrowY1 = top + tooltipHeight + 2;
    arrowX2 = Math.max(target.left + 8, Math.min(target.right - 8, cx));
    arrowY2 = target.top - pad - 4;
  } else if (placement === 'right') {
    arrowX1 = left - 2;
    arrowY1 = Math.max(top + 24, Math.min(top + tooltipHeight - 24, cy));
    arrowX2 = target.right + pad + 4;
    arrowY2 = Math.max(target.top + 8, Math.min(target.bottom - 8, cy));
  } else {
    arrowX1 = left + tooltipWidth + 2;
    arrowY1 = Math.max(top + 24, Math.min(top + tooltipHeight - 24, cy));
    arrowX2 = target.left - pad - 4;
    arrowY2 = Math.max(target.top + 8, Math.min(target.bottom - 8, cy));
  }

  return { placement, top, left, arrowX1, arrowY1, arrowX2, arrowY2 };
}

export function PagePointerTour({
  section,
  blocked = false,
  profileTourSeenPages,
  contextData,
  onMarkPageSeen,
}: {
  section: NavSection;
  blocked?: boolean;
  profileTourSeenPages?: Record<string, number>;
  contextData: TourContextData;
  onMarkPageSeen: (pageId: NavSection, version: number) => void;
}) {
  const [localSeen, setLocalSeen] = useState<Record<string, number>>(() => readLocalTourSeenPages());
  const [activePage, setActivePage] = useState<NavSection | null>(null);
  const [availableSteps, setAvailableSteps] = useState<TourStep[]>([]);
  const [stepIdx, setStepIdx] = useState(0);
  const [targetRect, setTargetRect] = useState<RectBox | null>(null);
  const [viewport, setViewport] = useState(() => ({
    vw: typeof window !== 'undefined' ? window.innerWidth : 1280,
    vh: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const [tooltipSize, setTooltipSize] = useState({ w: 296, h: 118 });
  const scrolledStepRef = useRef<string>('');

  // Merge localStorage + Firestore versions so everyone gets version 2 automatically on first visit
  const seenVersionForSection = useMemo(() => {
    const localV = localSeen[section] ?? 0;
    const remoteV = profileTourSeenPages?.[section] ?? 0;
    return Math.max(localV, remoteV);
  }, [localSeen, profileTourSeenPages, section]);

  // Keep local state synced when Settings clears tourSeenPages for replay
  useEffect(() => {
    if (profileTourSeenPages && Object.keys(profileTourSeenPages).length === 0) {
      const freshLocal = readLocalTourSeenPages();
      if (Object.keys(freshLocal).length === 0) {
        setLocalSeen({});
      }
    }
  }, [profileTourSeenPages]);

  const finishPage = useCallback(
    (pageId: NavSection) => {
      const nextMap = { ...readLocalTourSeenPages(), [pageId]: CURRENT_TOUR_VERSION };
      writeLocalTourSeenPages(nextMap);
      setLocalSeen(nextMap);
      setActivePage(null);
      setAvailableSteps([]);
      setTargetRect(null);
      onMarkPageSeen(pageId, CURRENT_TOUR_VERSION);
    },
    [onMarkPageSeen],
  );

  // Trigger tour for the current page after layout settles (~300ms)
  useEffect(() => {
    if (blocked || !SUPPORTED_TOUR_PAGES.has(section)) {
      setActivePage(null);
      setTargetRect(null);
      return;
    }

    if (seenVersionForSection >= CURRENT_TOUR_VERSION) {
      setActivePage(null);
      setTargetRect(null);
      return;
    }

    const timer = window.setTimeout(() => {
      const rawSteps = buildPageSteps(section, contextData).filter(
        (step) => !step.skipWhen || !step.skipWhen(contextData),
      );
      const present = rawSteps.filter((step) => Boolean(measureVisibleTarget(step.target)));
      if (present.length === 0) {
        return;
      }
      scrolledStepRef.current = '';
      setAvailableSteps(present);
      setStepIdx(0);
      setActivePage(section);
    }, 300);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section, blocked, seenVersionForSection]);

  const currentStep = activePage === section ? availableSteps[stepIdx] || null : null;

  const updateMeasurement = useCallback(
    (allowScroll: boolean) => {
      if (!currentStep) {
        setTargetRect(null);
        return;
      }
      const found = measureVisibleTarget(currentStep.target);
      if (!found) {
        setTargetRect(null);
        return;
      }
      const { el, rect } = found;
      setViewport({ vw: window.innerWidth, vh: window.innerHeight });
      const offscreen = rect.top < 64 || rect.bottom > window.innerHeight - 80;
      if (allowScroll && offscreen && scrolledStepRef.current !== currentStep.id) {
        scrolledStepRef.current = currentStep.id;
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        window.setTimeout(() => {
          const updated = measureVisibleTarget(currentStep.target);
          if (updated) setTargetRect(updated.rect);
        }, 360);
        return;
      }
      setTargetRect(rect);
    },
    [currentStep],
  );

  useEffect(() => {
    if (!currentStep) return;
    updateMeasurement(true);

    const onChange = () => updateMeasurement(false);
    window.addEventListener('resize', onChange);
    window.addEventListener('orientationchange', onChange);
    window.addEventListener('scroll', onChange, true);

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onChange) : null;
    const found = measureVisibleTarget(currentStep.target);
    if (ro && found) ro.observe(found.el);

    return () => {
      window.removeEventListener('resize', onChange);
      window.removeEventListener('orientationchange', onChange);
      window.removeEventListener('scroll', onChange, true);
      ro?.disconnect();
    };
  }, [currentStep, updateMeasurement]);

  useLayoutEffect(() => {
    if (!tooltipRef.current) return;
    const r = tooltipRef.current.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      setTooltipSize({ w: r.width, h: r.height });
    }
  }, [currentStep?.id, viewport.vw, targetRect]);

  if (!activePage || !currentStep || !targetRect || typeof document === 'undefined') return null;

  const isLast = stepIdx >= availableSteps.length - 1;
  const maxCardW = Math.min(312, viewport.vw - 24);
  const effectiveW = Math.min(maxCardW, Math.max(240, tooltipSize.w));
  const layout = computeTooltipLayout(targetRect, effectiveW, tooltipSize.h, viewport.vw, viewport.vh);

  const pad = 6;
  const holeTop = Math.max(0, targetRect.top - pad);
  const holeLeft = Math.max(0, targetRect.left - pad);
  const holeRight = Math.min(viewport.vw, targetRect.right + pad);
  const holeBottom = Math.min(viewport.vh, targetRect.bottom + pad);
  const holeWidth = Math.max(0, holeRight - holeLeft);
  const holeHeight = Math.max(0, holeBottom - holeTop);

  // Subtle curved SVG arrow path connecting callout card → target element
  const midX = (layout.arrowX1 + layout.arrowX2) / 2;
  const midY = (layout.arrowY1 + layout.arrowY2) / 2;
  const isVertical = layout.placement === 'bottom' || layout.placement === 'top';
  const ctrlX = isVertical ? midX + (layout.arrowX2 >= layout.arrowX1 ? -10 : 10) : midX;
  const ctrlY = isVertical ? midY : midY - 10;

  const handleNext = () => {
    if (isLast) {
      finishPage(activePage);
    } else {
      setStepIdx((i) => Math.min(availableSteps.length - 1, i + 1));
    }
  };

  return createPortal(
    <AnimatePresence>
      <motion.div
        key={`pointer-tour-${activePage}`}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.18 }}
        className="fixed inset-0 z-[88] pointer-events-auto"
        role="dialog"
        aria-modal="false"
        aria-label={`Guide for ${activePage}`}
      >
        {/* 4-panel dim scrim leaving the real highlighted element crisp & uncovered */}
        <div
          className="fixed inset-x-0 top-0 bg-black/52 transition-all duration-200"
          style={{ height: holeTop }}
        />
        <div
          className="fixed left-0 bg-black/52 transition-all duration-200"
          style={{ top: holeTop, width: holeLeft, height: holeHeight }}
        />
        <div
          className="fixed right-0 bg-black/52 transition-all duration-200"
          style={{ top: holeTop, left: holeRight, height: holeHeight }}
        />
        <div
          className="fixed inset-x-0 bottom-0 bg-black/52 transition-all duration-200"
          style={{ top: holeBottom }}
        />

        {/* Crisp highlight frame around target */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed rounded-2xl border-2 border-[var(--accent-sage)] shadow-[0_0_0_4px_var(--accent-olive-soft)] transition-all duration-200"
          style={{
            top: holeTop,
            left: holeLeft,
            width: holeWidth,
            height: holeHeight,
          }}
        />

        {/* Theme-matched SVG arrow connecting callout card directly to target */}
        <svg
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 h-full w-full"
          viewBox={`0 0 ${viewport.vw} ${viewport.vh}`}
        >
          <defs>
            <marker
              id="thebook-tour-arrowhead"
              markerWidth="10"
              markerHeight="10"
              refX="7"
              refY="5"
              orient="auto"
            >
              <path d="M1,1 L8,5 L1,9" fill="none" stroke="var(--accent-sage)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </marker>
          </defs>
          <path
            d={`M ${layout.arrowX1} ${layout.arrowY1} Q ${ctrlX} ${ctrlY} ${layout.arrowX2} ${layout.arrowY2}`}
            fill="none"
            stroke="var(--accent-sage)"
            strokeWidth="2.2"
            strokeLinecap="round"
            markerEnd="url(#thebook-tour-arrowhead)"
          />
        </svg>

        {/* Compact callout card: strictly 1 short line + OK + Skip */}
        <motion.div
          ref={tooltipRef}
          key={currentStep.id}
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.96 }}
          transition={{ duration: 0.16 }}
          style={{
            top: layout.top,
            left: layout.left,
            width: maxCardW,
          }}
          className="paper-card fixed z-[89] rounded-2xl p-4 shadow-2xl border border-[var(--border-strong)] space-y-3"
        >
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--accent-sage)] tabular-nums">
                {currentStep.title} · {stepIdx + 1}/{availableSteps.length}
              </span>
              <button
                type="button"
                onClick={() => finishPage(activePage)}
                className="text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] px-1"
              >
                Skip
              </button>
            </div>
            <p className="text-[13px] leading-snug text-[var(--text-primary)]">
              {currentStep.line}
            </p>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1" aria-hidden="true">
              {availableSteps.map((s, idx) => (
                <span
                  key={s.id}
                  className={`h-1.5 rounded-full transition-all ${
                    idx === stepIdx ? 'w-4 bg-[var(--accent-sage)]' : 'w-1.5 bg-[var(--border-strong)]'
                  }`}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={handleNext}
              className="min-h-[34px] rounded-xl bg-[var(--accent-olive)] px-4 py-1 text-xs font-medium text-white dark:text-[#090909] hover:opacity-90"
            >
              {isLast ? 'Done' : 'OK'}
            </button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>,
    document.body,
  );
}
