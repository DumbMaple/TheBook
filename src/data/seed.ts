import { addDaysISO, todayISO } from '../utils/planner';
import type { DiaryEntry, HabitItem, ReminderItem, TaskItem, UserProfile } from '../types';

export const DEFAULT_CATEGORIES = ['Personal', 'Study', 'Work', 'Wellness', 'Home', 'Creative'];

export function createDefaultProfile(displayName = 'Sunshine', onboardingCompleted = false): UserProfile {
  return {
    displayName,
    theme: 'dark',
    companionName: 'Milo',
    companionVibe: 'gentle',
    miloAvatar: 'boy',
    rememberChats: true,
    storeChatHistory: true,
    dailyIntention: 'Move gently through the morning and keep one quiet hour for reading.',
    dailyIntentionDate: todayISO(),
    remindersEnabled: false,
    morningCheckInTime: '09:00',
    eveningCheckInTime: '21:00',
    customCategories: DEFAULT_CATEGORIES,
    onboardingCompleted,
    experienceLevel: 'Tried a few',
    primaryPurpose: 'Daily planning',
    primaryPurposes: ['Daily planning'],
    routinePreference: 'Daytime',
    checkInStyle: 'Soft & encouraging',
    preferredLanguage: 'English',
    tutorialVersionSeen: 0,
    walkthroughVersionSeen: 0,
    tourSeenPages: {},
  };
}

export function createSeedTasks(): TaskItem[] {
  const today = todayISO();
  const yesterday = addDaysISO(today, -1);
  const tomorrow = addDaysISO(today, 1);
  const inThreeDays = addDaysISO(today, 3);
  const nowIso = new Date().toISOString();

  return [
    {
      id: 'seed-task-1',
      title: 'Brew morning tea and open the window',
      notes: 'Take five quiet minutes before checking messages.',
      completed: true,
      priority: 'low',
      category: 'Wellness',
      dueDate: today,
      dueTime: '08:30',
      recurring: 'daily',
      completedAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'seed-task-2',
      title: 'Tidy up project notes and outline next steps',
      notes: 'Focus only on the top three bullets.',
      completed: false,
      priority: 'high',
      category: 'Work',
      dueDate: today,
      dueTime: '11:00',
      recurring: 'none',
      completedAt: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'seed-task-3',
      title: 'Pick up fresh chamomile and sourdough',
      notes: 'Stop by the corner market after lunch.',
      completed: false,
      priority: 'medium',
      category: 'Home',
      dueDate: today,
      dueTime: '16:30',
      recurring: 'none',
      completedAt: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'seed-task-4',
      title: 'Water the monstera and olive sprig',
      notes: 'Check soil moisture first.',
      completed: false,
      priority: 'low',
      category: 'Home',
      dueDate: tomorrow,
      dueTime: '10:00',
      recurring: 'weekly',
      completedAt: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'seed-task-5',
      title: 'Read two chapters in the evening',
      notes: 'Leave the phone on the bookshelf.',
      completed: false,
      priority: 'medium',
      category: 'Personal',
      dueDate: inThreeDays,
      dueTime: '20:30',
      recurring: 'none',
      completedAt: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'seed-task-6',
      title: 'Reply to Maya about Sunday walk',
      notes: 'Suggest the botanical garden trail.',
      completed: true,
      priority: 'low',
      category: 'Personal',
      dueDate: yesterday,
      dueTime: '',
      recurring: 'none',
      completedAt: `${yesterday}T17:10:00.000Z`,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];
}

export function createSeedDiaryEntries(): DiaryEntry[] {
  const today = todayISO();
  const yesterday = addDaysISO(today, -1);
  const twoDaysAgo = addDaysISO(today, -2);
  const nowIso = new Date().toISOString();

  return [
    {
      id: 'seed-diary-1',
      title: 'Light through the linen curtains',
      body: 'The apartment stayed quiet until nearly nine. Made a pot of chamomile, watered the basil, and realized how much calmer mornings feel when I write down three honest things instead of twelve urgent ones.',
      mode: 'deep',
      mood: 'Calm',
      tags: ['morning', 'gratitude'],
      entryDate: yesterday,
      entryTime: '21:15',
      createdAt: `${yesterday}T21:15:00.000Z`,
      updatedAt: `${yesterday}T21:15:00.000Z`,
    },
    {
      id: 'seed-diary-2',
      title: 'One small sentence',
      body: 'A little tired after errands, still grateful for warm soup and an unhurried evening walk.',
      mode: 'quick',
      mood: 'Tired',
      tags: ['evening'],
      entryDate: twoDaysAgo,
      entryTime: '22:02',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];
}

export function createSeedHabits(): HabitItem[] {
  const today = todayISO();
  const nowIso = new Date().toISOString();
  return [
    {
      id: 'seed-habit-1',
      name: 'Drink 2L of water',
      category: 'Wellness',
      completedDates: [addDaysISO(today, -3), addDaysISO(today, -2), addDaysISO(today, -1)],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'seed-habit-2',
      name: 'Read 10 calm pages',
      category: 'Personal',
      completedDates: [addDaysISO(today, -2), addDaysISO(today, -1), today],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'seed-habit-3',
      name: 'Short stretch or walk',
      category: 'Wellness',
      completedDates: [addDaysISO(today, -4), addDaysISO(today, -1)],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];
}

export function createSeedReminders(): ReminderItem[] {
  const today = todayISO();
  const nowIso = new Date().toISOString();
  return [
    {
      id: 'seed-rem-1',
      title: 'Morning check-in with Milo',
      time: '09:00',
      date: today,
      recurring: 'daily',
      enabled: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'seed-rem-2',
      title: 'Evening diary reflection',
      time: '21:00',
      date: today,
      recurring: 'daily',
      enabled: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];
}
