import type { ZenSession } from '../types';
import { addDaysISO, todayISO } from './planner';

export const ZEN_SESSIONS_KEY = 'the_book_zen_sessions_v1';

export type WeeklyFocusTitleName =
  | 'The Deep Focus'
  | 'The Consistent One'
  | 'The Steady Mind'
  | 'The Quiet Achiever'
  | null;

export interface WeeklyFocusSummary {
  totalSeconds: number;
  totalMinutes: number;
  sessionCount: number;
  distinctDays: number;
  averageMinutes: number;
  deepSessionsCount: number; // >= 45 min
  dailyMinutes: Array<{ date: string; minutes: number }>;
  title: WeeklyFocusTitleName;
  titleReason: string;
}

export function readZenSessions(): ZenSession[] {
  try {
    const raw = localStorage.getItem(ZEN_SESSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeZenSessions(sessions: ZenSession[]): void {
  try {
    localStorage.setItem(ZEN_SESSIONS_KEY, JSON.stringify(sessions.slice(0, 200)));
  } catch {
    // Ignore storage quota warnings gracefully
  }
}

/**
 * Computes transparent Weekly Focus statistics and earned Weekly Title
 * strictly from real saved Zen sessions within the last 7 days.
 */
export function computeWeeklyFocusSummary(
  sessions: ZenSession[],
  today: string = todayISO(),
): WeeklyFocusSummary {
  const days = Array.from({ length: 7 }, (_, i) => addDaysISO(today, i - 6));
  const daySet = new Set(days);

  const weekSessions = sessions.filter((s) => s.completed && daySet.has(s.date) && s.durationSeconds > 0);
  const totalSeconds = weekSessions.reduce((acc, s) => acc + s.durationSeconds, 0);
  const totalMinutes = Math.round(totalSeconds / 60);
  const sessionCount = weekSessions.length;
  const distinctDays = new Set(weekSessions.map((s) => s.date)).size;
  const averageMinutes = sessionCount === 0 ? 0 : Math.round(totalMinutes / sessionCount);
  const deepSessionsCount = weekSessions.filter((s) => s.durationSeconds >= 45 * 60).length;

  const minutesByDay = new Map<string, number>();
  for (const d of days) minutesByDay.set(d, 0);
  for (const s of weekSessions) {
    minutesByDay.set(s.date, (minutesByDay.get(s.date) || 0) + s.durationSeconds / 60);
  }
  const dailyMinutes = days.map((date) => ({
    date,
    minutes: Math.round(minutesByDay.get(date) || 0),
  }));

  let title: WeeklyFocusTitleName = null;
  let titleReason = 'Complete a focus session (>= 10 min) this week to earn a weekly title.';

  if (deepSessionsCount >= 3 || (totalMinutes >= 300 && averageMinutes >= 40)) {
    title = 'The Deep Focus';
    titleReason =
      deepSessionsCount >= 3
        ? `Earned: ${deepSessionsCount} sessions of 45+ minutes in the last 7 days.`
        : `Earned: ${totalMinutes} total minutes with ${averageMinutes}m average session.`;
  } else if (distinctDays >= 5) {
    title = 'The Consistent One';
    titleReason = `Earned: focus sessions on ${distinctDays} of the last 7 days.`;
  } else if (totalMinutes >= 120 && distinctDays >= 3) {
    title = 'The Steady Mind';
    titleReason = `Earned: ${totalMinutes} minutes across ${distinctDays} days this week.`;
  } else if (weekSessions.some((s) => s.durationSeconds >= 10 * 60)) {
    title = 'The Quiet Achiever';
    titleReason = 'Earned: at least 1 completed session of 10+ minutes this week.';
  }

  return {
    totalSeconds,
    totalMinutes,
    sessionCount,
    distinctDays,
    averageMinutes,
    deepSessionsCount,
    dailyMinutes,
    title,
    titleReason,
  };
}
