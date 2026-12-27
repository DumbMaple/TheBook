import type { DiaryEntry, HabitItem, MoodName, Priority, TaskItem } from '../types';

export interface MoodDefinition {
  name: MoodName;
  label: string;
  color: string;
  borderColor: string;
}

/** Primary 10-color Mood in Pixels palette — zero emojis, zero kaomoji. */
export const MOOD_LIST: MoodDefinition[] = [
  { name: 'Happy', label: 'Happy', color: '#F2DE67', borderColor: '#C9B338' },
  { name: 'Fantastic', label: 'Fantastic', color: '#A5D67C', borderColor: '#76A64E' },
  { name: 'Calm', label: 'Calm', color: '#9AD4E8', borderColor: '#66A7BD' },
  { name: 'Romantic', label: 'Romantic', color: '#A36572', borderColor: '#7F4A56' },
  { name: 'Normal', label: 'Normal', color: '#C68E4E', borderColor: '#9E6D35' },
  { name: 'Stressed', label: 'Stressed', color: '#6E5A4F', borderColor: '#4E3E35' },
  { name: 'Tired', label: 'Tired', color: '#F0A9C2', borderColor: '#C67B96' },
  { name: 'Lonely', label: 'Lonely', color: '#978AC7', borderColor: '#6F61A0' },
  { name: 'Down', label: 'Down', color: '#A663B8', borderColor: '#7F428F' },
  { name: 'Angry', label: 'Angry', color: '#E88A75', borderColor: '#BE624E' },
];

const LEGACY_MOOD_FALLBACK: Partial<Record<MoodName, MoodDefinition>> = {
  Excited: MOOD_LIST[1],
  Motivated: MOOD_LIST[1],
  Neutral: MOOD_LIST[4],
  Anxious: MOOD_LIST[5],
  Sad: MOOD_LIST[7],
};

export function getMoodMeta(mood?: MoodName | string): MoodDefinition {
  if (!mood) return MOOD_LIST[2];
  const exact = MOOD_LIST.find((m) => m.name === mood);
  if (exact) return exact;
  return LEGACY_MOOD_FALLBACK[mood as MoodName] || MOOD_LIST[2];
}

export const DAILY_QUOTES: Array<{ text: string; author: string }> = [
  { text: 'It always seems impossible until it is done.', author: 'Nelson Mandela' },
  { text: 'You have power over your mind—not outside events. Realize this, and you will find strength.', author: 'Marcus Aurelius' },
  { text: 'Do not wait for someone else to come and speak for you. It is you who can change the world.', author: 'Malala Yousafzai' },
  { text: 'We suffer more often in imagination than in reality.', author: 'Seneca' },
  { text: 'Start before you are ready. Confidence is built by doing the work, not waiting for permission.', author: 'James Clear' },
  { text: 'In the midst of winter, I found there was, within me, an invincible summer.', author: 'Albert Camus' },
  { text: 'Discipline is choosing between what you want now and what you want most.', author: 'Abraham Lincoln' },
  { text: 'The cave you fear to enter holds the treasure you seek.', author: 'Joseph Campbell' },
  { text: 'I hated every minute of training, but I said: Do not quit. Suffer now and live the rest of your life as a champion.', author: 'Muhammad Ali' },
  { text: 'What you do today can improve all your tomorrows.', author: 'Ralph Marston' },
  { text: 'No one saves us but ourselves. No one can and no one may. We ourselves must walk the path.', author: 'Buddha' },
  { text: 'Do not be afraid to give up the good to go for the great.', author: 'John D. Rockefeller' },
  { text: 'Everything you want is on the other side of fear.', author: 'Jack Canfield' },
  { text: 'Waste no more time arguing about what a good person should be. Be one.', author: 'Marcus Aurelius' },
  { text: 'When you feel like quitting, think about why you started.', author: 'Kobe Bryant' },
  { text: 'If you are going through hell, keep going.', author: 'Winston Churchill' },
  { text: 'Success is the sum of small efforts, repeated day in and day out.', author: 'Robert Collier' },
  { text: 'Be not afraid of growing slowly; be afraid only of standing still.', author: 'Chinese Proverb' },
  { text: 'How we spend our days is, of course, how we spend our lives.', author: 'Annie Dillard' },
  { text: 'It is not the critic who counts, but the one who is actually in the arena.', author: 'Theodore Roosevelt' },
  { text: 'Fall seven times, stand up eight.', author: 'Japanese Proverb' },
  { text: 'Hard choices, easy life. Easy choices, hard life.', author: 'Jerzy Gregorek' },
  { text: 'The only way out is through.', author: 'Robert Frost' },
  { text: 'Knowing is not enough; we must apply. Willing is not enough; we must do.', author: 'Bruce Lee' },
  { text: 'I am not afraid of storms, for I am learning how to sail my ship.', author: 'Louisa May Alcott' },
  { text: 'Do what you can, with what you have, where you are.', author: 'Theodore Roosevelt' },
  { text: 'You become what you repeatedly do, so make excellence a habit.', author: 'Will Durant' },
  { text: 'He who has a why to live can bear almost any how.', author: 'Friedrich Nietzsche' },
  { text: 'Action is the foundational key to all success.', author: 'Pablo Picasso' },
  { text: 'Great things are done by a series of small things brought together.', author: 'Vincent van Gogh' },
  { text: 'Do not shrink yourself to fit places you have outgrown.', author: 'Maya Angelou' },
  { text: 'First say to yourself what you would be; and then do what you have to do.', author: 'Epictetus' },
  { text: 'A year from now you may wish you had started today.', author: 'Karen Lamb' },
  { text: 'Courage does not always roar. Sometimes it is the quiet voice saying I will try again tomorrow.', author: 'Mary Anne Radmacher' },
  { text: 'Believe you can and you are halfway there.', author: 'Theodore Roosevelt' },
];

export function formatISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function todayISO(now: Date = new Date()): string {
  return formatISODate(now);
}

export function addDaysISO(baseISO: string, deltaDays: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + deltaDays);
  return formatISODate(dt);
}

export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function formatFriendlyDate(iso: string): string {
  if (!iso) return 'Unscheduled';
  const dt = parseISODate(iso);
  return dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

export function formatShortDate(iso: string): string {
  if (!iso) return '';
  const dt = parseISODate(iso);
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function getGreeting(hour: number): string {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function getDailyQuote(isoDate: string): { text: string; author: string } {
  return getDailyQuotes(isoDate, 1)[0];
}

/** Deterministic daily deck of cute motivational quotes that rotates automatically every midnight (12am). */
export function getDailyQuotes(isoDate: string, count = 5): Array<{ text: string; author: string }> {
  let seed = 0;
  for (let i = 0; i < isoDate.length; i++) {
    seed = (seed * 31 + isoDate.charCodeAt(i)) % 100000;
  }
  const safeCount = Math.min(count, DAILY_QUOTES.length);
  const startIdx = seed % DAILY_QUOTES.length;
  const step = 7; // coprime to 35? gcd(7,35)=7; pick 11 (coprime to 35) for varied themes
  const result: Array<{ text: string; author: string }> = [];
  const used = new Set<number>();
  for (let i = 0; result.length < safeCount; i++) {
    const idx = (startIdx + i * (step === 7 ? 11 : step)) % DAILY_QUOTES.length;
    if (!used.has(idx)) {
      used.add(idx);
      result.push(DAILY_QUOTES[idx]);
    }
  }
  return result;
}

/** Exact milliseconds until next local 00:00:00 (12:00 AM). */
export function msUntilNextMidnight(now: Date = new Date()): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 50);
  return Math.max(1000, next.getTime() - now.getTime());
}

/** Returns days in a given month (0-indexed) for the Mood in Pixels yearly grid. */
export function getDaysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

export function priorityWeight(priority: Priority): number {
  if (priority === 'high') return 3;
  if (priority === 'medium') return 2;
  return 1;
}

export type TaskViewTab = 'today' | 'upcoming' | 'all' | 'completed';
export type TaskStatusFilter = 'all' | 'pending' | 'completed' | 'overdue' | 'upcoming';
export type TaskSortBy = 'date' | 'priority' | 'created';

export function filterTasksForView(
  tasks: TaskItem[],
  view: TaskViewTab,
  today: string,
  statusFilter: TaskStatusFilter = 'all',
  categoryFilter: string = 'all',
  searchQuery: string = '',
  sortBy: TaskSortBy = 'date',
): TaskItem[] {
  const q = searchQuery.trim().toLowerCase();

  const filtered = tasks.filter((t) => {
    if (view === 'today') {
      const isDueTodayOrOverdue = Boolean(t.dueDate && t.dueDate <= today && !t.completed);
      const isCompletedToday = t.completed && t.completedAt?.slice(0, 10) === today;
      const isDueTodayDone = t.completed && t.dueDate === today;
      if (!isDueTodayOrOverdue && !isCompletedToday && !isDueTodayDone) return false;
    } else if (view === 'upcoming') {
      if (t.completed) return false;
      if (!t.dueDate || t.dueDate <= today) return false;
    } else if (view === 'completed') {
      if (!t.completed) return false;
    }

    if (statusFilter === 'pending' && t.completed) return false;
    if (statusFilter === 'completed' && !t.completed) return false;
    if (statusFilter === 'overdue' && (t.completed || !t.dueDate || t.dueDate >= today)) return false;
    if (statusFilter === 'upcoming' && (t.completed || !t.dueDate || t.dueDate <= today)) return false;

    if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;

    if (q) {
      const hay = `${t.title} ${t.notes} ${t.category}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });

  return [...filtered].sort((a, b) => {
    if (a.completed !== b.completed) return a.completed ? 1 : -1;
    if (sortBy === 'priority') {
      const diff = priorityWeight(b.priority) - priorityWeight(a.priority);
      if (diff !== 0) return diff;
      return (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99');
    }
    if (sortBy === 'created') {
      return b.createdAt.localeCompare(a.createdAt);
    }
    const dateDiff = (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99');
    if (dateDiff !== 0) return dateDiff;
    return priorityWeight(b.priority) - priorityWeight(a.priority);
  });
}

export function buildOverviewStats(tasks: TaskItem[], today: string) {
  const completedToday = tasks.filter(
    (t) => t.completed && (t.completedAt?.slice(0, 10) === today || (!t.completedAt && t.dueDate === today)),
  );
  const remainingToday = tasks.filter((t) => !t.completed && t.dueDate && t.dueDate <= today);
  const overdueCount = tasks.filter((t) => !t.completed && t.dueDate && t.dueDate < today).length;
  const upcomingCount = tasks.filter((t) => !t.completed && t.dueDate && t.dueDate > today).length;
  const totalToday = completedToday.length + remainingToday.length;
  const progressPercent = totalToday === 0 ? 0 : Math.round((completedToday.length / totalToday) * 100);

  return {
    completedToday: completedToday.length,
    remainingToday: remainingToday.length,
    overdueCount,
    upcomingCount,
    totalToday,
    progressPercent,
    totalPending: tasks.filter((t) => !t.completed).length,
    totalCompleted: tasks.filter((t) => t.completed).length,
  };
}

export function composeLiveCompanionSummary(tasks: TaskItem[], today: string, dailyIntention: string): string {
  const stats = buildOverviewStats(tasks, today);
  if (stats.totalPending === 0) {
    return dailyIntention
      ? `Your plate is clear today. Plenty of quiet space for "${dailyIntention}".`
      : 'Nothing urgent on your plate right now. Take a gentle breath or sketch out one small wish for today.';
  }
  if (stats.overdueCount > 0) {
    return `You have ${stats.remainingToday} thing${stats.remainingToday === 1 ? '' : 's'} waiting today, including ${stats.overdueCount} gently carried over. Want to pick one small first step together?`;
  }
  if (stats.remainingToday === 0 && stats.completedToday > 0) {
    return `You wrapped up ${stats.completedToday} task${stats.completedToday === 1 ? '' : 's'} today. That is plenty to be proud of.`;
  }
  return `You've got ${stats.remainingToday} task${stats.remainingToday === 1 ? '' : 's'} on your plate today${stats.completedToday > 0 ? ` and ${stats.completedToday} already done` : ''}. Let's take them one at a time.`;
}

export function calculateHabitStreak(completedDates: string[], today: string): number {
  const set = new Set(completedDates);
  let cursor = set.has(today) ? today : addDaysISO(today, -1);
  let streak = 0;
  while (set.has(cursor)) {
    streak += 1;
    cursor = addDaysISO(cursor, -1);
    if (streak > 365) break;
  }
  return streak;
}

export interface WeeklyInsightData {
  completedThisWeek: number;
  dailyTrend: Array<{ date: string; day: string; completed: number; journaled: number }>;
  mostProductiveDay: string;
  consistencyDays: number;
  journalCountWeek: number;
  journalTotal: number;
  moodDistribution: Array<{ mood: MoodName; count: number; color: string }>;
  habitCompletionsWeek: number;
}

export function calculateInsights(
  tasks: TaskItem[],
  entries: DiaryEntry[],
  habits: HabitItem[],
  today: string,
): WeeklyInsightData {
  const days: string[] = [];
  for (let i = 6; i >= 0; i--) {
    days.push(addDaysISO(today, -i));
  }

  const dailyTrend = days.map((date) => {
    const dt = parseISODate(date);
    const dayLabel = dt.toLocaleDateString('en-US', { weekday: 'short' });
    const completed = tasks.filter(
      (t) => t.completed && (t.completedAt?.slice(0, 10) === date || (!t.completedAt && t.dueDate === date)),
    ).length;
    const journaled = entries.filter((e) => e.entryDate === date).length;
    return { date, day: dayLabel, completed, journaled };
  });

  const completedThisWeek = dailyTrend.reduce((sum, d) => sum + d.completed, 0);
  const consistencyDays = dailyTrend.filter((d) => d.completed > 0 || d.journaled > 0).length;

  const bestDay = dailyTrend.reduce(
    (best, curr) => (curr.completed > best.completed ? curr : best),
    dailyTrend[0],
  );
  const mostProductiveDay = bestDay && bestDay.completed > 0 ? bestDay.day : 'Still unfolding';

  const journalCountWeek = dailyTrend.reduce((sum, d) => sum + d.journaled, 0);

  const moodCounts = new Map<MoodName, number>();
  for (const entry of entries) {
    const normalized = getMoodMeta(entry.mood).name;
    moodCounts.set(normalized, (moodCounts.get(normalized) || 0) + 1);
  }
  const moodDistribution = MOOD_LIST.map((m) => ({
    mood: m.name,
    count: moodCounts.get(m.name) || 0,
    color: m.color,
  }))
    .filter((m) => m.count > 0)
    .sort((a, b) => b.count - a.count);

  const daySet = new Set(days);
  const habitCompletionsWeek = habits.reduce(
    (sum, h) => sum + h.completedDates.filter((d) => daySet.has(d)).length,
    0,
  );

  return {
    completedThisWeek,
    dailyTrend,
    mostProductiveDay,
    consistencyDays,
    journalCountWeek,
    journalTotal: entries.length,
    moodDistribution,
    habitCompletionsWeek,
  };
}

export function getMonthCalendarCells(year: number, monthIndex: number): Array<{ iso: string; day: number; inMonth: boolean }> {
  const firstDay = new Date(year, monthIndex, 1);
  const startWeekday = firstDay.getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const cells: Array<{ iso: string; day: number; inMonth: boolean }> = [];

  for (let i = startWeekday - 1; i >= 0; i--) {
    const dt = new Date(year, monthIndex, -i);
    cells.push({ iso: formatISODate(dt), day: dt.getDate(), inMonth: false });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const dt = new Date(year, monthIndex, d);
    cells.push({ iso: formatISODate(dt), day: d, inMonth: true });
  }
  while (cells.length % 7 !== 0) {
    const dt = new Date(year, monthIndex, daysInMonth + (cells.length - (startWeekday + daysInMonth)) + 1);
    cells.push({ iso: formatISODate(dt), day: dt.getDate(), inMonth: false });
  }
  return cells;
}

export function getWeekDays(anchorISO: string): Array<{ iso: string; day: number; weekday: string }> {
  const dt = parseISODate(anchorISO);
  const start = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() - dt.getDay());
  const result: Array<{ iso: string; day: number; weekday: string }> = [];
  for (let i = 0; i < 7; i++) {
    const curr = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    result.push({
      iso: formatISODate(curr),
      day: curr.getDate(),
      weekday: curr.toLocaleDateString('en-US', { weekday: 'short' }),
    });
  }
  return result;
}

export interface FiveColDayCell {
  iso: string;
  day: number;
  label: string; // "01" .. "31"
}

export function getFiveColumnMonthDays(year: number, monthIndex: number): FiveColDayCell[] {
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const cells: FiveColDayCell[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const dt = new Date(year, monthIndex, d);
    cells.push({
      iso: formatISODate(dt),
      day: d,
      label: String(d).padStart(2, '0'),
    });
  }
  return cells;
}
