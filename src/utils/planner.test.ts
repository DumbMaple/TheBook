import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDaysISO,
  buildOverviewStats,
  calculateHabitStreak,
  calculateInsights,
  filterTasksForView,
  getDailyQuote,
  getDailyQuotes,
  getDaysInMonth,
  getFiveColumnMonthDays,
  getMonthCalendarCells,
  getMoodMeta,
  msUntilNextMidnight,
} from './planner';
import type { DiaryEntry, HabitItem, TaskItem } from '../types';

const sampleTasks: TaskItem[] = [
  {
    id: 't1',
    title: 'Morning stretch',
    notes: '',
    completed: true,
    priority: 'low',
    category: 'Wellness',
    dueDate: '2026-12-26',
    dueTime: '08:00',
    recurring: 'daily',
    completedAt: '2026-12-26T08:15:00.000Z',
    createdAt: '2026-12-25T08:00:00.000Z',
    updatedAt: '2026-12-26T08:15:00.000Z',
  },
  {
    id: 't2',
    title: 'Draft reading notes',
    notes: 'Chapter 3 summary',
    completed: false,
    priority: 'high',
    category: 'Study',
    dueDate: '2026-12-26',
    dueTime: '14:00',
    recurring: 'none',
    completedAt: '',
    createdAt: '2026-12-25T09:00:00.000Z',
    updatedAt: '2026-12-25T09:00:00.000Z',
  },
  {
    id: 't3',
    title: 'Water houseplants',
    notes: '',
    completed: false,
    priority: 'medium',
    category: 'Home',
    dueDate: '2026-12-25',
    dueTime: '',
    recurring: 'weekly',
    completedAt: '',
    createdAt: '2026-12-24T09:00:00.000Z',
    updatedAt: '2026-12-24T09:00:00.000Z',
  },
  {
    id: 't4',
    title: 'Plan weekend hike',
    notes: '',
    completed: false,
    priority: 'low',
    category: 'Personal',
    dueDate: '2026-12-29',
    dueTime: '',
    recurring: 'none',
    completedAt: '',
    createdAt: '2026-12-25T10:00:00.000Z',
    updatedAt: '2026-12-25T10:00:00.000Z',
  },
];

test('addDaysISO handles forward and backward day shifts cleanly', () => {
  assert.equal(addDaysISO('2026-12-26', 1), '2026-12-27');
  assert.equal(addDaysISO('2026-12-26', -2), '2026-12-24');
  assert.equal(addDaysISO('2026-12-31', 1), '2027-01-01');
});

test('buildOverviewStats counts completed, remaining, overdue, and progress accurately', () => {
  const stats = buildOverviewStats(sampleTasks, '2026-12-26');
  assert.equal(stats.completedToday, 1);
  assert.equal(stats.remainingToday, 2);
  assert.equal(stats.overdueCount, 1);
  assert.equal(stats.upcomingCount, 1);
  assert.equal(stats.progressPercent, 33);
});

test('filterTasksForView filters today, upcoming, overdue, and sorts by priority', () => {
  const todayList = filterTasksForView(sampleTasks, 'today', '2026-12-26', 'all', 'all', '', 'priority');
  assert.equal(todayList.length, 3);
  assert.equal(todayList[0].id, 't2'); // high priority pending first

  const overdueList = filterTasksForView(sampleTasks, 'all', '2026-12-26', 'overdue');
  assert.deepEqual(overdueList.map((t) => t.id), ['t3']);

  const upcomingList = filterTasksForView(sampleTasks, 'upcoming', '2026-12-26');
  assert.deepEqual(upcomingList.map((t) => t.id), ['t4']);
});

test('calculateHabitStreak computes consecutive days ending today or yesterday', () => {
  assert.equal(calculateHabitStreak(['2026-12-26', '2026-12-25', '2026-12-24'], '2026-12-26'), 3);
  assert.equal(calculateHabitStreak(['2026-12-25', '2026-12-24'], '2026-12-26'), 2);
  assert.equal(calculateHabitStreak(['2026-12-20'], '2026-12-26'), 0);
});

test('calculateInsights aggregates weekly completions, mood counts, and habit stats', () => {
  const entries: DiaryEntry[] = [
    {
      id: 'd1',
      title: 'Quiet tea',
      body: 'Nice slow start.',
      mode: 'quick',
      mood: 'Calm',
      tags: ['morning'],
      entryDate: '2026-12-26',
      entryTime: '09:00',
      createdAt: '2026-12-26T09:00:00.000Z',
      updatedAt: '2026-12-26T09:00:00.000Z',
    },
  ];
  const habits: HabitItem[] = [
    {
      id: 'h1',
      name: 'Drink water',
      category: 'Wellness',
      completedDates: ['2026-12-25', '2026-12-26'],
      createdAt: '2026-12-20T00:00:00.000Z',
      updatedAt: '2026-12-26T00:00:00.000Z',
    },
  ];
  const insights = calculateInsights(sampleTasks, entries, habits, '2026-12-26');
  assert.equal(insights.completedThisWeek, 1);
  assert.equal(insights.journalCountWeek, 1);
  assert.equal(insights.habitCompletionsWeek, 2);
  assert.equal(insights.moodDistribution[0].mood, 'Calm');
});

test('getDailyQuote is deterministic for the same date and month calendar aligns to 7 columns', () => {
  assert.deepEqual(getDailyQuote('2026-12-26'), getDailyQuote('2026-12-26'));
  const cells = getMonthCalendarCells(2026, 11);
  assert.equal(cells.length % 7, 0);
  assert.equal(cells.filter((c) => c.inMonth).length, 31);
});

test('getDailyQuotes renews cleanly per date with unique slides and msUntilNextMidnight returns positive delay', () => {
  const dayA = getDailyQuotes('2026-12-26', 5);
  const dayB = getDailyQuotes('2026-12-27', 5);
  assert.equal(dayA.length, 5);
  assert.equal(new Set(dayA.map((q) => q.text)).size, 5);
  assert.notDeepEqual(dayA, dayB);

  const lateNight = new Date(2026, 11, 26, 23, 59, 0, 0);
  const ms = msUntilNextMidnight(lateNight);
  assert.ok(ms >= 59000 && ms <= 62000);
});

test('getMoodMeta maps legacy moods cleanly and getDaysInMonth handles leap years', () => {
  assert.equal(getMoodMeta('Happy').label, 'Happy');
  assert.equal(getMoodMeta('Excited').label, 'Fantastic');
  assert.equal(getMoodMeta('Neutral').label, 'Normal');
  assert.equal(getDaysInMonth(2024, 1), 29);
  assert.equal(getDaysInMonth(2026, 1), 28);
  assert.equal(getDaysInMonth(2026, 11), 31);
});

test('getFiveColumnMonthDays handles 28, 29 (leap), 30, 31-day months and cross-year transitions', () => {
  const feb2025 = getFiveColumnMonthDays(2025, 1);
  assert.equal(feb2025.length, 28);
  assert.equal(feb2025[0].label, '01');
  assert.equal(feb2025[0].iso, '2025-02-01');
  assert.equal(feb2025[27].label, '28');
  assert.equal(feb2025[27].iso, '2025-02-28');

  const feb2024 = getFiveColumnMonthDays(2024, 1);
  assert.equal(feb2024.length, 29);
  assert.equal(feb2024[28].iso, '2024-02-29');

  const feb2028 = getFiveColumnMonthDays(2028, 1);
  assert.equal(feb2028.length, 29);
  assert.equal(feb2028[28].label, '29');

  const apr2026 = getFiveColumnMonthDays(2026, 3);
  assert.equal(apr2026.length, 30);
  assert.equal(apr2026[29].iso, '2026-04-30');

  const jan2026 = getFiveColumnMonthDays(2026, 0);
  assert.equal(jan2026.length, 31);
  assert.equal(jan2026[30].iso, '2026-01-31');

  const dec2026 = getFiveColumnMonthDays(2026, 11);
  assert.equal(dec2026.length, 31);
  assert.equal(dec2026[30].iso, '2026-12-31');

  // Cross-year wrap via JS Date monthIndex 12 -> Jan next year
  const janNext = getFiveColumnMonthDays(2026, 12);
  assert.equal(janNext.length, 31);
  assert.equal(janNext[0].iso, '2027-01-01');
  assert.equal(janNext[30].iso, '2027-01-31');
});
