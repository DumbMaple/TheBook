import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Check,
  Edit3,
  Plus,
  Repeat,
  Search,
  Trash2,
} from 'lucide-react';
import type { HabitItem, Priority, TaskItem } from '../../types';
import {
  addDaysISO,
  calculateHabitStreak,
  filterTasksForView,
  formatShortDate,
  type TaskSortBy,
  type TaskStatusFilter,
  type TaskViewTab,
  todayISO,
} from '../../utils/planner';
import { MoonStarsDoodle } from '../Doodles';
import { ScrollReveal } from '../MotionPrimitives';

function priorityDot(p: Priority) {
  if (p === 'high') return 'bg-[#c45c52] dark:bg-[#d9786f]';
  if (p === 'medium') return 'bg-[var(--accent-sage)]';
  return 'bg-[#4f8a6b] dark:bg-[#6cb08c]';
}

function priorityCardClass(p: Priority, completed: boolean, isOverdue: boolean) {
  if (completed) {
    return 'border-[var(--border-hairline)] bg-[var(--bg-paper-soft)]/65 opacity-65';
  }
  const base =
    p === 'high' ? 'task-priority-high' : p === 'medium' ? 'task-priority-medium' : 'task-priority-low';
  return isOverdue ? `${base} border-[#c97a70]/50` : base;
}

export function TasksView({
  tasks,
  habits,
  categories,
  onOpenNewTask,
  onEditTask,
  onToggleTask,
  onDeleteTask,
  onAddCategory,
  onAddHabit,
  onToggleHabitToday,
  onDeleteHabit,
}: {
  tasks: TaskItem[];
  habits: HabitItem[];
  categories: string[];
  onOpenNewTask: () => void;
  onEditTask: (task: TaskItem) => void;
  onToggleTask: (id: string) => void;
  onDeleteTask: (task: TaskItem) => void;
  onAddCategory: (name: string) => void;
  onAddHabit: (name: string, category: string) => void;
  onToggleHabitToday: (habitId: string, dateIso?: string) => void;
  onDeleteHabit: (habit: HabitItem) => void;
}) {
  const today = todayISO();
  const [activeTab, setActiveTab] = useState<TaskViewTab | 'habits'>('today');
  const [statusFilter, setStatusFilter] = useState<TaskStatusFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<TaskSortBy>('priority');
  const [searchQuery, setSearchQuery] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [newHabitName, setNewHabitName] = useState('');
  const [newHabitCategory, setNewHabitCategory] = useState(categories[0] || 'Wellness');

  const filteredTasks = useMemo(() => {
    if (activeTab === 'habits') return [];
    return filterTasksForView(
      tasks,
      activeTab,
      today,
      statusFilter,
      categoryFilter,
      searchQuery,
      sortBy,
    );
  }, [tasks, activeTab, today, statusFilter, categoryFilter, searchQuery, sortBy]);

  const last7Days = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => addDaysISO(today, i - 6));
  }, [today]);

  const handleAddCategorySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newCategory.trim();
    if (!clean) return;
    onAddCategory(clean);
    setNewCategory('');
  };

  const handleAddHabitSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newHabitName.trim();
    if (!clean) return;
    onAddHabit(clean, newHabitCategory);
    setNewHabitName('');
  };

  const tabs: Array<{ id: TaskViewTab | 'habits'; label: string }> = [
    { id: 'today', label: 'Today' },
    { id: 'upcoming', label: 'Upcoming' },
    { id: 'all', label: 'All tasks' },
    { id: 'completed', label: 'Completed' },
    { id: 'habits', label: 'Habits' },
  ];

  return (
    <div className="space-y-6 sm:space-y-8 pb-6 sm:pb-16">
      <ScrollReveal>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-[28px] sm:text-4xl font-medium tracking-tight text-[var(--text-primary)] leading-[1.12]">
              My tasks
            </h1>
          </div>
          {activeTab !== 'habits' && (
            <button
              type="button"
              data-tour="tasks-new"
              onClick={onOpenNewTask}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[var(--accent-olive)] px-5 py-2.5 text-sm font-medium text-white dark:text-[#090909] transition-transform hover:-translate-y-0.5 whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              New task
            </button>
          )}
        </div>
      </ScrollReveal>

      {/* Tabs */}
      <div
        data-tour="tasks-tabs"
        role="tablist"
        aria-label="Task views"
        className="flex flex-wrap items-center gap-1 border-b border-[var(--border-hairline)] pb-1"
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`relative min-h-[44px] px-3.5 sm:px-4 py-2 text-[14px] sm:text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {tab.label}
              {isActive && (
                <motion.span
                  layoutId="tasks-active-tab-line"
                  className="absolute inset-x-2 -bottom-1 h-0.5 rounded-full bg-[var(--accent-sage)]"
                />
              )}
            </button>
          );
        })}
      </div>

      {activeTab === 'habits' ? (
        <ScrollReveal className="space-y-6">
          <div className="paper-card rounded-2xl p-6 sm:p-7">
            <h2 className="text-2xl font-medium text-[var(--text-primary)]">Daily habits</h2>
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              Tiny daily wins. Tap any date square to check it off.
            </p>

            <form onSubmit={handleAddHabitSubmit} className="mt-5 flex flex-col gap-3 sm:flex-row">
              <input
                type="text"
                value={newHabitName}
                onChange={(e) => setNewHabitName(e.target.value)}
                placeholder="e.g., Drink 2L water, Read 5 pages..."
                aria-label="New habit name"
                className="flex-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-4 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-olive)] focus:outline-none"
              />
              <select
                value={newHabitCategory}
                onChange={(e) => setNewHabitCategory(e.target.value)}
                aria-label="Habit category"
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:border-[var(--accent-olive)] focus:outline-none"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="rounded-xl bg-[var(--accent-olive)] px-5 py-2.5 text-sm font-medium text-white dark:text-[#090909] whitespace-nowrap"
              >
                Add habit
              </button>
            </form>

            {habits.length === 0 ? (
              <p className="mt-8 text-center text-sm text-[var(--text-muted)]">No habits yet.</p>
            ) : (
              <div className="mt-6 space-y-3">
                {habits.map((habit) => {
                  const streak = calculateHabitStreak(habit.completedDates, today);
                  const doneToday = habit.completedDates.includes(today);
                  return (
                    <div
                      key={habit.id}
                      className="flex flex-col gap-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <p className={`text-sm font-medium ${doneToday ? 'text-[var(--accent-sage)]' : 'text-[var(--text-primary)]'}`}>
                          {habit.name}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                          {habit.category} · {streak > 0 ? `${streak}d streak` : 'Fresh start'}
                        </p>
                      </div>

                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end">
                        <div className="flex flex-wrap items-center gap-1.5" aria-label={`Past 7 days for ${habit.name}`}>
                          {last7Days.map((dayIso) => {
                            const checked = habit.completedDates.includes(dayIso);
                            const label = dayIso.slice(8);
                            return (
                              <button
                                key={dayIso}
                                type="button"
                                onClick={() => onToggleHabitToday(habit.id, dayIso)}
                                aria-label={`Toggle ${habit.name} for ${dayIso}`}
                                className={`flex h-9 w-9 sm:h-7 sm:w-7 items-center justify-center rounded-lg border font-mono text-[12px] tabular-nums transition-colors ${
                                  checked
                                    ? 'border-[var(--accent-sage)] bg-[var(--accent-sage)] text-white dark:text-[#090909]'
                                    : dayIso === today
                                      ? 'border-[var(--accent-olive)] bg-[var(--bg-paper)] text-[var(--text-primary)]'
                                      : 'border-[var(--border-hairline)] bg-[var(--bg-paper)] text-[var(--text-muted)]'
                                }`}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>

                        <button
                          type="button"
                          onClick={() => onDeleteHabit(habit)}
                          aria-label={`Delete habit "${habit.name}"`}
                          className="self-end sm:self-auto flex h-10 w-10 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[#c45c52]/12 hover:text-[#c45c52] dark:hover:text-[#e08b7e]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </ScrollReveal>
      ) : (
        <div className="space-y-6">
          {/* Filters */}
          <div data-tour="tasks-filters" className="grid grid-cols-1 gap-3 md:grid-cols-12">
            <div className="relative md:col-span-5">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search tasks..."
                aria-label="Search tasks"
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper)] py-2.5 pl-10 pr-4 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-olive)] focus:outline-none"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as TaskStatusFilter)}
              aria-label="Filter by status"
              className="md:col-span-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper)] px-3 py-2.5 text-sm text-[var(--text-primary)] focus:border-[var(--accent-olive)] focus:outline-none"
            >
              <option value="all">All status</option>
              <option value="pending">Pending</option>
              <option value="completed">Done</option>
              <option value="overdue">Overdue</option>
              <option value="upcoming">Upcoming</option>
            </select>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by category"
              className="md:col-span-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper)] px-3 py-2.5 text-sm text-[var(--text-primary)] focus:border-[var(--accent-olive)] focus:outline-none"
            >
              <option value="all">All categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as TaskSortBy)}
              aria-label="Sort tasks"
              className="md:col-span-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper)] px-3 py-2.5 text-sm text-[var(--text-primary)] focus:border-[var(--accent-olive)] focus:outline-none"
            >
              <option value="priority">By color</option>
              <option value="date">By date</option>
              <option value="created">Newest</option>
            </select>
          </div>

          {filteredTasks.length === 0 ? (
            <div className="paper-card mx-auto max-w-lg rounded-2xl p-10 text-center space-y-3">
              <MoonStarsDoodle className="mx-auto h-14 w-14 text-[var(--accent-sage)]" />
              <h3 className="text-xl font-medium text-[var(--text-primary)]">
                Nothing on your plate right now.
              </h3>
              <p className="text-sm text-[var(--text-secondary)]">
                Enjoy the breathing room under the stars.
              </p>
              <button
                type="button"
                onClick={onOpenNewTask}
                className="mt-2 inline-flex items-center gap-2 rounded-xl bg-[var(--accent-olive)] px-5 py-2.5 text-sm font-medium text-white dark:text-[#090909]"
              >
                <Plus className="h-4 w-4" />
                Add task
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredTasks.map((task) => {
                const isOverdue = !task.completed && Boolean(task.dueDate && task.dueDate < today);
                return (
                  <motion.article
                    key={task.id}
                    layout
                    initial={{ opacity: 0, y: 12 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 'some' }}
                    whileHover={{ x: 4 }}
                    transition={{ duration: 0.2 }}
                    className={`paper-card flex items-center gap-2.5 sm:gap-4 rounded-2xl px-3 py-3 sm:px-5 sm:py-4 ${priorityCardClass(
                      task.priority,
                      task.completed,
                      isOverdue,
                    )}`}
                  >
                    <button
                      type="button"
                      onClick={() => onToggleTask(task.id)}
                      aria-label={task.completed ? `Mark "${task.title}" incomplete` : `Complete "${task.title}"`}
                      className="flex h-11 w-11 sm:h-7 sm:w-7 shrink-0 items-center justify-center rounded-xl -ml-1 sm:ml-0"
                    >
                      <span
                        className={`flex h-5 w-5 items-center justify-center rounded-md border transition-colors ${
                          task.completed
                            ? 'border-[var(--accent-olive)] bg-[var(--accent-olive)] text-white dark:text-[#090909]'
                            : 'border-[var(--border-strong)] bg-transparent hover:border-[var(--text-primary)]'
                        }`}
                      >
                        {task.completed && <Check className="h-3.5 w-3.5" strokeWidth={2.5} />}
                      </span>
                    </button>

                    <span
                      aria-hidden="true"
                      className={`h-2.5 w-2.5 shrink-0 rounded-full ${priorityDot(task.priority)} ${
                        task.completed ? 'opacity-40' : ''
                      }`}
                    />

                    <div className="min-w-0 flex-1">
                      <h3
                        className={`font-sans text-[15px] sm:text-base font-medium leading-snug break-words ${
                          task.completed
                            ? 'line-through text-[var(--text-muted)]'
                            : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {task.title}
                      </h3>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[12px] text-[var(--text-muted)]">
                        <span>{task.category}</span>
                        {!task.completed && task.priority === 'high' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#c45c52] dark:text-[#e08b7e]">High</span>
                          </>
                        )}
                        {task.dueDate && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className={`tabular-nums ${isOverdue ? 'text-[#c45c52] dark:text-[#e08b7e] font-medium' : ''}`}>
                              {isOverdue ? 'Overdue · ' : ''}
                              {formatShortDate(task.dueDate)}
                              {task.dueTime ? ` ${task.dueTime}` : ''}
                            </span>
                          </>
                        )}
                        {task.recurring !== 'none' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1">
                              <Repeat className="h-3 w-3" />
                              {task.recurring}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center shrink-0">
                      <button
                        type="button"
                        onClick={() => onEditTask(task)}
                        aria-label={`Edit "${task.title}"`}
                        className="flex h-10 w-10 sm:h-9 sm:w-9 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)]"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteTask(task)}
                        aria-label={`Delete "${task.title}"`}
                        className="flex h-10 w-10 sm:h-9 sm:w-9 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[#c45c52]/12 hover:text-[#c45c52] dark:hover:text-[#e08b7e]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </motion.article>
                );
              })}
            </div>
          )}

          {/* Custom categories */}
          <div className="paper-card rounded-2xl p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="font-mono text-xs text-[var(--text-muted)]">
              <span className="text-[var(--text-secondary)]">Categories: </span>
              {categories.join(' · ')}
            </div>
            <form onSubmit={handleAddCategorySubmit} className="flex items-center gap-2 shrink-0">
              <input
                type="text"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                placeholder="New category..."
                aria-label="New category name"
                className="w-36 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-3 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-olive)] focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-paper-soft)]"
              >
                Add
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
