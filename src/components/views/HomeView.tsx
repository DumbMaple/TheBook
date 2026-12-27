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
  if (p === 'high') return 'bg-red-500';
  if (p === 'medium') return 'bg-yellow-400';
  return 'bg-green-500';
}

function priorityCardClass(p: Priority, completed: boolean) {
  if (completed) return 'border-[var(--border-hairline)] bg-[var(--bg-paper-soft)]/50 opacity-75';
  if (p === 'high') return 'task-priority-high';
  if (p === 'medium') return 'task-priority-medium';
  return 'task-priority-low';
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
    <div className="space-y-12 pb-16">
      {/* Hero section — zero raster photos, cool mono date, animated hand-drawn starry doodles */}
      <ScrollReveal y={18}>
        <section className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center pt-2">
          <ParallaxShift offset={18} rotateRange={0.6} className="lg:col-span-7 space-y-5 relative">
            <div className="flex items-center gap-3">
              <span className="font-mono text-xs font-medium uppercase tracking-[0.14em] text-[var(--accent-sage)] tabular-nums">
                {formatFriendlyDate(today)} · {new Date().getFullYear()}
              </span>
              <StarDoodle className="h-4 w-4 text-[var(--accent-sage)] animate-doodle-float" />
            </div>

            <h1 className="text-4xl font-medium tracking-tight text-[var(--text-primary)] sm:text-6xl leading-[1.08]">
              {greeting},{' '}
              <span className="italic font-normal text-[var(--accent-sage)]">
                {profile.displayName || 'sunshine'}.
              </span>
            </h1>

            <div className="flex items-center gap-3 text-[var(--accent-sage)]">
              <WavyUnderline className="w-32 h-3" />
              <CloudDoodle className="h-4 w-6 opacity-70" />
            </div>

            <p className="max-w-lg text-base leading-relaxed text-[var(--text-secondary)]">
              A little more organised, a little more you. Sort today&apos;s priorities by color, jot a quiet page, and move at your own pace.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={onOpenNewTask}
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent-olive)] px-5 py-2.5 text-sm font-medium text-white dark:text-[#090909] transition-transform hover:-translate-y-0.5 whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                Add task
              </button>
              <button
                type="button"
                onClick={() => onNavigate('diary')}
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-paper)] px-5 py-2.5 text-sm font-medium text-[var(--text-primary)] transition-all hover:-translate-y-0.5 hover:bg-[var(--bg-paper-soft)] whitespace-nowrap"
              >
                Open diary
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </ParallaxShift>

          {/* Right hero card: Midnight-renewing motivational quote slideshow with scroll parallax */}
          <ParallaxShift offset={34} rotateRange={1.8} className="lg:col-span-5">
            <QuoteSlideshow />
          </ParallaxShift>
        </section>
      </ScrollReveal>

      {/* Main two-column workspace — opposite vertical parallax for layered depth while scrolling */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
        {/* Left: Today's color-coded task checklist (NO descriptions!) */}
        <ScrollReveal delay={0.06} y={38} className="lg:col-span-7 space-y-8">
          <ParallaxShift offset={22} rotateRange={0.45}>
          <section className="paper-card rounded-2xl p-6 sm:p-7">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <h2 className="text-2xl font-medium text-[var(--text-primary)]">Today&apos;s list</h2>
                <LeafSprigDoodle className="h-6 w-6 text-[var(--accent-sage)] animate-doodle-sway" />
              </div>
              <button
                type="button"
                onClick={() => onNavigate('tasks')}
                className="font-mono text-xs text-[var(--accent-sage)] underline-offset-4 hover:underline whitespace-nowrap"
              >
                View all →
              </button>
            </div>

            {/* Quick-add with Red / Yellow / Green dot selector */}
            <form onSubmit={handleQuickAdd} className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <input
                type="text"
                aria-label="Quick add a task for today"
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                placeholder="Quick add a task..."
                className="flex-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-4 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-olive)] focus:outline-none"
              />
              <div className="flex items-center gap-2 shrink-0">
                <div className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-2 py-2" aria-label="Task priority color">
                  {(['high', 'medium', 'low'] as Priority[]).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setQuickPriority(p)}
                      aria-label={`Set priority ${p}`}
                      aria-pressed={quickPriority === p}
                      className={`flex h-6 w-6 items-center justify-center rounded-full transition-transform ${
                        quickPriority === p ? 'scale-110 ring-2 ring-[var(--text-primary)]/60' : 'opacity-55 hover:opacity-100'
                      }`}
                    >
                      <span className={`h-3 w-3 rounded-full ${priorityDotColor(p)}`} />
                    </button>
                  ))}
                </div>
                <button
                  type="submit"
                  className="rounded-xl bg-[var(--accent-olive)] px-4 py-2.5 text-sm font-medium text-white dark:text-[#090909] transition-transform hover:-translate-y-0.5 whitespace-nowrap"
                >
                  Add
                </button>
              </div>
            </form>

            <div className="mt-4 space-y-2.5">
              {todayTasks.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <MoonStarsDoodle className="mx-auto h-12 w-12 text-[var(--accent-sage)]" />
                  <p className="text-sm text-[var(--text-secondary)]">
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
                      className={`group flex items-center gap-3.5 rounded-xl border px-4 py-3.5 transition-colors ${priorityCardClass(
                        task.priority,
                        task.completed,
                      )}`}
                    >
                      <button
                        type="button"
                        onClick={() => onToggleTask(task.id)}
                        aria-label={task.completed ? `Mark "${task.title}" incomplete` : `Complete "${task.title}"`}
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                          task.completed
                            ? 'border-[var(--accent-olive)] bg-[var(--accent-olive)] text-white dark:text-[#090909]'
                            : 'border-[var(--border-strong)] bg-transparent hover:border-[var(--text-primary)]'
                        }`}
                      >
                        {task.completed && <Check className="h-3.5 w-3.5" strokeWidth={2.5} />}
                      </button>

                      <span
                        aria-hidden="true"
                        className={`h-2.5 w-2.5 shrink-0 rounded-full ${priorityDotColor(task.priority)} ${
                          task.completed ? 'opacity-40' : ''
                        }`}
                      />

                      <div className="min-w-0 flex-1">
                        <p
                          className={`truncate text-sm font-medium ${
                            task.completed
                              ? 'line-through text-[var(--text-muted)]'
                              : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {task.title}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] font-mono text-[var(--text-muted)]">
                          <span>{task.category}</span>
                          {task.dueDate && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className={`tabular-nums ${isOverdue ? 'text-red-400' : ''}`}>
                                {isOverdue ? `From ${formatShortDate(task.dueDate)}` : task.dueTime || 'Today'}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 opacity-75 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={() => onEditTask(task)}
                          aria-label={`Edit "${task.title}"`}
                          className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)]"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteTask(task)}
                          aria-label={`Delete "${task.title}"`}
                          className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-red-500/15 hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </motion.div>
                  );
                })
              )}
            </div>
          </section>
          </ParallaxShift>

          {/* Daily Habits */}
          <ParallaxShift offset={32} rotateRange={-0.55}>
          <section className="paper-card rounded-2xl p-6 sm:p-7">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <h2 className="text-xl font-medium text-[var(--text-primary)]">Daily habits</h2>
                <StarDoodle className="h-4 w-4 text-[var(--accent-sage)]" />
              </div>
              <button
                type="button"
                onClick={() => onNavigate('tasks')}
                className="font-mono text-xs text-[var(--accent-sage)] underline-offset-4 hover:underline whitespace-nowrap"
              >
                Manage →
              </button>
            </div>

            {habits.length === 0 ? (
              <p className="mt-4 text-sm text-[var(--text-muted)]">No habits yet.</p>
            ) : (
              <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {habits.slice(0, 4).map((habit) => {
                  const doneToday = habit.completedDates.includes(today);
                  const streak = calculateHabitStreak(habit.completedDates, today);
                  return (
                    <motion.button
                      key={habit.id}
                      type="button"
                      whileTap={{ scale: 0.98 }}
                      onClick={() => onToggleHabitToday(habit.id)}
                      className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left transition-colors ${
                        doneToday
                          ? 'border-[var(--accent-sage)] bg-[var(--accent-olive-soft)]'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="min-w-0 pr-3">
                        <p className={`truncate text-sm font-medium ${doneToday ? 'text-[var(--accent-sage)]' : 'text-[var(--text-primary)]'}`}>
                          {habit.name}
                        </p>
                        <p className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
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

        {/* Right: Animated Milo Doodle Widget & Daily Focus */}
        <ScrollReveal delay={0.12} y={44} className="lg:col-span-5 space-y-8">
          <ParallaxShift offset={36} rotateRange={-0.8}>
          <section className="paper-card rounded-2xl p-6">
            <div className="flex items-start gap-4">
              <div className="h-16 w-16 shrink-0 overflow-hidden rounded-full border border-[var(--border-hairline)] shadow-xs">
                <MiloAvatar style={profile.miloAvatar || readMiloAvatar()} className="h-16 w-16" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xl font-medium text-[var(--text-primary)]">
                    {profile.companionName}
                  </h2>
                  <button
                    type="button"
                    onClick={handleRefreshAiNote}
                    disabled={aiLoading}
                    aria-label="Refresh companion note"
                    className="rounded-lg p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-paper-soft)] hover:text-[var(--text-primary)] disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${aiLoading ? 'animate-spin' : ''}`} />
                  </button>
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-secondary)]">
                  {liveCompanionText}
                </p>
                {aiError && <p className="mt-2 text-xs text-red-400">{aiError}</p>}
              </div>
            </div>

            <div className="mt-5 flex items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-4">
              <span className="font-mono text-[11px] text-[var(--text-muted)] truncate">
                Fast check-in mode
              </span>
              <button
                type="button"
                onClick={() => onNavigate('companion')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-olive-soft)] px-3.5 py-2 text-xs font-medium text-[var(--accent-sage)] transition-colors hover:opacity-85 whitespace-nowrap shrink-0"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                Chat with {profile.companionName}
              </button>
            </div>
          </section>
          </ParallaxShift>
        </ScrollReveal>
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
