import React, { useMemo } from 'react';
import { ExternalLink, Music } from 'lucide-react';
import type { SpotifySummary } from '../types';
import { computeSpotifyInsights } from '../utils/integrations';

export function SpotifyInsightsPanel({ summary }: { summary: SpotifySummary | null | undefined }) {
  const insights = useMemo(() => computeSpotifyInsights(summary), [summary]);

  if (!summary || summary.recentTracks.length === 0) {
    return (
      <p className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-4 py-3 text-[13px] text-[var(--text-muted)]">
        No synced listening data yet. Connect and sync Spotify to see real artists, tracks, and listening patterns.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2.5">
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-3">
          <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">Recent</p>
          <p className="mt-1 font-mono text-lg font-medium text-[var(--text-primary)] tabular-nums">
            {insights.totalRecentMinutes}m
          </p>
        </div>
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-3">
          <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">Unique</p>
          <p className="mt-1 font-mono text-lg font-medium text-[var(--text-primary)] tabular-nums">
            {insights.uniqueTracksCount}
          </p>
        </div>
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-3">
          <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">Peak</p>
          <p className="mt-1 font-mono text-sm font-medium text-[var(--accent-sage)] truncate">
            {insights.peakWindow || '—'}
          </p>
        </div>
      </div>

      {insights.topArtists.length > 0 && (
        <div className="space-y-2">
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--accent-sage)]">
            Top recent artists
          </p>
          <div className="flex flex-wrap gap-2">
            {insights.topArtists.map((a) => (
              <span
                key={a.name}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] px-3 py-1 text-[12px] text-[var(--text-primary)]"
              >
                <span>{a.name}</span>
                <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">×{a.count}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {insights.genres.length > 0 && (
        <div className="space-y-2">
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--accent-sage)]">
            Genres (from Spotify artists)
          </p>
          <div className="flex flex-wrap gap-1.5">
            {insights.genres.map((g) => (
              <span
                key={g}
                className="rounded-full bg-[var(--accent-olive-soft)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--accent-sage)] capitalize"
              >
                {g}
              </span>
            ))}
          </div>
        </div>
      )}

      {insights.repeatedTracks.length > 0 && (
        <div className="space-y-2">
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--accent-sage)]">
            Recent rotation
          </p>
          <div className="space-y-2">
            {insights.repeatedTracks.map((t) => (
              <div
                key={t.id}
                className="flex items-center gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] p-2.5"
              >
                {t.imageUrl ? (
                  <img
                    src={t.imageUrl}
                    alt={`${t.name} album art`}
                    className="h-10 w-10 shrink-0 rounded-lg object-cover border border-[var(--border-hairline)]"
                    loading="lazy"
                  />
                ) : (
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]">
                    <Music className="h-4 w-4" />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium text-[var(--text-primary)]">{t.name}</p>
                  <p className="truncate text-[12px] text-[var(--text-muted)]">
                    {t.artist}
                    {t.count > 1 ? ` · Played ${t.count}×` : ''}
                  </p>
                </div>
                {t.url && (
                  <a
                    href={t.url}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Open ${t.name} on Spotify`}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-paper)] hover:text-[var(--text-primary)]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
