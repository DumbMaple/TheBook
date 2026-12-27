import React, { useMemo } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import type { ConnectedAppRecord } from '../../types';
import {
  computeStravaWeeklyTrends,
  formatDistanceKm,
  formatDurationSeconds,
  formatRelativeSyncTime,
} from '../../utils/integrations';
import { formatShortDate } from '../../utils/planner';
import { StravaIcon } from '../IntegrationIcons';
import { ScrollReveal } from '../MotionPrimitives';

export function StravaView({
  record,
  busy,
  error,
  notice,
  onSync,
  onDisconnect,
  onReconnect,
}: {
  record: ConnectedAppRecord;
  busy: boolean;
  error: string;
  notice: string;
  onSync: () => Promise<boolean>;
  onDisconnect: () => Promise<void>;
  onReconnect: () => Promise<void>;
}) {
  const isConnected = record.status === 'connected';
  const summary = record.stravaSummary;
  const trends = useMemo(() => computeStravaWeeklyTrends(summary), [summary]);

  return (
    <div className="space-y-6 sm:space-y-8 pb-6 sm:pb-12">
      <ScrollReveal>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex items-center gap-3.5">
            <StravaIcon className="h-11 w-11 shrink-0" />
            <div>
              <h1 className="text-[28px] sm:text-4xl font-medium tracking-tight text-[var(--text-primary)] leading-[1.12]">
                Strava
              </h1>
              <p className="mt-0.5 font-mono text-[12px] text-[var(--text-muted)]">
                {isConnected
                  ? `${record.accountLabel || 'Connected'}${record.lastSyncAt ? ` · Synced ${formatRelativeSyncTime(record.lastSyncAt)}` : ''}`
                  : 'Disconnected'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isConnected ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onSync()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-paper-solid)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-paper-soft)] disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                {busy ? 'Syncing...' : 'Refresh'}
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onReconnect()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--accent-olive)] px-4 py-2 text-xs font-medium text-white dark:text-[#090909] disabled:opacity-50"
              >
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Reconnect
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => void onDisconnect()}
              className="min-h-[44px] rounded-xl px-4 py-2 text-xs font-medium text-[#8f2d23] dark:text-[#f4b9b0] hover:bg-[#c45c52]/10 disabled:opacity-50"
            >
              Disconnect
            </button>
          </div>
        </div>
      </ScrollReveal>

      {(error || record.errorMessage) && (
        <p role="alert" className="rounded-xl border border-[#c97a70]/50 bg-[#fdf0ee] px-4 py-3 text-xs text-[#8f2d23] dark:border-[#e08b7e]/45 dark:bg-[#2a1514]/88 dark:text-[#f4b9b0]">
          {error || record.errorMessage}
        </p>
      )}
      {notice && (
        <p className="rounded-xl border border-[var(--accent-sage)]/40 bg-[var(--accent-olive-soft)] px-4 py-2.5 text-xs text-[var(--accent-sage)]">
          {notice}
        </p>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <ScrollReveal className="lg:col-span-5 paper-card rounded-2xl p-5 sm:p-6 space-y-4">
          <h2 className="font-serif text-xl font-medium text-[var(--text-primary)]">Weekly trends</h2>
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-3">
              <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                Activities
              </p>
              <p className="mt-1 font-mono text-xl font-medium text-[var(--text-primary)] tabular-nums">
                {trends.thisWeekCount}
              </p>
              {trends.hasPrevWeekData && (
                <p className="font-mono text-[11px] text-[var(--accent-sage)] tabular-nums">
                  {trends.countDelta >= 0 ? `+${trends.countDelta}` : trends.countDelta} vs prev
                </p>
              )}
            </div>
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-3">
              <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                Distance
              </p>
              <p className="mt-1 font-mono text-xl font-medium text-[var(--text-primary)] tabular-nums">
                {trends.thisWeekKm} km
              </p>
              {trends.hasPrevWeekData && (
                <p className="font-mono text-[11px] text-[var(--accent-sage)] tabular-nums">
                  {trends.kmDelta >= 0 ? `+${trends.kmDelta}` : trends.kmDelta} km
                </p>
              )}
            </div>
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-3">
              <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                Time
              </p>
              <p className="mt-1 font-mono text-xl font-medium text-[var(--text-primary)] tabular-nums">
                {trends.thisWeekMinutes}m
              </p>
            </div>
          </div>

          {trends.typeBreakdown.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-[var(--border-hairline)]">
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--accent-sage)]">
                Activity types
              </p>
              <div className="flex flex-wrap gap-2">
                {trends.typeBreakdown.map((b) => (
                  <span
                    key={b.type}
                    className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-3 py-1 font-mono text-[12px] text-[var(--text-primary)]"
                  >
                    {b.type} · {b.count}
                  </span>
                ))}
              </div>
            </div>
          )}
        </ScrollReveal>

        <ScrollReveal delay={0.06} className="lg:col-span-7 paper-card rounded-2xl p-5 sm:p-6 space-y-4">
          <h2 className="font-serif text-xl font-medium text-[var(--text-primary)]">
            Recent activities
          </h2>
          {summary?.recentActivities && summary.recentActivities.length > 0 ? (
            <div className="space-y-2.5">
              {summary.recentActivities.map((act) => (
                <div
                  key={act.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-medium text-[var(--text-primary)]">
                      {act.name}
                    </p>
                    <p className="mt-0.5 font-mono text-[12px] text-[var(--text-muted)] tabular-nums">
                      {act.type} · {formatShortDate(act.startDate.slice(0, 10))}
                    </p>
                  </div>
                  <div className="text-right font-mono text-[12px] text-[var(--text-primary)] tabular-nums shrink-0">
                    <p>{formatDistanceKm(act.distanceMeters)}</p>
                    <p className="text-[var(--text-muted)]">{formatDurationSeconds(act.movingTimeSeconds)}</p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="py-6 text-sm text-[var(--text-muted)]">
              No activities synced yet. Hit <strong>Refresh</strong> to pull your latest Strava workouts.
            </p>
          )}
        </ScrollReveal>
      </div>
    </div>
  );
}
