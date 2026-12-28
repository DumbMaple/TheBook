import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import type { NavSection } from '../types';

export const CURRENT_TOUR_VERSION = 3;
export const WALKTHROUGH_STORAGE_KEY = 'the_book_walkthrough_version_v3';

export interface WalkthroughStep {
  id: string;
  section: NavSection;
  title: string;
  line: string;
  target: string;
  mobileTarget?: string;
  desktopTarget?: string;
  fallbackTarget?: string;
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

function buildWalkthroughSteps(ctx: TourContextData): WalkthroughStep[] {
  const companion = ctx.companionName || 'Milo';
  return [
    {
      id: 'home-quote-heart',
      section: 'home',
      title: 'Daily quotes',
      line: 'Like any daily quote to turn the heart red.',
      target: 'home-quote-heart',
      fallbackTarget: 'home-quotes',
    },
    {
      id: 'home-today-list',
      section: 'home',
      title: "Today's list",
      line: "Your day's tasks live right here.",
      target: 'home-today-list',
      fallbackTarget: 'home-quick-add',
    },
    {
      id: 'theme-toggle',
      section: 'home',
      title: 'Theme switch',
      line: 'Dark mode is default—tap here anytime to switch themes.',
      target: 'nav-theme-desktop',
      mobileTarget: 'nav-theme-mobile',
      desktopTarget: 'nav-theme-desktop',
    },
    {
      id: 'tasks-new',
      section: 'tasks',
      title: 'Tasks',
      line: 'Schedule tasks with a time for outside-app alerts.',
      target: 'tasks-new',
      fallbackTarget: 'tasks-tabs',
    },
    {
      id: 'diary-dictate',
      section: 'diary',
      title: 'Diary',
      line: 'Write or dictate privately—each page logs your mood.',
      target: 'diary-dictate',
      fallbackTarget: 'diary-tabs',
    },
    {
      id: 'calendar-settings',
      section: 'calendar',
      title: 'Calendar',
      line: 'See tasks, diary titles, and mood dots on any date.',
      target: 'calendar-settings',
      fallbackTarget: 'calendar-modes',
    },
    {
      id: 'calendar-notes',
      section: 'calendar',
      title: 'Monthly notes',
      line: 'Keep quick monthly notes tucked right underneath.',
      target: 'calendar-notes',
    },
    {
      id: 'nav-more-or-sidebar',
      section: 'calendar',
      title: 'Explore more',
      line: 'Open Insights, Connected Apps, and Settings here.',
      target: 'nav-sidebar-links',
      mobileTarget: 'nav-more-mobile',
      desktopTarget: 'nav-sidebar-links',
    },
    {
      id: 'settings-replay',
      section: 'settings',
      title: 'Settings',
      line: 'Manage Spotify, Strava, Screen Time, or replay this tour anytime.',
      target: 'settings-replay-tour',
      fallbackTarget: 'settings-task-alerts',
    },
    {
      id: 'floating-companion',
      section: 'home',
      title: companion,
      line: `Tap ${companion} anytime to chat, send voice notes, or check off tasks.`,
      target: 'home-companion',
    },
    {
      id: 'nav-bell',
      section: 'home',
      title: "Author's Notes",
      line: "Open the bell for short Author's Notes on updates.",
      target: 'nav-bell',
    },
  ];
}

export function readLocalWalkthroughVersion(): number {
  try {
    const raw = localStorage.getItem(WALKTHROUGH_STORAGE_KEY);
    const n = raw ? Number(raw) : 0;
    return Number.isFinite(n) ? n : 0;
  } catch {
    return 0;
  }
}

export function writeLocalWalkthroughVersion(version: number): void {
  try {
    localStorage.setItem(WALKTHROUGH_STORAGE_KEY, String(version));
  } catch {
    // Ignore storage errors gracefully
  }
}

export function clearLocalWalkthroughVersion(): void {
  try {
    localStorage.removeItem(WALKTHROUGH_STORAGE_KEY);
  } catch {
    // Ignore storage errors gracefully
  }
}

// Keep legacy exports referenced gracefully if imported anywhere
export const clearLocalTourSeenPages = clearLocalWalkthroughVersion;

function queryVisibleTarget(targetId: string): { el: HTMLElement; rect: RectBox } | null {
  const nodes = document.querySelectorAll<HTMLElement>(`[data-tour="${targetId}"]`);
  for (const el of nodes) {
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue;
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

function findStepTarget(step: WalkthroughStep): { el: HTMLElement; rect: RectBox } | null {
  const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
  const candidates = [
    isMobile ? step.mobileTarget : step.desktopTarget,
    step.target,
    step.fallbackTarget,
    step.mobileTarget,
    step.desktopTarget,
  ].filter((x): x is string => Boolean(x));

  for (const id of new Set(candidates)) {
    const found = queryVisibleTarget(id);
    if (found) return found;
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
    placement =
      spaceBottom >= tooltipHeight + gap + margin || spaceBottom >= spaceTop ? 'bottom' : 'top';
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
  open,
  currentSection,
  onNavigate,
  contextData,
  onFinish,
}: {
  open: boolean;
  currentSection: NavSection;
  onNavigate: (next: NavSection) => void;
  contextData: TourContextData;
  onFinish: (version: number) => void;
}) {
  const steps = useMemo(() => buildWalkthroughSteps(contextData), [contextData.companionName]);
  const [stepIdx, setStepIdx] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [targetRect, setTargetRect] = useState<RectBox | null>(null);
  const [viewport, setViewport] = useState(() => ({
    vw: typeof window !== 'undefined' ? window.innerWidth : 1280,
    vh: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const [tooltipSize, setTooltipSize] = useState({ w: 304, h: 124 });
  const scrolledRef = useRef<string>('');
  const sentinelPushedRef = useRef(false);

  const currentStep = open ? steps[stepIdx] || null : null;

  const completeWalkthrough = useCallback(() => {
    writeLocalWalkthroughVersion(CURRENT_TOUR_VERSION);
    setStepIdx(0);
    setTargetRect(null);
    onNavigate('home');
    onFinish(CURRENT_TOUR_VERSION);
  }, [onFinish, onNavigate]);

  // Reset to step 0 when walkthrough opens
  useEffect(() => {
    if (open) {
      setStepIdx(0);
      setDirection(1);
      scrolledRef.current = '';
      if (currentSection !== steps[0].section) {
        onNavigate(steps[0].section);
      }
    } else {
      setTargetRect(null);
      sentinelPushedRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Intercept Android Back button while walkthrough is active
  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    if (!sentinelPushedRef.current) {
      window.history.pushState({ ...(window.history.state || {}), __theBookWalkthrough: true }, '');
      sentinelPushedRef.current = true;
    }

    const onPopState = () => {
      if (stepIdx > 0) {
        setDirection(-1);
        setStepIdx((i) => Math.max(0, i - 1));
        window.history.pushState({ ...(window.history.state || {}), __theBookWalkthrough: true }, '');
      } else {
        completeWalkthrough();
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [open, stepIdx, completeWalkthrough]);

  // Auto-navigate to the active step's section and poll up to 1.5s for its real DOM element
  useEffect(() => {
    if (!open || !currentStep) return;

    if (currentSection !== currentStep.section) {
      onNavigate(currentStep.section);
    }

    let cancelled = false;
    let pollTimer: number | null = null;
    let rafId: number | null = null;
    let scrollTimer: number | null = null;
    const startedAt = Date.now();
    setTargetRect(null);

    const resolveTarget = () => {
      if (cancelled) return;
      const found = findStepTarget(currentStep);
      if (found) {
        const { el, rect } = found;
        setViewport({ vw: window.innerWidth, vh: window.innerHeight });
        const offscreen = rect.top < 56 || rect.bottom > window.innerHeight - 64;
        if (offscreen && scrolledRef.current !== currentStep.id) {
          scrolledRef.current = currentStep.id;
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          scrollTimer = window.setTimeout(() => {
            if (cancelled) return;
            const settled = findStepTarget(currentStep);
            if (settled) setTargetRect(settled.rect);
          }, 320);
        } else {
          setTargetRect(rect);
        }
        return;
      }

      if (Date.now() - startedAt < 1500) {
        pollTimer = window.setTimeout(() => {
          rafId = window.requestAnimationFrame(resolveTarget);
        }, 80);
      } else {
        // Never freeze mid-tour if a target is unavailable at this breakpoint/state
        if (direction === 1) {
          if (stepIdx >= steps.length - 1) completeWalkthrough();
          else setStepIdx((i) => Math.min(steps.length - 1, i + 1));
        } else if (stepIdx > 0) {
          setStepIdx((i) => Math.max(0, i - 1));
        }
      }
    };

    // Wait ~260ms for AnimatePresence route transition + layout settle before first measurement
    pollTimer = window.setTimeout(() => {
      rafId = window.requestAnimationFrame(resolveTarget);
    }, 260);

    return () => {
      cancelled = true;
      if (pollTimer) window.clearTimeout(pollTimer);
      if (scrollTimer) window.clearTimeout(scrollTimer);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, currentStep?.id, currentStep?.section]);

  // Keep spotlight & arrow locked accurately during resize, orientation change, and scroll
  useEffect(() => {
    if (!open || !currentStep || !targetRect) return;

    const remeasure = () => {
      setViewport({ vw: window.innerWidth, vh: window.innerHeight });
      const found = findStepTarget(currentStep);
      if (found) setTargetRect(found.rect);
    };

    window.addEventListener('resize', remeasure);
    window.addEventListener('orientationchange', remeasure);
    window.addEventListener('scroll', remeasure, true);

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(remeasure) : null;
    const found = findStepTarget(currentStep);
    if (ro && found) ro.observe(found.el);

    return () => {
      window.removeEventListener('resize', remeasure);
      window.removeEventListener('orientationchange', remeasure);
      window.removeEventListener('scroll', remeasure, true);
      ro?.disconnect();
    };
  }, [open, currentStep, targetRect]);

  useLayoutEffect(() => {
    if (!tooltipRef.current) return;
    const r = tooltipRef.current.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      setTooltipSize({ w: r.width, h: r.height });
    }
  }, [currentStep?.id, viewport.vw, targetRect]);

  if (!open || !currentStep || typeof document === 'undefined') return null;

  const isFirst = stepIdx === 0;
  const isLast = stepIdx >= steps.length - 1;

  const handleNext = () => {
    if (isLast) {
      completeWalkthrough();
    } else {
      setDirection(1);
      setStepIdx((i) => Math.min(steps.length - 1, i + 1));
    }
  };

  const handleBack = () => {
    if (isFirst) return;
    setDirection(-1);
    setStepIdx((i) => Math.max(0, i - 1));
  };

  // Show a soft subtle veil while transitioning to the next page so screen feels calm & continuous
  if (!targetRect) {
    return createPortal(
      <div
        aria-hidden="true"
        className="fixed inset-0 z-[88] bg-black/30 pointer-events-auto transition-opacity duration-150"
      />,
      document.body,
    );
  }

  const maxCardW = Math.min(324, viewport.vw - 24);
  const effectiveW = Math.min(maxCardW, Math.max(248, tooltipSize.w));
  const layout = computeTooltipLayout(targetRect, effectiveW, tooltipSize.h, viewport.vw, viewport.vh);

  const pad = 6;
  const holeTop = Math.max(0, targetRect.top - pad);
  const holeLeft = Math.max(0, targetRect.left - pad);
  const holeRight = Math.min(viewport.vw, targetRect.right + pad);
  const holeBottom = Math.min(viewport.vh, targetRect.bottom + pad);
  const holeWidth = Math.max(0, holeRight - holeLeft);
  const holeHeight = Math.max(0, holeBottom - holeTop);

  const midX = (layout.arrowX1 + layout.arrowX2) / 2;
  const midY = (layout.arrowY1 + layout.arrowY2) / 2;
  const isVertical = layout.placement === 'bottom' || layout.placement === 'top';
  const ctrlX = isVertical ? midX + (layout.arrowX2 >= layout.arrowX1 ? -10 : 10) : midX;
  const ctrlY = isVertical ? midY : midY - 10;

  return createPortal(
    <AnimatePresence>
      <motion.div
        key="thebook-walkthrough-root"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.16 }}
        className="fixed inset-0 z-[88] pointer-events-auto"
        role="dialog"
        aria-modal="false"
        aria-label={`TheBook walkthrough step ${stepIdx + 1} of ${steps.length}`}
      >
        {/* 4-panel spotlight scrim */}
        <div className="fixed inset-x-0 top-0 bg-black/52 transition-all duration-200" style={{ height: holeTop }} />
        <div
          className="fixed left-0 bg-black/52 transition-all duration-200"
          style={{ top: holeTop, width: holeLeft, height: holeHeight }}
        />
        <div
          className="fixed right-0 bg-black/52 transition-all duration-200"
          style={{ top: holeTop, left: holeRight, height: holeHeight }}
        />
        <div className="fixed inset-x-0 bottom-0 bg-black/52 transition-all duration-200" style={{ top: holeBottom }} />

        {/* Highlight ring */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed rounded-2xl border-2 border-[var(--accent-sage)] shadow-[0_0_0_4px_var(--accent-olive-soft)] transition-all duration-200"
          style={{ top: holeTop, left: holeLeft, width: holeWidth, height: holeHeight }}
        />

        {/* Curved theme-matched SVG arrow pointer */}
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
              <path
                d="M1,1 L8,5 L1,9"
                fill="none"
                stroke="var(--accent-sage)"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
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

        {/* Compact callout card */}
        <motion.div
          ref={tooltipRef}
          key={currentStep.id}
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.96 }}
          transition={{ duration: 0.16 }}
          style={{ top: layout.top, left: layout.left, width: maxCardW }}
          className="paper-card fixed z-[89] rounded-2xl p-4 shadow-2xl border border-[var(--border-strong)] space-y-3"
        >
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--accent-sage)] tabular-nums">
                {currentStep.title} · {stepIdx + 1} / {steps.length}
              </span>
              <button
                type="button"
                onClick={completeWalkthrough}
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
            <button
              type="button"
              disabled={isFirst}
              onClick={handleBack}
              className="min-h-[34px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-35"
            >
              Back
            </button>

            <div className="flex items-center gap-1" aria-hidden="true">
              {steps.map((s, idx) => (
                <span
                  key={s.id}
                  className={`h-1 rounded-full transition-all ${
                    idx === stepIdx
                      ? 'w-3.5 bg-[var(--accent-sage)]'
                      : idx < stepIdx
                        ? 'w-1 bg-[var(--accent-sage)]/55'
                        : 'w-1 bg-[var(--border-strong)]'
                  }`}
                />
              ))}
            </div>

            <button
              type="button"
              onClick={handleNext}
              className="min-h-[34px] rounded-xl bg-[var(--accent-olive)] px-4 py-1 text-xs font-medium text-white dark:text-[#090909] hover:opacity-90"
            >
              {isLast ? 'Done' : 'Next'}
            </button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>,
    document.body,
  );
}
