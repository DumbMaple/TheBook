import test from 'node:test';
import assert from 'node:assert/strict';
import { computeWeeklyFocusSummary } from './zen';
import type { ZenSession } from '../types';

function makeSession(id: string, date: string, minutes: number, completed = true): ZenSession {
  return {
    id,
    topic: 'Focus block',
    durationSeconds: minutes * 60,
    date,
    completed,
    createdAt: `${date}T10:00:00.000Z`,
  };
}

test('computeWeeklyFocusSummary returns null title with zero sessions', () => {
  const res = computeWeeklyFocusSummary([], '2026-12-27');
  assert.equal(res.title, null);
  assert.equal(res.totalMinutes, 0);
  assert.equal(res.sessionCount, 0);
  assert.equal(res.dailyMinutes.length, 7);
});

test('awards The Quiet Achiever for 1 completed session >= 10 min', () => {
  const res = computeWeeklyFocusSummary([makeSession('1', '2026-12-27', 15)], '2026-12-27');
  assert.equal(res.title, 'The Quiet Achiever');
  assert.equal(res.distinctDays, 1);
});

test('awards The Steady Mind for >= 120 min across >= 3 distinct days', () => {
  const res = computeWeeklyFocusSummary(
    [
      makeSession('1', '2026-12-25', 40),
      makeSession('2', '2026-12-26', 40),
      makeSession('3', '2026-12-27', 40),
    ],
    '2026-12-27',
  );
  assert.equal(res.title, 'The Steady Mind');
  assert.equal(res.totalMinutes, 120);
});

test('awards The Consistent One for sessions on >= 5 distinct days', () => {
  const res = computeWeeklyFocusSummary(
    [
      makeSession('1', '2026-12-22', 15),
      makeSession('2', '2026-12-23', 15),
      makeSession('3', '2026-12-24', 15),
      makeSession('4', '2026-12-25', 15),
      makeSession('5', '2026-12-26', 15),
    ],
    '2026-12-27',
  );
  assert.equal(res.title, 'The Consistent One');
  assert.equal(res.distinctDays, 5);
});

test('awards The Deep Focus for >= 3 sessions of 45+ min', () => {
  const res = computeWeeklyFocusSummary(
    [
      makeSession('1', '2026-12-25', 50),
      makeSession('2', '2026-12-26', 45),
      makeSession('3', '2026-12-27', 60),
    ],
    '2026-12-27',
  );
  assert.equal(res.title, 'The Deep Focus');
  assert.equal(res.deepSessionsCount, 3);
});

test('excludes incomplete sessions and sessions older than 7 days', () => {
  const res = computeWeeklyFocusSummary(
    [
      makeSession('old', '2026-12-10', 90, true),
      makeSession('inc', '2026-12-27', 90, false),
    ],
    '2026-12-27',
  );
  assert.equal(res.title, null);
  assert.equal(res.sessionCount, 0);
});
