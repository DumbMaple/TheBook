import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Award, Pause, Play, Sparkles, Square } from 'lucide-react';
import type { ZenSession } from '../types';
import { todayISO } from '../utils/planner';
import { computeWeeklyFocusSummary, readZenSessions, writeZenSessions } from '../utils/zen';
import {
  saveZenSessionCloud,
  subscribeZenSessionsCloud,
  type CloudSyncState,
} from '../utils/cloudSync';

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function ZenModePanel({ uid }: { uid?: string }) {
  const [sessions, setSessions] = useState<ZenSession[]>(() => readZenSessions());
  const [syncState, setSyncState] = useState<CloudSyncState>('idle');
  const [syncMsg, setSyncMsg] = useState('');
  const [topic, setTopic] = useState('');
  const [targetMinutes, setTargetMinutes] = useState<string>('25');
  const [phase, setPhase] = useState<'idle' | 'running' | 'paused'>('idle');
  const [elapsedSec, setElapsedSec] = useState(0);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    writeZenSessions(sessions);
  }, [sessions]);

  useEffect(() => {
    if (!uid) {
      setSyncState('idle');
      return;
    }
    const unsub = subscribeZenSessionsCloud(
      uid,
      (remote) => {
        setSessions((prev) => {
          const remoteIds = new Set(remote.map((r) => r.id));
          const merged = [...remote, ...prev.filter((p) => !remoteIds.has(p.id))];
          merged.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          return merged;
        });
      },
      (state, msg) => {
        setSyncState(state);
        setSyncMsg(msg || '');
      },
    );
    return unsub;
  }, [uid]);

  useEffect(() => {
    if (phase !== 'running') {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }
    timerRef.current = window.setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);
    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [phase]);

  const weekly = useMemo(() => computeWeeklyFocusSummary(sessions, todayISO()), [sessions]);
  const maxDayMin = Math.max(10, ...weekly.dailyMinutes.map((d) => d.minutes));

  const targetSec = Number(targetMinutes) > 0 ? Math.round(Number(targetMinutes) * 60) : 0;
  const reachedTarget = targetSec > 0 && elapsedSec >= targetSec;

  const handleStart = (e: React.FormEvent) => {
    e.preventDefault();
    setElapsedSec(0);
    setPhase('running');
  };

  const handleEndAndSave = () => {
    const duration = elapsedSec;
    setPhase('idle');
    setElapsedSec(0);
    if (duration < 60) return;
    const parsedTarget = Number(targetMinutes);
    const entry: ZenSession = {
      id: `zen_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      topic: topic.trim().slice(0, 80) || 'Quiet focus',
      ...(parsedTarget > 0 ? { targetMinutes: Math.min(240, Math.round(parsedTarget)) } : {}),
      durationSeconds: duration,
      date: todayISO(),
      completed: true,
      createdAt: new Date().toISOString(),
    };
    setSessions((prev) => [entry, ...prev]);
    if (uid) {
      setSyncState('syncing');
      void saveZenSessionCloud(uid, entry)
        .then(() => {
          setSyncState('synced');
          setSyncMsg('');
        })
        .catch(() => {
          setSyncState('error');
          setSyncMsg('Sync paused');
        });
    }
    setTopic('');
  };

  return (
    <div className="space-y-5">
      {phase === 'idle' ? (
        <form onSubmit={handleStart} className="space-y-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[var(--accent-sage)]" />
              <h3 className="font-serif text-lg font-medium text-[var(--text-primary)]">
                Zen Mode focus session
              </h3>
            </div>
            {uid && syncState !== 'idle' && (
              <span className="font-mono text-[11px] text-[var(--accent-sage)]">
                {syncState === 'synced' ? 'Synced' : syncState === 'syncing' ? 'Syncing...' : syncMsg || 'Offline'}
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="What are you focusing on? (optional)"
              aria-label="Focus topic"
              className="sm:col-span-8 min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-solid)] px-3.5 py-2 text-[16px] sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-olive)] focus:outline-none"
            />
            <select
              value={targetMinutes}
              onChange={(e) => setTargetMinutes(e.target.value)}
              aria-label="Target duration"
              className="sm:col-span-4 min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-solid)] px-3 py-2 text-[16px] sm:text-sm text-[var(--text-primary)] focus:border-[var(--accent-olive)] focus:outline-none"
            >
              <option value="0">Open-ended</option>
              <option value="15">15 min</option>
              <option value="25">25 min</option>
              <option value="45">45 min</option>
              <option value="60">60 min</option>
              <option value="90">90 min</option>
            </select>
          </div>
          <button
            type="submit"
            className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-[var(--accent-olive)] px-5 py-2.5 text-sm font-medium text-white dark:text-[#090909] hover:opacity-90"
          >
            <Play className="h-4 w-4" />
            Begin Zen session
          </button>
        </form>
      ) : (
        <div className="rounded-2xl border border-[var(--accent-sage)] bg-[var(--bg-paper-solid)] p-6 text-center space-y-4">
          <p className="font-mono text-[12px] uppercase tracking-[0.18em] text-[var(--accent-sage)]">
            {phase === 'paused' ? 'Paused' : reachedTarget ? 'Target reached — keep going or finish' : 'Deep focus'}
          </p>
          <p className="font-serif text-xl font-medium text-[var(--text-primary)]">
            {topic.trim() || 'Quiet focus'}
          </p>
          <p className="font-mono text-4xl sm:text-5xl font-medium text-[var(--text-primary)] tabular-nums">
            {formatClock(elapsedSec)}
          </p>
          {targetSec > 0 && (
            <div className="mx-auto max-w-xs h-1.5 rounded-full bg-[var(--accent-olive-soft)] overflow-hidden">
              <div
                className="h-full rounded-full bg-[var(--accent-sage)] transition-all"
                style={{ width: `${Math.min(100, Math.round((elapsedSec / targetSec) * 100))}%` }}
              />
            </div>
          )}
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setPhase((p) => (p === 'running' ? 'paused' : 'running'))}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border-strong)] px-4 py-2 text-sm font-medium text-[var(--text-primary)]"
            >
              {phase === 'running' ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              {phase === 'running' ? 'Pause' : 'Resume'}
            </button>
            <button
              type="button"
              onClick={handleEndAndSave}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--accent-olive)] px-5 py-2 text-sm font-medium text-white dark:text-[#090909]"
            >
              <Square className="h-3.5 w-3.5" />
              {elapsedSec < 60 ? 'End' : 'End & save'}
            </button>
          </div>
          {elapsedSec < 60 && (
            <p className="font-mono text-[11px] text-[var(--text-muted)]">
              Sessions of 1+ min are saved to your weekly focus stats.
            </p>
          )}
        </div>
      )}

      {/* Weekly Focus Summary & Transparent Weekly Title */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-3">
          <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">7-Day</p>
          <p className="mt-1 font-mono text-lg font-medium text-[var(--text-primary)] tabular-nums">
            {weekly.totalMinutes}m
          </p>
        </div>
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-3">
          <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">Sessions</p>
          <p className="mt-1 font-mono text-lg font-medium text-[var(--text-primary)] tabular-nums">
            {weekly.sessionCount}
          </p>
        </div>
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-3">
          <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">Days</p>
          <p className="mt-1 font-mono text-lg font-medium text-[var(--text-primary)] tabular-nums">
            {weekly.distinctDays}/7
          </p>
        </div>
      </div>

      {/* Earned Title (only from real saved sessions) */}
      <div className="flex items-start gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-3.5">
        <Award className={`h-5 w-5 shrink-0 mt-0.5 ${weekly.title ? 'text-[var(--accent-sage)]' : 'text-[var(--text-muted)]'}`} />
        <div className="min-w-0">
          <p className="text-[14px] font-medium text-[var(--text-primary)]">
            {weekly.title || 'No weekly title yet'}
          </p>
          <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">{weekly.titleReason}</p>
        </div>
      </div>

      {/* 7-day bar strip */}
      <div className="grid grid-cols-7 gap-2 items-end h-20 pt-2">
        {weekly.dailyMinutes.map((d) => {
          const pct = d.minutes === 0 ? 4 : Math.max(12, Math.round((d.minutes / maxDayMin) * 100));
          return (
            <div key={d.date} className="flex flex-col items-center gap-1 h-full justify-end">
              <div className="w-full max-w-[28px] flex-1 flex items-end">
                <div
                  title={`${d.date}: ${d.minutes}m`}
                  style={{ height: `${pct}%` }}
                  className={`w-full rounded-md ${
                    d.minutes > 0 ? 'bg-[var(--accent-sage)]' : 'bg-[var(--border-hairline)]'
                  }`}
                />
              </div>
              <span className="font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                {d.date.slice(8)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
