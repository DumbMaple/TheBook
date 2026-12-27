import React, { useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import type { TaskItem } from '../../types';
import {
  addDaysISO,
  formatFriendlyDate,
  getMonthCalendarCells,
  getWeekDays,
  parseISODate,
  todayISO,
} from '../../utils/planner';
import { StarDoodle } from '../Doodles';
import { ScrollReveal } from '../MotionPrimitives';

const PRIORITY_DOT: Record<TaskItem['priority'], string> = {
  high: 'bg-red-500',
  medium: 'bg-yellow-400',
  low: 'bg-emerald-500',
};

export function CalendarView({
  tasks,
  onToggleTask,
  onOpenNewTaskForDate,
}: {
  tasks: TaskItem[];
  onToggleTask: (id: string) => void;
  onOpenNewTaskForDate: (dateIso: string) => void;
}) {
  const today = todayISO();
  const [viewMode, setViewMode] = useState<'month' | 'week'>('month');
  const [selectedDate, setSelectedDate] = useState(today);
  const [anchorDate, setAnchorDate] = useState(today);

  const anchorObj = useMemo(() => parseISODate(anchorDate), [anchorDate]);

  const monthCells = useMemo(
    () => getMonthCalendarCells(anchorObj.getFullYear(), anchorObj.getMonth()),
    [anchorObj],
  );
  const weekDays = useMemo(() => getWeekDays(anchorDate), [anchorDate]);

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

  const selectedTasks = tasksByDate.get(selectedDate) || [];

  const handlePrev = () => {
    if (viewMode === 'week') {
      setAnchorDate((prev) => addDaysISO(prev, -7));
    } else {
      const d = new Date(anchorObj.getFullYear(), anchorObj.getMonth() - 1, 1);
      setAnchorDate(
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`,
      );
    }
  };

  const handleNext = () => {
    if (viewMode === 'week') {
      setAnchorDate((prev) => addDaysISO(prev, 7));
    } else {
      const d = new Date(anchorObj.getFullYear(), anchorObj.getMonth() + 1, 1);
      setAnchorDate(
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`,
      );
    }
  };

  return (
    <div className="space-y-8 pb-12">
      <ScrollReveal>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[var(--accent-sage)] flex items-center gap-1.5">
              <span>Seasons &amp; days</span>
              <StarDoodle className="h-3.5 w-3.5 animate-doodle-float" />
            </p>
            <h1 className="mt-1 text-4xl font-medium tracking-tight text-[var(--text-primary)]">
              Calendar
            </h1>
            <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
              Click any date to see its list or tuck a new task onto the page.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper)] p-1">
              <button
                type="button"
                onClick={() => setViewMode('month')}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  viewMode === 'month'
                    ? 'bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setViewMode('week')}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  viewMode === 'week'
                    ? 'bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                Weekly
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setAnchorDate(today);
                setSelectedDate(today);
              }}
              className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-paper)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-paper-soft)] whitespace-nowrap"
            >
              Today
            </button>
          </div>
        </div>
      </ScrollReveal>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
        <ScrollReveal className="lg:col-span-8 paper-card rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-2xl font-medium text-[var(--text-primary)]">
              {anchorObj.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrev}
                aria-label={viewMode === 'week' ? 'Previous week' : 'Previous month'}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-hairline)] text-[var(--text-primary)] hover:bg-[var(--bg-paper-soft)]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleNext}
                aria-label={viewMode === 'week' ? 'Next week' : 'Next month'}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-hairline)] text-[var(--text-primary)] hover:bg-[var(--bg-paper-soft)]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-2 text-center text-xs font-medium text-[var(--text-muted)]">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>

          {viewMode === 'month' ? (
            <div className="grid grid-cols-7 gap-2">
              {monthCells.map((cell) => {
                const dayTasks = tasksByDate.get(cell.iso) || [];
                const isToday = cell.iso === today;
                const isSelected = cell.iso === selectedDate;
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() => setSelectedDate(cell.iso)}
                    className={`min-h-[78px] sm:min-h-[92px] rounded-xl border p-2 text-left transition-all flex flex-col justify-between ${
                      !cell.inMonth
                        ? 'border-transparent opacity-35'
                        : isSelected
                          ? 'border-[var(--accent-olive)] bg-[var(--accent-olive-soft)]'
                          : isToday
                            ? 'border-[var(--accent-sage)] bg-[var(--bg-canvas)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full font-mono text-xs tabular-nums ${
                        isToday
                          ? 'bg-[var(--accent-olive)] font-medium text-white dark:text-[#090909]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {cell.day}
                    </span>

                    <div className="mt-1 space-y-0.5 overflow-hidden">
                      {dayTasks.slice(0, 2).map((t) => (
                        <p
                          key={t.id}
                          className={`flex items-center gap-1 truncate text-[11px] leading-tight ${
                            t.completed
                              ? 'line-through text-[var(--text-muted)]'
                              : 'text-[var(--text-primary)]'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${t.completed ? 'bg-[var(--border-strong)]' : PRIORITY_DOT[t.priority]}`}
                            aria-hidden="true"
                          />
                          <span className="truncate">{t.title}</span>
                        </p>
                      ))}
                      {dayTasks.length > 2 && (
                        <p className="font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                          +{dayTasks.length - 2} more
                        </p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-7">
              {weekDays.map((wd) => {
                const dayTasks = tasksByDate.get(wd.iso) || [];
                const isToday = wd.iso === today;
                const isSelected = wd.iso === selectedDate;
                return (
                  <button
                    key={wd.iso}
                    type="button"
                    onClick={() => setSelectedDate(wd.iso)}
                    className={`min-h-[140px] rounded-xl border p-3 text-left flex flex-col ${
                      isSelected
                        ? 'border-[var(--accent-olive)] bg-[var(--accent-olive-soft)]'
                        : isToday
                          ? 'border-[var(--accent-sage)] bg-[var(--bg-canvas)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)]'
                    }`}
                  >
                    <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">{wd.weekday}</span>
                    <span className="mt-0.5 font-mono text-xl tabular-nums text-[var(--text-primary)]">
                      {wd.day}
                    </span>
                    <div className="mt-2 space-y-1">
                      {dayTasks.map((t) => (
                        <p
                          key={t.id}
                          className={`flex items-center gap-1.5 truncate text-xs ${
                            t.completed ? 'line-through text-[var(--text-muted)]' : 'text-[var(--text-primary)]'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${t.completed ? 'bg-[var(--border-strong)]' : PRIORITY_DOT[t.priority]}`}
                            aria-hidden="true"
                          />
                          <span className="truncate">{t.title}</span>
                        </p>
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </ScrollReveal>

        {/* Selected day sidebar panel */}
        <ScrollReveal delay={0.08} className="lg:col-span-4 paper-card rounded-2xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[var(--accent-sage)]">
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
              className="inline-flex items-center gap-1 rounded-xl bg-[var(--accent-olive)] px-3 py-2 text-xs font-medium text-white dark:text-[#090909] hover:opacity-90 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Add task
            </button>
          </div>

          {selectedTasks.length === 0 ? (
            <p className="py-6 text-sm text-[var(--text-muted)]">
              No tasks scheduled for this date. A quiet open page.
            </p>
          ) : (
            <div className="space-y-2.5">
              {selectedTasks.map((t) => (
                <div
                  key={t.id}
                  className={`flex items-start gap-3 rounded-xl border p-3 transition-colors ${
                    t.completed
                      ? 'border-[var(--border-hairline)] bg-[var(--bg-paper-soft)]/60 opacity-70'
                      : `task-priority-${t.priority}`
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onToggleTask(t.id)}
                    aria-label={t.completed ? `Mark "${t.title}" incomplete` : `Complete "${t.title}"`}
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                      t.completed
                        ? 'border-[var(--accent-olive)] bg-[var(--accent-olive)] text-white dark:text-[#090909]'
                        : 'border-[var(--border-strong)]'
                    }`}
                  >
                    {t.completed && <Check className="h-3 w-3" strokeWidth={2.5} />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      {!t.completed && (
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${PRIORITY_DOT[t.priority]}`}
                          aria-hidden="true"
                        />
                      )}
                      <p
                        className={`text-sm font-medium truncate ${
                          t.completed ? 'line-through text-[var(--text-muted)]' : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {t.title}
                      </p>
                    </div>
                    <p className="mt-0.5 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                      {t.category}
                      {t.dueTime ? ` · ${t.dueTime}` : ''}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </ScrollReveal>
      </div>
    </div>
  );
}
