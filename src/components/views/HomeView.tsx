import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Check,
  Edit3,
  MessageCircle,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type {
  ConnectedAppRecord,
  HabitItem,
  IntegrationProvider,
  NavSection,
  Priority,
  TaskItem,
  UserProfile,
} from '../../types';
import {
  calculateHabitStreak,
  composeLiveCompanionSummary,
  formatFriendlyDate,
  formatShortDate,
  getGreeting,
  todayISO,
} from '../../utils/planner';
import {
  CloudDoodle,
  LeafSprigDoodle,
  MoonStarsDoodle,
  StarDoodle,
  WavyUnderline,
} from '../Doodles';
import { MiloAvatar, readMiloAvatar } from '../MiloAvatar';
import { HomeConnectedAppsReminder } from '../ConnectedAppsPanels';
import { QuoteSlideshow } from '../QuoteSlideshow';
import { ParallaxShift, ScrollReveal } from '../MotionPrimitives';
import { getAuthHeaders } from '../../lib/firebase';

function priorityDotColor(p: Priority) {
  if (p === 'high') return 'bg-[#c45c52] dark:bg-[#d9786f]';
  if (p === 'medium') return 'bg-[var(--accent-sage)]';
  return 'bg-[#4f8a6b] dark:bg-[#6cb08c]';
}

function priorityCardClass(p: Priority, completed: boolean, isOverdue: boolean) {
  if (completed) {
    return 'border-[var(--border-hairline)] bg-[var(--bg-paper-soft)]/70 opacity-65';
  }
  const base =
    p === 'high' ? 'task-priority-high' : p === 'medium' ? 'task-priority-medium' : 'task-priority-low';
  return isOverdue ? `${base} border-[#c97a70]/50` : base;
}

export function HomeView({
  profile,
  tasks,
  habits,
  connectedApps,
  connectedContext = '',
  onNavigate,
  onOpenConnections,
  onOpenNewTask,
  onEditTask,
  onToggleTask,
  onDeleteTask,
  onQuickAddTask,
  onToggleHabitToday,
}: {
  profile: UserProfile;
  tasks: TaskItem[];
  habits: HabitItem[];
  connectedApps?: Record<IntegrationProvider, ConnectedAppRecord>;
  connectedContext?: string;
  onNavigate: (section: NavSection) => void;
  onOpenConnections?: () => void;
  onOpenNewTask: () => void;
  onEditTask: (task: TaskItem) => void;
  onToggleTask: (id: string) => void;
  onDeleteTask: (task: TaskItem) => void;
  onQuickAddTask: (title: string, priority?: Priority) => void;
  onToggleHabitToday: (habitId: string) => void;
}) {
  const today = todayISO();
  const greeting = getGreeting(new Date().getHours());
  const [quickTitle, setQuickTitle] = useState('');
  const [quickPriority, setQuickPriority] = useState<Priority>('medium');
  const [aiNote, setAiNote] = useState<string>('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');

  const todayTasks = useMemo(() => {
    const relevant = tasks.filter(
      (t) =>
        (!t.completed && Boolean(t.dueDate && t.dueDate <= today)) ||
        (t.completed && (t.completedAt?.slice(0, 10) === today || (!t.completedAt && t.dueDate === today))),
    );
    return relevant
      .sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        const pRank = (p: Priority) => (p === 'high' ? 0 : p === 'medium' ? 1 : 2);
        return pRank(a.priority) - pRank(b.priority);
      })
      .slice(0, 6);
  }, [tasks, today]);

  const liveCompanionText = aiNote || composeLiveCompanionSummary(tasks, today, profile.dailyIntention);

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTitle.trim()) return;
    onQuickAddTask(quickTitle.trim(), quickPriority);
    setQuickTitle('');
  };

  const handleRefreshAiNote = async () => {
    setAiLoading(true);
    setAiError('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/companion/nudge', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          companionName: profile.companionName,
          companionVibe: profile.companionVibe,
          userName: profile.displayName,
          today,
          dailyIntention: profile.dailyIntention,
          connectedContext,
          tasks: tasks.slice(0, 30).map((t) => ({
            title: t.title,
            completed: t.completed,
            priority: t.priority,
            dueDate: t.dueDate,
            category: t.category,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not reach Milo right now.');
      setAiNote(data.note || '');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to refresh note.');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="space-y-6 lg:space-y-7 pb-6 sm:pb-12">
      {/* Hero section — balanced two-column horizontal layer on desktop */}
      <ScrollReveal y={18}>
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center lg:gap-8 pt-1 sm:pt-2">
          <ParallaxShift offset={18} rotateRange={0.6} className="lg:col-span-6 space-y-4 relative min-w-0">
            <div className="flex items-center gap-2.5">
              <span className="font-mono text-[12px] font-medium uppercase tracking-[0.12em] text-[var(--accent-sage)] tabular-nums">
                {formatFriendlyDate(today)} · {new Date().getFullYear()}
              </span>
              <StarDoodle className="h-4 w-4 text-[var(--accent-sage)] animate-doodle-float shrink-0" />
            </div>

            <h1 className="text-[28px] font-medium tracking-tight text-[var(--text-primary)] sm:text-5xl lg:text-[52px] leading-[1.1]">
              {greeting},{' '}
              <span className="italic font-normal text-[var(--accent-sage)]">
                {profile.displayName || 'sunshine'}.
              </span>
            </h1>

            <div className="flex items-center gap-3 text-[var(--accent-sage)]">
              <WavyUnderline className="w-28 sm:w-32 h-3" />
              <CloudDoodle className="h-4 w-6 opacity-70" />
            </div>

            <p className="max-w-md text-[14px] sm:text-[15px] leading-relaxed text-[var(--text-secondary)]">
              A little more organised, a little more you. Sort today&apos;s priorities calmly, jot a quiet page, and move at your own pace.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={onOpenNewTask}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[var(--accent-olive)] px-5 py-2.5 text-sm font-medium text-white dark:text-[#090909] transition-transform hover:-translate-y-0.5 whitespace-nowrap"
              >
                <Plus className="h-4 w-4 shrink-0" />
                Add task
              </button>
              <button
                type="button"
                onClick={() => onNavigate('diary')}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-paper)] px-5 py-2.5 text-sm font-medium text-[var(--text-primary)] transition-all hover:-translate-y-0.5 hover:bg-[var(--bg-paper-soft)] whitespace-nowrap"
              >
                Open diary
                <ArrowRight className="h-4 w-4 shrink-0" />
              </button>
            </div>
          </ParallaxShift>

          {/* Right hero card: Midnight-renewing motivational quote slideshow */}
          <ParallaxShift offset={34} rotateRange={1.8} className="lg:col-span-6 min-w-0">
            <QuoteSlideshow />
          </ParallaxShift>
        </section>
      </ScrollReveal>

      {/* Main workspace: unchanged mobile stack (Today's list -> Habits -> Milo); balanced desktop layers (Today's list | Milo + Habits) */}
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-12 lg:items-stretch lg:gap-6">
        {/* Today's checklist */}
        <ScrollReveal delay={0.06} y={38} className="order-1 lg:col-span-7 min-w-0">
          <ParallaxShift offset={18} rotateRange={0.35} className="h-full">
          <section className="paper-card h-full rounded-2xl p-4 sm:p-6">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <h2 className="text-[20px] sm:text-2xl font-medium text-[var(--text-primary)]">Today&apos;s list</h2>
                <LeafSprigDoodle className="h-5 w-5 sm:h-6 sm:w-6 text-[var(--accent-sage)] animate-doodle-sway shrink-0" />
              </div>
              <button
                type="button"
                onClick={() => onNavigate('tasks')}
                className="min-h-[44px] inline-flex items-center font-mono text-[12px] text-[var(--accent-sage)] underline-offset-4 hover:underline whitespace-nowrap"
              >
                View all →
              </button>
            </div>

            {/* Quick-add stacked cleanly on mobile (input row 1, priority dots + Add row 2) */}
            <form onSubmit={handleQuickAdd} className="mt-4 sm:mt-5 flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <input
                type="text"
                aria-label="Quick add a task for today"
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                placeholder="Quick add a task..."
                className="min-h-[44px] w-full flex-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-4 py-2.5 text-[16px] sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-olive)] focus:outline-none"
              />
              <div className="flex items-center justify-between sm:justify-start gap-2.5 shrink-0">
                <div className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-2" aria-label="Task priority">
                  {(['high', 'medium', 'low'] as Priority[]).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setQuickPriority(p)}
                      aria-label={`Set priority ${p}`}
                      aria-pressed={quickPriority === p}
                      className={`flex h-9 w-9 sm:h-7 sm:w-7 items-center justify-center rounded-full transition-transform ${
                        quickPriority === p ? 'scale-105 ring-2 ring-[var(--text-primary)]/50' : 'opacity-55 hover:opacity-100'
                      }`}
                    >
                      <span className={`h-3 w-3 rounded-full ${priorityDotColor(p)}`} />
                    </button>
                  ))}
                </div>
                <button
                  type="submit"
                  className="min-h-[44px] flex-1 sm:flex-initial rounded-xl bg-[var(--accent-olive)] px-5 py-2.5 text-sm font-medium text-white dark:text-[#090909] transition-transform hover:-translate-y-0.5 whitespace-nowrap"
                >
                  Add
                </button>
              </div>
            </form>

            <div className="mt-4 space-y-2.5">
              {todayTasks.length === 0 ? (
                <div className="py-8 sm:py-10 text-center space-y-2">
                  <MoonStarsDoodle className="mx-auto h-12 w-12 text-[var(--accent-sage)]" />
                  <p className="text-[14px] text-[var(--text-secondary)]">
                    All clear right now. Enjoy the quiet sky.
                  </p>
                </div>
              ) : (
                todayTasks.map((task) => {
                  const isOverdue = !task.completed && Boolean(task.dueDate && task.dueDate < today);
                  return (
                    <motion.div
                      key={task.id}
                      layout
                      whileHover={{ x: 3 }}
                      transition={{ duration: 0.18 }}
                      className={`group flex items-center gap-2 sm:gap-3 rounded-xl border px-2.5 py-2.5 sm:px-4 sm:py-3.5 transition-colors ${priorityCardClass(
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
                        className={`h-2.5 w-2.5 shrink-0 rounded-full ${priorityDotColor(task.priority)} ${
                          task.completed ? 'opacity-40' : ''
                        }`}
                      />

                      <div className="min-w-0 flex-1">
                        <p
                          className={`break-words text-[15px] sm:text-sm font-medium leading-snug ${
                            task.completed
                              ? 'line-through text-[var(--text-muted)]'
                              : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {task.title}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[12px] font-mono text-[var(--text-muted)]">
                          <span>{task.category}</span>
                          {isOverdue && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[#c45c52] dark:text-[#e08b7e] font-medium">Overdue</span>
                            </>
                          )}
                          {!task.completed && task.priority === 'high' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[#c45c52] dark:text-[#e08b7e]">High</span>
                            </>
                          )}
                          {task.dueDate && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">
                                {isOverdue ? formatShortDate(task.dueDate) : task.dueTime || 'Today'}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center shrink-0 opacity-85 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={() => onEditTask(task)}
                          aria-label={`Edit "${task.title}"`}
                          className="flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)]"
                        >
                          <Edit3 className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteTask(task)}
                          aria-label={`Delete "${task.title}"`}
                          className="flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[#c45c52]/12 hover:text-[#c45c52] dark:hover:text-[#e08b7e]"
                        >
                          <Trash2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                        </button>
                      </div>
                    </motion.div>
                  );
                })
              )}
            </div>
          </section>
          </ParallaxShift>
        </ScrollReveal>

        {/* Right column on desktop: Milo + Daily Habits stacked snugly beside Today's list */}
        <div className="contents lg:col-span-5 lg:flex lg:flex-col lg:gap-6 min-w-0">
          {/* Daily Habits (mobile order-2, desktop below Milo) */}
          <ScrollReveal delay={0.1} y={24} className="order-2 lg:order-2 min-w-0 lg:flex-1">
          <ParallaxShift offset={20} rotateRange={-0.35} className="h-full">
          <section className="paper-card h-full rounded-2xl p-4 sm:p-6">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <h2 className="text-[20px] sm:text-xl font-medium text-[var(--text-primary)]">Daily habits</h2>
                <StarDoodle className="h-4 w-4 text-[var(--accent-sage)] shrink-0" />
              </div>
              <button
                type="button"
                onClick={() => onNavigate('tasks')}
                className="min-h-[44px] inline-flex items-center font-mono text-[12px] text-[var(--accent-sage)] underline-offset-4 hover:underline whitespace-nowrap"
              >
                Manage →
              </button>
            </div>

            {habits.length === 0 ? (
              <p className="mt-4 text-[14px] text-[var(--text-muted)]">No habits yet.</p>
            ) : (
              <div className="mt-4 grid grid-cols-1 gap-2.5 min-[400px]:grid-cols-2">
                {habits.slice(0, 4).map((habit) => {
                  const doneToday = habit.completedDates.includes(today);
                  const streak = calculateHabitStreak(habit.completedDates, today);
                  return (
                    <motion.button
                      key={habit.id}
                      type="button"
                      whileTap={{ scale: 0.98 }}
                      onClick={() => onToggleHabitToday(habit.id)}
                      className={`flex min-h-[54px] items-center justify-between rounded-xl border px-4 py-3 text-left transition-colors ${
                        doneToday
                          ? 'border-[var(--accent-sage)] bg-[var(--accent-olive-soft)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="min-w-0 pr-3">
                        <p className={`truncate text-[14px] font-medium ${doneToday ? 'text-[var(--accent-sage)]' : 'text-[var(--text-primary)]'}`}>
                          {habit.name}
                        </p>
                        <p className="font-mono text-[12px] text-[var(--text-muted)] tabular-nums">
                          {streak > 0 ? `${streak}d streak` : doneToday ? 'Done' : 'Ready'}
                        </p>
                      </div>
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                          doneToday
                            ? 'border-[var(--accent-sage)] bg-[var(--accent-sage)] text-white dark:text-[#090909]'
                            : 'border-[var(--border-strong)]'
                        }`}
                      >
                        {doneToday && <Check className="h-3 w-3" strokeWidth={2.5} />}
                      </span>
                    </motion.button>
                  );
                })}
              </div>
            )}
          </section>
          </ParallaxShift>
        </ScrollReveal>

        {/* Milo check-in card (mobile order-3, desktop top of right column) */}
        <ScrollReveal delay={0.08} y={24} className="order-3 lg:order-1 min-w-0">
          <ParallaxShift offset={16} rotateRange={-0.45}>
          <section className="paper-card rounded-2xl p-4 sm:p-6">
            <div className="flex items-start gap-3.5 sm:gap-4">
              <div className="h-14 w-14 sm:h-16 sm:w-16 shrink-0 overflow-hidden rounded-full border border-[var(--border-hairline)] shadow-xs">
                <MiloAvatar style={profile.miloAvatar || readMiloAvatar()} className="h-14 w-14 sm:h-16 sm:w-16" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[20px] sm:text-xl font-medium text-[var(--text-primary)]">
                    {profile.companionName}
                  </h2>
                  <button
                    type="button"
                    onClick={handleRefreshAiNote}
                    disabled={aiLoading}
                    aria-label="Refresh companion note"
                    className="flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)] disabled:opacity-50"
                  >
                    <RefreshCw className={`h-4 w-4 sm:h-3.5 sm:w-3.5 ${aiLoading ? 'animate-spin' : ''}`} />
                  </button>
                </div>
                <p className="mt-1 text-[14px] leading-relaxed text-[var(--text-secondary)]">
                  {liveCompanionText}
                </p>
                {aiError && <p className="mt-2 text-xs text-[#c45c52] dark:text-[#e08b7e]">{aiError}</p>}
              </div>
            </div>

            <div className="mt-4 sm:mt-5 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between border-t border-[var(--border-hairline)] pt-4">
              <span className="font-mono text-[12px] text-[var(--text-muted)]">
                Fast check-in mode
              </span>
              <button
                type="button"
                onClick={() => onNavigate('companion')}
                className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-[var(--accent-olive-soft)] px-4 py-2 text-sm sm:text-xs font-medium text-[var(--accent-sage)] transition-colors hover:opacity-85 whitespace-nowrap shrink-0"
              >
                <MessageCircle className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                Chat with {profile.companionName}
              </button>
            </div>
          </section>
          </ParallaxShift>
        </ScrollReveal>
        </div>
      </div>

      {/* Occasional gentle reminder to connect apps — tapping jumps to Settings → Connections */}
      {connectedApps && (
        <HomeConnectedAppsReminder
          records={connectedApps}
          onOpenConnections={onOpenConnections || (() => onNavigate('settings'))}
        />
      )}
    </div>
  );
}
