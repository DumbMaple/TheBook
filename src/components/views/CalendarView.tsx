import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronLeft, ChevronRight, Edit3, Plus, Trash2, X } from 'lucide-react';
import type { TaskItem } from '../../types';
import {
  addDaysISO,
  formatFriendlyDate,
  getFiveColumnMonthDays,
  getWeekDays,
  parseISODate,
  todayISO,
} from '../../utils/planner';
import { StarDoodle } from '../Doodles';
import { PAPER_EASE, ScrollReveal } from '../MotionPrimitives';
import {
  saveCalendarNoteCloud,
  subscribeCalendarNote,
  type CloudSyncState,
} from '../../utils/cloudSync';

type CalendarMode = 'month' | 'week' | 'year';

const PRIORITY_DOT: Record<TaskItem['priority'], string> = {
  high: 'bg-[#c45c52] dark:bg-[#d9786f]',
  medium: 'bg-[var(--accent-sage)]',
  low: 'bg-[#4f8a6b] dark:bg-[#6cb08c]',
};

const NOTES_KEY_PREFIX = 'the_book_calendar_notes_v1_';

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
    // Ignore storage quota errors gracefully
  }
}

function taskCardClass(t: TaskItem, today: string): string {
  if (t.completed) {
    return 'border-[var(--border-hairline)] bg-[var(--bg-paper-soft)]/65 opacity-65';
  }
  const isOverdue = Boolean(t.dueDate && t.dueDate < today);
  return isOverdue
    ? `task-priority-${t.priority} border-[#c97a70]/50`
    : `task-priority-${t.priority}`;
}

export function CalendarView({
  uid,
  tasks,
  onToggleTask,
  onOpenNewTaskForDate,
  onEditTask,
  onDeleteTask,
  mobileSheetOpen = false,
  onOpenMobileSheet,
  onCloseMobileSheet,
}: {
  uid?: string;
  tasks: TaskItem[];
  onToggleTask: (id: string) => void;
  onOpenNewTaskForDate: (dateIso: string) => void;
  onEditTask?: (task: TaskItem) => void;
  onDeleteTask?: (task: TaskItem) => void;
  mobileSheetOpen?: boolean;
  onOpenMobileSheet?: () => void;
  onCloseMobileSheet?: () => void;
}) {
  const today = todayISO();
  const todayObj = useMemo(() => parseISODate(today), [today]);

  const [viewMode, setViewMode] = useState<CalendarMode>('month');
  const [selectedDate, setSelectedDate] = useState(today);
  const [anchorDate, setAnchorDate] = useState(today);

  const anchorObj = useMemo(() => parseISODate(anchorDate), [anchorDate]);
  const anchorYear = anchorObj.getFullYear();
  const anchorMonth = anchorObj.getMonth();
  const monthKey = `${anchorYear}-${String(anchorMonth + 1).padStart(2, '0')}`;

  const monthDays = useMemo(
    () => getFiveColumnMonthDays(anchorYear, anchorMonth),
    [anchorYear, anchorMonth],
  );
  const weekDays = useMemo(() => getWeekDays(anchorDate), [anchorDate]);

  // Monthly notes cloud-synced via Firestore (with safe local cache fallback)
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
    tasks.forEach((t) => {
      if (!t.dueDate) return;
      const list = map.get(t.dueDate) || [];
      list.push(t);
      map.set(t.dueDate, list);
    });
    return map;
  }, [tasks]);

  const monthStatsByIndex = useMemo(() => {
    return Array.from({ length: 12 }, (_, mIdx) => {
      const prefix = `${anchorYear}-${String(mIdx + 1).padStart(2, '0')}`;
      const list = tasks.filter((t) => t.dueDate && t.dueDate.startsWith(prefix));
      const completed = list.filter((t) => t.completed).length;
      const label = new Date(anchorYear, mIdx, 1).toLocaleDateString('en-US', { month: 'long' });
      return {
        monthIndex: mIdx,
        monthKey: prefix,
        label,
        total: list.length,
        completed,
        isCurrentMonth:
          anchorYear === todayObj.getFullYear() && mIdx === todayObj.getMonth(),
      };
    });
  }, [anchorYear, tasks, todayObj]);

  const selectedTasks = tasksByDate.get(selectedDate) || [];

  const isViewingCurrentPeriod = useMemo(() => {
    if (viewMode === 'year') return anchorYear === todayObj.getFullYear();
    if (viewMode === 'week') return weekDays.some((w) => w.iso === today);
    return anchorYear === todayObj.getFullYear() && anchorMonth === todayObj.getMonth();
  }, [viewMode, anchorYear, anchorMonth, weekDays, today, todayObj]);

  const handleJumpToday = () => {
    setAnchorDate(today);
    setSelectedDate(today);
  };

  const handlePrev = () => {
    if (viewMode === 'week') {
      setAnchorDate((prev) => addDaysISO(prev, -7));
    } else if (viewMode === 'year') {
      setAnchorDate(`${anchorYear - 1}-${String(anchorMonth + 1).padStart(2, '0')}-01`);
    } else {
      const d = new Date(anchorYear, anchorMonth - 1, 1);
      setAnchorDate(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`);
    }
  };

  const handleNext = () => {
    if (viewMode === 'week') {
      setAnchorDate((prev) => addDaysISO(prev, 7));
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

  const periodTitle = useMemo(() => {
    if (viewMode === 'year') return String(anchorYear);
    if (viewMode === 'week' && weekDays.length === 7) {
      const start = parseISODate(weekDays[0].iso);
      const end = parseISODate(weekDays[6].iso);
      const sLabel = start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const eLabel = end.toLocaleDateString('en-US', {
        month: start.getMonth() === end.getMonth() ? undefined : 'short',
        day: 'numeric',
        year: 'numeric',
      });
      return `${sLabel} – ${eLabel}`;
    }
    return anchorObj.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  }, [viewMode, anchorYear, anchorObj, weekDays]);

  // Empty trailing columns in the 5-column monthly grid (used for inline NOTES block on sm:+)
  const remainder = monthDays.length % 5; // 28->3, 29->4, 30->0, 31->1
  const emptyCols = remainder === 0 ? 0 : 5 - remainder; // 28->2, 29->1, 30->5(new row), 31->4
  const inlineNotesSpanClass =
    emptyCols === 2
      ? 'sm:col-span-2'
      : emptyCols === 4
        ? 'sm:col-span-4'
        : emptyCols === 1
          ? 'sm:col-span-5 md:col-span-1'
          : 'sm:col-span-5';

  const renderTaskList = (list: TaskItem[]) => {
    if (list.length === 0) {
      return (
        <p className="py-6 text-[14px] text-[var(--text-muted)]">
          No tasks scheduled for this date. A quiet open page.
        </p>
      );
    }
    return (
      <div className="space-y-2.5">
        {list.map((t) => {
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
                className="flex h-10 w-10 sm:h-7 sm:w-7 -ml-1 -mt-1 sm:ml-0 sm:mt-0 shrink-0 items-center justify-center rounded-lg"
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
                <div className="flex items-start gap-2">
                  {!t.completed && (
                    <span
                      className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${PRIORITY_DOT[t.priority]}`}
                      aria-hidden="true"
                    />
                  )}
                  <p
                    className={`text-[14px] font-medium leading-snug break-words ${
                      t.completed ? 'line-through text-[var(--text-muted)]' : 'text-[var(--text-primary)]'
                    }`}
                  >
                    {t.title}
                  </p>
                </div>
                <p className="mt-0.5 font-mono text-[12px] text-[var(--text-muted)] tabular-nums flex flex-wrap items-center gap-x-1.5">
                  <span>{t.category}</span>
                  {isOverdue && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#c45c52] dark:text-[#e08b7e]">Overdue</span>
                    </>
                  )}
                  {!t.completed && t.priority === 'high' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#c45c52] dark:text-[#e08b7e]">High</span>
                    </>
                  )}
                  {t.dueTime && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{t.dueTime}</span>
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
                      className="flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)]"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {onDeleteTask && (
                    <button
                      type="button"
                      onClick={() => onDeleteTask(t)}
                      aria-label={`Delete "${t.title}"`}
                      className="flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[#c45c52]/12 hover:text-[#c45c52] dark:hover:text-[#e08b7e]"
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
    );
  };

  const renderNotesBlock = (extraClass = '') => (
    <div
      className={`flex flex-col border border-[var(--border-hairline)] bg-[var(--bg-paper-solid)] p-3 sm:p-3.5 ${extraClass}`}
    >
      <div className="flex items-center justify-between gap-2 pb-1.5">
        <label
          htmlFor={`calendar-notes-${monthKey}`}
          className="font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-[var(--accent-sage)]"
        >
          Notes
        </label>
        <span className="font-mono text-[11px] text-[var(--text-muted)]">
          {noteStatus === 'saving'
            ? 'Syncing...'
            : noteStatus === 'synced'
              ? 'Synced'
              : noteStatus === 'offline'
                ? 'Offline'
                : noteStatus === 'error'
                  ? noteSyncMsg || 'Sync paused'
                  : ''}
        </span>
      </div>
      <textarea
        id={`calendar-notes-${monthKey}`}
        value={noteText}
        onChange={(e) => handleNoteChange(e.target.value)}
        placeholder={`Monthly notes for ${anchorObj.toLocaleDateString('en-US', { month: 'long' })}...`}
        rows={emptyCols === 1 ? 3 : 3}
        className="lined-paper w-full flex-1 min-h-[96px] sm:min-h-[82px] resize-y rounded-lg bg-transparent px-1 py-0.5 text-[16px] sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
      />
    </div>
  );

  return (
    <div className="space-y-6 sm:space-y-8 pb-6 sm:pb-12">
      <ScrollReveal>
        <div className="space-y-4">
          <div>
            <p className="font-mono text-[12px] uppercase tracking-[0.18em] text-[var(--accent-sage)] flex items-center gap-1.5">
              <span>Seasons &amp; days</span>
              <StarDoodle className="h-3.5 w-3.5 animate-doodle-float" />
            </p>
            <h1 className="mt-1 text-[28px] sm:text-4xl font-medium tracking-tight text-[var(--text-primary)] leading-[1.12]">
              Calendar
            </h1>
            <p className="mt-1 text-[14px] text-[var(--text-secondary)]">
              Tap any date to inspect its list or tuck a new task onto the page.
            </p>
          </div>

          {/* Desktop-only larger view selector placed ABOVE the calendar container */}
          <div
            role="tablist"
            aria-label="Calendar view mode"
            className="hidden md:grid w-full max-w-md grid-cols-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-paper)] p-1.5 min-h-[50px] shadow-xs"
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
                  className={`min-h-[38px] rounded-xl px-5 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]'
                      : 'text-[var(--text-muted)] hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </ScrollReveal>

      <div className={viewMode === 'year' ? '' : 'grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start'}>
        <ScrollReveal
          className={`${viewMode === 'year' ? '' : 'lg:col-span-8'} paper-card rounded-2xl p-3.5 sm:p-6 space-y-4 sm:space-y-5 min-w-0`}
        >
          {/* Integrated Calendar header: Period title + < > arrows + Monthly | Weekly | Yearly tabs */}
          <div className="flex flex-col gap-3 border-b border-[var(--border-hairline)] pb-4">
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleJumpToday}
                title={isViewingCurrentPeriod ? 'Current period' : 'Jump to today'}
                className="group min-w-0 text-left"
              >
                <h2 className="text-[20px] sm:text-2xl font-medium text-[var(--text-primary)] group-hover:text-[var(--accent-sage)] transition-colors truncate">
                  {periodTitle}
                </h2>
                {!isViewingCurrentPeriod && (
                  <span className="block font-mono text-[11px] text-[var(--accent-sage)]">
                    Jump to today
                  </span>
                )}
              </button>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handlePrev}
                  aria-label={
                    viewMode === 'week'
                      ? 'Previous week'
                      : viewMode === 'year'
                        ? 'Previous year'
                        : 'Previous month'
                  }
                  className="flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-xl border border-[var(--border-hairline)] text-[var(--text-primary)] hover:bg-[var(--bg-paper-soft)]"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={handleNext}
                  aria-label={
                    viewMode === 'week'
                      ? 'Next week'
                      : viewMode === 'year'
                        ? 'Next year'
                        : 'Next month'
                  }
                  className="flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-xl border border-[var(--border-hairline)] text-[var(--text-primary)] hover:bg-[var(--bg-paper-soft)]"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Mobile-only selector preserved unchanged inside the calendar container */}
            <div
              role="tablist"
              aria-label="Calendar view mode"
              className="grid md:hidden w-full grid-cols-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-1 min-h-[42px]"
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
                    className={`min-h-[34px] rounded-lg px-3 sm:px-4 py-1.5 text-[13px] sm:text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[var(--bg-paper-solid)] text-[var(--accent-sage)] shadow-xs'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* MONTHLY VIEW — 5-column sequential planner (01-05, 06-10, ..., 26-30, 31 + NOTES) */}
          {viewMode === 'month' && (
            <div className="space-y-3">
              <div className="grid grid-cols-5 overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--border-hairline)] gap-px">
                {monthDays.map((cell) => {
                  const dayTasks = tasksByDate.get(cell.iso) || [];
                  const isToday = cell.iso === today;
                  const isSelected = cell.iso === selectedDate;
                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      onClick={() => handleSelectDate(cell.iso)}
                      aria-label={`${formatFriendlyDate(cell.iso)}, ${dayTasks.length} tasks`}
                      className={`relative flex min-h-[76px] sm:min-h-[104px] flex-col justify-between p-2 sm:p-2.5 text-left transition-colors ${
                        isSelected
                          ? 'bg-[var(--accent-olive-soft)] ring-1 ring-inset ring-[var(--accent-sage)]'
                          : isToday
                            ? 'bg-[var(--bg-paper-solid)]'
                            : 'bg-[var(--bg-canvas)] hover:bg-[var(--bg-paper-soft)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 w-full">
                        <span
                          className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 font-mono text-[12px] sm:text-[13px] tabular-nums ${
                            isToday
                              ? 'bg-[var(--accent-olive)] font-medium text-white dark:text-[#090909]'
                              : isSelected
                                ? 'font-medium text-[var(--text-primary)]'
                                : 'text-[var(--text-secondary)]'
                          }`}
                        >
                          {cell.label}
                        </span>
                        <span className="font-mono text-[10px] sm:text-[11px] uppercase tracking-wide text-[var(--text-muted)]">
                          {parseISODate(cell.iso).toLocaleDateString('en-US', { weekday: 'short' })}
                        </span>
                      </div>

                      {/* Mobile task indicators: crisp dots + count badge (no ugly clipping) */}
                      <div className="mt-1.5 sm:hidden flex flex-wrap items-center gap-1">
                        {dayTasks.slice(0, 3).map((t) => (
                          <span
                            key={t.id}
                            className={`h-2 w-2 rounded-full ${
                              t.completed ? 'bg-[var(--border-strong)]' : PRIORITY_DOT[t.priority]
                            }`}
                            aria-hidden="true"
                          />
                        ))}
                        {dayTasks.length > 3 && (
                          <span className="font-mono text-[10px] text-[var(--text-muted)] tabular-nums leading-none">
                            +{dayTasks.length - 3}
                          </span>
                        )}
                      </div>

                      {/* Desktop task preview: up to 3 readable truncated lines */}
                      <div className="mt-1.5 hidden sm:block space-y-0.5 overflow-hidden w-full">
                        {dayTasks.slice(0, 3).map((t) => (
                          <p
                            key={t.id}
                            className={`flex items-center gap-1.5 truncate text-[12px] leading-tight ${
                              t.completed
                                ? 'line-through text-[var(--text-muted)]'
                                : 'text-[var(--text-primary)]'
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                t.completed ? 'bg-[var(--border-strong)]' : PRIORITY_DOT[t.priority]
                              }`}
                              aria-hidden="true"
                            />
                            <span className="truncate">{t.title}</span>
                          </p>
                        ))}
                        {dayTasks.length > 3 && (
                          <p className="font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                            +{dayTasks.length - 3} more
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })}

                {/* Inline NOTES block on sm:+ filling remaining slots (or full row on 30-day months) */}
                {emptyCols > 0 && renderNotesBlock(`hidden sm:flex ${inlineNotesSpanClass} border-0`)}
              </div>

              {/* Full-width NOTES block directly below grid on narrow mobile (and 30-day months) */}
              {emptyCols === 0 ? (
                <div className="overflow-hidden rounded-xl border border-[var(--border-hairline)]">
                  {renderNotesBlock('border-0')}
                </div>
              ) : (
                <div className="sm:hidden overflow-hidden rounded-xl border border-[var(--border-hairline)]">
                  {renderNotesBlock('border-0')}
                </div>
              )}
            </div>
          )}

          {/* WEEKLY VIEW — vertical 7-day planner stack on mobile, spacious grid on lg:+ */}
          {viewMode === 'week' && (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {weekDays.map((wd) => {
                const dayTasks = tasksByDate.get(wd.iso) || [];
                const isToday = wd.iso === today;
                const isSelected = wd.iso === selectedDate;
                return (
                  <div
                    key={wd.iso}
                    onClick={() => handleSelectDate(wd.iso)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleSelectDate(wd.iso);
                      }
                    }}
                    className={`rounded-xl border p-3.5 sm:p-4 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-[var(--accent-sage)] bg-[var(--accent-olive-soft)]'
                        : isToday
                          ? 'border-[var(--accent-olive)] bg-[var(--bg-paper-solid)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`inline-flex h-8 min-w-8 items-center justify-center rounded-full px-2 font-mono text-[13px] tabular-nums ${
                            isToday
                              ? 'bg-[var(--accent-olive)] font-medium text-white dark:text-[#090909]'
                              : 'bg-[var(--bg-paper-soft)] text-[var(--text-primary)]'
                          }`}
                        >
                          {String(wd.day).padStart(2, '0')}
                        </span>
                        <div>
                          <p className="font-mono text-[12px] uppercase tracking-wider text-[var(--accent-sage)]">
                            {wd.weekday}
                          </p>
                          <p className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                            {dayTasks.length} {dayTasks.length === 1 ? 'task' : 'tasks'}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenNewTaskForDate(wd.iso);
                        }}
                        aria-label={`Add task for ${wd.iso}`}
                        className="flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-solid)] text-[var(--text-primary)] hover:bg-[var(--bg-paper-soft)]"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>

                    {dayTasks.length > 0 && (
                      <div className="mt-3 space-y-1.5 border-t border-[var(--border-hairline)] pt-2.5">
                        {dayTasks.map((t) => (
                          <p
                            key={t.id}
                            className={`flex items-center gap-2 text-[14px] leading-snug break-words ${
                              t.completed ? 'line-through text-[var(--text-muted)]' : 'text-[var(--text-primary)]'
                            }`}
                          >
                            <span
                              className={`h-2 w-2 shrink-0 rounded-full ${
                                t.completed ? 'bg-[var(--border-strong)]' : PRIORITY_DOT[t.priority]
                              }`}
                              aria-hidden="true"
                            />
                            <span>{t.title}</span>
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* YEARLY VIEW — 12 selectable month overview cards */}
          {viewMode === 'year' && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
              {monthStatsByIndex.map((m) => {
                const pct = m.total === 0 ? 0 : Math.round((m.completed / m.total) * 100);
                return (
                  <button
                    key={m.monthKey}
                    type="button"
                    onClick={() => handleSelectYearMonth(m.monthIndex)}
                    className={`flex min-h-[112px] flex-col justify-between rounded-xl border p-3.5 sm:p-4 text-left transition-all hover:-translate-y-0.5 ${
                      m.isCurrentMonth
                        ? 'border-[var(--accent-sage)] bg-[var(--accent-olive-soft)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-serif text-[17px] sm:text-lg font-medium text-[var(--text-primary)]">
                        {m.label}
                      </span>
                      {m.isCurrentMonth && (
                        <span className="shrink-0 rounded-full bg-[var(--accent-olive)] px-2 py-0.5 font-mono text-[10px] text-white dark:text-[#090909]">
                          Now
                        </span>
                      )}
                    </div>

                    <div className="mt-3 space-y-2">
                      <div className="flex items-baseline justify-between font-mono text-[12px] text-[var(--text-muted)] tabular-nums">
                        <span>{m.total === 0 ? 'Quiet' : `${m.total} scheduled`}</span>
                        {m.total > 0 && <span>{m.completed}/{m.total}</span>}
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--accent-olive-soft)]">
                        <div
                          className="h-full rounded-full bg-[var(--accent-sage)] transition-all"
                          style={{ width: `${m.total === 0 ? 0 : Math.max(8, pct)}%` }}
                        />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </ScrollReveal>

        {/* Desktop Selected day sidebar panel */}
        {viewMode !== 'year' && (
          <ScrollReveal delay={0.08} className="hidden lg:block lg:col-span-4 paper-card rounded-2xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-[12px] uppercase tracking-[0.18em] text-[var(--accent-sage)]">
                  Selected day
                </p>
                <h3 className="mt-1 font-mono text-lg font-medium tracking-tight text-[var(--text-primary)]">
                  {formatFriendlyDate(selectedDate)}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onOpenNewTaskForDate(selectedDate)}
                aria-label={`Add task for ${selectedDate}`}
                className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-[var(--accent-olive)] px-3 py-2 text-xs font-medium text-white dark:text-[#090909] hover:opacity-90 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Add task
              </button>
            </div>
            {renderTaskList(selectedTasks)}
          </ScrollReveal>
        )}
      </div>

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
            aria-label={`Tasks for ${formatFriendlyDate(selectedDate)}`}
            onClick={(e) => {
              if (e.target === e.currentTarget) onCloseMobileSheet?.();
            }}
          >
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ duration: 0.24, ease: PAPER_EASE }}
              className="w-full max-h-[80vh] flex flex-col rounded-t-3xl border-t border-[var(--border-hairline)] bg-[var(--bg-paper-solid)] px-4 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] shadow-2xl"
            >
              <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-[var(--border-strong)]" aria-hidden="true" />
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-[var(--border-hairline)]">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--accent-sage)]">
                    Selected day
                  </p>
                  <h3 className="mt-0.5 font-mono text-base font-medium text-[var(--text-primary)]">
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
                {renderTaskList(selectedTasks)}
              </div>

              <button
                type="button"
                onClick={() => {
                  onCloseMobileSheet?.();
                  onOpenNewTaskForDate(selectedDate);
                }}
                className="mt-4 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-olive)] px-4 py-2.5 text-sm font-medium text-white dark:text-[#090909]"
              >
                <Plus className="h-4 w-4" />
                Add task for this day
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
