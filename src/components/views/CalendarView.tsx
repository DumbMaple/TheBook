import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Plus,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type { DiaryEntry, TaskItem } from '../../types';
import {
  formatFriendlyDate,
  getMonthCalendarCells,
  getMoodMeta,
  getWeekDays,
  parseISODate,
  todayISO,
} from '../../utils/planner';
import { LeafSprigDoodle, StarDoodle } from '../Doodles';
import { PAPER_EASE, ScrollReveal } from '../MotionPrimitives';
import {
  saveCalendarNoteCloud,
  subscribeCalendarNote,
  type CloudSyncState,
} from '../../utils/cloudSync';

type CalendarMode = 'month' | 'week' | 'year';
type CalendarFilter = 'both' | 'tasks' | 'diary';

const SHOW_FILTER_KEY = 'the_book_calendar_show_v1';
const NOTES_KEY_PREFIX = 'the_book_calendar_notes_v1_';
const WEEKDAY_INITIALS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const MONTH_SHORT = ['JAN.', 'FEB.', 'MAR.', 'APR.', 'MAY', 'JUN.', 'JUL.', 'AUG.', 'SEP.', 'OCT.', 'NOV.', 'DEC.'];

const PRIORITY_DOT: Record<TaskItem['priority'], string> = {
  high: 'bg-[#c45c52] dark:bg-[#d9786f]',
  medium: 'bg-[var(--accent-sage)]',
  low: 'bg-[#4f8a6b] dark:bg-[#6cb08c]',
};

function readShowFilter(): CalendarFilter {
  try {
    const raw = localStorage.getItem(SHOW_FILTER_KEY);
    if (raw === 'tasks' || raw === 'diary' || raw === 'both') return raw;
    return 'both';
  } catch {
    return 'both';
  }
}

function writeShowFilter(value: CalendarFilter): void {
  try {
    localStorage.setItem(SHOW_FILTER_KEY, value);
  } catch {
    // Ignore storage errors gracefully
  }
}

function readMonthlyNote(monthKey: string): string {
  try {
    return localStorage.getItem(`${NOTES_KEY_PREFIX}${monthKey}`) || '';
  } catch {
    return '';
  }
}

function writeMonthlyNote(monthKey: string, value: string): void {
  try {
    const key = `${NOTES_KEY_PREFIX}${monthKey}`;
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // Ignore storage errors gracefully
  }
}

function taskCardClass(t: TaskItem, today: string): string {
  if (t.completed) {
    return 'border-[var(--border-hairline)] bg-[var(--bg-paper-soft)]/65 opacity-70';
  }
  const isOverdue = Boolean(t.dueDate && t.dueDate < today);
  return isOverdue
    ? `task-priority-${t.priority} border-[#c97a70]/50`
    : `task-priority-${t.priority}`;
}

/** Minimal subtle editorial SVG accent per month (original vector, zero harsh box borders). */
function MonthAccent({ monthIndex }: { monthIndex: number }) {
  const mod = monthIndex % 3;
  if (mod === 0) {
    return (
      <StarDoodle className="pointer-events-none h-7 w-7 sm:h-8 sm:w-8 text-[var(--accent-sage)]/55 dark:opacity-50 shrink-0" />
    );
  }
  if (mod === 1) {
    return (
      <LeafSprigDoodle className="pointer-events-none h-7 w-7 sm:h-8 sm:w-8 text-[var(--accent-sage)]/50 dark:opacity-45 shrink-0" />
    );
  }
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className="pointer-events-none h-7 w-7 sm:h-8 sm:w-8 text-[var(--accent-sage)]/55 dark:opacity-50 shrink-0"
    >
      <path d="M18 4L20.4 13.6L30 16L20.4 18.4L18 28L15.6 18.4L6 16L15.6 13.6L18 4Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
      <circle cx="28" cy="27" r="1.4" fill="currentColor" />
      <circle cx="9" cy="8" r="1" fill="currentColor" />
    </svg>
  );
}

export function CalendarView({
  uid,
  tasks,
  diaryEntries = [],
  onToggleTask,
  onOpenNewTaskForDate,
  onEditTask,
  onDeleteTask,
  onOpenDiaryEntry,
  mobileSheetOpen = false,
  onOpenMobileSheet,
  onCloseMobileSheet,
}: {
  uid?: string;
  tasks: TaskItem[];
  diaryEntries?: DiaryEntry[];
  onToggleTask: (id: string) => void;
  onOpenNewTaskForDate: (dateIso: string) => void;
  onEditTask?: (task: TaskItem) => void;
  onDeleteTask?: (task: TaskItem) => void;
  onOpenDiaryEntry?: (entry: DiaryEntry) => void;
  mobileSheetOpen?: boolean;
  onOpenMobileSheet?: () => void;
  onCloseMobileSheet?: () => void;
}) {
  const today = todayISO();
  const todayObj = useMemo(() => parseISODate(today), [today]);

  const [viewMode, setViewMode] = useState<CalendarMode>('month');
  const [selectedDate, setSelectedDate] = useState(today);
  const [anchorDate, setAnchorDate] = useState(today);
  const [showFilter, setShowFilter] = useState<CalendarFilter>(() => readShowFilter());
  const [settingsOpen, setSettingsOpen] = useState(false);

  const anchorObj = useMemo(() => parseISODate(anchorDate), [anchorDate]);
  const anchorYear = anchorObj.getFullYear();
  const anchorMonth = anchorObj.getMonth();
  const monthKey = `${anchorYear}-${String(anchorMonth + 1).padStart(2, '0')}`;
  const monthNum = String(anchorMonth + 1).padStart(2, '0');
  const monthShort = MONTH_SHORT[anchorMonth] || 'JAN.';

  const monthCells = useMemo(
    () => getMonthCalendarCells(anchorYear, anchorMonth),
    [anchorYear, anchorMonth],
  );
  const weekDays = useMemo(() => getWeekDays(anchorDate), [anchorDate]);

  // Separate monthly Notes card (localStorage + Firestore cloud sync)
  const [noteText, setNoteText] = useState<string>(() => readMonthlyNote(monthKey));
  const [noteStatus, setNoteStatus] = useState<'idle' | 'saving' | 'synced' | 'offline' | 'error'>('idle');
  const [noteSyncMsg, setNoteSyncMsg] = useState('');
  const saveTimerRef = useRef<number | null>(null);
  const loadedMonthRef = useRef<string>(monthKey);

  useEffect(() => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    loadedMonthRef.current = monthKey;
    setNoteText(readMonthlyNote(monthKey));
    setNoteStatus('idle');
    setNoteSyncMsg('');

    if (!uid) return;
    const unsub = subscribeCalendarNote(
      uid,
      monthKey,
      (remoteText) => {
        if (saveTimerRef.current === null && loadedMonthRef.current === monthKey) {
          setNoteText(remoteText);
        }
      },
      (state: CloudSyncState, msg) => {
        if (saveTimerRef.current !== null) return;
        if (state === 'synced') {
          setNoteStatus('synced');
          setNoteSyncMsg('');
        } else if (state === 'offline') {
          setNoteStatus('offline');
          setNoteSyncMsg(msg || 'Offline');
        } else if (state === 'error') {
          setNoteStatus('error');
          setNoteSyncMsg(msg || 'Sync paused');
        }
      },
    );
    return unsub;
  }, [monthKey, uid]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!settingsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSettingsOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [settingsOpen]);

  const handleSetFilter = (next: CalendarFilter) => {
    setShowFilter(next);
    writeShowFilter(next);
  };

  const handleNoteChange = (nextVal: string) => {
    setNoteText(nextVal);
    setNoteStatus('saving');
    setNoteSyncMsg('');
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    const activeMonth = loadedMonthRef.current;
    saveTimerRef.current = window.setTimeout(async () => {
      saveTimerRef.current = null;
      if (uid) {
        const res = await saveCalendarNoteCloud(uid, activeMonth, nextVal);
        if (res.synced) {
          setNoteStatus('synced');
          setNoteSyncMsg('');
        } else if (res.offline) {
          setNoteStatus('offline');
          setNoteSyncMsg('Offline');
        } else {
          setNoteStatus('error');
          setNoteSyncMsg(res.error || 'Sync paused');
        }
      } else {
        writeMonthlyNote(activeMonth, nextVal);
        setNoteStatus('offline');
      }
    }, 400);
  };

  const tasksByDate = useMemo(() => {
    const map = new Map<string, TaskItem[]>();
    for (const t of tasks) {
      if (!t.dueDate) continue;
      const list = map.get(t.dueDate) || [];
      list.push(t);
      map.set(t.dueDate, list);
    }
    return map;
  }, [tasks]);

  const diaryByDate = useMemo(() => {
    const map = new Map<string, DiaryEntry[]>();
    for (const e of diaryEntries) {
      if (!e.entryDate) continue;
      const list = map.get(e.entryDate) || [];
      list.push(e);
      map.set(e.entryDate, list);
    }
    return map;
  }, [diaryEntries]);

  const showTasks = showFilter === 'both' || showFilter === 'tasks';
  const showDiary = showFilter === 'both' || showFilter === 'diary';

  const selectedTasks = useMemo(() => {
    const list = tasksByDate.get(selectedDate) || [];
    // Keep NOT DONE first, then DONE — both clearly visible
    return [...list].sort((a, b) => Number(a.completed) - Number(b.completed));
  }, [tasksByDate, selectedDate]);

  const selectedDiaryEntries = useMemo(
    () => diaryByDate.get(selectedDate) || [],
    [diaryByDate, selectedDate],
  );

  const monthStatsByIndex = useMemo(() => {
    return Array.from({ length: 12 }, (_, idx) => {
      const mKey = `${anchorYear}-${String(idx + 1).padStart(2, '0')}`;
      const label = new Date(anchorYear, idx, 1).toLocaleDateString('en-US', { month: 'short' });
      const matchingTasks = tasks.filter((t) => t.dueDate?.startsWith(mKey));
      const matchingDiary = diaryEntries.filter((e) => e.entryDate?.startsWith(mKey));
      return {
        monthIndex: idx,
        monthKey: mKey,
        label,
        total: matchingTasks.length,
        completed: matchingTasks.filter((t) => t.completed).length,
        diaryCount: matchingDiary.length,
        isCurrentMonth:
          anchorYear === todayObj.getFullYear() && idx === todayObj.getMonth(),
      };
    });
  }, [anchorYear, tasks, diaryEntries, todayObj]);

  const isViewingCurrentPeriod = useMemo(() => {
    if (viewMode === 'year') return anchorYear === todayObj.getFullYear();
    if (viewMode === 'week') return weekDays.some((d) => d.iso === today);
    return anchorYear === todayObj.getFullYear() && anchorMonth === todayObj.getMonth();
  }, [viewMode, anchorYear, anchorMonth, todayObj, weekDays, today]);

  const handleJumpToday = () => {
    setAnchorDate(today);
    setSelectedDate(today);
  };

  const handlePrev = () => {
    if (viewMode === 'week') {
      const d = parseISODate(anchorDate);
      d.setDate(d.getDate() - 7);
      setAnchorDate(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
    } else if (viewMode === 'year') {
      setAnchorDate(`${anchorYear - 1}-${String(anchorMonth + 1).padStart(2, '0')}-01`);
    } else {
      const d = new Date(anchorYear, anchorMonth - 1, 1);
      setAnchorDate(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`);
    }
  };

  const handleNext = () => {
    if (viewMode === 'week') {
      const d = parseISODate(anchorDate);
      d.setDate(d.getDate() + 7);
      setAnchorDate(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
    } else if (viewMode === 'year') {
      setAnchorDate(`${anchorYear + 1}-${String(anchorMonth + 1).padStart(2, '0')}-01`);
    } else {
      const d = new Date(anchorYear, anchorMonth + 1, 1);
      setAnchorDate(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`);
    }
  };

  const handleSelectDate = (iso: string) => {
    setSelectedDate(iso);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      onOpenMobileSheet?.();
    }
  };

  const handleSelectYearMonth = (mIdx: number) => {
    const nextIso = `${anchorYear}-${String(mIdx + 1).padStart(2, '0')}-01`;
    setAnchorDate(nextIso);
    setSelectedDate(nextIso);
    setViewMode('month');
  };

  const renderSelectedDayContent = () => {
    const nothingShown =
      (!showTasks || selectedTasks.length === 0) &&
      (!showDiary || selectedDiaryEntries.length === 0);

    return (
      <div className="space-y-5">
        {/* 1. Tasks FIRST (both not done & done) */}
        {showTasks && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--accent-sage)]">
                Tasks ({selectedTasks.length})
              </p>
              <button
                type="button"
                onClick={() => {
                  if (mobileSheetOpen) onCloseMobileSheet?.();
                  onOpenNewTaskForDate(selectedDate);
                }}
                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-[var(--accent-olive-soft)] px-2.5 py-1 text-xs font-medium text-[var(--accent-sage)] hover:opacity-85"
              >
                <Plus className="h-3.5 w-3.5" />
                Add task
              </button>
            </div>

            {selectedTasks.length === 0 ? (
              <p className="text-[13px] text-[var(--text-muted)] py-1">
                No tasks scheduled for this date.
              </p>
            ) : (
              <div className="space-y-2">
                {selectedTasks.map((t) => {
                  const isOverdue = !t.completed && Boolean(t.dueDate && t.dueDate < today);
                  return (
                    <div
                      key={t.id}
                      className={`flex items-start gap-2.5 rounded-xl border p-2.5 sm:p-3 transition-colors ${taskCardClass(t, today)}`}
                    >
                      <button
                        type="button"
                        onClick={() => onToggleTask(t.id)}
                        aria-label={t.completed ? `Mark "${t.title}" incomplete` : `Complete "${t.title}"`}
                        className="flex h-9 w-9 sm:h-7 sm:w-7 -ml-1 -mt-1 sm:ml-0 sm:mt-0 shrink-0 items-center justify-center rounded-lg"
                      >
                        <span
                          className={`flex h-5 w-5 items-center justify-center rounded-md border ${
                            t.completed
                              ? 'border-[var(--accent-olive)] bg-[var(--accent-olive)] text-white dark:text-[#090909]'
                              : 'border-[var(--border-strong)]'
                          }`}
                        >
                          {t.completed && <Check className="h-3 w-3" strokeWidth={2.5} />}
                        </span>
                      </button>

                      <div className="min-w-0 flex-1 pt-0.5">
                        <p
                          className={`text-[14px] font-medium leading-snug break-words ${
                            t.completed ? 'line-through text-[var(--text-muted)]' : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {t.title}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-[var(--text-muted)] flex flex-wrap items-center gap-x-1.5">
                          <span>{t.completed ? 'Done' : 'To do'}</span>
                          <span aria-hidden="true">·</span>
                          <span>{t.category}</span>
                          {isOverdue && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[#c45c52] dark:text-[#e08b7e]">Overdue</span>
                            </>
                          )}
                        </p>
                      </div>

                      {(onEditTask || onDeleteTask) && (
                        <div className="flex items-center shrink-0">
                          {onEditTask && (
                            <button
                              type="button"
                              onClick={() => onEditTask(t)}
                              aria-label={`Edit "${t.title}"`}
                              className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)]"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {onDeleteTask && (
                            <button
                              type="button"
                              onClick={() => onDeleteTask(t)}
                              aria-label={`Delete "${t.title}"`}
                              className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[#c45c52]/12 hover:text-[#c45c52]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 2. Diary entries BELOW tasks (mood dot + clickable heading opens exact entry!) */}
        {showDiary && (
          <div className={`space-y-2.5 ${showTasks ? 'border-t border-[var(--border-hairline)] pt-4' : ''}`}>
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--accent-sage)]">
              Diary ({selectedDiaryEntries.length})
            </p>
            {selectedDiaryEntries.length === 0 ? (
              <p className="text-[13px] text-[var(--text-muted)] py-1">
                No diary entries written on this date.
              </p>
            ) : (
              <div className="space-y-2">
                {selectedDiaryEntries.map((entry) => {
                  const moodMeta = getMoodMeta(entry.mood);
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => {
                        if (mobileSheetOpen) onCloseMobileSheet?.();
                        onOpenDiaryEntry?.(entry);
                      }}
                      className="flex w-full items-center gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-3.5 py-3 text-left transition-colors hover:border-[var(--accent-sage)]"
                    >
                      <span
                        className="h-3 w-3 shrink-0 rounded-full border border-black/15"
                        style={{ backgroundColor: moodMeta.color }}
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[14px] font-medium text-[var(--text-primary)]">
                          {entry.title || 'Untitled page'}
                        </p>
                        <p className="font-mono text-[11px] text-[var(--text-muted)]">
                          {moodMeta.label} · Tap to read
                        </p>
                      </div>
                      <BookOpen className="h-4 w-4 shrink-0 text-[var(--accent-sage)]" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {nothingShown && (
          <p className="py-4 text-center text-xs text-[var(--text-muted)]">
            A quiet open page.
          </p>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6 pb-8 sm:pb-12">
      {/* Editorial Printed-Planner Header: 2026 / 01 / JAN. left + controls & Settings right */}
      <ScrollReveal>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <button
            type="button"
            onClick={handleJumpToday}
            title={isViewingCurrentPeriod ? 'Current period' : 'Jump back to today'}
            className="group flex items-baseline gap-3 text-left min-w-0"
          >
            <div className="leading-none">
              <span className="block font-mono text-[11px] tracking-[0.22em] text-[var(--text-muted)] tabular-nums">
                {anchorYear}
              </span>
              <span className="block font-serif text-5xl sm:text-6xl font-medium tracking-tight text-[var(--text-primary)] group-hover:text-[var(--accent-sage)] transition-colors tabular-nums leading-[0.95]">
                {viewMode === 'year' ? anchorYear : monthNum}
              </span>
            </div>
            {viewMode !== 'year' && (
              <div className="flex items-center gap-2 pb-1">
                <span className="font-serif text-2xl sm:text-3xl font-medium tracking-[0.06em] text-[var(--text-primary)] group-hover:text-[var(--accent-sage)] transition-colors">
                  {monthShort}
                </span>
                <MonthAccent monthIndex={anchorMonth} />
              </div>
            )}
          </button>

          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2">
            {/* Compact Monthly | Weekly | Yearly switcher */}
            <div
              data-tour="calendar-modes"
              role="tablist"
              aria-label="Calendar view mode"
              className="inline-flex rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper)] p-1"
            >
              {(
                [
                  { id: 'month', label: 'Monthly' },
                  { id: 'week', label: 'Weekly' },
                  { id: 'year', label: 'Yearly' },
                ] as const
              ).map((opt) => {
                const active = viewMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setViewMode(opt.id)}
                    className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5 relative">
              <button
                type="button"
                onClick={handlePrev}
                aria-label="Previous period"
                className="flex h-10 w-10 sm:h-9 sm:w-9 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper)] text-[var(--text-primary)] hover:bg-[var(--bg-paper-soft)]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleNext}
                aria-label="Next period"
                className="flex h-10 w-10 sm:h-9 sm:w-9 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper)] text-[var(--text-primary)] hover:bg-[var(--bg-paper-soft)]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>

              {/* Upper-right Calendar Settings Icon */}
              <button
                type="button"
                data-tour="calendar-settings"
                onClick={() => setSettingsOpen((o) => !o)}
                aria-label="Calendar display settings"
                aria-expanded={settingsOpen}
                className={`flex h-10 w-10 sm:h-9 sm:w-9 items-center justify-center rounded-xl border transition-colors ${
                  settingsOpen
                    ? 'border-[var(--accent-sage)] bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-paper)] text-[var(--text-primary)] hover:bg-[var(--bg-paper-soft)]'
                }`}
              >
                <SlidersHorizontal className="h-4 w-4" />
              </button>

              <AnimatePresence>
                {settingsOpen && (
                  <>
                    <button
                      type="button"
                      aria-label="Close calendar settings"
                      onClick={() => setSettingsOpen(false)}
                      className="fixed inset-0 z-20 cursor-default bg-transparent"
                    />
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 6, scale: 0.98 }}
                      transition={{ duration: 0.14 }}
                      className="paper-card absolute right-0 top-12 z-30 w-56 rounded-2xl p-4 space-y-3 shadow-xl"
                    >
                      <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--accent-sage)]">
                        Show on calendar
                      </p>
                      <div role="radiogroup" aria-label="Show on calendar" className="space-y-1.5">
                        {(
                          [
                            { id: 'tasks', label: 'Tasks' },
                            { id: 'diary', label: 'Diary' },
                            { id: 'both', label: 'Both' },
                          ] as const
                        ).map((opt) => {
                          const active = showFilter === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              onClick={() => {
                                handleSetFilter(opt.id);
                                setSettingsOpen(false);
                              }}
                              className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
                                active
                                  ? 'bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]'
                                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-paper-soft)]'
                              }`}
                            >
                              <span>{opt.label}</span>
                              {active && <Check className="h-3.5 w-3.5" />}
                            </button>
                          );
                        })}
                      </div>
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </ScrollReveal>

      {/* Main Calendar + Selected Day */}
      <div className={viewMode === 'year' ? '' : 'grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start'}>
        <section
          className={`${viewMode === 'year' ? '' : 'lg:col-span-8'} paper-card rounded-3xl px-3 py-4 sm:p-6 min-w-0`}
        >
          {/* MONTHLY VIEW — airy, borderless editorial 7-column S M T W T F S */}
          {viewMode === 'month' && (
            <div className="space-y-3">
              <div className="grid grid-cols-7 pb-2 border-b border-[var(--border-hairline)]">
                {WEEKDAY_INITIALS.map((label, idx) => (
                  <span
                    key={`${label}-${idx}`}
                    className={`text-center font-mono text-[11px] sm:text-xs font-medium tracking-[0.14em] ${
                      idx === 0 || idx === 6
                        ? 'text-[var(--accent-sage)]'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {label}
                  </span>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-y-2 sm:gap-y-3 gap-x-1">
                {monthCells.map((cell) => {
                  const dayTasks = showTasks ? tasksByDate.get(cell.iso) || [] : [];
                  const dayDiaries = showDiary ? diaryByDate.get(cell.iso) || [] : [];
                  const latestMood = dayDiaries[0] ? getMoodMeta(dayDiaries[0].mood) : null;
                  const isToday = cell.iso === today;
                  const isSelected = cell.iso === selectedDate;
                  const openCount = dayTasks.filter((t) => !t.completed).length;

                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      onClick={() => handleSelectDate(cell.iso)}
                      aria-label={`${formatFriendlyDate(cell.iso)}${dayTasks.length ? `, ${dayTasks.length} tasks` : ''}${dayDiaries.length ? `, ${dayDiaries.length} diary entries` : ''}`}
                      className={`group relative flex min-h-[54px] sm:min-h-[72px] flex-col items-center justify-start rounded-2xl px-1 pt-2 pb-1.5 transition-colors ${
                        !cell.inMonth ? 'opacity-30' : ''
                      } ${
                        isSelected
                          ? 'bg-[var(--accent-olive-soft)]'
                          : 'hover:bg-[var(--bg-paper-soft)]/70'
                      }`}
                    >
                      {/* Date numeral + subtle Mood Dot at top-right corner */}
                      <div className="relative inline-flex items-center justify-center">
                        <span
                          className={`inline-flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full font-mono text-[13px] sm:text-[14px] tabular-nums transition-colors ${
                            isToday
                              ? 'bg-[var(--accent-olive)] font-medium text-white dark:text-[#090909]'
                              : isSelected
                                ? 'font-semibold text-[var(--accent-sage)] ring-1 ring-[var(--accent-sage)]/50'
                                : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {cell.day}
                        </span>
                        {latestMood && (
                          <span
                            title={`Mood: ${latestMood.label}`}
                            style={{ backgroundColor: latestMood.color }}
                            className="absolute -right-1 -top-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-[var(--bg-paper-solid)]"
                            aria-hidden="true"
                          />
                        )}
                      </div>

                      {/* Subtle task marker dots below date */}
                      {dayTasks.length > 0 && (
                        <div className="mt-1.5 flex items-center justify-center gap-1">
                          {dayTasks.slice(0, 3).map((t) => (
                            <span
                              key={t.id}
                              className={`h-1.5 w-1.5 rounded-full ${
                                t.completed ? 'bg-[var(--border-strong)]' : PRIORITY_DOT[t.priority]
                              }`}
                              aria-hidden="true"
                            />
                          ))}
                          {openCount > 3 && (
                            <span className="font-mono text-[9px] text-[var(--text-muted)] leading-none">
                              +
                            </span>
                          )}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* WEEKLY VIEW */}
          {viewMode === 'week' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {weekDays.map((wd) => {
                const dayTasks = showTasks ? tasksByDate.get(wd.iso) || [] : [];
                const dayDiaries = showDiary ? diaryByDate.get(wd.iso) || [] : [];
                const moodMeta = dayDiaries[0] ? getMoodMeta(dayDiaries[0].mood) : null;
                const isToday = wd.iso === today;
                const isSelected = wd.iso === selectedDate;
                return (
                  <button
                    key={wd.iso}
                    type="button"
                    onClick={() => handleSelectDate(wd.iso)}
                    className={`rounded-2xl border p-4 text-left transition-colors ${
                      isSelected
                        ? 'border-[var(--accent-sage)] bg-[var(--accent-olive-soft)]'
                        : isToday
                          ? 'border-[var(--accent-olive)] bg-[var(--bg-paper-solid)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)]/50 hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`inline-flex h-8 w-8 items-center justify-center rounded-full font-mono text-xs tabular-nums ${
                            isToday
                              ? 'bg-[var(--accent-olive)] text-white dark:text-[#090909]'
                              : 'bg-[var(--bg-paper-soft)] text-[var(--text-primary)]'
                          }`}
                        >
                          {wd.day}
                        </span>
                        <span className="font-mono text-xs uppercase tracking-wider text-[var(--accent-sage)]">
                          {wd.weekday}
                        </span>
                      </div>
                      {moodMeta && (
                        <span
                          style={{ backgroundColor: moodMeta.color }}
                          className="h-2.5 w-2.5 rounded-full border border-black/15"
                          title={`Mood: ${moodMeta.label}`}
                        />
                      )}
                    </div>
                    <p className="mt-2 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                      {showTasks ? `${dayTasks.length} ${dayTasks.length === 1 ? 'task' : 'tasks'}` : ''}
                      {showTasks && showDiary ? ' · ' : ''}
                      {showDiary ? `${dayDiaries.length} diary` : ''}
                    </p>
                  </button>
                );
              })}
            </div>
          )}

          {/* YEARLY VIEW */}
          {viewMode === 'year' && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
              {monthStatsByIndex.map((m) => {
                const pct = m.total === 0 ? 0 : Math.round((m.completed / m.total) * 100);
                return (
                  <button
                    key={m.monthKey}
                    type="button"
                    onClick={() => handleSelectYearMonth(m.monthIndex)}
                    className={`flex min-h-[108px] flex-col justify-between rounded-2xl border p-4 text-left transition-all hover:-translate-y-0.5 ${
                      m.isCurrentMonth
                        ? 'border-[var(--accent-sage)] bg-[var(--accent-olive-soft)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)]/50 hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-serif text-lg font-medium text-[var(--text-primary)]">
                        {m.label}
                      </span>
                      {m.isCurrentMonth && (
                        <span className="rounded-full bg-[var(--accent-olive)] px-2 py-0.5 font-mono text-[10px] text-white dark:text-[#090909]">
                          Now
                        </span>
                      )}
                    </div>
                    <div className="mt-3 space-y-1.5">
                      <div className="flex items-baseline justify-between font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                        <span>{m.total === 0 && m.diaryCount === 0 ? 'Quiet' : `${m.total} tasks`}</span>
                        {m.diaryCount > 0 && <span>{m.diaryCount} pages</span>}
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--accent-olive-soft)]">
                        <div
                          className="h-full rounded-full bg-[var(--accent-sage)]"
                          style={{ width: `${m.total === 0 ? 0 : Math.max(8, pct)}%` }}
                        />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Desktop Selected Day panel */}
        {viewMode !== 'year' && (
          <aside className="hidden lg:block lg:col-span-4 paper-card rounded-3xl p-6 space-y-4">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--accent-sage)]">
                Selected day
              </p>
              <h2 className="mt-1 font-serif text-xl font-medium text-[var(--text-primary)]">
                {formatFriendlyDate(selectedDate)}
              </h2>
            </div>
            {renderSelectedDayContent()}
          </aside>
        )}
      </div>

      {/* Detached Separate NOTES Card below the Calendar */}
      {viewMode !== 'year' && (
        <section data-tour="calendar-notes" className="paper-card rounded-3xl p-5 sm:p-6 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor={`calendar-notes-${monthKey}`}
              className="font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-[var(--accent-sage)]"
            >
              Notes · {anchorObj.toLocaleDateString('en-US', { month: 'long' })}
            </label>
            <span className="font-mono text-[11px] text-[var(--text-muted)]">
              {noteStatus === 'saving'
                ? 'Syncing...'
                : noteStatus === 'synced'
                  ? 'Synced'
                  : noteStatus === 'offline'
                    ? 'Saved on device'
                    : noteStatus === 'error'
                      ? noteSyncMsg || 'Sync paused'
                      : ''}
            </span>
          </div>
          <textarea
            id={`calendar-notes-${monthKey}`}
            value={noteText}
            onChange={(e) => handleNoteChange(e.target.value)}
            placeholder={`Monthly thoughts, reminders, or intentions for ${anchorObj.toLocaleDateString('en-US', { month: 'long' })}...`}
            rows={4}
            className="w-full min-h-[110px] resize-y rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-4 py-3.5 text-[16px] sm:text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-sage)] focus:outline-none"
          />
        </section>
      )}

      {/* Mobile Selected Day Bottom Sheet (wired to Android Back button via History API) */}
      <AnimatePresence>
        {mobileSheetOpen && viewMode !== 'year' && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="lg:hidden fixed inset-0 z-40 flex items-end bg-black/55"
            role="dialog"
            aria-modal="true"
            aria-label={`Details for ${formatFriendlyDate(selectedDate)}`}
            onClick={(e) => {
              if (e.target === e.currentTarget) onCloseMobileSheet?.();
            }}
          >
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ duration: 0.24, ease: PAPER_EASE }}
              className="w-full max-h-[82vh] flex flex-col rounded-t-3xl border-t border-[var(--border-hairline)] bg-[var(--bg-paper-solid)] px-4 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] shadow-2xl"
            >
              <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-[var(--border-strong)]" aria-hidden="true" />
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-[var(--border-hairline)]">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--accent-sage)]">
                    Selected day
                  </p>
                  <h3 className="mt-0.5 font-serif text-lg font-medium text-[var(--text-primary)]">
                    {formatFriendlyDate(selectedDate)}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => onCloseMobileSheet?.()}
                  aria-label="Close day sheet"
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="mt-3 flex-1 overflow-y-auto pr-0.5">
                {renderSelectedDayContent()}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
