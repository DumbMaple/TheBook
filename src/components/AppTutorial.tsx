import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell,
  BookOpen,
  CalendarDays,
  CheckSquare,
  Home,
  MessageCircle,
  Moon,
} from 'lucide-react';

export const CURRENT_TUTORIAL_VERSION = 1;
export const TUTORIAL_STORAGE_KEY = 'the_book_tutorial_seen_v1';

interface TutorialStep {
  id: string;
  title: string;
  line: string;
  icon: React.ComponentType<{ className?: string }>;
}

function buildSteps(companionName: string): TutorialStep[] {
  return [
    {
      id: 'theme',
      title: 'Theme',
      line: 'Dark mode is on by default—tap the moon/sun icon anytime to switch.',
      icon: Moon,
    },
    {
      id: 'home',
      title: 'Home',
      line: "See today's quote, tasks, habits, and gentle reminders at a glance.",
      icon: Home,
    },
    {
      id: 'tasks',
      title: 'Tasks',
      line: 'Create, prioritize, and check off your to-dos and daily habits.',
      icon: CheckSquare,
    },
    {
      id: 'diary',
      title: 'Diary & Voice',
      line: 'Write or dictate privately—each entry adds your mood to the calendar.',
      icon: BookOpen,
    },
    {
      id: 'calendar',
      title: 'Calendar',
      line: 'Tap any date to see tasks, diary titles, and mood dots.',
      icon: CalendarDays,
    },
    {
      id: 'companion',
      title: companionName,
      line: `Tap ${companionName} at the bottom-right anytime to chat, send voice notes, or check off tasks.`,
      icon: MessageCircle,
    },
    {
      id: 'bell',
      title: 'Bell icon',
      line: "Open the bell for reminders and short Author's Notes on updates.",
      icon: Bell,
    },
  ];
}

export function readLocalTutorialVersion(): number {
  try {
    const raw = localStorage.getItem(TUTORIAL_STORAGE_KEY);
    const n = raw ? Number(raw) : 0;
    return Number.isFinite(n) ? n : 0;
  } catch {
    return 0;
  }
}

export function writeLocalTutorialVersion(version: number): void {
  try {
    localStorage.setItem(TUTORIAL_STORAGE_KEY, String(version));
  } catch {
    // Ignore storage errors gracefully
  }
}

export function AppTutorial({
  open,
  companionName,
  onComplete,
}: {
  open: boolean;
  companionName: string;
  onComplete: () => void;
}) {
  const [stepIdx, setStepIdx] = useState(0);
  const steps = buildSteps(companionName || 'Milo');

  useEffect(() => {
    if (open) setStepIdx(0);
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  const current = steps[stepIdx] || steps[0];
  const Icon = current.icon;
  const isLast = stepIdx >= steps.length - 1;

  const handleNext = () => {
    if (isLast) {
      writeLocalTutorialVersion(CURRENT_TUTORIAL_VERSION);
      onComplete();
    } else {
      setStepIdx((i) => Math.min(steps.length - 1, i + 1));
    }
  };

  const handleSkip = () => {
    writeLocalTutorialVersion(CURRENT_TUTORIAL_VERSION);
    onComplete();
  };

  return createPortal(
    <AnimatePresence>
      <motion.div
        key="app-tutorial-overlay"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        role="dialog"
        aria-modal="true"
        aria-label="Quick tour of TheBook"
        className="fixed inset-0 z-[90] flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4"
      >
        <motion.div
          key={current.id}
          initial={{ opacity: 0, y: 12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8, scale: 0.98 }}
          transition={{ duration: 0.22 }}
          className="paper-card relative w-full max-w-md rounded-3xl p-6 sm:p-7 space-y-5 shadow-2xl"
        >
          <div className="flex items-center justify-between gap-3">
            <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--accent-sage)] tabular-nums">
              Quick tour · {stepIdx + 1}/{steps.length}
            </span>
            <button
              type="button"
              onClick={handleSkip}
              className="min-h-[32px] px-2 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
            >
              Skip tutorial
            </button>
          </div>

          <div className="flex items-start gap-4">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]">
              <Icon className="h-5 w-5" />
            </span>
            <div className="min-w-0 space-y-1">
              <h2 className="font-serif text-2xl font-medium text-[var(--text-primary)] leading-tight">
                {current.title}
              </h2>
              <p className="text-[14px] leading-relaxed text-[var(--text-secondary)]">
                {current.line}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 pt-2">
            <div className="flex items-center gap-1.5" aria-hidden="true">
              {steps.map((s, idx) => (
                <span
                  key={s.id}
                  className={`h-1.5 rounded-full transition-all duration-300 ${
                    idx === stepIdx
                      ? 'w-5 bg-[var(--accent-sage)]'
                      : idx < stepIdx
                        ? 'w-1.5 bg-[var(--accent-sage)]/55'
                        : 'w-1.5 bg-[var(--border-strong)]'
                  }`}
                />
              ))}
            </div>

            <button
              type="button"
              onClick={handleNext}
              className="min-h-[42px] rounded-xl bg-[var(--accent-olive)] px-6 py-2 text-sm font-medium text-white dark:text-[#090909] hover:opacity-90 transition-opacity"
            >
              {isLast ? 'Finish' : 'OK'}
            </button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>,
    document.body,
  );
}
