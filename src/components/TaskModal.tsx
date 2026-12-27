import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import type { Priority, RecurringRule, TaskItem } from '../types';
import { todayISO } from '../utils/planner';
import { PAPER_EASE } from './MotionPrimitives';
import { ScrollTimePicker } from './ScrollTimePicker';

export interface TaskFormPayload {
  title: string;
  notes: string;
  priority: Priority;
  category: string;
  dueDate: string;
  dueTime: string;
  recurring: RecurringRule;
}

const PRIORITY_OPTIONS: Array<{ value: Priority; label: string; dot: string; activeRing: string }> = [
  {
    value: 'high',
    label: 'High',
    dot: 'bg-[#c45c52] dark:bg-[#d9786f]',
    activeRing: 'border-[#c45c52]/70 bg-[#c45c52]/10 text-[#9b3d35] dark:border-[#d9786f]/65 dark:bg-[#d9786f]/12 dark:text-[#f0b4ae]',
  },
  {
    value: 'medium',
    label: 'Medium',
    dot: 'bg-[var(--accent-sage)]',
    activeRing: 'border-[var(--accent-sage)] bg-[var(--accent-olive-soft)] text-[var(--text-primary)]',
  },
  {
    value: 'low',
    label: 'Low',
    dot: 'bg-[#4f8a6b] dark:bg-[#6cb08c]',
    activeRing: 'border-[#4f8a6b]/70 bg-[#4f8a6b]/10 text-[#2e6347] dark:border-[#6cb08c]/65 dark:bg-[#6cb08c]/12 dark:text-[#b2dec5]',
  },
];

export function TaskModal({
  open,
  editingTask,
  defaultDueDate,
  categories,
  onSave,
  onClose,
}: {
  open: boolean;
  editingTask: TaskItem | null;
  defaultDueDate?: string;
  categories: string[];
  onSave: (payload: TaskFormPayload, editId?: string) => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<Priority>('medium');
  const [category, setCategory] = useState(categories[0] || 'Personal');
  const [dueDate, setDueDate] = useState(todayISO());
  const [dueTime, setDueTime] = useState('');
  const [recurring, setRecurring] = useState<RecurringRule>('none');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingTask) {
      setTitle(editingTask.title);
      setPriority(editingTask.priority);
      setCategory(editingTask.category || categories[0] || 'Personal');
      setDueDate(editingTask.dueDate);
      setDueTime(editingTask.dueTime);
      setRecurring(editingTask.recurring);
    } else {
      setTitle('');
      setPriority('medium');
      setCategory(categories[0] || 'Personal');
      setDueDate(defaultDueDate !== undefined ? defaultDueDate : todayISO());
      setDueTime('');
      setRecurring('none');
    }
    setError('');
  }, [open, editingTask, defaultDueDate, categories]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Give your task a quick title first.');
      return;
    }
    onSave(
      {
        title: cleanTitle.slice(0, 160),
        notes: '',
        priority,
        category: (category.trim() || 'Personal').slice(0, 40),
        dueDate,
        dueTime,
        recurring,
      },
      editingTask?.id,
    );
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[3px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="task-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.22, ease: PAPER_EASE }}
            className="paper-card w-full max-w-md rounded-2xl p-6 sm:p-7"
          >
            <div className="flex items-center justify-between">
              <h3 id="task-modal-title" className="text-2xl font-semibold text-[var(--text-primary)]">
                {editingTask ? 'Edit task' : 'Add task'}
              </h3>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close task dialog"
                className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-5">
              <div>
                <label htmlFor="task-title-input" className="block text-xs font-mono uppercase tracking-[0.06em] text-[var(--text-muted)]">
                  Task
                </label>
                <input
                  id="task-title-input"
                  type="text"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="e.g., Finish slides before 5"
                  className="mt-2 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-4 py-2.5 text-[16px] sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-olive)] focus:outline-none"
                  autoFocus
                />
                {error && <p className="mt-1.5 text-xs text-red-400">{error}</p>}
              </div>

              {/* Traffic-light priority selector: Red / Yellow / Green */}
              <div>
                <span className="block text-xs font-mono uppercase tracking-[0.06em] text-[var(--text-muted)]">
                  Priority
                </span>
                <div className="mt-2 grid grid-cols-3 gap-2.5">
                  {PRIORITY_OPTIONS.map((opt) => {
                    const selected = priority === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setPriority(opt.value)}
                        aria-pressed={selected}
                        className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium transition-all ${
                          selected
                            ? opt.activeRing
                            : 'border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <span className={`h-2.5 w-2.5 rounded-full ${opt.dot}`} aria-hidden="true" />
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="task-due-date" className="block text-xs font-mono uppercase tracking-[0.06em] text-[var(--text-muted)]">
                    Due date
                  </label>
                  <input
                    id="task-due-date"
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:border-[var(--accent-olive)] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="task-due-time" className="block text-xs font-mono uppercase tracking-[0.06em] text-[var(--text-muted)]">
                    Time
                  </label>
                  <ScrollTimePicker
                    id="task-due-time"
                    value={dueTime}
                    onChange={setDueTime}
                    allowClear
                    placeholder="No time"
                    ariaLabel="Task due time"
                    className="mt-1.5"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="task-category" className="block text-xs font-mono uppercase tracking-[0.06em] text-[var(--text-muted)]">
                    Category
                  </label>
                  <select
                    id="task-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-3 py-2.5 text-sm text-[var(--text-primary)] focus:border-[var(--accent-olive)] focus:outline-none"
                  >
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="task-recurring" className="block text-xs font-mono uppercase tracking-[0.06em] text-[var(--text-muted)]">
                    Repeat
                  </label>
                  <select
                    id="task-recurring"
                    value={recurring}
                    onChange={(e) => setRecurring(e.target.value as RecurringRule)}
                    className="mt-1.5 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-3 py-2.5 text-sm text-[var(--text-primary)] focus:border-[var(--accent-olive)] focus:outline-none"
                  >
                    <option value="none">One-time</option>
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] rounded-xl border border-[var(--border-strong)] px-4 py-2 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)] whitespace-nowrap"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] rounded-xl bg-[var(--accent-olive)] px-5 py-2 text-sm font-medium text-white dark:text-[#090909] transition-opacity hover:opacity-90 whitespace-nowrap"
                >
                  {editingTask ? 'Save' : 'Add task'}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
