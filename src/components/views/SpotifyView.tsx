import React, { useState } from 'react';
import { ExternalLink, Loader2, RefreshCw } from 'lucide-react';
import type { ConnectedAppRecord } from '../../types';
import { formatRelativeSyncTime } from '../../utils/integrations';
import { SpotifyIcon } from '../IntegrationIcons';
import { ScrollReveal } from '../MotionPrimitives';
import { SpotifyInsightsPanel } from '../SpotifyInsightsPanel';
import { SpotifyAlarmPanel } from '../SpotifyAlarmPanel';

export function SpotifyView({
  uid,
  record,
  busy,
  error,
  notice,
  onSync,
  onDisconnect,
  onReconnect,
}: {
  uid?: string;
  record: ConnectedAppRecord;
  busy: boolean;
  error: string;
  notice: string;
  onSync: () => Promise<boolean>;
  onDisconnect: () => Promise<void>;
  onReconnect: () => Promise<void>;
}) {
  const [tab, setTab] = useState<'overview' | 'insights' | 'alarm'>('overview');
  const isConnected = record.status === 'connected';
  const summary = record.spotifySummary;

  return (
    <div className="space-y-6 sm:space-y-8 pb-6 sm:pb-12">
      <ScrollReveal>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex items-center gap-3.5">
            <SpotifyIcon className="h-11 w-11 shrink-0" />
            <div>
              <h1 className="text-[28px] sm:text-4xl font-medium tracking-tight text-[var(--text-primary)] leading-[1.12]">
                Spotify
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

      <div className="paper-card rounded-2xl p-5 sm:p-6 space-y-5">
        <div
          role="tablist"
          aria-label="Spotify sections"
          className="grid w-full sm:w-fit sm:min-w-[280px] grid-cols-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-1 min-h-[42px]"
        >
          {(
            [
              { id: 'overview', label: 'Overview' },
              { id: 'insights', label: 'Insights' },
              { id: 'alarm', label: 'Alarm' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`min-h-[34px] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                tab === item.id
                  ? 'bg-[var(--bg-paper-solid)] text-[var(--accent-sage)] shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {tab === 'overview' && (
          <div className="space-y-5">
            {summary?.playlists && summary.playlists.length > 0 ? (
              <div className="space-y-2.5">
                <h2 className="font-mono text-[12px] uppercase tracking-[0.14em] text-[var(--accent-sage)]">
                  Your playlists ({summary.playlists.length})
                </h2>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {summary.playlists.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-3.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[14px] font-medium text-[var(--text-primary)]">
                          {p.name}
                        </p>
                        <p className="font-mono text-[12px] text-[var(--text-muted)] tabular-nums">
                          {p.trackCount} tracks · {p.owner}
                        </p>
                      </div>
                      {p.url && (
                        <a
                          href={p.url}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`Open playlist ${p.name}`}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-paper)] hover:text-[var(--text-primary)]"
                        >
                          <ExternalLink className="h-4 w-4" />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-sm text-[var(--text-muted)]">
                Hit <strong>Refresh</strong> to sync your latest Spotify playlists and listening history.
              </p>
            )}
          </div>
        )}

        {tab === 'insights' && <SpotifyInsightsPanel summary={summary} />}

        {tab === 'alarm' && <SpotifyAlarmPanel uid={uid} isConnected={isConnected} />}
      </div>
    </div>
  );
}
