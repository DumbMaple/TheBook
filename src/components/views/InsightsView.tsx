import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DiaryEntry, HabitItem, TaskItem } from '../../types';
import { calculateInsights, todayISO } from '../../utils/planner';
import { LeafSprigDoodle, StarDoodle, WashiTape } from '../Doodles';
import { ScrollReveal } from '../MotionPrimitives';

export function InsightsView({
  tasks,
  diaryEntries,
  habits,
}: {
  tasks: TaskItem[];
  diaryEntries: DiaryEntry[];
  habits: HabitItem[];
}) {
  const today = todayISO();
  const insights = useMemo(
    () => calculateInsights(tasks, diaryEntries, habits, today),
    [tasks, diaryEntries, habits, today],
  );

  const maxMoodCount = insights.moodDistribution[0]?.count || 1;

  return (
    <div className="space-y-8 pb-12">
      <ScrollReveal>
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[var(--accent-sage)] flex items-center gap-1.5">
            <span>Gentle reflections</span>
            <StarDoodle className="h-3.5 w-3.5 animate-doodle-float" />
          </p>
          <h1 className="mt-1 text-4xl font-medium tracking-tight text-[var(--text-primary)]">
            Insights
          </h1>
          <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
            Look at all the little things you&apos;ve accomplished. No scores, no pressure — just your rhythm.
          </p>
        </div>
      </ScrollReveal>

      {/* Summary metric row */}
      <ScrollReveal delay={0.05}>
        <section className="paper-card rounded-2xl p-6 sm:p-7">
          <div className="grid grid-cols-2 gap-6 sm:grid-cols-4 sm:divide-x sm:divide-[var(--border-hairline)]">
            <div className="sm:pr-6">
              <p className="text-xs font-medium text-[var(--text-muted)]">Completed this week</p>
              <p className="mt-1.5 font-serif text-3xl font-medium tabular-nums text-[var(--text-primary)]">
                {insights.completedThisWeek}
              </p>
            </div>
            <div className="sm:px-6">
              <p className="text-xs font-medium text-[var(--text-muted)]">Most steady day</p>
              <p className="mt-1.5 font-serif text-2xl font-medium text-[var(--text-primary)]">
                {insights.mostProductiveDay}
              </p>
            </div>
            <div className="sm:px-6">
              <p className="text-xs font-medium text-[var(--text-muted)]">Days checked in</p>
              <p className="mt-1.5 font-serif text-3xl font-medium tabular-nums text-[var(--text-primary)]">
                {insights.consistencyDays} / 7
              </p>
            </div>
            <div className="sm:pl-6">
              <p className="text-xs font-medium text-[var(--text-muted)]">Diary pages this week</p>
              <p className="mt-1.5 font-serif text-3xl font-medium tabular-nums text-[var(--text-primary)]">
                {insights.journalCountWeek}
              </p>
            </div>
          </div>
        </section>
      </ScrollReveal>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Daily completion trends chart */}
        <ScrollReveal delay={0.1} className="lg:col-span-7 paper-card rounded-2xl p-6 sm:p-7">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-2xl font-medium text-[var(--text-primary)]">Weekly rhythm</h2>
              <p className="mt-0.5 text-sm text-[var(--text-muted)]">
                Tasks completed across the past seven days.
              </p>
            </div>
            <LeafSprigDoodle className="h-7 w-7 text-[var(--accent-sage)]" />
          </div>

          <div className="mt-6 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={insights.dailyTrend} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" vertical={false} />
                <XAxis
                  dataKey="day"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: 'var(--text-muted)', fontSize: 11, fontFamily: 'var(--font-mono)' }}
                />
                <YAxis
                  allowDecimals={false}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
                />
                <Tooltip
                  cursor={{ fill: 'var(--bg-paper-soft)' }}
                  contentStyle={{
                    backgroundColor: 'var(--bg-paper)',
                    borderColor: 'var(--border-strong)',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: 'var(--text-primary)',
                  }}
                />
                <Bar
                  dataKey="completed"
                  name="Tasks done"
                  fill="var(--accent-sage)"
                  radius={[8, 8, 2, 2]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ScrollReveal>

        {/* Mood & Journaling breakdown */}
        <ScrollReveal delay={0.14} className="lg:col-span-5 paper-card relative rounded-2xl p-6 sm:p-7 space-y-5">
          <WashiTape variant="blush" rotate={2} className="absolute -top-2.5 right-8 w-20" />
          <div>
            <h2 className="text-2xl font-medium text-[var(--text-primary)]">Mood history</h2>
            <p className="mt-0.5 text-sm text-[var(--text-muted)]">
              From your {insights.journalTotal} saved diary {insights.journalTotal === 1 ? 'page' : 'pages'}.
            </p>
          </div>

          {insights.moodDistribution.length === 0 ? (
            <p className="py-6 text-sm text-[var(--text-muted)]">
              Write a few diary check-ins and your gentle mood pattern will appear here.
            </p>
          ) : (
            <div className="space-y-3.5">
              {insights.moodDistribution.map((item) => (
                <div key={item.mood} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-2 font-medium text-[var(--text-primary)]">
                      <span
                        className="h-3 w-3 shrink-0 rounded-[3px] border border-black/20"
                        style={{ backgroundColor: item.color }}
                        aria-hidden="true"
                      />
                      {item.mood}
                    </span>
                    <span className="tabular-nums text-[var(--text-muted)]">
                      {item.count} {item.count === 1 ? 'page' : 'pages'}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-paper-soft)]">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.max(12, Math.round((item.count / maxMoodCount) * 100))}%`,
                        backgroundColor: item.color,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="border-t border-[var(--border-hairline)] pt-4 flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>Habit check-ins this week</span>
            <span className="font-medium tabular-nums text-[var(--text-primary)]">
              {insights.habitCompletionsWeek}
            </span>
          </div>
        </ScrollReveal>
      </div>
    </div>
  );
}
